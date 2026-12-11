import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    createNote,
    deleteNote,
    getNote,
    getNoteTree,
    moveNote,
    setPinned,
    updateNote,
} from "./notes";

function memoryStorage() {
    const items = new Map<string, string>();
    return {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
    };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
        localStorage: memoryStorage(),
        sessionStorage: memoryStorage(),
        location: { search: "" },
    });
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
    await vi.runAllTimersAsync();
    return promise;
}

describe("notes data layer (mock store)", () => {
    it("starts empty", async () => {
        expect(await settle(getNoteTree())).toEqual({ ok: true, data: [] });
    });

    it("puts each new root note at the top of the tree", async () => {
        const first = await settle(createNote({ title: "First" }));
        const second = await settle(createNote({ title: "Second" }));
        expect(first.ok && second.ok).toBe(true);

        const tree = await settle(getNoteTree());
        expect(tree.ok && tree.data.map((n) => n.title)).toEqual([
            "Second",
            "First",
        ]);
    });

    it("saves changes and reads them back", async () => {
        const created = await settle(createNote({ title: "Draft" }));
        if (!created.ok) throw new Error("create failed");
        const { id } = created.data;

        await settle(updateNote({ id, content: "# Hello" }));
        const note = await settle(getNote(id));
        expect(note.ok && [note.data.title, note.data.content]).toEqual([
            "Draft",
            "# Hello",
        ]);
    });

    it("won't create a note inside a missing parent", async () => {
        expect(
            await settle(createNote({ title: "Lost", parentId: "gone" })),
        ).toEqual({ ok: false, code: "not_found" });
    });

    it("reports a missing note as not_found", async () => {
        expect(await settle(getNote("nope"))).toEqual({
            ok: false,
            code: "not_found",
        });
        expect(await settle(updateNote({ id: "nope", title: "x" }))).toEqual({
            ok: false,
            code: "not_found",
        });
    });

    it("reports a storage failure as unavailable", async () => {
        window.localStorage.setItem = () => {
            throw new Error("QuotaExceededError");
        };
        expect(await settle(createNote({ title: "Too big" }))).toEqual({
            ok: false,
            code: "unavailable",
        });
    });
});

describe("tree changes (mock store)", () => {
    // parent > child > grandchild, plus a separate root `other`.
    async function family() {
        const make = async (title: string, parentId: string | null = null) => {
            const result = await settle(createNote({ title, parentId }));
            if (!result.ok) throw new Error("create failed");
            return result.data.id;
        };
        const parent = await make("Parent");
        const child = await make("Child", parent);
        const grandchild = await make("Grandchild", child);
        const other = await make("Other");
        return { parent, child, grandchild, other };
    }

    it("moves a note with everything inside it", async () => {
        const { parent, child, grandchild, other } = await family();
        const moved = await settle(
            moveNote({ id: child, parentId: other, sortKey: "n" }),
        );
        expect(moved.ok && moved.data.note.parentId).toBe(other);
        const note = await settle(getNote(grandchild));
        expect(note.ok && note.data.parentId).toBe(child);
        const left = await settle(getNoteTree());
        expect(
            left.ok && left.data.filter((n) => n.parentId === parent),
        ).toEqual([]);
    });

    it("refuses to move a note inside itself", async () => {
        const { parent, grandchild } = await family();
        for (const target of [parent, grandchild]) {
            expect(
                await settle(
                    moveNote({ id: parent, parentId: target, sortKey: "n" }),
                ),
            ).toEqual({ ok: false, code: "cycle" });
        }
    });

    it("reports a missing note or parent as not_found", async () => {
        const { parent } = await family();
        const missing = { ok: false, code: "not_found" };
        expect(
            await settle(moveNote({ id: "x", parentId: null, sortKey: "n" })),
        ).toEqual(missing);
        expect(
            await settle(moveNote({ id: parent, parentId: "x", sortKey: "n" })),
        ).toEqual(missing);
        expect(await settle(deleteNote({ id: "x" }))).toEqual(missing);
    });

    it("deletes a note with everything inside it", async () => {
        const { parent, child, grandchild, other } = await family();
        const result = await settle(deleteNote({ id: parent }));
        expect(result.ok && [...result.data.deletedIds].sort()).toEqual(
            [parent, child, grandchild].sort(),
        );
        const tree = await settle(getNoteTree());
        expect(tree.ok && tree.data.map((n) => n.id)).toEqual([other]);
    });

    it("pins and unpins a note, keeping when it was pinned", async () => {
        const { child } = await family();
        const pinned = await settle(setPinned({ id: child, pinned: true }));
        if (!pinned.ok) throw new Error("pin failed");
        expect(pinned.data.pinnedAt).not.toBeNull();
        const again = await settle(setPinned({ id: child, pinned: true }));
        expect(again.ok && again.data.pinnedAt).toBe(pinned.data.pinnedAt);
        const unpinned = await settle(setPinned({ id: child, pinned: false }));
        expect(unpinned.ok && unpinned.data.pinnedAt).toBeNull();
    });
});

describe("sharing (S11)", () => {
    async function seeded() {
        vi.resetModules();
        window.location.search = "?mock=seed";
        return import("./notes");
    }

    it("describes a share root with its URL and counts", async () => {
        const notes = await seeded();
        const info = await settle(
            notes.getShareInfo({ id: "opal", username: "d3vksy" }),
        );
        expect(info.ok && info.data).toMatchObject({
            state: { kind: "root" },
            path: "@d3vksy/opal",
            publicCount: 2,
            hiddenCount: 2,
        });
    });

    it("publishes a private note and unpublishes it again", async () => {
        const notes = await seeded();
        const published = await settle(notes.publishNote({ id: "ideas" }));
        expect(published.ok && published.data.note.isShareRoot).toBe(true);
        const unpublished = await settle(notes.unpublishNote({ id: "ideas" }));
        expect(unpublished.ok && unpublished.data.isShareRoot).toBe(false);
    });

    it("won't publish a note inside a published branch", async () => {
        const notes = await seeded();
        for (const id of ["roadmap", "drafts", "outline"]) {
            expect(await settle(notes.publishNote({ id }))).toEqual({
                ok: false,
                code: "share_conflict",
            });
        }
    });

    it("hides a public note and shows it again, but not one hidden above it", async () => {
        const notes = await seeded();
        const hidden = await settle(
            notes.setNoteHidden({ id: "roadmap", hidden: true }),
        );
        expect(hidden.ok && hidden.data.note.shareExcluded).toBe(true);
        const shown = await settle(
            notes.setNoteHidden({ id: "roadmap", hidden: false }),
        );
        expect(shown.ok && shown.data.note.shareExcluded).toBe(false);
        expect(
            await settle(notes.setNoteHidden({ id: "outline", hidden: false })),
        ).toEqual({ ok: false, code: "share_conflict" });
        expect(await settle(notes.unpublishNote({ id: "roadmap" }))).toEqual({
            ok: false,
            code: "share_conflict",
        });
    });
});

describe("merging share roots (S11)", () => {
    async function seeded() {
        vi.resetModules();
        window.location.search = "?mock=seed";
        return import("./notes");
    }
    async function flags(notes: Awaited<ReturnType<typeof seeded>>) {
        const tree = await settle(notes.getNoteTree());
        if (!tree.ok) throw new Error("load failed");
        const of = (id: string) => {
            const item = tree.data.find((n) => n.id === id)!;
            return [item.isShareRoot, item.shareExcluded];
        };
        return of;
    }
    async function history(notes: Awaited<ReturnType<typeof seeded>>) {
        const result = await settle(notes.getSlugHistory());
        return result.ok ? result.data : null;
    }

    it("merges one share root inside into the published note", async () => {
        const notes = await seeded();
        const result = await settle(notes.publishNote({ id: "projects" }));
        expect(result.ok && result.data.releasedRootIds).toEqual(["opal"]);
        const of = await flags(notes);
        expect(of("projects")).toEqual([true, false]);
        expect(of("opal")).toEqual([false, false]);
        expect(await history(notes)).toEqual([
            { noteId: "opal", path: "opal" },
        ]);
    });

    it("keeps hidden notes hidden inside a merged share root", async () => {
        const notes = await seeded();
        await settle(notes.publishNote({ id: "projects" }));
        const of = await flags(notes);
        expect(of("drafts")).toEqual([false, true]);
        const info = await settle(
            notes.getShareInfo({ id: "outline", username: "u" }),
        );
        expect(info.ok && info.data.state.kind).toBe("under");
    });

    it("merges several share roots, and undo restores them all", async () => {
        const notes = await seeded();
        // Study (with the Postgres share root) goes inside Projects first.
        await settle(
            notes.moveNote({ id: "study", parentId: "projects", sortKey: "z" }),
        );
        const result = await settle(notes.publishNote({ id: "projects" }));
        expect(result.ok && [...result.data.releasedRootIds].sort()).toEqual([
            "opal",
            "pg",
        ]);
        expect((await history(notes))?.length).toBe(2);

        await settle(
            notes.unpublishNote({
                id: "projects",
                restoreRootIds: ["opal", "pg"],
            }),
        );
        const of = await flags(notes);
        expect([of("projects"), of("opal"), of("pg")]).toEqual([
            [false, false],
            [true, false],
            [true, false],
        ]);
        expect(await history(notes)).toEqual([]);
    });

    it("merges share roots moved into a published branch, and undo restores them", async () => {
        const notes = await seeded();
        const moved = await settle(
            notes.moveNote({ id: "pg", parentId: "roadmap", sortKey: "z" }),
        );
        expect(moved.ok && moved.data.releasedRootIds).toEqual(["pg"]);
        expect((await flags(notes))("pg")).toEqual([false, false]);
        expect(await history(notes)).toEqual([
            { noteId: "pg", path: "postgres" },
        ]);

        await settle(
            notes.moveNote({
                id: "pg",
                parentId: "study",
                sortKey: "n",
                restoreRootIds: ["pg"],
            }),
        );
        expect((await flags(notes))("pg")).toEqual([true, false]);
        expect(await history(notes)).toEqual([]);
    });

    it("keeps a share root inside a hidden note out of a merge, until it is shown", async () => {
        const notes = await seeded();
        // Old outline (inside hidden Drafts) published on its own.
        await settle(notes.unpublishNote({ id: "opal" }));
        await settle(notes.publishNote({ id: "outline" }));
        const published = await settle(notes.publishNote({ id: "opal" }));
        expect(published.ok && published.data.releasedRootIds).toEqual([]);
        expect((await flags(notes))("outline")).toEqual([true, false]);

        const shown = await settle(
            notes.setNoteHidden({ id: "drafts", hidden: false }),
        );
        expect(shown.ok && shown.data.releasedRootIds).toEqual(["outline"]);
        expect((await flags(notes))("outline")).toEqual([false, false]);
        expect(await history(notes)).toEqual([
            { noteId: "outline", path: "old-outline" },
        ]);

        await settle(
            notes.setNoteHidden({
                id: "drafts",
                hidden: true,
                restoreRootIds: ["outline"],
            }),
        );
        const of = await flags(notes);
        expect([of("drafts"), of("outline")]).toEqual([
            [false, true],
            [true, false],
        ]);
        expect(await history(notes)).toEqual([]);
    });

    it("undoes a merge even after a merged note was renamed", async () => {
        const notes = await seeded();
        await settle(notes.publishNote({ id: "projects" }));
        await settle(notes.updateNote({ id: "opal", title: "Opal app" }));
        await settle(
            notes.unpublishNote({ id: "projects", restoreRootIds: ["opal"] }),
        );
        expect(await history(notes)).toEqual([]);
    });

    it("still refuses to publish inside a published branch", async () => {
        const notes = await seeded();
        expect(await settle(notes.publishNote({ id: "roadmap" }))).toEqual({
            ok: false,
            code: "share_conflict",
        });
    });
});

describe("mock dev switches", () => {
    // The ?mock= switches are read once per page load (module instance).
    async function loadWith(search: string) {
        vi.resetModules();
        window.location.search = search;
        return import("./notes");
    }

    it("seeds the mockup tree with its shared branches", async () => {
        const notes = await loadWith("?mock=seed");
        const tree = await settle(notes.getNoteTree());
        if (!tree.ok) throw new Error("load failed");
        const flags = (id: string) => {
            const item = tree.data.find((n) => n.id === id);
            return [item?.isShareRoot, item?.shareExcluded];
        };
        expect(flags("opal")).toEqual([true, false]);
        expect(flags("drafts")).toEqual([false, true]);
        expect(flags("roadmap")).toEqual([false, false]);
    });

    it("fails saves while savefail is on, and saves again after saveok", async () => {
        let notes = await loadWith("?mock=empty,savefail");
        const created = await settle(notes.createNote({ title: "Kept" }));
        if (!created.ok) throw new Error("create failed");
        const { id } = created.data;
        expect(await settle(notes.updateNote({ id, title: "Lost" }))).toEqual({
            ok: false,
            code: "unavailable",
        });

        notes = await loadWith("?mock=saveok");
        const saved = await settle(notes.updateNote({ id, title: "Saved" }));
        expect(saved.ok && saved.data.title).toBe("Saved");
    });

    it("reads notes stored before S08/S09 as private, pinned when they were", async () => {
        window.localStorage.setItem(
            "opal:mock-notes",
            JSON.stringify([
                {
                    id: "old",
                    parentId: null,
                    title: "Old",
                    content: "",
                    sortKey: "n",
                    pinned: true,
                    updatedAt: "2026-12-09T00:00:00.000Z",
                },
            ]),
        );
        const notes = await loadWith("");
        const note = await settle(notes.getNote("old"));
        expect(
            note.ok && [
                note.data.isShareRoot,
                note.data.shareExcluded,
                note.data.pinnedAt,
            ],
        ).toEqual([false, false, "2026-12-09T00:00:00.000Z"]);
    });
});

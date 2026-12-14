import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-client", () => ({
    authClient: { signOut: async () => ({ data: { success: true } }) },
}));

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
        get length() {
            return items.size;
        },
        key: (index: number) => [...items.keys()][index] ?? null,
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
    // The stored slug history (S01 reads it inside getPublicNote).
    function history() {
        const raw = window.localStorage.getItem("opal:mock-slug-history");
        return raw ? JSON.parse(raw) : [];
    }

    it("merges one share root inside into the published note", async () => {
        const notes = await seeded();
        const result = await settle(notes.publishNote({ id: "projects" }));
        expect(result.ok && result.data.releasedRootIds).toEqual(["opal"]);
        const of = await flags(notes);
        expect(of("projects")).toEqual([true, false]);
        expect(of("opal")).toEqual([false, false]);
        // Old paths of the root and the public notes inside it.
        expect(history()).toEqual(
            expect.arrayContaining([
                { noteId: "opal", path: "opal" },
                { noteId: "roadmap", path: "opal/roadmap" },
            ]),
        );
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
        expect(history()).toEqual(
            expect.arrayContaining([
                { noteId: "opal", path: "opal" },
                { noteId: "pg", path: "postgres" },
            ]),
        );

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
        expect(history()).toEqual([]);
    });

    it("merges share roots moved into a published branch, and undo restores them", async () => {
        const notes = await seeded();
        const moved = await settle(
            notes.moveNote({ id: "pg", parentId: "roadmap", sortKey: "z" }),
        );
        expect(moved.ok && moved.data.releasedRootIds).toEqual(["pg"]);
        expect((await flags(notes))("pg")).toEqual([false, false]);
        expect(history()).toEqual([
            { noteId: "pg", path: "postgres" },
            { noteId: "pgi", path: "postgres/indexes" },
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
        expect(history()).toEqual([]);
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
        expect(history()).toEqual([{ noteId: "outline", path: "old-outline" }]);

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
        expect(history()).toEqual([]);
    });

    it("serves a merged root at its own path again after an undo", async () => {
        const notes = await seeded();
        await settle(notes.publishNote({ id: "projects" }));
        await settle(notes.updateNote({ id: "roadmap", title: "Plan" }));
        await settle(
            notes.unpublishNote({ id: "projects", restoreRootIds: ["opal"] }),
        );
        const page = (path: string) =>
            settle(
                notes.getPublicNote({
                    username: "d3vksy",
                    path: path.split("/"),
                }),
            );
        const opal = await page("opal");
        expect(opal.ok && opal.data.kind === "note" && opal.data.note.id).toBe(
            "opal",
        );
        // The renamed note's old path still leads to it.
        expect(await page("opal/roadmap")).toEqual({
            ok: true,
            data: { kind: "redirect", username: "d3vksy", path: "opal/plan" },
        });
    });

    it("still refuses to publish inside a published branch", async () => {
        const notes = await seeded();
        expect(await settle(notes.publishNote({ id: "roadmap" }))).toEqual({
            ok: false,
            code: "share_conflict",
        });
    });
});

describe("public pages (S01)", () => {
    async function seeded(mode = "seed") {
        vi.resetModules();
        window.location.search = `?mock=${mode}`;
        return import("./notes");
    }
    type Notes = Awaited<ReturnType<typeof seeded>>;
    const page = (notes: Notes, path: string, username = "d3vksy") =>
        settle(notes.getPublicNote({ username, path: path.split("/") }));

    it("shows a public note with its branch in reading order", async () => {
        const notes = await seeded();
        const result = await page(notes, "opal/roadmap");
        if (!result.ok || result.data.kind !== "note") throw new Error();
        expect(result.data.note).toMatchObject({
            id: "roadmap",
            title: "Roadmap",
            path: "opal/roadmap",
        });
        // Drafts is hidden, so it and Old outline aren't listed.
        expect(result.data.tree.map((n) => `${n.depth}:${n.path}`)).toEqual([
            "0:opal",
            "1:opal/roadmap",
            "1:opal/data-model",
        ]);
    });

    it("finds nothing hidden, private, of someone else, or with public pages off", async () => {
        const notes = await seeded();
        const missing = { ok: false, code: "not_found" };
        expect(await page(notes, "opal/drafts")).toEqual(missing);
        expect(await page(notes, "projects")).toEqual(missing);
        expect(await page(notes, "opal", "someone")).toEqual(missing);
        window.localStorage.setItem("opal:mock-publicoff", "1");
        expect(await page(notes, "opal")).toEqual(missing);
    });

    it("redirects the old path of a renamed note, and the notes inside it", async () => {
        const notes = await seeded();
        await settle(notes.updateNote({ id: "pg", title: "PostgreSQL" }));
        expect(await page(notes, "postgres/indexes")).toEqual({
            ok: true,
            data: {
                kind: "redirect",
                username: "d3vksy",
                path: "postgresql/indexes",
            },
        });
    });

    it("redirects an old path inside a merged share root", async () => {
        const notes = await seeded();
        await settle(notes.publishNote({ id: "projects" }));
        expect(await page(notes, "opal/roadmap")).toEqual({
            ok: true,
            data: {
                kind: "redirect",
                username: "d3vksy",
                path: "projects/opal/roadmap",
            },
        });
    });

    it("keeps a slug through a reorder, and gets a new one on rename", async () => {
        const notes = await seeded();
        const chapter = await settle(
            notes.createNote({ parentId: "opal", title: "Chapter 2" }),
        );
        if (!chapter.ok) throw new Error();
        const id = chapter.data.id;
        await settle(notes.moveNote({ id, parentId: "opal", sortKey: "zz" }));
        await settle(notes.updateNote({ id, title: "Chapter 3" }));
        const tree = await settle(notes.getNoteTree());
        expect(tree.ok && tree.data.find((n) => n.id === id)?.slug).toBe(
            "chapter-3",
        );
    });

    it("gives a restored share root a free share slug", async () => {
        const notes = await seeded();
        // Postgres (share slug "postgres") merges into Opal…
        await settle(
            notes.moveNote({ id: "pg", parentId: "opal", sortKey: "z" }),
        );
        // …and another "Postgres" is published meanwhile.
        const other = await settle(notes.createNote({ title: "Postgres" }));
        if (!other.ok) throw new Error();
        await settle(notes.publishNote({ id: other.data.id }));
        await settle(
            notes.moveNote({
                id: "pg",
                parentId: "study",
                sortKey: "n",
                restoreRootIds: ["pg"],
            }),
        );
        const tree = await settle(notes.getNoteTree());
        if (!tree.ok) throw new Error();
        const slugs = tree.data
            .filter((n) => n.isShareRoot)
            .map((n) => n.shareSlug)
            .sort();
        expect(slugs).toEqual(["opal", "postgres", "postgres-2"]);
    });

    it("redirects a username in other letter case", async () => {
        const notes = await seeded();
        expect(await page(notes, "opal", "D3vksy")).toEqual({
            ok: true,
            data: { kind: "redirect", username: "d3vksy", path: "opal" },
        });
    });

    it("keeps Hangul titles and numbers slugs that clash", async () => {
        const notes = await seeded("empty");
        const first = await settle(notes.createNote({ title: "회의 노트" }));
        const second = await settle(notes.createNote({ title: "회의-노트" }));
        expect(first.ok && first.data.slug).toBe("회의-노트");
        expect(second.ok && second.data.slug).toBe("회의-노트-2");
        if (!first.ok || !second.ok) throw new Error();
        await settle(notes.publishNote({ id: first.data.id }));
        const published = await settle(
            notes.publishNote({ id: second.data.id }),
        );
        expect(published.ok && published.data.note.shareSlug).toBe(
            "회의-노트-2",
        );
        const result = await page(notes, "회의-노트-2");
        expect(
            result.ok && result.data.kind === "note" && result.data.note.id,
        ).toBe(second.data.id);
    });
});

describe("title search (S14)", () => {
    it("finds notes by title with the titles above them", async () => {
        vi.resetModules();
        window.location.search = "?mock=seed";
        const notes = await import("./notes");
        await settle(
            notes.createNote({ parentId: "study", title: "주간 회의록" }),
        );
        expect(await settle(notes.searchNotes({ query: "road" }))).toEqual({
            ok: true,
            data: [
                { id: "roadmap", title: "Roadmap", path: ["Projects", "Opal"] },
            ],
        });
        const hangul = await settle(notes.searchNotes({ query: "회의" }));
        expect(hangul.ok && hangul.data.map((r) => r.path)).toEqual([
            ["Study"],
        ]);
    });
});

describe("settings (S16)", () => {
    async function seeded() {
        vi.resetModules();
        window.location.search = "?mock=seed";
        window.dispatchEvent = () => true;
        return {
            notes: await import("./notes"),
            account: await import("./account"),
        };
    }

    it("lists published branches with their counts", async () => {
        const { notes } = await seeded();
        expect(await settle(notes.listPublishedRoots())).toEqual({
            ok: true,
            data: [
                {
                    id: "opal",
                    title: "Opal",
                    path: "@d3vksy/opal",
                    publicCount: 2,
                    hiddenCount: 2,
                },
                {
                    id: "pg",
                    title: "Postgres",
                    path: "@d3vksy/postgres",
                    publicCount: 1,
                    hiddenCount: 0,
                },
            ],
        });
    });

    it("turns every public page off and back on", async () => {
        const { notes, account } = await seeded();
        const open = () =>
            settle(notes.getPublicNote({ username: "d3vksy", path: ["opal"] }));
        await settle(account.setPublicEnabled({ enabled: false }));
        expect(await open()).toEqual({ ok: false, code: "not_found" });
        const settings = await settle(account.getAccount());
        expect(settings.ok && settings.data.publicPagesEnabled).toBe(false);
        await settle(account.setPublicEnabled({ enabled: true }));
        expect((await open()).ok).toBe(true);
    });

    it("turns public pages back on after ?mock=publicoff", async () => {
        vi.resetModules();
        window.location.search = "?mock=seed,publicoff";
        window.dispatchEvent = () => true;
        const account = await import("./account");
        expect(account.publicPagesSwitchedOff()).toBe(true);
        await settle(account.setPublicEnabled({ enabled: true }));
        expect(account.publicPagesSwitchedOff()).toBe(false);
    });

    it("drops unsaved copies on sign out and account deletion", async () => {
        const { account } = await seeded();
        window.localStorage.setItem("opal:unsaved:opal", "{}");
        window.localStorage.setItem("opal:theme", "dark");
        await settle(account.signOut());
        expect(window.localStorage.getItem("opal:unsaved:opal")).toBeNull();
        window.localStorage.setItem("opal:unsaved:pg", "{}");
        await settle(account.deleteAccount());
        expect(window.localStorage.getItem("opal:unsaved:pg")).toBeNull();
        expect(window.localStorage.getItem("opal:theme")).toBe("dark");
    });

    it("exports every note as a file in its tree folder", async () => {
        const { notes } = await seeded();
        const result = await settle(notes.exportNotes());
        if (!result.ok) throw new Error();
        expect(result.data.map((f) => f.path)).toContain(
            "Projects/Opal/Roadmap.md",
        );
        expect(result.data).toHaveLength(13);
    });

    it("deletes every note and signs out with the account", async () => {
        const { notes, account } = await seeded();
        expect((await settle(account.deleteAccount())).ok).toBe(true);
        window.location.search = "";
        expect(await settle(notes.getNoteTree())).toEqual({
            ok: true,
            data: [],
        });
        expect(account.viewerLogin()).toBeNull();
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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNote, getNote, getNoteTree, updateNote } from "./notes";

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

    it("reads notes stored before share flags existed as private", async () => {
        window.localStorage.setItem(
            "opal:mock-notes",
            JSON.stringify([
                {
                    id: "old",
                    parentId: null,
                    title: "Old",
                    content: "",
                    sortKey: "n",
                    pinned: false,
                    updatedAt: "2026-12-09T00:00:00.000Z",
                },
            ]),
        );
        const notes = await loadWith("");
        const note = await settle(notes.getNote("old"));
        expect(
            note.ok && [note.data.isShareRoot, note.data.shareExcluded],
        ).toEqual([false, false]);
    });
});

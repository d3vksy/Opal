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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearUnsaved, keepUnsaved, readUnsaved } from "./unsaved-notes";

let items: Map<string, string>;

beforeEach(() => {
    items = new Map();
    vi.stubGlobal("window", {
        localStorage: {
            getItem: (key: string) => items.get(key) ?? null,
            setItem: (key: string, value: string) => void items.set(key, value),
            removeItem: (key: string) => void items.delete(key),
        },
    });
});
afterEach(() => vi.unstubAllGlobals());

describe("unsaved notes", () => {
    it("keeps a copy per note until it is cleared", () => {
        keepUnsaved("a", { title: "A", content: "one" });
        keepUnsaved("b", { title: "B", content: "two" });
        expect(readUnsaved("a")).toEqual({ title: "A", content: "one" });
        clearUnsaved("a");
        expect(readUnsaved("a")).toBeNull();
        expect(readUnsaved("b")).toEqual({ title: "B", content: "two" });
    });

    it("ignores stored values that are not a note", () => {
        items.set("opal:unsaved:a", "{not json");
        items.set("opal:unsaved:b", JSON.stringify({ title: 1, content: "" }));
        expect(readUnsaved("a")).toBeNull();
        expect(readUnsaved("b")).toBeNull();
    });

    it("does not throw when storage is unavailable", () => {
        window.localStorage.setItem = () => {
            throw new Error("QuotaExceededError");
        };
        window.localStorage.getItem = () => {
            throw new Error("SecurityError");
        };
        expect(() =>
            keepUnsaved("a", { title: "", content: "" }),
        ).not.toThrow();
        expect(readUnsaved("a")).toBeNull();
    });
});

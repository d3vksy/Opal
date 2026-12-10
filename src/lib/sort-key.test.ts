import { describe, expect, it } from "vitest";

import { keyBefore, keyBetween } from "./sort-key";

describe("keyBefore", () => {
    it("starts in the middle of the range", () => {
        expect(keyBefore(null)).toBe("n");
    });

    it.each(["n", "z", "2", "1", "01", "0n", "abc"])(
        "returns a key before %s",
        (key) => {
            expect(keyBefore(key) < key).toBe(true);
        },
    );

    it("keeps prepending in order without ever ending in 0", () => {
        const keys = [keyBefore(null)];
        for (let i = 0; i < 200; i += 1) keys.unshift(keyBefore(keys[0]));
        expect([...keys].sort()).toEqual(keys);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys.every((key) => !key.endsWith("0"))).toBe(true);
    });

    it.each(["", "0", "00", "N", "a-b"])("rejects invalid key %j", (key) => {
        expect(() => keyBefore(key)).toThrow();
    });
});

describe("keyBetween", () => {
    it.each([
        [null, null],
        [null, "n"],
        ["n", null],
        ["c", "n"],
        ["n", "o"],
        ["n", "n1"],
        ["1", "101"],
        ["0n", "1"],
        ["z", null],
        ["zz", null],
    ])("returns a key between %j and %j", (prev, next) => {
        const key = keyBetween(prev, next);
        expect(key).toMatch(/^[0-9a-z]*[1-9a-z]$/);
        if (prev !== null) expect(prev < key).toBe(true);
        if (next !== null) expect(key < next).toBe(true);
    });

    it("keeps order through many random insertions", () => {
        // Deterministic pseudo-random positions.
        let seed = 7;
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const keys: string[] = [];
        for (let i = 0; i < 500; i += 1) {
            const at = Math.floor(random() * (keys.length + 1));
            keys.splice(
                at,
                0,
                keyBetween(keys[at - 1] ?? null, keys[at] ?? null),
            );
        }
        expect([...keys].sort()).toEqual(keys);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys.every((key) => /^[0-9a-z]*[1-9a-z]$/.test(key))).toBe(true);
    });

    it("rejects keys out of order or invalid", () => {
        expect(() => keyBetween("n", "c")).toThrow();
        expect(() => keyBetween("n", "n")).toThrow();
        expect(() => keyBetween("n0", null)).toThrow();
    });
});

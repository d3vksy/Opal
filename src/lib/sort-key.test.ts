import { describe, expect, it } from "vitest";

import { keyBefore } from "./sort-key";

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

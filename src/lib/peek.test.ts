import { beforeEach, describe, expect, it } from "vitest";

import { createPeek } from "./peek";

let calls: boolean[];
let peek: ReturnType<typeof createPeek>;

beforeEach(() => {
    calls = [];
    peek = createPeek((on) => calls.push(on));
});

describe("hold to peek", () => {
    it("shows the preview as soon as the key goes down, hides it on release", () => {
        peek.keyDown(false);
        expect(calls).toEqual([true]);
        peek.release();
        expect(calls).toEqual([true, false]);
    });

    it("ignores auto-repeat while held", () => {
        peek.keyDown(false);
        peek.keyDown(true);
        peek.keyDown(false);
        expect(calls).toEqual([true]);
    });

    it("ends when another key goes down, and stays ended while held", () => {
        peek.keyDown(false);
        peek.otherKeyDown();
        expect(calls).toEqual([true, false]);
        peek.keyDown(true);
        peek.release();
        expect(calls).toEqual([true, false]);
    });

    it("ignores other keys and releases when not peeking", () => {
        peek.otherKeyDown();
        peek.release();
        expect(calls).toEqual([]);
    });

    it("can peek again after a release", () => {
        peek.keyDown(false);
        peek.release();
        peek.keyDown(false);
        expect(calls).toEqual([true, false, true]);
    });
});

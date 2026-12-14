import { describe, expect, it } from "vitest";

import { defaultNoteTitle } from "./note-title";

describe("defaultNoteTitle", () => {
    it("formats local date and time with zero padding", () => {
        expect(defaultNoteTitle(new Date(2026, 0, 5, 9, 7, 59))).toBe(
            "2026-01-05 09:07",
        );
    });

    it("uses the 24-hour clock", () => {
        expect(defaultNoteTitle(new Date(2026, 11, 8, 23, 49))).toBe(
            "2026-12-08 23:49",
        );
    });
});

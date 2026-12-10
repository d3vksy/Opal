import { describe, expect, it } from "vitest";

import { isNotePublic, type ShareNode } from "./share";

function tree(
    ...rows: [string, string | null, ("root" | "excluded")?][]
): Map<string, ShareNode> {
    return new Map(
        rows.map(([id, parentId, flag]) => [
            id,
            {
                id,
                parentId,
                isShareRoot: flag === "root",
                shareExcluded: flag === "excluded",
            },
        ]),
    );
}

// projects > opal (root) > roadmap, drafts (excluded) > outline
//                        > drafts > inner (root again, under the exclusion)
const notes = tree(
    ["projects", null],
    ["opal", "projects", "root"],
    ["roadmap", "opal"],
    ["drafts", "opal", "excluded"],
    ["outline", "drafts"],
    ["inner", "drafts", "root"],
    ["innerChild", "inner"],
);

describe("isNotePublic", () => {
    it("makes a share root public", () => {
        expect(isNotePublic("opal", notes, true)).toBe(true);
    });

    it("makes notes inside a share root public", () => {
        expect(isNotePublic("roadmap", notes, true)).toBe(true);
    });

    it("keeps notes above or outside any share root private", () => {
        expect(isNotePublic("projects", notes, true)).toBe(false);
    });

    it("hides an excluded note and the notes inside it", () => {
        expect(isNotePublic("drafts", notes, true)).toBe(false);
        expect(isNotePublic("outline", notes, true)).toBe(false);
    });

    it("lets a share root inside an excluded branch publish again", () => {
        expect(isNotePublic("inner", notes, true)).toBe(true);
        expect(isNotePublic("innerChild", notes, true)).toBe(true);
    });

    it("treats a note that is both root and excluded as private", () => {
        const both = new Map(notes);
        both.set("opal", { ...notes.get("opal")!, shareExcluded: true });
        expect(isNotePublic("opal", both, true)).toBe(false);
        expect(isNotePublic("roadmap", both, true)).toBe(false);
    });

    it("makes everything private while public pages are off", () => {
        expect(isNotePublic("opal", notes, false)).toBe(false);
        expect(isNotePublic("roadmap", notes, false)).toBe(false);
    });

    it("treats unknown notes and broken parent chains as private", () => {
        expect(isNotePublic("missing", notes, true)).toBe(false);
        const orphan = tree(["a", "gone"]);
        expect(isNotePublic("a", orphan, true)).toBe(false);
    });

    it("stops on a parent cycle", () => {
        const cycle = tree(["a", "b"], ["b", "a"]);
        expect(isNotePublic("a", cycle, true)).toBe(false);
    });
});

import { describe, expect, it } from "vitest";

import {
    isNotePublic,
    publicPath,
    shareChangeOnMove,
    shareCounts,
    shareRootsMergedByMove,
    shareRootsWithin,
    shareState,
    slugify,
    type ShareNode,
} from "./share";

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

describe("shareChangeOnMove", () => {
    it("is null when the move keeps the note as public or private as it was", () => {
        expect(shareChangeOnMove("roadmap", "opal", notes, true)).toBeNull();
        expect(shareChangeOnMove("projects", null, notes, true)).toBeNull();
        expect(
            shareChangeOnMove("outline", "projects", notes, true),
        ).toBeNull();
    });

    it("names the share root a note leaves", () => {
        const change = shareChangeOnMove("roadmap", "projects", notes, true);
        expect(change?.publish).toBe(false);
        expect(change?.because?.id).toBe("opal");
    });

    it("names the excluded note a public note moves into", () => {
        const change = shareChangeOnMove("roadmap", "drafts", notes, true);
        expect(change?.publish).toBe(false);
        expect(change?.because?.id).toBe("drafts");
    });

    it("names the share root a private note joins", () => {
        const change = shareChangeOnMove("outline", "opal", notes, true);
        expect(change?.publish).toBe(true);
        expect(change?.because?.id).toBe("opal");
    });

    it("never asks while public pages are off", () => {
        expect(
            shareChangeOnMove("roadmap", "projects", notes, false),
        ).toBeNull();
    });
});

describe("shareState", () => {
    it("tells a share root from the notes it publishes", () => {
        expect(shareState("opal", notes)).toEqual({ kind: "root" });
        expect(shareState("roadmap", notes)).toEqual({
            kind: "inh",
            root: notes.get("opal"),
        });
    });

    it("keeps notes outside any share root private", () => {
        expect(shareState("projects", notes)).toEqual({ kind: "priv" });
    });

    it("tells a hidden note from the notes hidden with it", () => {
        expect(shareState("drafts", notes)).toEqual({
            kind: "exc",
            root: notes.get("opal"),
        });
        expect(shareState("outline", notes)).toEqual({
            kind: "under",
            hiddenBy: notes.get("drafts"),
        });
    });

    it("treats a hidden note outside any share root as private", () => {
        const loose = tree(["a", null, "excluded"], ["b", "a"]);
        expect(shareState("a", loose)).toEqual({ kind: "priv" });
        expect(shareState("b", loose)).toEqual({ kind: "priv" });
    });
});

describe("shareCounts", () => {
    it("counts the public and hidden notes inside a share root", () => {
        // roadmap is public; drafts, outline are hidden; inner and its
        // child publish again.
        expect(shareCounts("opal", notes)).toEqual({
            publicCount: 3,
            hiddenCount: 2,
        });
    });

    it("is zero for a note with nothing inside", () => {
        expect(shareCounts("roadmap", notes)).toEqual({
            publicCount: 0,
            hiddenCount: 0,
        });
    });
});

describe("slugify (O2–O4, provisional)", () => {
    it("lower-cases and joins words with hyphens", () => {
        expect(slugify("Side ideas", "x")).toBe("side-ideas");
        expect(slugify("  Data   model ", "x")).toBe("data-model");
    });

    it("drops other characters and collapses hyphens", () => {
        expect(slugify("Q&A — notes!", "x")).toBe("qa-notes");
        expect(slugify("--a--b--", "x")).toBe("a-b");
    });

    it("keeps Hangul for now", () => {
        expect(slugify("회의 노트", "x")).toBe("회의-노트");
    });

    it("falls back to the id's first 8 characters", () => {
        expect(slugify("!!!", "0123456789abcdef")).toBe("01234567");
        expect(slugify("", "abc")).toBe("abc");
    });
});

describe("publicPath", () => {
    const titled = new Map(
        [...notes.values()].map((node) => [
            node.id,
            { ...node, title: node.id === "opal" ? "Opal" : `${node.id} note` },
        ]),
    );

    it("starts at the share root", () => {
        expect(publicPath("opal", titled, "d3vksy")).toBe("@d3vksy/opal");
        expect(publicPath("roadmap", titled, "d3vksy")).toBe(
            "@d3vksy/opal/roadmap-note",
        );
    });

    it("gives a private note the path it would get when published", () => {
        expect(publicPath("projects", titled, "d3vksy")).toBe(
            "@d3vksy/projects-note",
        );
    });
});

describe("merging share roots (S11)", () => {
    // top > a (root) > a1, b (root) > b1 (excluded); top > c (root)
    const nested = tree(
        ["top", null],
        ["a", "top", "root"],
        ["a1", "a"],
        ["b", "a1", "root"],
        ["b1", "b", "excluded"],
        ["c", "top", "root"],
        ["pub", null, "root"],
        ["pubChild", "pub"],
        ["hid", "pub", "excluded"],
        ["hidRoot", "hid", "root"],
    );

    it("finds the share roots inside a note", () => {
        expect(shareRootsWithin("top", nested).sort()).toEqual(["a", "b", "c"]);
        expect(shareRootsWithin("a", nested)).toEqual(["b"]);
        expect(shareRootsWithin("a", nested, true).sort()).toEqual(["a", "b"]);
        expect(shareRootsWithin("a1", nested)).toEqual(["b"]);
    });

    it("leaves share roots inside a hidden note as shares of their own", () => {
        expect(shareRootsWithin("pub", nested)).toEqual([]);
        // Shown again, the hidden note would reach them.
        expect(shareRootsWithin("hid", nested)).toEqual(["hidRoot"]);
        expect(shareRootsWithin("hid", nested, true)).toEqual([]);
    });

    it("merges the moved roots into a published branch", () => {
        expect(shareRootsMergedByMove("a", "pub", nested).sort()).toEqual([
            "a",
            "b",
        ]);
        expect(shareRootsMergedByMove("a1", "pubChild", nested)).toEqual(["b"]);
    });

    it("merges nothing outside a published branch or into a hidden one", () => {
        expect(shareRootsMergedByMove("a", "top", nested)).toEqual([]);
        expect(shareRootsMergedByMove("a", null, nested)).toEqual([]);
        expect(shareRootsMergedByMove("a", "hid", nested)).toEqual([]);
    });
});

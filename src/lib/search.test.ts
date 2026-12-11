import { describe, expect, it } from "vitest";

import {
    matchTitle,
    SEARCH_LIMIT,
    searchTerms,
    searchTitles,
    type SearchNode,
} from "./search";

const note = (
    id: string,
    title: string,
    parentId: string | null = null,
    sortKey = id,
): SearchNode => ({ id, title, parentId, sortKey });

describe("searchTerms", () => {
    it("splits on spaces, lower-cases and drops repeats", () => {
        expect(searchTerms("  Road  MAP road ")).toEqual(["road", "map"]);
        expect(searchTerms("   ")).toEqual([]);
    });

    it("normalizes to NFC", () => {
        expect(searchTerms("회의".normalize("NFD"))).toEqual(["회의"]);
    });
});

describe("matchTitle", () => {
    it("needs every term", () => {
        expect(matchTitle("Roadmap v0", ["road", "v0"])).not.toBeNull();
        expect(matchTitle("Roadmap", ["road", "v0"])).toBeNull();
    });

    it("marks every match, merged and in order", () => {
        expect(matchTitle("Road to road", ["road"])?.ranges).toEqual([
            [0, 4],
            [8, 12],
        ]);
        expect(matchTitle("Roadmap", ["road", "oadm"])?.ranges).toEqual([
            [0, 5],
        ]);
    });

    it("matches Hangul inside words", () => {
        expect(matchTitle("주간 회의록", ["회의"])).toEqual({
            ranges: [[3, 5]],
            rank: 1,
        });
        expect(matchTitle("정기회의", ["회의"])?.rank).toBe(2);
    });

    it("ranks starts, then word starts, then the rest", () => {
        expect(matchTitle("Roadmap", ["road"])?.rank).toBe(0);
        expect(matchTitle("Data model", ["data", "model"])?.rank).toBe(0);
        expect(matchTitle("My roadmap", ["road"])?.rank).toBe(1);
        expect(matchTitle("Railroad", ["road"])?.rank).toBe(2);
    });

    it("folds case the same way in titles and queries", () => {
        expect(matchTitle("ΟΔΟΣ", searchTerms("ΟΔΟΣ"))).not.toBeNull();
        expect(matchTitle("ΟΔΟΣ", searchTerms("οδος"))).not.toBeNull();
        expect(matchTitle("İstanbul", searchTerms("istanbul"))?.ranges).toEqual(
            [[0, 8]],
        );
        expect(matchTitle("İstanbul", searchTerms("i"))?.ranges).toEqual([
            [0, 1],
        ]);
    });

    it("marks whole characters, marks and surrogate pairs included", () => {
        const marked = "x\u0323\u0304y";
        expect(matchTitle(marked, ["x"])?.ranges).toEqual([[0, 3]]);
        expect(matchTitle("𠀀abc 𠀀", ["𠀀"])?.ranges).toEqual([
            [0, 2],
            [6, 8],
        ]);
    });

    it("treats a match after an astral letter as inside a word", () => {
        expect(matchTitle("𠀀abc", ["abc"])?.rank).toBe(2);
    });

    it("keeps offsets right when lower case changes the length", () => {
        // "İ" lower-cases to two code units.
        expect(matchTitle("İstanbul notes", ["notes"])?.ranges).toEqual([
            [9, 14],
        ]);
    });
});

describe("searchTitles", () => {
    const notes = [
        note("projects", "Projects", null, "a"),
        note("opal", "Opal", "projects", "a"),
        note("roadmap", "Roadmap", "opal", "a"),
        note("drafts", "Drafts", "opal", "b"),
        note("v0", "Roadmap v0", "drafts", "a"),
        note("rail", "Railroad trip", null, "b"),
        note("mine", "My road", null, "c"),
        note("empty", "", null, "d"),
    ];

    it("lists matches with their parents' titles, ranked", () => {
        expect(searchTitles(notes, "road")).toEqual([
            {
                id: "roadmap",
                title: "Roadmap",
                path: ["Projects", "Opal"],
                ranges: [[0, 4]],
            },
            {
                id: "v0",
                title: "Roadmap v0",
                path: ["Projects", "Opal", "Drafts"],
                ranges: [[0, 4]],
            },
            { id: "mine", title: "My road", path: [], ranges: [[3, 7]] },
            {
                id: "rail",
                title: "Railroad trip",
                path: [],
                ranges: [[4, 8]],
            },
        ]);
    });

    it("finds untitled notes by their shown title", () => {
        expect(searchTitles(notes, "untit").map((r) => r.id)).toEqual([
            "empty",
        ]);
    });

    it("returns nothing for an empty query or no match", () => {
        expect(searchTitles(notes, " ")).toEqual([]);
        expect(searchTitles(notes, "zzz")).toEqual([]);
    });

    it(`stops at ${SEARCH_LIMIT}`, () => {
        const many = Array.from({ length: 60 }, (_, i) =>
            note(`n${i}`, `Note ${i}`, null, String(i).padStart(2, "0")),
        );
        const found = searchTitles(many, "note");
        expect(found).toHaveLength(SEARCH_LIMIT);
        expect(found[0].id).toBe("n0");
    });
});

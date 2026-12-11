import { describe, expect, it } from "vitest";

import {
    historyAfter,
    nextShareSlug,
    notePath,
    publicPaths,
    resolvePublicPath,
    slugFits,
    slugify,
    uniqueSlug,
    withSlugs,
    type PathNode,
} from "./public-path";

describe("slugify (O2/O3)", () => {
    it("lower-cases and turns other characters into single hyphens", () => {
        expect(slugify("Side ideas")).toBe("side-ideas");
        expect(slugify("  Data   model ")).toBe("data-model");
        expect(slugify("Q&A — notes!")).toBe("q-a-notes");
        expect(slugify("--a--b--")).toBe("a-b");
    });

    it("keeps letters of any language, after NFC", () => {
        expect(slugify("회의 노트")).toBe("회의-노트");
        // Hangul typed as separate jamo (NFD) becomes the same syllables.
        expect(slugify("회의".normalize("NFD"))).toBe("회의");
        expect(slugify("Ünïcode Café")).toBe("ünïcode-café");
    });

    it("turns a time title into dashes", () => {
        expect(slugify("2026-12-09 09:41")).toBe("2026-12-09-09-41");
    });

    it("is at most 80 characters, and untitled when empty", () => {
        const long = slugify("a".repeat(79) + " b");
        expect(long).toBe("a".repeat(79));
        expect(slugify("가".repeat(100))).toHaveLength(80);
        expect(slugify("")).toBe("untitled");
        expect(slugify("!!!")).toBe("untitled");
    });
});

describe("unique slugs", () => {
    it("adds -2, -3 when taken", () => {
        expect(uniqueSlug("plan", new Set())).toBe("plan");
        expect(uniqueSlug("plan", new Set(["plan"]))).toBe("plan-2");
        expect(uniqueSlug("plan", new Set(["plan", "plan-2"]))).toBe("plan-3");
        expect(uniqueSlug("a".repeat(80), new Set(["a".repeat(80)]))).toBe(
            "a".repeat(78) + "-2",
        );
    });

    it("keeps a slug whose title still fits it", () => {
        expect(slugFits("plan", "Plan")).toBe(true);
        expect(slugFits("plan-2", "PLAN")).toBe(true);
        expect(slugFits("plan", "Plans")).toBe(false);
        expect(slugFits("plan-2", "Roadmap")).toBe(false);
        expect(slugFits("chapter-2", "Chapter 3")).toBe(false);
        expect(slugFits("foo-2", "Foobar")).toBe(false);
        expect(slugFits("a".repeat(78) + "-2", "a".repeat(90))).toBe(true);
    });
});

type Row = [
    id: string,
    parentId: string | null,
    title: string,
    flag?: "root" | "excluded",
];

function notes(...rows: Row[]): PathNode[] {
    return withSlugs(
        rows.map(([id, parentId, title, flag]) => ({
            id,
            parentId,
            title,
            isShareRoot: flag === "root",
            shareExcluded: flag === "excluded",
            slug: null,
            shareSlug: null,
        })),
    );
}
const byId = (list: PathNode[]) => new Map(list.map((n) => [n.id, n]));

// projects > opal (root) > roadmap, model, drafts (hidden) > outline
// study > pg (root "Postgres") > indexes
const seed = notes(
    ["projects", null, "Projects"],
    ["opal", "projects", "Opal", "root"],
    ["roadmap", "opal", "Roadmap"],
    ["model", "opal", "Data model"],
    ["drafts", "opal", "Drafts", "excluded"],
    ["outline", "drafts", "Old outline"],
    ["study", null, "Study"],
    ["pg", "study", "Postgres", "root"],
    ["pgi", "pg", "Indexes"],
);

describe("note paths", () => {
    it("gives siblings, and share roots, unique slugs in id order", () => {
        const list = notes(
            ["a", null, "Plan"],
            ["b", null, "plan"],
            ["c", "a", "x"],
            ["d", "b", "x"],
        );
        expect(list.map((n) => n.slug)).toEqual(["plan", "plan-2", "x", "x"]);
        const roots = notes(
            ["r1", null, "Notes", "root"],
            ["p", null, "Folder"],
            ["r2", "p", "Notes", "root"],
        );
        expect(roots.map((n) => n.shareSlug)).toEqual([
            "notes",
            null,
            "notes-2",
        ]);
    });

    it("runs from the share slug down", () => {
        const nodes = byId(seed);
        expect(notePath("opal", nodes)).toBe("opal");
        expect(notePath("model", nodes)).toBe("opal/data-model");
        expect(notePath("outline", nodes)).toBe("opal/drafts/old-outline");
        expect(notePath("pgi", nodes)).toBe("postgres/indexes");
    });

    it("gives a private note the path it would get when published", () => {
        const nodes = byId(seed);
        expect(notePath("study", nodes)).toBe("study");
        const clash = byId(
            notes(["r", null, "Opal", "root"], ["x", null, "Opal"]),
        );
        expect(nextShareSlug("x", clash)).toBe("opal-2");
        expect(notePath("x", clash)).toBe("opal-2");
    });

    it("lists only public notes", () => {
        expect([...publicPaths(byId(seed)).keys()].sort()).toEqual([
            "model",
            "opal",
            "pg",
            "pgi",
            "roadmap",
        ]);
    });
});

describe("slug history", () => {
    const before = new Map([
        ["opal", "opal"],
        ["roadmap", "opal/roadmap"],
    ]);
    const after = new Map([
        ["opal", "projects/opal"],
        ["roadmap", "projects/opal/roadmap"],
        ["projects", "projects"],
    ]);

    it("keeps the old path of each public note that moved", () => {
        expect(historyAfter([], before, after)).toEqual([
            { noteId: "opal", path: "opal" },
            { noteId: "roadmap", path: "opal/roadmap" },
        ]);
    });

    it("gives a reused old path to the latest note", () => {
        const history = [{ noteId: "other", path: "opal" }];
        expect(
            historyAfter(
                history,
                new Map([["opal", "opal"]]),
                new Map([["opal", "x"]]),
            ),
        ).toEqual([{ noteId: "opal", path: "opal" }]);
    });

    it("takes back what the undone change recorded", () => {
        const recorded = historyAfter([], before, after);
        expect(historyAfter(recorded, after, before, true)).toEqual([]);
    });
});

describe("resolving a public path", () => {
    const nodes = byId(seed);
    const history = [
        { noteId: "opal", path: "old-opal" },
        { noteId: "roadmap", path: "opal/plan" },
    ];
    const resolve = (path: string) =>
        resolvePublicPath(path.split("/"), nodes, history);

    it("finds a public note", () => {
        expect(resolve("opal")).toEqual({ kind: "note", id: "opal" });
        expect(resolve("opal/roadmap")).toEqual({
            kind: "note",
            id: "roadmap",
        });
    });

    it("redirects a path that differs only in case", () => {
        expect(resolve("Opal/Roadmap")).toEqual({
            kind: "redirect",
            path: "opal/roadmap",
        });
    });

    it("redirects an old path, with the rest of it", () => {
        expect(resolve("opal/plan")).toEqual({
            kind: "redirect",
            path: "opal/roadmap",
        });
        // An old root path: the notes inside follow it.
        expect(resolve("old-opal/data-model")).toEqual({
            kind: "redirect",
            path: "opal/data-model",
        });
    });

    it("finds nothing hidden, private or unknown", () => {
        expect(resolve("opal/drafts")).toEqual({ kind: "not_found" });
        expect(resolve("opal/drafts/old-outline")).toEqual({
            kind: "not_found",
        });
        expect(resolve("projects")).toEqual({ kind: "not_found" });
        expect(resolve("nothing/here")).toEqual({ kind: "not_found" });
        expect(resolve("old-opal/nothing")).toEqual({ kind: "not_found" });
    });
});

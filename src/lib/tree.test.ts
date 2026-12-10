import { describe, expect, it } from "vitest";

import {
    ancestorIds,
    dragRows,
    focusPath,
    isWithin,
    noteAfterDelete,
    placeAfter,
    placeFirstIn,
    placeProjected,
    planDropAtEnd,
    projectDrop,
    resolveFocus,
    subtreeIds,
    visibleRows,
    type Placement,
    type TreeNode,
} from "./tree";

// a (c) > a1 (c), a2 (n) > a2x (n)
// b (n)
// c (u)
const items: TreeNode[] = [
    { id: "a", parentId: null, sortKey: "c" },
    { id: "a1", parentId: "a", sortKey: "c" },
    { id: "a2", parentId: "a", sortKey: "n" },
    { id: "a2x", parentId: "a2", sortKey: "n" },
    { id: "b", parentId: null, sortKey: "n" },
    { id: "c", parentId: null, sortKey: "u" },
];
const byId = new Map(items.map((item) => [item.id, item]));

function orderAfter(id: string, placement: Placement | null) {
    if (!placement) throw new Error("no placement");
    const moved = items.map((item) =>
        item.id === id ? { ...item, ...placement } : item,
    );
    return moved
        .filter((item) => item.parentId === placement.parentId)
        .sort((x, y) => (x.sortKey < y.sortKey ? -1 : 1))
        .map((item) => item.id);
}

describe("tree structure", () => {
    it("lists ancestors from the parent up", () => {
        expect(ancestorIds(byId, "a2x")).toEqual(["a2", "a"]);
        expect(ancestorIds(byId, "b")).toEqual([]);
    });

    it("stops at a loop instead of running forever", () => {
        const loop = new Map([
            ["x", { id: "x", parentId: "y", sortKey: "n" }],
            ["y", { id: "y", parentId: "x", sortKey: "n" }],
        ]);
        expect(ancestorIds(loop, "x")).toEqual(["y"]);
    });

    it("knows what is inside a note", () => {
        expect(isWithin(byId, "a2x", "a")).toBe(true);
        expect(isWithin(byId, "a", "a")).toBe(true);
        expect(isWithin(byId, "a", "a2x")).toBe(false);
        expect(subtreeIds(items, "a").sort()).toEqual(["a", "a1", "a2", "a2x"]);
        expect(subtreeIds(items, "b")).toEqual(["b"]);
    });

    it("shows children only of expanded notes", () => {
        const rows = visibleRows(items, new Set(["a"]));
        expect(
            rows.map((row) => [row.item.id, row.level, row.hasChildren]),
        ).toEqual([
            ["a", 1, true],
            ["a1", 2, false],
            ["a2", 2, true],
            ["b", 1, false],
            ["c", 1, false],
        ]);
    });
});

describe("dragging a row (sortable tree projection)", () => {
    // Shown with a and a2 expanded: a, a1, a2, a2x, b, c.
    const open = new Set(["a", "a2"]);
    const rows = (id: string, expanded: ReadonlySet<string> = open) =>
        dragRows(items, expanded, id);
    const drop = (id: string, overId: string, steps: number) =>
        projectDrop(rows(id), id, overId, steps);

    it("leaves out the notes inside the dragged one", () => {
        expect(rows("a").map((row) => row.id)).toEqual(["a", "b", "c"]);
        expect(rows("a2").map((row) => row.id)).toEqual([
            "a",
            "a1",
            "a2",
            "b",
            "c",
        ]);
    });

    it("reorders at the same level", () => {
        const projection = drop("c", "b", 0);
        expect(projection).toEqual({ level: 1, parentId: null, afterId: "a" });
        expect(
            orderAfter("c", placeProjected(items, "c", projection!)),
        ).toEqual(["a", "c", "b"]);
    });

    it("goes a level deeper per step right, at most below the row above", () => {
        expect(drop("c", "b", 1)).toEqual({
            level: 2,
            parentId: "a",
            afterId: "a2",
        });
        expect(drop("c", "b", 2)).toEqual({
            level: 3,
            parentId: "a2",
            afterId: "a2x",
        });
        expect(drop("c", "b", 9)).toEqual({
            level: 4,
            parentId: "a2x",
            afterId: null,
        });
    });

    it("goes a level out per step left, at least to the row below", () => {
        expect(drop("a2x", "a2x", -1)).toEqual({
            level: 2,
            parentId: "a",
            afterId: "a2",
        });
        expect(drop("a2x", "a2x", -9)).toEqual({
            level: 1,
            parentId: null,
            afterId: "a",
        });
        // a2 follows a1, so a1 can't leave a from there.
        const stays = drop("a1", "a1", -1);
        expect(stays).toEqual({ level: 2, parentId: "a", afterId: null });
        expect(placeProjected(items, "a1", stays!)).toBeNull();
    });

    it("puts a note first inside a collapsed note", () => {
        const projection = projectDrop(rows("b", new Set()), "b", "b", 1);
        expect(projection).toEqual({ level: 2, parentId: "a", afterId: null });
        expect(
            orderAfter("b", placeProjected(items, "b", projection!)),
        ).toEqual(["b", "a1", "a2"]);
    });

    it("never places a note inside itself", () => {
        expect(
            placeProjected(items, "a", {
                level: 3,
                parentId: "a2",
                afterId: null,
            }),
        ).toBeNull();
        expect(drop("a", "nope", 0)).toBeNull();
    });
});

describe("focus on a note", () => {
    const open = new Set(["a", "a2"]);

    it("shows only the notes inside it, from level 1", () => {
        expect(
            visibleRows(items, open, "a").map(
                (row) => `${row.item.id}:${row.level}`,
            ),
        ).toEqual(["a1:1", "a2:1", "a2x:2"]);
    });

    it("gives the path from the top to the focused note", () => {
        expect(focusPath(byId, "a2")).toEqual(["a", "a2"]);
        expect(focusPath(byId, "b")).toEqual(["b"]);
    });

    it("ends with a deleted note and stays with a moved one", () => {
        expect(resolveFocus(items, "a2")).toBe("a2");
        expect(resolveFocus(items, "gone")).toBeNull();
        const moved = items.map((item) =>
            item.id === "a2" ? { ...item, parentId: "b" } : item,
        );
        expect(resolveFocus(moved, "a2")).toBe("a2");
        expect(focusPath(new Map(moved.map((i) => [i.id, i])), "a2")).toEqual([
            "b",
            "a2",
        ]);
    });

    it("drags within it: level 1 is inside the focused note", () => {
        const rows = dragRows(items, open, "a2x", "a");
        expect(rows.map((row) => row.id)).toEqual(["a1", "a2", "a2x"]);
        const out = projectDrop(rows, "a2x", "a2x", -1, "a");
        expect(out).toEqual({ level: 1, parentId: "a", afterId: "a2" });
        expect(orderAfter("a2x", placeProjected(items, "a2x", out!))).toEqual([
            "a1",
            "a2",
            "a2x",
        ]);
    });

    it("drops below the last row at the end of the focused note", () => {
        expect(orderAfter("c", planDropAtEnd(items, "c", "a"))).toEqual([
            "a1",
            "a2",
            "c",
        ]);
        expect(planDropAtEnd(items, "a2", "a")).toBeNull();
        expect(planDropAtEnd(items, "a", "a2")).toBeNull();
    });
});

describe("planDropAtEnd", () => {
    it("puts a nested or top-level note last at the top level", () => {
        expect(orderAfter("a2x", planDropAtEnd(items, "a2x"))).toEqual([
            "a",
            "b",
            "c",
            "a2x",
        ]);
        expect(orderAfter("a", planDropAtEnd(items, "a"))).toEqual([
            "b",
            "c",
            "a",
        ]);
    });

    it("ignores the note that is already last", () => {
        expect(planDropAtEnd(items, "c")).toBeNull();
    });
});

describe("noteAfterDelete", () => {
    it("opens the parent of a nested note", () => {
        expect(noteAfterDelete(items, "a2x")).toBe("a2");
    });

    it("opens the next top-level note, else the previous one", () => {
        expect(noteAfterDelete(items, "a")).toBe("b");
        expect(noteAfterDelete(items, "c")).toBe("b");
    });

    it("opens nothing when no note is left", () => {
        expect(noteAfterDelete([items[0]], "a")).toBeNull();
    });
});

describe("new note placement", () => {
    const orderWith = (placement: {
        parentId: string | null;
        sortKey: string;
    }) =>
        [...items, { id: "new", ...placement }]
            .filter((item) => item.parentId === placement.parentId)
            .sort((x, y) => (x.sortKey < y.sortKey ? -1 : 1))
            .map((item) => item.id);

    it("goes right below a note, also after the last one", () => {
        expect(orderWith(placeAfter(items, "a1"))).toEqual(["a1", "new", "a2"]);
        expect(orderWith(placeAfter(items, "c"))).toEqual([
            "a",
            "b",
            "c",
            "new",
        ]);
    });

    it("goes first inside a note, also one without children", () => {
        expect(orderWith(placeFirstIn(items, "a"))).toEqual([
            "new",
            "a1",
            "a2",
        ]);
        expect(orderWith(placeFirstIn(items, "b"))).toEqual(["new"]);
    });
});

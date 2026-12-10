// Pure helpers for the note tree (S09, S10): structure, drag placement and
// the note to open after a delete. `items` is every note, in any order.

import { keyBefore, keyBetween } from "./sort-key";

export type TreeNode = { id: string; parentId: string | null; sortKey: string };

export type Placement = { parentId: string | null; sortKey: string };

function bySortKey(a: TreeNode, b: TreeNode) {
    return a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;
}

export function childrenOf<T extends TreeNode>(
    items: readonly T[],
    parentId: string | null,
): T[] {
    return items.filter((item) => item.parentId === parentId).sort(bySortKey);
}

/** Parent first, then up to the top. Stops at a missing note or a loop. */
export function ancestorIds(
    byId: ReadonlyMap<string, TreeNode>,
    id: string,
): string[] {
    const ids: string[] = [];
    const seen = new Set([id]);
    for (
        let parent = byId.get(id)?.parentId ?? null;
        parent !== null && !seen.has(parent) && byId.has(parent);
        parent = byId.get(parent)!.parentId
    ) {
        seen.add(parent);
        ids.push(parent);
    }
    return ids;
}

/** Whether `id` is `ancestorId` or somewhere inside it. */
export function isWithin(
    byId: ReadonlyMap<string, TreeNode>,
    id: string,
    ancestorId: string,
): boolean {
    return id === ancestorId || ancestorIds(byId, id).includes(ancestorId);
}

/** The note and every note inside it. */
export function subtreeIds(items: readonly TreeNode[], id: string): string[] {
    const ids = [id];
    for (let i = 0; i < ids.length; i += 1) {
        for (const item of items) {
            if (item.parentId === ids[i] && !ids.includes(item.id)) {
                ids.push(item.id);
            }
        }
    }
    return ids;
}

/** Top of `parentId`'s children (O8: new and moved-in notes go first). */
export function placeFirstIn(
    items: readonly TreeNode[],
    parentId: string | null,
): Placement {
    const first = childrenOf(items, parentId)[0];
    return { parentId, sortKey: keyBefore(first?.sortKey ?? null) };
}

/** Right below `id`, among its siblings. */
export function placeAfter(items: readonly TreeNode[], id: string): Placement {
    const note = items.find((item) => item.id === id);
    if (!note) throw new Error(`Unknown note: ${id}`);
    const siblings = childrenOf(items, note.parentId);
    const next = siblings[siblings.indexOf(note) + 1];
    return {
        parentId: note.parentId,
        sortKey: keyBetween(note.sortKey, next?.sortKey ?? null),
    };
}

/** A shown row while a note is dragged. */
export type DragRow = { id: string; parentId: string | null; level: number };

/**
 * The rows to sort while `id` is dragged: the notes inside it go with it.
 * `rootId` is the focused note (S09 focus), whose notes are the top level.
 */
export function dragRows(
    items: readonly TreeNode[],
    expanded: ReadonlySet<string>,
    id: string,
    rootId: string | null = null,
): DragRow[] {
    const inside = new Set(subtreeIds(items, id).slice(1));
    return visibleRows(items, expanded, rootId)
        .filter((row) => !inside.has(row.item.id))
        .map(({ item, level }) => ({
            id: item.id,
            parentId: item.parentId,
            level,
        }));
}

/** Where a dragged note would land: its level, parent and sibling above. */
export type Projection = {
    level: number;
    parentId: string | null;
    afterId: string | null;
};

/**
 * Where `activeId` lands when its row takes `overId`'s place and the
 * pointer went `steps` indent steps right (left when negative), as in
 * dnd-kit's sortable tree: at most one level deeper than the row above,
 * at least the level of the row below. Level 1 is inside `rootId`.
 */
export function projectDrop(
    rows: readonly DragRow[],
    activeId: string,
    overId: string,
    steps: number,
    rootId: string | null = null,
): Projection | null {
    const from = rows.findIndex((row) => row.id === activeId);
    const to = rows.findIndex((row) => row.id === overId);
    if (from === -1 || to === -1) return null;
    const moved = rows.filter((row) => row.id !== activeId);
    moved.splice(to, 0, rows[from]);
    const above = moved.slice(0, to).reverse();
    const max = above[0] ? above[0].level + 1 : 1;
    const min = moved[to + 1]?.level ?? 1;
    const level = Math.max(min, Math.min(max, rows[from].level + steps));
    const parentId =
        level === 1 ? rootId : above.find((row) => row.level === level - 1)!.id;
    const sibling = above.find((row) => row.level <= level);
    return {
        level,
        parentId,
        afterId: sibling?.level === level ? sibling.id : null,
    };
}

/**
 * The move for a projection: right after `afterId` in `parentId` (first
 * when null), or null when it is not allowed (inside itself) or changes
 * nothing.
 */
export function placeProjected(
    items: readonly TreeNode[],
    id: string,
    { parentId, afterId }: Projection,
): Placement | null {
    const byId = new Map(items.map((item) => [item.id, item]));
    const moving = byId.get(id);
    if (!moving || (parentId !== null && isWithin(byId, parentId, id))) {
        return null;
    }
    const siblings = childrenOf(items, parentId).filter(
        (item) => item.id !== id,
    );
    const index =
        afterId === null
            ? 0
            : siblings.findIndex((item) => item.id === afterId) + 1;
    if (moving.parentId === parentId) {
        // Same spot as now: the old neighbours would surround it again.
        const current = childrenOf(items, parentId);
        if (current.indexOf(moving) === index) return null;
    }
    return {
        parentId,
        sortKey: keyBetween(
            siblings[index - 1]?.sortKey ?? null,
            siblings[index]?.sortKey ?? null,
        ),
    };
}

/**
 * Where `id` goes when dropped below the last row: the end of the top
 * level (inside `rootId` when focused), or null when it is already there
 * or that would put it inside itself.
 */
export function planDropAtEnd(
    items: readonly TreeNode[],
    id: string,
    rootId: string | null = null,
): Placement | null {
    const byId = new Map(items.map((item) => [item.id, item]));
    if (!byId.has(id) || (rootId !== null && isWithin(byId, rootId, id))) {
        return null;
    }
    const roots = childrenOf(items, rootId);
    const last = roots[roots.length - 1];
    if (last?.id === id) return null;
    return {
        parentId: rootId,
        sortKey: keyBetween(last?.sortKey ?? null, null),
    };
}

/**
 * The note the tree is focused on (S09 focus), or null for all notes: a
 * deleted note ends the focus, a moved one keeps it.
 */
export function resolveFocus(
    items: readonly TreeNode[],
    focusId: string | null,
): string | null {
    return focusId !== null && items.some((item) => item.id === focusId)
        ? focusId
        : null;
}

/** The focus path, top first: the focused note and the notes above it. */
export function focusPath(
    byId: ReadonlyMap<string, TreeNode>,
    focusId: string,
): string[] {
    return [...ancestorIds(byId, focusId).reverse(), focusId];
}

/**
 * The note to open after deleting `id` (O7, provisional): its parent; for
 * a top-level note the next one, else the previous one; null when none is
 * left.
 */
export function noteAfterDelete(
    items: readonly TreeNode[],
    id: string,
): string | null {
    const note = items.find((item) => item.id === id);
    if (!note) return null;
    if (note.parentId !== null) return note.parentId;
    const roots = childrenOf(items, null);
    const at = roots.findIndex((item) => item.id === id);
    return (roots[at + 1] ?? roots[at - 1])?.id ?? null;
}

export type VisibleRow<T> = { item: T; level: number; hasChildren: boolean };

/**
 * The rows shown in the tree, top to bottom, given the expanded notes:
 * every note, or only those inside `rootId` (focused) from level 1.
 */
export function visibleRows<T extends TreeNode>(
    items: readonly T[],
    expanded: ReadonlySet<string>,
    rootId: string | null = null,
): VisibleRow<T>[] {
    const rows: VisibleRow<T>[] = [];
    const seen = new Set<string>();
    const visit = (parentId: string | null, level: number) => {
        for (const item of childrenOf(items, parentId)) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            const hasChildren = items.some((i) => i.parentId === item.id);
            rows.push({ item, level, hasChildren });
            if (hasChildren && expanded.has(item.id)) visit(item.id, level + 1);
        }
    };
    if (rootId !== null) seen.add(rootId);
    visit(rootId, 1);
    return rows;
}

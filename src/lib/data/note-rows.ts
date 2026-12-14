// Reading an owner's note tree from the database, shared by the note
// actions (notes-actions.ts) and the public pages (public-pages.ts).
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { noteSlugHistory, notes } from "@/db/schema";

import type { NoteTreeItem } from "./notes";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A note as a change works on it: the tree entry and when it was edited. */
export type TreeNote = NoteTreeItem & { updatedAt: string; content?: string };

export const treeColumns = {
    id: notes.id,
    parentId: notes.parentId,
    title: notes.title,
    sortKey: notes.sortKey,
    pinnedAt: notes.pinnedAt,
    isShareRoot: notes.isShareRoot,
    shareExcluded: notes.shareExcluded,
    slug: notes.slug,
    shareSlug: notes.shareSlug,
    updatedAt: notes.updatedAt,
};

type TreeRow = Pick<typeof notes.$inferSelect, keyof typeof treeColumns>;

export function fromRow(row: TreeRow): TreeNote {
    return {
        ...row,
        pinnedAt: row.pinnedAt?.toISOString() ?? null,
        updatedAt: row.updatedAt.toISOString(),
    };
}

export function bySortKey(a: { sortKey: string }, b: { sortKey: string }) {
    return a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;
}

/** The owner's notes without their bodies. */
export async function loadTree(tx: Tx | typeof db, ownerId: string) {
    const rows = await tx
        .select(treeColumns)
        .from(notes)
        .where(eq(notes.ownerId, ownerId));
    return rows.map(fromRow);
}

export async function loadHistory(tx: Tx | typeof db, ownerId: string) {
    return tx
        .select({ noteId: noteSlugHistory.noteId, path: noteSlugHistory.path })
        .from(noteSlugHistory)
        .where(eq(noteSlugHistory.ownerId, ownerId));
}

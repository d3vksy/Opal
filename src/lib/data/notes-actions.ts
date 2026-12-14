"use server";
// Notes in the database, for the signed-in owner. Every change loads the
// owner's tree (without note bodies), applies the same rules the tree
// helpers define (lib/share.ts, lib/public-path.ts), and writes back only
// what changed. Changes run one at a time per owner: each locks the
// owner's user row first, so slugs and the slug history stay consistent.
// Call these through lib/data/notes.ts, which turns failures into results.
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { noteSlugHistory, notes, user } from "@/db/schema";

import {
    historyAfter,
    nextShareSlug,
    publicPaths,
    resolvePublicPath,
    slugFits,
    slugify,
    uniqueSlug,
} from "../public-path";
import {
    shareRootsMergedByMove,
    shareRootsWithin,
    shareState,
    type ShareState,
} from "../share";
import { exportFiles, type ExportFile } from "../export-files";
import type { SlugHistoryEntry } from "../slug-history";
import { keyBefore } from "../sort-key";
import { isWithin, subtreeIds } from "../tree";
import { getSessionUser, requireOwner } from "./session";
import type {
    DataErrorCode,
    DataResult,
    Note,
    NoteTreeItem,
    PublicPage,
    PublicTreeItem,
    PublishedRoot,
    ShareMerge,
} from "./notes";
import { publishedRoots, toTreeItem } from "./note-info";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A note as a change works on it: the tree entry and when it was edited. */
type TreeNote = NoteTreeItem & { updatedAt: string; content?: string };

type TreeState = { notes: TreeNote[]; history: SlugHistoryEntry[] };

// Inputs come from the browser: checked before use. A malformed id is a
// note that doesn't exist.
const id = z.uuid();
const parentId = z.uuid().nullable();
const title = z.string().max(1000);
const content = z.string().max(1_000_000);
const sortKey = z
    .string()
    .max(200)
    .regex(/^[0-9a-z]*[1-9a-z]$/);
const ids = z.array(z.uuid()).max(10_000);

const treeColumns = {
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

function fromRow(row: TreeRow): TreeNote {
    return {
        ...row,
        pinnedAt: row.pinnedAt?.toISOString() ?? null,
        updatedAt: row.updatedAt.toISOString(),
    };
}

function notFound(): { ok: false; code: DataErrorCode } {
    return { ok: false, code: "not_found" };
}

function bySortKey(a: { sortKey: string }, b: { sortKey: string }) {
    return a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;
}

async function loadTree(tx: Tx | typeof db, ownerId: string) {
    const rows = await tx
        .select(treeColumns)
        .from(notes)
        .where(eq(notes.ownerId, ownerId));
    return rows.map(fromRow);
}

async function loadHistory(tx: Tx | typeof db, ownerId: string) {
    return tx
        .select({ noteId: noteSlugHistory.noteId, path: noteSlugHistory.path })
        .from(noteSlugHistory)
        .where(eq(noteSlugHistory.ownerId, ownerId));
}

/**
 * Runs `change` on the owner's tree and slug history, then saves what it
 * changed. Nothing is saved when it returns a failure.
 */
async function mutate<T>(
    ownerId: string,
    change: (state: TreeState) => DataResult<T>,
): Promise<DataResult<T>> {
    return db.transaction(async (tx) => {
        await tx.execute(
            sql`select 1 from ${user} where ${user.id} = ${ownerId} for update`,
        );
        const before = await loadTree(tx, ownerId);
        const history = await loadHistory(tx, ownerId);
        const state: TreeState = {
            notes: before.map((n) => ({ ...n })),
            history: [...history],
        };
        const result = change(state);
        if (!result.ok) return result;
        await saveTree(tx, ownerId, before, state.notes);
        await saveHistory(tx, ownerId, history, state.history);
        return result;
    });
}

const treeFields = [
    "parentId",
    "title",
    "sortKey",
    "pinnedAt",
    "isShareRoot",
    "shareExcluded",
    "slug",
    "shareSlug",
    "updatedAt",
] as const;

function toColumns(note: TreeNote) {
    return {
        parentId: note.parentId,
        title: note.title,
        sortKey: note.sortKey,
        pinnedAt: note.pinnedAt === null ? null : new Date(note.pinnedAt),
        isShareRoot: note.isShareRoot,
        shareExcluded: note.shareExcluded,
        // Always set: every note gets a slug when it is created.
        slug: note.slug ?? slugify(note.title),
        shareSlug: note.shareSlug,
        updatedAt: new Date(note.updatedAt),
    };
}

async function saveTree(
    tx: Tx,
    ownerId: string,
    before: readonly TreeNote[],
    after: readonly TreeNote[],
) {
    const old = new Map(before.map((n) => [n.id, n]));
    const now = new Set(after.map((n) => n.id));
    const deleted = before.filter((n) => !now.has(n.id)).map((n) => n.id);
    if (deleted.length > 0) {
        await tx
            .delete(notes)
            .where(and(eq(notes.ownerId, ownerId), inArray(notes.id, deleted)));
    }
    for (const note of after) {
        const was = old.get(note.id);
        if (!was) {
            await tx.insert(notes).values({
                id: note.id,
                ownerId,
                content: note.content ?? "",
                ...toColumns(note),
            });
        } else if (treeFields.some((field) => note[field] !== was[field])) {
            await tx
                .update(notes)
                .set(toColumns(note))
                .where(and(eq(notes.ownerId, ownerId), eq(notes.id, note.id)));
        }
    }
}

async function saveHistory(
    tx: Tx,
    ownerId: string,
    before: readonly SlugHistoryEntry[],
    after: readonly SlugHistoryEntry[],
) {
    const key = (e: SlugHistoryEntry) => `${e.noteId}\n${e.path}`;
    const oldKeys = new Set(before.map(key));
    const newKeys = new Set(after.map(key));
    const removed = before.filter((e) => !newKeys.has(key(e)));
    const added = after.filter((e) => !oldKeys.has(key(e)));
    if (removed.length > 0) {
        await tx.delete(noteSlugHistory).where(
            and(
                eq(noteSlugHistory.ownerId, ownerId),
                inArray(
                    noteSlugHistory.path,
                    removed.map((e) => e.path),
                ),
            ),
        );
    }
    if (added.length > 0) {
        await tx
            .insert(noteSlugHistory)
            .values(added.map((e) => ({ ownerId, ...e })));
    }
}

// Runs `change` and keeps the slug history in step: a public note whose
// path changed leaves its old path, so its links can redirect (S01). An
// undo takes back what it recorded.
function trackingPaths(state: TreeState, undo: boolean, change: () => void) {
    const before = publicPaths(new Map(state.notes.map((n) => [n.id, n])));
    change();
    const after = publicPaths(new Map(state.notes.map((n) => [n.id, n])));
    state.history = historyAfter(state.history, before, after, undo);
}

function setShareRoots(
    rootIds: readonly string[],
    isShareRoot: boolean,
    byId: ReadonlyMap<string, TreeNote>,
) {
    for (const rootId of rootIds) {
        const root = byId.get(rootId);
        if (!root) continue;
        root.isShareRoot = isShareRoot;
        // Restored by an undo: another share may have taken its slug since.
        if (isShareRoot) {
            const taken = [...byId.values()].some(
                (n) =>
                    n.id !== root.id &&
                    n.isShareRoot &&
                    n.shareSlug === root.shareSlug,
            );
            if (root.shareSlug === null || taken) {
                root.shareSlug = nextShareSlug(root.id, byId);
            }
        }
    }
}

// The slugs taken under `parent` (besides `except`'s).
function siblingSlugs(
    tree: readonly TreeNote[],
    parent: string | null,
    except?: string,
): Set<string> {
    return new Set(
        tree
            .filter((n) => n.parentId === parent && n.id !== except)
            .flatMap((n) => (n.slug === null ? [] : [n.slug])),
    );
}

// A new title gets a new slug (and share slug) when the old one no longer
// stands for it.
function rename(note: TreeNote, newTitle: string, tree: readonly TreeNote[]) {
    note.title = newTitle;
    if (note.slug === null || !slugFits(note.slug, newTitle)) {
        const taken = siblingSlugs(tree, note.parentId, note.id);
        note.slug = uniqueSlug(slugify(newTitle), taken);
    }
    if (
        note.isShareRoot &&
        (note.shareSlug === null || !slugFits(note.shareSlug, newTitle))
    ) {
        note.shareSlug = nextShareSlug(
            note.id,
            new Map(tree.map((n) => [n.id, n])),
        );
    }
}

/** Every note the owner has, without content, in sort-key order. */
export async function getNoteTree(): Promise<DataResult<NoteTreeItem[]>> {
    const owner = await requireOwner();
    const tree = await loadTree(db, owner.id);
    return { ok: true, data: tree.map(toTreeItem).sort(bySortKey) };
}

export async function getNote(noteId: unknown): Promise<DataResult<Note>> {
    const owner = await requireOwner();
    const parsed = id.safeParse(noteId);
    if (!parsed.success) return notFound();
    const [row] = await db
        .select({ ...treeColumns, content: notes.content })
        .from(notes)
        .where(and(eq(notes.ownerId, owner.id), eq(notes.id, parsed.data)));
    if (!row) return notFound();
    const { content: body, ...tree } = row;
    return { ok: true, data: { ...fromRow(tree), content: body } };
}

const createInput = z.object({
    parentId: parentId.optional(),
    title,
    content: content.optional(),
    sortKey: sortKey.optional(),
});

/**
 * Creates a note inside `parentId` (root when omitted): at `sortKey`, or
 * first among its siblings when that is omitted.
 */
export async function createNote(input: unknown): Promise<DataResult<Note>> {
    const owner = await requireOwner();
    const parsed = createInput.safeParse(input);
    if (!parsed.success) return notFound();
    const { parentId: parent = null, sortKey: key, ...fields } = parsed.data;
    return mutate(owner.id, (state) => {
        // The parent may have been deleted while the draft was open.
        if (parent !== null && !state.notes.some((n) => n.id === parent)) {
            return notFound();
        }
        const firstSibling = state.notes
            .filter((n) => n.parentId === parent)
            .reduce<string | null>(
                (min, n) => (min === null || n.sortKey < min ? n.sortKey : min),
                null,
            );
        const note: TreeNote & { content: string } = {
            id: crypto.randomUUID(),
            parentId: parent,
            title: fields.title,
            content: fields.content ?? "",
            sortKey: key ?? keyBefore(firstSibling),
            pinnedAt: null,
            isShareRoot: false,
            shareExcluded: false,
            slug: uniqueSlug(
                slugify(fields.title),
                siblingSlugs(state.notes, parent),
            ),
            shareSlug: null,
            updatedAt: new Date().toISOString(),
        };
        state.notes.push(note);
        return { ok: true, data: note };
    });
}

const updateInput = z.object({
    id,
    title: title.optional(),
    content: content.optional(),
});

/**
 * Saves a note's title and/or content (autosave). The last save wins when
 * two tabs edit the same note.
 */
export async function updateNote(input: unknown): Promise<DataResult<Note>> {
    const owner = await requireOwner();
    const parsed = updateInput.safeParse(input);
    if (!parsed.success) return notFound();
    const { id: noteId, title: newTitle, content: body } = parsed.data;
    const now = new Date();
    if (newTitle !== undefined) {
        const renamed = await mutate(owner.id, (state) => {
            const note = state.notes.find((n) => n.id === noteId);
            if (!note) return notFound();
            trackingPaths(state, false, () => {
                rename(note, newTitle, state.notes);
                note.updatedAt = now.toISOString();
            });
            return { ok: true, data: null };
        });
        if (!renamed.ok) return renamed;
    }
    if (body !== undefined) {
        const updated = await db
            .update(notes)
            .set({ content: body, updatedAt: now })
            .where(and(eq(notes.ownerId, owner.id), eq(notes.id, noteId)))
            .returning({ id: notes.id });
        if (updated.length === 0) return notFound();
    }
    return getNote(noteId);
}

const moveInput = z.object({
    id,
    parentId,
    sortKey,
    restoreRootIds: ids.optional(),
});

/**
 * Moves a note (and everything inside it) under `parentId` (null = top
 * level) at `sortKey`. A note can't go inside itself ("cycle"). Share
 * roots moved into a published branch merge into it; `restoreRootIds`
 * (the undo of such a move) makes them share roots again.
 */
export async function moveNote(
    input: unknown,
): Promise<DataResult<ShareMerge>> {
    const owner = await requireOwner();
    const parsed = moveInput.safeParse(input);
    if (!parsed.success) return notFound();
    const { id: noteId, parentId: parent, restoreRootIds } = parsed.data;
    return mutate(owner.id, (state) => {
        const note = state.notes.find((n) => n.id === noteId);
        if (!note) return notFound();
        const byId = new Map(state.notes.map((n) => [n.id, n]));
        if (parent !== null) {
            if (!byId.has(parent)) return notFound();
            if (isWithin(byId, parent, noteId)) {
                return { ok: false, code: "cycle" };
            }
        }
        const released = restoreRootIds
            ? []
            : shareRootsMergedByMove(noteId, parent, byId);
        trackingPaths(state, restoreRootIds !== undefined, () => {
            setShareRoots(released, false, byId);
            setShareRoots(restoreRootIds ?? [], true, byId);
            // A reorder keeps the slug. A new parent: the title's slug when
            // free there (so an undo gets the old one back), else the
            // current one when free, else a numbered one.
            if (parent !== note.parentId) {
                const taken = siblingSlugs(state.notes, parent, noteId);
                const base = slugify(note.title);
                if (!taken.has(base)) note.slug = base;
                else if (note.slug === null || taken.has(note.slug)) {
                    note.slug = uniqueSlug(base, taken);
                }
            }
            note.parentId = parent;
            note.sortKey = parsed.data.sortKey;
        });
        return {
            ok: true,
            data: { note: toTreeItem(note), releasedRootIds: released },
        };
    });
}

/** Deletes a note and every note inside it, for good (no trash). */
export async function deleteNote(
    input: unknown,
): Promise<DataResult<{ deletedIds: string[] }>> {
    const owner = await requireOwner();
    const parsed = z.object({ id }).safeParse(input);
    if (!parsed.success) return notFound();
    return mutate(owner.id, (state) => {
        if (!state.notes.some((n) => n.id === parsed.data.id)) {
            return notFound();
        }
        const deleted = new Set(subtreeIds(state.notes, parsed.data.id));
        state.notes = state.notes.filter((n) => !deleted.has(n.id));
        return { ok: true, data: { deletedIds: [...deleted] } };
    });
}

export async function setPinned(
    input: unknown,
): Promise<DataResult<NoteTreeItem>> {
    const owner = await requireOwner();
    const parsed = z.object({ id, pinned: z.boolean() }).safeParse(input);
    if (!parsed.success) return notFound();
    return mutate(owner.id, (state) => {
        const note = state.notes.find((n) => n.id === parsed.data.id);
        if (!note) return notFound();
        if (parsed.data.pinned !== (note.pinnedAt !== null)) {
            note.pinnedAt = parsed.data.pinned
                ? new Date().toISOString()
                : null;
        }
        return { ok: true, data: toTreeItem(note) };
    });
}

/** Settings > Public pages (S16-U): every published branch. */
export async function listPublishedRoots(): Promise<
    DataResult<PublishedRoot[]>
> {
    const owner = await requireOwner();
    const tree = await loadTree(db, owner.id);
    const byId = new Map(tree.map((n) => [n.id, toTreeItem(n)]));
    return { ok: true, data: publishedRoots(byId, owner.username) };
}

/**
 * Every note as a Markdown file in folders that follow the tree, for
 * "Export all notes" (S16); the browser zips them.
 */
export async function exportNotes(): Promise<DataResult<ExportFile[]>> {
    const owner = await requireOwner();
    const rows = await db
        .select({ ...treeColumns, content: notes.content })
        .from(notes)
        .where(eq(notes.ownerId, owner.id));
    const tree = rows
        .map(({ content: body, ...row }) => ({
            ...fromRow(row),
            content: body,
        }))
        .sort(bySortKey);
    return { ok: true, data: exportFiles(tree) };
}

// Applies a share change if the note's state allows it: publish from
// private, unpublish a share root, hide or show a note inside one. The
// change returns the share roots it merged.
async function changeShare(
    input: unknown,
    allowed: ShareState<unknown>["kind"],
    undo: boolean,
    change: (note: TreeNote, byId: Map<string, TreeNote>) => string[],
): Promise<DataResult<ShareMerge>> {
    const owner = await requireOwner();
    const parsed = id.safeParse(input);
    if (!parsed.success) return notFound();
    return mutate(owner.id, (state) => {
        const note = state.notes.find((n) => n.id === parsed.data);
        if (!note) return notFound();
        const byId = new Map(state.notes.map((n) => [n.id, n]));
        if (shareState(note.id, byId).kind !== allowed) {
            return { ok: false, code: "share_conflict" };
        }
        let released: string[] = [];
        trackingPaths(state, undo, () => {
            released = change(note, byId);
        });
        return {
            ok: true,
            data: { note: toTreeItem(note), releasedRootIds: released },
        };
    });
}

/**
 * Publishes a note and the notes inside it. Only a private note can be
 * published. Share roots inside it merge into it: their links change, and
 * their old paths are kept so they can redirect.
 */
export async function publishNote(
    input: unknown,
): Promise<DataResult<ShareMerge>> {
    const parsed = z.object({ id }).safeParse(input);
    if (!parsed.success) return notFound();
    return changeShare(parsed.data.id, "priv", false, (note, byId) => {
        const released = shareRootsWithin(note.id, byId);
        setShareRoots(released, false, byId);
        // Its first URL segment: -2, -3… when another share has it.
        note.shareSlug = nextShareSlug(note.id, byId);
        note.isShareRoot = true;
        note.shareExcluded = false;
        return released;
    });
}

/**
 * Takes a share root and its notes off the public site. Undoing a publish
 * that merged share roots restores them.
 */
export async function unpublishNote(
    input: unknown,
): Promise<DataResult<NoteTreeItem>> {
    const parsed = z
        .object({ id, restoreRootIds: ids.optional() })
        .safeParse(input);
    if (!parsed.success) return notFound();
    const restore = parsed.data.restoreRootIds ?? [];
    const result = await changeShare(
        parsed.data.id,
        "root",
        restore.length > 0,
        (note, byId) => {
            note.isShareRoot = false;
            setShareRoots(restore, true, byId);
            return [];
        },
    );
    return result.ok ? { ok: true, data: result.data.note } : result;
}

/**
 * Hides a note (and the notes inside it) inside a published branch, or
 * shows it again. A note hidden through a note above it can't be shown
 * on its own.
 */
export async function setNoteHidden(
    input: unknown,
): Promise<DataResult<ShareMerge>> {
    const parsed = z
        .object({ id, hidden: z.boolean(), restoreRootIds: ids.optional() })
        .safeParse(input);
    if (!parsed.success) return notFound();
    const { hidden } = parsed.data;
    const restore = parsed.data.restoreRootIds ?? [];
    return changeShare(
        parsed.data.id,
        hidden ? "inh" : "exc",
        restore.length > 0,
        (note, byId) => {
            // Shown again, the share roots inside it join the published
            // branch (the same merge as publishing above them).
            const released = hidden ? [] : shareRootsWithin(note.id, byId);
            setShareRoots(released, false, byId);
            setShareRoots(restore, true, byId);
            note.shareExcluded = hidden;
            return released;
        },
    );
}

const publicInput = z.object({
    username: z.string().max(64),
    path: z.array(z.string().max(1000)).min(1).max(100),
});

/**
 * The public page at `@username/…path` (S01): a public note with its
 * published branch, a redirect for an old path, or "not_found" for
 * anything private, hidden, deleted or unknown, and for every path while
 * the owner's public pages are off. Anyone may ask; only public notes come
 * back.
 */
export async function getPublicNote(
    input: unknown,
): Promise<DataResult<PublicPage>> {
    const parsed = publicInput.safeParse(input);
    if (!parsed.success) return notFound();
    const { username, path } = parsed.data;
    const [owner] = await db
        .select({
            id: user.id,
            username: user.username,
            image: user.image,
            publicEnabled: user.publicEnabled,
        })
        .from(user)
        .where(eq(user.username, username.toLowerCase()));
    if (!owner?.username || !owner.publicEnabled) return notFound();
    const [tree, history] = await Promise.all([
        loadTree(db, owner.id),
        loadHistory(db, owner.id),
    ]);
    const byId = new Map(tree.map((n) => [n.id, n]));
    const found = resolvePublicPath(path, byId, history);
    if (found.kind === "not_found") return notFound();
    const paths = publicPaths(byId);
    // An old path, or the username in other letter case: to the current
    // spelling.
    if (found.kind === "redirect" || username !== owner.username) {
        const to =
            found.kind === "redirect" ? found.path : paths.get(found.id)!;
        return {
            ok: true,
            data: { kind: "redirect", username: owner.username, path: to },
        };
    }
    const [row] = await db
        .select({ content: notes.content })
        .from(notes)
        .where(eq(notes.id, found.id));
    if (!row) return notFound();
    const note = byId.get(found.id)!;
    const rootOf = (noteId: string) => {
        const state = shareState(noteId, byId);
        return state.kind === "inh" ? state.root.id : noteId;
    };
    const rootId = rootOf(note.id);
    const inBranch = tree.filter(
        (n) => paths.has(n.id) && rootOf(n.id) === rootId,
    );
    const viewer = await getSessionUser();
    return {
        ok: true,
        data: {
            kind: "note",
            note: {
                id: note.id,
                title: note.title,
                content: row.content,
                path: paths.get(note.id)!,
            },
            tree: readingOrder(inBranch, paths),
            owner: { username: owner.username, avatarUrl: owner.image },
            viewerIsOwner: viewer?.id === owner.id,
        },
    };
}

// Depth first, siblings by their tree order (sortKey).
function readingOrder(
    branch: readonly TreeNote[],
    paths: ReadonlyMap<string, string>,
): PublicTreeItem[] {
    const inBranch = new Set(branch.map((n) => n.id));
    const children = new Map<string | null, TreeNote[]>();
    for (const note of branch) {
        const parent = inBranch.has(note.parentId ?? "") ? note.parentId : null;
        children.set(parent, [...(children.get(parent) ?? []), note]);
    }
    const ordered: PublicTreeItem[] = [];
    const visit = (parent: string | null, depth: number) => {
        for (const note of [...(children.get(parent) ?? [])].sort(bySortKey)) {
            ordered.push({
                id: note.id,
                parentId: depth === 0 ? null : note.parentId,
                title: note.title,
                path: paths.get(note.id)!,
                depth,
            });
            visit(note.id, depth + 1);
        }
    };
    visit(null, 0);
    return ordered;
}

// Notes data access. The signatures are the ones the real backend will
// implement; for now they read and write the mock store in this browser
// (frontend-first phase), so they must run on the client.
import {
    mockNotesLatencyMs,
    mockSaveFails,
    readMockNotes,
    readMockSlugHistory,
    writeMockNotes,
    writeMockSlugHistory,
    type MockNote,
} from "@/mocks/notes";

import {
    publicPath,
    shareCounts,
    shareRootsMergedByMove,
    shareRootsWithin,
    shareState,
    slugPath,
    type ShareState,
} from "../share";
import {
    addSlugHistory,
    removeLatestSlugHistory,
    type SlugHistoryEntry,
} from "../slug-history";
import { keyBefore } from "../sort-key";
import { isWithin, subtreeIds } from "../tree";

export type NoteTreeItem = {
    id: string;
    parentId: string | null;
    title: string;
    sortKey: string;
    /** When the note was pinned (the Pinned list runs oldest first), or null. */
    pinnedAt: string | null;
    /** Publishes this note and the notes inside it (see lib/share.ts). */
    isShareRoot: boolean;
    /** Hides this note and the notes inside it from a published branch. */
    shareExcluded: boolean;
};

export type Note = NoteTreeItem & { content: string; updatedAt: string };

export type DataErrorCode =
    | "not_found"
    | "cycle"
    /** The change doesn't fit the note's share state (S11). */
    | "share_conflict"
    | "unavailable";

export type DataResult<T> =
    { ok: true; data: T } | { ok: false; code: DataErrorCode };

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The tree entry of a note (a note without its content). */
export function toTreeItem(note: NoteTreeItem): NoteTreeItem {
    const { id, parentId, title, sortKey, pinnedAt } = note;
    const { isShareRoot, shareExcluded } = note;
    return {
        id,
        parentId,
        title,
        sortKey,
        pinnedAt,
        isShareRoot,
        shareExcluded,
    };
}

// Runs `operation` against the store right away (so a read issued after a
// write sees it), then waits like a network round trip. A storage error
// becomes "unavailable" instead of a thrown exception.
async function withStore<T>(
    operation: (notes: MockNote[]) => DataResult<T>,
): Promise<DataResult<T>> {
    let result: DataResult<T>;
    try {
        result = operation(readMockNotes());
    } catch {
        result = { ok: false, code: "unavailable" };
    }
    await delay(mockNotesLatencyMs);
    return result;
}

/** Every note the current user owns, without content, in sort-key order. */
export function getNoteTree(): Promise<DataResult<NoteTreeItem[]>> {
    return withStore((notes) => ({
        ok: true,
        data: notes
            .map(toTreeItem)
            .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1)),
    }));
}

export function getNote(id: string): Promise<DataResult<Note>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        return note ? { ok: true, data: { ...note } } : notFound();
    });
}

/**
 * Creates a note inside `parentId` (root when omitted): at `sortKey`, or
 * first among its siblings when that is omitted.
 */
export function createNote({
    parentId = null,
    title,
    content = "",
    sortKey,
}: {
    parentId?: string | null;
    title: string;
    content?: string;
    sortKey?: string;
}): Promise<DataResult<Note>> {
    return withStore((notes) => {
        // The parent may have been deleted while the draft was open.
        if (parentId !== null && !notes.some((n) => n.id === parentId)) {
            return notFound();
        }
        const firstSibling = notes
            .filter((n) => n.parentId === parentId)
            .reduce<string | null>(
                (min, n) => (min === null || n.sortKey < min ? n.sortKey : min),
                null,
            );
        const note: MockNote = {
            id: crypto.randomUUID(),
            parentId,
            title,
            content,
            sortKey: sortKey ?? keyBefore(firstSibling),
            pinnedAt: null,
            isShareRoot: false,
            shareExcluded: false,
            updatedAt: new Date().toISOString(),
        };
        writeMockNotes([...notes, note]);
        return { ok: true, data: { ...note } };
    });
}

export function updateNote({
    id,
    title,
    content,
}: {
    id: string;
    title?: string;
    content?: string;
}): Promise<DataResult<Note>> {
    return withStore((notes) => {
        if (mockSaveFails()) throw new Error("Mock save failure");
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        if (title !== undefined) note.title = title;
        if (content !== undefined) note.content = content;
        note.updatedAt = new Date().toISOString();
        writeMockNotes(notes);
        return { ok: true, data: { ...note } };
    });
}

/**
 * Moves a note (and everything inside it) under `parentId` (null = top
 * level) at `sortKey`. A note can't go inside itself ("cycle").
 */
export function moveNote({
    id,
    parentId,
    sortKey,
    restoreRootIds,
}: {
    id: string;
    parentId: string | null;
    sortKey: string;
    /**
     * Undo of a move that merged share roots: they become share roots
     * again (and their old paths leave the history).
     */
    restoreRootIds?: readonly string[];
}): Promise<DataResult<ShareMerge>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        const byId = new Map(notes.map((n) => [n.id, n]));
        if (parentId !== null) {
            if (!byId.has(parentId)) return notFound();
            if (isWithin(byId, parentId, id))
                return { ok: false, code: "cycle" };
        }
        // Share roots moved into a published branch merge into it.
        const released = restoreRootIds
            ? []
            : shareRootsMergedByMove(id, parentId, byId);
        const record = releaseRoots(released, byId);
        note.parentId = parentId;
        note.sortKey = sortKey;
        restoreRoots(restoreRootIds ?? [], byId);
        writeMockNotes(notes);
        record();
        return {
            ok: true,
            data: { note: toTreeItem(note), releasedRootIds: released },
        };
    });
}

/**
 * The result of a change that may merge share roots: the changed note and
 * the share roots inside it that stopped being roots.
 */
export type ShareMerge = { note: NoteTreeItem; releasedRootIds: string[] };

// The current public paths of notes, for the slug history.
function pathsOf(
    ids: readonly string[],
    byId: ReadonlyMap<string, MockNote>,
): SlugHistoryEntry[] {
    return ids.map((noteId) => ({ noteId, path: slugPath(noteId, byId) }));
}

function recordPaths(entries: SlugHistoryEntry[]) {
    if (entries.length === 0) return;
    writeMockSlugHistory(addSlugHistory(readMockSlugHistory(), entries));
}

// Makes merged notes share roots again, and drops the old paths that the
// merge recorded for them.
function restoreRoots(ids: readonly string[], byId: Map<string, MockNote>) {
    const restored = ids.filter((rootId) => byId.has(rootId));
    if (restored.length === 0) return;
    for (const rootId of restored) byId.get(rootId)!.isShareRoot = true;
    writeMockSlugHistory(
        removeLatestSlugHistory(readMockSlugHistory(), restored),
    );
}

// Un-roots `released` (merged into a share above them) and keeps their
// old paths for redirects.
function releaseRoots(
    released: readonly string[],
    byId: Map<string, MockNote>,
) {
    const oldPaths = pathsOf(released, byId);
    for (const rootId of released) byId.get(rootId)!.isShareRoot = false;
    return () => recordPaths(oldPaths);
}

/** Deletes a note and every note inside it, for good (Q4: no trash). */
export function deleteNote({
    id,
}: {
    id: string;
}): Promise<DataResult<{ deletedIds: string[] }>> {
    return withStore((notes) => {
        if (!notes.some((n) => n.id === id)) return notFound();
        const deleted = new Set(subtreeIds(notes, id));
        writeMockNotes(notes.filter((n) => !deleted.has(n.id)));
        return { ok: true, data: { deletedIds: [...deleted] } };
    });
}

export function setPinned({
    id,
    pinned,
}: {
    id: string;
    pinned: boolean;
}): Promise<DataResult<NoteTreeItem>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        if (pinned !== (note.pinnedAt !== null)) {
            note.pinnedAt = pinned ? new Date().toISOString() : null;
            writeMockNotes(notes);
        }
        return { ok: true, data: toTreeItem(note) };
    });
}

export type ShareInfo = {
    state: ShareState<NoteTreeItem>;
    /** `@username/slug/…`; for a private note, its path once published. */
    path: string;
    /** For a share root: the notes inside it that are public or hidden. */
    publicCount: number;
    hiddenCount: number;
};

/** What the share popover (S11) shows for a note. */
export function getShareInfo({
    id,
    username,
}: {
    id: string;
    username: string;
}): Promise<DataResult<ShareInfo>> {
    return withStore((notes) => {
        const byId = new Map(notes.map((n) => [n.id, toTreeItem(n)]));
        if (!byId.has(id)) return notFound();
        return { ok: true, data: shareInfo(id, byId, username) };
    });
}

/** The share info of a note, from the tree the app already holds. */
export function shareInfo(
    id: string,
    byId: ReadonlyMap<string, NoteTreeItem>,
    username: string,
): ShareInfo {
    const state = shareState(id, byId);
    const counts =
        state.kind === "root"
            ? shareCounts(id, byId)
            : { publicCount: 0, hiddenCount: 0 };
    return { state, path: publicPath(id, byId, username), ...counts };
}

// Applies a share change if the note's state allows it: publish from
// private, unpublish a share root, hide or show a note inside one.
function changeShare(
    id: string,
    allowed: ShareState<unknown>["kind"],
    change: (note: MockNote, byId: Map<string, MockNote>) => void,
): Promise<DataResult<NoteTreeItem>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        const byId = new Map(notes.map((n) => [n.id, n]));
        if (shareState(id, byId).kind !== allowed) {
            return { ok: false, code: "share_conflict" };
        }
        change(note, byId);
        writeMockNotes(notes);
        return { ok: true, data: toTreeItem(note) };
    });
}

/**
 * Publishes a note and the notes inside it. Only a private note can be
 * published: one inside a published branch already is, or is hidden.
 * Share roots inside it merge into it (the user's rule): their links
 * change, and their old paths are kept so they can redirect.
 */
export function publishNote({
    id,
}: {
    id: string;
}): Promise<DataResult<ShareMerge>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        const byId = new Map(notes.map((n) => [n.id, n]));
        if (shareState(id, byId).kind !== "priv") {
            return { ok: false, code: "share_conflict" };
        }
        const released = shareRootsWithin(id, byId);
        const record = releaseRoots(released, byId);
        note.isShareRoot = true;
        note.shareExcluded = false;
        writeMockNotes(notes);
        record();
        return {
            ok: true,
            data: { note: toTreeItem(note), releasedRootIds: released },
        };
    });
}

/**
 * Takes a share root and its notes off the public site. Undoing a publish
 * that merged share roots restores them.
 */
export function unpublishNote({
    id,
    restoreRootIds = [],
}: {
    id: string;
    restoreRootIds?: readonly string[];
}): Promise<DataResult<NoteTreeItem>> {
    return changeShare(id, "root", (note, byId) => {
        note.isShareRoot = false;
        restoreRoots(restoreRootIds, byId);
    });
}

/** The old public paths kept for redirects (S01 reads them). */
export function getSlugHistory(): Promise<DataResult<SlugHistoryEntry[]>> {
    return withStore(() => ({ ok: true, data: readMockSlugHistory() }));
}

/**
 * Hides a note (and the notes inside it) inside a published branch, or
 * shows it again. A note hidden through a note above it can't be shown
 * on its own.
 */
export function setNoteHidden({
    id,
    hidden,
    restoreRootIds = [],
}: {
    id: string;
    hidden: boolean;
    /** Undo of a show that merged share roots: they become roots again. */
    restoreRootIds?: readonly string[];
}): Promise<DataResult<ShareMerge>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        const byId = new Map(notes.map((n) => [n.id, n]));
        if (shareState(id, byId).kind !== (hidden ? "inh" : "exc")) {
            return { ok: false, code: "share_conflict" };
        }
        // Shown again, the share roots inside it join the published branch
        // (the same merge as publishing above them).
        const released = hidden ? [] : shareRootsWithin(id, byId);
        const record = releaseRoots(released, byId);
        note.shareExcluded = hidden;
        restoreRoots(restoreRootIds, byId);
        writeMockNotes(notes);
        record();
        return {
            ok: true,
            data: { note: toTreeItem(note), releasedRootIds: released },
        };
    });
}

function notFound(): { ok: false; code: DataErrorCode } {
    return { ok: false, code: "not_found" };
}

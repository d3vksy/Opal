// Notes data access for the app. Each call runs a server action
// (notes-actions.ts) and never throws: a failed request (network, signed
// out, server error) resolves to { ok: false, code: "unavailable" }.
import * as actions from "./notes-actions";

export {
    publishedRoots,
    shareInfo,
    toTreeItem,
    type PublishedRoot,
    type ShareInfo,
} from "./note-info";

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
    /** Its public URL segment, unique among siblings (lib/public-path.ts). */
    slug: string | null;
    /** A share root's first URL segment, unique among share roots. */
    shareSlug: string | null;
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

/**
 * The result of a change that may merge share roots: the changed note and
 * the share roots inside it that stopped being roots.
 */
export type ShareMerge = { note: NoteTreeItem; releasedRootIds: string[] };

/** A note of a published branch, as the public page lists it (S01). */
export type PublicTreeItem = {
    id: string;
    parentId: string | null;
    title: string;
    /** After `@username/`. */
    path: string;
    /** 0 for the share root. */
    depth: number;
};

export type PublicPage =
    | {
          kind: "note";
          note: { id: string; title: string; content: string; path: string };
          /** The branch's public notes in reading order (root first). */
          tree: PublicTreeItem[];
          owner: { username: string; avatarUrl: string | null };
          /** Whether the owner is the one viewing it (S01-owner "Edit"). */
          viewerIsOwner: boolean;
      }
    /** The path is an old one: the note is at `path` now (308). */
    | { kind: "redirect"; username: string; path: string };

async function settled<T>(
    request: () => Promise<DataResult<T>>,
): Promise<DataResult<T>> {
    try {
        return await request();
    } catch {
        return { ok: false, code: "unavailable" };
    }
}

/** Every note the current user owns, without content, in sort-key order. */
export function getNoteTree() {
    return settled(() => actions.getNoteTree());
}

export function getNote(id: string) {
    return settled(() => actions.getNote(id));
}

/**
 * Creates a note inside `parentId` (root when omitted): at `sortKey`, or
 * first among its siblings when that is omitted.
 */
export function createNote(input: {
    parentId?: string | null;
    title: string;
    content?: string;
    sortKey?: string;
}) {
    return settled(() => actions.createNote(input));
}

export function updateNote(input: {
    id: string;
    title?: string;
    content?: string;
}) {
    return settled(() => actions.updateNote(input));
}

/**
 * Moves a note (and everything inside it) under `parentId` (null = top
 * level) at `sortKey`. A note can't go inside itself ("cycle").
 */
export function moveNote(input: {
    id: string;
    parentId: string | null;
    sortKey: string;
    /**
     * Undo of a move that merged share roots: they become share roots
     * again (and their old paths leave the history).
     */
    restoreRootIds?: readonly string[];
}) {
    return settled(() => actions.moveNote(input));
}

/** Deletes a note and every note inside it, for good (no trash). */
export function deleteNote(input: { id: string }) {
    return settled(() => actions.deleteNote(input));
}

export function setPinned(input: { id: string; pinned: boolean }) {
    return settled(() => actions.setPinned(input));
}

/** Settings > Public pages (S16-U): every published branch. */
export function listPublishedRoots() {
    return settled(() => actions.listPublishedRoots());
}

/**
 * Every note as a Markdown file in folders that follow the tree, for
 * "Export all notes" (S16); the browser zips them.
 */
export function exportNotes() {
    return settled(() => actions.exportNotes());
}

/** Publishes a note and the notes inside it (share roots inside merge). */
export function publishNote(input: { id: string }) {
    return settled(() => actions.publishNote(input));
}

/** Takes a share root off the public site; an undo restores merged roots. */
export function unpublishNote(input: {
    id: string;
    restoreRootIds?: readonly string[];
}) {
    return settled(() => actions.unpublishNote(input));
}

/** Hides a note inside a published branch, or shows it again. */
export function setNoteHidden(input: {
    id: string;
    hidden: boolean;
    /** Undo of a show that merged share roots: they become roots again. */
    restoreRootIds?: readonly string[];
}) {
    return settled(() => actions.setNoteHidden(input));
}

/** The public page at `@username/…path` (S01), or "not_found". */
export function getPublicNote(input: {
    username: string;
    path: readonly string[];
}) {
    return settled(() => actions.getPublicNote(input));
}

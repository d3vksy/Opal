// Notes data access. The signatures are the ones the real backend will
// implement; for now they read and write the mock store in this browser
// (frontend-first phase), so they must run on the client.
import { mockPublicPagesOff, mockSessionUser } from "@/mocks/account";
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
    historyAfter,
    nextShareSlug,
    notePath,
    publicPaths,
    resolvePublicPath,
    slugFits,
    slugify,
    uniqueSlug,
} from "../public-path";
import {
    shareCounts,
    shareRootsMergedByMove,
    shareRootsWithin,
    shareState,
    type ShareState,
} from "../share";
import { exportFiles, type ExportFile } from "../export-files";
import { searchTitles } from "../search";
import { keyBefore } from "../sort-key";
import { ancestorIds, isWithin, subtreeIds } from "../tree";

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

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The tree entry of a note (a note without its content). */
export function toTreeItem(note: NoteTreeItem): NoteTreeItem {
    const { id, parentId, title, sortKey, pinnedAt } = note;
    const { isShareRoot, shareExcluded, slug, shareSlug } = note;
    return {
        id,
        parentId,
        title,
        sortKey,
        pinnedAt,
        isShareRoot,
        shareExcluded,
        slug,
        shareSlug,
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

/** A title search hit (S14): the note and the titles above it, top first. */
export type NoteSearchResult = { id: string; title: string; path: string[] };

/**
 * The notes whose titles match `query` (S14), best first, at most 50. The
 * sidebar runs the same matching on the tree it has; the backend will
 * answer this.
 */
export function searchNotes({
    query,
}: {
    query: string;
}): Promise<DataResult<NoteSearchResult[]>> {
    return withStore((notes) => ({
        ok: true,
        data: searchTitles(notes, query).map(({ id, title, path }) => ({
            id,
            title,
            path,
        })),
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
            slug: uniqueSlug(slugify(title), siblingSlugs(notes, parentId)),
            shareSlug: null,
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
        trackingPaths(notes, false, () => {
            if (title !== undefined) rename(note, title, notes);
            if (content !== undefined) note.content = content;
            note.updatedAt = new Date().toISOString();
        });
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
        trackingPaths(notes, restoreRootIds !== undefined, () => {
            setShareRoots(released, false, byId);
            setShareRoots(restoreRootIds ?? [], true, byId);
            // A reorder keeps the slug. A new parent: the title's slug when
            // free there (so an undo gets the old one back), else the
            // current one when free, else a numbered one.
            if (parentId !== note.parentId) {
                const taken = siblingSlugs(notes, parentId, id);
                const base = slugify(note.title);
                if (!taken.has(base)) note.slug = base;
                else if (note.slug === null || taken.has(note.slug)) {
                    note.slug = uniqueSlug(base, taken);
                }
            }
            note.parentId = parentId;
            note.sortKey = sortKey;
        });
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

// Runs `change` on the stored notes, saves them, and keeps the slug
// history in step: a public note whose path changed leaves its old path,
// so its links can redirect (S01). An undo takes back what it recorded.
function trackingPaths(notes: MockNote[], undo: boolean, change: () => void) {
    const byId = new Map(notes.map((n) => [n.id, n]));
    const before = publicPaths(byId);
    change();
    writeMockNotes(notes);
    const after = publicPaths(new Map(notes.map((n) => [n.id, n])));
    const history = readMockSlugHistory();
    const next = historyAfter(history, before, after, undo);
    if (
        next.length !== history.length ||
        next.some((e, i) => e !== history[i])
    ) {
        writeMockSlugHistory(next);
    }
}

function setShareRoots(
    ids: readonly string[],
    isShareRoot: boolean,
    byId: ReadonlyMap<string, MockNote>,
) {
    for (const rootId of ids) {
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

// The slugs taken under `parentId` (besides `except`'s).
function siblingSlugs(
    notes: readonly MockNote[],
    parentId: string | null,
    except?: string,
): Set<string> {
    return new Set(
        notes
            .filter((n) => n.parentId === parentId && n.id !== except)
            .flatMap((n) => (n.slug === null ? [] : [n.slug])),
    );
}

// A new title gets a new slug (and share slug) when the old one no longer
// stands for it.
function rename(note: MockNote, title: string, notes: readonly MockNote[]) {
    note.title = title;
    if (note.slug === null || !slugFits(note.slug, title)) {
        const taken = siblingSlugs(notes, note.parentId, note.id);
        note.slug = uniqueSlug(slugify(title), taken);
    }
    if (
        note.isShareRoot &&
        (note.shareSlug === null || !slugFits(note.shareSlug, title))
    ) {
        note.shareSlug = nextShareSlug(
            note.id,
            new Map(notes.map((n) => [n.id, n])),
        );
    }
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
    return { state, path: `@${username}/${notePath(id, byId)}`, ...counts };
}

/** A published branch, for Settings > Public pages (S16-U). */
export type PublishedRoot = {
    id: string;
    title: string;
    /** `@username/slug`, after the site address. */
    path: string;
    /** Public notes inside it. */
    publicCount: number;
    /** Hidden notes inside it. */
    hiddenCount: number;
};

/** The published branches (share roots), in tree order. */
export function publishedRoots(
    byId: ReadonlyMap<string, NoteTreeItem>,
    username: string,
): PublishedRoot[] {
    const order = (id: string) =>
        [...ancestorIds(byId, id).reverse(), id].map(
            (a) => byId.get(a)!.sortKey,
        );
    const roots = [...byId.values()].filter(
        (n) => shareState(n.id, byId).kind === "root",
    );
    const keys = new Map(roots.map((n) => [n.id, order(n.id)]));
    const before = (a: string[], b: string[]) => {
        for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
            if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
        }
        return a.length - b.length;
    };
    return roots
        .sort((a, b) => before(keys.get(a.id)!, keys.get(b.id)!))
        .map((root) => {
            const { path, publicCount, hiddenCount } = shareInfo(
                root.id,
                byId,
                username,
            );
            return {
                id: root.id,
                title: root.title,
                path,
                publicCount,
                hiddenCount,
            };
        });
}

/** Settings > Public pages (S16-U): every published branch. */
export function listPublishedRoots(): Promise<DataResult<PublishedRoot[]>> {
    return withStore((notes) => {
        const byId = new Map(notes.map((n) => [n.id, toTreeItem(n)]));
        return {
            ok: true,
            data: publishedRoots(byId, mockSessionUser.githubLogin),
        };
    });
}

/**
 * Every note as a Markdown file in folders that follow the tree, for
 * "Export all notes" (S16); the browser zips them.
 */
export function exportNotes(): Promise<DataResult<ExportFile[]>> {
    return withStore((notes) => ({ ok: true, data: exportFiles(notes) }));
}

// Applies a share change if the note's state allows it: publish from
// private, unpublish a share root, hide or show a note inside one. The
// change returns the share roots it merged.
function changeShare(
    id: string,
    allowed: ShareState<unknown>["kind"],
    undo: boolean,
    change: (note: MockNote, byId: Map<string, MockNote>) => string[],
): Promise<DataResult<ShareMerge>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        const byId = new Map(notes.map((n) => [n.id, n]));
        if (shareState(id, byId).kind !== allowed) {
            return { ok: false, code: "share_conflict" };
        }
        let released: string[] = [];
        trackingPaths(notes, undo, () => {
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
 * published: one inside a published branch already is, or is hidden.
 * Share roots inside it merge into it (the user's rule): their links
 * change, and their old paths are kept so they can redirect.
 */
export function publishNote({
    id,
}: {
    id: string;
}): Promise<DataResult<ShareMerge>> {
    return changeShare(id, "priv", false, (note, byId) => {
        const released = shareRootsWithin(id, byId);
        setShareRoots(released, false, byId);
        // Its first URL segment: -2, -3… when another share has it.
        note.shareSlug = nextShareSlug(id, byId);
        note.isShareRoot = true;
        note.shareExcluded = false;
        return released;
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
    return changeShare(id, "root", restoreRootIds.length > 0, (note, byId) => {
        note.isShareRoot = false;
        setShareRoots(restoreRootIds, true, byId);
        return [];
    }).then((result) =>
        result.ok ? { ok: true, data: result.data.note } : result,
    );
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
    const undo = restoreRootIds.length > 0;
    return changeShare(id, hidden ? "inh" : "exc", undo, (note, byId) => {
        // Shown again, the share roots inside it join the published branch
        // (the same merge as publishing above them).
        const released = hidden ? [] : shareRootsWithin(id, byId);
        setShareRoots(released, false, byId);
        setShareRoots(restoreRootIds, true, byId);
        note.shareExcluded = hidden;
        return released;
    });
}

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
      }
    /** The path is an old one: the note is at `path` now (308). */
    | { kind: "redirect"; username: string; path: string };

/**
 * The public page at `@username/…path` (S01): a public note with its
 * published branch, a redirect for an old path, or "not_found" for
 * anything private, hidden, deleted or unknown, and for every path while
 * the owner's public pages are off.
 *
 * Mock phase: the notes are in this browser's storage, so the page reads
 * this on the client; the real 308 and 404 move to the server with the
 * backend.
 */
export function getPublicNote({
    username,
    path,
}: {
    username: string;
    path: readonly string[];
}): Promise<DataResult<PublicPage>> {
    return withStore((notes): DataResult<PublicPage> => {
        const enabled =
            mockSessionUser.publicPagesEnabled && !mockPublicPagesOff();
        const owner = mockSessionUser.githubLogin;
        if (!enabled || username.toLowerCase() !== owner.toLowerCase()) {
            return notFound();
        }
        const byId = new Map(notes.map((n) => [n.id, n]));
        const found = resolvePublicPath(path, byId, readMockSlugHistory());
        if (found.kind === "not_found") return notFound();
        const paths = publicPaths(byId);
        // An old path, or the username in other letter case (GitHub logins
        // ignore case): to the current spelling.
        if (found.kind === "redirect" || username !== owner) {
            const to =
                found.kind === "redirect" ? found.path : paths.get(found.id)!;
            return {
                ok: true,
                data: { kind: "redirect", username: owner, path: to },
            };
        }
        const note = byId.get(found.id)!;
        const notePathNow = paths.get(note.id)!;
        const rootOf = (id: string) => {
            const state = shareState(id, byId);
            return state.kind === "inh" ? state.root.id : id;
        };
        const rootId = rootOf(note.id);
        const inBranch = notes.filter(
            (n) => paths.has(n.id) && rootOf(n.id) === rootId,
        );
        return {
            ok: true,
            data: {
                kind: "note",
                note: {
                    id: note.id,
                    title: note.title,
                    content: note.content,
                    path: notePathNow,
                },
                tree: readingOrder(inBranch, paths),
                owner: { username, avatarUrl: mockSessionUser.avatarUrl },
            },
        };
    });
}

// Depth first, siblings by their tree order (sortKey).
function readingOrder(
    notes: readonly MockNote[],
    paths: ReadonlyMap<string, string>,
): PublicTreeItem[] {
    const ids = new Set(notes.map((n) => n.id));
    const children = new Map<string | null, MockNote[]>();
    for (const note of notes) {
        const parent = ids.has(note.parentId ?? "") ? note.parentId : null;
        children.set(parent, [...(children.get(parent) ?? []), note]);
    }
    const ordered: PublicTreeItem[] = [];
    const visit = (parentId: string | null, depth: number) => {
        const kids = [...(children.get(parentId) ?? [])].sort((a, b) =>
            a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0,
        );
        for (const note of kids) {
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

function notFound(): { ok: false; code: DataErrorCode } {
    return { ok: false, code: "not_found" };
}

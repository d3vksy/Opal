// Views of the note tree that both the browser and the server compute:
// tree entries, share info and published branches.
import { notePath } from "../public-path";
import { shareCounts, shareState, type ShareState } from "../share";
import { ancestorIds } from "../tree";
import type { NoteTreeItem } from "./notes";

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

export type ShareInfo = {
    state: ShareState<NoteTreeItem>;
    /** `@username/slug/…`; for a private note, its path once published. */
    path: string;
    /** For a share root: the notes inside it that are public or hidden. */
    publicCount: number;
    hiddenCount: number;
};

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

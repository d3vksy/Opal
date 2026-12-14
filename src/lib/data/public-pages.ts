// The public pages at /@username/…path (S01), read on the server: by the
// proxy, to answer an old path with 308 and a missing page with 404 before
// the page streams, and by the page itself. Anyone may read them; only
// public notes come back.
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { notes, user } from "@/db/schema";

import { publicPaths, resolvePublicPath } from "../public-path";
import { shareState } from "../share";
import { bySortKey, loadHistory, loadTree, type TreeNote } from "./note-rows";
import type { PublicTreeItem } from "./notes";

export type PublicNotePage = {
    note: { id: string; title: string; content: string; path: string };
    /** The branch's public notes in reading order (root first). */
    tree: PublicTreeItem[];
    owner: { id: string; username: string; avatarUrl: string | null };
};

/** Where `@username/…path` leads. */
export type PublicTarget =
    | { kind: "note"; resolve: () => Promise<PublicNotePage | null> }
    /** An old path or another letter case: the note is at `path` now. */
    | { kind: "redirect"; username: string; path: string }
    /** Private, hidden, deleted, unknown, or public pages switched off. */
    | { kind: "not_found" };

const NOT_FOUND = { kind: "not_found" } as const;

/**
 * The cache tag of one user's public pages (the page's readPage). Any
 * change to their notes or account revalidates it.
 */
export function publicPagesTag(username: string): string {
    return `public-pages:${username.toLowerCase()}`;
}

export async function findPublicPage(
    username: string,
    path: readonly string[],
): Promise<PublicTarget> {
    if (username.length > 64 || path.length === 0 || path.length > 100) {
        return NOT_FOUND;
    }
    const [owner] = await db
        .select({
            id: user.id,
            username: user.username,
            image: user.image,
            publicEnabled: user.publicEnabled,
        })
        .from(user)
        .where(eq(user.username, username.toLowerCase()));
    if (!owner?.username || !owner.publicEnabled) return NOT_FOUND;
    const [tree, history] = await Promise.all([
        loadTree(db, owner.id),
        loadHistory(db, owner.id),
    ]);
    const byId = new Map(tree.map((n) => [n.id, n]));
    const found = resolvePublicPath(path, byId, history);
    if (found.kind === "not_found") return NOT_FOUND;
    const paths = publicPaths(byId);
    if (found.kind === "redirect" || username !== owner.username) {
        const to =
            found.kind === "redirect" ? found.path : paths.get(found.id)!;
        return { kind: "redirect", username: owner.username, path: to };
    }
    const note = byId.get(found.id)!;
    return {
        kind: "note",
        resolve: async () => {
            const [row] = await db
                .select({ content: notes.content })
                .from(notes)
                .where(eq(notes.id, note.id));
            if (!row) return null;
            const rootOf = (noteId: string) => {
                const state = shareState(noteId, byId);
                return state.kind === "inh" ? state.root.id : noteId;
            };
            const rootId = rootOf(note.id);
            const branch = tree.filter(
                (n) => paths.has(n.id) && rootOf(n.id) === rootId,
            );
            return {
                note: {
                    id: note.id,
                    title: note.title,
                    content: row.content,
                    path: paths.get(note.id)!,
                },
                tree: readingOrder(branch, paths),
                owner: {
                    id: owner.id,
                    username: owner.username!,
                    avatarUrl: owner.image,
                },
            };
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

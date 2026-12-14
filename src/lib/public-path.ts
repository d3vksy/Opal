// Public URLs of notes (S01): `@{username}/{root slug}/{child slug}…`.
// The share root's segment is its share slug, unique among the owner's
// share roots; every other segment is the note's slug, unique among its
// siblings. Both are stored with the note (as the backend's slug columns
// will be), so a new note never takes a slug an older one already has.
// Old paths are kept in the slug history so their links can redirect.
import { shareState, type ShareNode } from "./share";
import type { SlugHistoryEntry } from "./slug-history";

export type PathNode = ShareNode & {
    title: string;
    /** Unique among siblings; null until assigned (older stored notes). */
    slug: string | null;
    /** Unique among share roots; set when the note is published. */
    shareSlug: string | null;
};

const MAX_SLUG = 80;

/**
 * A title as a URL segment (O2/O3, decided 2026-12-11: Hangul kept, -2 on clashes):
 * Unicode NFC, lower case, every run of characters other than letters (any
 * language), digits and hyphens becomes one hyphen, no outer hyphens, at
 * most 80 characters. An empty result is "untitled".
 */
export function slugify(title: string): string {
    const slug = title
        .normalize("NFC")
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}-]+/gu, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
    return cut(slug, MAX_SLUG) || "untitled";
}

// At most `max` characters (whole code points), without a trailing hyphen.
function cut(slug: string, max: number): string {
    return [...slug].slice(0, max).join("").replace(/-+$/, "");
}

/** `base`, or `base-2`, `base-3`… when that is taken (still ≤ 80 chars). */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) {
        const suffix = `-${n}`;
        const slug = cut(base, MAX_SLUG - suffix.length) + suffix;
        if (!taken.has(slug)) return slug;
    }
}

/**
 * Whether `slug` already stands for `title`: its slug, or that slug with
 * the suffix `uniqueSlug` added. A rename that keeps it keeps the slug.
 */
export function slugFits(slug: string, title: string): boolean {
    const base = slugify(title);
    if (slug === base) return true;
    const match = /^(.*)-(\d+)$/.exec(slug);
    if (match === null || Number(match[2]) < 2) return false;
    // The base as uniqueSlug cut it to make room for the suffix.
    return match[1] === cut(base, MAX_SLUG - match[2].length - 1);
}

/**
 * Gives notes without stored slugs one (older stored data): siblings, and
 * share roots, in id order. Returns copies; notes that have them are kept.
 */
export function withSlugs<T extends PathNode>(notes: readonly T[]): T[] {
    const taken = new Map<string | null, Set<string>>();
    const rootSlugs = new Set<string>();
    for (const note of notes) {
        if (note.slug !== null) siblingsOf(taken, note.parentId).add(note.slug);
        if (note.isShareRoot && note.shareSlug !== null) {
            rootSlugs.add(note.shareSlug);
        }
    }
    const ordered = [...notes].sort((a, b) => (a.id < b.id ? -1 : 1));
    const assigned = new Map<string, T>();
    for (const note of ordered) {
        let next = note;
        if (next.slug === null) {
            const siblings = siblingsOf(taken, next.parentId);
            next = { ...next, slug: uniqueSlug(slugify(next.title), siblings) };
            siblings.add(next.slug!);
        }
        if (next.isShareRoot && next.shareSlug === null) {
            const shareSlug = uniqueSlug(slugify(next.title), rootSlugs);
            rootSlugs.add(shareSlug);
            next = { ...next, shareSlug };
        }
        assigned.set(next.id, next);
    }
    return notes.map((note) => assigned.get(note.id)!);
}

function siblingsOf(
    taken: Map<string | null, Set<string>>,
    parentId: string | null,
) {
    let set = taken.get(parentId);
    if (!set) taken.set(parentId, (set = new Set()));
    return set;
}

// The note whose share it belongs to: the nearest share root from `id` up
// (hidden notes included), or null.
function branchRoot<T extends PathNode>(
    id: string,
    nodes: ReadonlyMap<string, T>,
): T | null {
    const seen = new Set<string>();
    for (
        let node = nodes.get(id);
        node && !seen.has(node.id);
        node = node.parentId === null ? undefined : nodes.get(node.parentId)
    ) {
        seen.add(node.id);
        if (node.isShareRoot) return node;
    }
    return null;
}

/** The share slug publishing `id` now would give it. */
export function nextShareSlug(
    id: string,
    nodes: ReadonlyMap<string, PathNode>,
): string {
    const taken = new Set<string>();
    for (const node of nodes.values()) {
        if (node.id !== id && node.isShareRoot && node.shareSlug !== null) {
            taken.add(node.shareSlug);
        }
    }
    return uniqueSlug(slugify(nodes.get(id)?.title ?? ""), taken);
}

/**
 * A note's path after `@username/`: its share root's share slug, then the
 * slugs down to it. A note outside any share gets the path it would have
 * once published.
 */
export function notePath(
    id: string,
    nodes: ReadonlyMap<string, PathNode>,
): string {
    const root = branchRoot(id, nodes) ?? nodes.get(id);
    if (!root) return "";
    const segments: string[] = [];
    const seen = new Set<string>();
    for (
        let node = nodes.get(id);
        node && !seen.has(node.id) && node.id !== root.id;
        node = node.parentId === null ? undefined : nodes.get(node.parentId)
    ) {
        seen.add(node.id);
        segments.unshift(node.slug ?? slugify(node.title));
    }
    const rootSlug =
        root.isShareRoot && root.shareSlug !== null
            ? root.shareSlug
            : nextShareSlug(root.id, nodes);
    return [rootSlug, ...segments].join("/");
}

/** The paths of every note on the public site (public pages on). */
export function publicPaths(
    nodes: ReadonlyMap<string, PathNode>,
): Map<string, string> {
    const paths = new Map<string, string>();
    for (const id of nodes.keys()) {
        const kind = shareState(id, nodes).kind;
        if (kind === "root" || kind === "inh")
            paths.set(id, notePath(id, nodes));
    }
    return paths;
}

/**
 * The slug history after a change, from the public paths before and after
 * it: a public note whose path changed leaves its old path behind. An undo
 * takes back what the change it undoes recorded (the latest entry of a
 * note, when that is the path the note gets back).
 */
export function historyAfter(
    history: readonly SlugHistoryEntry[],
    before: ReadonlyMap<string, string>,
    after: ReadonlyMap<string, string>,
    undo = false,
): SlugHistoryEntry[] {
    let next = [...history];
    for (const [noteId, path] of after) {
        const old = before.get(noteId);
        if (old === undefined || old === path) continue;
        const latest = next.findLastIndex((e) => e.noteId === noteId);
        if (undo && latest !== -1 && next[latest].path === path) {
            next = next.filter((_, index) => index !== latest);
            continue;
        }
        // The latest note to leave a path owns it.
        next = [...next.filter((e) => e.path !== old), { noteId, path: old }];
    }
    return next;
}

export type PathResolution =
    | { kind: "note"; id: string }
    | { kind: "redirect"; path: string }
    | { kind: "not_found" };

/**
 * What a public path (the segments after `@username/`) shows: a public
 * note, a redirect to where an old path's note is now (the rest of the
 * path carried over), or nothing. Segments are matched after NFC; one that
 * differs only in case redirects to the stored spelling.
 */
export function resolvePublicPath(
    segments: readonly string[],
    nodes: ReadonlyMap<string, PathNode>,
    history: readonly SlugHistoryEntry[],
): PathResolution {
    const wanted = segments.map((s) => s.normalize("NFC")).join("/");
    const paths = publicPaths(nodes);
    const byPath = new Map([...paths].map(([id, path]) => [path, id]));
    const exact = byPath.get(wanted);
    if (exact !== undefined) return { kind: "note", id: exact };
    const lower = byPath.get(wanted.toLowerCase());
    if (lower !== undefined)
        return { kind: "redirect", path: paths.get(lower)! };
    // Old paths, the longest matching start first; followed a few times in
    // case the note moved again since.
    let path = wanted.toLowerCase();
    for (let hop = 0; hop < 5; hop++) {
        const entry = history
            .filter((e) => path === e.path || path.startsWith(`${e.path}/`))
            .sort((a, b) => b.path.length - a.path.length)[0];
        if (!entry) break;
        const current = paths.get(entry.noteId);
        if (current === undefined) break;
        path = current + path.slice(entry.path.length);
        if (byPath.has(path)) return { kind: "redirect", path };
    }
    return { kind: "not_found" };
}

/** The URL of a public page, `/@username/a/b`, each segment encoded. */
export function publicHref(username: string, path: string): string {
    const segments = path.split("/").map(encodeURIComponent);
    return `/@${encodeURIComponent(username)}/${segments.join("/")}`;
}

/** A URL path segment as typed; a malformed escape stays as it is. */
export function decodeSegment(segment: string): string {
    try {
        return decodeURIComponent(segment);
    } catch {
        return segment;
    }
}

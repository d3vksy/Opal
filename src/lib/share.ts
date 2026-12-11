// Whether a note is visible on the public site (spec 5.1). Sharing is set
// per branch: a share root publishes itself and everything inside it, and
// an excluded note hides itself and everything inside it.

export type ShareNode = {
    id: string;
    parentId: string | null;
    isShareRoot: boolean;
    shareExcluded: boolean;
};

/**
 * Walks up from the note: the first excluded note makes it private, the
 * first share root makes it public, and reaching the top makes it private.
 * Everything is private while the owner has public pages turned off.
 */
export function isNotePublic(
    id: string,
    nodes: ReadonlyMap<string, ShareNode>,
    publicPagesEnabled: boolean,
): boolean {
    const node = deciding(id, nodes);
    return publicPagesEnabled && node !== null && !node.shareExcluded;
}

// The nearest note, from `id` up, that is excluded or a share root.
function deciding<T extends ShareNode>(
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
        if (node.shareExcluded || node.isShareRoot) return node;
    }
    return null;
}

/**
 * How moving `id` under `newParentId` changes whether it is public (D01):
 * null when it doesn't, else whether it gets published and the note that
 * decides it (the share root it joins or leaves, or the excluded note it
 * moves into).
 */
export function shareChangeOnMove<T extends ShareNode>(
    id: string,
    newParentId: string | null,
    nodes: ReadonlyMap<string, T>,
    publicPagesEnabled: boolean,
): { publish: boolean; because: T | null } | null {
    const note = nodes.get(id);
    if (!note) return null;
    const moved = new Map(nodes).set(id, { ...note, parentId: newParentId });
    const before = isNotePublic(id, nodes, publicPagesEnabled);
    const after = isNotePublic(id, moved, publicPagesEnabled);
    if (before === after) return null;
    // Publishing: the root it joins. Unpublishing: the excluded note it
    // moves into, or else the root it leaves.
    const because = after
        ? deciding(id, moved)
        : (deciding(id, moved) ?? deciding(id, nodes));
    return { publish: after, because };
}

/**
 * What the share popover (S11) shows for a note, whether or not public
 * pages are on:
 * - root: the note is a share root;
 * - priv: no share root above it (it can be published);
 * - inh: public through `root`;
 * - exc: hidden itself, inside `root`;
 * - under: hidden because `hiddenBy` above it is hidden (spec: it can't
 *   be shown again on its own).
 */
export type ShareState<T> =
    | { kind: "root" }
    | { kind: "priv" }
    | { kind: "inh"; root: T }
    | { kind: "exc"; root: T }
    | { kind: "under"; hiddenBy: T };

export function shareState<T extends ShareNode>(
    id: string,
    nodes: ReadonlyMap<string, T>,
): ShareState<T> {
    const node = deciding(id, nodes);
    if (node === null) return { kind: "priv" };
    if (!node.shareExcluded) {
        return node.id === id ? { kind: "root" } : { kind: "inh", root: node };
    }
    // Hiding only means something inside a published branch.
    const root =
        node.parentId === null ? null : shareRootFrom(node.parentId, nodes);
    if (root === null) return { kind: "priv" };
    return node.id === id
        ? { kind: "exc", root }
        : { kind: "under", hiddenBy: node };
}

// The nearest share root from `id` up, past any hidden notes.
function shareRootFrom<T extends ShareNode>(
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
        if (node.isShareRoot && !node.shareExcluded) return node;
    }
    return null;
}

/**
 * How many notes inside a share root are public and how many are hidden
 * (with public pages on).
 */
export function shareCounts(
    rootId: string,
    nodes: ReadonlyMap<string, ShareNode>,
): { publicCount: number; hiddenCount: number } {
    const children = new Map<string, string[]>();
    for (const node of nodes.values()) {
        if (node.parentId === null) continue;
        children.set(node.parentId, [
            ...(children.get(node.parentId) ?? []),
            node.id,
        ]);
    }
    let publicCount = 0;
    let hiddenCount = 0;
    const stack = [...(children.get(rootId) ?? [])];
    for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
        if (isNotePublic(id, nodes, true)) publicCount++;
        else hiddenCount++;
        stack.push(...(children.get(id) ?? []));
    }
    return { publicCount, hiddenCount };
}

/**
 * A note's part of a public URL (O2–O4 are open, so this is provisional):
 * lower case, spaces become hyphens, anything but letters a–z, digits,
 * hyphens and Hangul is dropped, and repeated or outer hyphens go. An
 * empty result falls back to the first 8 characters of the note's id.
 * Two notes may get the same slug; that isn't handled yet.
 */
export function slugify(title: string, id: string): string {
    const slug = title
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9\-ᄀ-ᇿ㄰-㆏가-힣]/g, "")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
    return slug || id.slice(0, 8);
}

type TitledShareNode = ShareNode & { title: string };

/**
 * The slugs from a note's share root down to it, joined with "/" (the part
 * after `@username/`). A note outside any published branch gets the path
 * it would have once published.
 */
export function slugPath(
    id: string,
    nodes: ReadonlyMap<string, TitledShareNode>,
): string {
    const state = shareState(id, nodes);
    const rootId =
        state.kind === "inh" || state.kind === "exc" ? state.root.id : id;
    const slugs: string[] = [];
    const seen = new Set<string>();
    for (
        let node = nodes.get(id);
        node && !seen.has(node.id);
        node = node.parentId === null ? undefined : nodes.get(node.parentId)
    ) {
        seen.add(node.id);
        slugs.unshift(slugify(node.title, node.id));
        if (node.id === rootId) break;
    }
    return slugs.join("/");
}

/** The public path of a note: `@username/` and its slug path. */
export function publicPath(
    id: string,
    nodes: ReadonlyMap<string, TitledShareNode>,
    username: string,
): string {
    return `@${username}/${slugPath(id, nodes)}`;
}

/**
 * The share roots inside `id` (with `id` itself when `withSelf`) that a
 * share at `id` would reach: publishing `id`, or showing it again, merges
 * them into that share. Roots inside a hidden note stay shares of their
 * own. `id`'s own hidden flag is ignored unless `withSelf`.
 */
export function shareRootsWithin(
    id: string,
    nodes: ReadonlyMap<string, ShareNode>,
    withSelf = false,
): string[] {
    const children = new Map<string, string[]>();
    for (const node of nodes.values()) {
        if (node.parentId === null) continue;
        children.set(node.parentId, [
            ...(children.get(node.parentId) ?? []),
            node.id,
        ]);
    }
    const roots: string[] = [];
    const stack = withSelf ? [id] : [...(children.get(id) ?? [])];
    const seen = new Set<string>();
    for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
        if (seen.has(next)) continue;
        seen.add(next);
        const node = nodes.get(next);
        if (node?.shareExcluded) continue;
        if (node?.isShareRoot) roots.push(next);
        stack.push(...(children.get(next) ?? []));
    }
    return roots;
}

/**
 * The share roots that moving `id` under `newParentId` merges into the
 * published branch there (the user's rule for S11): the moved roots that
 * branch reaches, when the new parent is public through a share root.
 */
export function shareRootsMergedByMove(
    id: string,
    newParentId: string | null,
    nodes: ReadonlyMap<string, ShareNode>,
): string[] {
    if (newParentId === null) return [];
    const target = shareState(newParentId, nodes).kind;
    if (target !== "root" && target !== "inh") return [];
    return shareRootsWithin(id, nodes, true);
}

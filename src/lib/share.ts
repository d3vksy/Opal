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

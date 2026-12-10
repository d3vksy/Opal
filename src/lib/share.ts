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
    if (!publicPagesEnabled) return false;
    const seen = new Set<string>();
    for (
        let node = nodes.get(id);
        node && !seen.has(node.id);
        node = node.parentId === null ? undefined : nodes.get(node.parentId)
    ) {
        seen.add(node.id);
        if (node.shareExcluded) return false;
        if (node.isShareRoot) return true;
    }
    return false;
}

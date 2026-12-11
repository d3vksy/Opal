// Old public paths of notes (note_slug_history), kept so their links can
// redirect (308) once the public pages exist (S01). A path is the part
// after `@username/`.

export type SlugHistoryEntry = { noteId: string; path: string };

/** Adds `entries`, once each; the latest owner of a path wins. */
export function addSlugHistory(
    history: readonly SlugHistoryEntry[],
    entries: readonly SlugHistoryEntry[],
): SlugHistoryEntry[] {
    const paths = new Set(entries.map((entry) => entry.path));
    return [...history.filter((entry) => !paths.has(entry.path)), ...entries];
}

/**
 * Takes back the latest path recorded for each of `noteIds`, as undoing
 * the change that recorded them does (their titles may have changed since).
 */
export function removeLatestSlugHistory(
    history: readonly SlugHistoryEntry[],
    noteIds: readonly string[],
): SlugHistoryEntry[] {
    const latest = new Set<number>();
    for (const noteId of noteIds) {
        const index = history.findLastIndex((e) => e.noteId === noteId);
        if (index !== -1) latest.add(index);
    }
    return history.filter((_, index) => !latest.has(index));
}

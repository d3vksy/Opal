/** The note id in a /notes/{id} path, or null (also for a malformed id). */
export function noteIdFromPath(pathname: string): string | null {
    const match = /^\/notes\/([^/]+)$/.exec(pathname);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return null;
    }
}

// Edits that failed to save (S08-E1), kept in this browser until a save
// succeeds (G9), so a closed tab or a failed save on leaving a note does
// not lose them. Opening the note again restores the kept copy.
export type UnsavedNote = { title: string; content: string };

const PREFIX = "opal:unsaved:";

export function keepUnsaved(id: string, note: UnsavedNote) {
    try {
        window.localStorage.setItem(
            PREFIX + id,
            JSON.stringify({ title: note.title, content: note.content }),
        );
    } catch {
        // Storage full or blocked: the editor still shows "Not saved".
    }
}

/** The kept copy of a note, or null when there is none or it is unreadable. */
export function readUnsaved(id: string): UnsavedNote | null {
    try {
        const raw = window.localStorage.getItem(PREFIX + id);
        if (raw === null) return null;
        const value: unknown = JSON.parse(raw);
        if (
            typeof value === "object" &&
            value !== null &&
            "title" in value &&
            "content" in value &&
            typeof value.title === "string" &&
            typeof value.content === "string"
        ) {
            return { title: value.title, content: value.content };
        }
        return null;
    } catch {
        return null;
    }
}

/** Drops every kept copy (signing out, deleting the account). */
export function clearAllUnsaved() {
    try {
        const storage = window.localStorage;
        const keys = Array.from({ length: storage.length }, (_, i) =>
            storage.key(i),
        );
        for (const key of keys) {
            if (key?.startsWith(PREFIX)) storage.removeItem(key);
        }
    } catch {
        // Storage blocked: nothing was kept either.
    }
}

export function clearUnsaved(id: string) {
    try {
        window.localStorage.removeItem(PREFIX + id);
    } catch {
        // Nothing to do; a stale copy is ignored once it matches the note.
    }
}

// Old public paths of notes (note_slug_history), kept so their links can
// redirect (308) to where the note is now. A path is the part after
// `@username/`; lib/public-path.ts records and follows them.

export type SlugHistoryEntry = { noteId: string; path: string };

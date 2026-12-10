// Notes data access. The signatures are the ones the real backend will
// implement; for now they read and write the mock store in this browser
// (frontend-first phase), so they must run on the client.
import {
    mockNotesLatencyMs,
    mockSaveFails,
    readMockNotes,
    writeMockNotes,
    type MockNote,
} from "@/mocks/notes";

import { keyBefore } from "../sort-key";
import { isWithin, subtreeIds } from "../tree";

export type NoteTreeItem = {
    id: string;
    parentId: string | null;
    title: string;
    sortKey: string;
    /** When the note was pinned (the Pinned list runs oldest first), or null. */
    pinnedAt: string | null;
    /** Publishes this note and the notes inside it (see lib/share.ts). */
    isShareRoot: boolean;
    /** Hides this note and the notes inside it from a published branch. */
    shareExcluded: boolean;
};

export type Note = NoteTreeItem & { content: string; updatedAt: string };

export type DataErrorCode = "not_found" | "cycle" | "unavailable";

export type DataResult<T> =
    { ok: true; data: T } | { ok: false; code: DataErrorCode };

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The tree entry of a note (a note without its content). */
export function toTreeItem(note: NoteTreeItem): NoteTreeItem {
    const { id, parentId, title, sortKey, pinnedAt } = note;
    const { isShareRoot, shareExcluded } = note;
    return {
        id,
        parentId,
        title,
        sortKey,
        pinnedAt,
        isShareRoot,
        shareExcluded,
    };
}

// Runs `operation` against the store right away (so a read issued after a
// write sees it), then waits like a network round trip. A storage error
// becomes "unavailable" instead of a thrown exception.
async function withStore<T>(
    operation: (notes: MockNote[]) => DataResult<T>,
): Promise<DataResult<T>> {
    let result: DataResult<T>;
    try {
        result = operation(readMockNotes());
    } catch {
        result = { ok: false, code: "unavailable" };
    }
    await delay(mockNotesLatencyMs);
    return result;
}

/** Every note the current user owns, without content, in sort-key order. */
export function getNoteTree(): Promise<DataResult<NoteTreeItem[]>> {
    return withStore((notes) => ({
        ok: true,
        data: notes
            .map(toTreeItem)
            .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1)),
    }));
}

export function getNote(id: string): Promise<DataResult<Note>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        return note ? { ok: true, data: { ...note } } : notFound();
    });
}

/**
 * Creates a note inside `parentId` (root when omitted): at `sortKey`, or
 * first among its siblings when that is omitted.
 */
export function createNote({
    parentId = null,
    title,
    content = "",
    sortKey,
}: {
    parentId?: string | null;
    title: string;
    content?: string;
    sortKey?: string;
}): Promise<DataResult<Note>> {
    return withStore((notes) => {
        // The parent may have been deleted while the draft was open.
        if (parentId !== null && !notes.some((n) => n.id === parentId)) {
            return notFound();
        }
        const firstSibling = notes
            .filter((n) => n.parentId === parentId)
            .reduce<string | null>(
                (min, n) => (min === null || n.sortKey < min ? n.sortKey : min),
                null,
            );
        const note: MockNote = {
            id: crypto.randomUUID(),
            parentId,
            title,
            content,
            sortKey: sortKey ?? keyBefore(firstSibling),
            pinnedAt: null,
            isShareRoot: false,
            shareExcluded: false,
            updatedAt: new Date().toISOString(),
        };
        writeMockNotes([...notes, note]);
        return { ok: true, data: { ...note } };
    });
}

export function updateNote({
    id,
    title,
    content,
}: {
    id: string;
    title?: string;
    content?: string;
}): Promise<DataResult<Note>> {
    return withStore((notes) => {
        if (mockSaveFails()) throw new Error("Mock save failure");
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        if (title !== undefined) note.title = title;
        if (content !== undefined) note.content = content;
        note.updatedAt = new Date().toISOString();
        writeMockNotes(notes);
        return { ok: true, data: { ...note } };
    });
}

/**
 * Moves a note (and everything inside it) under `parentId` (null = top
 * level) at `sortKey`. A note can't go inside itself ("cycle").
 */
export function moveNote({
    id,
    parentId,
    sortKey,
}: {
    id: string;
    parentId: string | null;
    sortKey: string;
}): Promise<DataResult<NoteTreeItem>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        if (parentId !== null) {
            const byId = new Map(notes.map((n) => [n.id, n]));
            if (!byId.has(parentId)) return notFound();
            if (isWithin(byId, parentId, id))
                return { ok: false, code: "cycle" };
        }
        note.parentId = parentId;
        note.sortKey = sortKey;
        writeMockNotes(notes);
        return { ok: true, data: toTreeItem(note) };
    });
}

/** Deletes a note and every note inside it, for good (Q4: no trash). */
export function deleteNote({
    id,
}: {
    id: string;
}): Promise<DataResult<{ deletedIds: string[] }>> {
    return withStore((notes) => {
        if (!notes.some((n) => n.id === id)) return notFound();
        const deleted = new Set(subtreeIds(notes, id));
        writeMockNotes(notes.filter((n) => !deleted.has(n.id)));
        return { ok: true, data: { deletedIds: [...deleted] } };
    });
}

export function setPinned({
    id,
    pinned,
}: {
    id: string;
    pinned: boolean;
}): Promise<DataResult<NoteTreeItem>> {
    return withStore((notes) => {
        const note = notes.find((n) => n.id === id);
        if (!note) return notFound();
        if (pinned !== (note.pinnedAt !== null)) {
            note.pinnedAt = pinned ? new Date().toISOString() : null;
            writeMockNotes(notes);
        }
        return { ok: true, data: toTreeItem(note) };
    });
}

function notFound(): { ok: false; code: DataErrorCode } {
    return { ok: false, code: "not_found" };
}

"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useRef, useState } from "react";

import {
    getNoteTree,
    toTreeItem,
    updateNote,
    type NoteTreeItem,
} from "@/lib/data/notes";

type NotesContextValue = {
    /** null while the first load is in flight or after it failed. */
    tree: NoteTreeItem[] | null;
    loadFailed: boolean;
    /** Puts a created or changed note into the tree (data-layer result). */
    upsertTreeItem: (item: NoteTreeItem) => void;
    /** Takes notes deleted here out of the tree. */
    removeTreeItems: (ids: readonly string[]) => void;
    /** Whether the note was deleted here (its editor stops saving). */
    wasDeleted: (id: string) => boolean;
    /** Changes on every "New note", so /notes starts a fresh draft. */
    draftKey: number;
    /** Where the draft's note will be created (null = top level). */
    draftParentId: string | null;
    startNewNote: (parentId?: string | null) => void;
    /**
     * Renames a note. The open editor of that note does it (so it shows the
     * new title and saves it like typing); otherwise it is saved directly.
     * Resolves to whether it saved or was handed to the editor.
     */
    renameNote: (id: string, title: string) => Promise<boolean>;
    /** The editor of `id` takes renames for it until the returned cleanup. */
    takeRenames: (id: string, rename: (title: string) => void) => () => void;
    /** The owner's "Public pages on" setting (spec 5.1). */
    publicPagesEnabled: boolean;
};

const NotesContext = createContext<NotesContextValue | null>(null);

export function useNotes() {
    const value = use(NotesContext);
    if (!value) throw new Error("useNotes must be used inside NotesProvider");
    return value;
}

function bySortKey(a: NoteTreeItem, b: NoteTreeItem) {
    return a.sortKey < b.sortKey ? -1 : 1;
}

export function NotesProvider({
    publicPagesEnabled,
    children,
}: {
    publicPagesEnabled: boolean;
    children: React.ReactNode;
}) {
    const router = useRouter();
    const [tree, setTree] = useState<NoteTreeItem[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [draft, setDraft] = useState({
        key: 0,
        parentId: null as string | null,
    });
    const renamersRef = useRef(new Map<string, (title: string) => void>());
    const deletedRef = useRef(new Set<string>());
    // Notes created or saved before the tree has loaded, merged in once it
    // arrives (the load may have read the store before they existed).
    const earlyItemsRef = useRef<Map<string, NoteTreeItem> | null>(new Map());

    useEffect(() => {
        let current = true;
        getNoteTree().then((result) => {
            if (!current) return;
            if (!result.ok) {
                setLoadFailed(true);
                return;
            }
            const early = earlyItemsRef.current ?? new Map();
            earlyItemsRef.current = null;
            setTree(
                [
                    ...result.data.filter((item) => !early.has(item.id)),
                    ...early.values(),
                ].sort(bySortKey),
            );
        });
        return () => {
            current = false;
        };
    }, []);

    function upsertTreeItem(item: NoteTreeItem) {
        // A save or move that finishes after the note was deleted.
        if (deletedRef.current.has(item.id)) return;
        earlyItemsRef.current?.set(item.id, item);
        setTree((items) =>
            items === null
                ? items
                : [...items.filter((i) => i.id !== item.id), item].sort(
                      bySortKey,
                  ),
        );
    }

    function removeTreeItems(ids: readonly string[]) {
        const gone = new Set(ids);
        for (const id of ids) {
            deletedRef.current.add(id);
            earlyItemsRef.current?.delete(id);
        }
        setTree((items) =>
            items === null ? items : items.filter((i) => !gone.has(i.id)),
        );
    }

    function startNewNote(parentId: string | null = null) {
        setDraft((current) => ({ key: current.key + 1, parentId }));
        router.push("/notes");
    }

    async function renameNote(id: string, title: string) {
        const rename = renamersRef.current.get(id);
        if (rename) {
            // The tree shows it now; the editor's save confirms it.
            setTree((items) =>
                items === null
                    ? items
                    : items.map((i) => (i.id === id ? { ...i, title } : i)),
            );
            rename(title);
            return true;
        }
        const result = await updateNote({ id, title });
        if (result.ok) upsertTreeItem(toTreeItem(result.data));
        return result.ok;
    }

    function takeRenames(id: string, rename: (title: string) => void) {
        renamersRef.current.set(id, rename);
        return () => {
            if (renamersRef.current.get(id) === rename) {
                renamersRef.current.delete(id);
            }
        };
    }

    return (
        <NotesContext
            value={{
                tree,
                loadFailed,
                upsertTreeItem,
                removeTreeItems,
                wasDeleted: (id) => deletedRef.current.has(id),
                draftKey: draft.key,
                draftParentId: draft.parentId,
                startNewNote,
                renameNote,
                takeRenames,
                publicPagesEnabled,
            }}
        >
            {children}
        </NotesContext>
    );
}

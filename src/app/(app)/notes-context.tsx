"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useRef, useState } from "react";

import { getNoteTree, type NoteTreeItem } from "@/lib/data/notes";

type NotesContextValue = {
    /** null while the first load is in flight or after it failed. */
    tree: NoteTreeItem[] | null;
    loadFailed: boolean;
    /** Puts a created or changed note into the tree (data-layer result). */
    upsertTreeItem: (item: NoteTreeItem) => void;
    /** Changes on every "New note", so /notes starts a fresh draft. */
    draftKey: number;
    startNewNote: () => void;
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
    const [draftKey, setDraftKey] = useState(0);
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
        earlyItemsRef.current?.set(item.id, item);
        setTree((items) =>
            items === null
                ? items
                : [...items.filter((i) => i.id !== item.id), item].sort(
                      bySortKey,
                  ),
        );
    }

    function startNewNote() {
        setDraftKey((key) => key + 1);
        router.push("/notes");
    }

    return (
        <NotesContext
            value={{
                tree,
                loadFailed,
                upsertTreeItem,
                draftKey,
                startNewNote,
                publicPagesEnabled,
            }}
        >
            {children}
        </NotesContext>
    );
}

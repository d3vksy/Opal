"use client";

import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
    createContext,
    use,
    useCallback,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";

import { publicPagesSwitchedOff, subscribeAccount } from "@/lib/data/account";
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
    /** Sets whether notes are share roots (a merge or its undo, S11). */
    setShareRoots: (ids: readonly string[], isShareRoot: boolean) => void;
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
    /**
     * Puts the keyboard focus in the editor of `id`: now when it is open,
     * else once it opens (S14 search).
     */
    focusEditor: (id: string) => void;
    /** The editor of `id` takes focus requests until the returned cleanup. */
    takeEditorFocus: (id: string, focus: () => void) => () => void;
    /** The owner's "Public pages on" setting (spec 5.1). */
    publicPagesEnabled: boolean;
    /** The owner's username, for public URLs. */
    username: string;
    /** The note whose share popover (S11) is open, or null. */
    shareOpenFor: string | null;
    setShareOpenFor: React.Dispatch<React.SetStateAction<string | null>>;
    /** Shows a message at the bottom for 5s, with Undo when given. */
    showToast: (message: string, undo?: () => void) => void;
    hideToast: () => void;
    /**
     * Where the toast shows instead of the page's corner, or null: a modal
     * dialog's own live region while it is open.
     */
    setToastHost: (host: HTMLElement | null) => void;
};

const TOAST_MS = 5000;
const PENDING_FOCUS_MS = 5000;
// Matches the toast's leave transition (duration-140).
const TOAST_LEAVE_MS = 140;

type Toast = { key: number; message: string; undo?: () => void };

// Replaces the toast: the one on screen leaves first, then `next` (if any)
// comes in. With nothing on screen, `next` comes in at once.
function leave(next: Toast | null) {
    return ({ shown }: { shown: Toast | null }) =>
        shown ? { shown, next } : { shown: next, next: undefined };
}

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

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
    publicPagesEnabled: publicPagesSetting,
    username,
    children,
}: {
    publicPagesEnabled: boolean;
    username: string;
    children: React.ReactNode;
}) {
    // "Public pages on" (S16-U) lives in the browser for now; Settings
    // changes it while the page is open.
    const switchedOff = useSyncExternalStore(
        subscribeAccount,
        publicPagesSwitchedOff,
        () => false,
    );
    const publicPagesEnabled = publicPagesSetting && !switchedOff;
    const [shareOpenFor, setShareOpenFor] = useState<string | null>(null);
    const [toastHost, setToastHost] = useState<HTMLElement | null>(null);
    // The toast on screen, and the one to show once it has left: a new
    // toast waits for the old one to slide out, so they never overlap.
    const [toasts, setToasts] = useState<{
        shown: Toast | null;
        next: Toast | null | undefined;
    }>({ shown: null, next: undefined });
    const toast = toasts.shown;
    const leaving = toasts.next !== undefined;
    const toastKey = useRef(0);
    useEffect(() => {
        if (!toast || leaving) return;
        const timer = setTimeout(() => setToasts(leave(null)), TOAST_MS);
        return () => clearTimeout(timer);
    }, [toast, leaving]);
    useEffect(() => {
        if (!leaving) return;
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        const timer = setTimeout(
            () =>
                setToasts(({ next }) => ({
                    shown: next ?? null,
                    next: undefined,
                })),
            reduced ? 0 : TOAST_LEAVE_MS,
        );
        return () => clearTimeout(timer);
    }, [leaving]);
    function showToast(message: string, undo?: () => void) {
        toastKey.current += 1;
        setToasts(leave({ key: toastKey.current, message, undo }));
    }

    const router = useRouter();
    const [tree, setTree] = useState<NoteTreeItem[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [draft, setDraft] = useState({
        key: 0,
        parentId: null as string | null,
    });
    const renamersRef = useRef(new Map<string, (title: string) => void>());
    const focusersRef = useRef(new Map<string, () => void>());
    // A request for an editor not open yet, kept for a few seconds (it
    // may fail to load, or another note may open first).
    const pendingFocusRef = useRef<{ id: string; at: number } | null>(null);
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

    function setShareRoots(ids: readonly string[], isShareRoot: boolean) {
        if (ids.length === 0) return;
        const changed = new Set(ids);
        setTree((items) =>
            items === null
                ? items
                : items.map((i) =>
                      changed.has(i.id) ? { ...i, isShareRoot } : i,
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

    const focusEditor = useCallback((id: string) => {
        const focus = focusersRef.current.get(id);
        pendingFocusRef.current = focus ? null : { id, at: Date.now() };
        focus?.();
    }, []);

    const takeEditorFocus = useCallback((id: string, focus: () => void) => {
        focusersRef.current.set(id, focus);
        const pending = pendingFocusRef.current;
        pendingFocusRef.current = null;
        if (pending?.id === id && Date.now() - pending.at < PENDING_FOCUS_MS) {
            focus();
        }
        return () => {
            if (focusersRef.current.get(id) === focus) {
                focusersRef.current.delete(id);
            }
        };
    }, []);

    const toastNode = toast && (
        <div
            key={toast.key}
            inert={leaving}
            data-leaving={leaving || undefined}
            className={`fixed bottom-6 z-50 flex ${toastHost === null ? "left-[calc(50%+146px)]" : "left-1/2"} -translate-x-1/2 items-center gap-4 rounded-[10px] bg-(--foreground) px-[18px] py-3 text-sm leading-[1.55] whitespace-nowrap text-(--primary-foreground) shadow-(--shadow) transition-[opacity,translate] duration-180 ease-out data-leaving:duration-140 data-leaving:ease-in motion-safe:data-leaving:translate-y-1 motion-safe:data-leaving:opacity-0 motion-reduce:transition-none starting:translate-y-2 starting:opacity-0`}
        >
            {toast.message}
            {toast.undo && (
                <button
                    type="button"
                    onClick={() => {
                        // Leaves at once: a second click
                        // can't undo twice.
                        setToasts(leave(null));
                        toast.undo?.();
                    }}
                    className={`cursor-pointer font-semibold text-(--toast-action) ${focusRing}`}
                >
                    Undo
                </button>
            )}
        </div>
    );

    return (
        <NotesContext
            value={{
                tree,
                loadFailed,
                upsertTreeItem,
                setShareRoots,
                removeTreeItems,
                wasDeleted: (id) => deletedRef.current.has(id),
                draftKey: draft.key,
                draftParentId: draft.parentId,
                startNewNote,
                renameNote,
                takeRenames,
                focusEditor,
                takeEditorFocus,
                publicPagesEnabled,
                username,
                shareOpenFor,
                setShareOpenFor,
                showToast,
                hideToast: () => setToasts(leave(null)),
                setToastHost,
            }}
        >
            {children}
            {/* Stays mounted so screen readers announce each message. A
                modal dialog (Settings) hosts the toast inside itself while
                open, where it can be reached; the page behind is inert. */}
            <div role="status">{toastHost === null && toastNode}</div>
            {toastHost !== null && createPortal(toastNode, toastHost)}
        </NotesContext>
    );
}

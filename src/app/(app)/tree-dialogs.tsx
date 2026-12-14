"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import {
    CircleAlert,
    FileText,
    Folder,
    FolderOpen,
    Search,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { NoteTreeItem } from "@/lib/data/notes";
import { childrenOf, isWithin } from "@/lib/tree";

// Confirmations and the destination picker of the note tree (D01, D02,
// S10). Each is open while rendered; the tree decides which one shows.

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

const button = `inline-flex h-9 cursor-pointer items-center justify-center rounded-[10px] border px-3.5 text-sm font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const outlineButton = `${button} border-(--input) bg-(--card) text-(--foreground)`;
const primaryButton = `${button} border-transparent bg-(--primary) text-(--primary-foreground)`;
const dangerButton = `${button} border-transparent bg-(--destructive) text-(--primary-foreground)`;

// D01, D02 and Move to open and close the same way: the backdrop fades,
// the panel fades in from a little smaller and lower. Each dialog mounts
// open, so opening starts from @starting-style; closing uses Base UI's
// ending frame and is quicker. Off for reduced motion.
const motion =
    "ease-out data-ending-style:opacity-0 data-ending-style:duration-120 starting:opacity-0 motion-reduce:transition-none";
const backdrop = `fixed inset-0 z-[300] bg-(--overlay) transition-opacity duration-150 ${motion}`;
const popup = `fixed top-1/2 left-1/2 z-[300] flex w-[440px] max-w-[calc(100vw-48px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-[14px] bg-(--card) p-6 text-(--foreground) shadow-(--shadow) outline-none transition-[opacity,scale,translate] duration-160 data-ending-style:translate-y-[calc(-50%+4px)] data-ending-style:scale-96 starting:translate-y-[calc(-50%+4px)] starting:scale-96 ${motion}`;
const title = "text-lg leading-[1.4] font-bold tracking-[-0.01em]";
const description = "text-[15px] leading-[1.55] text-(--muted-foreground)";
const actions = "mt-2 flex justify-end gap-2";

type DialogProps = {
    /** Where the dialog renders: inside the app shell, for its colours. */
    container: HTMLElement | null;
    /** Where focus goes when the dialog closes. */
    finalFocus: () => HTMLElement | null;
    /** false while it animates out; the tree keeps it rendered till then. */
    open: boolean;
    /** Asks to close: Esc, Cancel or the backdrop. */
    onClose: () => void;
    /** Closing has finished; the tree can stop rendering it. */
    onClosed: () => void;
};

/**
 * Focus goes back as soon as a dialog starts closing, so the closing
 * animation doesn't hold it (Base UI's finalFocus waits for the end).
 */
function useFocusOnClose(open: boolean, finalFocus: () => HTMLElement | null) {
    const restore = useEffectEvent(() => finalFocus()?.focus());
    useEffect(() => {
        if (!open) restore();
    }, [open]);
}

/** A one-line notice (the mockup's offnote), in dialogs and popovers. */
export function Notice({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex items-start gap-2 rounded-lg bg-(--muted) px-2.5 py-2 text-[13px] leading-[1.45] text-(--foreground)">
            <CircleAlert
                size={14}
                aria-hidden="true"
                className="mt-0.5 flex-none text-(--muted-foreground)"
            />
            <span>{children}</span>
        </div>
    );
}

/**
 * What merging share roots into another share means for their links (the
 * user's rule, S11), or null when nothing merges.
 */
export function mergeNotice(roots: readonly NoteTreeItem[]): string | null {
    if (roots.length === 0) return null;
    if (roots.length === 1) {
        return `${quoted(roots[0])} is already published. Its link will change, and old links will redirect.`;
    }
    return `${roots.length} notes inside are already published. Their links will change, and old links will redirect.`;
}

function quoted(note: NoteTreeItem) {
    return `“${note.title || "Untitled"}”`;
}

/** D02: deleting is permanent (Q4), so it is confirmed with the count. */
export function DeleteDialog({
    note,
    insideCount,
    onDelete,
    container,
    finalFocus,
    open,
    onClose,
    onClosed,
}: DialogProps & {
    note: NoteTreeItem;
    insideCount: number;
    /** Resolves to whether the note was deleted. */
    onDelete: () => Promise<boolean>;
}) {
    useFocusOnClose(open, finalFocus);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    return (
        <AlertDialog.Root
            open={open}
            // Not while deleting: it can't be called off once sent.
            onOpenChange={(next) => !next && !busy && onClose()}
            onOpenChangeComplete={(next) => !next && onClosed()}
        >
            <AlertDialog.Portal container={container}>
                <AlertDialog.Backdrop className={backdrop} />
                <AlertDialog.Popup
                    className={popup}
                    initialFocus={cancelRef}
                    finalFocus={false}
                >
                    <AlertDialog.Title className={title}>
                        Delete {quoted(note)}?
                    </AlertDialog.Title>
                    <AlertDialog.Description className={description}>
                        {insideCount > 0 &&
                            `This also deletes ${insideCount} ${insideCount === 1 ? "note" : "notes"} inside it. `}
                        This can’t be undone.
                    </AlertDialog.Description>
                    {failed && (
                        <p
                            role="alert"
                            className="text-sm text-(--destructive)"
                        >
                            Couldn’t delete it. Try again.
                        </p>
                    )}
                    <div className={actions}>
                        <AlertDialog.Close
                            ref={cancelRef}
                            disabled={busy}
                            className={outlineButton}
                        >
                            Cancel
                        </AlertDialog.Close>
                        <button
                            type="button"
                            disabled={busy}
                            className={dangerButton}
                            onClick={async () => {
                                setBusy(true);
                                setFailed(false);
                                if (!(await onDelete())) {
                                    setBusy(false);
                                    setFailed(true);
                                }
                            }}
                        >
                            Delete
                        </button>
                    </div>
                </AlertDialog.Popup>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    );
}

/**
 * D01: only a move that changes whether the note is public asks first.
 * `because` is the share root it joins or leaves, or the excluded note it
 * moves into.
 */
export function ShareChangeDialog({
    note,
    change,
    merged,
    onMove,
    container,
    finalFocus,
    open,
    onClose,
    onClosed,
}: DialogProps & {
    note: NoteTreeItem;
    /** Whether the move publishes or unpublishes it; null when neither. */
    change: { publish: boolean; because: NoteTreeItem | null } | null;
    /** Share roots the move merges into a published branch (S11). */
    merged: readonly NoteTreeItem[];
    onMove: () => void;
}) {
    useFocusOnClose(open, finalFocus);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const where = change?.because?.title || "Untitled";
    let text: string | null = null;
    if (change?.publish) {
        text = `Moving it into ${where} puts it on your public page. Anyone with its link can read it.`;
    } else if (change?.because?.shareExcluded) {
        text = `Moving it into ${where} hides it from your public page. Its link will stop working.`;
    } else if (change) {
        text = `Moving it out of ${where} takes it off your public page. Its link will stop working.`;
    }
    const notice = mergeNotice(merged);
    return (
        <AlertDialog.Root
            open={open}
            onOpenChange={(next) => !next && onClose()}
            onOpenChangeComplete={(next) => !next && onClosed()}
        >
            <AlertDialog.Portal container={container}>
                <AlertDialog.Backdrop className={backdrop} />
                <AlertDialog.Popup
                    className={popup}
                    initialFocus={cancelRef}
                    finalFocus={false}
                >
                    <AlertDialog.Title className={title}>
                        {change === null
                            ? "Move"
                            : change.publish
                              ? "Publish"
                              : "Unpublish"}{" "}
                        {quoted(note)}?
                    </AlertDialog.Title>
                    <AlertDialog.Description
                        render={<div />}
                        className={`${description} flex flex-col gap-3`}
                    >
                        {text && <p className="m-0">{text}</p>}
                        {notice && <Notice>{notice}</Notice>}
                    </AlertDialog.Description>
                    <div className={actions}>
                        <AlertDialog.Close
                            ref={cancelRef}
                            className={outlineButton}
                        >
                            Cancel
                        </AlertDialog.Close>
                        <button
                            type="button"
                            className={primaryButton}
                            onClick={onMove}
                        >
                            Move
                        </button>
                    </div>
                </AlertDialog.Popup>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    );
}

type Destination = {
    /** null = top level. */
    id: string | null;
    label: string;
    level: number;
    icon: typeof Folder;
    disabled: boolean;
};

/**
 * S10: pick the note to move into. The note itself, the notes inside it
 * and its current parent can't be picked.
 */
export function MoveDialog({
    note,
    notes,
    onMove,
    container,
    finalFocus,
    open,
    onClose,
    onClosed,
}: DialogProps & {
    note: NoteTreeItem;
    notes: NoteTreeItem[];
    onMove: (parentId: string | null) => void;
}) {
    useFocusOnClose(open, finalFocus);
    const [query, setQuery] = useState("");
    // undefined until something is picked; null is "Top level".
    const [picked, setPicked] = useState<string | null | undefined>();
    const listRef = useRef<HTMLDivElement>(null);

    const byId = new Map(notes.map((item) => [item.id, item]));
    const all: Destination[] = [
        {
            id: null,
            label: "Top level",
            level: 0,
            icon: Folder,
            disabled: note.parentId === null,
        },
    ];
    const visit = (parentId: string | null, level: number) => {
        for (const item of childrenOf(notes, parentId)) {
            const hasChildren = notes.some((n) => n.parentId === item.id);
            all.push({
                id: item.id,
                label: item.title || "Untitled",
                level,
                icon: hasChildren ? FolderOpen : FileText,
                disabled:
                    item.id === note.parentId ||
                    isWithin(byId, item.id, note.id),
            });
            visit(item.id, level + 1);
        }
    };
    visit(null, 1);
    const needle = query.trim().toLowerCase();
    const shown = needle
        ? all.filter(
              (item) =>
                  item.id !== null && item.label.toLowerCase().includes(needle),
          )
        : all;
    const enabled = shown.filter((item) => !item.disabled);
    const pickedShown = enabled.find((item) => item.id === picked);
    const optionId = (item: Destination) => `move-to-${item.id ?? "top"}`;

    function onListKeyDown(event: React.KeyboardEvent) {
        const at = pickedShown ? enabled.indexOf(pickedShown) : -1;
        let next: Destination | undefined;
        if (event.key === "ArrowDown") next = enabled[at + 1] ?? enabled[0];
        else if (event.key === "ArrowUp") {
            next = enabled[at - 1] ?? enabled[enabled.length - 1];
        } else if (event.key === "Home") next = enabled[0];
        else if (event.key === "End") next = enabled[enabled.length - 1];
        else if (event.key === "Enter" && pickedShown) {
            onMove(pickedShown.id);
            return;
        } else return;
        event.preventDefault();
        if (!next) return;
        setPicked(next.id);
        listRef.current
            ?.querySelector(`#${CSS.escape(optionId(next))}`)
            ?.scrollIntoView({ block: "nearest" });
    }

    return (
        <Dialog.Root
            open={open}
            onOpenChange={(next) => !next && onClose()}
            onOpenChangeComplete={(next) => !next && onClosed()}
        >
            <Dialog.Portal container={container}>
                <Dialog.Backdrop className={backdrop} />
                <Dialog.Popup className={popup} finalFocus={false}>
                    <Dialog.Title className={`${title} mb-1`}>
                        Move {quoted(note)}
                    </Dialog.Title>
                    <label className="flex h-10 items-center gap-2 rounded-[10px] border border-(--input) bg-(--card) px-2.5 text-(--muted-foreground) focus-within:border-transparent focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-(--ring)">
                        <Search size={16} className="flex-none" />
                        <input
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                if (
                                    event.key === "ArrowDown" ||
                                    event.key === "ArrowUp"
                                ) {
                                    listRef.current?.focus();
                                    onListKeyDown(event);
                                }
                            }}
                            placeholder="Search notes"
                            aria-label="Search destination"
                            className="min-w-0 flex-1 bg-transparent text-[15px] text-(--foreground) outline-none [&::-webkit-search-cancel-button]:hidden"
                        />
                    </label>
                    <div
                        ref={listRef}
                        role="listbox"
                        aria-label="Destination"
                        tabIndex={0}
                        aria-activedescendant={
                            pickedShown ? optionId(pickedShown) : undefined
                        }
                        onKeyDown={onListKeyDown}
                        className={`h-[248px] overflow-auto rounded-[10px] border border-(--border) p-1 text-sm ${focusRing} focus-visible:outline-offset-0`}
                    >
                        {shown.length === 0 && (
                            <p className="px-2 py-1.5 text-(--muted-foreground)">
                                No notes match.
                            </p>
                        )}
                        {shown.map((item) => {
                            const Icon = item.icon;
                            const selected = item === pickedShown;
                            return (
                                <div
                                    key={item.id ?? "top"}
                                    id={optionId(item)}
                                    role="option"
                                    aria-selected={selected}
                                    aria-disabled={item.disabled || undefined}
                                    onClick={() =>
                                        !item.disabled && setPicked(item.id)
                                    }
                                    style={{
                                        paddingLeft: needle
                                            ? 8
                                            : 8 + item.level * 20,
                                    }}
                                    className={`flex h-8 items-center gap-1.5 rounded-lg pr-2 whitespace-nowrap ${
                                        item.disabled
                                            ? "cursor-not-allowed text-(--muted-foreground) opacity-55"
                                            : selected
                                              ? "cursor-pointer bg-(--selected) font-semibold text-(--selected-foreground)"
                                              : "cursor-pointer hover:bg-(--muted)"
                                    }`}
                                >
                                    <Icon
                                        size={16}
                                        className={`flex-none ${selected ? "" : "text-(--muted-foreground)"}`}
                                    />
                                    <span className="min-w-0 truncate">
                                        {item.label}
                                        {item.id === note.parentId &&
                                            " · current"}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                    <div className={actions}>
                        <Dialog.Close className={outlineButton}>
                            Cancel
                        </Dialog.Close>
                        <button
                            type="button"
                            disabled={!pickedShown}
                            className={primaryButton}
                            onClick={() =>
                                pickedShown && onMove(pickedShown.id)
                            }
                        >
                            Move
                        </button>
                    </div>
                </Dialog.Popup>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

"use client";

import { Menu } from "@base-ui/react/menu";
import {
    DndContext,
    DragOverlay,
    MeasuringStrategy,
    PointerSensor,
    useDroppable,
    useSensor,
    useSensors,
    type Collision,
    type CollisionDetection,
} from "@dnd-kit/core";
import {
    SortableContext,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
    ArrowLeft,
    ChevronDown,
    ChevronRight,
    EyeOff,
    FilePlus,
    FileText,
    Folder,
    FolderInput,
    FolderOpen,
    Focus,
    Globe,
    MoreHorizontal,
    Pencil,
    Pin,
    PinOff,
    Plus,
    Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
    Fragment,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";

import {
    createNote,
    deleteNote,
    moveNote,
    setPinned,
    toTreeItem,
    type NoteTreeItem,
} from "@/lib/data/notes";
import { shareChangeOnMove, shareRootsMergedByMove } from "@/lib/share";
import {
    ancestorIds,
    childrenOf,
    dragRows,
    focusPath,
    type DragRow,
    noteAfterDelete,
    placeAfter,
    placeFirstIn,
    placeProjected,
    planDropAtEnd,
    projectDrop,
    subtreeIds,
    visibleRows,
    type Placement,
} from "@/lib/tree";
import { clearUnsaved } from "@/lib/unsaved-notes";

import { useCloseNavDrawer } from "./nav-drawer";
import { noteIdFromPath } from "./note-path";
import { useNotes } from "./notes-context";
import { DeleteDialog, MoveDialog, ShareChangeDialog } from "./tree-dialogs";

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

type Anchor = Element | { getBoundingClientRect: () => DOMRect };

type OpenDialog =
    | { kind: "delete"; id: string }
    | { kind: "move"; id: string }
    | {
          kind: "share";
          id: string;
          placement: Placement;
          change: { publish: boolean; because: NoteTreeItem | null } | null;
          /** Share roots the move merges into a published branch (S11). */
          merged: NoteTreeItem[];
      };

/**
 * A dialog stays rendered while it animates out. Closing freezes what it
 * shows, since a deleted note is already gone from the tree.
 */
type ShownDialog = OpenDialog & {
    closing?: { note: NoteTreeItem; insideCount: number };
};

// The drop target below the last row: the end of the top level.
const END = "\u0000end";

// One level of indent in the tree.
const INDENT_PX = 16;
// How far sideways the pointer goes to change a dragged note's level:
// wider than the indent, which would make the level jumpy.
const STEP_PX = 24;
// How much closer another row must be before it takes the dragged row's
// place: without it, a hand resting between two rows swaps them back and
// forth.
const SWITCH_PX = 8;
// How long a dragged note rests on a collapsed note before it opens.
const EXPAND_MS = 600;

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
    const query = window.matchMedia(reducedMotionQuery);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
}
function usePrefersReducedMotion() {
    return useSyncExternalStore(
        subscribeReducedMotion,
        () => window.matchMedia(reducedMotionQuery).matches,
        () => false,
    );
}

// A drag that ends on its own row would click the row's link. The drag
// sensor keeps that click from React, which leaves the browser to follow
// the link; this stops it.
function swallowNextClick() {
    const swallow = (event: MouseEvent) => event.preventDefault();
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() =>
        window.removeEventListener("click", swallow, { capture: true }),
    );
}

const notePath = (id: string) => `/notes/${encodeURIComponent(id)}`;

/** Q3: marked only where sharing is set, not on notes that inherit it. */
export function ShareMark({ note }: { note: NoteTreeItem }) {
    const label = note.shareExcluded
        ? "Hidden from public"
        : note.isShareRoot
          ? "Public"
          : null;
    if (label === null) return null;
    const Icon = note.shareExcluded ? EyeOff : Globe;
    return (
        <span
            role="img"
            aria-label={label}
            title={label}
            className={`grid size-[18px] flex-none place-items-center group-has-[[aria-current=page]]:text-(--selected-foreground) ${note.shareExcluded ? "text-(--muted-foreground)" : "text-(--accent)"}`}
        >
            <Icon size={14} aria-hidden="true" />
        </span>
    );
}

/**
 * Where the tree is focused (S09 focus): back to all notes, then each
 * note down to the focused one. A long path keeps its first note and the
 * last two; the notes between become "…", which goes to the nearest of
 * them.
 */
export function FocusBar({
    notes,
    focusId,
    onFocusChange,
}: {
    notes: NoteTreeItem[];
    focusId: string;
    onFocusChange: (id: string | null) => void;
}) {
    const byId = new Map(notes.map((note) => [note.id, note]));
    const titleOf = (id: string) => byId.get(id)?.title || "Untitled";
    const path = focusPath(byId, focusId);
    const hidden = path.length > 3 ? path.slice(1, -2) : [];
    const shown = hidden.length > 0 ? [path[0], null, ...path.slice(-2)] : path;
    const step = `cursor-pointer truncate rounded-md px-1 py-0.5 hover:bg-(--muted) hover:text-(--foreground) ${focusRing}`;
    return (
        <nav
            aria-label="Focus path"
            className="mx-1 mt-3 mb-1 flex h-6 min-w-0 items-center gap-0.5 text-xs font-medium whitespace-nowrap text-(--muted-foreground)"
        >
            <button
                type="button"
                onClick={() => onFocusChange(null)}
                className={`flex flex-none items-center gap-1 ${step}`}
            >
                <ArrowLeft size={13} aria-hidden="true" />
                All notes
            </button>
            {shown.map((id, index) => {
                const last = index === shown.length - 1;
                const label =
                    id === null ? hidden.map(titleOf).join(" / ") : titleOf(id);
                return (
                    <Fragment key={id ?? "more"}>
                        <span aria-hidden="true" className="flex-none">
                            /
                        </span>
                        <button
                            type="button"
                            title={label}
                            aria-label={id === null ? label : undefined}
                            aria-current={last ? "location" : undefined}
                            onClick={() =>
                                onFocusChange(id ?? hidden[hidden.length - 1])
                            }
                            className={`${id === null ? "flex-none" : last ? "min-w-16 shrink text-(--foreground)" : "min-w-11 shrink"} ${step}`}
                        >
                            {id === null ? "…" : label}
                        </button>
                    </Fragment>
                );
            })}
        </nav>
    );
}

/**
 * The "All notes" tree (S09): expand and collapse, keyboard navigation,
 * the row menu (⋯ or right-click), inline rename, drag to move, and the
 * delete and move dialogs. Focused on a note, it shows only the notes
 * inside it.
 */
export function NoteTree({
    notes,
    container,
    focusNoteId,
    onFocusChange,
}: {
    notes: NoteTreeItem[];
    /** Where menus and dialogs render: inside the app shell. */
    container: HTMLElement | null;
    /** The note the tree is focused on, or null for all notes. */
    focusNoteId: string | null;
    onFocusChange: (id: string | null) => void;
}) {
    const router = useRouter();
    // The current note comes from the URL, which also changes when a new
    // note gets its id.
    const currentId = noteIdFromPath(usePathname());
    const closeNavDrawer = useCloseNavDrawer();
    const {
        upsertTreeItem,
        setShareRoots,
        removeTreeItems,
        startNewNote,
        renameNote,
        publicPagesEnabled,
        setShareOpenFor,
        showToast,
        hideToast,
    } = useNotes();
    const byId = new Map(notes.map((note) => [note.id, note]));

    // Expanded notes live in memory only (O19). Collapsed by default; the
    // notes above the open note open whenever that path changes (opening,
    // loading, moving it).
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
    const openPath =
        currentId === null ? [] : ancestorIds(byId, currentId).reverse();
    const openPathKey = openPath.join("\n");
    const [seenOpenPath, setSeenOpenPath] = useState("");
    if (openPathKey !== seenOpenPath) {
        setSeenOpenPath(openPathKey);
        if (openPath.some((id) => !expanded.has(id))) {
            setExpanded(new Set([...expanded, ...openPath]));
        }
    }
    function setOpen(id: string, open: boolean) {
        setExpanded((current) => {
            if (current.has(id) === open) return current;
            const next = new Set(current);
            if (open) next.add(id);
            else next.delete(id);
            return next;
        });
    }

    const rows = visibleRows(notes, expanded, focusNoteId);
    // Roving tabindex: one row is in the tab order.
    const [focusId, setFocusId] = useState<string | null>(null);
    const shown = (id: string | null) =>
        id !== null && rows.some((row) => row.item.id === id);
    const tabId = shown(focusId)
        ? focusId
        : shown(currentId)
          ? currentId
          : (rows[0]?.item.id ?? null);
    const itemRefs = useRef(new Map<string, HTMLElement>());
    // A row to focus once it renders (after rename or a dialog).
    const focusNextRef = useRef<string | null>(null);
    useEffect(() => {
        const id = focusNextRef.current;
        if (id === null) return;
        focusNextRef.current = null;
        itemRefs.current.get(id)?.focus();
    });
    // Entering or leaving a focus moves the keyboard focus into the tree:
    // to the note focused before when it is shown, else the first row. A
    // focus ended by deleting its note leaves that to the delete.
    const lastFocusRef = useRef(focusNoteId);
    useEffect(() => {
        const before = lastFocusRef.current;
        lastFocusRef.current = focusNoteId;
        if (before === focusNoteId) return;
        if (before !== null && !notes.some((note) => note.id === before)) {
            return;
        }
        const target =
            (before !== null && itemRefs.current.get(before)) ||
            (rows[0] && itemRefs.current.get(rows[0].item.id));
        if (target) target.focus();
    }, [focusNoteId, notes, rows]);

    function focusRow(id: string) {
        setFocusId(id);
        itemRefs.current.get(id)?.focus();
    }
    /** For menus and dialogs closing: back to the row, else the tree. */
    /** The row below the deleted note's rows, else the one above it. */
    function rowAfterDelete(id: string) {
        const index = rows.findIndex((row) => row.item.id === id);
        if (index === -1) return null;
        const level = rows[index].level;
        const below = rows.slice(index + 1).find((row) => row.level <= level);
        return (below ?? rows[index - 1])?.item.id ?? null;
    }

    function rowToFocus(id: string) {
        return (
            itemRefs.current.get(id) ??
            (tabId === null ? null : itemRefs.current.get(tabId)) ??
            null
        );
    }

    const [renamingId, setRenamingId] = useState<string | null>(null);
    // A note being named in place (⌘/Ctrl+Enter); created once it has a
    // name. `from` is the row it started from, focused again on cancel.
    const [naming, setNaming] = useState<(Placement & { from: string }) | null>(
        null,
    );
    const [menu, setMenu] = useState<{ id: string; anchor: Anchor } | null>(
        null,
    );
    // Whether the chosen menu item moves focus itself (rename, a dialog,
    // a new note); otherwise focus returns to the row.
    const menuMovesFocusRef = useRef(false);
    // The menu's note, still known while the menu closes.
    const menuIdRef = useRef<string | null>(null);
    const [dialog, setDialog] = useState<ShownDialog | null>(null);
    // The note being dragged, the row (or END) it is over, and how many
    // indent steps the pointer went right (negative: left).
    const [drag, setDrag] = useState<{
        id: string;
        overId: string | null;
        steps: number;
    } | null>(null);

    // --- Actions ---------------------------------------------------------

    function newNoteInside(id: string) {
        setOpen(id, true);
        startNewNote(id);
        closeNavDrawer();
    }

    // `refocus` is false when the input was left by clicking elsewhere:
    // focus stays where the user went.
    async function commitRename(
        id: string,
        title: string | null,
        refocus: boolean,
    ) {
        setRenamingId(null);
        if (refocus) focusNextRef.current = id;
        const note = byId.get(id);
        // Esc, an empty name or no change keeps the old name.
        if (!note || title === null || !title.trim() || title === note.title)
            return;
        if (!(await renameNote(id, title))) {
            showToast("Couldn’t rename the note. Try again.");
        }
    }

    // ⌘/Ctrl+Enter: a sibling right below; with Shift: first inside.
    function startNaming(note: NoteTreeItem, inside: boolean) {
        if (inside) setOpen(note.id, true);
        setNaming({
            ...(inside
                ? placeFirstIn(notes, note.id)
                : placeAfter(notes, note.id)),
            from: note.id,
        });
    }

    async function commitNaming(title: string | null, refocus: boolean) {
        if (!naming) return;
        const { from, ...placement } = naming;
        setNaming(null);
        if (title === null || !title.trim()) {
            if (refocus) focusNextRef.current = from;
            return;
        }
        const result = await createNote({ title, ...placement });
        if (!result.ok) {
            if (refocus) focusNextRef.current = from;
            showToast("Couldn’t create the note. Try again.");
            return;
        }
        // Focus stays in the tree, on the new row, to go on adding notes.
        if (refocus) focusNextRef.current = result.data.id;
        setFocusId(result.data.id);
        upsertTreeItem(toTreeItem(result.data));
    }

    async function togglePin(note: NoteTreeItem) {
        const result = await setPinned({
            id: note.id,
            pinned: note.pinnedAt === null,
        });
        if (result.ok) upsertTreeItem(result.data);
        else showToast("Couldn’t change the pin. Try again.");
    }

    /** A move asks first only when it changes what is public (D01). */
    function requestMove(id: string, placement: Placement) {
        const change = shareChangeOnMove(
            id,
            placement.parentId,
            byId,
            publicPagesEnabled,
        );
        const merged = shareRootsMergedByMove(id, placement.parentId, byId)
            .map((rootId) => byId.get(rootId))
            .filter((root) => root !== undefined);
        if (change || merged.length > 0) {
            setDialog({ kind: "share", id, placement, change, merged });
        } else void move(id, placement);
    }

    // `restoreRootIds`: undoing a move that merged share roots (S11).
    async function move(
        id: string,
        placement: Placement,
        undoable = true,
        restoreRootIds: string[] = [],
    ) {
        const note = byId.get(id);
        if (!note) return;
        const merging = undoable
            ? shareRootsMergedByMove(id, placement.parentId, byId)
            : [];
        const from = { parentId: note.parentId, sortKey: note.sortKey };
        const where =
            placement.parentId === null
                ? "Top level"
                : (byId.get(placement.parentId)?.title ?? "");
        // Moved at once, so a dropped row doesn't jump back while it saves.
        upsertTreeItem({
            ...note,
            ...placement,
            isShareRoot: restoreRootIds.includes(id)
                ? true
                : note.isShareRoot && !merging.includes(id),
        });
        setShareRoots(
            merging.filter((rootId) => rootId !== id),
            false,
        );
        setShareRoots(
            restoreRootIds.filter((rootId) => rootId !== id),
            true,
        );
        if (placement.parentId !== null) setOpen(placement.parentId, true);
        if (undoable) {
            focusNextRef.current = id;
            setFocusId(id);
        }
        const result = await moveNote({
            id,
            ...placement,
            restoreRootIds: undoable ? undefined : restoreRootIds,
        });
        if (!result.ok) {
            upsertTreeItem(note);
            setShareRoots(
                merging.filter((rootId) => rootId !== id),
                true,
            );
            setShareRoots(
                restoreRootIds.filter((rootId) => rootId !== id),
                false,
            );
            showToast(
                result.code === "cycle"
                    ? "A note can’t move inside itself."
                    : "Couldn’t move the note. Try again.",
            );
            return;
        }
        const { releasedRootIds } = result.data;
        upsertTreeItem(result.data.note);
        setShareRoots(releasedRootIds, false);
        // An undo needs no toast of its own: its Undo hid the toast.
        if (!undoable) return;
        // S09: undo puts it back where it was, public state included, and
        // makes merged share roots roots again.
        showToast(`Moved to ${where || "Untitled"}`, () => {
            void move(id, from, false, releasedRootIds);
        });
    }

    function closeDialog() {
        setDialog((shown) => {
            const note = shown && byId.get(shown.id);
            if (!shown || shown.closing || !note) return shown;
            const insideCount = subtreeIds(notes, note.id).length - 1;
            return { ...shown, closing: { note, insideCount } };
        });
    }

    async function remove(id: string) {
        const result = await deleteNote({ id });
        if (!result.ok) return false;
        const { deletedIds } = result.data;
        const leaving = currentId !== null && deletedIds.includes(currentId);
        const next = leaving ? noteAfterDelete(notes, id) : null;
        for (const deleted of deletedIds) clearUnsaved(deleted);
        closeDialog();
        removeTreeItems(deletedIds);
        // An Undo still showing may be for a note that is gone now.
        hideToast();
        focusNextRef.current = next ?? rowAfterDelete(id);
        if (leaving) router.push(next === null ? "/notes" : notePath(next));
        return true;
    }

    // --- Menu ------------------------------------------------------------

    function openMenu(id: string, anchor: Anchor) {
        setFocusId(id);
        menuMovesFocusRef.current = false;
        menuIdRef.current = id;
        setMenu({ id, anchor });
    }

    function menuAction(action: () => void, movesFocus = true) {
        menuMovesFocusRef.current = movesFocus;
        action();
    }

    const menuNote = menu ? byId.get(menu.id) : undefined;

    // --- Keyboard --------------------------------------------------------

    function onRowKeyDown(
        event: React.KeyboardEvent<HTMLElement>,
        note: NoteTreeItem,
        hasChildren: boolean,
    ) {
        const at = rows.findIndex((row) => row.item.id === note.id);
        const isOpen = expanded.has(note.id);
        const go = (index: number) => {
            const row = rows[index];
            if (row) focusRow(row.item.id);
        };
        switch (event.key) {
            case "ArrowDown":
                go(at + 1);
                break;
            case "ArrowUp":
                go(at - 1);
                break;
            case "Home":
                go(0);
                break;
            case "End":
                go(rows.length - 1);
                break;
            case "ArrowRight":
                if (hasChildren && !isOpen) setOpen(note.id, true);
                else if (hasChildren) go(at + 1);
                break;
            case "ArrowLeft":
                if (hasChildren && isOpen) setOpen(note.id, false);
                else if (
                    note.parentId !== null &&
                    note.parentId !== focusNoteId
                )
                    focusRow(note.parentId);
                break;
            case "Enter":
                // Plain Enter opens the note (the link's own behaviour).
                if (!event.metaKey && !event.ctrlKey) return;
                startNaming(note, event.shiftKey);
                break;
            case "F2":
                setRenamingId(note.id);
                break;
            case "Delete":
            case "Backspace":
                setDialog({ kind: "delete", id: note.id });
                break;
            case "ContextMenu":
                openMenu(note.id, event.currentTarget);
                break;
            case "F10":
                if (!event.shiftKey) return;
                openMenu(note.id, event.currentTarget);
                break;
            default:
                return;
        }
        event.preventDefault();
    }

    // --- Drag and drop (S09-D) ---------------------------------------------
    // A sortable list of the shown rows (dnd-kit): the other rows make room,
    // and the pointer's sideways movement sets the level, one indent step
    // each way. Notes inside the dragged one go with it, out of the list.

    const reducedMotion = usePrefersReducedMotion();
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    );
    const dragged = drag ? byId.get(drag.id) : undefined;

    // Below the last row is the end of the top level; elsewhere the row
    // nearest the dragged card (up and down) takes its place, as in a sortable list, and
    // keeps it until another row is SWITCH_PX nearer.
    const overRef = useRef<string | null>(null);
    const collision: CollisionDetection = (args) => {
        const end = args.droppableRects.get(END);
        const pointer = args.pointerCoordinates;
        if (end && pointer && pointer.y >= end.top) return [{ id: END }];
        // Up and down only: the card is narrower than the rows, and a
        // sideways distance made rows deeper in the tree harder to reach.
        const middle = (rect: { top: number; height: number }) =>
            rect.top + rect.height / 2;
        const y = middle(args.collisionRect);
        const hits: Collision[] = args.droppableContainers
            .flatMap((container) => {
                const rect = args.droppableRects.get(container.id);
                return container.id === END || !rect
                    ? []
                    : [
                          {
                              id: container.id,
                              data: {
                                  droppableContainer: container,
                                  value: Math.abs(middle(rect) - y),
                              },
                          },
                      ];
            })
            .sort((a, b) => a.data.value - b.data.value);
        const held = hits.find((hit) => hit.id === overRef.current);
        const distance = (hit: Collision) => Number(hit.data?.value ?? 0);
        if (held && hits[0] && distance(held) - distance(hits[0]) < SWITCH_PX) {
            return [held, ...hits.filter((hit) => hit !== held)];
        }
        return hits;
    };
    const sortRows = drag
        ? dragRows(notes, expanded, drag.id, focusNoteId)
        : null;
    const projection =
        drag && sortRows && drag.overId !== null && drag.overId !== END
            ? projectDrop(
                  sortRows,
                  drag.id,
                  drag.overId,
                  drag.steps,
                  focusNoteId,
              )
            : null;
    const dropPlacement = !drag
        ? null
        : drag.overId === END
          ? planDropAtEnd(notes, drag.id, focusNoteId)
          : projection && placeProjected(notes, drag.id, projection);
    // The rows shown, flat as in dnd-kit's sortable tree: levels are indents.
    const listRows =
        sortRows ??
        rows.map(({ item, level }) => ({
            id: item.id,
            parentId: item.parentId,
            level,
        }));
    // The same array while the rows stay the same: a new one each render
    // reads as a changed list, which turns off the rows' slide animation.
    const sortIdsKey = listRows.map((row) => row.id).join("\n");
    const [sortIds, setSortIds] = useState<string[]>([]);
    if (sortIdsKey !== sortIds.join("\n")) {
        setSortIds(sortIdsKey === "" ? [] : sortIdsKey.split("\n"));
    }

    // Pushing right into a collapsed note and resting there opens it, to
    // drop among its notes. Passing by doesn't: rows opening on the way
    // down moved the spot away from the pointer.
    const restingId =
        drag && drag.steps > 0 ? (projection?.parentId ?? null) : null;
    useEffect(() => {
        if (restingId === null || expanded.has(restingId)) return;
        if (!notes.some((note) => note.parentId === restingId)) return;
        const timer = setTimeout(
            () => setExpanded((current) => new Set([...current, restingId])),
            EXPAND_MS,
        );
        return () => clearTimeout(timer);
    }, [restingId, expanded, notes]);

    function endDrag(drop: boolean) {
        swallowNextClick();
        overRef.current = null;
        const id = drag?.id;
        setDrag(null);
        if (drop && id && dropPlacement) requestMove(id, dropPlacement);
    }

    // --- Rendering ---------------------------------------------------------

    const parentIds = new Set(notes.map((note) => note.parentId));
    const siblingIds = new Map<string | null, string[]>();
    function siblingsOf(parentId: string | null) {
        let ids = siblingIds.get(parentId);
        if (!ids) {
            ids = childrenOf(notes, parentId).map((note) => note.id);
            siblingIds.set(parentId, ids);
        }
        return ids;
    }

    function renderRow({ id, parentId, level: shownLevel }: DragRow) {
        const note = byId.get(id);
        if (!note) return null;
        const hasChildren = parentIds.has(note.id);
        const isOpen =
            (hasChildren || naming?.parentId === note.id) &&
            expanded.has(note.id);
        const current = note.id === currentId;
        const isDragged = drag?.id === note.id;
        // The dragged row shows where it lands, at that level.
        const level = isDragged && projection ? projection.level : shownLevel;
        const siblings = siblingsOf(parentId);
        const Icon = hasChildren ? (isOpen ? FolderOpen : Folder) : FileText;
        const menuOpen = menu?.id === note.id;
        return (
            <SortableRow
                key={note.id}
                id={note.id}
                level={level}
                disabled={renamingId === note.id}
                reducedMotion={reducedMotion}
                onContextMenu={(event) => {
                    event.preventDefault();
                    const { clientX: x, clientY: y } = event;
                    openMenu(note.id, {
                        getBoundingClientRect: () => new DOMRect(x, y, 0, 0),
                    });
                }}
                className={`group relative flex h-8 items-center rounded-lg pr-1 text-(--foreground) has-[[aria-current=page]]:bg-(--selected) has-[[aria-current=page]]:font-semibold has-[[aria-current=page]]:text-(--selected-foreground) has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-(--ring) ${
                    isDragged
                        ? "bg-(--selected) shadow-[inset_0_0_0_1px_var(--accent)] *:opacity-40"
                        : projection?.parentId === note.id
                          ? "bg-(--selected) shadow-[inset_0_0_0_1.5px_var(--accent)]"
                          : drag
                            ? ""
                            : "hover:bg-(--muted)"
                }`}
            >
                {renamingId === note.id ? (
                    <RenameInput
                        icon={<Icon size={16} />}
                        initial={note.title}
                        onDone={(title, refocus) =>
                            commitRename(note.id, title, refocus)
                        }
                    />
                ) : (
                    <Link
                        ref={(element) => {
                            if (element) {
                                itemRefs.current.set(note.id, element);
                            } else itemRefs.current.delete(note.id);
                        }}
                        href={notePath(note.id)}
                        role="treeitem"
                        // A flat list: these say where the row sits in
                        // the tree, as nesting would.
                        aria-level={shownLevel}
                        aria-setsize={siblings.length}
                        aria-posinset={siblings.indexOf(note.id) + 1}
                        aria-expanded={hasChildren ? isOpen : undefined}
                        aria-selected={current}
                        aria-current={current ? "page" : undefined}
                        tabIndex={note.id === tabId ? 0 : -1}
                        // Dragging is the row's own (dnd-kit).
                        draggable={false}
                        onFocus={() => setFocusId(note.id)}
                        // Opening a note with notes inside shows them too
                        // (a click, or Enter). Not for a new tab or window.
                        onClick={(event) => {
                            if (
                                hasChildren &&
                                !event.metaKey &&
                                !event.ctrlKey &&
                                !event.shiftKey &&
                                !event.altKey
                            ) {
                                setOpen(note.id, true);
                            }
                        }}
                        onKeyDown={(event) =>
                            onRowKeyDown(event, note, hasChildren)
                        }
                        className="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-2 whitespace-nowrap outline-none"
                    >
                        <Icon
                            size={16}
                            className="flex-none text-(--muted-foreground) group-has-[[aria-current=page]]:text-(--selected-foreground)"
                        />
                        <span
                            // Cut short deep in the tree: the whole name on hover.
                            title={note.title || "Untitled"}
                            className="min-w-0 flex-1 truncate"
                        >
                            {note.title || "Untitled"}
                        </span>
                        <span
                            className={
                                menuOpen
                                    ? "hidden"
                                    : "contents group-hover:hidden"
                            }
                        >
                            <ShareMark note={note} />
                        </span>
                    </Link>
                )}
                {renamingId !== note.id && (
                    <span
                        className={`flex-none gap-0.5 ${menuOpen ? "flex" : "hidden group-hover:flex"}`}
                    >
                        <RowButton
                            label="New note inside"
                            onClick={() => newNoteInside(note.id)}
                        >
                            <Plus size={14} />
                        </RowButton>
                        <RowButton
                            label="More actions"
                            haspopup
                            expanded={menuOpen}
                            onClick={(event) =>
                                openMenu(note.id, event.currentTarget)
                            }
                        >
                            <MoreHorizontal size={14} />
                        </RowButton>
                    </span>
                )}
                {hasChildren && (
                    <button
                        type="button"
                        tabIndex={-1}
                        aria-hidden="true"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => setOpen(note.id, !isOpen)}
                        className="grid h-6 w-[18px] flex-none cursor-pointer place-items-center text-(--muted-foreground)"
                    >
                        {isOpen ? (
                            <ChevronDown size={14} />
                        ) : (
                            <ChevronRight size={14} />
                        )}
                    </button>
                )}
            </SortableRow>
        );
    }

    // The note being named (⌘/Ctrl+Enter) goes where it will be created:
    // after its sibling above and that sibling's open notes, or right
    // below its parent.
    function namingRow() {
        if (!naming) return null;
        const above = childrenOf(notes, naming.parentId)
            .filter((note) => note.sortKey < naming.sortKey)
            .pop();
        const anchor =
            above?.id ??
            (naming.parentId === focusNoteId ? null : naming.parentId);
        let at = 0;
        let level = 1;
        if (anchor !== null) {
            at = listRows.findIndex((row) => row.id === anchor);
            if (at === -1) return null;
            level = listRows[at].level + (above ? 0 : 1);
            at += 1;
            if (above) {
                while (listRows[at] && listRows[at].level > level) at += 1;
            }
        }
        return {
            at,
            element: (
                <li key="naming" role="none" className="relative">
                    <Guides level={level} />
                    <div
                        style={{ marginLeft: (level - 1) * INDENT_PX }}
                        className="flex h-8 items-center rounded-lg pr-1"
                    >
                        <RenameInput
                            icon={<FileText size={16} />}
                            initial=""
                            label="New note name"
                            onDone={commitNaming}
                        />
                    </div>
                </li>
            ),
        };
    }

    function renderRows() {
        const rendered = listRows.map(renderRow);
        const named = namingRow();
        if (named) rendered.splice(named.at, 0, named.element);
        return rendered;
    }

    const dialogNote =
        dialog?.closing?.note ?? (dialog ? byId.get(dialog.id) : undefined);
    const dialogProps = {
        container,
        open: !dialog?.closing,
        onClose: closeDialog,
        onClosed: () => setDialog((shown) => (shown?.closing ? null : shown)),
    };

    return (
        <>
            <DndContext
                id="note-tree"
                sensors={sensors}
                collisionDetection={collision}
                measuring={{
                    droppable: { strategy: MeasuringStrategy.Always },
                }}
                autoScroll={{ threshold: { x: 0, y: 0.15 } }}
                accessibility={{
                    announcements: {
                        onDragStart: ({ active }) =>
                            `Picked up ${byId.get(String(active.id))?.title || "Untitled"}.`,
                        onDragOver: () => undefined,
                        onDragEnd: () => undefined,
                        onDragCancel: () => "Move cancelled.",
                    },
                }}
                onDragStart={({ active }) => {
                    overRef.current = null;
                    setDrag({ id: String(active.id), overId: null, steps: 0 });
                }}
                onDragMove={({ delta }) => {
                    const steps = Math.round(delta.x / STEP_PX);
                    setDrag((current) =>
                        current && steps !== current.steps
                            ? { ...current, steps }
                            : current,
                    );
                }}
                onDragOver={({ over }) => {
                    const overId = over === null ? null : String(over.id);
                    overRef.current = overId;
                    setDrag((current) =>
                        current && overId !== current.overId
                            ? { ...current, overId }
                            : current,
                    );
                }}
                onDragEnd={() => endDrag(true)}
                onDragCancel={() => endDrag(false)}
            >
                <SortableContext
                    items={sortIds}
                    strategy={verticalListSortingStrategy}
                >
                    <ul
                        role="tree"
                        aria-labelledby={
                            focusNoteId === null
                                ? "all-notes-heading"
                                : undefined
                        }
                        aria-label={
                            focusNoteId === null
                                ? undefined
                                : byId.get(focusNoteId)?.title || "Untitled"
                        }
                    >
                        {renderRows()}
                    </ul>
                </SortableContext>
                <EndZone active={drag?.overId === END} />
                <DragOverlay
                    zIndex={250}
                    dropAnimation={
                        reducedMotion
                            ? null
                            : { duration: 180, easing: "ease-out" }
                    }
                >
                    {dragged && (
                        <div className="inline-flex h-[34px] max-w-full -rotate-[1.5deg] cursor-grabbing items-center gap-2 rounded-lg border border-(--border) bg-(--card) px-3 text-sm font-medium text-(--foreground) shadow-(--shadow)">
                            {notes.some((n) => n.parentId === dragged.id) ? (
                                <Folder
                                    size={16}
                                    className="flex-none text-(--muted-foreground)"
                                />
                            ) : (
                                <FileText
                                    size={16}
                                    className="flex-none text-(--muted-foreground)"
                                />
                            )}
                            <span className="truncate">
                                {dragged.title || "Untitled"}
                            </span>
                        </div>
                    )}
                </DragOverlay>
            </DndContext>

            <Menu.Root
                open={menu !== null && menuNote !== undefined}
                onOpenChange={(open) => !open && setMenu(null)}
            >
                <Menu.Portal container={container}>
                    <Menu.Positioner
                        anchor={menu?.anchor}
                        side="right"
                        align="start"
                        sideOffset={4}
                        className="z-[200] outline-none"
                    >
                        <Menu.Popup
                            finalFocus={() =>
                                menuMovesFocusRef.current ||
                                menuIdRef.current === null
                                    ? false
                                    : rowToFocus(menuIdRef.current)
                            }
                            className="w-[220px] rounded-xl border border-(--border) bg-(--card) p-1.5 text-sm text-(--foreground) shadow-(--shadow) outline-none"
                        >
                            {menuNote && (
                                <>
                                    <MenuItem
                                        icon={FilePlus}
                                        onClick={() =>
                                            menuAction(() =>
                                                newNoteInside(menuNote.id),
                                            )
                                        }
                                    >
                                        New note inside
                                    </MenuItem>
                                    <MenuItem
                                        icon={Pencil}
                                        onClick={() =>
                                            menuAction(() =>
                                                setRenamingId(menuNote.id),
                                            )
                                        }
                                    >
                                        Rename
                                    </MenuItem>
                                    <MenuItem
                                        icon={menuNote.pinnedAt ? PinOff : Pin}
                                        onClick={() =>
                                            menuAction(
                                                () => void togglePin(menuNote),
                                                false,
                                            )
                                        }
                                    >
                                        {menuNote.pinnedAt ? "Unpin" : "Pin"}
                                    </MenuItem>
                                    <MenuItem
                                        icon={FolderInput}
                                        onClick={() =>
                                            menuAction(() =>
                                                setDialog({
                                                    kind: "move",
                                                    id: menuNote.id,
                                                }),
                                            )
                                        }
                                    >
                                        Move to…
                                    </MenuItem>
                                    <MenuItem
                                        icon={Globe}
                                        onClick={() =>
                                            menuAction(() => {
                                                // S11: the note opens with
                                                // its header popover.
                                                if (menuNote.id !== currentId) {
                                                    router.push(
                                                        notePath(menuNote.id),
                                                    );
                                                }
                                                setShareOpenFor(menuNote.id);
                                            })
                                        }
                                    >
                                        Share…
                                    </MenuItem>
                                    {notes.some(
                                        (n) => n.parentId === menuNote.id,
                                    ) && (
                                        <MenuItem
                                            icon={Focus}
                                            onClick={() =>
                                                menuAction(() =>
                                                    onFocusChange(menuNote.id),
                                                )
                                            }
                                        >
                                            Focus
                                        </MenuItem>
                                    )}
                                    {/* Share… joins this menu with the share
                                        popover (S11). */}
                                    <Menu.Separator className="my-1.5 border-t border-(--border)" />
                                    <MenuItem
                                        icon={Trash2}
                                        danger
                                        onClick={() =>
                                            menuAction(() =>
                                                setDialog({
                                                    kind: "delete",
                                                    id: menuNote.id,
                                                }),
                                            )
                                        }
                                    >
                                        Delete
                                    </MenuItem>
                                </>
                            )}
                        </Menu.Popup>
                    </Menu.Positioner>
                </Menu.Portal>
            </Menu.Root>

            {dialog?.kind === "delete" && dialogNote && (
                <DeleteDialog
                    key={dialog.id}
                    note={dialogNote}
                    insideCount={
                        dialog.closing?.insideCount ??
                        subtreeIds(notes, dialogNote.id).length - 1
                    }
                    onDelete={() => remove(dialogNote.id)}
                    finalFocus={() => rowToFocus(dialogNote.id)}
                    {...dialogProps}
                />
            )}
            {dialog?.kind === "move" && dialogNote && (
                <MoveDialog
                    key={dialog.id}
                    note={dialogNote}
                    notes={notes}
                    onMove={(parentId) => {
                        closeDialog();
                        requestMove(
                            dialogNote.id,
                            placeFirstIn(notes, parentId),
                        );
                    }}
                    finalFocus={() => rowToFocus(dialogNote.id)}
                    {...dialogProps}
                />
            )}
            {dialog?.kind === "share" && dialogNote && (
                <ShareChangeDialog
                    key={dialog.id}
                    note={dialogNote}
                    change={dialog.change}
                    merged={dialog.merged}
                    onMove={() => {
                        closeDialog();
                        void move(dialogNote.id, dialog.placement);
                    }}
                    finalFocus={() => rowToFocus(dialogNote.id)}
                    {...dialogProps}
                />
            )}
        </>
    );
}

/** The tree's vertical lines, one for each level above the row. */
function Guides({ level }: { level: number }) {
    return Array.from({ length: level - 1 }, (_, k) => (
        <span
            key={k}
            aria-hidden="true"
            style={{ left: 13 + k * INDENT_PX }}
            className="pointer-events-none absolute inset-y-0 w-px bg-(--border)"
        />
    ));
}

/** A tree row the pointer can drag (dnd-kit sortable), indented to `level`. */
function SortableRow({
    id,
    level,
    disabled,
    reducedMotion,
    className,
    onContextMenu,
    children,
}: {
    id: string;
    level: number;
    disabled: boolean;
    reducedMotion: boolean;
    className: string;
    onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void;
    children: React.ReactNode;
}) {
    const { setNodeRef, listeners, transform, transition } = useSortable({
        id,
        disabled,
        transition: reducedMotion ? null : undefined,
    });
    // Only the pointer listeners: the row's link keeps its tree role,
    // tab order and keys. The lines move with the row.
    return (
        <li
            ref={setNodeRef}
            role="none"
            style={{
                transform: transform
                    ? `translate3d(0, ${transform.y}px, 0)`
                    : undefined,
                transition: transition ?? undefined,
            }}
            className="relative"
        >
            <Guides level={level} />
            <div
                {...listeners}
                onContextMenu={onContextMenu}
                data-row-id={id}
                style={{ marginLeft: (level - 1) * INDENT_PX || undefined }}
                className={className}
            >
                {children}
            </div>
        </li>
    );
}

/** The space below the last row: a drop there ends the top level. */
function EndZone({ active }: { active: boolean }) {
    const { setNodeRef } = useDroppable({ id: END });
    return (
        <div
            ref={setNodeRef}
            aria-hidden="true"
            className="relative min-h-10 flex-1"
        >
            {active && (
                <span className="pointer-events-none absolute inset-x-1 -top-px h-0.5 rounded-full bg-(--accent)" />
            )}
        </div>
    );
}

function RowButton({
    label,
    haspopup = false,
    expanded,
    onClick,
    children,
}: {
    label: string;
    haspopup?: boolean;
    expanded?: boolean;
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
    children: React.ReactNode;
}) {
    // Out of the tab order: the keyboard reaches the same actions through
    // the row (Shift+F10 or the context-menu key for the menu).
    return (
        <button
            type="button"
            tabIndex={-1}
            aria-label={label}
            title={label}
            aria-haspopup={haspopup ? "menu" : undefined}
            aria-expanded={haspopup ? expanded : undefined}
            onClick={onClick}
            className="grid size-6 cursor-pointer place-items-center rounded-md text-(--foreground) hover:bg-(--border) aria-expanded:bg-(--border)"
        >
            {children}
        </button>
    );
}

function MenuItem({
    icon: Icon,
    danger = false,
    onClick,
    children,
}: {
    icon: typeof Pencil;
    danger?: boolean;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <Menu.Item
            onClick={onClick}
            className={`flex h-[34px] cursor-pointer items-center gap-2.5 rounded-md px-2.5 font-medium outline-none select-none data-highlighted:bg-(--muted) ${danger ? "text-(--destructive)" : ""}`}
        >
            <Icon
                size={16}
                className={danger ? "" : "text-(--muted-foreground)"}
            />
            {children}
        </Menu.Item>
    );
}

/** S09-R: the whole name selected; Enter or leaving saves, Esc cancels. */
function RenameInput({
    icon,
    initial,
    label = "Rename note",
    onDone,
}: {
    icon: React.ReactNode;
    initial: string;
    label?: string;
    /** `refocus` is false when it ended by focus leaving it. */
    onDone: (title: string | null, refocus: boolean) => void;
}) {
    const ref = useRef<HTMLInputElement>(null);
    const doneRef = useRef(false);
    useEffect(() => {
        ref.current?.focus();
        ref.current?.select();
    }, []);
    const finish = (title: string | null, refocus = true) => {
        if (doneRef.current) return;
        doneRef.current = true;
        onDone(title, refocus);
    };
    return (
        <span className="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-2 text-(--muted-foreground)">
            {icon}
            <input
                ref={ref}
                defaultValue={initial}
                aria-label={label}
                onKeyDown={(event) => {
                    if (event.key === "Enter")
                        finish(event.currentTarget.value);
                    else if (event.key === "Escape") finish(null);
                    else return;
                    event.preventDefault();
                    event.stopPropagation();
                }}
                onBlur={(event) => finish(event.currentTarget.value, false)}
                className="h-7 min-w-0 flex-1 rounded-md bg-(--card) px-1.5 text-sm font-medium text-(--foreground) outline-2 outline-(--ring)"
            />
        </span>
    );
}

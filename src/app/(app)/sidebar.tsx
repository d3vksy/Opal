"use client";

import { FileText, Plus, Search, Settings, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { RefObject } from "react";
import { Suspense, useEffect, useId, useMemo, useRef, useState } from "react";

import type { CurrentUser } from "@/lib/data/account";
import type { NoteTreeItem } from "@/lib/data/notes";
import { searchTitles, type SearchResult } from "@/lib/search";
import { isWithin, resolveFocus } from "@/lib/tree";

import { noteIdFromPath } from "./note-path";
import { FocusBar, NoteTree, ShareMark } from "./note-tree";
import { useNotes } from "./notes-context";

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

const sectionLabel =
    "px-2 pt-3 pb-1 text-xs leading-[1.55] font-semibold text-(--muted-foreground)";

function PinnedRow({ note }: { note: NoteTreeItem }) {
    return (
        <Link
            href={`/notes/${encodeURIComponent(note.id)}`}
            className={`group flex h-8 items-center gap-1.5 rounded-lg px-2 whitespace-nowrap text-(--foreground) hover:bg-(--muted) ${focusRing}`}
        >
            <FileText
                size={16}
                className="flex-none text-(--muted-foreground)"
            />
            <span className="min-w-0 flex-1 truncate">
                {note.title || "Untitled"}
            </span>
            <ShareMark note={note} />
        </Link>
    );
}

/** The title with its matched parts in bold. */
function Highlighted({ result }: { result: SearchResult }) {
    const parts: React.ReactNode[] = [];
    let at = 0;
    for (const [start, end] of result.ranges) {
        if (start > at) parts.push(result.title.slice(at, start));
        parts.push(
            <b key={start} className="font-bold">
                {result.title.slice(start, end)}
            </b>,
        );
        at = end;
    }
    parts.push(result.title.slice(at));
    return <span className="truncate">{parts}</span>;
}

/**
 * Scrolls the note opened from search into view once the tree shows it
 * (the tree opens the notes above the open note). It reads the URL, so
 * it renders inside Suspense.
 */
function RevealOpened({
    revealRef,
    treeRef,
    searching,
}: {
    revealRef: RefObject<string | null>;
    treeRef: RefObject<HTMLDivElement | null>;
    searching: boolean;
}) {
    const pathname = usePathname();
    useEffect(() => {
        const id = revealRef.current;
        if (id === null || noteIdFromPath(pathname) !== id || searching) {
            return;
        }
        revealRef.current = null;
        treeRef.current
            ?.querySelector(`a[href="/notes/${encodeURIComponent(id)}"]`)
            ?.scrollIntoView({ block: "nearest" });
    });
    return null;
}

export function Sidebar({ user }: { user: CurrentUser }) {
    const router = useRouter();
    const { tree, loadFailed, startNewNote, focusEditor } = useNotes();
    // O6 (provisional): oldest pin first.
    const pinned = (tree ?? [])
        .filter((n) => n.pinnedAt !== null)
        .sort((a, b) => (a.pinnedAt! < b.pinnedAt! ? -1 : 1));
    // Menus and dialogs render in here, inside the app shell's colours.
    const [container, setContainer] = useState<HTMLElement | null>(null);
    // The note the tree is focused on (S09 focus). In memory only, like
    // the expanded notes (O19, provisional); a deleted note ends it.
    const [focusId, setFocusId] = useState<string | null>(null);
    const focus = tree === null ? null : resolveFocus(tree, focusId);

    // Title search (S14) over every note, also while focused. It runs on
    // the tree here, so creating, renaming or deleting updates it at once.
    const [query, setQuery] = useState("");
    const results = useMemo(
        () => (tree === null ? [] : searchTitles(tree, query)),
        [tree, query],
    );
    const searching = query.trim() !== "";
    // The selected result, kept by note while results change (a rename)
    // and back to the first when the query changes or it drops out.
    const [active, setActive] = useState({ query, id: "" });
    const kept =
        active.query === query
            ? results.findIndex((result) => result.id === active.id)
            : -1;
    // -1 when there are no results.
    const activeIndex = kept === -1 ? Math.min(0, results.length - 1) : kept;
    const listId = useId();
    const optionId = (id: string) => `${listId}-${id}`;

    // The note opened from search, until its row is scrolled into view.
    const revealRef = useRef<string | null>(null);
    const treeRef = useRef<HTMLDivElement>(null);

    function openResult(id: string) {
        // A note outside the focused one ends the focus.
        let endsFocus = false;
        if (focus !== null && tree !== null) {
            const byId = new Map(tree.map((note) => [note.id, note]));
            endsFocus = !isWithin(byId, id, focus);
            if (endsFocus) setFocusId(null);
        }
        setQuery("");
        revealRef.current = id;
        router.push(`/notes/${encodeURIComponent(id)}`);
        // Ending a focus moves the keyboard focus into the tree once it
        // renders; the editor takes it after that.
        if (endsFocus) setTimeout(() => focusEditor(id));
        else focusEditor(id);
    }

    function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
        // Keys that finish a Hangul (IME) composition belong to it (Safari
        // sends them after the composition, as key code 229).
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape") {
            event.preventDefault();
            if (query !== "") setQuery("");
            else event.currentTarget.blur();
            return;
        }
        if (!searching || results.length === 0) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            const index = Math.min(
                Math.max(activeIndex + step, 0),
                results.length - 1,
            );
            setActive({ query, id: results[index].id });
            document
                .getElementById(optionId(results[index].id))
                ?.scrollIntoView({ block: "nearest" });
        } else if (event.key === "Enter" && activeIndex >= 0) {
            event.preventDefault();
            openResult(results[activeIndex].id);
        }
    }

    return (
        <aside
            ref={setContainer}
            aria-label="Notes"
            className="flex h-screen min-h-0 flex-col border-r border-(--border) bg-(--surface-side) px-3 pt-6 pb-3 text-sm"
        >
            <div className="mb-1.5 flex h-10 flex-none items-center gap-2 rounded-[10px] border border-(--input) bg-(--card) px-2.5 text-(--muted-foreground) focus-within:border-transparent focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-(--ring)">
                <Search size={16} aria-hidden="true" className="flex-none" />
                <input
                    type="search"
                    role="combobox"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={onSearchKeyDown}
                    placeholder="Search notes"
                    aria-label="Search notes"
                    aria-autocomplete="list"
                    aria-expanded={results.length > 0}
                    aria-controls={results.length > 0 ? listId : undefined}
                    aria-activedescendant={
                        searching && activeIndex >= 0
                            ? optionId(results[activeIndex].id)
                            : undefined
                    }
                    className="min-w-0 flex-1 bg-transparent text-[15px] text-(--foreground) outline-none [&::-webkit-search-cancel-button]:hidden"
                />
                {query !== "" && (
                    <button
                        type="button"
                        aria-label="Clear search"
                        onClick={(event) => {
                            setQuery("");
                            // Back to the field, as the button goes away.
                            (
                                event.currentTarget
                                    .previousElementSibling as HTMLElement
                            ).focus();
                        }}
                        className={`grid flex-none cursor-pointer place-items-center rounded p-0.5 text-(--muted-foreground) hover:text-(--foreground) ${focusRing}`}
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                )}
            </div>
            <p role="status" className="sr-only">
                {searching
                    ? results.length === 0
                        ? "No notes found."
                        : `${results.length} ${results.length === 1 ? "result" : "results"}`
                    : ""}
            </p>
            <button
                type="button"
                onClick={() => startNewNote()}
                className={`flex h-[34px] flex-none cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left font-medium text-(--foreground) hover:bg-(--muted) ${focusRing}`}
            >
                <Plus size={16} className="text-(--accent)" />
                New note
            </button>
            <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-auto px-1">
                {/* While searching, results take the tree's place, as in
                    the mockup; the tree stays mounted so what is expanded
                    is kept. */}
                {searching && (
                    <section aria-labelledby="results-heading">
                        <h2 id="results-heading" className={sectionLabel}>
                            Results
                        </h2>
                        {results.length === 0 ? (
                            <p className="mx-2 my-1 text-[13px] leading-normal text-(--muted-foreground)">
                                No notes found.
                            </p>
                        ) : null}
                        <div
                            id={listId}
                            role="listbox"
                            aria-label="Search results"
                            hidden={results.length === 0}
                        >
                            {results.map((result, index) => (
                                <div
                                    key={result.id}
                                    id={optionId(result.id)}
                                    role="option"
                                    aria-selected={index === activeIndex}
                                    // Keeps the focus in the field.
                                    onMouseDown={(event) =>
                                        event.preventDefault()
                                    }
                                    onMouseMove={() =>
                                        index !== activeIndex &&
                                        setActive({ query, id: result.id })
                                    }
                                    onClick={() => openResult(result.id)}
                                    className="flex cursor-pointer gap-2 rounded-lg px-2 py-[7px] text-(--foreground) aria-selected:bg-(--muted)"
                                >
                                    <FileText
                                        size={16}
                                        aria-hidden="true"
                                        className="mt-0.5 flex-none text-(--muted-foreground)"
                                    />
                                    <span className="flex min-w-0 flex-col leading-[1.35]">
                                        <Highlighted result={result} />
                                        {result.path.length > 0 && (
                                            <small className="truncate text-xs text-(--muted-foreground)">
                                                {result.path.join(" / ")}
                                            </small>
                                        )}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
                <div
                    ref={treeRef}
                    hidden={searching}
                    className="flex flex-1 flex-col"
                >
                    {pinned.length > 0 && (
                        <nav aria-labelledby="pinned-heading">
                            <h2 id="pinned-heading" className={sectionLabel}>
                                Pinned
                            </h2>
                            <ul>
                                {pinned.map((note) => (
                                    <li key={note.id}>
                                        <PinnedRow note={note} />
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    )}
                    {/* Fills the rest, so the space below the tree takes drops. */}
                    <nav
                        aria-labelledby="all-notes-heading"
                        className="flex flex-1 flex-col"
                    >
                        {/* Focused on a note, the path to it takes the heading's
                        place; screen readers keep the heading. */}
                        <h2
                            id="all-notes-heading"
                            className={
                                focus === null ? sectionLabel : "sr-only"
                            }
                        >
                            All notes
                        </h2>
                        {focus !== null && tree !== null && (
                            <FocusBar
                                notes={tree}
                                focusId={focus}
                                onFocusChange={setFocusId}
                            />
                        )}
                        {loadFailed ? (
                            <p className="mx-2 my-1 text-[13px] leading-normal text-(--destructive)">
                                Couldn’t load your notes. Reload to try again.
                            </p>
                        ) : tree === null ? null : tree.length === 0 ? (
                            <p className="mx-2 my-1 text-[13px] leading-normal text-(--muted-foreground)">
                                No notes yet. Notes you create show up here as a
                                tree.
                            </p>
                        ) : (
                            // The tree loads after hydration, so the prerendered
                            // page never has it; the URL is read only then.
                            <Suspense fallback={null}>
                                <RevealOpened
                                    revealRef={revealRef}
                                    treeRef={treeRef}
                                    searching={searching}
                                />
                                <NoteTree
                                    notes={tree}
                                    container={container}
                                    focusNoteId={focus}
                                    onFocusChange={setFocusId}
                                />
                            </Suspense>
                        )}
                    </nav>
                </div>
            </div>
            <div className="mt-2 flex items-center gap-1 border-t border-(--border) pt-3">
                <div className="flex flex-1 items-center gap-2.5 px-1.5 text-[13px]">
                    {user.avatarUrl ? (
                        <Image
                            src={user.avatarUrl}
                            alt=""
                            width={28}
                            height={28}
                            unoptimized
                            className="size-7 flex-none rounded-full border border-(--border)"
                        />
                    ) : (
                        <span
                            aria-hidden="true"
                            className="grid size-7 flex-none place-items-center rounded-full border border-(--border) bg-(--muted) text-xs font-bold uppercase"
                        >
                            {user.githubLogin[0]}
                        </span>
                    )}
                    <b>{user.githubLogin}</b>
                </div>
                {/* The settings menu (S15) is not built yet. */}
                <button
                    type="button"
                    aria-label="Settings"
                    className={`grid size-8 cursor-pointer place-items-center rounded-lg text-(--muted-foreground) hover:bg-(--muted) hover:text-(--foreground) ${focusRing}`}
                >
                    <Settings size={18} />
                </button>
            </div>
        </aside>
    );
}

"use client";

import { FileText, Plus, Search, Settings } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense, useState } from "react";

import type { CurrentUser } from "@/lib/data/account";
import type { NoteTreeItem } from "@/lib/data/notes";
import { resolveFocus } from "@/lib/tree";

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

export function Sidebar({ user }: { user: CurrentUser }) {
    const { tree, loadFailed, startNewNote } = useNotes();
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

    return (
        <aside
            ref={setContainer}
            aria-label="Notes"
            className="flex h-screen min-h-0 flex-col border-r border-(--border) bg-(--surface-side) px-3 pt-6 pb-3 text-sm"
        >
            {/* Search arrives with S14; the field is a placeholder for now. */}
            <label className="mb-1.5 flex h-10 flex-none items-center gap-2 rounded-[10px] border border-(--input) bg-(--card) px-2.5 text-(--muted-foreground) focus-within:border-transparent focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-(--ring)">
                <Search size={16} className="flex-none" />
                <input
                    type="search"
                    placeholder="Search notes"
                    aria-label="Search notes"
                    className="min-w-0 flex-1 bg-transparent text-[15px] text-(--foreground) outline-none [&::-webkit-search-cancel-button]:hidden"
                />
            </label>
            <button
                type="button"
                onClick={() => startNewNote()}
                className={`flex h-[34px] flex-none cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left font-medium text-(--foreground) hover:bg-(--muted) ${focusRing}`}
            >
                <Plus size={16} className="text-(--accent)" />
                New note
            </button>
            <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-auto px-1">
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
                        className={focus === null ? sectionLabel : "sr-only"}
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

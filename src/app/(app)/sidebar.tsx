"use client";

import {
    EyeOff,
    FileText,
    FolderOpen,
    Globe,
    Plus,
    Search,
    Settings,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import type { CurrentUser } from "@/lib/data/account";
import type { NoteTreeItem } from "@/lib/data/notes";

import { noteIdFromPath } from "./note-path";
import { useNotes } from "./notes-context";

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

const sectionLabel =
    "px-2 pt-3 pb-1 text-xs leading-[1.55] font-semibold text-(--muted-foreground)";

function NoteRow({
    note,
    hasChildren,
    current,
}: {
    note: NoteTreeItem;
    hasChildren: boolean;
    current: boolean;
}) {
    const Icon = hasChildren ? FolderOpen : FileText;
    return (
        <Link
            href={`/notes/${note.id}`}
            aria-current={current ? "page" : undefined}
            className={`group flex h-8 items-center gap-1.5 rounded-lg px-2 whitespace-nowrap text-(--foreground) hover:bg-(--muted) aria-[current=page]:bg-(--selected) aria-[current=page]:font-semibold aria-[current=page]:text-(--selected-foreground) ${focusRing}`}
        >
            <Icon
                size={16}
                className="flex-none text-(--muted-foreground) group-aria-[current=page]:text-(--selected-foreground)"
            />
            <span className="min-w-0 flex-1 truncate">{note.title}</span>
            <ShareMark note={note} />
        </Link>
    );
}

// Q3: only where sharing is set, not on the notes that inherit it.
function ShareMark({ note }: { note: NoteTreeItem }) {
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
            className={`grid size-[18px] flex-none place-items-center group-aria-[current=page]:text-(--selected-foreground) ${note.shareExcluded ? "text-(--muted-foreground)" : "text-(--accent)"}`}
        >
            <Icon size={14} aria-hidden="true" />
        </span>
    );
}

function TreeLevel({
    parentId,
    notes,
    currentId,
}: {
    parentId: string | null;
    notes: NoteTreeItem[];
    currentId: string | null;
}) {
    const level = notes.filter((n) => n.parentId === parentId);
    return (
        <ul
            className={
                parentId === null
                    ? undefined
                    : "ml-[13px] border-l border-(--border) pl-3.5"
            }
        >
            {level.map((note) => {
                const hasChildren = notes.some((n) => n.parentId === note.id);
                return (
                    <li key={note.id}>
                        <NoteRow
                            note={note}
                            hasChildren={hasChildren}
                            current={note.id === currentId}
                        />
                        {hasChildren && (
                            <TreeLevel
                                parentId={note.id}
                                notes={notes}
                                currentId={currentId}
                            />
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

function NoteTree({ notes }: { notes: NoteTreeItem[] }) {
    // The current note comes from the URL, which also changes when a new
    // note gets its id.
    const pathname = usePathname();
    const currentId = noteIdFromPath(pathname);
    return <TreeLevel parentId={null} notes={notes} currentId={currentId} />;
}

export function Sidebar({ user }: { user: CurrentUser }) {
    const { tree, loadFailed, startNewNote } = useNotes();
    const pinned = tree?.filter((n) => n.pinnedAt !== null) ?? [];

    return (
        <aside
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
                onClick={startNewNote}
                className={`flex h-[34px] flex-none cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left font-medium text-(--foreground) hover:bg-(--muted) ${focusRing}`}
            >
                <Plus size={16} className="text-(--accent)" />
                New note
            </button>
            <div className="-mx-1 min-h-0 flex-1 overflow-auto px-1">
                {pinned.length > 0 && (
                    <nav aria-labelledby="pinned-heading">
                        <h2 id="pinned-heading" className={sectionLabel}>
                            Pinned
                        </h2>
                        <ul>
                            {pinned.map((note) => (
                                <li key={note.id}>
                                    <NoteRow
                                        note={note}
                                        hasChildren={false}
                                        current={false}
                                    />
                                </li>
                            ))}
                        </ul>
                    </nav>
                )}
                <nav aria-labelledby="all-notes-heading">
                    <h2 id="all-notes-heading" className={sectionLabel}>
                        All notes
                    </h2>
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
                            <NoteTree notes={tree} />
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

"use client";

import {
    ChevronDown,
    FileText,
    FolderOpen,
    Pencil,
    Search,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

import { viewerLogin } from "@/lib/data/account";
import {
    getPublicNote,
    type PublicPage,
    type PublicTreeItem,
} from "@/lib/data/notes";
import { renderMarkdown } from "@/lib/markdown";

import shell from "../../../(app)/app-shell.module.css";
import prose from "../../../(app)/prose.module.css";
import { NotFoundView } from "../../../not-found-view";

type NotePage = Extract<PublicPage, { kind: "note" }>;

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

// The sign-in state is read in the browser (mock); it doesn't change while
// the page is open.
const subscribeNever = () => () => {};

/** `/@username/a/b`, each segment encoded. */
function href(username: string, path: string): string {
    const segments = path.split("/").map(encodeURIComponent);
    return `/@${encodeURIComponent(username)}/${segments.join("/")}`;
}

/**
 * The public page of a note (S01), or the 404 (S13).
 *
 * Mock phase: the notes live in this browser's storage, so the page is
 * read and rendered on the client, an old path redirects with
 * router.replace and a missing page shows the 404 view with status 200.
 * With the backend, the server answers 308 and 404 itself.
 */
export function PublicNote({
    username,
    path,
}: {
    username: string;
    path: string[];
}) {
    const router = useRouter();
    const pathKey = path.join("/");
    const [page, setPage] = useState<{ result: NotePage | null } | null>(null);
    useEffect(() => {
        let current = true;
        void getPublicNote({ username, path: pathKey.split("/") }).then(
            (result) => {
                if (!current) return;
                if (result.ok && result.data.kind === "redirect") {
                    const { username: to, path: toPath } = result.data;
                    router.replace(href(to, toPath));
                    return;
                }
                setPage({
                    result:
                        result.ok && result.data.kind === "note"
                            ? result.data
                            : null,
                });
            },
        );
        return () => {
            current = false;
        };
    }, [username, pathKey, router]);

    // While the next note loads, the last one stays (no blank page).
    const shown = page?.result;
    useEffect(() => {
        if (shown === undefined) return;
        document.title = shown
            ? `${shown.note.title || "Untitled"} · Opal`
            : "Page not found · Opal";
    }, [shown]);

    if (shown === undefined) return null;
    if (shown === null) return <NotFoundView />;
    return <NoteView page={shown} username={username} />;
}

function NoteView({ page, username }: { page: NotePage; username: string }) {
    const { note, tree, owner } = page;
    const isOwner =
        useSyncExternalStore(subscribeNever, viewerLogin, () => null) ===
        username;
    const index = tree.findIndex((item) => item.id === note.id);
    const previous = index > 0 ? tree[index - 1] : null;
    const next = index < tree.length - 1 ? tree[index + 1] : null;
    const segments = note.path.split("/");
    return (
        <div
            className={`${shell.root} grid min-h-screen grid-cols-[260px_minmax(0,1fr)] bg-(--surface-main) leading-[1.55] text-(--foreground)`}
        >
            <nav
                aria-label="Notes in this branch"
                className="sticky top-0 flex h-screen flex-col self-start overflow-auto border-r border-(--border) bg-(--surface-side) px-3 pt-6 pb-4 text-sm"
            >
                <BranchTree
                    tree={tree}
                    currentId={note.id}
                    username={username}
                />
                <div className="mt-3 flex items-center gap-2.5 border-t border-(--border) px-2 pt-3.5 text-[13px] text-(--muted-foreground)">
                    {owner.avatarUrl ? (
                        // A data URL or GitHub picture; no optimization needed.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={owner.avatarUrl}
                            alt=""
                            width={28}
                            height={28}
                            className="size-7 flex-none rounded-full border border-(--border)"
                        />
                    ) : null}
                    <b className="text-(--foreground)">{owner.username}</b>
                </div>
            </nav>
            <main className="min-w-0">
                <article className="mx-auto w-full max-w-[720px] px-10 pt-9 pb-12">
                    <div className="flex items-center justify-between gap-3">
                        <nav
                            aria-label="Breadcrumb"
                            className="flex flex-wrap gap-1.5 text-[13px] text-(--muted-foreground)"
                        >
                            <span>@{username}</span>
                            {segments.map((segment, i) => {
                                const last = i === segments.length - 1;
                                const to = segments.slice(0, i + 1).join("/");
                                return (
                                    <span key={to} className="contents">
                                        <span aria-hidden="true">/</span>
                                        {last ? (
                                            <span aria-current="page">
                                                {segment}
                                            </span>
                                        ) : (
                                            <Link
                                                href={href(username, to)}
                                                className={`text-(--muted-foreground) hover:underline ${focusRing}`}
                                            >
                                                {segment}
                                            </Link>
                                        )}
                                    </span>
                                );
                            })}
                        </nav>
                        {isOwner && (
                            <Link
                                href={`/notes/${encodeURIComponent(note.id)}`}
                                className={`inline-flex h-7 flex-none items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-(--muted-foreground) hover:bg-(--muted) hover:text-(--foreground) ${focusRing}`}
                            >
                                <Pencil size={14} aria-hidden="true" />
                                Edit
                            </Link>
                        )}
                    </div>
                    <h1 className="mt-2.5 mb-6 text-[28px] leading-[1.3] font-bold tracking-[-0.02em]">
                        {note.title || "Untitled"}
                    </h1>
                    <div
                        className={prose.prose}
                        // Sanitized by renderMarkdown (as in the S08 preview).
                        dangerouslySetInnerHTML={{
                            __html: renderMarkdown(note.content),
                        }}
                    />
                    {(previous || next) && (
                        <nav
                            aria-label="Previous and next note"
                            className="mt-10 grid grid-cols-2 gap-3"
                        >
                            {previous ? (
                                <PagerLink
                                    item={previous}
                                    label="Previous"
                                    username={username}
                                />
                            ) : (
                                <span />
                            )}
                            {next && (
                                <PagerLink
                                    item={next}
                                    label="Next"
                                    username={username}
                                />
                            )}
                        </nav>
                    )}
                    <p className="mt-12 mb-0 text-center text-xs">
                        <Link
                            href="/login"
                            className={`text-(--muted-foreground) hover:underline ${focusRing}`}
                        >
                            Published with Opal
                        </Link>
                    </p>
                </article>
            </main>
        </div>
    );
}

function PagerLink({
    item,
    label,
    username,
}: {
    item: PublicTreeItem;
    label: "Previous" | "Next";
    username: string;
}) {
    return (
        <Link
            href={href(username, item.path)}
            className={`rounded-[10px] border border-(--border) bg-(--card) px-3.5 py-3 text-(--foreground) ${label === "Next" ? "col-start-2 text-right" : ""} ${focusRing}`}
        >
            <small className="block text-xs text-(--muted-foreground)">
                {label}
            </small>
            {item.title || "Untitled"}
        </Link>
    );
}

/** The published branch, with a search over its titles. */
function BranchTree({
    tree,
    currentId,
    username,
}: {
    tree: PublicTreeItem[];
    currentId: string;
    username: string;
}) {
    const [query, setQuery] = useState("");
    const byId = new Map(tree.map((item) => [item.id, item]));
    const children = new Map<string | null, PublicTreeItem[]>();
    for (const item of tree) {
        children.set(item.parentId, [
            ...(children.get(item.parentId) ?? []),
            item,
        ]);
    }
    // The current note's ancestors (and it) start open.
    const [open, setOpen] = useState(() => {
        const ids = new Set<string>();
        for (
            let item = byId.get(currentId);
            item;
            item = item.parentId === null ? undefined : byId.get(item.parentId)
        ) {
            ids.add(item.id);
        }
        return ids;
    });
    const toggle = (id: string) =>
        setOpen((ids) => {
            const next = new Set(ids);
            if (!next.delete(id)) next.add(id);
            return next;
        });

    const wanted = query.trim().toLowerCase();
    const matches = wanted
        ? tree.filter((item) =>
              (item.title || "Untitled").toLowerCase().includes(wanted),
          )
        : null;

    const row = (item: PublicTreeItem, nested: boolean) => {
        const kids = nested ? (children.get(item.id) ?? []) : [];
        const isOpen = open.has(item.id);
        const Icon =
            (children.get(item.id)?.length ?? 0) > 0 ? FolderOpen : FileText;
        const current = item.id === currentId;
        return (
            <li key={item.id}>
                <div
                    className={`flex items-center rounded-lg ${current ? "bg-(--selected) font-semibold text-(--selected-foreground)" : "text-(--foreground) hover:bg-(--muted)"}`}
                >
                    <Link
                        href={href(username, item.path)}
                        aria-current={current ? "page" : undefined}
                        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 py-1.5 leading-[1.35] ${focusRing}`}
                    >
                        <Icon
                            size={16}
                            aria-hidden="true"
                            className={`flex-none ${current ? "text-(--selected-foreground)" : "text-(--muted-foreground)"}`}
                        />
                        <span className="truncate">
                            {item.title || "Untitled"}
                        </span>
                    </Link>
                    {kids.length > 0 && (
                        <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? "Collapse" : "Expand"} ${item.title || "Untitled"}`}
                            onClick={() => toggle(item.id)}
                            className={`mr-1 grid size-6 flex-none cursor-pointer place-items-center rounded-md text-(--muted-foreground) hover:bg-(--muted) ${focusRing}`}
                        >
                            <ChevronDown
                                size={14}
                                aria-hidden="true"
                                className={`transition-transform motion-reduce:transition-none ${isOpen ? "" : "-rotate-90"}`}
                            />
                        </button>
                    )}
                </div>
                {kids.length > 0 && isOpen && (
                    <ul className="m-0 ml-[13px] list-none border-l border-(--border) p-0 pl-3.5">
                        {kids.map((kid) => row(kid, true))}
                    </ul>
                )}
            </li>
        );
    };

    return (
        <>
            <label className="mb-3 flex h-10 flex-none items-center gap-2 rounded-[10px] border border-(--input) bg-(--card) px-2.5 text-(--muted-foreground) focus-within:border-transparent focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-(--ring)">
                <Search size={16} aria-hidden="true" className="flex-none" />
                <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={`Search in ${tree[0]?.title || "Untitled"}`}
                    aria-label="Search notes in this branch"
                    className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-(--foreground) outline-none"
                />
            </label>
            {matches === null ? (
                <ul className="m-0 flex-1 list-none p-0">
                    {(children.get(null) ?? []).map((item) => row(item, true))}
                </ul>
            ) : (
                <div className="flex-1">
                    {matches.length > 0 ? (
                        <ul className="m-0 list-none p-0">
                            {matches.map((item) => row(item, false))}
                        </ul>
                    ) : (
                        <p
                            role="status"
                            className="m-0 px-2 py-1.5 text-(--muted-foreground)"
                        >
                            No notes found.
                        </p>
                    )}
                </div>
            )}
        </>
    );
}

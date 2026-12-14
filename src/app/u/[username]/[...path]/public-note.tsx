import { Pencil } from "lucide-react";
import Link from "next/link";

import type { PublicTreeItem } from "@/lib/data/notes";
import type { PublicNotePage } from "@/lib/data/public-pages";
import { renderMarkdown } from "@/lib/markdown";

import shell from "../../../(app)/app-shell.module.css";
import prose from "../../../(app)/prose.module.css";
import { BranchTree } from "./branch-tree";
import { focusRing, href } from "./links";

/** The public page of a note (S01), rendered on the server. */
export function PublicNote({
    page,
    viewerIsOwner,
}: {
    page: PublicNotePage;
    viewerIsOwner: boolean;
}) {
    const { note, tree, owner } = page;
    const username = owner.username;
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
                        {viewerIsOwner && (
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

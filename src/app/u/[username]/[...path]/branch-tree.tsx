"use client";

import { ChevronDown, FileText, FolderOpen, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { PublicTreeItem } from "@/lib/data/notes";

import { focusRing, href } from "./links";

/** The published branch, with a search over its titles. */
export function BranchTree({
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
                        prefetch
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

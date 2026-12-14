"use client";

import { Popover } from "@base-ui/react/popover";
import { Check, Copy, ExternalLink, EyeOff, Globe } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";

import {
    publishNote,
    setNoteHidden,
    shareInfo,
    unpublishNote,
    type DataResult,
    type NoteTreeItem,
    type ShareMerge,
} from "@/lib/data/notes";
import { isNotePublic, shareRootsWithin } from "@/lib/share";
import { displayUrl, siteUrl } from "@/lib/site-url";
import { publicEnv } from "@/env-public";

import { useNotes } from "./notes-context";
import { mergeNotice, Notice } from "./tree-dialogs";

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";
const outlineButton = `inline-flex h-9 flex-none cursor-pointer items-center gap-2 rounded-[10px] border border-(--input) bg-(--card) px-3 text-[13px] font-semibold text-(--foreground) ${focusRing}`;
const text = "m-0 text-[13.5px] leading-normal text-(--muted-foreground)";
const heading = "m-0 flex items-center gap-2 text-[15px] font-bold";
const link = `text-(--accent) underline underline-offset-[3px] ${focusRing}`;

// Opens and closes like the S09 dialogs. The popup may mount already open
// (Share… in the tree menu opens the note with it), hence `starting:` too.
const motion =
    "origin-(--transform-origin) transition-[opacity,scale,translate] duration-160 ease-out data-ending-style:translate-y-1 data-ending-style:scale-96 data-ending-style:opacity-0 data-ending-style:duration-120 data-starting-style:translate-y-1 data-starting-style:scale-96 data-starting-style:opacity-0 starting:translate-y-1 starting:scale-96 starting:opacity-0 motion-reduce:transition-none";

const COPIED_MS = 2000;

const subscribeNever = () => () => {};

type Change = "publish" | "unpublish" | "hide" | "show";

// Each change, saved: `restore` is the share roots an undone publish or
// show had merged (S11), made roots again by its undo.
const changes: Record<
    Change,
    {
        save: (
            id: string,
            restore: readonly string[],
        ) => Promise<DataResult<ShareMerge>>;
        shown: (note: NoteTreeItem) => NoteTreeItem;
        undo: Change;
        done: string;
    }
> = {
    publish: {
        save: (id) => publishNote({ id }),
        shown: (note) => ({ ...note, isShareRoot: true, shareExcluded: false }),
        undo: "unpublish",
        done: "Published",
    },
    unpublish: {
        save: (id, restore) =>
            merged(unpublishNote({ id, restoreRootIds: restore })),
        shown: (note) => ({ ...note, isShareRoot: false }),
        undo: "publish",
        done: "Unpublished",
    },
    hide: {
        save: (id, restore) =>
            setNoteHidden({ id, hidden: true, restoreRootIds: restore }),
        shown: (note) => ({ ...note, shareExcluded: true }),
        undo: "show",
        done: "Hidden",
    },
    show: {
        save: (id) => setNoteHidden({ id, hidden: false }),
        shown: (note) => ({ ...note, shareExcluded: false }),
        undo: "hide",
        done: "No longer hidden",
    },
};

// A change that merges nothing, in the shape of one that may.
async function merged(
    saving: Promise<DataResult<NoteTreeItem>>,
): Promise<DataResult<ShareMerge>> {
    const result = await saving;
    return result.ok
        ? { ok: true, data: { note: result.data, releasedRootIds: [] } }
        : result;
}

/**
 * The header's Share button (S08): "Public" while the note is on the
 * public site (spec 5.1). It opens the share popover (S11).
 */
export function ShareButton({ id }: { id: string }) {
    const { tree, shareOpenFor, setShareOpenFor } = useNotes();
    // The popover renders in here, inside the app shell's colours.
    const [container, setContainer] = useState<HTMLElement | null>(null);
    // Leaving the note (e.g. Back) with the popover open closes it, so it
    // doesn't open by itself on the next visit.
    useEffect(
        () => () => setShareOpenFor((open) => (open === id ? null : open)),
        [id, setShareOpenFor],
    );
    const byId = new Map((tree ?? []).map((item) => [item.id, item]));
    // Shows the sharing set up, also while public pages are off (as in the
    // mockup's #share-off); the popover tells that they are off.
    const isPublic = isNotePublic(id, byId, true);
    return (
        <span ref={setContainer} className="flex">
            <Popover.Root
                open={shareOpenFor === id}
                onOpenChange={(open) => setShareOpenFor(open ? id : null)}
                modal="trap-focus"
            >
                <Popover.Trigger
                    className={`inline-flex h-8 flex-none cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold ${isPublic ? "max-md:px-2" : ""} ${
                        isPublic
                            ? "border-transparent bg-(--selected) text-(--selected-foreground)"
                            : "border-(--border) bg-(--card) text-(--foreground)"
                    } ${focusRing}`}
                >
                    {isPublic && <Globe size={14} aria-hidden="true" />}
                    {/* Narrow screens show the globe alone. */}
                    {isPublic ? (
                        <span className="max-md:sr-only">Public</span>
                    ) : (
                        "Share"
                    )}
                </Popover.Trigger>
                <Popover.Portal container={container}>
                    <Popover.Positioner
                        side="bottom"
                        align="end"
                        sideOffset={8}
                        positionMethod="fixed"
                        className="z-[200] outline-none"
                    >
                        <Popover.Popup
                            className={`relative flex w-[384px] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-xl border border-(--border) bg-(--card) p-4 text-sm text-(--foreground) shadow-(--shadow) outline-none ${motion}`}
                        >
                            {byId.has(id) && <SharePanel id={id} byId={byId} />}
                            {/* For keyboard and touch screen readers;
                                shown only while focused. */}
                            <Popover.Close
                                className={`sr-only cursor-pointer rounded-md text-xs font-medium text-(--muted-foreground) focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:right-2 focus-visible:px-1.5 ${focusRing}`}
                            >
                                Close
                            </Popover.Close>
                        </Popover.Popup>
                    </Popover.Positioner>
                </Popover.Portal>
            </Popover.Root>
        </span>
    );
}

/** The five share states of the mockup (#share, #share-priv … -under). */
function SharePanel({
    id,
    byId,
}: {
    id: string;
    byId: ReadonlyMap<string, NoteTreeItem>;
}) {
    const {
        upsertTreeItem,
        setShareRoots,
        publicPagesEnabled,
        username,
        setShareOpenFor,
        showToast,
    } = useNotes();
    const note = byId.get(id)!;
    const { state, path, publicCount, hiddenCount } = shareInfo(
        id,
        byId,
        username,
    );
    // No domain is settled: links use NEXT_PUBLIC_SITE_URL, else the
    // address the app runs on, so they open wherever it is tested.
    const origin = useSyncExternalStore(
        subscribeNever,
        () => publicEnv.NEXT_PUBLIC_SITE_URL ?? window.location.origin,
        () => publicEnv.NEXT_PUBLIC_SITE_URL ?? "",
    );
    const href = siteUrl(origin, path);
    const title = (item: NoteTreeItem) => item.title || "Untitled";
    const children = [...byId.values()].filter((n) => n.parentId === id);
    // The toast is hidden from screen readers while the popover traps
    // focus, so the popover says what changed itself. Its own controls
    // undo the change.
    const [said, setSaid] = useState("");

    // Applied at once (no confirmation), then saved; Undo for 5s.
    async function change(
        kind: Change,
        current: NoteTreeItem,
        undoable = true,
        restore: readonly string[] = [],
    ) {
        const { save, shown, undo, done } = changes[kind];
        // Publishing or showing merges the share roots inside (the user's
        // rule); an undo puts back exactly what was merged.
        const merging = undoable ? mergingRoots : [];
        upsertTreeItem(shown(current));
        setShareRoots(merging, false);
        setShareRoots(restore, true);
        const result = await save(current.id, restore);
        if (!result.ok) {
            upsertTreeItem(current);
            setShareRoots(merging, true);
            setShareRoots(restore, false);
            showToast("Couldn’t change sharing. Try again.");
            return;
        }
        const { note: saved, releasedRootIds } = result.data;
        upsertTreeItem(saved);
        setShareRoots(releasedRootIds, false);
        // An undo needs no toast of its own: its Undo hid the toast.
        if (!undoable) return;
        setSaid(done);
        showToast(done, () => void change(undo, saved, false, releasedRootIds));
    }

    const openNote = (target: NoteTreeItem) => (
        <Link
            href={`/notes/${encodeURIComponent(target.id)}`}
            onClick={() => setShareOpenFor(null)}
            className={link}
        >
            {title(target)}
        </Link>
    );
    const offNote = !publicPagesEnabled && (
        <Notice>
            Public pages are off. This link returns 404 until you turn them back
            on in Settings.
        </Notice>
    );
    // Share roots that publishing (priv) or showing (exc) merges.
    const mergingRoots =
        state.kind === "priv" || state.kind === "exc"
            ? shareRootsWithin(id, byId)
            : [];
    const mergeText = mergeNotice(
        mergingRoots.map((rootId) => byId.get(rootId)!),
    );

    const status = (
        <span role="status" className="sr-only">
            {said}
        </span>
    );

    switch (state.kind) {
        case "root":
            return (
                <>
                    <Popover.Title render={<h3 />} className={heading}>
                        <Globe size={16} className="text-(--accent)" />
                        Published
                    </Popover.Title>
                    {offNote}
                    <p className={text}>
                        Anyone with the link can read {title(note)} and the
                        notes inside it.
                    </p>
                    <UrlRow href={href} label="Public link" copy />
                    {publicCount + hiddenCount > 0 && (
                        <p className={text}>
                            {countText(publicCount, hiddenCount)}
                        </p>
                    )}
                    <div className="mt-0.5 flex items-center justify-between border-t border-(--border) pt-3">
                        <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1.5 text-[13.5px] font-medium text-(--accent) ${focusRing}`}
                        >
                            Open page
                            <ExternalLink size={14} aria-hidden="true" />
                            <span className="sr-only">(new tab)</span>
                        </a>
                        <button
                            type="button"
                            onClick={() => void change("unpublish", note)}
                            className={`cursor-pointer text-[13.5px] font-medium text-(--destructive) ${focusRing}`}
                        >
                            Unpublish
                        </button>
                    </div>
                    {status}
                </>
            );
        case "priv":
            return (
                <>
                    <Popover.Title render={<h3 />} className={heading}>
                        Publish to web
                    </Popover.Title>
                    <p className={text}>
                        Publishes “{title(note)}” and every note inside it.
                        Anyone with the link can read them.
                    </p>
                    <UrlRow href={href} label="Link after publishing" />
                    {mergeText && <Notice>{mergeText}</Notice>}
                    <button
                        type="button"
                        onClick={() => void change("publish", note)}
                        className={`inline-flex h-10 cursor-pointer items-center justify-center rounded-[10px] bg-(--primary) px-3 text-[15px] font-semibold text-(--primary-foreground) ${focusRing}`}
                    >
                        Publish
                    </button>
                    {status}
                </>
            );
        case "inh":
            return (
                <>
                    <Popover.Title render={<h3 />} className={heading}>
                        <Globe size={16} className="text-(--accent)" />
                        <span>Public via</span>
                        {openNote(state.root)}
                    </Popover.Title>
                    {offNote}
                    <UrlRow href={href} label="Public link" copy />
                    <HideSwitch
                        hidden={false}
                        onChange={() => void change("hide", note)}
                    />
                    {status}
                </>
            );
        case "exc":
            return (
                <>
                    <Popover.Title
                        render={<h3 />}
                        className={`${heading} text-(--muted-foreground)`}
                    >
                        <EyeOff size={16} className="text-(--accent)" />
                        Hidden from public
                    </Popover.Title>
                    <p className={text}>
                        {title(state.root)} is published, but this note
                        {children.length === 0
                            ? " is hidden."
                            : ` and the ${children.length === 1 ? "note" : "notes"} inside it are hidden.`}
                    </p>
                    {mergeText && <Notice>{mergeText}</Notice>}
                    <HideSwitch
                        hidden
                        onChange={() => void change("show", note)}
                    />
                    {status}
                </>
            );
        case "under":
            return (
                <>
                    <Popover.Title render={<h3 />} className={heading}>
                        <EyeOff size={16} className="text-(--accent)" />
                        Hidden from public
                    </Popover.Title>
                    <p className={text}>
                        Hidden because {openNote(state.hiddenBy)} is hidden.
                    </p>
                    {status}
                </>
            );
    }
}

function countText(publicCount: number, hiddenCount: number) {
    const notes = `${publicCount} ${publicCount === 1 ? "note" : "notes"}`;
    const shown = `${notes} inside ${publicCount === 1 ? "is" : "are"} public.`;
    if (hiddenCount === 0) return shown;
    return `${shown} ${hiddenCount} ${hiddenCount === 1 ? "is" : "are"} hidden.`;
}

/** The public link, read-only, with Copy when it is live. */
function UrlRow({
    href,
    label,
    copy = false,
}: {
    href: string;
    label: string;
    copy?: boolean;
}) {
    const { showToast } = useNotes();
    const [copied, setCopied] = useState(false);
    const url = displayUrl(href);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), COPIED_MS);
        return () => clearTimeout(timer);
    }, [copied]);
    return (
        <div className="flex gap-1.5">
            <input
                readOnly
                value={url}
                aria-label={label}
                className={`h-9 min-w-0 flex-1 rounded-lg border border-(--input) bg-(--background) px-2.5 font-mono text-[13px] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--ring) ${copy ? "text-(--foreground)" : "text-(--muted-foreground)"}`}
            />
            {copy && (
                <button
                    type="button"
                    onClick={async () => {
                        try {
                            await navigator.clipboard.writeText(href);
                            setCopied(true);
                        } catch {
                            showToast("Couldn’t copy the link.");
                        }
                    }}
                    data-copied={copied || undefined}
                    className={`${outlineButton} transition-colors duration-150 data-copied:border-(--success-border) data-copied:bg-(--success-bg) data-copied:text-(--success) motion-reduce:transition-none`}
                >
                    {copied ? (
                        <Check size={14} aria-hidden="true" />
                    ) : (
                        <Copy size={14} aria-hidden="true" />
                    )}
                    {/* Both labels share one cell, so the button (and the
                        link beside it) keeps its width when they swap. */}
                    <span className="grid">
                        <span
                            className={`col-start-1 row-start-1 ${copied ? "invisible" : ""}`}
                        >
                            Copy
                        </span>
                        <span
                            aria-hidden={!copied}
                            className={`col-start-1 row-start-1 ${copied ? "" : "invisible"}`}
                        >
                            Copied
                        </span>
                    </span>
                </button>
            )}
            <span role="status" className="sr-only">
                {copied ? "Link copied" : ""}
            </span>
        </div>
    );
}

/** "Hide from public page", for a note inside a published branch. */
function HideSwitch({
    hidden,
    onChange,
}: {
    hidden: boolean;
    onChange: () => void;
}) {
    const labelId = useId();
    const hintId = useId();
    return (
        <div className="flex items-center gap-3 border-t border-(--border) pt-3">
            <span className="flex flex-1 flex-col font-medium">
                <span id={labelId}>Hide from public page</span>
                <small
                    id={hintId}
                    className="text-[13px] font-normal text-(--muted-foreground)"
                >
                    Notes inside are hidden too.
                </small>
            </span>
            <button
                type="button"
                role="switch"
                aria-checked={hidden}
                aria-labelledby={labelId}
                aria-describedby={hintId}
                onClick={onChange}
                className={`relative h-[22px] w-[38px] flex-none cursor-pointer rounded-full after:absolute after:top-0.5 after:size-[18px] after:rounded-full after:bg-white after:content-[''] ${hidden ? "bg-(--accent) after:left-[18px]" : "bg-(--input) after:left-0.5"} ${focusRing}`}
            />
        </div>
    );
}

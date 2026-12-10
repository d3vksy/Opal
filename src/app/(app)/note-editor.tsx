"use client";

import { CircleAlert, Globe, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
    createNote,
    toTreeItem,
    updateNote,
    type Note,
    type NoteTreeItem,
} from "@/lib/data/notes";
import { renderMarkdown } from "@/lib/markdown";
import { defaultNoteTitle } from "@/lib/note-title";
import { createPeek, PEEK_KEY, type Peek } from "@/lib/peek";
import { isNotePublic } from "@/lib/share";
import {
    clearUnsaved,
    keepUnsaved,
    type UnsavedNote,
} from "@/lib/unsaved-notes";

import { MarkdownEditor } from "./markdown-editor";
import { useNotes } from "./notes-context";
import prose from "./prose.module.css";

type SaveStatus = "idle" | "saving" | "saved" | "error";
type Draft = { title: string; content: string };

const AUTOSAVE_DELAY_MS = 1000;
// After a failed save. The interval is still open (O9): 2s, 5s, 10s, then
// every 30s until a save works.
const RETRY_DELAYS_MS = [2000, 5000, 10000, 30000];

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

/**
 * Title and Markdown body of one note, with autosave (S08). `note` is null
 * for a new note (S07): the first input creates it inside `parentId` and
 * reports the id through `onCreated` while this editor stays mounted
 * (S07-D). `restored`
 * is a copy kept after a failed save, shown instead of `note` until it
 * saves (S08-E1).
 */
export function NoteEditor({
    note,
    restored = null,
    parentId = null,
    onCreated,
}: {
    note: Note | null;
    restored?: UnsavedNote | null;
    parentId?: string | null;
    onCreated?: (id: string) => void;
}) {
    const { upsertTreeItem, takeRenames, wasDeleted } = useNotes();
    const stored: Draft = {
        title: note?.title ?? "",
        content: note?.content ?? "",
    };
    const start: Draft = restored ?? stored;
    const [noteId, setNoteId] = useState(note?.id ?? null);
    const [title, setTitle] = useState(start.title);
    const [status, setStatus] = useState<SaveStatus>(
        restored ? "error" : note ? "saved" : "idle",
    );
    // Rendered Markdown while previewing; null while editing.
    const [previewHtml, setPreviewHtml] = useState<string | null>(null);
    // The same while Option is held in Edit mode. The toggle shows Preview
    // meanwhile and Edit again on release (the mode itself stays Edit).
    const [peekHtml, setPeekHtml] = useState<string | null>(null);
    const shownHtml = previewHtml ?? peekHtml;
    const peekRef = useRef<Peek | null>(null);

    // Save bookkeeping lives in refs: it changes on every keystroke and only
    // `status` and `title` need to re-render.
    const idRef = useRef(note?.id ?? null);
    const latestRef = useRef<Draft>({ ...start });
    const savedRef = useRef<Draft>(stored);
    const creatingRef = useRef(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const queueRef = useRef(Promise.resolve());
    const mountedRef = useRef(false);
    const pendingSavesRef = useRef(0);
    // Failure state: while a save keeps failing, the latest text is also kept
    // in this browser (G9) and saving is retried on a timer.
    const failedRef = useRef(restored !== null);
    const attemptRef = useRef(0);
    const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    function isDirty() {
        return (
            latestRef.current.title !== savedRef.current.title ||
            latestRef.current.content !== savedRef.current.content
        );
    }

    function scheduleUpdate() {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
            timerRef.current = null;
            enqueueSave();
        }, AUTOSAVE_DELAY_MS);
    }

    // One save request at a time, in order. With none in flight it starts
    // right away, so a note opened next (e.g. on leaving) reads it.
    function enqueueSave() {
        const run = () =>
            saveChanges().finally(() => {
                pendingSavesRef.current -= 1;
            });
        pendingSavesRef.current += 1;
        queueRef.current =
            pendingSavesRef.current > 1 ? queueRef.current.then(run) : run();
    }

    function cancelRetry() {
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
    }

    function scheduleRetry() {
        cancelRetry();
        const delay =
            RETRY_DELAYS_MS[
                Math.min(attemptRef.current, RETRY_DELAYS_MS.length - 1)
            ];
        attemptRef.current += 1;
        retryTimerRef.current = setTimeout(retryNow, delay);
    }

    function retryNow() {
        cancelRetry();
        if (idRef.current) enqueueSave();
        else if (!creatingRef.current) void create();
    }

    function saveFailed() {
        failedRef.current = true;
        if (idRef.current) keepUnsaved(idRef.current, latestRef.current);
        // A save on leaving that fails stays kept; the note restores it
        // next time it opens.
        if (!mountedRef.current) return;
        setStatus("error");
        scheduleRetry();
    }

    // Everything saved: drop any kept copy (also one kept on pagehide) and
    // leave the failure state.
    function saveWorked() {
        if (idRef.current) clearUnsaved(idRef.current);
        if (!failedRef.current) return;
        failedRef.current = false;
        attemptRef.current = 0;
        cancelRetry();
    }

    // After a successful save: out of the failure state only once nothing
    // newer is waiting; until then the kept copy holds the newest text.
    function settleFailure() {
        if (!isDirty()) saveWorked();
        else if (failedRef.current && idRef.current) {
            keepUnsaved(idRef.current, latestRef.current);
        }
    }

    async function create() {
        creatingRef.current = true;
        const draft = { ...latestRef.current };
        if (!draft.title.trim()) {
            draft.title = defaultNoteTitle(new Date());
            latestRef.current.title = draft.title;
            setTitle(draft.title);
        }
        const result = await createNote({ ...draft, parentId });
        creatingRef.current = false;
        if (!result.ok) {
            saveFailed();
            return;
        }
        idRef.current = result.data.id;
        savedRef.current = draft;
        settleFailure();
        upsertTreeItem(toTreeItem(result.data));
        if (!mountedRef.current) {
            // Left before the note existed: save what was typed meanwhile,
            // but don't move the URL of the page the user is on now.
            if (isDirty()) enqueueSave();
            return;
        }
        setNoteId(result.data.id);
        onCreated?.(result.data.id);
        if (isDirty()) scheduleUpdate();
        else setStatus("saved");
    }

    async function saveChanges() {
        const id = idRef.current;
        if (!id) return;
        if (!isDirty()) {
            // Already saved (e.g. by a retry while this save waited) or
            // changed back to what is stored.
            saveWorked();
            if (!timerRef.current) setStatus("saved");
            return;
        }
        const draft = { ...latestRef.current };
        // Only what changed here, so a rename from the sidebar (applied
        // through this editor) or elsewhere isn't written back over.
        const saved = savedRef.current;
        const result = await updateNote({
            id,
            title: draft.title !== saved.title ? draft.title : undefined,
            content:
                draft.content !== saved.content ? draft.content : undefined,
        });
        if (!result.ok && wasDeleted(id)) {
            // Deleted from the sidebar (maybe with its parent): nothing to
            // save or keep any more. A note gone some other way fails like
            // any save, so the typing is kept.
            savedRef.current = { ...latestRef.current };
            failedRef.current = false;
            cancelRetry();
            clearUnsaved(id);
            return;
        }
        if (!result.ok) {
            saveFailed();
            return;
        }
        savedRef.current = draft;
        settleFailure();
        upsertTreeItem(toTreeItem(result.data));
        if (!timerRef.current && !isDirty()) setStatus("saved");
    }

    function edit(change: Partial<Draft>) {
        Object.assign(latestRef.current, change);
        if (failedRef.current) {
            // Still "Not saved" until a save works; keep the newest text.
            if (idRef.current) keepUnsaved(idRef.current, latestRef.current);
        } else {
            setStatus("saving");
        }
        if (idRef.current) scheduleUpdate();
        else if (!creatingRef.current) void create();
    }

    useEffect(() => {
        mountedRef.current = true;
        // Closing or reloading the tab runs no cleanup: keep unsaved typing
        // locally so the note restores it next time it opens.
        const onPageHide = () => {
            if (idRef.current && isDirty()) {
                keepUnsaved(idRef.current, latestRef.current);
            }
        };
        window.addEventListener("pagehide", onPageHide);
        // A restored copy (or a failure before a remount) retries on its own.
        if (failedRef.current) scheduleRetry();
        return () => {
            mountedRef.current = false;
            window.removeEventListener("pagehide", onPageHide);
            cancelRetry();
            // Leaving (another note, New note) must not drop unsaved typing,
            // whether it was waiting for the delay or its last save failed.
            if (timerRef.current) clearTimeout(timerRef.current);
            timerRef.current = null;
            if (idRef.current && isDirty()) enqueueSave();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
    }, []);

    // A rename from the sidebar shows here and saves like typing the title.
    useEffect(() => {
        if (noteId === null) return;
        return takeRenames(noteId, (newTitle) => {
            setTitle(newTitle);
            edit({ title: newTitle });
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- edit reads refs
    }, [noteId]);

    // Hold-to-peek. The body editor is hidden while peeking and loses focus,
    // so keys are caught on the window: release, another key (whose typing
    // must reach the editor), or leaving the window or tab ends it. Focus
    // and the editor's selection go back where they were.
    useEffect(() => {
        let disposed = false;
        let restoreFocus: HTMLElement | null = null;
        const peek = createPeek((peeking) => {
            if (disposed) return;
            if (peeking) {
                restoreFocus =
                    document.activeElement instanceof HTMLElement
                        ? document.activeElement
                        : null;
                setPeekHtml(renderMarkdown(latestRef.current.content));
                return;
            }
            // Show the editor now, so focus lands before the key's input.
            flushSync(() => setPeekHtml(null));
            restoreFocus?.focus({ preventScroll: true });
            restoreFocus = null;
        });
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== PEEK_KEY) peek.otherKeyDown();
        };
        const onKeyUp = (event: KeyboardEvent) => {
            if (event.key === PEEK_KEY) peek.release();
        };
        const onBlur = () => peek.release();
        const onVisibility = () => {
            if (document.hidden) peek.release();
        };
        window.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("keyup", onKeyUp);
        window.addEventListener("blur", onBlur);
        document.addEventListener("visibilitychange", onVisibility);
        peekRef.current = peek;
        return () => {
            disposed = true;
            peekRef.current = null;
            peek.release();
            window.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("keyup", onKeyUp);
            window.removeEventListener("blur", onBlur);
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, []);

    function onEditorKeyDown(event: React.KeyboardEvent) {
        const peek = peekRef.current;
        if (!peek || previewHtml !== null) return;
        const alone =
            event.key === PEEK_KEY &&
            !event.shiftKey &&
            !event.ctrlKey &&
            !event.metaKey;
        // Other keys are handled on the window (see above).
        if (alone) peek.keyDown(event.repeat);
    }

    return (
        <>
            <header className="flex h-14 flex-none items-center gap-2.5 pr-5 pl-7 text-[13px]">
                {noteId === null ? (
                    // A new note gets its header once it exists.
                    <span className="ml-auto">
                        <SaveStatusText status={status} />
                    </span>
                ) : (
                    <>
                        <Breadcrumb id={noteId} title={title} />
                        <SaveStatusText status={status} />
                        <div
                            role="group"
                            aria-label="View mode"
                            className="inline-flex gap-0.5 rounded-lg bg-(--muted) p-[3px]"
                        >
                            <ModeButton
                                pressed={shownHtml === null}
                                onClick={() => setPreviewHtml(null)}
                            >
                                Edit
                            </ModeButton>
                            <ModeButton
                                pressed={shownHtml !== null}
                                onClick={() =>
                                    setPreviewHtml(
                                        renderMarkdown(
                                            latestRef.current.content,
                                        ),
                                    )
                                }
                            >
                                Preview
                            </ModeButton>
                        </div>
                        <ShareButton id={noteId} />
                        {/* The header's note menu is not built yet. */}
                        <button
                            type="button"
                            aria-label="More actions"
                            className={`grid size-8 cursor-pointer place-items-center rounded-lg text-(--muted-foreground) hover:bg-(--muted) hover:text-(--foreground) ${focusRing}`}
                        >
                            <MoreHorizontal size={18} />
                        </button>
                    </>
                )}
            </header>
            <div className="min-h-0 flex-1 overflow-auto px-12 pt-6 pb-16">
                <div className="mx-auto max-w-[720px]">
                    {status === "error" && (
                        <div
                            role="alert"
                            className="mb-6 flex items-center gap-2.5 rounded-[10px] bg-(--destructive-bg) py-2.5 pr-3 pl-3.5 text-sm font-medium text-(--destructive)"
                        >
                            <CircleAlert size={16} className="flex-none" />
                            <span className="flex-1">
                                Couldn’t save your changes. Retrying…
                            </span>
                            <button
                                type="button"
                                onClick={retryNow}
                                className={`h-[30px] flex-none cursor-pointer rounded-[10px] border border-(--border) bg-(--card) px-3 text-[13px] font-semibold text-(--foreground) ${focusRing}`}
                            >
                                Retry now
                            </button>
                        </div>
                    )}
                    {/* Title and body: where Option peeks at the preview. */}
                    <div onKeyDown={onEditorKeyDown}>
                        <input
                            value={title}
                            onChange={(event) => {
                                setTitle(event.target.value);
                                edit({ title: event.target.value });
                            }}
                            placeholder="Untitled"
                            aria-label="Note title"
                            // A new note starts with the cursor in the title.
                            autoFocus={note === null}
                            className="mb-5 block w-full border-0 bg-transparent p-0 text-[36px] leading-[1.2] font-bold tracking-[-0.02em] text-(--foreground) caret-(--accent) outline-none placeholder:text-(--muted-foreground) placeholder:opacity-70"
                        />
                        <MarkdownEditor
                            initialValue={start.content}
                            onChange={(content) => edit({ content })}
                            hidden={shownHtml !== null}
                        />
                        {shownHtml !== null &&
                            (shownHtml === "" ? (
                                <p className="text-(--muted-foreground)">
                                    Nothing to preview yet.
                                </p>
                            ) : (
                                <div
                                    className={prose.prose}
                                    // Sanitized by renderMarkdown.
                                    dangerouslySetInnerHTML={{
                                        __html: shownHtml,
                                    }}
                                />
                            ))}
                    </div>
                </div>
            </div>
        </>
    );
}

/** Path from the top of the tree; ancestors link to their notes. */
function Breadcrumb({ id, title }: { id: string; title: string }) {
    const { tree } = useNotes();
    const byId = new Map(tree?.map((item) => [item.id, item]));
    const ancestors: NoteTreeItem[] = [];
    const seen = new Set([id]);
    for (
        let parent = byId.get(id)?.parentId ?? null;
        parent !== null && !seen.has(parent) && byId.has(parent);
        parent = byId.get(parent)!.parentId
    ) {
        seen.add(parent);
        ancestors.unshift(byId.get(parent)!);
    }
    return (
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
            <ol className="flex gap-1.5 overflow-hidden whitespace-nowrap text-(--muted-foreground)">
                {ancestors.map((item) => (
                    <li key={item.id} className="flex gap-1.5">
                        <Link
                            href={`/notes/${item.id}`}
                            className={`rounded-sm hover:underline ${focusRing}`}
                        >
                            {item.title}
                        </Link>
                        <span aria-hidden="true">/</span>
                    </li>
                ))}
                <li
                    aria-current="page"
                    className="truncate font-medium text-(--foreground)"
                >
                    {title || "Untitled"}
                </li>
            </ol>
        </nav>
    );
}

function ModeButton({
    pressed,
    onClick,
    children,
}: {
    pressed: boolean;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            aria-pressed={pressed}
            onClick={onClick}
            className={`h-[26px] cursor-pointer rounded-md px-2.5 text-[13px] font-medium text-(--muted-foreground) aria-pressed:bg-(--card) aria-pressed:text-(--foreground) aria-pressed:shadow-[0_1px_2px_rgba(28,27,25,0.12)] ${focusRing}`}
        >
            {children}
        </button>
    );
}

/** "Public" while the note is on the public site (spec 5.1), else "Share". */
function ShareButton({ id }: { id: string }) {
    const { tree, publicPagesEnabled } = useNotes();
    const isPublic =
        tree !== null &&
        isNotePublic(
            id,
            new Map(tree.map((item) => [item.id, item])),
            publicPagesEnabled,
        );
    // The share popover (S11) is not built yet.
    return (
        <button
            type="button"
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold ${
                isPublic
                    ? "border-transparent bg-(--selected) text-(--selected-foreground)"
                    : "border-(--border) bg-(--card) text-(--foreground)"
            } ${focusRing}`}
        >
            {isPublic && <Globe size={14} />}
            {isPublic ? "Public" : "Share"}
        </button>
    );
}

function SaveStatusText({ status }: { status: SaveStatus }) {
    if (status === "idle") return null;
    if (status === "error") {
        // The banner below announces the failure (role=alert).
        return (
            <span className="mr-1.5 flex items-center gap-1.5 font-semibold text-(--destructive)">
                <CircleAlert size={14} />
                Not saved
            </span>
        );
    }
    return (
        <span className="mr-1.5 text-(--muted-foreground)">
            {status === "saving" ? "Saving…" : "Saved"}
        </span>
    );
}

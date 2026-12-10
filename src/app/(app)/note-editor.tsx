"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
    createNote,
    updateNote,
    type Note,
    type NoteTreeItem,
} from "@/lib/data/notes";
import { defaultNoteTitle } from "@/lib/note-title";

import { MarkdownEditor } from "./markdown-editor";
import { useNotes } from "./notes-context";

type SaveStatus = "idle" | "saving" | "saved" | "error";
type Draft = { title: string; content: string };

const AUTOSAVE_DELAY_MS = 1000;

function toTreeItem(note: Note): NoteTreeItem {
    const { id, parentId, title, sortKey, pinned } = note;
    const { isShareRoot, shareExcluded } = note;
    return { id, parentId, title, sortKey, pinned, isShareRoot, shareExcluded };
}

/**
 * Title and Markdown body of one note, with autosave. `note` is null for a
 * new note (S07): the first input creates it and reports the id through
 * `onCreated` while this editor stays mounted (S07-D).
 */
export function NoteEditor({
    note,
    onCreated,
}: {
    note: Note | null;
    onCreated?: (id: string) => void;
}) {
    const { upsertTreeItem } = useNotes();
    const [title, setTitle] = useState(note?.title ?? "");
    const [status, setStatus] = useState<SaveStatus>(note ? "saved" : "idle");

    // Save bookkeeping lives in refs: it changes on every keystroke and only
    // `status` and `title` need to re-render.
    const idRef = useRef(note?.id ?? null);
    const initial: Draft = {
        title: note?.title ?? "",
        content: note?.content ?? "",
    };
    const latestRef = useRef<Draft>(initial);
    const savedRef = useRef<Draft>({ ...initial });
    const creatingRef = useRef(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const queueRef = useRef(Promise.resolve());
    const mountedRef = useRef(false);
    const pendingSavesRef = useRef(0);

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

    async function create() {
        creatingRef.current = true;
        const draft = { ...latestRef.current };
        if (!draft.title.trim()) {
            draft.title = defaultNoteTitle(new Date());
            latestRef.current.title = draft.title;
            setTitle(draft.title);
        }
        const result = await createNote(draft);
        creatingRef.current = false;
        if (!result.ok) {
            setStatus("error");
            return;
        }
        idRef.current = result.data.id;
        savedRef.current = draft;
        upsertTreeItem(toTreeItem(result.data));
        if (!mountedRef.current) {
            // Left before the note existed: save what was typed meanwhile,
            // but don't move the URL of the page the user is on now.
            if (isDirty()) enqueueSave();
            return;
        }
        onCreated?.(result.data.id);
        if (isDirty()) scheduleUpdate();
        else setStatus("saved");
    }

    async function saveChanges() {
        const id = idRef.current;
        if (!id || !isDirty()) return;
        const draft = { ...latestRef.current };
        const result = await updateNote({ id, ...draft });
        if (!result.ok) {
            setStatus("error");
            return;
        }
        savedRef.current = draft;
        upsertTreeItem(toTreeItem(result.data));
        if (!timerRef.current && !isDirty()) setStatus("saved");
    }

    function edit(change: Partial<Draft>) {
        Object.assign(latestRef.current, change);
        setStatus("saving");
        if (idRef.current) scheduleUpdate();
        else if (!creatingRef.current) void create();
    }

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            // Leaving (another note, New note) must not drop unsaved typing,
            // whether it was waiting for the delay or its last save failed.
            if (timerRef.current) clearTimeout(timerRef.current);
            timerRef.current = null;
            if (idRef.current && isDirty()) enqueueSave();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount only
    }, []);

    return (
        <>
            <header className="flex h-14 flex-none items-center gap-2.5 pr-5 pl-7 text-[13px]">
                <SaveStatusText status={status} />
            </header>
            <div className="min-h-0 flex-1 overflow-auto px-12 pt-6 pb-16">
                <div className="mx-auto max-w-[720px]">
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
                        initialValue={note?.content ?? ""}
                        onChange={(content) => edit({ content })}
                    />
                </div>
            </div>
        </>
    );
}

function SaveStatusText({ status }: { status: SaveStatus }) {
    if (status === "idle") return null;
    if (status === "error") {
        // The full failure UI (banner, retry, local backup) is S08-E1.
        return (
            <span
                role="alert"
                className="ml-auto flex items-center gap-1.5 font-semibold text-(--destructive)"
            >
                <CircleAlert size={14} />
                Not saved
            </span>
        );
    }
    return (
        <span className="ml-auto text-(--muted-foreground)">
            {status === "saving" ? "Saving…" : "Saved"}
        </span>
    );
}

"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { ExistingNote } from "./existing-note";
import { noteIdFromPath } from "./note-path";
import { NoteEditor } from "./note-editor";
import { useNotes } from "./notes-context";

/**
 * Shows the editor for the current URL: a new draft on /notes, a stored
 * note on /notes/{id}. It sits in the layout, not in the pages, so the
 * draft that just created a note keeps its focus and caret while the URL
 * changes to that note's address (S07-D).
 */
export function EditorHost() {
    const router = useRouter();
    const pathname = usePathname();
    const { tree, draftKey, draftParentId } = useNotes();
    // A draft started inside a note that has since been deleted goes to
    // the top level instead.
    const parentId =
        draftParentId !== null && tree?.some((n) => n.id === draftParentId)
            ? draftParentId
            : null;
    const pathId = noteIdFromPath(pathname);

    // The draft editor and the note it has created, if any. `epoch` gives a
    // released draft a fresh editor.
    const [draft, setDraft] = useState({
        key: draftKey,
        epoch: 0,
        id: null as string | null,
    });
    const [prevPathname, setPrevPathname] = useState(pathname);

    // "New note" starts a fresh draft; leaving the draft's note (another
    // note, back/forward) releases it, so returning loads the stored copy.
    let current = draft;
    if (draft.key !== draftKey) current = { key: draftKey, epoch: 0, id: null };
    else if (
        pathname !== prevPathname &&
        draft.id !== null &&
        pathId !== draft.id
    ) {
        current = { ...draft, epoch: draft.epoch + 1, id: null };
    }
    if (current !== draft) setDraft(current);
    if (pathname !== prevPathname) setPrevPathname(pathname);

    if (pathId === null || pathId === current.id) {
        return (
            <NoteEditor
                key={`draft-${current.key}-${current.epoch}`}
                note={null}
                parentId={parentId}
                onCreated={(id) => {
                    setDraft({ ...current, id });
                    router.replace(`/notes/${encodeURIComponent(id)}`, {
                        scroll: false,
                    });
                }}
            />
        );
    }
    return <ExistingNote key={pathId} id={pathId} />;
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { getNote, type DataResult, type Note } from "@/lib/data/notes";
import {
    clearUnsaved,
    readUnsaved,
    type UnsavedNote,
} from "@/lib/unsaved-notes";

import { NoteEditor } from "./note-editor";

/**
 * Loads one note into the editor, with the copy kept from a failed save
 * if it differs from the stored note (S08-E1).
 */
export function ExistingNote({ id }: { id: string }) {
    const [result, setResult] = useState<{
        id: string;
        result: DataResult<Note>;
        restored: UnsavedNote | null;
    } | null>(null);

    useEffect(() => {
        let current = true;
        getNote(id).then((loaded) => {
            if (!current) return;
            let restored = loaded.ok ? readUnsaved(id) : null;
            if (
                restored &&
                loaded.ok &&
                restored.title === loaded.data.title &&
                restored.content === loaded.data.content
            ) {
                // Saved after all (e.g. by the editor that kept it).
                clearUnsaved(id);
                restored = null;
            }
            setResult({ id, result: loaded, restored });
        });
        return () => {
            current = false;
        };
    }, [id]);

    // Nothing until this id has loaded (no flash of the previous note).
    if (result?.id !== id) return null;
    if (result.result.ok) {
        return (
            <NoteEditor
                key={id}
                note={result.result.data}
                restored={result.restored}
            />
        );
    }
    return (
        <div className="mx-auto max-w-[720px] px-12 pt-20 text-center text-(--muted-foreground) max-md:px-5">
            <p>
                {result.result.code === "not_found"
                    ? "This note doesn’t exist."
                    : "Couldn’t load this note. Reload to try again."}
            </p>
            <Link
                href="/notes"
                className="mt-2 inline-block text-(--accent) underline underline-offset-[3px]"
            >
                Go to notes
            </Link>
        </div>
    );
}

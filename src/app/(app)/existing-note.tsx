"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { getNote, type DataResult, type Note } from "@/lib/data/notes";

import { NoteEditor } from "./note-editor";

/** Loads one note into the editor. The full S08 header comes later. */
export function ExistingNote({ id }: { id: string }) {
    const [result, setResult] = useState<{
        id: string;
        result: DataResult<Note>;
    } | null>(null);

    useEffect(() => {
        let current = true;
        getNote(id).then((loaded) => {
            if (current) setResult({ id, result: loaded });
        });
        return () => {
            current = false;
        };
    }, [id]);

    // Nothing until this id has loaded (no flash of the previous note).
    if (result?.id !== id) return null;
    if (result.result.ok) {
        return <NoteEditor key={id} note={result.result.data} />;
    }
    return (
        <div className="mx-auto max-w-[720px] px-12 pt-20 text-center text-(--muted-foreground)">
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

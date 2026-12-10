"use client";

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { useEffect, useRef } from "react";

// Plain Markdown source editing (Q1). Syntax colours and the Preview toggle
// come with S08. Tab is left to the browser so keyboard users can move on.
const theme = EditorView.theme({
    "&": { fontSize: "16px", color: "var(--foreground)" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { fontFamily: "inherit", lineHeight: "1.75" },
    ".cm-content": {
        minHeight: "240px",
        padding: "0",
        caretColor: "var(--accent)",
    },
    ".cm-line": { padding: "0" },
    ".cm-cursor, .cm-dropCursor": {
        borderLeft: "2px solid var(--accent)",
    },
    ".cm-placeholder": { color: "var(--muted-foreground)", opacity: "0.7" },
});

export function MarkdownEditor({
    initialValue,
    onChange,
}: {
    initialValue: string;
    onChange: (value: string) => void;
}) {
    const hostRef = useRef<HTMLDivElement>(null);
    // If the effect re-runs (React may remount effects, e.g. in StrictMode),
    // the rebuilt view starts from the last text, not the initial one.
    const docRef = useRef(initialValue);
    const onChangeRef = useRef(onChange);
    useEffect(() => {
        onChangeRef.current = onChange;
    });

    useEffect(() => {
        const view = new EditorView({
            parent: hostRef.current!,
            state: EditorState.create({
                doc: docRef.current,
                extensions: [
                    history(),
                    keymap.of([...defaultKeymap, ...historyKeymap]),
                    markdown(),
                    EditorView.lineWrapping,
                    EditorView.contentAttributes.of({
                        "aria-label": "Note body",
                    }),
                    placeholder("Start writing in Markdown…"),
                    theme,
                    EditorView.updateListener.of((update) => {
                        if (update.docChanged) {
                            docRef.current = update.state.doc.toString();
                            onChangeRef.current(docRef.current);
                        }
                    }),
                ],
            }),
        });
        return () => view.destroy();
    }, []);

    return <div ref={hostRef} />;
}

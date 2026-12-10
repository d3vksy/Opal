"use client";

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import {
    Decoration,
    EditorView,
    MatchDecorator,
    ViewPlugin,
    keymap,
    placeholder,
    type DecorationSet,
    type ViewUpdate,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { useEffect, useRef } from "react";

// Markdown source editing (Q1): the text stays as typed, with the syntax
// symbols muted and headings sized. Tab is left to the browser so keyboard
// users can move on.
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
    ".cm-done-task": {
        color: "var(--muted-foreground)",
        textDecoration: "line-through",
    },
});

const markdownStyle = HighlightStyle.define([
    // #, -, >, *, `, [ ] and other Markdown symbols.
    {
        tag: [tags.processingInstruction, tags.atom],
        color: "var(--muted-foreground)",
        opacity: "0.8",
    },
    { tag: tags.heading1, fontSize: "24px", fontWeight: "700" },
    { tag: tags.heading2, fontSize: "20px", fontWeight: "700" },
    {
        tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6],
        fontWeight: "700",
    },
    { tag: tags.strong, fontWeight: "700" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strikethrough, textDecoration: "line-through" },
    { tag: tags.link, color: "var(--accent)" },
    { tag: tags.url, color: "var(--muted-foreground)" },
    { tag: tags.monospace, fontFamily: "var(--font-mono)", fontSize: "0.9em" },
]);

// Text of a checked task ("- [x] Done") is muted and struck through.
const doneTasks = new MatchDecorator({
    regexp: /^(\s*(?:[-*+]|\d+[.)]) \[[xX]\] )(.+)$/gm,
    decorate: (add, from, to, match) =>
        add(
            from + match[1].length,
            to,
            Decoration.mark({ class: "cm-done-task" }),
        ),
});

const doneTaskPlugin = ViewPlugin.fromClass(
    class {
        decorations: DecorationSet;
        constructor(view: EditorView) {
            this.decorations = doneTasks.createDeco(view);
        }
        update(update: ViewUpdate) {
            this.decorations = doneTasks.updateDeco(update, this.decorations);
        }
    },
    { decorations: (plugin) => plugin.decorations },
);

export function MarkdownEditor({
    initialValue,
    onChange,
    hidden = false,
}: {
    initialValue: string;
    onChange: (value: string) => void;
    /** Hidden (not unmounted) during Preview, so text and undo stay put. */
    hidden?: boolean;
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
                    markdown({ base: markdownLanguage }),
                    syntaxHighlighting(markdownStyle),
                    doneTaskPlugin,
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

    return <div ref={hostRef} hidden={hidden} />;
}

// Export all notes (S16) as Markdown files in folders that follow the tree.
// O11 (provisional): a note with notes inside becomes a folder named after
// it, holding its own text as a .md file of the same name.

export type ExportNote = {
    id: string;
    parentId: string | null;
    title: string;
    content: string;
    sortKey: string;
};

export type ExportFile = { path: string; content: string };

const MAX_NAME = 100;

const EDGES = /^[\s.]+|[\s.]+$/g;
// Names Windows keeps for devices, with or without an extension.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/**
 * A title as a file or folder name that every OS accepts: no / \ : * ? "
 * < > | or control characters, no leading or trailing dots and spaces,
 * not a Windows device name (CON, NUL…: "_" is added), at most 100
 * characters; "Untitled" when nothing is left.
 */
export function safeFileName(title: string): string {
    const cleaned = title
        .normalize("NFC")
        .replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, "-")
        .replace(EDGES, "");
    const cut = [...cleaned].slice(0, MAX_NAME).join("").replace(EDGES, "");
    if (!cut) return "Untitled";
    return RESERVED.test(cut) ? `${cut}_` : cut;
}

/** `name`, or `name (2)`, `name (3)`… when a sibling has it (any case). */
function uniqueName(name: string, taken: Set<string>): string {
    let unique = name;
    for (let n = 2; taken.has(unique.toLowerCase()); n += 1) {
        unique = `${name} (${n})`;
    }
    taken.add(unique.toLowerCase());
    return unique;
}

/** Every note as a file, parents before the notes inside them. */
export function exportFiles(notes: readonly ExportNote[]): ExportFile[] {
    const children = new Map<string | null, ExportNote[]>();
    const ids = new Set(notes.map((note) => note.id));
    for (const note of notes) {
        // A note whose parent is missing goes to the top.
        const parentId =
            note.parentId !== null && ids.has(note.parentId)
                ? note.parentId
                : null;
        children.set(parentId, [...(children.get(parentId) ?? []), note]);
    }
    const files: ExportFile[] = [];
    const seen = new Set<string>();
    // One note into `folder`; `taken` holds the names used there.
    const place = (note: ExportNote, folder: string, taken: Set<string>) => {
        seen.add(note.id);
        const name = uniqueName(safeFileName(note.title), taken);
        // Notes inside not exported yet (a loop's way back doesn't count).
        const inside = (children.get(note.id) ?? []).some(
            (child) => !seen.has(child.id),
        );
        if (!inside) {
            files.push({ path: `${folder}${name}.md`, content: note.content });
            return;
        }
        const inner = `${folder}${name}/`;
        files.push({ path: `${inner}${name}.md`, content: note.content });
        // The folder's own .md has the name already.
        visit(note.id, inner, new Set([name.toLowerCase()]));
    };
    const visit = (
        parentId: string | null,
        folder: string,
        taken: Set<string>,
    ) => {
        const siblings = [...(children.get(parentId) ?? [])].sort((a, b) =>
            a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0,
        );
        for (const note of siblings) {
            if (!seen.has(note.id)) place(note, folder, taken);
        }
    };
    const top = new Set<string>();
    visit(null, "", top);
    // Notes whose parents loop back to them (bad data) reach no root: they
    // go to the top too, rather than out of the export.
    for (const note of notes) {
        if (!seen.has(note.id)) place(note, "", top);
    }
    return files;
}

/** opal-export-YYYY-MM-DD.zip, in local time. */
export function exportFileName(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `opal-export-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`;
}

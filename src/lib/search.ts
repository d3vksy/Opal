// Title search for the sidebar (S14), shared by the data layer and the
// sidebar, which runs it on the tree it already has. Titles only (MVP).

import type { TreeNode } from "./tree";

export type SearchNode = TreeNode & { title: string };

export type SearchResult = {
    id: string;
    /** The title as shown (NFC; "Untitled" when empty). */
    title: string;
    /** The titles of the notes above it, top first. */
    path: string[];
    /** Matched parts of `title`, as [start, end) offsets, sorted, merged. */
    ranges: [number, number][];
};

export const SEARCH_LIMIT = 50;

const displayTitle = (title: string) => (title || "Untitled").normalize("NFC");

/**
 * One character, case-folded the same way in titles and queries: lower
 * case, one sigma ("ς" is "σ" at a word's end), "İ" as "i".
 */
function fold(char: string): string {
    const lower = char.toLowerCase();
    return lower === "ς" ? "σ" : lower === "i\u0307" ? "i" : lower;
}

/**
 * `title` folded, with where each folded code unit's character starts
 * and ends in `title` (folding can change the length).
 */
function folded(title: string): {
    text: string;
    start: number[];
    end: number[];
} {
    let text = "";
    const start: number[] = [];
    const end: number[] = [];
    let i = 0;
    for (const char of title) {
        const lower = fold(char);
        text += lower;
        for (let k = 0; k < lower.length; k += 1) {
            start.push(i);
            end.push(i + char.length);
        }
        i += char.length;
    }
    return { text, start, end };
}

/** The query's words: NFC, folded, split on spaces, no repeats. */
export function searchTerms(query: string): string[] {
    const words = folded(query.normalize("NFC")).text.split(/\s+/);
    return [...new Set(words.filter(Boolean))];
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Widens each range to whole characters as shown (letter + its marks). */
function toGraphemes(
    title: string,
    ranges: [number, number][],
): [number, number][] {
    // Only marks, surrogate pairs and joiners make a character longer
    // than one code unit.
    if (!/[\p{M}\uD800-\uDFFF\u200D]/u.test(title)) return ranges;
    const bounds = [...graphemes.segment(title)].map((s) => s.index);
    bounds.push(title.length);
    return ranges.map(([from, to]) => [
        bounds.findLast((b) => b <= from)!,
        bounds.find((b) => b >= to)!,
    ]);
}

// The last character (code point) is a letter, mark or digit.
const endsInWord = /[\p{L}\p{M}\p{N}]$/u;

type Match = { ranges: [number, number][]; rank: number };

/**
 * Whether `title` has every term, and where. Rank 0: it starts with the
 * query; 1: every term starts a word; 2: any other match.
 */
export function matchTitle(title: string, terms: string[]): Match | null {
    if (terms.length === 0) return null;
    const { text, start, end } = folded(title);
    const found: [number, number][] = [];
    let allAtWord = true;
    for (const term of terms) {
        let atWord = false;
        let any = false;
        for (
            let from = text.indexOf(term);
            from !== -1;
            from = text.indexOf(term, from + 1)
        ) {
            any = true;
            if (!endsInWord.test(text.slice(Math.max(0, from - 2), from))) {
                atWord = true;
            }
            found.push([start[from], end[from + term.length - 1]]);
        }
        if (!any) return null;
        if (!atWord) allAtWord = false;
    }
    found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const snapped = toGraphemes(title, found);
    const ranges: [number, number][] = [];
    for (const [from, to] of snapped) {
        const last = ranges[ranges.length - 1];
        if (last && from <= last[1]) last[1] = Math.max(last[1], to);
        else ranges.push([from, to]);
    }
    const rank = text.startsWith(terms.join(" ")) ? 0 : allAtWord ? 1 : 2;
    return { ranges, rank };
}

/**
 * The notes whose titles match `query`: starting with it first, then
 * matching at word starts, then the rest; tree order (depth first) within
 * each. At most `SEARCH_LIMIT`.
 */
export function searchTitles(
    notes: readonly SearchNode[],
    query: string,
): SearchResult[] {
    const terms = searchTerms(query);
    if (terms.length === 0) return [];
    const children = new Map<string | null, SearchNode[]>();
    for (const note of notes) {
        const siblings = children.get(note.parentId);
        if (siblings) siblings.push(note);
        else children.set(note.parentId, [note]);
    }
    for (const siblings of children.values()) {
        siblings.sort((a, b) =>
            a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0,
        );
    }
    const ranked: { rank: number; result: SearchResult }[] = [];
    const seen = new Set<string>();
    const visit = (parentId: string | null, path: string[]) => {
        for (const note of children.get(parentId) ?? []) {
            if (seen.has(note.id)) continue;
            seen.add(note.id);
            const title = displayTitle(note.title);
            const match = matchTitle(title, terms);
            if (match) {
                ranked.push({
                    rank: match.rank,
                    result: { id: note.id, title, path, ranges: match.ranges },
                });
            }
            visit(note.id, [...path, title]);
        }
    };
    visit(null, []);
    // A stable sort keeps the tree order within a rank.
    return ranked
        .sort((a, b) => a.rank - b.rank)
        .slice(0, SEARCH_LIMIT)
        .map(({ result }) => result);
}

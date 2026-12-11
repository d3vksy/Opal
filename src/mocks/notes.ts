// Mock note store for the frontend-first phase. Only src/lib/data reads this
// file. Notes live in this browser's localStorage, so they survive a reload;
// the real store will be the database.
//
// Dev toggles, read once per page load from the URL:
//   ?mock=seed   replace the stored notes with the mockup's sample tree
//   ?mock=empty  delete every stored note (back to the S07 first-run state)
//   ?mock=savefail  make every note save fail in this tab (S08-E1)
//   ?mock=saveok    turn that off again
//   ?mock=publicoff / publicon  public pages off / on again (S11, kept in
//                   this browser like the S16 switch; src/mocks/account.ts)
//   ?mock=visitor / owner  signed out / in again (S01, kept in this
//                   browser like Log out; src/mocks/account.ts)
// Several can be combined: ?mock=seed,savefail

import { withSlugs } from "@/lib/public-path";
import type { SlugHistoryEntry } from "@/lib/slug-history";

export type MockNote = {
    id: string;
    parentId: string | null;
    title: string;
    content: string;
    sortKey: string;
    /** When the note was pinned, or null when it isn't. */
    pinnedAt: string | null;
    /** Publishes this note and the notes inside it (spec 5.1). */
    isShareRoot: boolean;
    /** Hides this note and the notes inside it from a published branch. */
    shareExcluded: boolean;
    /** URL segment, unique among siblings (S01). */
    slug: string | null;
    /** URL segment of a share root, unique among share roots (S01). */
    shareSlug: string | null;
    updatedAt: string;
};

const STORAGE_KEY = "opal:mock-notes";
const SAVE_FAIL_KEY = "opal:mock-savefail";
const HISTORY_KEY = "opal:mock-slug-history";

/** Simulated network latency, so the "Saving…" state is visible. */
export const mockNotesLatencyMs = 300;

const SEED_TIME = "2026-12-08T02:49:00.000Z";

// The populated tree from the main-app mockup (app.html, object N): Opal
// and Postgres are shared, Drafts is hidden from Opal's public pages.
const seedNotes: MockNote[] = [
    ["projects", null, "Projects", "", "c"],
    [
        "opal",
        "projects",
        "Opal",
        "A note app where you share a whole branch.\n\nWrite fast, keep notes in a tree, and publish a parent to host everything inside it.",
        "c",
    ],
    [
        "roadmap",
        "opal",
        "Roadmap",
        "## MVP\n- [x] GitHub login\n- [ ] Tree drag and drop\n- [ ] Share a branch\n\n## Later\n- Images (R2)\n- Backlinks",
        "c",
    ],
    ["model", "opal", "Data model", "", "n"],
    [
        "drafts",
        "opal",
        "Drafts",
        "Rough notes that aren’t ready to share.",
        "u",
    ],
    [
        "outline",
        "drafts",
        "Old outline",
        "First pass at the sidebar structure.",
        "n",
    ],
    [
        "ideas",
        "projects",
        "Side ideas",
        "- Weekly digest of edited notes\n- Import from a GitHub repo of `.md` files",
        "n",
    ],
    ["study", null, "Study", "Things I’m learning, one branch per topic.", "n"],
    ["ts", "study", "TypeScript", "", "c"],
    ["tsg", "ts", "Generics", "", "n"],
    ["pg", "study", "Postgres", "", "n"],
    ["pgi", "pg", "Indexes", "", "n"],
    ["reading", null, "Reading list", "", "u"],
].map(([id, parentId, title, content, sortKey]) => ({
    id: id as string,
    parentId,
    title: title as string,
    content: content as string,
    sortKey: sortKey as string,
    pinnedAt: id === "reading" ? SEED_TIME : null,
    isShareRoot: id === "opal" || id === "pg",
    shareExcluded: id === "drafts",
    // Assigned when read (withSlugs), like notes stored before S01.
    slug: null,
    shareSlug: null,
    updatedAt: SEED_TIME,
}));

let toggleApplied = false;

function applyDevToggle() {
    if (toggleApplied) return;
    toggleApplied = true;
    const modes = (
        new URLSearchParams(window.location.search).get("mock") ?? ""
    ).split(",");
    if (modes.includes("seed") || modes.includes("empty")) {
        writeMockNotes(modes.includes("seed") ? seedNotes : []);
        window.localStorage.removeItem(HISTORY_KEY);
    }
    if (modes.includes("savefail")) {
        window.sessionStorage.setItem(SAVE_FAIL_KEY, "1");
    }
    if (modes.includes("saveok"))
        window.sessionStorage.removeItem(SAVE_FAIL_KEY);
}

/** Whether saves should fail (the ?mock=savefail switch). */
export function mockSaveFails(): boolean {
    try {
        applyDevToggle();
        return window.sessionStorage.getItem(SAVE_FAIL_KEY) === "1";
    } catch {
        // Session storage blocked: the switch is simply off.
        return false;
    }
}

type StoredNote = Omit<MockNote, "pinnedAt" | "slug" | "shareSlug"> & {
    pinnedAt?: string | null;
    pinned?: boolean;
    slug?: string | null;
    shareSlug?: string | null;
};

/** Reads every stored note. Throws if storage is unavailable. */
export function readMockNotes(): MockNote[] {
    applyDevToggle();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const notes = raw ? (JSON.parse(raw) as StoredNote[]) : [];
    // Notes stored before sharing existed (S07) have no share flags, and
    // before S09 pinning was a flag without a time.
    // Before S01 there were no stored slugs.
    return withSlugs(
        notes.map(({ pinned, ...note }) => ({
            ...note,
            pinnedAt: note.pinnedAt ?? (pinned ? note.updatedAt : null),
            isShareRoot: note.isShareRoot ?? false,
            shareExcluded: note.shareExcluded ?? false,
            slug: note.slug ?? null,
            shareSlug: note.shareSlug ?? null,
        })),
    );
}

/** Old public paths of notes (note_slug_history). Throws like the notes. */
export function readMockSlugHistory(): SlugHistoryEntry[] {
    applyDevToggle();
    const raw = window.localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as SlugHistoryEntry[]) : [];
}

export function writeMockSlugHistory(history: SlugHistoryEntry[]) {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

/** Deleting the account (S16): every note and old path goes. */
export function clearMockNotes() {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(HISTORY_KEY);
}

/** Replaces every stored note. Throws if storage is unavailable or full. */
export function writeMockNotes(notes: MockNote[]) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
}

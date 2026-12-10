// Mock note store for the frontend-first phase. Only src/lib/data reads this
// file. Notes live in this browser's localStorage, so they survive a reload;
// the real store will be the database.
//
// Dev toggles, read once per page load from the URL:
//   ?mock=seed   replace the stored notes with the mockup's sample tree
//   ?mock=empty  delete every stored note (back to the S07 first-run state)

export type MockNote = {
    id: string;
    parentId: string | null;
    title: string;
    content: string;
    sortKey: string;
    pinned: boolean;
    updatedAt: string;
};

const STORAGE_KEY = "opal:mock-notes";

/** Simulated network latency, so the "Saving…" state is visible. */
export const mockNotesLatencyMs = 300;

const SEED_TIME = "2026-12-08T02:49:00.000Z";

// The populated tree from the main-app mockup (app.html, object N).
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
    pinned: id === "reading",
    updatedAt: SEED_TIME,
}));

let toggleApplied = false;

function applyDevToggle() {
    if (toggleApplied) return;
    toggleApplied = true;
    const mode = new URLSearchParams(window.location.search).get("mock");
    if (mode === "seed") writeMockNotes(seedNotes);
    if (mode === "empty") writeMockNotes([]);
}

/** Reads every stored note. Throws if storage is unavailable. */
export function readMockNotes(): MockNote[] {
    applyDevToggle();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as MockNote[]) : [];
}

/** Replaces every stored note. Throws if storage is unavailable or full. */
export function writeMockNotes(notes: MockNote[]) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
}

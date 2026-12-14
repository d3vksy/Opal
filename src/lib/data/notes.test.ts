// The notes and account data layer against a real Postgres (the test
// database from src/test/db-setup.ts). The session is stubbed: each test
// says who is signed in.
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { noteSlugHistory, notes as notesTable, user } from "@/db/schema";
import { withSlugs } from "@/lib/public-path";

import type { Owner } from "./session";

const session = vi.hoisted(() => ({
    owner: null as Owner | null,
    ended: 0,
}));
vi.mock("./session", () => ({
    requireOwner: async () => {
        if (!session.owner) throw new Error("Not signed in");
        return session.owner;
    },
    getSessionUser: async () =>
        session.owner && {
            id: session.owner.id,
            username: session.owner.username,
        },
    endSession: async () => {
        session.ended += 1;
    },
    refreshSession: async () => {},
}));
// Cache tags the actions revalidate (the public pages' cache).
const revalidated = vi.hoisted(() => [] as string[]);
vi.mock("next/cache", () => ({
    revalidateTag: (tag: string) => void revalidated.push(tag),
}));
vi.mock("@/lib/auth-client", () => ({
    authClient: { signOut: async () => ({ data: { success: true } }) },
}));

import * as account from "./account";
import * as notes from "./notes";
import { findPublicPage } from "./public-pages";

function memoryStorage() {
    const items = new Map<string, string>();
    return {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
        get length() {
            return items.size;
        },
        key: (index: number) => [...items.keys()][index] ?? null,
    };
}

const me: Owner = { id: "user-me", username: "d3vksy" };
const someone: Owner = { id: "user-someone", username: "someone" };

// Readable names for the seed notes' ids.
const names = [
    "projects",
    "opal",
    "roadmap",
    "model",
    "drafts",
    "outline",
    "ideas",
    "study",
    "ts",
    "tsg",
    "pg",
    "pgi",
    "reading",
] as const;
type Name = (typeof names)[number];
const N = Object.fromEntries(
    names.map((name, i) => [
        name,
        `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    ]),
) as Record<Name, string>;
const nameOf = new Map(Object.entries(N).map(([name, id]) => [id, name]));

const SEED_TIME = "2026-12-08T02:49:00.000Z";

// The populated tree from the main-app mockup: Opal and Postgres are
// shared, Drafts is hidden from Opal's public pages.
const seedTree: [Name, Name | null, string, string, string][] = [
    ["projects", null, "Projects", "", "c"],
    ["opal", "projects", "Opal", "A note app.", "c"],
    ["roadmap", "opal", "Roadmap", "## MVP", "c"],
    ["model", "opal", "Data model", "", "n"],
    ["drafts", "opal", "Drafts", "Rough notes.", "u"],
    ["outline", "drafts", "Old outline", "First pass.", "n"],
    ["ideas", "projects", "Side ideas", "", "n"],
    ["study", null, "Study", "", "n"],
    ["ts", "study", "TypeScript", "", "c"],
    ["tsg", "ts", "Generics", "", "n"],
    ["pg", "study", "Postgres", "", "n"],
    ["pgi", "pg", "Indexes", "", "n"],
    ["reading", null, "Reading list", "", "u"],
];

async function addUser(owner: Owner) {
    await db.insert(user).values({
        id: owner.id,
        name: owner.username,
        email: `${owner.username}@example.test`,
        githubLogin: owner.username,
        username: owner.username,
    });
}

async function seed(owner: Owner = me) {
    const tree = withSlugs(
        seedTree.map(([name, parent, title, , sortKey]) => ({
            id: N[name],
            parentId: parent && N[parent],
            title,
            sortKey,
            isShareRoot: name === "opal" || name === "pg",
            shareExcluded: name === "drafts",
            slug: null,
            shareSlug: null,
        })),
    );
    await db.insert(notesTable).values(
        tree.map((note, i) => ({
            ...note,
            ownerId: owner.id,
            slug: note.slug!,
            content: seedTree[i][3],
            pinnedAt: note.id === N.reading ? new Date(SEED_TIME) : null,
            updatedAt: new Date(SEED_TIME),
        })),
    );
}

async function history() {
    const rows = await db
        .select({ noteId: noteSlugHistory.noteId, path: noteSlugHistory.path })
        .from(noteSlugHistory);
    return rows.map((e) => ({ note: nameOf.get(e.noteId), path: e.path }));
}

async function flags() {
    const tree = await notes.getNoteTree();
    if (!tree.ok) throw new Error("load failed");
    return (name: Name) => {
        const item = tree.data.find((n) => n.id === N[name])!;
        return [item.isShareRoot, item.shareExcluded];
    };
}

const missing = { ok: false, code: "not_found" } as const;

beforeEach(async () => {
    revalidated.length = 0;
    vi.stubGlobal("window", {
        localStorage: memoryStorage(),
        sessionStorage: memoryStorage(),
    });
    await db.execute(sql`truncate table "user" cascade`);
    await addUser(me);
    await addUser(someone);
    session.owner = me;
    session.ended = 0;
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe("notes", () => {
    it("starts empty", async () => {
        expect(await notes.getNoteTree()).toEqual({ ok: true, data: [] });
    });

    it("puts each new root note at the top of the tree", async () => {
        await notes.createNote({ title: "First" });
        await notes.createNote({ title: "Second" });
        const tree = await notes.getNoteTree();
        expect(tree.ok && tree.data.map((n) => n.title)).toEqual([
            "Second",
            "First",
        ]);
    });

    it("saves changes and reads them back", async () => {
        const created = await notes.createNote({ title: "Draft" });
        if (!created.ok) throw new Error("create failed");
        const { id } = created.data;
        const saved = await notes.updateNote({ id, content: "# Hello" });
        expect(saved.ok && saved.data.content).toBe("# Hello");
        const note = await notes.getNote(id);
        expect(note.ok && [note.data.title, note.data.content]).toEqual([
            "Draft",
            "# Hello",
        ]);
    });

    it("won't create a note inside a missing parent", async () => {
        expect(
            await notes.createNote({ title: "Lost", parentId: N.opal }),
        ).toEqual(missing);
        expect(
            await notes.createNote({ title: "Lost", parentId: "not-an-id" }),
        ).toEqual(missing);
    });

    it("reports a missing note as not_found", async () => {
        expect(await notes.getNote(N.opal)).toEqual(missing);
        expect(await notes.updateNote({ id: N.opal, title: "x" })).toEqual(
            missing,
        );
        expect(await notes.updateNote({ id: N.opal, content: "x" })).toEqual(
            missing,
        );
    });

    it("reports a signed-out request as unavailable", async () => {
        session.owner = null;
        expect(await notes.getNoteTree()).toEqual({
            ok: false,
            code: "unavailable",
        });
    });

    it("refuses a malformed sort key", async () => {
        await seed();
        expect(
            await notes.moveNote({
                id: N.ideas,
                parentId: null,
                sortKey: "N!",
            }),
        ).toEqual(missing);
    });
});

describe("owners (U4)", () => {
    it("finds nothing of another owner's notes, and changes nothing", async () => {
        await seed(someone);
        const tries = [
            notes.getNote(N.opal),
            notes.updateNote({ id: N.opal, title: "Mine", content: "x" }),
            notes.createNote({ title: "In", parentId: N.opal }),
            notes.moveNote({ id: N.ideas, parentId: null, sortKey: "n" }),
            notes.deleteNote({ id: N.projects }),
            notes.setPinned({ id: N.opal, pinned: true }),
            notes.publishNote({ id: N.ideas }),
            notes.unpublishNote({ id: N.opal }),
            notes.setNoteHidden({ id: N.roadmap, hidden: true }),
        ];
        for (const result of await Promise.all(tries)) {
            expect(result).toEqual(missing);
        }
        expect(await notes.getNoteTree()).toEqual({ ok: true, data: [] });
        session.owner = someone;
        const theirs = await notes.getNote(N.opal);
        expect(theirs.ok && [theirs.data.title, theirs.data.content]).toEqual([
            "Opal",
            "A note app.",
        ]);
    });

    it("won't put a note under another owner's note", async () => {
        await seed(someone);
        const mine = await notes.createNote({ title: "Mine" });
        if (!mine.ok) throw new Error();
        expect(
            await notes.moveNote({
                id: mine.data.id,
                parentId: N.opal,
                sortKey: "n",
            }),
        ).toEqual(missing);
    });
});

describe("tree changes", () => {
    // parent > child > grandchild, plus a separate root `other`.
    async function family() {
        const make = async (title: string, parentId: string | null = null) => {
            const result = await notes.createNote({ title, parentId });
            if (!result.ok) throw new Error("create failed");
            return result.data.id;
        };
        const parent = await make("Parent");
        const child = await make("Child", parent);
        const grandchild = await make("Grandchild", child);
        const other = await make("Other");
        return { parent, child, grandchild, other };
    }

    it("moves a note with everything inside it", async () => {
        const { parent, child, grandchild, other } = await family();
        const moved = await notes.moveNote({
            id: child,
            parentId: other,
            sortKey: "n",
        });
        expect(moved.ok && moved.data.note.parentId).toBe(other);
        const note = await notes.getNote(grandchild);
        expect(note.ok && note.data.parentId).toBe(child);
        const left = await notes.getNoteTree();
        expect(
            left.ok && left.data.filter((n) => n.parentId === parent),
        ).toEqual([]);
    });

    it("refuses to move a note inside itself (U3)", async () => {
        const { parent, grandchild } = await family();
        for (const target of [parent, grandchild]) {
            expect(
                await notes.moveNote({
                    id: parent,
                    parentId: target,
                    sortKey: "n",
                }),
            ).toEqual({ ok: false, code: "cycle" });
        }
    });

    it("reports a missing note or parent as not_found", async () => {
        const { parent } = await family();
        expect(
            await notes.moveNote({ id: N.opal, parentId: null, sortKey: "n" }),
        ).toEqual(missing);
        expect(
            await notes.moveNote({
                id: parent,
                parentId: N.opal,
                sortKey: "n",
            }),
        ).toEqual(missing);
        expect(await notes.deleteNote({ id: N.opal })).toEqual(missing);
    });

    it("deletes a note with everything inside it (U8)", async () => {
        const { parent, child, grandchild, other } = await family();
        const result = await notes.deleteNote({ id: parent });
        expect(result.ok && [...result.data.deletedIds].sort()).toEqual(
            [parent, child, grandchild].sort(),
        );
        const tree = await notes.getNoteTree();
        expect(tree.ok && tree.data.map((n) => n.id)).toEqual([other]);
    });

    it("pins and unpins a note, keeping when it was pinned", async () => {
        const { child } = await family();
        const pinned = await notes.setPinned({ id: child, pinned: true });
        if (!pinned.ok) throw new Error("pin failed");
        expect(pinned.data.pinnedAt).not.toBeNull();
        const again = await notes.setPinned({ id: child, pinned: true });
        expect(again.ok && again.data.pinnedAt).toBe(pinned.data.pinnedAt);
        const unpinned = await notes.setPinned({ id: child, pinned: false });
        expect(unpinned.ok && unpinned.data.pinnedAt).toBeNull();
    });

    it("keeps a slug through a reorder, and gets a new one on rename", async () => {
        await seed();
        const chapter = await notes.createNote({
            parentId: N.opal,
            title: "Chapter 2",
        });
        if (!chapter.ok) throw new Error();
        const { id } = chapter.data;
        await notes.moveNote({ id, parentId: N.opal, sortKey: "zz" });
        await notes.updateNote({ id, title: "Chapter 3" });
        const tree = await notes.getNoteTree();
        expect(tree.ok && tree.data.find((n) => n.id === id)?.slug).toBe(
            "chapter-3",
        );
    });

    it("gives a renamed note the slug its sibling just gave up", async () => {
        const a = await notes.createNote({ title: "A" });
        const b = await notes.createNote({ title: "A 2" });
        if (!a.ok || !b.ok) throw new Error();
        await notes.updateNote({ id: b.data.id, title: "B" });
        const renamed = await notes.updateNote({ id: a.data.id, title: "A 2" });
        expect(renamed.ok && renamed.data.slug).toBe("a-2");
    });
});

describe("sharing (S11)", () => {
    it("publishes a private note and unpublishes it again", async () => {
        await seed();
        const published = await notes.publishNote({ id: N.ideas });
        expect(published.ok && published.data.note.isShareRoot).toBe(true);
        const unpublished = await notes.unpublishNote({ id: N.ideas });
        expect(unpublished.ok && unpublished.data.isShareRoot).toBe(false);
    });

    it("won't publish a note inside a published branch", async () => {
        await seed();
        for (const id of [N.roadmap, N.drafts, N.outline]) {
            expect(await notes.publishNote({ id })).toEqual({
                ok: false,
                code: "share_conflict",
            });
        }
    });

    it("hides a public note and shows it again, but not one hidden above it", async () => {
        await seed();
        const hidden = await notes.setNoteHidden({
            id: N.roadmap,
            hidden: true,
        });
        expect(hidden.ok && hidden.data.note.shareExcluded).toBe(true);
        const shown = await notes.setNoteHidden({
            id: N.roadmap,
            hidden: false,
        });
        expect(shown.ok && shown.data.note.shareExcluded).toBe(false);
        expect(
            await notes.setNoteHidden({ id: N.outline, hidden: false }),
        ).toEqual({ ok: false, code: "share_conflict" });
        expect(await notes.unpublishNote({ id: N.roadmap })).toEqual({
            ok: false,
            code: "share_conflict",
        });
    });

    it("lets an unpublished note keep its share slug for another to use", async () => {
        await seed();
        await notes.unpublishNote({ id: N.opal });
        const other = await notes.createNote({ title: "Opal" });
        if (!other.ok) throw new Error();
        const published = await notes.publishNote({ id: other.data.id });
        expect(published.ok && published.data.note.shareSlug).toBe("opal");
    });
});

describe("merging share roots (S11)", () => {
    it("merges one share root inside into the published note", async () => {
        await seed();
        const result = await notes.publishNote({ id: N.projects });
        expect(result.ok && result.data.releasedRootIds).toEqual([N.opal]);
        const of = await flags();
        expect(of("projects")).toEqual([true, false]);
        expect(of("opal")).toEqual([false, false]);
        // Old paths of the root and the public notes inside it.
        expect(await history()).toEqual(
            expect.arrayContaining([
                { note: "opal", path: "opal" },
                { note: "roadmap", path: "opal/roadmap" },
            ]),
        );
    });

    it("merges several share roots, and undo restores them all", async () => {
        await seed();
        // Study (with the Postgres share root) goes inside Projects first.
        await notes.moveNote({
            id: N.study,
            parentId: N.projects,
            sortKey: "z",
        });
        const result = await notes.publishNote({ id: N.projects });
        expect(result.ok && [...result.data.releasedRootIds].sort()).toEqual(
            [N.opal, N.pg].sort(),
        );
        expect(await history()).toEqual(
            expect.arrayContaining([
                { note: "opal", path: "opal" },
                { note: "pg", path: "postgres" },
            ]),
        );
        await notes.unpublishNote({
            id: N.projects,
            restoreRootIds: [N.opal, N.pg],
        });
        const of = await flags();
        expect([of("projects"), of("opal"), of("pg")]).toEqual([
            [false, false],
            [true, false],
            [true, false],
        ]);
        expect(await history()).toEqual([]);
    });

    it("merges share roots moved into a published branch, and undo restores them", async () => {
        await seed();
        const moved = await notes.moveNote({
            id: N.pg,
            parentId: N.roadmap,
            sortKey: "z",
        });
        expect(moved.ok && moved.data.releasedRootIds).toEqual([N.pg]);
        expect((await flags())("pg")).toEqual([false, false]);
        expect(await history()).toEqual(
            expect.arrayContaining([
                { note: "pg", path: "postgres" },
                { note: "pgi", path: "postgres/indexes" },
            ]),
        );
        await notes.moveNote({
            id: N.pg,
            parentId: N.study,
            sortKey: "n",
            restoreRootIds: [N.pg],
        });
        expect((await flags())("pg")).toEqual([true, false]);
        expect(await history()).toEqual([]);
    });

    it("keeps a share root inside a hidden note out of a merge, until it is shown", async () => {
        await seed();
        await notes.unpublishNote({ id: N.opal });
        await notes.publishNote({ id: N.outline });
        const published = await notes.publishNote({ id: N.opal });
        expect(published.ok && published.data.releasedRootIds).toEqual([]);
        expect((await flags())("outline")).toEqual([true, false]);

        const shown = await notes.setNoteHidden({
            id: N.drafts,
            hidden: false,
        });
        expect(shown.ok && shown.data.releasedRootIds).toEqual([N.outline]);
        expect((await flags())("outline")).toEqual([false, false]);
        expect(await history()).toEqual([
            { note: "outline", path: "old-outline" },
        ]);

        await notes.setNoteHidden({
            id: N.drafts,
            hidden: true,
            restoreRootIds: [N.outline],
        });
        const of = await flags();
        expect([of("drafts"), of("outline")]).toEqual([
            [false, true],
            [true, false],
        ]);
        expect(await history()).toEqual([]);
    });

    it("gives a restored share root a free share slug", async () => {
        await seed();
        // Postgres (share slug "postgres") merges into Opal…
        await notes.moveNote({ id: N.pg, parentId: N.opal, sortKey: "z" });
        // …and another "Postgres" is published meanwhile.
        const other = await notes.createNote({ title: "Postgres" });
        if (!other.ok) throw new Error();
        await notes.publishNote({ id: other.data.id });
        await notes.moveNote({
            id: N.pg,
            parentId: N.study,
            sortKey: "n",
            restoreRootIds: [N.pg],
        });
        const tree = await notes.getNoteTree();
        if (!tree.ok) throw new Error();
        const slugs = tree.data
            .filter((n) => n.isShareRoot)
            .map((n) => n.shareSlug)
            .sort();
        expect(slugs).toEqual(["opal", "postgres", "postgres-2"]);
    });
});

describe("public pages (S01)", () => {
    // The page's outcome, in one shape for the assertions below.
    const page = async (path: string, username = "d3vksy") => {
        const target = await findPublicPage(username, path.split("/"));
        if (target.kind === "redirect") {
            const { username: to, path: toPath } = target;
            return {
                ok: true,
                data: { kind: "redirect", username: to, path: toPath },
            } as const;
        }
        const found = target.kind === "note" ? await target.resolve() : null;
        return found
            ? ({ ok: true, data: { kind: "note", ...found } } as const)
            : missing;
    };

    it("shows a public note with its branch in reading order", async () => {
        await seed();
        const result = await page("opal/roadmap");
        if (!result.ok || result.data.kind !== "note") throw new Error();
        expect(result.data.note).toMatchObject({
            id: N.roadmap,
            title: "Roadmap",
            content: "## MVP",
            path: "opal/roadmap",
        });
        // Drafts is hidden, so it and Old outline aren't listed.
        expect(result.data.tree.map((n) => `${n.depth}:${n.path}`)).toEqual([
            "0:opal",
            "1:opal/roadmap",
            "1:opal/data-model",
        ]);
        // Anyone may read it, signed in or not.
        session.owner = null;
        expect((await page("opal")).ok).toBe(true);
    });

    it("finds nothing hidden, private, unknown, or with public pages off", async () => {
        await seed();
        expect(await page("opal/drafts")).toEqual(missing);
        expect(await page("projects")).toEqual(missing);
        expect(await page("opal", "nobody")).toEqual(missing);
        expect(await page("opal", "someone")).toEqual(missing);
        await account.setPublicEnabled({ enabled: false });
        expect(await page("opal")).toEqual(missing);
        await account.setPublicEnabled({ enabled: true });
        expect((await page("opal")).ok).toBe(true);
    });

    it("marks the owner's cached public pages out of date on each change", async () => {
        const created = await notes.createNote({ title: "Draft" });
        if (!created.ok) throw new Error("create failed");
        await notes.updateNote({ id: created.data.id, content: "x" });
        await notes.publishNote({ id: created.data.id });
        expect(await account.setPublicEnabled({ enabled: false })).toEqual({
            ok: true,
            data: { enabled: false },
        });
        expect(revalidated).toEqual(Array(4).fill("public-pages:d3vksy"));
        // A failed change revalidates nothing.
        await notes.updateNote({ id: N.opal, content: "x" });
        expect(revalidated).toHaveLength(4);
    });

    it("redirects the old path of a renamed note, and the notes inside it", async () => {
        await seed();
        await notes.updateNote({ id: N.pg, title: "PostgreSQL" });
        expect(await page("postgres/indexes")).toEqual({
            ok: true,
            data: {
                kind: "redirect",
                username: "d3vksy",
                path: "postgresql/indexes",
            },
        });
    });

    it("redirects an old path inside a merged share root", async () => {
        await seed();
        await notes.publishNote({ id: N.projects });
        expect(await page("opal/roadmap")).toEqual({
            ok: true,
            data: {
                kind: "redirect",
                username: "d3vksy",
                path: "projects/opal/roadmap",
            },
        });
    });

    it("serves a merged root at its own path again after an undo", async () => {
        await seed();
        await notes.publishNote({ id: N.projects });
        await notes.updateNote({ id: N.roadmap, title: "Plan" });
        await notes.unpublishNote({
            id: N.projects,
            restoreRootIds: [N.opal],
        });
        const opal = await page("opal");
        expect(opal.ok && opal.data.kind === "note" && opal.data.note.id).toBe(
            N.opal,
        );
        expect(await page("opal/roadmap")).toEqual({
            ok: true,
            data: { kind: "redirect", username: "d3vksy", path: "opal/plan" },
        });
    });

    it("stops serving a deleted note (U8)", async () => {
        await seed();
        await notes.deleteNote({ id: N.roadmap });
        expect(await page("opal/roadmap")).toEqual(missing);
    });

    it("redirects a username in other letter case", async () => {
        await seed();
        expect(await page("opal", "D3vksy")).toEqual({
            ok: true,
            data: { kind: "redirect", username: "d3vksy", path: "opal" },
        });
    });

    it("keeps Hangul titles and numbers slugs that clash", async () => {
        const first = await notes.createNote({ title: "회의 노트" });
        const second = await notes.createNote({ title: "회의-노트" });
        expect(first.ok && first.data.slug).toBe("회의-노트");
        expect(second.ok && second.data.slug).toBe("회의-노트-2");
        if (!first.ok || !second.ok) throw new Error();
        await notes.publishNote({ id: first.data.id });
        const published = await notes.publishNote({ id: second.data.id });
        expect(published.ok && published.data.note.shareSlug).toBe(
            "회의-노트-2",
        );
        const result = await page("회의-노트-2");
        expect(
            result.ok && result.data.kind === "note" && result.data.note.id,
        ).toBe(second.data.id);
    });
});

describe("settings (S16)", () => {
    it("lists published branches with their counts", async () => {
        await seed();
        expect(await notes.listPublishedRoots()).toEqual({
            ok: true,
            data: [
                {
                    id: N.opal,
                    title: "Opal",
                    path: "@d3vksy/opal",
                    publicCount: 2,
                    hiddenCount: 2,
                },
                {
                    id: N.pg,
                    title: "Postgres",
                    path: "@d3vksy/postgres",
                    publicCount: 1,
                    hiddenCount: 0,
                },
            ],
        });
    });

    it("shows the account", async () => {
        expect(await account.getAccount()).toEqual({
            ok: true,
            data: {
                username: "d3vksy",
                email: "d3vksy@example.test",
                githubUrl: "https://github.com/d3vksy",
                avatarUrl: null,
                publicPagesEnabled: true,
            },
        });
    });

    it("exports every note as a file in its tree folder", async () => {
        await seed();
        const result = await notes.exportNotes();
        if (!result.ok) throw new Error();
        expect(result.data.map((f) => f.path)).toContain(
            "Projects/Opal/Roadmap.md",
        );
        expect(result.data).toHaveLength(13);
    });

    it("drops unsaved copies on sign out", async () => {
        window.localStorage.setItem("opal:unsaved:x", "{}");
        window.localStorage.setItem("opal:theme", "dark");
        expect((await account.signOut()).ok).toBe(true);
        expect(window.localStorage.getItem("opal:unsaved:x")).toBeNull();
        expect(window.localStorage.getItem("opal:theme")).toBe("dark");
    });

    it("deletes the account only with its username (U10)", async () => {
        await seed();
        expect(
            await account.deleteAccount({ confirmUsername: "someone" }),
        ).toEqual({ ok: false, code: "mismatch" });
        expect(session.ended).toBe(0);
        window.localStorage.setItem("opal:unsaved:x", "{}");
        expect(
            await account.deleteAccount({ confirmUsername: "d3vksy" }),
        ).toEqual({ ok: true, data: null });
        expect(session.ended).toBe(1);
        expect(window.localStorage.getItem("opal:unsaved:x")).toBeNull();
        const left = await db.select({ id: user.id }).from(user);
        expect(left).toEqual([{ id: someone.id }]);
        expect(await db.select().from(notesTable)).toEqual([]);
    });
});

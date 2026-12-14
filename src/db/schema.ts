// Database tables (spec 4.1). user, session, account and verification are
// Better Auth's core tables with its default text ids; user adds the
// Opal fields. Property names are what Better Auth's Drizzle adapter reads.
import {
    boolean,
    foreignKey,
    index,
    pgTable,
    text,
    timestamp,
    unique,
    uuid,
} from "drizzle-orm/pg-core";

const createdAt = () =>
    timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
    timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date());

export const user = pgTable("user", {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    /** GitHub login, refreshed at every sign-in (shown as "Signed in as"). */
    githubLogin: text("github_login").notNull(),
    /** Chosen at onboarding (S06), null until then; can't be changed. */
    username: text("username").unique(),
    /** Off: every public page of this user returns 404 (S16-U). */
    publicEnabled: boolean("public_enabled").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
});

export const session = pgTable(
    "session",
    {
        id: text("id").primaryKey(),
        expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
        token: text("token").notNull().unique(),
        ipAddress: text("ip_address"),
        userAgent: text("user_agent"),
        userId: text("user_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
    "account",
    {
        id: text("id").primaryKey(),
        accountId: text("account_id").notNull(),
        providerId: text("provider_id").notNull(),
        userId: text("user_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        accessToken: text("access_token"),
        refreshToken: text("refresh_token"),
        idToken: text("id_token"),
        accessTokenExpiresAt: timestamp("access_token_expires_at", {
            withTimezone: true,
        }),
        refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
            withTimezone: true,
        }),
        scope: text("scope"),
        password: text("password"),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
    "verification",
    {
        id: text("id").primaryKey(),
        identifier: text("identifier").notNull(),
        value: text("value").notNull(),
        expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const notes = pgTable(
    "notes",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        ownerId: text("owner_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        /** Null = a root note. Deleting a note deletes the notes inside it. */
        parentId: uuid("parent_id"),
        title: text("title").notNull(),
        content: text("content").notNull().default(""),
        /** Order among siblings (lib/sort-key.ts). */
        sortKey: text("sort_key").notNull(),
        pinnedAt: timestamp("pinned_at", { withTimezone: true }),
        /** Publishes this note and the notes inside it (spec 5.1). */
        isShareRoot: boolean("is_share_root").notNull().default(false),
        /** Hides this note and the notes inside it from a published branch. */
        shareExcluded: boolean("share_excluded").notNull().default(false),
        /** URL segment, unique among siblings (lib/public-path.ts). */
        slug: text("slug").notNull(),
        /** First URL segment of a share root, unique among the owner's. */
        shareSlug: text("share_slug"),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        // A parent is always a note of the same owner.
        unique("notes_id_owner_key").on(t.id, t.ownerId),
        foreignKey({
            name: "notes_parent_fk",
            columns: [t.parentId, t.ownerId],
            foreignColumns: [t.id, t.ownerId],
        }).onDelete("cascade"),
        // Root notes (parent_id null) are siblings too. Migration 0001 makes
        // this deferrable and the share slug one an exclusion constraint
        // over current share roots only; Drizzle can't declare either.
        unique("notes_sibling_slug_key")
            .on(t.ownerId, t.parentId, t.slug)
            .nullsNotDistinct(),
        unique("notes_share_slug_key").on(t.ownerId, t.shareSlug),
        index("notes_tree_idx").on(t.ownerId, t.parentId, t.sortKey),
        index("notes_parent_id_idx").on(t.parentId),
    ],
);

/**
 * Public paths (after `@username/`) that notes have left, so old links
 * redirect (308) to where the note is now. The latest note to leave a path
 * owns it (lib/public-path.ts historyAfter).
 */
export const noteSlugHistory = pgTable(
    "note_slug_history",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        ownerId: text("owner_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        noteId: uuid("note_id").notNull(),
        path: text("path").notNull(),
        createdAt: createdAt(),
    },
    (t) => [
        foreignKey({
            name: "note_slug_history_note_fk",
            columns: [t.noteId, t.ownerId],
            foreignColumns: [notes.id, notes.ownerId],
        }).onDelete("cascade"),
        unique("note_slug_history_path_key").on(t.ownerId, t.path),
        index("note_slug_history_note_id_idx").on(t.noteId),
    ],
);

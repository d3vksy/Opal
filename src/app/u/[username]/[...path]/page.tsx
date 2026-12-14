import { Pencil } from "lucide-react";
import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import {
    findPublicPage,
    publicPagesTag,
    type PublicNotePage,
} from "@/lib/data/public-pages";
import { getSessionUser } from "@/lib/data/session";
import { markdownExcerpt } from "@/lib/markdown";
import { decodeSegment } from "@/lib/public-path";

import { focusRing, href } from "./links";
import { PublicNote } from "./public-note";

// Served publicly as /@{username}/{path...} via the rewrite in next.config.ts.
// Direct /u/... requests are blocked in src/proxy.ts, which also answers old
// paths with 308 and missing pages with 404 before this page streams; the
// redirect and notFound below only cover a change in between.

type Params = Promise<{ username: string; path: string[] }>;

type CachedPage =
    | { kind: "note"; page: PublicNotePage }
    | { kind: "redirect"; username: string; path: string }
    | { kind: "not_found" };

// Cached across requests and instances (O13), so links can prefetch the
// whole page and a click shows it at once. Every note or account change
// revalidates the owner's tag (lib/data/notes-actions.ts,
// account-actions.ts). The proxy still checks each request against the
// database, so a page taken off the site answers 404 straight away.
async function readPage(username: string, path: string[]): Promise<CachedPage> {
    "use cache: remote";
    cacheLife("default");
    cacheTag(publicPagesTag(username));
    const target = await findPublicPage(username, path);
    if (target.kind !== "note") return target;
    const page = await target.resolve();
    return page ? { kind: "note", page } : { kind: "not_found" };
}

async function load(params: Params) {
    const { username, path } = await params;
    const target = await readPage(
        decodeSegment(username),
        path.map(decodeSegment),
    );
    if (target.kind === "redirect") {
        permanentRedirect(href(target.username, target.path));
    }
    if (target.kind !== "note") notFound();
    return target.page;
}

// Public pages are never indexed (with Disallow /@ in robots.ts): only
// people with the link find them. The title and description make the link
// preview when it is shared.
export async function generateMetadata({
    params,
}: PageProps<"/u/[username]/[...path]">): Promise<Metadata> {
    const { note } = await load(params);
    const title = note.title || "Untitled";
    const description = markdownExcerpt(note.content) || undefined;
    return {
        title: `${title} · Opal`,
        description,
        robots: { index: false, follow: false },
        openGraph: {
            type: "article",
            siteName: "Opal",
            title,
            description,
        },
        twitter: { card: "summary", title, description },
    };
}

/**
 * Edit, for the owner only: read per request, outside the cache and the
 * prefetch (the session check reads the clock).
 */
async function EditLink({ page }: { page: PublicNotePage }) {
    await connection();
    const viewer = await getSessionUser();
    if (viewer?.id !== page.owner.id) return null;
    return (
        <Link
            href={`/notes/${encodeURIComponent(page.note.id)}`}
            className={`inline-flex h-7 flex-none items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-(--muted-foreground) hover:bg-(--muted) hover:text-(--foreground) ${focusRing}`}
        >
            <Pencil size={14} aria-hidden="true" />
            Edit
        </Link>
    );
}

async function PublicNoteContent({ params }: { params: Params }) {
    const page = await load(params);
    return (
        <PublicNote
            page={page}
            edit={
                <Suspense fallback={null}>
                    <EditLink page={page} />
                </Suspense>
            }
        />
    );
}

export default function Page({ params }: PageProps<"/u/[username]/[...path]">) {
    return (
        <Suspense fallback={null}>
            <PublicNoteContent params={params} />
        </Suspense>
    );
}

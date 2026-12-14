import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache, Suspense } from "react";

import { findPublicPage } from "@/lib/data/public-pages";
import { getSessionUser } from "@/lib/data/session";
import { markdownExcerpt } from "@/lib/markdown";
import { decodeSegment } from "@/lib/public-path";

import { href } from "./links";
import { PublicNote } from "./public-note";

// Served publicly as /@{username}/{path...} via the rewrite in next.config.ts.
// Direct /u/... requests are blocked in src/proxy.ts, which also answers old
// paths with 308 and missing pages with 404 before this page streams; the
// redirect and notFound below only cover a change in between.

type Params = Promise<{ username: string; path: string[] }>;

// Read once per request, for both the metadata and the page. The path is
// a JSON array so cache() can compare it.
const find = cache(async (username: string, pathJson: string) => {
    const target = await findPublicPage(username, JSON.parse(pathJson));
    return target.kind === "note"
        ? { ...target, page: await target.resolve() }
        : target;
});

async function load(params: Params) {
    const { username, path } = await params;
    const target = await find(
        decodeSegment(username),
        JSON.stringify(path.map(decodeSegment)),
    );
    if (target.kind === "redirect") {
        permanentRedirect(href(target.username, target.path));
    }
    if (target.kind !== "note" || !target.page) notFound();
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

async function PublicNoteContent({ params }: { params: Params }) {
    const page = await load(params);
    const viewer = await getSessionUser();
    return (
        <PublicNote page={page} viewerIsOwner={viewer?.id === page.owner.id} />
    );
}

export default function PublicNotePage({
    params,
}: PageProps<"/u/[username]/[...path]">) {
    return (
        <Suspense fallback={null}>
            <PublicNoteContent params={params} />
        </Suspense>
    );
}

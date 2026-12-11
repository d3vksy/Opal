import type { Metadata } from "next";
import { Suspense } from "react";

import { PublicNote } from "./public-note";

// Served publicly as /@{username}/{path...} via the rewrite in next.config.ts.
// Direct /u/... requests are blocked in src/proxy.ts.

// Public pages are never indexed (with Disallow /@ in robots.ts): only
// people with the link find them.
export const metadata: Metadata = {
    robots: { index: false, follow: false },
};

function decode(segment: string): string {
    try {
        return decodeURIComponent(segment);
    } catch {
        return segment;
    }
}

async function PublicNoteParams({
    params,
}: {
    params: Promise<{ username: string; path: string[] }>;
}) {
    const { username, path } = await params;
    return <PublicNote username={decode(username)} path={path.map(decode)} />;
}

export default function PublicNotePage({
    params,
}: PageProps<"/u/[username]/[...path]">) {
    return (
        <Suspense fallback={null}>
            <PublicNoteParams params={params} />
        </Suspense>
    );
}

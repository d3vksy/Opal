import { Suspense } from "react";

// Served publicly as /@{username}/{path...} via the rewrite in next.config.ts.
// Direct /u/... requests are blocked in src/proxy.ts.

async function PublicNoteInfo({
    params,
}: {
    params: Promise<{ username: string; path: string[] }>;
}) {
    const { username, path } = await params;
    return (
        <>
            <p>Username: {decodeURIComponent(username)}</p>
            <p>Path: {path.map((p) => decodeURIComponent(p)).join(" / ")}</p>
        </>
    );
}

export default function PublicNotePage({
    params,
}: PageProps<"/u/[username]/[...path]">) {
    return (
        <main>
            <h1>Public note (S01)</h1>
            <Suspense fallback={null}>
                <PublicNoteInfo params={params} />
            </Suspense>
        </main>
    );
}

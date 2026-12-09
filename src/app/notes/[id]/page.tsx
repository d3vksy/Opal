import { Suspense } from "react";

async function NoteId({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <p>Note ID: {id}</p>;
}

export default function NotePage({ params }: PageProps<"/notes/[id]">) {
    return (
        <main>
            <h1>Note (S08)</h1>
            <Suspense fallback={null}>
                <NoteId params={params} />
            </Suspense>
        </main>
    );
}

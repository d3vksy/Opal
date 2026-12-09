import { Suspense } from "react";

import { getSafeNext } from "@/lib/safe-next";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
    return Array.isArray(value) ? value[0] : value;
}

async function LoginParams({ searchParams }: { searchParams: SearchParams }) {
    const params = await searchParams;
    const error = first(params.error);
    const next = getSafeNext(first(params.next));

    return (
        <>
            {error ? <p role="alert">Error: {error}</p> : null}
            {next ? <p>After login: {next}</p> : null}
        </>
    );
}

export default function LoginPage({
    searchParams,
}: {
    searchParams: SearchParams;
}) {
    return (
        <main>
            <h1>Login (S02)</h1>
            <Suspense fallback={null}>
                <LoginParams searchParams={searchParams} />
            </Suspense>
        </main>
    );
}

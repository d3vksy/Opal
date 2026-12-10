import { Suspense } from "react";

import { getCurrentUser } from "@/lib/data/account";
import { getSafeNext } from "@/lib/safe-next";

import { AuthShell, brandHeadingClass, brandTextClass } from "../../auth-shell";
import { UsernameForm } from "./username-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function UsernameStep({ searchParams }: { searchParams: SearchParams }) {
    const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
    const next = Array.isArray(params.next) ? params.next[0] : params.next;

    return (
        <>
            <p className="mb-2.5 text-(--panel-muted)">
                Signed in with GitHub as{" "}
                <b className="text-(--panel-fg)">{user.githubLogin}</b>.
            </p>
            <UsernameForm
                initialName={user.githubLogin.toLowerCase()}
                next={getSafeNext(next) ?? "/notes"}
            />
        </>
    );
}

export default function OnboardingUsernamePage({
    searchParams,
}: {
    searchParams: SearchParams;
}) {
    return (
        <AuthShell
            labelledBy="username-heading"
            brand={
                <>
                    <p className="mt-7 text-[13px] font-semibold text-(--brand-muted) max-[900px]:mt-3">
                        Last step
                    </p>
                    <h1 className={`mt-1.5 ${brandHeadingClass}`}>
                        Choose your
                        <br />
                        Opal address
                    </h1>
                    <p className={brandTextClass}>
                        Your username becomes the address of your published
                        notes.
                    </p>
                </>
            }
        >
            <h2
                id="username-heading"
                className="text-[26px] font-bold tracking-[-0.02em]"
            >
                Pick a username
            </h2>
            <Suspense fallback={null}>
                <UsernameStep searchParams={searchParams} />
            </Suspense>
        </AuthShell>
    );
}

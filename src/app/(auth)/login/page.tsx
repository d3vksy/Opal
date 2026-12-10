import { Suspense } from "react";

import Image from "next/image";

import {
    AuthShell,
    brandHeadingClass,
    brandTextClass,
    focusRing,
} from "../auth-shell";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// S02-E1: the query value is never rendered; only its presence matters.
async function SignInError({ searchParams }: { searchParams: SearchParams }) {
    const { error } = await searchParams;
    if (error === undefined) return null;

    return (
        <div
            role="alert"
            className="flex gap-2.5 rounded-xl border border-(--alert-line) bg-(--alert-bg) px-3.5 py-3 text-[14px] text-(--alert-fg)"
        >
            <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
                className="mt-0.5 shrink-0"
            >
                <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v5h-1.5v-5Zm0 6.25h1.5v1.5h-1.5v-1.5Z" />
            </svg>
            <span>
                GitHub sign-in was canceled or failed. Please try again.
            </span>
        </div>
    );
}

export default function LoginPage({
    searchParams,
}: {
    searchParams: SearchParams;
}) {
    return (
        <AuthShell
            labelledBy="login-heading"
            brand={
                <>
                    <h1
                        className={`mt-7 max-[900px]:mt-3 ${brandHeadingClass}`}
                    >
                        Notes in a tree.
                        <br />
                        Share a whole branch.
                    </h1>
                    <p className={brandTextClass}>
                        Jot notes fast in Markdown, nest them like folders, and
                        share a parent note to publish everything under it.
                    </p>
                </>
            }
        >
            <h2
                id="login-heading"
                className="text-[26px] font-bold tracking-[-0.02em]"
            >
                Get started
            </h2>
            <p className="mb-2.5 text-pretty text-(--panel-muted)">
                Continue with your GitHub account.
                <br />
                New here? We’ll create your account automatically.
            </p>
            <Suspense fallback={null}>
                <SignInError searchParams={searchParams} />
            </Suspense>
            {/* No handler yet: GitHub OAuth is wired up separately. */}
            <button
                type="button"
                className={`inline-flex h-[50px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-transparent bg-(--gh-bg) px-[18px] text-[15px] leading-none font-semibold whitespace-nowrap text-(--gh-fg) hover:bg-(--gh-hover) ${focusRing}`}
            >
                <Image
                    src="/github-mark.svg"
                    alt=""
                    width={20}
                    height={20}
                    className="size-5 [filter:var(--gh-icon-filter)]"
                />
                Continue with GitHub
            </button>
            <p className="mt-1 text-center text-[12px] leading-[1.6] text-(--panel-muted)">
                Opal reads only your GitHub profile and email. It never accesses
                your repositories.
            </p>
            {/* Plain text until the Terms/Privacy pages exist (O14 undecided). */}
            <p className="text-center text-[12px] leading-[1.6] text-(--panel-muted)">
                By continuing, you agree to the Terms of Service and Privacy
                Policy.
            </p>
        </AuthShell>
    );
}

import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import styles from "./login.module.css";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)";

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
        <main
            className={`${styles.root} flex min-h-screen flex-1 items-center justify-center bg-(--page) px-8 py-12 text-base leading-[1.55] wrap-anywhere break-keep max-[900px]:items-stretch max-[900px]:p-0`}
        >
            <div className="grid h-[min(620px,calc(100vh_-_96px))] min-h-[520px] w-full max-w-[1000px] grid-cols-[minmax(0,43fr)_minmax(0,57fr)] overflow-hidden rounded-[22px] shadow-(--shell-shadow) max-[900px]:h-auto max-[900px]:min-h-screen max-[900px]:max-w-none max-[900px]:grid-cols-[minmax(0,1fr)] max-[900px]:grid-rows-[auto_1fr] max-[900px]:rounded-none max-[900px]:shadow-none">
                <section
                    className={`${styles.brandPanel} flex flex-col gap-5 border-r border-(--brand-line) px-11 py-10 text-(--brand-fg) max-[900px]:px-5 max-[900px]:pt-6 max-[900px]:pb-7`}
                >
                    <Link
                        href="/"
                        className={`inline-flex items-center gap-2 self-start text-[22px] font-bold tracking-[-0.01em] text-(--brand-fg) no-underline ${focusRing}`}
                    >
                        <Image
                            src="/opal-mark.svg"
                            alt=""
                            width={30}
                            height={30}
                            className="size-[30px]"
                        />
                        Opal
                    </Link>
                    <h1 className="mt-7 text-[34px] leading-[1.2] font-[750] tracking-[-0.03em] text-balance max-[900px]:mt-3 max-[900px]:text-[26px]">
                        Notes in a tree.
                        <br />
                        Share a whole branch.
                    </h1>
                    <p className="max-w-[22em] text-[18px] leading-[1.5] text-(--brand-muted) max-[900px]:text-[15px]">
                        Jot notes fast in Markdown, nest them like folders, and
                        share a parent note to publish everything under it.
                    </p>
                </section>

                <section
                    aria-labelledby="login-heading"
                    className="flex items-center justify-center bg-(--panel) p-10 text-(--panel-fg) max-[900px]:items-start max-[900px]:px-5 max-[900px]:py-7"
                >
                    <div className="flex w-full max-w-[380px] flex-col gap-3.5">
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
                            Opal reads only your GitHub profile and email. It
                            never accesses your repositories.
                        </p>
                        {/* Plain text until the Terms/Privacy pages exist (O14 undecided). */}
                        <p className="text-center text-[12px] leading-[1.6] text-(--panel-muted)">
                            By continuing, you agree to the Terms of Service and
                            Privacy Policy.
                        </p>
                    </div>
                </section>
            </div>
        </main>
    );
}

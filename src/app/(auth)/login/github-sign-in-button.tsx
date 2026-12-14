"use client";

import Image from "next/image";
import { useTransition } from "react";

import { signInWithGitHub } from "@/lib/data/auth";

import { focusRing } from "../auth-shell";

export function GitHubSignInButton({ next }: { next: string | null }) {
    // Pending while the sign-in request runs.
    const [pending, startTransition] = useTransition();

    function signIn() {
        if (pending) return;
        startTransition(async () => {
            const { redirectTo } = await signInWithGitHub({ next });
            // GitHub is another site, so this is a full page load.
            window.location.assign(redirectTo);
        });
    }

    // aria-disabled instead of disabled while pending, so keyboard focus
    // stays on the button.
    return (
        <button
            type="button"
            onClick={signIn}
            aria-busy={pending}
            aria-disabled={pending}
            className={`inline-flex h-[50px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-transparent bg-(--gh-bg) px-[18px] text-[15px] leading-none font-semibold whitespace-nowrap text-(--gh-fg) hover:bg-(--gh-hover) aria-disabled:cursor-wait aria-disabled:opacity-80 ${focusRing}`}
        >
            {pending ? (
                <span
                    aria-hidden="true"
                    className="size-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"
                />
            ) : (
                <Image
                    src="/github-mark.svg"
                    alt=""
                    width={20}
                    height={20}
                    className="size-5 [filter:var(--gh-icon-filter)]"
                />
            )}
            Continue with GitHub
        </button>
    );
}

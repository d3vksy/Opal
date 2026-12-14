"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { suggestUsernames, usernameProblem } from "@/lib/username";
import { markWelcome } from "@/lib/welcome";

import { focusRing } from "../../auth-shell";
import { isUsernameAvailable, setUsername } from "./actions";

// `failed`: the availability check itself errored (network or server).
type Check = {
    name: string;
    available: boolean;
    suggestions: string[];
    failed?: boolean;
};
type Status = "checking" | "available" | "taken" | "invalid" | "failed";

const CHECK_DELAY_MS = 300;

// An error border wins over the focus border, as in the mockup.
const fieldBorder: Record<Status, string> = {
    checking:
        "border-(--field-line) focus-within:border-(--ok) focus-within:shadow-[0_0_0_1px_var(--ok)]",
    available: "border-(--ok) focus-within:shadow-[0_0_0_1px_var(--ok)]",
    taken: "border-(--bad) shadow-[0_0_0_1px_var(--bad)]",
    invalid: "border-(--bad) shadow-[0_0_0_1px_var(--bad)]",
    failed: "border-(--field-line) focus-within:border-(--ok) focus-within:shadow-[0_0_0_1px_var(--ok)]",
};

function CheckIcon() {
    return (
        <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
            className="shrink-0"
        >
            <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z" />
        </svg>
    );
}

function AlertIcon() {
    return (
        <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
            className="shrink-0"
        >
            <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v5h-1.5v-5Zm0 6.25h1.5v1.5h-1.5v-1.5Z" />
        </svg>
    );
}

export function UsernameForm({
    initialName,
    next,
}: {
    initialName: string;
    next: string;
}) {
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement>(null);
    const [name, setName] = useState(initialName);
    const [check, setCheck] = useState<Check | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const problem = usernameProblem(name);
    const valid = problem === null;
    const status: Status = !valid
        ? "invalid"
        : check?.name !== name
          ? "checking"
          : check.failed
            ? "failed"
            : check.available
              ? "available"
              : "taken";

    useEffect(() => {
        if (!valid) return;
        // Results for an older value are dropped, so out-of-order responses
        // never overwrite the status of what is in the field now.
        let current = true;
        const timer = setTimeout(async () => {
            let result: Check;
            try {
                const available = await isUsernameAvailable(name);
                const suggestions = available
                    ? []
                    : await suggestUsernames(name, isUsernameAvailable);
                result = { name, available, suggestions };
            } catch {
                result = {
                    name,
                    available: false,
                    suggestions: [],
                    failed: true,
                };
            }
            if (current) setCheck(result);
        }, CHECK_DELAY_MS);
        return () => {
            current = false;
            clearTimeout(timer);
        };
    }, [name, valid]);

    function pickSuggestion(suggestion: string) {
        setName(suggestion);
        inputRef.current?.focus();
    }

    async function onSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (status !== "available" || submitting) return;
        setSubmitting(true);
        let result: Awaited<ReturnType<typeof setUsername>>;
        try {
            result = await setUsername(name);
        } catch {
            result = { ok: false, code: "unauthorized" };
        }
        if (result.ok || result.code === "already_set") {
            // The welcome toast lives in the app; elsewhere the flag would
            // linger and greet a later visit instead.
            if (result.ok && /^\/notes(?:[/?#]|$)/.test(next)) markWelcome();
            router.push(next);
            return;
        }
        setSubmitting(false);
        // Taken by someone else since the check, or the save failed.
        setCheck({
            name,
            available: false,
            suggestions: [],
            failed: result.code !== "taken",
        });
    }

    return (
        <form onSubmit={onSubmit} className="contents">
            <label htmlFor="username" className="sr-only">
                username
            </label>
            <div
                className={`flex h-[50px] items-center gap-0.5 rounded-xl border bg-(--field) px-3.5 ${fieldBorder[status]}`}
            >
                <span className="font-semibold text-(--panel-muted)">@</span>
                <input
                    ref={inputRef}
                    id="username"
                    name="username"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={status === "invalid" || status === "taken"}
                    aria-describedby="username-status username-help"
                    className="min-w-0 flex-1 border-0 bg-transparent px-0.5 text-[16px] font-medium text-(--panel-fg) outline-0"
                />
            </div>

            <div id="username-status" role="status">
                <div
                    className={`flex min-h-[22px] items-center gap-1.5 text-[14px] ${
                        status === "checking"
                            ? "text-(--panel-muted)"
                            : status === "available"
                              ? "text-(--ok)"
                              : "text-(--bad)"
                    }`}
                >
                    {status === "checking" && (
                        <>
                            <span
                                aria-hidden="true"
                                className="size-3.5 shrink-0 rounded-full border-2 border-(--field-line) border-t-(--panel-muted) motion-safe:animate-spin"
                            />
                            Checking availability…
                        </>
                    )}
                    {status === "available" && (
                        <>
                            <CheckIcon />
                            Available.
                        </>
                    )}
                    {status === "taken" && (
                        <>
                            <AlertIcon />
                            This username is taken.
                        </>
                    )}
                    {status === "failed" && (
                        <>
                            <AlertIcon />
                            Couldn’t check availability. Edit the name to try
                            again.
                        </>
                    )}
                    {status === "invalid" && (
                        <>
                            <AlertIcon />
                            {problem === "length"
                                ? "3–20 characters."
                                : "Use lowercase letters, numbers, and hyphens only."}
                        </>
                    )}
                </div>
            </div>

            {status === "taken" && check && check.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {check.suggestions.map((suggestion) => (
                        <button
                            key={suggestion}
                            type="button"
                            onClick={() => pickSuggestion(suggestion)}
                            className={`h-8 cursor-pointer rounded-full border border-(--field-line) bg-transparent px-3 text-[13px] font-medium text-(--panel-fg) ${focusRing}`}
                        >
                            {suggestion}
                        </button>
                    ))}
                </div>
            )}

            <p id="username-help" className="text-[12px] text-(--panel-muted)">
                3–20 characters: lowercase letters, numbers, hyphens. You can’t
                change it later.
            </p>

            <button
                type="submit"
                disabled={status !== "available"}
                aria-busy={submitting}
                className={`mt-2.5 inline-flex h-[50px] w-full cursor-pointer items-center justify-center rounded-xl border border-transparent bg-(--cta-bg) px-[18px] text-[15px] leading-none font-semibold text-(--cta-fg) disabled:cursor-not-allowed disabled:bg-(--cta-disabled-bg) disabled:text-(--cta-disabled-fg) ${focusRing}`}
            >
                Continue
            </button>
        </form>
    );
}

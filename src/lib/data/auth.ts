// Sign-in with GitHub (Better Auth). Runs in the browser.
import { authClient } from "@/lib/auth-client";

import { getSafeNext } from "../safe-next";

function withNext(path: string, next: string | null) {
    if (!next) return path;
    const separator = path.includes("?") ? "&" : "?";
    return `${path}${separator}${new URLSearchParams({ next })}`;
}

/**
 * Starts GitHub sign-in and returns where to go: GitHub's consent page. It
 * never throws: any failure sends the user back to /login with the error
 * alert, keeping a safe `next`. After GitHub, new users land on onboarding
 * (S06) and returning ones on `next` (the proxy sends anyone still without
 * a username to onboarding).
 */
export async function signInWithGitHub({
    next,
}: {
    next: string | null;
}): Promise<{ redirectTo: string }> {
    const safeNext = getSafeNext(next);
    const failed = { redirectTo: withNext("/login?error=oauth", safeNext) };
    try {
        const { data } = await authClient.signIn.social({
            provider: "github",
            callbackURL: safeNext ?? "/notes",
            newUserCallbackURL: withNext("/onboarding/username", safeNext),
            errorCallbackURL: failed.redirectTo,
            disableRedirect: true,
        });
        return data?.url ? { redirectTo: data.url } : failed;
    } catch {
        return failed;
    }
}

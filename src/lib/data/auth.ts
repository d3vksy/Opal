// Sign-in. The signature is the one the real GitHub OAuth (Better Auth) will
// implement; for now it simulates the round trip with mock data.
import { setMockSignedOut } from "@/mocks/account";
import { mockSignInLatencyMs, mockSignInShouldFail } from "@/mocks/auth";

import { getSafeNext } from "../safe-next";

function withNext(path: string, next: string | null) {
    if (!next) return path;
    const separator = path.includes("?") ? "&" : "?";
    return `${path}${separator}${new URLSearchParams({ next })}`;
}

/**
 * Signs in with GitHub and returns where to go next. It never throws: any
 * failure sends the user back to /login with the error alert, keeping a safe
 * `next`. The mock user has no username yet, so success leads to S06.
 */
export async function signInWithGitHub({
    next,
}: {
    next: string | null;
}): Promise<{ redirectTo: string }> {
    const safeNext = getSafeNext(next);
    try {
        await new Promise((resolve) =>
            setTimeout(resolve, mockSignInLatencyMs),
        );
        if (mockSignInShouldFail()) throw new Error("Mock sign-in failure");
        setMockSignedOut(false);
        return { redirectTo: withNext("/onboarding/username", safeNext) };
    } catch {
        return { redirectTo: withNext("/login?error=oauth", safeNext) };
    }
}

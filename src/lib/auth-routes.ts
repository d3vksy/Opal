// Where a request must go first, given who is signed in (spec 3): signed
// out to /login, signed in without a username to onboarding (S06), and
// away from /login and onboarding once those are done. Each keeps a safe
// `next` so the user ends up where they were going.
import { getSafeNext } from "./safe-next";

type Viewer = { username: string | null } | null;

const isApp = (path: string) => path === "/notes" || path.startsWith("/notes/");
const isOnboarding = (path: string) =>
    path === "/onboarding" || path.startsWith("/onboarding/");

function withNext(path: string, next: string | null) {
    return next ? `${path}?${new URLSearchParams({ next })}` : path;
}

/** The redirect target for `pathname` (+ `search`), or null to let it through. */
export function authRedirect(
    pathname: string,
    search: string,
    viewer: Viewer,
): string | null {
    const here = pathname + search;
    if (viewer === null) {
        return isApp(pathname) || isOnboarding(pathname)
            ? withNext("/login", here)
            : null;
    }
    const next = getSafeNext(new URLSearchParams(search).get("next"));
    if (viewer.username === null) {
        if (isApp(pathname)) return withNext("/onboarding/username", here);
        if (pathname === "/login")
            return withNext("/onboarding/username", next);
        return null;
    }
    if (pathname === "/login" || isOnboarding(pathname))
        return next ?? "/notes";
    return null;
}

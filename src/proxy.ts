import { NextResponse, type NextRequest } from "next/server";

import { auth } from "@/lib/auth";
import { authRedirect } from "@/lib/auth-routes";
import { findPublicPage } from "@/lib/data/public-pages";
import { decodeSegment, publicHref } from "@/lib/public-path";

// A path with no route: the app's not-found page renders with a 404 status.
const NOT_FOUND = "/__not-found";

/**
 * A public page (S01) is resolved here, before the page starts streaming
 * (which fixes the status at 200): an old path gets a 308 to the current
 * one, anything not public a 404. A public note goes on to the page.
 */
async function publicPage(request: NextRequest) {
    const [username = "", ...path] = request.nextUrl.pathname
        .slice(2)
        .split("/")
        .filter(Boolean)
        .map(decodeSegment);
    const target = path.length
        ? await findPublicPage(username, path)
        : ({ kind: "not_found" } as const);
    if (target.kind === "redirect") {
        return NextResponse.redirect(
            new URL(publicHref(target.username, target.path), request.url),
            308,
        );
    }
    return target.kind === "note"
        ? NextResponse.next()
        : NextResponse.rewrite(new URL(NOT_FOUND, request.url));
}

export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;

    if (pathname.startsWith("/@")) return publicPage(request);
    // /u/... is the internal route behind the public /@{username}/...
    // rewrite (next.config.ts). Proxy runs before next.config rewrites, so
    // it only sees direct /u/... requests here.
    if (pathname.startsWith("/u/")) {
        return NextResponse.rewrite(new URL(NOT_FOUND, request.url));
    }

    const { headers: authHeaders, response: session } =
        await auth.api.getSession({
            headers: request.headers,
            returnHeaders: true,
        });
    const target = authRedirect(
        pathname,
        search,
        session ? { username: session.user.username ?? null } : null,
    );
    const response = target
        ? NextResponse.redirect(new URL(target, request.url))
        : NextResponse.next();
    // A session read from the database comes back with a fresh cookie
    // cache (lib/auth.ts); pages and actions can't set it, so pass it on.
    for (const cookie of authHeaders.getSetCookie()) {
        response.headers.append("set-cookie", cookie);
    }
    return response;
}

export const config = {
    matcher: [
        "/@:username/:path*",
        "/u/:path*",
        "/login",
        "/notes/:path*",
        "/onboarding/:path*",
    ],
};

import { NextResponse, type NextRequest } from "next/server";

import { auth } from "@/lib/auth";
import { authRedirect } from "@/lib/auth-routes";

export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;

    // /u/... is the internal route behind the public /@{username}/...
    // rewrite (next.config.ts). Proxy runs before next.config rewrites, so
    // it only sees direct /u/... requests here; send those to a path with
    // no route so the app's not-found page renders with a 404 status.
    if (pathname.startsWith("/u/")) {
        return NextResponse.rewrite(new URL("/__not-found", request.url));
    }

    const session = await auth.api.getSession({ headers: request.headers });
    const target = authRedirect(
        pathname,
        search,
        session ? { username: session.user.username ?? null } : null,
    );
    return target
        ? NextResponse.redirect(new URL(target, request.url))
        : NextResponse.next();
}

export const config = {
    matcher: ["/u/:path*", "/login", "/notes/:path*", "/onboarding/:path*"],
};

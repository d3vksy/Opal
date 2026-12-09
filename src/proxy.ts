import { NextResponse, type NextRequest } from "next/server";

// /u/... is the internal route behind the public /@{username}/... rewrite
// (next.config.ts). Proxy runs before next.config rewrites, so it only sees
// direct /u/... requests here; send those to a path with no route so the
// app's not-found page renders with a 404 status.
export function proxy(request: NextRequest) {
    return NextResponse.rewrite(new URL("/__not-found", request.url));
}

export const config = {
    matcher: "/u/:path*",
};

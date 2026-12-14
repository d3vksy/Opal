import { describe, expect, it } from "vitest";

import { authRedirect } from "./auth-routes";

const done = { username: "opal-user" };
const new_ = { username: null };

describe("authRedirect", () => {
    it("sends signed-out users to /login with where they were going", () => {
        expect(authRedirect("/notes/abc", "?x=1", null)).toBe(
            "/login?next=%2Fnotes%2Fabc%3Fx%3D1",
        );
        expect(authRedirect("/onboarding/username", "", null)).toBe(
            "/login?next=%2Fonboarding%2Fusername",
        );
        expect(authRedirect("/login", "", null)).toBeNull();
        expect(authRedirect("/notesy", "", null)).toBeNull();
    });

    it("sends users without a username to onboarding", () => {
        expect(authRedirect("/notes", "", new_)).toBe(
            "/onboarding/username?next=%2Fnotes",
        );
        expect(authRedirect("/login", "?next=%2Fnotes%2Fx", new_)).toBe(
            "/onboarding/username?next=%2Fnotes%2Fx",
        );
        expect(authRedirect("/onboarding/username", "", new_)).toBeNull();
    });

    it("moves finished users past /login and onboarding", () => {
        expect(authRedirect("/login", "", done)).toBe("/notes");
        expect(authRedirect("/login", "?next=%2Fnotes%2Fx", done)).toBe(
            "/notes/x",
        );
        expect(
            authRedirect("/onboarding/username", "?next=%2Fnotes%2Fx", done),
        ).toBe("/notes/x");
        expect(authRedirect("/notes/x", "", done)).toBeNull();
    });

    it("never follows an unsafe next", () => {
        expect(authRedirect("/login", "?next=%2F%2Fevil.com", done)).toBe(
            "/notes",
        );
        expect(authRedirect("/login", "?next=https://evil.com", new_)).toBe(
            "/onboarding/username",
        );
    });
});

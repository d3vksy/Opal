import { beforeEach, describe, expect, it, vi } from "vitest";

const social = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({
    authClient: { signIn: { social } },
}));

import { signInWithGitHub } from "./auth";

const github = "https://github.com/login/oauth/authorize?client_id=x";

beforeEach(() => {
    social.mockReset();
    social.mockResolvedValue({ data: { url: github, redirect: true } });
});

describe("signInWithGitHub", () => {
    it("goes to GitHub, back to /notes or onboarding for new users", async () => {
        expect(await signInWithGitHub({ next: null })).toEqual({
            redirectTo: github,
        });
        expect(social).toHaveBeenCalledWith({
            provider: "github",
            callbackURL: "/notes",
            newUserCallbackURL: "/onboarding/username",
            errorCallbackURL: "/login?error=oauth",
            disableRedirect: true,
        });
    });

    it("carries a safe next, encoded", async () => {
        await signInWithGitHub({ next: "/notes/abc?x=1" });
        expect(social).toHaveBeenCalledWith(
            expect.objectContaining({
                callbackURL: "/notes/abc?x=1",
                newUserCallbackURL:
                    "/onboarding/username?next=%2Fnotes%2Fabc%3Fx%3D1",
                errorCallbackURL:
                    "/login?error=oauth&next=%2Fnotes%2Fabc%3Fx%3D1",
            }),
        );
    });

    it("drops an unsafe next", async () => {
        await signInWithGitHub({ next: "//evil.com" });
        expect(social).toHaveBeenCalledWith(
            expect.objectContaining({ callbackURL: "/notes" }),
        );
    });

    it("returns to the login error state on failure, keeping next", async () => {
        social.mockResolvedValue({ data: null, error: { status: 500 } });
        expect(await signInWithGitHub({ next: "/notes/x" })).toEqual({
            redirectTo: "/login?error=oauth&next=%2Fnotes%2Fx",
        });
        social.mockRejectedValue(new Error("offline"));
        expect(await signInWithGitHub({ next: null })).toEqual({
            redirectTo: "/login?error=oauth",
        });
    });
});

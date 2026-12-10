import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockFailure = vi.hoisted(() => ({ fail: false }));
vi.mock("@/mocks/auth", () => ({
    mockSignInLatencyMs: 400,
    mockSignInShouldFail: () => mockFailure.fail,
}));

import { isUsernameAvailable } from "./account";
import { signInWithGitHub } from "./auth";

beforeEach(() => {
    vi.useFakeTimers();
    mockFailure.fail = false;
});
afterEach(() => {
    vi.useRealTimers();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
    await vi.runAllTimersAsync();
    return promise;
}

describe("signInWithGitHub", () => {
    it("goes to onboarding without next", async () => {
        expect(await settle(signInWithGitHub({ next: null }))).toEqual({
            redirectTo: "/onboarding/username",
        });
    });

    it("carries a safe next, encoded", async () => {
        expect(
            await settle(signInWithGitHub({ next: "/notes/abc?x=1" })),
        ).toEqual({
            redirectTo: "/onboarding/username?next=%2Fnotes%2Fabc%3Fx%3D1",
        });
    });

    it("drops an unsafe next", async () => {
        expect(await settle(signInWithGitHub({ next: "//evil.com" }))).toEqual({
            redirectTo: "/onboarding/username",
        });
    });

    it("returns to the login error state on failure, keeping next", async () => {
        mockFailure.fail = true;
        expect(await settle(signInWithGitHub({ next: "/notes/x" }))).toEqual({
            redirectTo: "/login?error=oauth&next=%2Fnotes%2Fx",
        });
    });
});

describe("isUsernameAvailable", () => {
    it.each([
        ["d3vksy", true],
        ["taken", false],
        ["admin", false],
    ])("%s → %s", async (name, expected) => {
        expect(await settle(isUsernameAvailable(name))).toBe(expected);
    });
});

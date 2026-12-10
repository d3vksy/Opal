// Mock sign-in for the frontend-first phase. Only src/lib/data reads this.

/** Simulated OAuth round trip, so the pending state is visible. */
export const mockSignInLatencyMs = 400;

/**
 * Reviewers can force the failure path by opening /login?mock=fail. Only the
 * mock honors this; the real sign-in will ignore it.
 */
export function mockSignInShouldFail(): boolean {
    return (
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("mock") === "fail"
    );
}

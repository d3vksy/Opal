import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isUsernameAvailable } from "./account";

beforeEach(() => {
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
    await vi.runAllTimersAsync();
    return promise;
}

describe("isUsernameAvailable", () => {
    it.each([
        ["d3vksy", true],
        ["taken", false],
        ["admin", false],
    ])("%s → %s", async (name, expected) => {
        expect(await settle(isUsernameAvailable(name))).toBe(expected);
    });
});

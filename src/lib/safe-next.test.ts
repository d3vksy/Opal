import { describe, expect, it } from "vitest";

import { getSafeNext } from "./safe-next";

describe("getSafeNext", () => {
    it.each(["/", "/notes", "/notes/abc?tab=1#top", "/@alice/my-note"])(
        "accepts same-origin path %s",
        (value) => {
            expect(getSafeNext(value)).toBe(value);
        },
    );

    it.each([
        "//evil.com",
        "/\\evil.com",
        "\\\\evil.com",
        "/notes\\..\\evil",
        "https://evil.com",
        "http:evil.com",
        "javascript:alert(1)",
        "notes",
        "/\t/evil.com",
        "/\n/evil.com",
        "/notes\u0000",
    ])("rejects %j", (value) => {
        expect(getSafeNext(value)).toBeNull();
    });

    it.each([null, undefined, ""])("returns null for %j", (value) => {
        expect(getSafeNext(value)).toBeNull();
    });

    // Percent-encoded slashes are not decoded by the browser when resolving a
    // relative URL, so "/%2F%2Fevil.com" stays a path on our own origin.
    // It is kept as-is.
    it("keeps encoded variants as same-origin paths", () => {
        expect(getSafeNext("/%2F%2Fevil.com")).toBe("/%2F%2Fevil.com");
        expect(getSafeNext("/%5Cevil.com")).toBe("/%5Cevil.com");
        expect(
            new URL(getSafeNext("/%2F%2Fevil.com")!, "https://opal.test").host,
        ).toBe("opal.test");
    });
});

import { describe, expect, it } from "vitest";

import { displayUrl, siteUrl } from "./site-url";

const origin = "http://localhost:3000";

describe("site URLs", () => {
    it("joins the site address and a path", () => {
        expect(siteUrl(origin, "@d3vksy/opal")).toBe(
            "http://localhost:3000/@d3vksy/opal",
        );
        expect(siteUrl(`${origin}/`, "/@d3vksy/opal")).toBe(
            "http://localhost:3000/@d3vksy/opal",
        );
    });

    it("shows a URL without its protocol", () => {
        expect(displayUrl("https://example.com/@d3vksy/opal")).toBe(
            "example.com/@d3vksy/opal",
        );
        expect(displayUrl(siteUrl(origin, "@d3vksy/opal"))).toBe(
            "localhost:3000/@d3vksy/opal",
        );
    });
});

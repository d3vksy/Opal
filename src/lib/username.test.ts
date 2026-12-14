import { describe, expect, it } from "vitest";

import {
    isReservedUsername,
    isValidUsername,
    suggestUsernames,
    usernameCandidates,
    usernameProblem,
} from "./username";

describe("isValidUsername", () => {
    it.each(["d3vksy", "abc", "a-b", "opal-notes-2", "a".repeat(20)])(
        "accepts %s",
        (name) => {
            expect(isValidUsername(name)).toBe(true);
        },
    );

    it.each([
        ["too short", "ab"],
        ["too long", "a".repeat(21)],
        ["uppercase", "D3vksy"],
        ["underscore", "d3vksy_dev"],
        ["space", "d3v ksy"],
        ["dot", "d3v.ksy"],
        ["empty", ""],
        ["non-ASCII letter", "노트노트"],
        ["leading hyphen", "-d3vksy"],
        ["trailing hyphen", "d3vksy-"],
        ["consecutive hyphens", "d3v--ksy"],
        ["only hyphens", "---"],
    ])("rejects %s", (_, name) => {
        expect(isValidUsername(name)).toBe(false);
    });
});

describe("usernameProblem", () => {
    it.each([
        ["", "length"],
        ["ab", "length"],
        ["a".repeat(21), "length"],
        ["D3vksy_Dev", "format"],
        ["d3vksy-", "format"],
        ["-a", "format"],
        ["A", "format"],
    ] as const)("reports %j as %s", (name, problem) => {
        expect(usernameProblem(name)).toBe(problem);
    });

    it("reports nothing for a valid name", () => {
        expect(usernameProblem("d3vksy")).toBeNull();
    });
});

describe("isReservedUsername", () => {
    it.each(["login", "signup", "settings", "api", "admin", "opal", "support"])(
        "reserves %s",
        (name) => {
            expect(isReservedUsername(name)).toBe(true);
        },
    );

    it("does not reserve ordinary names", () => {
        expect(isReservedUsername("d3vksy")).toBe(false);
    });
});

describe("usernameCandidates", () => {
    it("offers the 2, -dev and -notes variants", () => {
        expect(usernameCandidates("d3vksy")).toEqual([
            "d3vksy2",
            "d3vksy-dev",
            "d3vksy-notes",
        ]);
    });

    it("drops candidates longer than 20 characters", () => {
        expect(usernameCandidates("a".repeat(15))).toEqual([
            `${"a".repeat(15)}2`,
            `${"a".repeat(15)}-dev`,
        ]);
    });
});

describe("suggestUsernames", () => {
    it("keeps only available candidates, in order", async () => {
        const taken = new Set(["d3vksy-dev"]);
        const suggestions = await suggestUsernames("d3vksy", async (name) =>
            Promise.resolve(!taken.has(name)),
        );
        expect(suggestions).toEqual(["d3vksy2", "d3vksy-notes"]);
    });

    it("returns nothing when every candidate is taken", async () => {
        const suggestions = await suggestUsernames("opal", async () =>
            Promise.resolve(false),
        );
        expect(suggestions).toEqual([]);
    });
});

import { describe, expect, it } from "vitest";

import { addSlugHistory, removeLatestSlugHistory } from "./slug-history";

describe("slug history", () => {
    const opal = { noteId: "opal", path: "opal" };
    const pg = { noteId: "pg", path: "postgres" };

    it("adds old paths once each", () => {
        expect(addSlugHistory([opal], [opal, pg])).toEqual([opal, pg]);
    });

    it("gives a reused path to its latest note", () => {
        const other = { noteId: "other", path: "opal" };
        expect(addSlugHistory([opal, pg], [other])).toEqual([pg, other]);
    });

    it("takes back the latest path of each note", () => {
        const older = { noteId: "pg", path: "pg-old" };
        expect(removeLatestSlugHistory([older, opal, pg], ["pg"])).toEqual([
            older,
            opal,
        ]);
        expect(removeLatestSlugHistory([opal], ["x"])).toEqual([opal]);
    });
});

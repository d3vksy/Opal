import { describe, expect, it } from "vitest";

import {
    exportFileName,
    exportFiles,
    safeFileName,
    type ExportNote,
} from "./export-files";
import { crc32, zipFiles } from "./zip";

const note = (
    id: string,
    title: string,
    parentId: string | null = null,
    sortKey = id,
    content = `# ${title}`,
): ExportNote => ({ id, title, parentId, sortKey, content });

describe("safeFileName", () => {
    it("replaces characters no OS allows", () => {
        expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe(
            "a-b-c-d-e-f-g-h-i-j",
        );
    });

    it("trims dots and spaces, and names empty titles Untitled", () => {
        expect(safeFileName("  .hidden. ")).toBe("hidden");
        expect(safeFileName("")).toBe("Untitled");
        expect(safeFileName(" ... ")).toBe("Untitled");
    });

    it("keeps Hangul and cuts long titles", () => {
        expect(safeFileName("회의 노트")).toBe("회의 노트");
        expect(safeFileName("가".repeat(150))).toHaveLength(100);
    });
});

describe("exportFiles", () => {
    it("makes a folder for a note with notes inside, with its own file", () => {
        const files = exportFiles([
            note("p", "Projects", null, "a"),
            note("o", "Opal", "p", "a"),
            note("r", "Roadmap", "o", "a"),
            note("s", "Study", null, "b"),
        ]);
        expect(files.map((f) => f.path)).toEqual([
            "Projects/Projects.md",
            "Projects/Opal/Opal.md",
            "Projects/Opal/Roadmap.md",
            "Study.md",
        ]);
        expect(files[2].content).toBe("# Roadmap");
    });

    it("numbers siblings with the same name, ignoring case", () => {
        const files = exportFiles([
            note("a", "Notes", null, "a"),
            note("b", "notes", null, "b"),
            note("c", "", null, "c"),
            note("d", "", null, "d"),
            note("e", "a/b", null, "e"),
        ]);
        expect(files.map((f) => f.path)).toEqual([
            "Notes.md",
            "notes (2).md",
            "Untitled.md",
            "Untitled (2).md",
            "a-b.md",
        ]);
    });
});

describe("exportFiles edge cases", () => {
    it("keeps a note apart from a note inside with the same name", () => {
        const files = exportFiles([
            note("p", "x", null, "a"),
            note("c", "X", "p", "a"),
        ]);
        expect(files.map((f) => f.path)).toEqual(["x/x.md", "x/X (2).md"]);
    });

    it("exports notes whose parents loop, at the top", () => {
        const files = exportFiles([
            note("r", "Root", null, "a"),
            note("a", "A", "b", "a"),
            note("b", "B", "a", "b"),
        ]);
        expect(files.map((f) => f.path).sort()).toEqual([
            "A/A.md",
            "A/B.md",
            "Root.md",
        ]);
    });

    it("avoids Windows device names and a dot left by the cut", () => {
        expect(safeFileName("CON")).toBe("CON_");
        expect(safeFileName("nul.txt")).toBe("nul.txt_");
        expect(safeFileName("console")).toBe("console");
        expect(safeFileName(`${"a".repeat(99)}. b`)).toBe("a".repeat(99));
    });
});

describe("exportFileName", () => {
    it("names the zip after the day", () => {
        expect(exportFileName(new Date(2026, 11, 9, 23, 5))).toBe(
            "opal-export-2026-12-09.zip",
        );
    });
});

describe("zipFiles", () => {
    it("computes the zip CRC-32", () => {
        expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    });

    it("lists every file in the central directory, with UTF-8 names", () => {
        const zip = zipFiles([
            { path: "Projects/Projects.md", content: "hi" },
            { path: "회의.md", content: "노트" },
        ]);
        const view = new DataView(zip.buffer);
        expect(view.getUint32(0, true)).toBe(0x04034b50);
        const end = zip.length - 22;
        expect(view.getUint32(end, true)).toBe(0x06054b50);
        expect(view.getUint16(end + 10, true)).toBe(2);
        const names: string[] = [];
        let at = view.getUint32(end + 16, true);
        for (let i = 0; i < 2; i += 1) {
            expect(view.getUint32(at, true)).toBe(0x02014b50);
            const length = view.getUint16(at + 28, true);
            names.push(
                new TextDecoder().decode(
                    zip.subarray(at + 46, at + 46 + length),
                ),
            );
            at += 46 + length;
        }
        expect(names).toEqual(["Projects/Projects.md", "회의.md"]);
    });

    it("marks entries as Unix-made with UTF-8 names (macOS unzip)", () => {
        const zip = zipFiles([{ path: "회의 🎉.md", content: "" }]);
        const view = new DataView(zip.buffer);
        const at = view.getUint32(zip.length - 22 + 16, true);
        expect(view.getUint16(at + 4, true)).toBe(0x0314);
        expect(view.getUint16(at + 8, true) & 0x0800).toBe(0x0800);
        expect(view.getUint32(at + 38, true) >>> 16).toBe(0o100644);
    });

    it("refuses more files than a plain zip holds", () => {
        const files = Array.from({ length: 0x10000 }, (_, i) => ({
            path: `${i}.md`,
            content: "",
        }));
        expect(() => zipFiles(files)).toThrow(RangeError);
    });
});

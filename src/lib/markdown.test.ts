import { describe, expect, it } from "vitest";

import { markdownExcerpt, renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
    it("renders headings, emphasis and lists", () => {
        const html = renderMarkdown("## MVP\n\nSome **bold** text\n\n- one");
        expect(html).toContain("<h2>MVP</h2>");
        expect(html).toContain("<strong>bold</strong>");
        expect(html).toContain("<li>one</li>");
    });

    it("drops script elements", () => {
        const html = renderMarkdown(
            "before\n\n<script>alert(1)</script>\n\nafter <script>x()</script>",
        );
        expect(html).not.toMatch(/<script/i);
        expect(html).toContain("before");
    });

    it("drops javascript: links but keeps their text", () => {
        const html = renderMarkdown(
            "[click](javascript:alert(1)) [ok](JaVaScRiPt:alert(1))",
        );
        expect(html).not.toMatch(/javascript:/i);
        expect(html).toContain("click");
    });

    it("keeps ordinary links", () => {
        expect(renderMarkdown("[site](https://example.com)")).toContain(
            '<a href="https://example.com">site</a>',
        );
    });

    it("drops event-handler attributes from raw HTML", () => {
        const html = renderMarkdown(
            '<img src="https://e.com/a.png" onerror="alert(1)">\n\n<p onclick="alert(1)">hi</p>',
        );
        expect(html).not.toMatch(/onerror|onclick/i);
    });

    it("keeps https images and drops other image sources", () => {
        const html = renderMarkdown(
            "![a](https://e.com/a.png) ![b](http://e.com/b.png) ![c](data:image/png;base64,AAAA) ![d](/local.png)",
        );
        expect(html).toContain('src="https://e.com/a.png"');
        expect(html).not.toContain("http://e.com/b.png");
        expect(html).not.toContain("data:");
        expect(html).not.toContain("/local.png");
    });

    it("renders GFM tables", () => {
        const html = renderMarkdown("| a | b |\n| - | - |\n| 1 | 2 |");
        expect(html).toContain("<table>");
        expect(html).toContain("<th>a</th>");
        expect(html).toContain("<td>2</td>");
    });

    it("renders GFM task lists as disabled checkboxes", () => {
        const html = renderMarkdown("- [x] done\n- [ ] todo");
        expect(html).toContain('class="contains-task-list"');
        expect(html).toMatch(/<input type="checkbox" checked disabled> done/);
        expect(html).toMatch(/<input type="checkbox" disabled> todo/);
    });

    it("links footnotes to their notes and back", () => {
        const html = renderMarkdown("x[^1]\n\n[^1]: note");
        const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
        const hrefs = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
        expect(hrefs.length).toBeGreaterThan(0);
        for (const href of hrefs) expect(ids).toContain(href);
    });
});

describe("markdownExcerpt", () => {
    it("keeps the words and drops the markup, link targets and HTML", () => {
        expect(
            markdownExcerpt(
                "# Roadmap\n\nShip **MVP** with [Opal](https://x.test) and `pnpm`.\n\n<script>x()</script>\n\n- one\n- two",
            ),
        ).toBe("Roadmap Ship MVP with Opal and pnpm. one two");
    });

    it("cuts long text at a word", () => {
        const text = "word ".repeat(50);
        const excerpt = markdownExcerpt(text, 22);
        expect(excerpt).toBe("word word word word…");
    });

    it("is empty for an empty note", () => {
        expect(markdownExcerpt("")).toBe("");
    });
});

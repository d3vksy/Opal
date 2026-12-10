// Markdown to HTML for the note preview (S08-P) and the public page (S01),
// so both show the same thing. The output is sanitized and safe to insert.
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

// GitHub's rules (no raw HTML, scripts, event handlers or javascript: links).
// Which image hosts to allow is still open (O16); until then only https
// images are kept, and image links without a scheme are dropped too.
// remark-rehype already prefixes the ids it makes (footnotes), and raw HTML
// is dropped, so the sanitizer must not prefix them a second time.
const schema = {
    ...defaultSchema,
    clobberPrefix: "",
    protocols: { ...defaultSchema.protocols, src: ["https"] },
};

// The few HTML-tree fields this file reads (hast).
type HtmlNode = {
    type: string;
    tagName?: string;
    properties?: Record<string, unknown>;
    children?: HtmlNode[];
};

function isHttpsImage(node: HtmlNode) {
    const src = node.properties?.src;
    return typeof src === "string" && /^https:\/\//i.test(src);
}

function dropNonHttpsImages() {
    const prune = (node: HtmlNode) => {
        if (!node.children) return;
        node.children = node.children.filter(
            (child) =>
                !(child.type === "element" && child.tagName === "img") ||
                isHttpsImage(child),
        );
        node.children.forEach(prune);
    };
    return (tree: unknown) => prune(tree as HtmlNode);
}

const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSanitize, schema)
    .use(dropNonHttpsImages)
    .use(rehypeStringify);

export function renderMarkdown(markdown: string): string {
    return String(processor.processSync(markdown));
}

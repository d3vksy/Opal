/**
 * Returns `value` only if it is a same-origin relative path (starts with a
 * single "/"), otherwise null. Use it before redirecting to a `?next=` value.
 */
export function getSafeNext(value: string | null | undefined): string | null {
    if (!value) return null;
    if (!value.startsWith("/")) return null;
    // "//host" and "/\host" are treated as protocol-relative URLs by browsers.
    if (value.startsWith("//")) return null;
    if (value.includes("\\")) return null;
    // Control characters (incl. tab/newline, which URL parsers strip).
    if (/[\u0000-\u001f\u007f]/.test(value)) return null;
    return value;
}

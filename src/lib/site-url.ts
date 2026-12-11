// Absolute public links: the configured site address, else the browser's.

/** `origin` and `path` joined, without doubled slashes. */
export function siteUrl(origin: string, path: string): string {
    return `${origin.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

/** A URL as shown to people: without its protocol. */
export function displayUrl(url: string): string {
    return url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
}

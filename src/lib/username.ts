// Username rules for S06 (spec 5.9): 3–20 characters of lowercase letters,
// digits and hyphens, with no leading, trailing or consecutive hyphens.
const USERNAME_CHARS = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MIN_LENGTH = 3;
const MAX_LENGTH = 20;

export type UsernameProblem = "format" | "length";

// Names nobody may take (O10). Public pages live under /@name, so a
// username can't shadow an app path; these would pass for the app itself,
// its staff or a placeholder.
const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
    "about",
    "admin",
    "api",
    "assets",
    "help",
    "login",
    "logout",
    "new",
    "notes",
    "null",
    "onboarding",
    "opal",
    "root",
    "settings",
    "signin",
    "signup",
    "static",
    "support",
    "system",
    "undefined",
    "www",
]);

/** Why `name` is not a valid username, or null if it is. */
export function usernameProblem(name: string): UsernameProblem | null {
    if (name.length > 0 && !USERNAME_CHARS.test(name)) return "format";
    if (name.length < MIN_LENGTH || name.length > MAX_LENGTH) return "length";
    return null;
}

export function isValidUsername(name: string): boolean {
    return usernameProblem(name) === null;
}

export function isReservedUsername(name: string): boolean {
    return RESERVED_USERNAMES.has(name);
}

/** Candidate names offered when `name` is taken, before availability checks. */
export function usernameCandidates(name: string): string[] {
    return [`${name}2`, `${name}-dev`, `${name}-notes`].filter(
        (candidate) =>
            isValidUsername(candidate) && !isReservedUsername(candidate),
    );
}

/** The candidates for `name` that `isAvailable` reports as free, in order. */
export async function suggestUsernames(
    name: string,
    isAvailable: (candidate: string) => Promise<boolean>,
): Promise<string[]> {
    const candidates = usernameCandidates(name);
    const available = await Promise.all(candidates.map(isAvailable));
    return candidates.filter((_, index) => available[index]);
}

// Sort keys order siblings in the note tree: plain strings compared with
// `<`, so a note can be placed before another without renumbering the rest.
// Keys use 0-9a-z and never end in "0", so there is always room before one.

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const FIRST_KEY = "n";
const VALID_KEY = /^[0-9a-z]*[1-9a-z]$/;

/** A key that sorts before `next`, or the first key when there is none. */
export function keyBefore(next: string | null): string {
    if (next === null) return FIRST_KEY;
    if (!VALID_KEY.test(next)) throw new Error(`Invalid sort key: ${next}`);
    for (let i = 0; ; i += 1) {
        const digit = DIGITS.indexOf(next[i]);
        if (digit === 0) continue;
        const prefix = next.slice(0, i);
        // Halve the first non-zero digit; for "1", go one level deeper.
        return digit > 1
            ? prefix + DIGITS[Math.floor(digit / 2)]
            : `${prefix}0${FIRST_KEY}`;
    }
}

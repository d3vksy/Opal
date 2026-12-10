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

/**
 * A key that sorts between `prev` and `next` (either may be null for "no
 * neighbour on that side"). Used to place a moved note among its siblings.
 */
export function keyBetween(prev: string | null, next: string | null): string {
    if (prev === null) return keyBefore(next);
    for (const key of next === null ? [prev] : [prev, next]) {
        if (!VALID_KEY.test(key)) throw new Error(`Invalid sort key: ${key}`);
    }
    if (next !== null && prev >= next) {
        throw new Error(`Sort keys out of order: ${prev} >= ${next}`);
    }
    return midpoint(prev, next);
}

// The shortest key strictly between `a` and `b` (b null = no upper bound),
// treating a missing digit of `a` as 0. Never ends in "0".
function midpoint(a: string, b: string | null): string {
    if (b !== null) {
        let n = 0;
        while ((a[n] ?? "0") === b[n]) n += 1;
        if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
    }
    const low = a ? DIGITS.indexOf(a[0]) : 0;
    const high = b === null ? DIGITS.length : DIGITS.indexOf(b[0]);
    if (high - low > 1) return DIGITS[Math.floor((low + high) / 2)];
    // Adjacent digits: b's first digit alone fits if b goes on after it,
    // otherwise keep a's digit and go one level deeper.
    if (b !== null && b.length > 1) return b[0];
    return DIGITS[low] + midpoint(a.slice(1), null);
}

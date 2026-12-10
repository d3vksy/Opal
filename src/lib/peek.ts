// Hold-to-peek: while Option (Alt) is held on its own, the preview shows;
// releasing it goes back to editing. Any other key pressed meanwhile (an
// Option+letter character, a shortcut) ends the peek so typing goes on.
export const PEEK_KEY = "Alt";

export type Peek = {
    /** The peek key went down (`repeat`: a held key's auto-repeat). */
    keyDown: (repeat: boolean) => void;
    /** Any other key went down: ends the peek. */
    otherKeyDown: () => void;
    /** The peek key came up, or the window lost focus or was hidden. */
    release: () => void;
};

export function createPeek(onPeek: (peeking: boolean) => void): Peek {
    let held = false;
    let peeking = false;

    function end() {
        if (!peeking) return;
        peeking = false;
        onPeek(false);
    }

    return {
        keyDown(repeat) {
            if (repeat || held) return;
            held = true;
            peeking = true;
            onPeek(true);
        },
        // The peek key stays held, so its auto-repeat won't restart it.
        otherKeyDown: end,
        release() {
            held = false;
            end();
        },
    };
}

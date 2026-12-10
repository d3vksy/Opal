// One-time "welcome" flag from onboarding (S06) to the app (S07). Kept in
// sessionStorage so it works whatever `next` page onboarding goes to, never
// shows up in the URL, and is gone after a reload. The toast is cosmetic, so
// unavailable storage just means no toast.
const KEY = "opal:welcome";

export function markWelcome() {
    try {
        window.sessionStorage.setItem(KEY, "1");
    } catch {
        // Storage blocked: skip the toast.
    }
}

/** True once after markWelcome(); clears the flag. */
export function consumeWelcome(): boolean {
    try {
        const pending = window.sessionStorage.getItem(KEY) === "1";
        window.sessionStorage.removeItem(KEY);
        return pending;
    } catch {
        return false;
    }
}

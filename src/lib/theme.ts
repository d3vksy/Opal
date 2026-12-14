// The colour theme (S16 Preferences). O12 (provisional): the choice is kept
// in this browser's localStorage; "system" follows prefers-color-scheme.
// The resolved theme sits on <html data-theme="light|dark">, which the app,
// auth and public screens' colours follow.

export type Theme = "system" | "light" | "dark";

const KEY = "opal:theme";
const CHANGE = "opal:theme-change";

export function readTheme(): Theme {
    try {
        const stored = window.localStorage.getItem(KEY);
        return stored === "light" || stored === "dark" ? stored : "system";
    } catch {
        return "system";
    }
}

function applyTheme(theme: Theme) {
    const dark =
        theme === "dark" ||
        (theme === "system" &&
            window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    // Scrollbars and form controls of the page follow too.
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

export function setTheme(theme: Theme) {
    try {
        if (theme === "system") window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, theme);
    } catch {
        // Not kept (storage unavailable); still applied for this page.
    }
    applyTheme(theme);
    window.dispatchEvent(new Event(CHANGE));
}

/**
 * Keeps <html> on the chosen theme: when the system changes (for
 * "system") and when another tab changes the choice. For
 * useSyncExternalStore, so the listener also gets those changes.
 */
export function subscribeTheme(listener: () => void): () => void {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
        applyTheme(readTheme());
        listener();
    };
    const onStorage = (event: StorageEvent) => {
        if (event.key === KEY || event.key === null) update();
    };
    media.addEventListener("change", update);
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGE, listener);
    return () => {
        media.removeEventListener("change", update);
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(CHANGE, listener);
    };
}

/**
 * Runs in <head> before the first paint, so the page never flashes the
 * other theme. Kept in step with readTheme and applyTheme.
 */
export const themeScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(KEY)});var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var h=document.documentElement;h.dataset.theme=d?"dark":"light";h.style.colorScheme=d?"dark":"light"}catch(e){}})()`;

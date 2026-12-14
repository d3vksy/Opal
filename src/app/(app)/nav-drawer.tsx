"use client";

import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import {
    createContext,
    use,
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
    type RefObject,
} from "react";

// Below the md breakpoint (48rem) the notes sidebar of the app and of public
// pages becomes a drawer: hidden until the menu button in the top bar opens
// it, modal while open. From md up it is the sidebar column as before.

type NavDrawerValue = {
    open: boolean;
    setOpen: (open: boolean) => void;
    drawerId: string;
    toggleRef: RefObject<HTMLButtonElement | null>;
};

const NavDrawerContext = createContext<NavDrawerValue | null>(null);

function useNavDrawer() {
    const value = use(NavDrawerContext);
    if (value === null) throw new Error("NavDrawer outside its provider");
    return value;
}

export function NavDrawerProvider({ children }: { children: React.ReactNode }) {
    // Going to another page closes it, also when it was left open (a
    // search result opened, Back).
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const [openPathname, setOpenPathname] = useState(pathname);
    if (pathname !== openPathname) {
        setOpenPathname(pathname);
        setOpen(false);
    }
    const drawerId = useId();
    const toggleRef = useRef<HTMLButtonElement>(null);
    return (
        <NavDrawerContext value={{ open, setOpen, drawerId, toggleRef }}>
            {children}
        </NavDrawerContext>
    );
}

/** Closes the drawer (after "New note", which may keep the URL). */
export function useCloseNavDrawer() {
    const { setOpen } = useNavDrawer();
    return () => setOpen(false);
}

/** The top bar's menu button; shown below md only. */
export function NavDrawerToggle({ label }: { label: string }) {
    const { open, setOpen, drawerId, toggleRef } = useNavDrawer();
    return (
        <button
            ref={toggleRef}
            type="button"
            aria-label={label}
            aria-expanded={open}
            aria-controls={drawerId}
            onClick={() => setOpen(true)}
            className="grid size-8 flex-none cursor-pointer place-items-center rounded-lg text-(--muted-foreground) hover:bg-(--muted) hover:text-(--foreground) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring) md:hidden"
        >
            <Menu size={18} aria-hidden="true" />
        </button>
    );
}

/**
 * Wraps the sidebar. From md up it takes no box of its own (display:
 * contents), so the sidebar stays a column of the page grid.
 */
export function NavDrawer({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    const { open, setOpen, drawerId, toggleRef } = useNavDrawer();
    const ref = useRef<HTMLDivElement>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    // Set when closing should put the focus back on the menu button.
    const restoreFocusRef = useRef(false);
    const close = useCallback(() => {
        restoreFocusRef.current = true;
        setOpen(false);
    }, [setOpen]);

    // The current button: a picked note's page may render a new one.
    const focusToggle = useCallback(
        () => toggleRef.current?.focus(),
        [toggleRef],
    );

    // Widening past md closes it.
    useEffect(() => {
        const wide = matchMedia("(width >= 48rem)");
        const onChange = () => wide.matches && setOpen(false);
        wide.addEventListener("change", onChange);
        return () => wide.removeEventListener("change", onChange);
    }, [setOpen]);

    // While open: the rest of the page is inert and the focus moves in.
    useEffect(() => {
        const drawer = ref.current;
        if (!open || drawer === null) return;
        const others = [...(drawer.parentElement?.children ?? [])].filter(
            (el): el is HTMLElement =>
                el !== drawer &&
                el !== overlayRef.current &&
                el instanceof HTMLElement &&
                !el.inert,
        );
        for (const el of others) el.inert = true;
        // The drawer itself, not its search field: no on-screen keyboard.
        drawer.focus({ preventScroll: true });
        // Not an Escape the search field or a menu took.
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            // It ends a Hangul (IME) composition first.
            if (event.isComposing || event.keyCode === 229) return;
            close();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            for (const el of others) el.inert = false;
            // The button can take the focus only once it is not inert.
            if (restoreFocusRef.current) {
                restoreFocusRef.current = false;
                requestAnimationFrame(focusToggle);
            }
        };
    }, [open, close, focusToggle]);

    return (
        <>
            {open && (
                <div
                    ref={overlayRef}
                    aria-hidden="true"
                    onClick={close}
                    className="fixed inset-0 z-30 bg-(--overlay) md:hidden"
                />
            )}
            <div
                ref={ref}
                id={drawerId}
                role={open ? "dialog" : undefined}
                aria-modal={open || undefined}
                aria-label={open ? label : undefined}
                tabIndex={open ? -1 : undefined}
                // Picking a note closes it (a link to the page already open
                // keeps the URL).
                onClick={(event) => {
                    if (
                        open &&
                        (event.target as Element).closest("a[href]") !== null
                    ) {
                        close();
                    }
                }}
                // Visible at once on opening (so it can take the focus),
                // hidden only after sliding out on closing.
                className={`motion-reduce:transition-none max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:flex max-md:w-[min(85vw,320px)] max-md:flex-col max-md:shadow-(--shadow) max-md:duration-200 max-md:outline-none md:contents [&>*]:max-md:flex-1 ${open ? "max-md:transition-[translate]" : "max-md:invisible max-md:-translate-x-full max-md:transition-[translate,visibility]"}`}
            >
                {children}
            </div>
        </>
    );
}

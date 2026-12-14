import Link from "next/link";

import styles from "./(app)/app-shell.module.css";

/**
 * S13: one "Page not found" for every missing page, a public note that is
 * private, hidden or deleted included (it never says which).
 */
export function NotFoundView() {
    return (
        <main
            className={`${styles.root} flex min-h-screen flex-1 flex-col items-center justify-center gap-2.5 bg-(--surface-main) text-(--foreground)`}
        >
            <h1 className="m-0 text-[28px] leading-[1.3] font-bold tracking-[-0.02em]">
                Page not found
            </h1>
            <Link
                href="/login"
                className="text-(--accent) underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)"
            >
                Go to Opal
            </Link>
        </main>
    );
}

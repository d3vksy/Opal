import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import styles from "./auth-shell.module.css";

export const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)";

export const brandHeadingClass =
    "text-[34px] leading-[1.2] font-[750] tracking-[-0.03em] text-balance max-[900px]:text-[26px]";

export const brandTextClass =
    "max-w-[22em] text-[18px] leading-[1.5] text-(--brand-muted) max-[900px]:text-[15px]";

/**
 * Split card shared by the auth screens (S02, S06): the brand panel with the
 * animated opal glow on the left, the form panel on the right, stacked
 * full-bleed below 900px.
 */
export function AuthShell({
    brand,
    labelledBy,
    children,
}: {
    brand: ReactNode;
    labelledBy: string;
    children: ReactNode;
}) {
    return (
        <main
            className={`${styles.root} flex min-h-screen flex-1 items-center justify-center bg-(--page) px-8 py-12 text-base leading-[1.55] wrap-anywhere break-keep max-[900px]:items-stretch max-[900px]:p-0`}
        >
            <div className="grid h-[min(620px,calc(100vh_-_96px))] min-h-[520px] w-full max-w-[1000px] grid-cols-[minmax(0,43fr)_minmax(0,57fr)] overflow-hidden rounded-[22px] shadow-(--shell-shadow) max-[900px]:h-auto max-[900px]:min-h-screen max-[900px]:max-w-none max-[900px]:grid-cols-[minmax(0,1fr)] max-[900px]:grid-rows-[auto_1fr] max-[900px]:rounded-none max-[900px]:shadow-none">
                <section
                    className={`${styles.brandPanel} flex flex-col gap-5 border-r border-(--brand-line) px-11 py-10 text-(--brand-fg) max-[900px]:px-5 max-[900px]:pt-6 max-[900px]:pb-7`}
                >
                    <Link
                        href="/"
                        className={`inline-flex items-center gap-2 self-start text-[22px] font-bold tracking-[-0.01em] text-(--brand-fg) no-underline ${focusRing}`}
                    >
                        <Image
                            src="/opal-mark.svg"
                            alt=""
                            width={30}
                            height={30}
                            className="size-[30px]"
                        />
                        Opal
                    </Link>
                    {brand}
                </section>

                <section
                    aria-labelledby={labelledBy}
                    className="flex items-center justify-center bg-(--panel) p-10 text-(--panel-fg) max-[900px]:items-start max-[900px]:px-5 max-[900px]:py-7"
                >
                    <div className="flex w-full max-w-[380px] flex-col gap-3.5">
                        {children}
                    </div>
                </section>
            </div>
        </main>
    );
}

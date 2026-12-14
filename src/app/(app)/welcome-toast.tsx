"use client";

import { useEffect, useState } from "react";

import { consumeWelcome } from "@/lib/welcome";

const TOAST_MS = 5000;

/** "You're all set" toast, shown once right after onboarding (S07). */
export function WelcomeToast() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        // sessionStorage exists only in the browser, so read it after mount.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (consumeWelcome()) setVisible(true);
    }, []);

    useEffect(() => {
        if (!visible) return;
        const timer = setTimeout(() => setVisible(false), TOAST_MS);
        return () => clearTimeout(timer);
    }, [visible]);

    // The status region stays mounted so screen readers announce the text
    // when it appears.
    return (
        <div role="status">
            {visible && (
                <div className="fixed bottom-6 left-[calc(50%+146px)] z-50 -translate-x-1/2 rounded-[10px] bg-(--foreground) px-[18px] py-3 text-sm leading-[1.55] whitespace-nowrap text-(--primary-foreground) shadow-(--shadow) max-md:left-1/2 max-md:max-w-[calc(100vw-24px)] max-md:whitespace-normal">
                    You’re all set. Welcome to Opal!
                </div>
            )}
        </div>
    );
}

"use client";

import { useEffect } from "react";

import { subscribeTheme } from "@/lib/theme";

/** Keeps <html> on the chosen theme while the page is open (S16). */
export function ThemeSync() {
    useEffect(() => subscribeTheme(() => {}), []);
    return null;
}

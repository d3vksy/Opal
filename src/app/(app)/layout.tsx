import { Suspense } from "react";

import { getCurrentUser } from "@/lib/data/session";

import styles from "./app-shell.module.css";
import { EditorHost } from "./editor-host";
import { NavDrawer, NavDrawerProvider, NavDrawerToggle } from "./nav-drawer";
import { NotesProvider } from "./notes-context";
import { Sidebar } from "./sidebar";
import { WelcomeToast } from "./welcome-toast";

// Shell of the signed-in app: the notes sidebar and the main column. The
// note editor is part of the shell (EditorHost); the pages render nothing.
// The shell reads the session, so it renders per request.
export default function AppLayout({ children }: { children: React.ReactNode }) {
    return (
        <Suspense fallback={null}>
            <AppShell>{children}</AppShell>
        </Suspense>
    );
}

async function AppShell({ children }: { children: React.ReactNode }) {
    const user = await getCurrentUser();
    return (
        <div
            className={`${styles.root} grid h-screen grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden bg-(--background) leading-[1.55] text-(--foreground) md:grid-cols-[292px_minmax(0,1fr)]`}
        >
            <NotesProvider
                publicPagesEnabled={user.publicPagesEnabled}
                username={user.username}
            >
                <NavDrawerProvider>
                    <NavDrawer label="Notes">
                        <Sidebar user={user} />
                    </NavDrawer>
                    <main className="relative flex min-h-0 flex-col bg-(--surface-main)">
                        {/* Beside the editor's header, so it stays put while
                            notes load and change. */}
                        <div className="absolute top-3 left-3 md:hidden">
                            <NavDrawerToggle label="Show notes" />
                        </div>
                        {/* Reads the URL, so it renders after prerendering. */}
                        <Suspense fallback={null}>
                            <EditorHost />
                        </Suspense>
                        {children}
                    </main>
                </NavDrawerProvider>
                <WelcomeToast />
            </NotesProvider>
        </div>
    );
}

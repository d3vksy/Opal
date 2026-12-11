import { Suspense } from "react";

import { getCurrentUser } from "@/lib/data/account";

import styles from "./app-shell.module.css";
import { EditorHost } from "./editor-host";
import { NotesProvider } from "./notes-context";
import { Sidebar } from "./sidebar";
import { WelcomeToast } from "./welcome-toast";

// Shell of the signed-in app: the notes sidebar and the main column. The
// note editor is part of the shell (EditorHost); the pages render nothing.
export default async function AppLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const user = await getCurrentUser();
    return (
        <div
            className={`${styles.root} grid h-screen grid-cols-[292px_minmax(0,1fr)] overflow-hidden bg-(--background) leading-[1.55] text-(--foreground)`}
        >
            <NotesProvider
                publicPagesEnabled={user.publicPagesEnabled}
                // Usernames (S06) aren't stored yet; the GitHub login
                // stands in for the public URL.
                username={user.githubLogin}
            >
                <Sidebar user={user} />
                <main className="relative flex min-h-0 flex-col bg-(--surface-main)">
                    {/* Reads the URL, so it renders after prerendering. */}
                    <Suspense fallback={null}>
                        <EditorHost />
                    </Suspense>
                    {children}
                </main>
                <WelcomeToast />
            </NotesProvider>
        </div>
    );
}

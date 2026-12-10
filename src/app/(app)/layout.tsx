import { getCurrentUser } from "@/lib/data/account";

import styles from "./app-shell.module.css";
import { NotesProvider } from "./notes-context";
import { Sidebar } from "./sidebar";

// Shell of the signed-in app: the notes sidebar and the main column.
export default async function AppLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const user = await getCurrentUser();
    return (
        <div
            className={`${styles.root} grid h-screen grid-cols-[260px_minmax(0,1fr)] overflow-hidden bg-(--background) leading-[1.55] text-(--foreground)`}
        >
            <NotesProvider>
                <Sidebar user={user} />
                <main className="relative flex min-h-0 flex-col bg-(--surface-main)">
                    {children}
                </main>
            </NotesProvider>
        </div>
    );
}

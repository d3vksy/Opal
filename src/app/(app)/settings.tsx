"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import {
    Check,
    Copy,
    ExternalLink,
    Globe,
    GlobeLock,
    LogOut,
    Monitor,
    Moon,
    Settings as SettingsIcon,
    SlidersHorizontal,
    Sun,
    User,
    X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    useEffect,
    useId,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";

import {
    deleteAccount,
    getAccount,
    setPublicEnabled,
    signOut,
    type Account,
} from "@/lib/data/account";
import {
    exportNotes,
    publishedRoots,
    publishNote,
    unpublishNote,
    type NoteTreeItem,
    type PublishedRoot,
} from "@/lib/data/notes";
import { exportFileName } from "@/lib/export-files";
import { displayUrl, siteUrl } from "@/lib/site-url";
import { readTheme, setTheme, subscribeTheme, type Theme } from "@/lib/theme";
import { publicEnv } from "@/env-public";

import { useNotes } from "./notes-context";

// S15: the account row's settings menu. S16: the settings dialog (Account,
// Public pages, Preferences), Notion-style: sections on the left, no page
// titles.

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";
const iconButton = `grid cursor-pointer place-items-center rounded-lg text-(--muted-foreground) hover:bg-(--muted) hover:text-(--foreground) ${focusRing}`;
const smallButton = `inline-flex h-7 flex-none cursor-pointer items-center rounded-[10px] border px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 ${focusRing}`;
const sectionLabel =
    "mt-[26px] mb-0.5 border-b border-(--border) pb-2 text-[13px] font-semibold text-(--muted-foreground) first:mt-0.5";
const row = "flex items-center gap-3 py-2.5 text-[13px]";
const rowLabel = "flex min-w-0 flex-1 flex-col gap-0.5";
const rowHint = "text-xs text-(--muted-foreground)";

// Opens and closes like the S09 dialogs; off for reduced motion.
const motion =
    "ease-out data-ending-style:opacity-0 data-ending-style:duration-120 data-starting-style:opacity-0 starting:opacity-0 motion-reduce:transition-none";
const backdrop = `fixed inset-0 z-[300] bg-(--overlay) transition-opacity duration-150 ${motion}`;
const popupMotion = `transition-[opacity,scale,translate] duration-160 data-ending-style:translate-y-[calc(-50%+4px)] data-ending-style:scale-96 data-starting-style:translate-y-[calc(-50%+4px)] data-starting-style:scale-96 starting:translate-y-[calc(-50%+4px)] starting:scale-96 ${motion}`;
const centered =
    "fixed top-1/2 left-1/2 z-[300] max-w-[calc(100vw-48px)] -translate-x-1/2 -translate-y-1/2 rounded-[14px] bg-(--card) text-(--foreground) shadow-(--shadow) outline-none";

const COPIED_MS = 2000;
const subscribeNever = () => () => {};

type Section = "account" | "public" | "preferences";

/** The gear in the account row, its menu, and what it opens. */
export function SettingsMenu({ container }: { container: HTMLElement | null }) {
    const router = useRouter();
    const gearRef = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    return (
        <>
            <Menu.Root>
                <Menu.Trigger
                    ref={gearRef}
                    aria-label="Settings"
                    className={`${iconButton} size-8 data-popup-open:bg-(--muted) data-popup-open:text-(--foreground)`}
                >
                    <SettingsIcon size={18} aria-hidden="true" />
                </Menu.Trigger>
                <Menu.Portal container={container}>
                    <Menu.Positioner
                        side="top"
                        align="end"
                        sideOffset={8}
                        className="z-[200] outline-none"
                    >
                        <Menu.Popup className="w-[236px] rounded-xl border border-(--border) bg-(--card) p-1.5 text-sm text-(--foreground) shadow-(--shadow) outline-none">
                            <Menu.Item
                                onClick={() => setOpen(true)}
                                className="flex h-[34px] cursor-pointer items-center gap-2.5 rounded-md px-2.5 font-medium outline-none select-none data-highlighted:bg-(--muted)"
                            >
                                <SettingsIcon
                                    size={16}
                                    aria-hidden="true"
                                    className="text-(--muted-foreground)"
                                />
                                Settings
                            </Menu.Item>
                            <Menu.Separator className="my-1.5 border-t border-(--border)" />
                            <Menu.Item
                                onClick={async () => {
                                    await signOut();
                                    router.replace("/login");
                                }}
                                className="flex h-[34px] cursor-pointer items-center gap-2.5 rounded-md px-2.5 font-medium text-(--destructive) outline-none select-none data-highlighted:bg-(--muted)"
                            >
                                <LogOut size={16} aria-hidden="true" />
                                Log out
                            </Menu.Item>
                        </Menu.Popup>
                    </Menu.Positioner>
                </Menu.Portal>
            </Menu.Root>
            <SettingsDialog
                open={open}
                onOpenChange={setOpen}
                container={container}
                gearRef={gearRef}
            />
        </>
    );
}

function SettingsDialog({
    open,
    onOpenChange,
    container,
    gearRef,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    container: HTMLElement | null;
    gearRef: React.RefObject<HTMLButtonElement | null>;
}) {
    const [section, setSection] = useState<Section>("account");
    const nav: [Section, typeof User, string][] = [
        ["account", User, "Account"],
        ["public", Globe, "Public pages"],
        ["preferences", SlidersHorizontal, "Preferences"],
    ];
    return (
        <Dialog.Root
            open={open}
            onOpenChange={(next) => onOpenChange(next)}
            onOpenChangeComplete={(next) => !next && setSection("account")}
        >
            <Dialog.Portal container={container}>
                <Dialog.Backdrop className={backdrop} />
                <Dialog.Popup
                    aria-label="Settings"
                    finalFocus={gearRef}
                    className={`${centered} ${popupMotion} grid h-[480px] max-h-[calc(100vh-48px)] w-[800px] grid-cols-[160px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden`}
                >
                    <nav
                        aria-label="Settings sections"
                        className="flex flex-col gap-px border-r border-(--border) bg-(--surface-side) px-2 pt-5 pb-3 text-[13px] [html[data-theme=dark]_&]:bg-(--card)"
                    >
                        {nav.map(([key, Icon, label]) => (
                            <button
                                key={key}
                                type="button"
                                aria-current={
                                    section === key ? "page" : undefined
                                }
                                onClick={() => setSection(key)}
                                className={`flex h-7 cursor-pointer items-center gap-2 rounded-md px-2.5 text-left font-medium text-(--muted-foreground) hover:bg-(--muted) aria-[current=page]:bg-(--muted) aria-[current=page]:font-semibold aria-[current=page]:text-(--foreground) ${focusRing}`}
                            >
                                <Icon size={15} aria-hidden="true" />
                                {label}
                            </button>
                        ))}
                    </nav>
                    <section className="overflow-auto px-9 py-6">
                        {section === "account" ? (
                            <AccountSection container={container} />
                        ) : section === "public" ? (
                            <PublicSection
                                onOpenNote={() => onOpenChange(false)}
                            />
                        ) : (
                            <PreferencesSection />
                        )}
                    </section>
                    <ToastHost />
                    <Dialog.Close
                        aria-label="Close"
                        className={`${iconButton} absolute top-2.5 right-2.5 size-7`}
                    >
                        <X size={16} aria-hidden="true" />
                    </Dialog.Close>
                </Dialog.Popup>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/** The dialog's live region, where the toast shows while it is open. */
function ToastHost() {
    const { setToastHost } = useNotes();
    return <div role="status" ref={setToastHost} className="absolute" />;
}

function AccountSection({ container }: { container: HTMLElement | null }) {
    const { tree, username, showToast } = useNotes();
    const [account, setAccount] = useState<Account | null>(null);
    useEffect(() => {
        let current = true;
        void getAccount().then((result) => {
            if (current && result.ok) setAccount(result.data);
        });
        return () => {
            current = false;
        };
    }, []);
    const [exporting, setExporting] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const deleteRef = useRef<HTMLButtonElement>(null);

    async function exportAll() {
        if (exporting) return;
        setExporting(true);
        try {
            const [result, { zipFiles }] = await Promise.all([
                exportNotes(),
                // Only loaded when someone exports.
                import("@/lib/zip"),
            ]);
            if (!result.ok) throw new Error(result.code);
            const now = new Date();
            const url = URL.createObjectURL(
                new Blob([zipFiles(result.data, now)], {
                    type: "application/zip",
                }),
            );
            const link = document.createElement("a");
            link.href = url;
            link.download = exportFileName(now);
            link.click();
            // Long enough for the browser to start the download.
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } catch {
            // Data unavailable, the zip code didn't load, or past zip limits.
            showToast("Couldn’t export your notes. Try again.");
        } finally {
            setExporting(false);
        }
    }

    const byId = new Map((tree ?? []).map((n) => [n.id, n]));
    const value = "text-(--muted-foreground)";
    return (
        <>
            <h3 className={sectionLabel}>Profile</h3>
            <div className={row}>
                <span className={rowLabel}>
                    Username
                    <small className={rowHint}>Can’t be changed</small>
                </span>
                <span className={value}>{account?.username ?? username}</span>
            </div>
            <div className={row}>
                <span className={rowLabel}>
                    Email
                    <small className={rowHint}>From your GitHub account</small>
                </span>
                <span className={value}>{account?.email}</span>
            </div>
            <div className={row}>
                <span className={rowLabel}>GitHub</span>
                <span className={value}>
                    {account && displayUrl(account.githubUrl)}
                </span>
            </div>
            <h3 className={sectionLabel}>Data</h3>
            <div className={row}>
                <span className={rowLabel}>
                    Export all notes
                    <small className={rowHint}>
                        Markdown files in a .zip, with folders that follow your
                        tree.
                    </small>
                </span>
                <button
                    type="button"
                    disabled={tree === null}
                    // Stays focusable while it works, so the keyboard keeps
                    // its place.
                    aria-disabled={exporting || undefined}
                    onClick={() => void exportAll()}
                    className={`${smallButton} border-(--border) bg-(--card) text-(--foreground)`}
                >
                    Export
                </button>
            </div>
            <h3 className={sectionLabel}>Danger zone</h3>
            <div className={row}>
                <span className={rowLabel}>
                    Delete account
                    <small className={rowHint}>
                        Deletes all your notes and takes down your public pages.
                    </small>
                </span>
                <button
                    ref={deleteRef}
                    type="button"
                    disabled={tree === null}
                    onClick={() => setDeleting(true)}
                    className={`${smallButton} border-(--destructive) bg-transparent text-(--destructive)`}
                >
                    Delete account
                </button>
            </div>
            <DeleteAccountDialog
                open={deleting}
                onClose={() => setDeleting(false)}
                container={container}
                finalFocus={deleteRef}
                username={account?.username ?? username}
                noteCount={tree?.length ?? 0}
                publishedCount={publishedRoots(byId, username).length}
            />
        </>
    );
}

function plural(count: number, one: string) {
    return `${count} ${count === 1 ? one : `${one}s`}`;
}

/** S16 Danger zone: typing the username confirms (as in the mockup). */
function DeleteAccountDialog({
    open,
    onClose,
    container,
    finalFocus,
    username,
    noteCount,
    publishedCount,
}: {
    open: boolean;
    onClose: () => void;
    container: HTMLElement | null;
    finalFocus: React.RefObject<HTMLButtonElement | null>;
    username: string;
    noteCount: number;
    publishedCount: number;
}) {
    const router = useRouter();
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const inputId = useId();
    const button = `inline-flex h-9 cursor-pointer items-center justify-center rounded-[10px] border px-3.5 text-sm font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 ${focusRing}`;
    const what = [
        `This deletes ${noteCount === 1 ? "your only note" : `all ${plural(noteCount, "note")}`}`,
        publishedCount > 0 &&
            ` and takes down ${plural(publishedCount, "published page")}`,
    ]
        .filter(Boolean)
        .join("");
    return (
        <AlertDialog.Root
            open={open}
            onOpenChange={(next) => !next && !busy && onClose()}
            onOpenChangeComplete={(next) => {
                if (next) return;
                setTyped("");
                setFailed(false);
            }}
        >
            <AlertDialog.Portal container={container}>
                <AlertDialog.Backdrop forceRender className={backdrop} />
                <AlertDialog.Popup
                    finalFocus={finalFocus}
                    className={`${centered} ${popupMotion} flex w-[440px] flex-col gap-3 p-6`}
                >
                    <AlertDialog.Title className="text-lg leading-[1.4] font-bold tracking-[-0.01em]">
                        Delete your account?
                    </AlertDialog.Title>
                    <AlertDialog.Description className="text-[15px] leading-[1.55] text-(--muted-foreground)">
                        {noteCount > 0 ? `${what}. ` : ""}This can’t be undone.
                    </AlertDialog.Description>
                    <label
                        htmlFor={inputId}
                        className="flex flex-col gap-1.5 text-[13px] text-(--muted-foreground)"
                    >
                        <span>
                            Type{" "}
                            <b className="font-semibold text-(--foreground)">
                                {username}
                            </b>{" "}
                            to confirm
                        </span>
                        <input
                            id={inputId}
                            value={typed}
                            onChange={(event) => setTyped(event.target.value)}
                            autoComplete="off"
                            spellCheck={false}
                            className="h-9 rounded-lg border border-(--input) bg-transparent px-2.5 text-sm text-(--foreground) outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--ring)"
                        />
                    </label>
                    {failed && (
                        <p
                            role="alert"
                            className="text-sm text-(--destructive)"
                        >
                            Couldn’t delete your account. Try again.
                        </p>
                    )}
                    <div className="mt-2 flex justify-end gap-2">
                        <AlertDialog.Close
                            disabled={busy}
                            className={`${button} border-(--input) bg-(--card) text-(--foreground)`}
                        >
                            Cancel
                        </AlertDialog.Close>
                        <button
                            type="button"
                            disabled={typed.trim() !== username}
                            aria-disabled={busy || undefined}
                            onClick={async () => {
                                if (busy) return;
                                setBusy(true);
                                setFailed(false);
                                const result = await deleteAccount({
                                    confirmUsername: typed.trim(),
                                });
                                if (result.ok) {
                                    router.replace("/login");
                                    return;
                                }
                                setBusy(false);
                                setFailed(true);
                            }}
                            className={`${button} border-transparent bg-(--destructive) text-(--primary-foreground)`}
                        >
                            Delete account
                        </button>
                    </div>
                </AlertDialog.Popup>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    );
}

function PublicSection({ onOpenNote }: { onOpenNote: () => void }) {
    const {
        tree,
        username,
        publicPagesEnabled,
        setPublicPagesEnabled,
        upsertTreeItem,
        setShareRoots,
        showToast,
    } = useNotes();
    // The switch shows the new value at once; the setting saves behind it.
    const [pending, setPending] = useState<boolean | null>(null);
    const enabled = pending ?? publicPagesEnabled;
    const hintId = useId();
    // No domain is settled: links use NEXT_PUBLIC_SITE_URL, else the
    // address the app runs on (as in S11).
    const origin = useSyncExternalStore(
        subscribeNever,
        () => publicEnv.NEXT_PUBLIC_SITE_URL ?? window.location.origin,
        () => publicEnv.NEXT_PUBLIC_SITE_URL ?? "",
    );
    const byId = new Map((tree ?? []).map((n) => [n.id, n]));
    const roots = publishedRoots(byId, username);

    async function toggle() {
        if (pending !== null) return;
        const next = !enabled;
        setPending(next);
        const result = await setPublicEnabled({ enabled: next });
        setPending(null);
        if (result.ok) setPublicPagesEnabled(next);
        else showToast("Couldn’t change the setting. Try again.");
    }

    // Applied at once, then saved; Undo for 5s (as in the share popover).
    async function unpublish(note: NoteTreeItem) {
        upsertTreeItem({ ...note, isShareRoot: false });
        const result = await unpublishNote({ id: note.id });
        if (!result.ok) {
            upsertTreeItem(note);
            showToast("Couldn’t change sharing. Try again.");
            return;
        }
        upsertTreeItem(result.data);
        showToast("Unpublished", () => void publishAgain(result.data));
    }

    async function publishAgain(note: NoteTreeItem) {
        upsertTreeItem({ ...note, isShareRoot: true, shareExcluded: false });
        const result = await publishNote({ id: note.id });
        if (!result.ok) {
            upsertTreeItem(note);
            showToast("Couldn’t change sharing. Try again.");
            return;
        }
        upsertTreeItem(result.data.note);
        setShareRoots(result.data.releasedRootIds, false);
    }

    return (
        <>
            <h3 className={sectionLabel}>Access</h3>
            <div className={row}>
                <span className={rowLabel}>
                    Public pages on
                    <small id={hintId} className={rowHint}>
                        Off: every published page returns 404 until you turn it
                        back on.
                    </small>
                </span>
                <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label="Public pages on"
                    aria-describedby={hintId}
                    aria-disabled={pending !== null || undefined}
                    onClick={() => void toggle()}
                    className={`relative h-[18px] w-8 flex-none cursor-pointer rounded-full bg-(--input) after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-white after:transition-[left] after:duration-150 aria-checked:bg-(--accent) aria-checked:after:left-4 motion-reduce:after:transition-none ${focusRing}`}
                />
            </div>
            {roots.length === 0 ? (
                <p className="mt-[26px] text-[13px] text-(--muted-foreground)">
                    No published notes.
                </p>
            ) : (
                <>
                    <h3 className={sectionLabel}>
                        Published
                        <span className="ml-1 text-xs font-medium">
                            {roots.length}
                        </span>
                    </h3>
                    <ul>
                        {roots.map((root) => (
                            <PublishedRow
                                key={root.id}
                                root={root}
                                href={siteUrl(origin, root.path)}
                                onOpenNote={onOpenNote}
                                onUnpublish={() =>
                                    void unpublish(byId.get(root.id)!)
                                }
                            />
                        ))}
                    </ul>
                </>
            )}
        </>
    );
}

function PublishedRow({
    root,
    href,
    onOpenNote,
    onUnpublish,
}: {
    root: PublishedRoot;
    href: string;
    onOpenNote: () => void;
    onUnpublish: () => void;
}) {
    const { showToast } = useNotes();
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), COPIED_MS);
        return () => clearTimeout(timer);
    }, [copied]);
    const meta = [
        displayUrl(href),
        root.publicCount > 0 && `${plural(root.publicCount, "note")} inside`,
        root.hiddenCount > 0 && `${root.hiddenCount} hidden`,
    ]
        .filter(Boolean)
        .join(" · ");
    const title = root.title || "Untitled";
    const small = `${iconButton} size-[26px]`;
    return (
        <li className="flex items-center gap-2.5 border-b border-(--border) py-[9px] text-[13px] last:border-b-0">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                    href={`/notes/${encodeURIComponent(root.id)}`}
                    onClick={onOpenNote}
                    className={`self-start font-semibold text-(--foreground) hover:underline ${focusRing}`}
                >
                    {title}
                </Link>
                <small className="truncate text-xs text-(--muted-foreground)">
                    {meta}
                </small>
            </span>
            <span className="flex flex-none items-center gap-0.5">
                <button
                    type="button"
                    aria-label={`Copy link to ${title}`}
                    title="Copy link"
                    onClick={async () => {
                        try {
                            await navigator.clipboard.writeText(href);
                            setCopied(true);
                        } catch {
                            showToast("Couldn’t copy the link.");
                        }
                    }}
                    className={`${small} ${copied ? "text-(--success)" : ""}`}
                >
                    {copied ? (
                        <Check size={15} aria-hidden="true" />
                    ) : (
                        <Copy size={15} aria-hidden="true" />
                    )}
                </button>
                <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open page of ${title} (new tab)`}
                    title="Open page"
                    className={small}
                >
                    <ExternalLink size={15} aria-hidden="true" />
                </a>
                <button
                    type="button"
                    aria-label={`Unpublish ${title}`}
                    title="Unpublish"
                    onClick={onUnpublish}
                    className={`${small} hover:bg-(--destructive-bg) hover:text-(--destructive)`}
                >
                    <GlobeLock size={15} aria-hidden="true" />
                </button>
            </span>
            <span role="status" className="sr-only">
                {copied ? "Link copied" : ""}
            </span>
        </li>
    );
}

const themes: [Theme, typeof Monitor, string][] = [
    ["system", Monitor, "System"],
    ["light", Sun, "Light"],
    ["dark", Moon, "Dark"],
];

function PreferencesSection() {
    const theme = useSyncExternalStore(
        subscribeTheme,
        readTheme,
        (): Theme => "system",
    );
    const refs = useRef(new Map<Theme, HTMLButtonElement>());
    const labelId = useId();
    // Arrow keys move the choice, as in any radio group.
    function onKeyDown(event: React.KeyboardEvent) {
        const step =
            event.key === "ArrowRight" || event.key === "ArrowDown"
                ? 1
                : event.key === "ArrowLeft" || event.key === "ArrowUp"
                  ? -1
                  : 0;
        if (step === 0) return;
        event.preventDefault();
        const index = themes.findIndex(([key]) => key === theme);
        const [next] = themes[(index + step + themes.length) % themes.length];
        setTheme(next);
        refs.current.get(next)?.focus();
    }
    return (
        <>
            <h3 className={sectionLabel}>Appearance</h3>
            <div className={row}>
                <span className={rowLabel} id={labelId}>
                    Theme
                </span>
                <span
                    role="radiogroup"
                    aria-labelledby={labelId}
                    onKeyDown={onKeyDown}
                    className="inline-flex gap-0.5 rounded-[7px] border border-(--border) p-0.5"
                >
                    {themes.map(([key, Icon, label]) => (
                        <button
                            key={key}
                            ref={(element) => {
                                if (element) refs.current.set(key, element);
                            }}
                            type="button"
                            role="radio"
                            aria-checked={theme === key}
                            aria-label={label}
                            title={label}
                            tabIndex={theme === key ? 0 : -1}
                            onClick={() => setTheme(key)}
                            className={`grid h-6 w-7 cursor-pointer place-items-center rounded-[5px] text-(--muted-foreground) hover:text-(--foreground) aria-checked:bg-(--muted) aria-checked:text-(--foreground) ${focusRing}`}
                        >
                            <Icon size={15} aria-hidden="true" />
                        </button>
                    ))}
                </span>
            </div>
        </>
    );
}

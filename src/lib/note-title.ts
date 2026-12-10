const pad = (value: number) => String(value).padStart(2, "0");

/**
 * Title for a note created without one: "YYYY-MM-DD HH:mm" in the user's
 * local time (S07-D).
 */
export function defaultNoteTitle(date: Date): string {
    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
        `${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
}

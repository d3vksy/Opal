import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { newUsername, signIn, sql } from "./session";

test("sends a signed-out visitor to the login page and back", async ({
    page,
}) => {
    await page.goto("/notes");
    await expect(page).toHaveURL(/\/login\?next=%2Fnotes/);
    await expect(
        page.getByRole("button", { name: /Continue with GitHub/ }),
    ).toBeVisible();
    await expectAccessible(page);
});

test("asks a new user for a username, then opens the notes", async ({
    page,
    context,
}) => {
    const { userId } = await signIn(context, { username: null });
    await page.goto("/notes");
    await expect(page).toHaveURL(/\/onboarding\/username/);
    await expectAccessible(page);

    const username = newUsername();
    await page.getByRole("textbox").fill(username);
    await expect(page.getByText("Available")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/notes/);
    const [row] = await sql`select username from "user" where id = ${userId}`;
    expect(row.username).toBe(username);
});

test("serves a signed-in user from the session cookie cache", async ({
    page,
    context,
}) => {
    const { userId } = await signIn(context, { username: newUsername() });
    await page.goto("/notes");
    const cookies = await context.cookies();
    expect(cookies.map((c) => c.name)).toContain("better-auth.session_data");

    // Within the cache's 5 minutes the database isn't asked again, so even
    // a session deleted elsewhere still opens the notes.
    await sql`delete from session where user_id = ${userId}`;
    await page.reload();
    await expect(page).toHaveURL(/\/notes/);
});

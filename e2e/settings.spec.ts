import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { newUsername, signIn, sql } from "./session";

test("deletes the account after the username is typed", async ({
    page,
    context,
}) => {
    const username = newUsername();
    const { userId } = await signIn(context, { username });
    await page.goto("/notes");
    await page.getByRole("textbox", { name: "Note title" }).fill("Doomed");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("textbox").fill(username);
    await dialog.getByRole("button", { name: "Delete account" }).click();

    await expect(page).toHaveURL(/\/login/);
    expect(await sql`select 1 from "user" where id = ${userId}`).toHaveLength(
        0,
    );
    expect(
        await sql`select 1 from notes where owner_id = ${userId}`,
    ).toHaveLength(0);
});

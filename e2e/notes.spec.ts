import { expect, test, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { newUsername, signIn } from "./session";

test.beforeEach(async ({ context }) => {
    await signIn(context, { username: newUsername() });
});

async function writeNote(page: Page, title: string, body: string) {
    await page.getByRole("textbox", { name: "Note title" }).fill(title);
    await page.getByRole("textbox", { name: "Note body" }).fill(body);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

test("writes a note that is still there after a reload", async ({ page }) => {
    await page.goto("/notes");
    await writeNote(page, "Groceries", "- milk\n- eggs");
    await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/);
    await expectAccessible(page);

    await page.reload();
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
        "Groceries",
    );
    await expect(page.getByRole("textbox", { name: "Note body" })).toHaveText(
        /milk.*eggs/,
    );
    await expect(
        page.getByRole("treeitem", { name: "Groceries" }),
    ).toBeVisible();
});

test("adds a note inside another and deletes both together", async ({
    page,
}) => {
    await page.goto("/notes");
    await writeNote(page, "Parent", "");
    await page
        .getByRole("treeitem", { name: "Parent" })
        .click({ button: "right" });
    await page.getByRole("menuitem", { name: "New note inside" }).click();
    await writeNote(page, "Child", "inside");
    await expect(page.getByRole("treeitem", { name: "Child" })).toBeVisible();

    await page
        .getByRole("treeitem", { name: "Parent" })
        .click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete" })
        .click();
    await expect(page.getByRole("treeitem")).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("treeitem")).toHaveCount(0);
});

test("keeps unsaved text when a save fails, and saves it once it can", async ({
    page,
}) => {
    await page.goto("/notes");
    await writeNote(page, "Draft", "first");
    // Server actions are POSTs with a Next-Action header.
    await page.route("**/notes/**", (route) =>
        route.request().method() === "POST" &&
        route.request().headers()["next-action"]
            ? route.abort()
            : route.continue(),
    );
    await page.getByRole("textbox", { name: "Note body" }).fill("second");
    await expect(page.getByText("Not saved")).toBeVisible();

    await page.unrouteAll();
    await page.getByRole("textbox", { name: "Note body" }).fill("second!");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Note body" })).toHaveText(
        "second!",
    );
});

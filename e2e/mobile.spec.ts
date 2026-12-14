import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { newUsername, signIn } from "./session";

// Below 48rem the notes sidebar is a drawer behind the top bar's menu button.
test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ context }) => {
    await signIn(context, { username: newUsername() });
});

test("opens the notes from the menu button and closes them again", async ({
    page,
}) => {
    await page.goto("/notes");
    await page.getByRole("textbox", { name: "Note title" }).fill("First");
    await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/);
    const first = page.url();
    await page.getByRole("button", { name: "Show notes" }).click();
    await page
        .getByRole("dialog", { name: "Notes" })
        .getByRole("button", { name: "New note" })
        .click();
    await page.getByRole("textbox", { name: "Note title" }).fill("Second");
    await expect(page).not.toHaveURL(first);

    const menu = page.getByRole("button", { name: "Show notes" });
    const drawer = page.getByRole("dialog", { name: "Notes" });
    await expect(drawer).toHaveCount(0);
    await expect(page.getByRole("treeitem", { name: "First" })).toBeHidden();

    await menu.click();
    await expect(drawer).toBeVisible();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await expectAccessible(page);

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(menu).toBeFocused();

    // Picking a note opens it and closes the drawer.
    await menu.click();
    await drawer.getByRole("treeitem", { name: "First" }).click();
    await expect(page).toHaveURL(first);
    await expect(drawer).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
        "First",
    );
    await expect(
        page.getByRole("button", { name: "Show notes" }),
    ).toBeFocused();

    // Tapping beside it closes it.
    await menu.click();
    await page.mouse.click(380, 400);
    await expect(drawer).toHaveCount(0);

    // A search pick closes it, and Back does not open it again.
    await menu.click();
    await drawer.getByRole("combobox", { name: "Search notes" }).fill("Second");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
        "Second",
    );
    await expect(drawer).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(first);
    await expect(drawer).toHaveCount(0);
});

test("opens the notes of a public branch from the menu button", async ({
    page,
    browser,
}) => {
    // Published on a wide screen, read on a narrow one.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/notes");
    await page.getByRole("textbox", { name: "Note title" }).fill("Shared");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Share" }).click();
    await page.getByRole("button", { name: "Publish" }).click();
    const open = page.getByRole("link", { name: "Open page (new tab)" });
    await expect(open).toHaveAttribute("href", /\/@/);
    const href = (await open.getAttribute("href"))!;
    const reader = await (
        await browser.newContext({ viewport: { width: 390, height: 844 } })
    ).newPage();
    const response = await reader.goto(decodeURI(new URL(href).pathname));
    expect(response?.status()).toBe(200);

    const menu = reader.getByRole("button", {
        name: "Show notes in this branch",
    });
    const drawer = reader.getByRole("dialog", { name: "Notes in this branch" });
    await expect(drawer).toHaveCount(0);
    await menu.click();
    await expect(drawer.getByRole("link", { name: "Shared" })).toBeVisible();
    await reader.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(menu).toBeFocused();
});

test("keeps the sidebar as a column on wide screens", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/notes");
    await expect(page.getByRole("button", { name: "Show notes" })).toBeHidden();
    await expect(
        page.getByRole("complementary", { name: "Notes" }),
    ).toBeVisible();
});

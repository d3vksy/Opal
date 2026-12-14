import { expect, test, type Browser, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { newUsername, signIn } from "./session";

async function publishNote(page: Page, title: string, body: string) {
    await page.goto("/notes");
    await page.getByRole("textbox", { name: "Note title" }).fill(title);
    await page.getByRole("textbox", { name: "Note body" }).fill(body);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Share" }).click();
    await page.getByRole("button", { name: "Publish" }).click();
    const open = page.getByRole("link", { name: "Open page (new tab)" });
    await expect(open).toHaveAttribute("href", /\/@/);
    const href = (await open.getAttribute("href"))!;
    await page.keyboard.press("Escape");
    return decodeURI(new URL(href).pathname);
}

async function visit(browser: Browser, path: string) {
    const visitor = await (await browser.newContext()).newPage();
    const response = await visitor.goto(path);
    return { visitor, response };
}

test("publishes a note that a signed-out visitor can read", async ({
    page,
    context,
    browser,
}) => {
    const username = newUsername();
    await signIn(context, { username });
    const path = await publishNote(page, "Field notes", "Hello **world**");
    expect(path).toBe(`/@${username}/field-notes`);

    const { visitor, response } = await visit(browser, path);
    expect(response?.status()).toBe(200);
    await expect(
        visitor.getByRole("heading", { name: "Field notes" }),
    ).toBeVisible();
    await expect(visitor.locator("strong", { hasText: "world" })).toBeVisible();
    await expect(visitor.getByRole("link", { name: "Edit" })).toHaveCount(0);
    await expectAccessible(visitor);
});

test("sends the old link of a renamed note to its new one (308)", async ({
    page,
    context,
    browser,
}) => {
    const username = newUsername();
    await signIn(context, { username });
    const oldPath = await publishNote(page, "Draft plan", "v1");
    await page.getByRole("textbox", { name: "Note title" }).fill("Final plan");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    const visitor = await (await browser.newContext()).newPage();
    const redirect = await visitor.request.get(oldPath, { maxRedirects: 0 });
    expect(redirect.status()).toBe(308);
    expect(redirect.headers().location).toContain(`/@${username}/final-plan`);
    await visitor.goto(oldPath);
    await expect(visitor).toHaveURL(new RegExp(`/@${username}/final-plan$`));
});

test("answers 404 for every public page once they are switched off", async ({
    page,
    context,
    browser,
}) => {
    await signIn(context, { username: newUsername() });
    const path = await publishNote(page, "Open notes", "x");

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Public pages" }).click();
    const toggle = page.getByRole("switch", { name: "Public pages on" });
    // The switch flips at once; the setting is saved by a server action.
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await saved;

    // A reload reads the setting from the refreshed session cookie cache.
    await page.reload();
    await page.getByRole("button", { name: "Public" }).click();
    await expect(page.getByText(/Public pages are off/)).toBeVisible();

    const { visitor, response } = await visit(browser, path);
    expect(response?.status()).toBe(404);
    await expect(visitor).toHaveTitle("Page not found · Opal");
    await expectAccessible(visitor);
});

test("opens another page of a branch from its prefetch, then shows edits", async ({
    page,
    context,
    browser,
}) => {
    await signIn(context, { username: newUsername() });
    const path = await publishNote(page, "Guide", "intro");
    await page
        .getByRole("treeitem", { name: "Guide" })
        .click({ button: "right" });
    await page.getByRole("menuitem", { name: "New note inside" }).click();
    await page.getByRole("textbox", { name: "Note title" }).fill("Chapter");
    await page.getByRole("textbox", { name: "Note body" }).fill("first");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    const { visitor } = await visit(browser, path);
    const branch = visitor.getByRole("navigation", {
        name: "Notes in this branch",
    });
    await expect(branch.getByRole("link", { name: "Chapter" })).toBeVisible();
    await visitor.waitForLoadState("networkidle");
    // From here the server answers late: the page must come from the
    // prefetch the visible link already made.
    await visitor.route("**/*", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        await route.continue();
    });
    await branch.getByRole("link", { name: "Chapter" }).click();
    await expect(visitor.getByRole("heading", { name: "Chapter" })).toBeVisible(
        { timeout: 1000 },
    );
    await expect(visitor.getByText("first")).toBeVisible({ timeout: 1000 });
    await visitor.unrouteAll({ behavior: "ignoreErrors" });

    await page.getByRole("textbox", { name: "Note body" }).fill("second");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect
        .poll(async () => {
            await visitor.reload();
            return visitor.getByText("second").count();
        })
        .toBe(1);
});

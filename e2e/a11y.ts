import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** No WCAG 2.1 A/AA violations axe can find on the page as it is now. */
export async function expectAccessible(page: Page) {
    // After a client navigation the title streams in a moment later.
    await expect(page).toHaveTitle(/\S/);
    const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
    expect(
        violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`,
        ),
    ).toEqual([]);
}

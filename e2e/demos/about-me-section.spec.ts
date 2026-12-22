import { test, expect } from "@playwright/test";

test.describe("About section", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("sections run in order: hero, about, skills, what I do, projects, coffee, test track", async ({ page }) => {
    const order = await page.evaluate(() =>
      Array.from(document.querySelectorAll("body > section[id], body > footer[id]")).map((s) => s.id),
    );
    expect(order).toEqual(["hero", "bio", "stack", "about", "projects", "coffee", "track"]);
  });

  test("keeps the full story: lead, three paragraphs, four things built", async ({ page }) => {
    const bio = page.locator("#bio");
    await expect(bio.getByRole("heading", { name: "About me" })).toBeVisible();
    await expect(bio.locator(".bio__lead")).toContainText("teach people how to use it");
    await expect(bio.locator(".bio__cols p")).toHaveCount(3);
    await expect(bio.locator(".bio__list li")).toHaveCount(4);
    await expect(bio).toContainText("MCP registry");
    await expect(bio).toContainText("1-on-1 coaching");
  });

  test("follows the system theme, and the toggle overrides and remembers it", async ({ page }) => {
    const bg = () => page.locator("#bio").evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    expect(await bg()).toBe("rgb(255, 255, 255)");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    expect(await bg()).toBe("rgb(0, 0, 0)");
    await page.getByRole("button", { name: "Dark mode" }).click();
    expect(await bg()).toBe("rgb(255, 255, 255)");
    await page.reload();
    expect(await bg()).toBe("rgb(255, 255, 255)");
  });
});

import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const SITE = "https://jordanliebling.dev";
const paths = [...readFileSync("dist/sitemap.xml", "utf8").matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(SITE, ""));

test("the sitemap lists every page, with unique titles and descriptions", async ({ request }) => {
  expect(paths.length).toBeGreaterThanOrEqual(9);
  const seen = new Set<string>();
  for (const path of paths) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    for (const found of [/<title>(.*?)<\/title>/.exec(html)![1], /name="description" content="(.*?)"/.exec(html)![1]]) {
      expect(seen.has(found), found).toBe(false);
      seen.add(found);
    }
    expect(html).toContain(`rel="canonical" href="${SITE}${path}"`);
    expect(html).not.toMatch(/applied ai engineer/i);
    expect(html.match(/<h1/g)).toHaveLength(1);
  }
});

for (const path of paths) {
  test(`${path} has valid structured data, live internal links and fits a phone`, async ({ page, request }) => {
    await page.goto(path);
    for (const json of await page.locator('script[type="application/ld+json"]').allTextContents()) JSON.parse(json);
    const links = await page.locator("a[href]").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).href));
    for (const link of new Set(links.filter((l) => l.startsWith("http://localhost")))) {
      const url = new URL(link);
      const res = await request.get(url.pathname);
      expect(res.status(), link).toBe(200);
      if (url.hash) expect(await res.text(), link).toContain(`id="${url.hash.slice(1)}"`);
    }
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}`).toBeLessThanOrEqual(width);
      const clipped = await page.locator(".page-top h1, .prose h2, .glossary dt").evaluateAll((l) => l.filter((h) => h.scrollWidth > h.clientWidth + 1).map((h) => h.textContent));
      expect(clipped).toEqual([]);
    }
  });
}

test("inner pages keep the paint and theme picked on the home page", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => { localStorage.setItem("paint", "speed"); localStorage.setItem("theme", "dark"); });
  await page.goto("/about/");
  expect(await page.locator(".page-top").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(255, 203, 5)");
  expect(await page.locator("body").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(0, 0, 0)");
});

test("code samples are not indented by the page's own markup", async ({ page }) => {
  for (const path of ["/notes/ai-code-review/", "/projects/sysmon/"]) {
    await page.goto(path);
    expect(await page.locator("pre").first().textContent()).not.toMatch(/^[ \t]+\S/m);
  }
});

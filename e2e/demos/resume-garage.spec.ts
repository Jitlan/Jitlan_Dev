import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const URL = "/resume-garage/";
const onPaper = (page: Page) => page.locator(".paper .job li");
const start = async (page: Page) => {
  await page.goto(URL);
  await page.getByRole("button", { name: "Try it with an example" }).click();
};
const newJob = async (page: Page, name: string, post: string) => {
  await page.getByRole("button", { name: "+ New job version" }).click();
  await page.getByLabel("Name this version").fill(name);
  await page.getByLabel("Job post").fill(post);
};

test("build a generic resume from nothing, and it survives a reload", async ({ page }) => {
  await page.goto(URL);
  await page.getByRole("button", { name: "Start my resume" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Alex Tester");
  await page.getByLabel("Company").fill("Acme");
  await page.getByRole("button", { name: "Bullets", exact: true }).click();
  await page.getByPlaceholder(/Add bullets/).fill("- Shipped <b>one</b> #web\n\n\u2022 Shipped C# two\nRanked us #1");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".bank li")).toHaveCount(3);
  await expect(onPaper(page)).toHaveCount(0);
  await page.getByRole("checkbox", { name: /Shipped <b>one/ }).check();
  await page.reload();
  await expect(page.locator(".paper h1")).toHaveText("Alex Tester");
  await expect(onPaper(page)).toHaveText(["Shipped <b>one</b>"]); // tag is not printed, markup is only text
  await expect(page.getByRole("checkbox", { name: "Ranked us #1" })).toBeVisible();
});

test("swapping in a job version leaves the generic resume alone, and undo works", async ({ page }) => {
  await start(page);
  const generic = await onPaper(page).allTextContents();
  await newJob(page, "Acme, frontend", "");
  await onPaper(page).first().getByRole("button").click();
  const pick = page.locator(".swapper__pick").filter({ hasText: "accessibility checklist" });
  await pick.click();
  await expect(onPaper(page).first()).toContainText("accessibility checklist");
  await expect(page.locator(".board__status")).toContainText("1 bullet swapped in");
  await page.getByRole("button", { name: "Generic", exact: true }).click();
  expect(await onPaper(page).allTextContents()).toEqual(generic);
  await page.getByRole("button", { name: "Acme, frontend" }).click();
  await page.getByRole("button", { name: "Undo" }).first().click();
  expect(await onPaper(page).allTextContents()).toEqual(generic);
});

test("the job post picks the closest bullets and says why", async ({ page }) => {
  await start(page);
  await newJob(page, "Backend", "We need PostgreSQL, API design and Spring Boot services. Slow SQL queries are your enemy.");
  await page.getByRole("button", { name: "Pick the best matches" }).click();
  const jobs = page.locator(".paper .job");
  await expect(jobs.nth(0).locator("li")).toHaveCount(3);
  await expect(jobs.nth(0)).toContainText("PostgreSQL reporting API");
  await expect(jobs.nth(0)).toContainText("Spring Boot services");
  await expect(jobs.nth(1).locator("li").first()).toContainText("slow SQL queries");
  await page.getByRole("button", { name: "Bullets", exact: true }).click();
  await expect(page.locator(".bank").first().locator(".chips").first()).toContainText(/postgresql|spring/i);
});

test("deleting a bullet removes it everywhere, and undo brings it back", async ({ page }) => {
  await start(page);
  await newJob(page, "Other", "");
  await page.getByRole("button", { name: "Bullets", exact: true }).click();
  await page.getByRole("button", { name: /^Delete: Rebuilt the parts search/ }).click();
  await expect(onPaper(page)).toHaveCount(4);
  await page.getByRole("button", { name: "Generic", exact: true }).click();
  await expect(onPaper(page)).toHaveCount(4);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(onPaper(page)).toHaveCount(5);
});

test("a backup round-trips, and a wrong file changes nothing", async ({ page }) => {
  await start(page);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save backup" }).click();
  const file = await (await download).path();
  expect(JSON.parse(readFileSync(file, "utf8")).bullets).toHaveLength(11);
  await page.locator("#file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
  await expect(page.locator(".toast")).toContainText("Nothing was changed");
  await expect(onPaper(page)).toHaveCount(5);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator("#file").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: readFileSync(file) });
  await expect(onPaper(page)).toHaveCount(5);
});

test("a job version can have its own title, and falls back when empty", async ({ page }) => {
  await start(page);
  await newJob(page, "Lead", "");
  await page.getByLabel("Job title").fill("Lead Engineer");
  await expect(page.locator(".paper__title")).toHaveText("Lead Engineer");
  await page.getByLabel("Job title").fill("");
  await expect(page.locator(".paper__title")).toHaveText("Software Engineer");
});

test("prints only the resume, on one page, with real text", async ({ page }) => {
  await start(page);
  await expect(page.locator(".board__status")).toHaveText("Fits on one page.");
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".top")).toBeHidden();
  await expect(page.locator(".bench")).toBeHidden();
  await expect(page.locator(".paper .job li button").first()).toBeHidden();
  await expect(page.locator(".paper h1")).toBeVisible();
});

test("works on a phone: nothing scrolls sideways, edit and resume are one tap apart", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await expect(page.locator(".paper")).toBeHidden();
  await page.locator(".flip").getByRole("button", { name: "Resume" }).click();
  await expect(page.locator(".paper")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await onPaper(page).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("clicking another version straight after typing works the first time", async ({ page }) => {
  await start(page);
  await newJob(page, "Acme", "React");
  await page.getByRole("button", { name: "Generic", exact: true }).click();
  await expect(page.getByRole("button", { name: "Generic", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Job post")).toHaveCount(0);
});

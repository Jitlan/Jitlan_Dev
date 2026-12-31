import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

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

/* STAR ratings. Nothing here calls Claude: the page talks to a stand-in route, and the
   server module talks to a stand-in API. */
const rated = (text: string) => /\d/.test(text)
  ? { situation: "clear", task: "hinted", action: "clear", result: "clear", tip: "The number carries it.", rewrite: null }
  : { situation: "missing", task: "hinted", action: "clear", result: "missing", tip: "Say what changed.", rewrite: "Coached new developers, so [what got faster?]" };

test("rates bullets, ranks them, and leaves personal details out of the request", async ({ page }) => {
  let sent = "";
  await page.route("**/api/star", async (route) => {
    sent = route.request().postData()!;
    await route.fulfill({ json: { ratings: JSON.parse(sent).bullets.map((b: { text: string }) => rated(b.text)) } });
  });
  await start(page);
  await page.getByRole("button", { name: "Rate 11 bullets with STAR" }).click();
  await expect(page.locator(".starcard")).toHaveCount(11);
  expect(sent).toContain("Software Engineer");
  expect(sent).not.toMatch(/Robin|example\.com|555-0100|Lugnut/);
  await expect(page.getByRole("button", { name: "Every bullet is rated" })).toBeDisabled();

  const scores = () => page.locator(".bank").first().locator(".star strong").allTextContents();
  await page.getByLabel("Sort by").selectOption("star");
  expect(await scores()).toEqual([...(await scores())].sort((a, b) => parseFloat(b) - parseFloat(a)));
  expect((await scores())[0]).toBe("9.5/10");
  await page.getByLabel("Sort by").selectOption("fix");
  expect((await scores())[0]).toBe("4.5/10");

  // editing makes the old rating stale, and a reload keeps the others
  const item = page.locator(".bank li").filter({ hasText: "Coached three" });
  await item.getByText("See a rewrite").click();
  await item.getByRole("button", { name: /Edit this rewrite/ }).click();
  const box = page.getByLabel("Edit bullet");
  await expect(box).toHaveValue("Coached new developers, so [what got faster?] #mentoring");
  expect(await box.evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd))).toBe("[what got faster?]");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("still a blank");
  await expect(page.getByRole("button", { name: "Rate 1 bullet with STAR" })).toBeEnabled();
  await page.reload();
  await expect(page.locator(".starcard")).toHaveCount(10);
});

test("a failed rating says why, and typing is not lost while Claude reads", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/star", async (route) => { await held; await route.fulfill({ status: 401, json: { error: "No API key found." } }); });
  await start(page);
  await page.getByRole("button", { name: /^Rate 11/ }).click();
  const add = page.getByPlaceholder(/Add bullets/).first();
  await add.fill("half a thought");
  release();
  await expect(page.locator(".toast")).toContainText("No API key found");
  await expect(add).toHaveValue("half a thought");
  await expect(add).toBeFocused();
  await expect(page.getByRole("button", { name: /^Rate 11/ })).toBeEnabled();
});

test("the server sends a sound request, reads the reply, and guards the key", async () => {
  const requests: any[] = [];
  let reply: { status: number; body: unknown } = { status: 200, body: {} };
  const claude = createServer((req, res) => {
    let data = "";
    req.on("data", (d) => (data += d)).on("end", () => {
      requests.push({ headers: req.headers, body: JSON.parse(data) });
      res.writeHead(reply.status, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => claude.listen(0, "127.0.0.1", r));
  const port = 8100 + test.info().workerIndex;
  const app = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `http://127.0.0.1:${(claude.address() as any).port}` },
  });
  let log = "";
  app.stderr.on("data", (d) => (log += d));
  try {
    await new Promise((r) => app.stdout.once("data", r));
    const post = (body: unknown, headers = {}) => fetch(`http://127.0.0.1:${port}/resume-garage/api/star`, {
      method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
    });
    const message = (ratings: unknown, stop_reason = "end_turn") => ({
      id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", stop_reason, stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify({ ratings }) }],
    });
    const two = { bullets: [{ role: "Dev", text: "Secret first bullet" }, { role: "Dev", text: "Cut load time by 40%" }] };

    // out of order and one missing: matched by number, never by position
    reply = { status: 200, body: message([{ number: 2, ...rated("40") }]) };
    let res = await post(two);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ratings: [null, rated("40")] });
    const { headers, body } = requests[0];
    expect(headers.authorization).toBe("Bearer test-key");
    expect(body.model).toBe("claude-opus-5-6");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.output_config.format.schema.additionalProperties).toBe(false);

    for (const [status, error, want] of [[401, "authentication_error", /did not accept/], [429, "rate_limit_error", /Too many/], [400, "invalid_request_error", /credit balance/]] as const) {
      reply = { status, body: { type: "error", error: { type: error, message: "credit balance is too low" } } };
      res = await post(two);
      expect(res.status).toBe(status);
      expect((await res.json()).error).toMatch(want);
    }
    reply = { status: 200, body: message([], "refusal") };
    expect((await (await post(two)).json()).error).toMatch(/declined/);

    const calls = requests.length;
    expect((await post(two, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ bullets: [] })).status).toBe(400);
    expect((await post({ bullets: Array(26).fill(two.bullets[0]) })).status).toBe(400);
    expect(requests.length).toBe(calls); // none of those reached Claude
    expect(log).not.toMatch(/test-key|Secret first bullet/);
    expect((await fetch(`http://127.0.0.1:${port}/.env`)).status).toBe(404);
  } finally {
    app.kill();
    claude.close();
  }
});

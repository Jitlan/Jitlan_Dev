import { test, expect, type Page } from "@playwright/test";

const dialog = (page: Page) => page.locator("dialog.race");
const player = (page: Page) =>
  page.evaluate(async () => {
    const { player: p, state, clock } = (await import("/js/race/main.js" as string)).current().race;
    return { v: p.v, d: p.d, s: p.s, yaw: p.yaw, state, clock };
  });
/* Run the race ahead with the autopilot, without drawing it. */
const skip = (page: Page, seconds: number) =>
  page.evaluate(async (n) => {
    const [main, sim] = await Promise.all([import("/js/race/main.js" as string), import("/js/race/sim.js" as string)]);
    const race = main.current().race;
    race.auto = true;
    for (let i = 0; i < n * 120 && race.state !== "finished"; i++) sim.step(race, {}, 1 / 120);
    race.auto = false;
  }, seconds);
const start = async (page: Page, view: "First" | "Third") => {
  await page.locator(".tach:visible, .race-flags:visible").click();
  await page.getByRole("button", { name: new RegExp(`^${view} person`) }).click();
  await expect(dialog(page)).toHaveAttribute("data-state", "racing");
};
/* How many different colors a patch of the picture has. */
const variety = async (page: Page) => {
  const shot = (await page.locator(".race__view").screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    const px = new Uint32Array(c.getImageData(0, 0, img.width, img.height).data.buffer);
    return new Set(px).size;
  }, shot);
};

test.describe("race", () => {
  let errors: string[];
  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && /shader|webgl|race/i.test(m.text())) errors.push(m.text()); });
    await page.goto("/");
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test("nothing loads until the dial is pressed; Exit puts the page back", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.reload({ waitUntil: "networkidle" });
    expect(requests.filter((u) => u.includes("/race/"))).toEqual([]);
    await page.getByRole("button", { name: /press to race/i }).click();
    await expect(dialog(page)).toHaveAttribute("data-state", "menu");
    await expect(dialog(page).getByRole("heading", { name: "Figure eight" })).toBeVisible();
    await page.getByRole("button", { name: "Exit" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator(".tach")).toBeFocused();
    await page.locator(".tach").click();       // and it opens a second time
    await expect(dialog(page)).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
  });

  test("phones get flags under the color picker, clear of the name", async ({ page }) => {
    await expect(page.locator(".race-flags")).toBeHidden();
    for (const width of [320, 390, 820]) {
      await page.setViewportSize({ width, height: 700 });
      const flags = (await page.locator(".race-flags").boundingBox())!, picker = (await page.locator(".spec-toggle").boundingBox())!;
      const name = (await page.locator(".hero__name").boundingBox())!;
      expect(flags.width).toBeGreaterThanOrEqual(44);
      expect(flags.height).toBeGreaterThanOrEqual(44);
      expect(flags.y).toBeGreaterThan(picker.y + picker.height);
      expect(flags.y + flags.height).toBeLessThan(name.y + 12);
      expect(Math.abs(flags.x - picker.x)).toBeLessThan(2);
    }
  });

  test("keys drive the car: gas, then right is right", async ({ page }) => {
    await start(page, "Third");
    await page.keyboard.down("ArrowUp");
    await expect.poll(async () => (await player(page)).clock > 0 && (await player(page)).v, { timeout: 40000 }).toBeGreaterThan(4);
    const from = await player(page);
    await page.keyboard.down("ArrowRight");
    await expect.poll(async () => (await player(page)).d, { timeout: 20000 }).toBeGreaterThan(from.d + 1);
    expect((await player(page)).s).toBeGreaterThan(from.s);
  });

  test("the two views look different, and C switches between them", async ({ page }) => {
    await start(page, "Third");
    await expect(page.locator(".race__facts")).toBeVisible();
    const smooth = await variety(page);
    await page.keyboard.press("c");
    await expect(dialog(page)).toHaveAttribute("data-view", "first");
    await expect(page.locator(".race__facts")).toBeHidden();
    await page.waitForTimeout(500);
    const pixels = await variety(page);
    expect(pixels).toBeGreaterThan(50);            // something is drawn
    expect(smooth).toBeGreaterThan(pixels * 3);    // but from a small palette
    await page.keyboard.press("Escape");
    await page.locator(".tach").click();           // the choice is remembered
    await expect(page.getByRole("button", { name: /^First person/ })).toBeFocused();
  });

  test("pause holds the race still", async ({ page }) => {
    await start(page, "First");
    await dialog(page).getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
    const { clock } = await player(page);
    await page.waitForTimeout(400);
    expect((await player(page)).clock).toBe(clock);
    await page.getByRole("button", { name: "Resume" }).click();
    await expect.poll(async () => (await player(page)).clock).toBeGreaterThan(clock);
  });

  test("three laps give a result, a best lap and another go", async ({ page }) => {
    await start(page, "Third");
    await skip(page, 200);
    await expect(dialog(page)).toHaveAttribute("data-state", "finished", { timeout: 25000 });
    await expect(page.locator(".race__title")).toHaveText(/^(1st|2nd|3rd|4th|5th) of 5$/);
    await expect(page.locator(".race__text")).toContainText(/3 laps in 1:\d\d\.\d\. Best lap 0:3\d\.\d/);
    expect(Number(await page.evaluate(() => localStorage.getItem("race-best")))).toBeGreaterThan(20);
    await page.getByRole("button", { name: /^First person/ }).click();
    await expect(dialog(page)).toHaveAttribute("data-state", "racing");
    expect((await player(page)).clock).toBeLessThan(1);
  });

  test("the track is an uneven eight that bridges itself, and holds the car in", async ({ page }) => {
    const r = await page.evaluate(async () => {
      const [T, M] = await Promise.all([import("/js/race/track.js" as string), import("/js/race/sim.js" as string)]);
      const { S, over, step, length } = T.track;
      const race = M.createRace("signal", ["signal", "rubystone", "riviera", "speed", "mint"]);
      let out = 0;
      for (let i = 0; i < 120 * 60; i++) {          // a minute of flat-out bad driving
        M.step(race, { steer: Math.sin(i / 90) > 0 ? 1 : -1, gas: 1, brake: 0 }, 1 / 120);
        if (Math.abs(race.player.d) > T.sample(race.player.s).edge) out++;
        if (race.cars.some((c: { x: number; v: number }) => !Number.isFinite(c.x + c.v))) throw new Error("not a number");
      }
      return { gap: Math.hypot(S[0].x - S[over].x, S[0].z - S[over].z), rise: S[over].y - S[0].y, small: length - over * step, big: over * step, out };
    });
    expect(r.gap).toBeLessThan(2);
    expect(r.rise).toBeGreaterThan(6);
    expect(r.big / r.small).toBeGreaterThan(1.2);
    expect(r.out).toBe(0);
  });
});

test.describe("race on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("thumb buttons work the car, two at a time", async ({ page }) => {
    await page.goto("/");
    await page.locator(".race-flags").tap();
    await page.getByRole("button", { name: /^First person/ }).tap();
    const gas = page.locator('[data-pad="gas"]'), left = page.locator('[data-pad="left"]');
    await expect(gas).toBeVisible();
    for (const b of await page.locator("[data-pad], .race__tools button").all()) {
      const box = (await b.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    // the picture gives up room to the buttons without being squashed
    await expect.poll(() => page.locator(".race__view").evaluate((c: HTMLCanvasElement) =>
      Math.abs(c.width / c.height - c.clientWidth / c.clientHeight))).toBeLessThan(0.01);
    const at = async (l: typeof gas, id: number) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2, id }; };
    const cdp = await page.context().newCDPSession(page), one = await at(gas, 1), two = await at(left, 2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [one] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [one, two] });
    await expect(gas).toHaveClass(/is-down/);
    await expect(left).toHaveClass(/is-down/);
    await expect.poll(async () => (await player(page)).v, { timeout: 40000 }).toBeGreaterThan(3);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(gas).not.toHaveClass(/is-down/);
  });
});

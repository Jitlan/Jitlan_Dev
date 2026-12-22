import { test, expect, type Page } from "@playwright/test";

const needle = (page: Page) =>
  page.locator(".tach__needle").evaluate((g) => Number(/rotate\(([\d.]+)/.exec((g as SVGElement).style.transform)![1]));

test.describe("portfolio", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("the 3D drive and its game are gone", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.reload({ waitUntil: "networkidle" });
    expect(requests.filter((u) => /three|\/drive/.test(u))).toEqual([]);
    await expect(page.getByText(/engine start|classic view/i)).toHaveCount(0);
  });

  test("paint chips respray the page and the choice is remembered", async ({ page }) => {
    const hero = () => page.locator("#hero").evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect.poll(hero).toBe("rgb(35, 164, 85)");
    const riviera = page.getByRole("button", { name: "Riviera Blue" });
    await riviera.click();
    await expect.poll(hero).toBe("rgb(0, 149, 211)");
    await expect(riviera).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect.poll(hero).toBe("rgb(0, 149, 211)");
  });

  test("the rev counter revs when pressed, then settles back to idle", async ({ page }) => {
    await page.waitForTimeout(1500); // let the start-up sweep finish
    await expect.poll(() => needle(page)).toBe(162);
    await page.locator(".tach").focus();
    await page.keyboard.press("Enter");
    expect(await needle(page)).toBeGreaterThan(380);
    await expect.poll(() => needle(page)).toBe(162);
  });

  test("the hero holds still under the pointer", async ({ page }) => {
    const pixels = () => page.locator("#hero .flag").evaluate((c: HTMLCanvasElement) => c.toDataURL());
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const before = await pixels();
    await page.mouse.move(100, 100);
    await page.mouse.move(700, 300, { steps: 12 });
    expect(await pixels()).toBe(before);
  });

  test("five gauges hold all 44 skills and work from the keyboard", async ({ page }) => {
    await expect(page.locator(".stack__item")).toHaveCount(44);
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveCount(5);
    await expect(page.getByRole("tabpanel")).toContainText("Agent Teams");
    await page.getByRole("tab", { name: "AI engineering" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Data & infra" })).toBeFocused();
    await expect(page.getByRole("tabpanel")).toContainText("pgvector");
  });

  test("projects link out, and their names and screenshots fit", async ({ page }) => {
    const urls = ["https://votehound.com", "https://endorsements.app", "https://github.com/Jitlan/sysmon"];
    const cards = page.locator(".project-card");
    await expect(cards).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    for (const [i, url] of urls.entries()) {
      const card = cards.nth(i);
      await expect(card).toHaveAttribute("href", url);
      await expect(card).toHaveAttribute("rel", "noopener");
      await card.scrollIntoViewIfNeeded();
      await expect(card).toHaveClass(/visible/);
      await expect.poll(() => card.locator("img").evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(1000);
      const fits = await card.locator("h3").evaluate((h) => h.scrollWidth <= h.clientWidth);
      expect(fits).toBe(true);
    }
  });

  test("coffee has its own section, with the gear", async ({ page }) => {
    await expect(page.locator("#coffee").getByRole("heading", { name: /coffee/i })).toBeVisible();
    await expect(page.getByRole("img", { name: /coffee counter/i })).toBeVisible();
    await expect(page.locator("#coffee dd")).toHaveText(["Profitec Go", "Timemore 078S", "Fellow Stagg EKG", "Hario V60"]);
  });

  test("copy keeps to what should be public, and no resume is served", async ({ page, request }) => {
    expect((await request.get("/resources/JordanResumeApril2019.pdf")).status()).toBe(404);
    expect(await page.locator('a[href$=".pdf"]').count()).toBe(0);
    const words = await page.evaluate(() => [
      document.title,
      document.body.textContent,
      ...Array.from(document.querySelectorAll("meta[content]"), (m) => m.getAttribute("content")),
      ...Array.from(document.querySelectorAll("[aria-label]"), (e) => e.getAttribute("aria-label")),
      ...Array.from(document.querySelectorAll('script[type="application/ld+json"]'), (s) => s.textContent),
    ].join("\n"));
    expect(words).not.toMatch(/recruiter|warcraft|winterspring|L1 support|days to minutes|\b140\b|two (days|hours)|cheaper|lead developer/i);
  });

  test("the grinder grinds one dose, once, and gives no hint", async ({ page }) => {
    const counter = page.locator(".coffee__counter"), button = page.locator(".grind-hit");
    await button.scrollIntoViewIfNeeded();
    expect(await button.evaluate((b) => getComputedStyle(b).cursor)).toBe("auto");
    await button.click();
    await expect(counter).toHaveClass(/is-grinding/);
    await expect(counter).toHaveClass(/is-ground/);
    await button.click();
    await expect(counter).not.toHaveClass(/is-grinding/);
  });

  test("ends by saying the site is used to test new models", async ({ page }) => {
    const track = page.locator("#track");
    await expect(track.getByRole("heading", { name: "This site is my test track" })).toBeVisible();
    await expect(track).toContainText("I frequently use this portfolio to test what new models can do");
  });

  test("nothing scrolls sideways from phone to desktop", async ({ page }) => {
    for (const width of [320, 390, 820, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const clipped = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>(".section-title, .project-card h3, .role h3"))
          .filter((h) => h.scrollWidth > h.clientWidth + 1).map((h) => h.textContent),
      );
      expect(clipped).toEqual([]);
    }
  });

  test("on phones there is no dial, and the flag stays small", async ({ page }) => {
    for (const [width, height] of [[320, 568], [390, 664], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator(".tach")).toBeHidden();
      const name = (await page.locator(".hero__name").boundingBox())!;
      const nav = (await page.locator(".bar").boundingBox())!;
      expect(name.y).toBeGreaterThan(nav.y + nav.height);
      expect(name.y).toBeLessThan(height * 0.5);
    }
  });

  test("on phones the name spans the page: first name left, last name right", async ({ page }) => {
    for (const width of [320, 390, 430, 820]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => document.fonts.ready);
      const [first, last, copy] = await page.evaluate(() => {
        const ink = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
        const [a, b] = Array.from(document.querySelectorAll(".hero__name .line"), ink);
        const box = document.querySelector(".hero__copy")!.getBoundingClientRect();
        return [a, b, box].map((r) => ({ left: r.left, right: r.right }));
      });
      expect(Math.abs(first.left - copy.left)).toBeLessThan(width * 0.02);
      expect(Math.abs(last.right - copy.right)).toBeLessThan(width * 0.02);
    }
  });

  test("every profile button has its icon and its name", async ({ page }) => {
    for (const nav of ["Profiles", "Contact links"]) {
      const links = page.getByRole("navigation", { name: nav }).getByRole("link");
      await expect(links).toHaveText(["GitHub", "LinkedIn", "Hacker News", "Endorse me"]);
      for (const link of await links.all()) await expect(link.locator("svg")).toBeVisible();
    }
  });

  test("on phones the paints fold into one swatch that peeks and opens a picker", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const toggle = page.getByRole("button", { name: "Change colors" });
    const paints = page.locator("#paints");
    await expect(paints).toBeHidden();
    const peek = () => toggle.evaluate((b) => (b as HTMLElement).style.getPropertyValue("--peek"));
    await expect(toggle).toHaveClass(/is-peeking/);
    const first = await peek();
    await expect.poll(peek).not.toBe(first);

    await toggle.click();
    await expect(paints).toBeVisible();
    await expect(toggle).not.toHaveClass(/is-peeking/);
    const box = (await paints.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: "Speed Yellow" }).click();
    await expect.poll(() => page.locator("#hero").evaluate((h) => getComputedStyle(h).backgroundColor)).toBe("rgb(255, 203, 5)");
    await page.keyboard.press("Escape");
    await expect(paints).toBeHidden();
    await toggle.click();
    await page.mouse.click(200, 700);
    await expect(paints).toBeHidden();
  });

  for (const width of [390, 1440]) {
    test(`scrolling back up brings the color and light/dark picker along (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const spec = page.locator(".bar__spec");
      const home = (await spec.boundingBox())!;
      const go = (y: number) => page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
      await go(2500);
      await expect(spec).toBeHidden();
      await go(2300);
      await expect(spec).toBeInViewport({ ratio: 1 });
      const box = (await spec.boundingBox())!;
      expect(Math.abs(box.x - home.x)).toBeLessThan(2);

      if (width === 390) await page.getByRole("button", { name: "Change colors" }).click();
      await page.getByRole("button", { name: "Speed Yellow" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-paint", "speed");
      const theme = await page.locator("html").getAttribute("data-theme");
      await page.locator(".theme-toggle").click();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", theme!);

      await go(2700);
      await expect(spec).toBeHidden();
      await go(0);
      await expect(spec).toBeVisible();
      await expect.poll(async () => Math.abs((await spec.boundingBox())!.y - home.y)).toBeLessThan(2);
    });
  }

  test("on wide screens the paints are always out", async ({ page }) => {
    await expect(page.locator("#paints")).toBeVisible();
    await expect(page.locator(".spec-toggle")).toBeHidden();
  });

  test("the color reads down the skills on a timer, and ignores the pointer", async ({ page }) => {
    await page.locator("#stack").scrollIntoViewIfNeeded();
    const lit = page.locator(".stack__group:not([hidden]) .is-read");
    const items = page.locator(".stack__group:not([hidden]) .stack__item");
    await page.getByRole("tab", { name: "APIs" }).click();
    await expect(lit).toHaveText("REST APIs");
    await items.last().hover();
    expect(await page.evaluate(() => Array.from(document.styleSheets).flatMap((s) => { try { return Array.from(s.cssRules); } catch { return []; } })
      .some((r) => /stack__item[^,]*:hover/.test(r.cssText)))).toBe(false);
    await expect(lit).toHaveText("Microservices");
    await expect(lit).toHaveText("Claude API");
    await expect(lit).toHaveCount(1);
    // the last line hands back to the first
    await expect(lit).toHaveText("Stripe", { timeout: 6000 });
    await expect(lit).toHaveText("REST APIs");
  });

  test("with reduced motion the skills hold still", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await page.locator("#stack").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await expect(page.locator(".stack__group:not([hidden]) .is-read")).toHaveText("Prompt & Harness Design");
  });

  test("gauges are labelled, and nudge until one is picked", async ({ page }) => {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator(".gauge__label")).toHaveText(["Code", "APIs", "AI engineering", "Data & infra", "Tools"]);
      for (const label of await page.locator(".gauge__label").all()) await expect(label).toBeVisible();
      const clipped = await page.locator(".gauge__label").evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth).length);
      expect(clipped).toBe(0);
    }
    const bar = page.locator(".gauges");
    await bar.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.querySelector(".gauges")!.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(bar).toHaveClass(/is-nudging/);
    await page.getByRole("tab", { name: "Tools" }).click();
    await expect(bar).not.toHaveClass(/is-nudging/);
    await expect(page.getByRole("tabpanel")).toContainText("Claude Code");
  });

  test("little 911s uncover the headings, then leave", async ({ page }) => {
    const title = page.locator("#bio .section-title");
    await expect(title).not.toHaveClass(/is-revealed/);
    await expect(page.locator("#bio .driveby__car")).toHaveCount(5);
    await page.evaluate(() => document.querySelector("#bio")!.scrollIntoView({ behavior: "instant" }));
    await expect(title).toHaveClass(/is-revealed/);
    await expect(title.locator(".driveby__car")).toHaveCount(0);
    expect(await title.locator(".driveby__mark").evaluate((m) => getComputedStyle(m).clipPath)).toBe("none");
  });

  test("on wider screens the dial stays clear of the name", async ({ page }) => {
    for (const [width, height] of [[860, 700], [900, 700], [1024, 768], [1280, 640], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const overlap = await page.evaluate(() => {
        const c = document.querySelector(".tach")!.getBoundingClientRect();
        const r = c.width / 2, cx = c.x + r, cy = c.y + r;
        return Math.max(...Array.from(document.querySelectorAll(".hero__name .line")).map((l) => {
          const range = document.createRange();
          range.selectNodeContents(l);
          const b = range.getBoundingClientRect();
          const y = Math.min(Math.max(cy, b.top), b.bottom);
          return r - Math.hypot(cx - b.right, cy - y);
        })) / r;
      });
      expect(overlap, `${width}x${height}`).toBeLessThan(0.18); // may touch the rim, never the numerals
    }
  });

  test("ticker has its 8 items, two flagged new, and can be paused", async ({ page }) => {
    const track = page.locator(".ticker__track").first();
    await expect(track.locator(".ticker__item")).toHaveCount(8);
    await expect(track.locator(".ticker__item--new")).toHaveCount(2);
    await page.locator(".ticker__pause").click();
    expect(await track.evaluate((el) => getComputedStyle(el).animationPlayState)).toBe("paused");
  });

  test("the night walk moves, and can be paused", async ({ page }) => {
    await expect(page.getByRole("img", { name: /walk on a snowy night/i })).toHaveCount(1);
    const layer = page.locator(".night__layer--near");
    const x = () => layer.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).e);
    const state = () => layer.evaluate((el) => getComputedStyle(el).animationPlayState);
    await page.evaluate(() => document.querySelector(".night")!.scrollIntoView({ behavior: "instant" }));
    await expect.poll(state).toBe("running");
    const from = await x();
    await expect.poll(x).toBeLessThan(from - 20);
    await page.locator(".night__pause").click();
    expect(await state()).toBe("paused");
  });

  test("landscape art loads", async ({ page, request }) => {
    for (const name of ["far", "mid", "near", "front", "snow"])
      expect((await request.get(`/assets/night/${name}.svg`)).status()).toBe(200);
  });

  test("reduced motion: the pattern is drawn, the dial holds still", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    const painted = await page.locator("#hero .flag").evaluate((c: HTMLCanvasElement) =>
      c.getContext("2d")!.getImageData(0, 0, c.width, 60).data.some((v, i) => i % 4 === 3 && v > 0));
    expect(painted).toBe(true);
    await expect(page.locator(".driveby__car")).toHaveCount(0);
    await expect(page.locator("#bio .section-title")).toHaveClass(/is-revealed/);
    const rest = await needle(page);
    await page.locator(".tach").click();
    await page.waitForTimeout(300);
    expect(await needle(page)).toBe(rest);
  });
});

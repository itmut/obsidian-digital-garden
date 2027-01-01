const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
  });
  try {
    const p = await b.newPage({ isMobile: true, hasTouch: true });
    p.setDefaultTimeout(4500);
    await p.route("https://atlas.test/**", (r) =>
      r.fulfill({
        path: r.request().url().endsWith(".json")
          ? "docs/atlas.json"
          : "docs/index.html",
      }),
    );
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [390, 844],
      [430, 932],
      [844, 390],
    ]) {
      await p.setViewportSize({ width, height });
      await p.goto("https://atlas.test/");
      await p.waitForSelector(".dot");
      await p.waitForTimeout(430);
      const check = async () =>
        assert(
          await p.evaluate(() =>
            Array.from(
              document.querySelectorAll("header,nav,.inner,aside"),
            ).every((e) => e.scrollWidth <= e.clientWidth + 1),
          ),
        );
      await check();
      const dot = p.locator(".dot").first();
      const title = await dot.getAttribute("aria-label");
      await dot.tap();
      await p.waitForSelector("aside");
      await check();
      assert.equal(
        await p.locator(".sheetGrip").getAttribute("aria-expanded"),
        "false",
      );
      await p.locator(".sheetGrip").tap();
      assert(await p.locator("aside.expanded").isVisible());
      await p.locator(".panelTop button").tap();
      await p.locator(".global input").fill(title);
      await p.locator(".global .result").first().tap();
      await p.waitForSelector("aside");
      await check();
      console.log(width, height, "ok");
    }
  } finally {
    await b.close();
  }
})();

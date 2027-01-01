const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { spawn } = require("node:child_process"),
  { chromium } = require("playwright");
const { once } = require("node:events");
const port =
  process.env.TEST_PORT || String(18000 + Math.floor(Math.random() * 2000));
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), "coss-test-"));
const url = "http://127.0.0.1:" + port,
  headers = { "x-atlas": "1" };
const { validate } = require("./schema.mjs");
const initial = require("./seed.json");
const sample = Array.from({ length: 200 }, (_, i) => ({
  id: "m" + i,
  title: "тема " + i,
  group: "группа " + (i % 4),
  body: "текст " + i,
  tint: i % 7,
  x: ((i % 16) - 8) * 150,
  y: (Math.floor(i / 16) - 6) * 125,
  links: i < 199 ? ["m" + (i + 1)] : [],
}));
const getPublic = async () => await (await fetch(url + "/public")).json();
const file = (rows) => ({
  name: "stress.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(rows)),
});
async function run() {
  let browser, server;
  const errors = [];
  try {
    validate(sample);
    assert.throws(() => validate([sample[0]]));
    assert.throws(() => validate([...initial, initial[0]]));
    server = spawn(process.execPath, ["server.cjs"], {
      env: { ...process.env, PORT: port, OWNER_KEY: "", ATLAS_DIR: dbDir },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const hello = await Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(() => {
        throw Error("server not started");
      }),
    ]);
    const code = fs.readFileSync(path.join(dbDir, "owner.key"), "utf8");
    assert.equal(code.length, 20);
    assert(hello[0].toString().includes("/edit coss " + code));
    assert.equal((await fetch(url + "/private", { headers })).status, 403);
    assert.equal(
      (await fetch(url + "/private", { method: "POST", headers, body: "{}" }))
        .status,
      403,
    );
    assert.equal(
      (
        await fetch(url + "/login", {
          method: "POST",
          headers: { ...headers, authorization: "Bearer invalid" },
        })
      ).status,
      403,
    );
    assert.equal((await getPublic()).length, initial.length);
    console.log("ok: isolated database, permissions, schema");
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || undefined,
    });
    let page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
    });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(url);
    const byId = (i) => page.locator('[data-topic="' + i + '"]');
    const focus = page.locator(".global input");
    async function query(text) {
      await focus.fill(text);
      await focus.press("Enter");
    }
    const el = (s) => page.locator(s);
    const click = async (title) =>
      page.getByTitle(title, { exact: true }).click();
    const pt = async (i) => {
      let b = await byId(i).boundingBox();
      return { x: b.x + b.width * 0.5, y: b.y + b.height * 0.5 };
    };
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    async function drag(i, dx, dy) {
      let a = await pt(i);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(a.x + dx, a.y + dy, { steps: 10 });
      await page.mouse.up();
      await page.mouse.move(70, 98);
      await page.waitForTimeout(380);
    }
    await byId("0").waitFor();
    assert.equal(await el(".edit").count(), 0);
    const original = await pt(0),
      start = await pt(2);
    assert.equal(await el(".appearance,.tabs").count(), 0);
    const b = await focus.boundingBox();
    assert(b.x > 0 && b.x + b.width <= 1440);
    await page.mouse.move(original.x, original.y);
    await page.mouse.down();
    await page.mouse.move(original.x + 172, original.y - 30, { steps: 10 });
    await page.waitForTimeout(100);
    assert(distance(await pt(2), start) > 6);
    assert(distance(await pt(0), original) > 150);
    await page.mouse.up();
    await page.mouse.move(70, 98);
    await page.waitForFunction(
      ([x, y]) => {
        const r = document
          .querySelector('[data-topic="0"]')
          .getBoundingClientRect();
        return Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y) < 0.3;
      },
      [original.x, original.y],
    );
    assert.equal(
      await el(".board").evaluate((e) => getComputedStyle(e).backgroundImage),
      "none",
    );
    assert.equal(await el(".dot svg,header kbd").count(), 0);
    assert.equal(
      await el("header a").getAttribute("href"),
      "https://t.me/cossium",
    );
    const zoom = async () => parseFloat(await el("nav .pct").textContent());
    const old = await zoom();
    const slopes = new Set();
    for (const n of initial)
      for (const child of n.links) {
        const a = await pt(n.id),
          b = await pt(child);
        assert(Math.abs(distance(a, b) / (old / 100) - 142) < 6);
        slopes.add(
          Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI),
        );
      }
    assert(slopes.size >= 15);
    await el(".pct").dblclick();
    await el("input.pct").fill("125");
    await el("input.pct").press("Enter");
    await page.waitForTimeout(330);
    assert.equal(await zoom(), 125);
    await click("показать весь граф");
    await page.waitForTimeout(400);
    await click("приблизить");
    await page.waitForTimeout(330);
    assert((await zoom()) > old);
    const range = el("nav input[type=range]");
    const leaf = byId(13).locator(".caption");
    const opacity = () =>
      leaf.evaluate((e) => Number(getComputedStyle(e).opacity));
    await page.mouse.move(110, 110);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(370);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(370);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(450);
    assert((await opacity()) > 0 && (await opacity()) < 1);
    await range.press("End");
    await page.waitForTimeout(330);
    assert.equal(await opacity(), 1);
    await range.press("Home");
    await page.waitForTimeout(330);
    assert.equal(await opacity(), 0);
    await page.reload();
    await byId(0).waitFor();
    assert.equal(await range.inputValue(), "0");
    await el(".level button").click();
    assert.equal(await range.inputValue(), "50");
    await click("показать весь граф");
    await query("ДНЕВНИК ОШИБОК");
    await el("aside h1").waitFor();
    assert.equal(await el("h1").textContent(), "дневник ошибок");
    assert(page.url().endsWith("#9"));
    await focus.fill("/edit coss xyz");
    assert.equal(await focus.getAttribute("type"), "text");
    await click("закрыть");
    await query("/edit coss " + code);
    await el(".edit").waitFor();
    await page.reload();
    await el(".edit").waitFor();
    console.log(
      "ok: public spring drag, no public writes, search, login persists",
    );

    await page.waitForFunction(
      () => document.querySelector(".saved span").innerText === "сохранено",
    );
    const current = async () =>
      await page.evaluate(
        async () =>
          await (
            await fetch("/private", { headers: { "x-atlas": "1" } })
          ).json(),
      );
    console.log(
      "ok: branch spread & length, clean canvas, zoom fade, label preference, channel",
    );
    const center = await focus.boundingBox();
    assert(center.width > 350);
    assert.equal(await page.title(), "coss.атлас");
    for (const width of [1024, 1280, 1440, 1920, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      assert(
        await page.evaluate(() => {
          let end = 0;
          return [".wordmark", ".total", ".global", "nav", ".bar"].every(
            (s) => {
              let b = document.querySelector(s).getBoundingClientRect();
              let ok = b.left >= end && b.right <= innerWidth;
              end = b.right;
              return ok;
            },
          );
        }),
      );
    }
    await page.waitForTimeout(800);
    assert.equal(await el(".board").count(), 1);
    await click("направление связей");
    const point = await pt(3),
      other = await pt(1);
    await drag(3, 68, -29);
    const moved = await pt(3);
    assert(distance(moved, { x: point.x + 68, y: point.y - 29 }) < 2);
    assert(distance(await pt(1), other) < 1);
    async function link(a, b) {
      let s = await pt(a),
        t = await pt(b);
      await page.mouse.move(s.x, s.y);
      await page.mouse.down({ button: "right" });
      await page.mouse.move(t.x, t.y, { steps: 10 });
      await page.mouse.up({ button: "right" });
      await page.keyboard.press("Control+s");
      await page.waitForFunction(
        () => document.querySelector(".saved span").innerText === "сохранено",
      );
    }
    await link(3, 1);
    assert((await current()).data[3].links.includes("1"));
    await link(1, 3);
    assert(!(await current()).data[3].links.includes("1"));
    assert((await current()).data[1].links.includes("3"));
    await page.reload();
    await byId(3).waitFor();
    assert.equal(await el("nav .mode").getAttribute("aria-pressed"), "true");
    assert(distance(await pt(3), moved) < 2);
    console.log(
      "ok: editor drag, right-button link, reverse, reload, arrow preference",
    );
    await click("новая тема");
    await el(".titleInput").fill("другая ветка");
    await el("textarea").fill("интересный текст");
    await el("textarea").evaluate((t) => {
      t.setSelectionRange(10, 10);
      t.dispatchEvent(new Event("select", { bubbles: true }));
    });
    await el("textarea").blur();
    await el(".writebar input[type=file]").setInputFiles({
      name: "pixel.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    });
    await el("aside img").waitFor();
    assert.equal(await el("textarea").count(), 2);
    assert.equal(await el("textarea").first().inputValue(), "интересный");
    const upload = el(".nodephoto input[type=file]");
    const pic = {
      name: "small.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    };
    await page.waitForTimeout(420);
    const beforePhoto = await el(".dot.picked .tile").boundingBox();
    await upload.setInputFiles(pic);
    await el(".crop button.on").last().click();
    await el(".tile.photo img").waitFor();
    assert.equal(
      (await el(".tile.photo").boundingBox()).width,
      beforePhoto.width,
    );
    await click("убрать фото узла");
    assert.equal(await el(".tile.photo img").count(), 0);
    await page.waitForTimeout(420);
    await upload.setInputFiles(pic);
    await el(".crop button.on").last().click();
    await el(".tile.photo img").waitFor();
    assert.equal(
      (await el(".tile.photo").boundingBox()).width,
      beforePhoto.width,
    );
    await click("разделы и цвета");
    await el(".groupmenu button").filter({ hasText: "общество" }).click();
    assert.equal(await el(".sections input").inputValue(), "общество");
    assert.equal(
      await el(".sample i").evaluate((e) => e.style.background),
      "rgb(117, 172, 255)",
    );
    await click("цвет узла");
    assert.equal(await el(".chips button").count(), 108);
    await page.getByLabel("код цвета").fill("#3AD199");
    await click("сохранить цвет");
    await el(".apply").click();
    await page.keyboard.press("Control+s");
    await page.waitForFunction(
      () => document.querySelector(".saved span").innerText === "сохранено",
    );
    const draft = await current();
    assert.equal(draft.data.filter((t) => t.color === "#3ad199").length, 6);
    assert(draft.data.at(-1).cover.startsWith("data:image/webp"));
    assert.equal(draft.data.at(-1).color, "#3ad199");
    assert.equal(draft.data.at(-1).pictures[0].at, 10);
    assert.equal(draft.data.length, initial.length + 1);
    assert.equal(draft.data.at(-1).title, "другая ветка");
    assert.equal((await getPublic()).length, initial.length);
    await click("сохранить и опубликовать");
    await page.waitForFunction(
      () => document.querySelector(".saved span").innerText === "сохранено",
    );
    assert.equal((await getPublic()).length, initial.length + 1);
    assert.equal(
      await page.evaluate(
        async (data) =>
          (
            await fetch("/private", {
              method: "POST",
              headers: { "x-atlas": "1" },
              body: JSON.stringify(data),
            })
          ).status,
        draft,
      ),
      409,
    );
    await click("удалить тему");
    assert.equal(await el(".dot").count(), initial.length);
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Control+z");
      await page.keyboard.press("Control+Shift+z");
    }
    assert.equal(await el(".board").count(), 1);
    assert.equal(await el("header nav").count(), 1);
    assert.equal(await el(".dot").count(), initial.length);
    await page.keyboard.press("Control+Shift+z");
    assert.equal(await el(".dot").count(), initial.length);
    await click("действия");
    const dl = page.waitForEvent("download");
    await el(".popup").getByText("экспорт json").click();
    const exported = JSON.parse(
      fs.readFileSync(await (await dl).path(), "utf8"),
    );
    assert.equal(exported.length, initial.length);
    await el(".popup input[type=file]").setInputFiles(file(sample));
    await byId("m100").waitFor();
    console.log(
      "ok: create, image, change, save vs publish, conflict, delete, no graph undo/redo, export, import",
    );
    await query("тема 100");
    await el("aside").waitFor();
    await page.waitForTimeout(450);
    assert.equal(await el(".tabs").count(), 0);
    const q = el(".inline input");
    const w = async () =>
      await byId("m100")
        .locator(".tile")
        .evaluate((e) => e.getBoundingClientRect().width);
    const size = await w();
    assert.equal(await el(".inline .result").count(), 0);
    await q.fill("тема");
    assert.equal(await el(".inline .result").count(), 5);
    await q.press("ArrowDown");
    assert.equal(
      await el(".inline .result.chosen").evaluate((e) =>
        e
          .querySelector("div")
          .textContent.replace(e.querySelector("small").textContent, ""),
      ),
      "тема 1",
    );
    await q.fill("тема 199");
    await q.press("Enter");
    await page.waitForTimeout(100);
    assert((await w()) > size);
    assert.equal(await el(".connected").count(), 3);
    await q.fill("тема 199");
    assert.equal(await el(".inline .result").count(), 0);
    await el(".connected")
      .filter({ hasText: "тема 199" })
      .getByTitle("разъединить")
      .click();
    await page.waitForTimeout(100);
    assert(Math.abs((await w()) - size) < 0.01);
    for (let i = 170; i < 177; i++) {
      await q.fill("тема " + i);
      await q.press("Enter");
    }
    assert.equal(await el(".connected").count(), 5);
    await click("следующие связи");
    assert.equal(await el(".connected").count(), 4);
    await el(".near>input").fill("176");
    assert.equal(await el(".connected").count(), 1);
    await page.keyboard.press("Control+s");
    await page.waitForFunction(
      () => document.querySelector(".saved span").innerText === "сохранено",
    );
    assert.equal((await current()).data.length, 200);
    console.log(
      "ok: 200 topics, 5 search hits, keyboard, link/unlink, node sizing, pagination, filter",
    );
    await page.keyboard.press("Control+s");
    await page.waitForFunction(
      () => document.querySelector(".saved span").innerText === "сохранено",
    );
    await click("действия");
    await el(".popup").getByText("история версий").click();
    await el(".popup>button").last().click();
    await byId(0).waitFor();
    assert.equal(await el(".dot").count(), initial.length);
    await click("действия");
    await el(".popup").getByText("выйти из редактора").click();
    await page.waitForSelector("main:not(.admin) .dot");
    assert.equal(await el(".dot").count(), initial.length + 1);
    await query("другая ветка");
    await el(".tile.photo img").waitFor();
    await el("figure img").click();
    await el(".lightbox").click();
    for (const width of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth === innerWidth,
        ),
      );
    }
    console.log("ok: inline images, palette, history, logout, desktop widths");
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    if (server && server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
    fs.rmSync(dbDir, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

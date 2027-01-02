const { chromium } = require("playwright"),
  fs = require("fs");
(async () => {
  let b = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
  });
  try {
    for (let mult of [1, 4]) {
      let p = await b.newPage({ viewport: { width: 1366, height: 768 } });
      let data = JSON.parse(fs.readFileSync("docs/atlas.json"));
      let all = Array.from({ length: mult }, (_, i) =>
        data.map((t) => ({
          ...t,
          x: t.x + (i % 2) * 5600,
          y: t.y + Math.floor(i / 2) * 4300,
          id: i + "_" + t.id,
          links: t.links.map((k) => i + "_" + k),
        })),
      ).flat();
      await p.route("https://atlas.test/**", (r) =>
        r.request().url().endsWith(".json")
          ? r.fulfill({ json: all })
          : r.fulfill({ path: process.argv[2] || "docs/index.html" }),
      );
      await p.goto("https://atlas.test/");
      await p.waitForSelector(".dot");
      await p.waitForTimeout(600);
      console.log(
        "nodes, starting and ending zoom, elapsed ms, median ms, p95 ms, frames >28 ms",
        all.length,
        await p.evaluate(async () => {
          const board = document.querySelector(".board"),
            frame = () => new Promise(requestAnimationFrame);
          let t = await frame(),
            arr = [],
            start = t,
            orig = document.querySelector(".pct").innerText;
          let last = start;
          for (let i = 0; i < 70; i++) {
            board.dispatchEvent(
              new WheelEvent("wheel", {
                clientX: 655,
                clientY: 428,
                deltaY: i < 35 ? -25 : 25,
                cancelable: true,
              }),
            );
            let a = await frame();
            arr.push(a - last);
            last = a;
          }
          await new Promise((r) => setTimeout(r, 450));
          arr.sort((a, b) => a - b);
          return [
            orig,
            document.querySelector(".pct").innerText,
            Math.round(last - start),
            Math.round(arr[35]),
            Math.round(arr[66]),
            arr.filter((n) => n > 28).length,
          ];
        }),
      );
      await p.close();
    }
  } finally {
    await b.close();
  }
})();

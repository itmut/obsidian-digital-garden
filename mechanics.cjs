const fs = require("node:fs");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");
async function run() {
  const code = stripTypeScriptTypes(fs.readFileSync("engine.ts", "utf8"));
  const { equilibrium, L } = await import(
    "data:text/javascript;base64," + Buffer.from(code).toString("base64")
  );
  const initial = require("./seed.json");
  const coords = (rows) =>
    equilibrium(rows).points.map((p) => [p.id, p.x, p.y]);
  assert.deepEqual(
    coords(initial),
    coords(initial.map((p, i) => ({ ...p, x: 0, y: i * 300 }))),
  );
  const [a, b] = initial;
  for (const x of [1, 30, 200, 800, 40000]) {
    const pose = equilibrium([
      { ...a, links: [b.id] },
      { ...b, x, links: [] },
    ]);
    const p = pose.byId.get(b.id);
    assert(Math.abs(Math.hypot(p.x, p.y) - L) < 0.01);
  }
  for (const n of [200, 500]) {
    for (const kind of ["tree", "star", "chain"]) {
      const rows = Array.from({ length: n }, (_, i) => ({
        id: String(i),
        links:
          i === 0
            ? []
            : [
                String(
                  kind === "tree"
                    ? Math.floor((i - 1) / 3)
                    : kind === "star"
                      ? 0
                      : i - 1,
                ),
              ],
        x: 0,
        y: 0,
      }));
      const { points, edges } = equilibrium(rows);
      assert.equal(points.length, n);
      assert.equal(edges.length, n - 1);
      for (const p of points) {
        assert(Number.isFinite(p.x) && Number.isFinite(p.y));
        for (const q of points)
          if (q !== p) assert(Math.hypot(p.x - q.x, p.y - q.y) > 40);
      }
      console.log(kind, n, "ok");
    }
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

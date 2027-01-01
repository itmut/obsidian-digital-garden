process.chdir(__dirname);
const { gh, repo, api } = require("./publish.cjs");
try {
  if (
    gh("api", "--hostname", "github.com", "user", "--jq", ".login") !== "itmut"
  )
    throw Error("выбери аккаунт itmut");
  if (api("").default_branch !== "main") throw Error("нужна ветка main");
  if (process.argv.includes("--pages")) {
    api("/pages", { source: { branch: "main", path: "/docs" } }, "POST");
  }
  console.log(
    "публичная страница после сборки https://itmut.github.io/obsidian-digital-garden/",
  );
  process.env.ATLAS_GITHUB = "1";
  require("./server.cjs");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}

const { execFileSync } = require("node:child_process");
const repo = "itmut/obsidian-digital-garden";
function gh(...args) {
  return execFileSync("gh", args, { encoding: "utf8", timeout: 30000 }).trim();
}
function api(route, payload, method = "PUT") {
  const args = ["api", "--hostname", "github.com", "repos/" + repo + route];
  if (payload) args.push("-X", method, "--input", "-");
  return JSON.parse(
    execFileSync("gh", args, {
      input: payload ? JSON.stringify(payload) : undefined,
      encoding: "utf8",
      timeout: 45000,
      maxBuffer: 24000000,
    }),
  );
}
function publish(data, call = api) {
  const root = call("/contents?ref=main");
  const file = root.some((v) => v.name === "docs")
    ? call("/contents/docs?ref=main").find((v) => v.name === "index.html")
    : null;
  const content = Buffer.from(require("./public.cjs")(data)).toString("base64");
  const result = call("/contents/docs/index.html", {
    branch: "main",
    message: "coss.атлас — публикация",
    sha: file?.sha,
    content,
  });
  if (!result?.commit?.sha) throw Error("нет подтверждения github");
}
module.exports = { gh, repo, publish, api };

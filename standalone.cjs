const fs = require("fs"),
  crypto = require("crypto");
const files = fs.readdirSync("dist/assets");
const bundle = (ext) =>
  fs.readFileSync("dist/assets/" + files.find((n) => n.endsWith(ext)), "utf8");
const pass = crypto.randomBytes(15).toString("base64url");
const demo = {
  hash: crypto.createHash("sha256").update(pass).digest("hex"),
  data: JSON.parse(fs.readFileSync("seed.json", "utf8")),
};
const html = fs
  .readFileSync("index.html", "utf8")
  .replace("</head>", () => "<style>" + bundle(".css") + "</style></head>")
  .replace(
    '<script type=module src="/src.tsx"></script>',
    () =>
      "<script>window.offline=" +
      JSON.stringify(demo).replaceAll("<", "\\u003c") +
      "</script><script type=module>" +
      bundle(".js").replaceAll("</script", "<\\/script") +
      "</script>",
  );
const credits =
  "\n<!--\n" +
  fs.readFileSync("THIRD-PARTY.txt", "utf8").replaceAll("--", "–") +
  "\n-->\n";
fs.writeFileSync("coss-studio-v6.html", html + credits);
console.log("/edit coss " + pass);

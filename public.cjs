const fs = require("fs");
module.exports = function (data) {
  const demo = { public: true, hash: "61ae54b9f83f36a053c09fe386983885be5f0a90c69c8026dca9df4a78a27270", data: [] };
  const files = fs.readdirSync("dist/assets");
  const bundle = (ext) =>
    fs.readFileSync(
      "dist/assets/" + files.find((n) => n.endsWith(ext)),
      "utf8",
    );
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
  return html + credits;
};

if (require.main === module) {
  fs.writeFileSync("docs/index.html", module.exports());
}

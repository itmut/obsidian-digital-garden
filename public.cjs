const fs = require("fs");
module.exports = function (data) {
  const demo = { public: true, data };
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

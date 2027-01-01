const fs = require("node:fs"),
  http = require("node:http"),
  crypto = require("node:crypto"),
  path = require("node:path");
const { DatabaseSync } = require("node:sqlite"),
  { validate } = require("./schema.mjs");
const folder = process.env.ATLAS_DIR || __dirname;
const port = Number(process.env.PORT || 4173),
  host = "127.0.0.1:" + port;
const db = new DatabaseSync(path.join(folder, "atlas.db"));
const keyfile = path.join(folder, "owner.key");
if (!process.env.OWNER_KEY && !fs.existsSync(keyfile))
  fs.writeFileSync(keyfile, crypto.randomBytes(15).toString("base64url"), {
    flag: "wx",
    mode: 0o600,
  });
const key = process.env.OWNER_KEY || fs.readFileSync(keyfile, "utf8").trim();
if (!/^[a-zA-Z0-9_-]{20}$/.test(key))
  throw Error("OWNER_KEY: требуется ровно 20 знаков a-z A-Z 0-9 - _");
db.exec(
  "CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY,stamp TEXT DEFAULT CURRENT_TIMESTAMP,body TEXT,pub INTEGER); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, expires INTEGER)",
);
const save = db.prepare("INSERT INTO versions(body,pub) VALUES(?,?)"),
  latest = () =>
    db.prepare("SELECT * FROM versions ORDER BY id DESC LIMIT 1").get();
if (!latest())
  save.run(fs.readFileSync(path.join(__dirname, "seed.json"), "utf8"), 1);
const ttl = 400 * 86400;
let fails = [];
const digest = (v) => crypto.createHash("sha256").update(v).digest("hex");
const sessionToken = (v) => digest(key + ":" + v);
http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    const end = (code, x) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(x));
    };
    try {
      let u = req.url;
      if (
        req.headers.host !== host ||
        (req.headers.origin && req.headers.origin !== "http://" + host)
      )
        return end(403, "неверный адрес");
      if (
        req.method === "GET" &&
        (["/", "/admin", "/index.html"].includes(u) ||
          /^\/assets\/[\w.-]+\.(js|css)$/.test(u))
      ) {
        let f = u.startsWith("/assets/") ? u : "/index.html",
          data = fs.readFileSync(path.join(__dirname, "dist", f));
        res.setHeader(
          "Content-Type",
          f.endsWith("js")
            ? "text/javascript"
            : f.endsWith("css")
              ? "text/css"
              : "text/html",
        );
        return res.end(data);
      }
      if (u === "/public" && req.method === "GET")
        return end(
          200,
          JSON.parse(
            db
              .prepare(
                "SELECT body FROM versions WHERE pub=1 ORDER BY id DESC LIMIT 1",
              )
              .get().body,
          ),
        );
      if (req.headers["x-atlas"] !== "1") return end(403, "нет доступа");
      const cookie =
        (req.headers.cookie || "").match(/(?:^|; *)atlas=([a-f0-9]+)/)?.[1] ||
        "";
      const remember = (t) =>
        res.setHeader(
          "Set-Cookie",
          "atlas=" +
            t +
            "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
            (t ? ttl : 0),
        );
      if (u === "/login" && req.method === "POST") {
        fails = fails.filter((t) => Date.now() - t < 60000);
        if (fails.length >= 8)
          return end(429, "подожди минуту перед новой попыткой");
        if (
          !crypto.timingSafeEqual(
            Buffer.from(digest(req.headers.authorization || "")),
            Buffer.from(digest("Bearer " + key)),
          )
        ) {
          fails.push(Date.now());
          return end(403, "неверный код");
        }
        const token = crypto.randomBytes(32).toString("hex");
        db.prepare("DELETE FROM sessions WHERE expires<? OR token=?").run(
          Date.now(),
          sessionToken(cookie),
        );
        db.prepare("INSERT INTO sessions VALUES(?,?)").run(
          sessionToken(token),
          Date.now() + ttl * 1000,
        );
        remember(token);
        return end(200, true);
      }
      if (u === "/logout" && req.method === "POST") {
        db.prepare("DELETE FROM sessions WHERE token=?").run(
          sessionToken(cookie),
        );
        remember("");
        return end(200, true);
      }
      const valid =
        !!cookie &&
        !!db
          .prepare("SELECT 1 FROM sessions WHERE token=? AND expires>?")
          .get(sessionToken(cookie), Date.now());
      if (u === "/session" && req.method === "GET") {
        if (valid) {
          remember(cookie);
          db.prepare("UPDATE sessions SET expires=? WHERE token=?").run(
            Date.now() + ttl * 1000,
            sessionToken(cookie),
          );
        }
        return end(200, valid);
      }
      if (!valid || u !== "/private") return end(403, "нет доступа");
      if (req.method === "GET")
        return end(200, {
          id: latest().id,
          data: JSON.parse(latest().body),
          history: db
            .prepare(
              "SELECT id,stamp,pub FROM versions ORDER BY id DESC LIMIT 50",
            )
            .all(),
        });
      if (req.method !== "POST") return end(405, "метод недоступен");
      let s = "";
      req.setEncoding("utf8");
      for await (const b of req) {
        s += b;
        if (s.length > 6000000) return end(413, "превышен размер базы");
      }
      let { id, data, pub, restore } = JSON.parse(s);
      if (id !== latest().id)
        return end(
          409,
          "есть более новая версия. экспортируй правки и перезагрузи страницу",
        );
      if (restore)
        data = JSON.parse(
          db.prepare("SELECT body FROM versions WHERE id=?").get(restore).body,
        );
      validate(data);
      const github = pub === true && process.env.ATLAS_GITHUB === "1";
      if (github) {
        try {
          require("./publish.cjs").publish(data);
        } catch (e) {
          console.error(e.message.slice(0, 200));
          return end(502, "github не подтвердил публикацию. проверь терминал");
        }
      }
      const rev = save.run(
        JSON.stringify(data),
        pub === true ? 1 : 0,
      ).lastInsertRowid;
      return end(200, { id: rev, github, ...(restore ? { data } : {}) });
    } catch {
      end(400, "не удалось сохранить. проверь данные и свободное место");
    }
  })
  .listen(port, "127.0.0.1", () =>
    console.log("http://" + host + "/   в поиск владельца: /edit coss " + key),
  );

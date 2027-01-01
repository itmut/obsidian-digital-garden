import React, { useLayoutEffect, useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  MoreHorizontal,
  X,
  Plus,
  Check,
  Trash2,
  ArrowLeft,
  ArrowRight,
  LogOut,
  Download,
  Upload,
  History,
  Eye,
  Pencil,
  Loader,
  ChevronLeft,
} from "lucide-react";
import {
  demo,
  get,
  draftKey,
  load,
  commit,
  login,
  logged,
  logout,
  type Topic,
  type Version,
} from "./store";
import { tone } from "./engine";
import { Article, Color, Sections, Photo, norm } from "./compose";
import { MapView, type Actions } from "./map";
import { Links, Lookup, Swatch } from "./find";
import { validate } from "./schema.mjs";
import "./ui.css";
const where = () => location.hash.slice(1);
function word(n: number, one: string, few: string, many: string) {
  return (
    n +
    " " +
    (n % 100 >= 11 && n % 100 <= 14
      ? many
      : n % 10 === 1
        ? one
        : n % 10 >= 2 && n % 10 <= 4
          ? few
          : many)
  );
}
function App() {
  const [admin, A] = useState(false),
    [items, S] = useState<Topic[]>([]),
    [id, I] = useState(where),
    [epoch, R] = useState(0);
  const [menu, U] = useState(""),
    [status, M] = useState("сохранено"),
    [error, F] = useState(""),
    [busy, B] = useState(false),
    [toast, Z] = useState(""),
    [versions, H] = useState<Version[]>([]),
    [image, V] = useState(""),
    [preview, P] = useState(false);
  const edit = admin && !preview,
    cur = items.find((n) => n.id === id),
    map = useRef<Actions>(null),
    file = useRef<HTMLInputElement>(null);
  const data = useRef<Topic[]>([]),
    rev = useRef(0),
    dirty = useRef(false),
    working = useRef(false),
    timer = useRef(0),
    notifier = useRef(0);
  const related = cur
    ? items.filter((t) => cur.links.includes(t.id) || t.links.includes(id))
    : [];
  function notify(t: string) {
    Z(t);
    clearTimeout(notifier.current);
    notifier.current = window.setTimeout(() => Z(""), 3200);
  }
  function open(next: string) {
    U("");
    if (where() !== next)
      window.history.pushState(
        null,
        "",
        next ? "#" + next : location.pathname + location.search,
      );
    I(next);

    if (next === id && id) map.current?.focus(id);
  }
  function update(rows: Topic[], reset = false) {
    data.current = rows;
    S(rows);
    if (reset) R((v) => v + 1);
  }
  function local() {
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ id: rev.current, rows: data.current }),
      );
    } catch {
      notify("нет места для локальной резервной копии");
    }
  }
  function changed(rows: Topic[], field = "", reset = false) {
    if (!admin) return;
    update(rows, reset);
    dirty.current = true;
    local();
    M("есть правки");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(), 920);
  }
  function patch(k: string, value: Partial<Topic>, field = "") {
    if (
      !field &&
      (value.pictures || value.cover) &&
      JSON.stringify(
        data.current.map((t) => (t.id === k ? { ...t, ...value } : t)),
      ).length > 5899900
    )
      return notify("уменьши размер изображений");
    changed(
      data.current.map((t) => (t.id === k ? { ...t, ...value } : t)),
      field,
    );
  }
  async function start(owner: boolean) {
    const rec = await load(owner);
    rev.current = rec.id;
    A(owner);
    H(rec.history);
    update(rec.data, true);
    const l = get(draftKey);
    if (owner && l) {
      try {
        let tmp = JSON.parse(l);
        if (
          rec.id === tmp.id &&
          confirm("восстановить несохранённые правки?")
        ) {
          validate(tmp.rows);
          update(tmp.rows, true);
          dirty.current = true;
          M("есть правки");
        } else if (rec.id !== tmp.id)
          notify("обнаружена более старая локальная копия");
      } catch {
        notify("не удалось прочитать черновик");
      }
    }
  }
  async function save(pub = false, restore?: number) {
    if (pub || restore) map.current?.flush();
    if (working.current || !admin) return;
    clearTimeout(timer.current);
    const rows = data.current;
    if (!restore && JSON.stringify(rows).length > 5900000) {
      F("граф слишком большой для сохранения. уменьши изображения");
      M("ошибка");
      return;
    }
    if (!restore && rows.some((t) => !t.title.trim())) {
      F("заполни пустое название");
      return;
    }
    working.current = true;
    B(true);
    M("сохраняю");
    F("");
    try {
      const out = await commit(rev.current, rows, pub, restore);
      rev.current = out.id;
      H((prev) =>
        [
          { id: out.id, stamp: new Date().toISOString(), pub: +pub },
          ...prev,
        ].slice(0, demo ? 25 : 50),
      );
      if (restore && out.data) {
        open("");
        update(out.data, true);
      }
      if (restore || rows === data.current) {
        dirty.current = false;
        try {
          localStorage.removeItem(draftKey);
        } catch {}
        M("сохранено");
      } else {
        local();
        M("есть правки");
        timer.current = window.setTimeout(() => save(), 800);
      }
      if (pub)
        notify(
          out.github
            ? "отправлено в github · дождись сборки pages"
            : "обновлена локальная версия",
        );
    } catch (e) {
      if ((e as any).savedId) {
        rev.current = (e as any).savedId;
        local();
        if (data.current !== rows)
          timer.current = window.setTimeout(() => save(), 900);
      }
      F((e as Error).message);
      M("ошибка");
    } finally {
      working.current = false;
      B(false);
    }
  }
  async function sign(v: string) {
    const code = /^\/edit\s+coss\s+([-_A-Za-z0-9]{20})$/.exec(v.trim());
    if (!code) {
      notify("введи /edit coss и код из 20 знаков");
      return;
    }
    if (admin) {
      P(false);
      return;
    }
    try {
      await login(code[1]);
      await start(true);
      notify("редактор открыт");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  useEffect(() => {
    logged()
      .then(start)
      .catch((e) => F("не удалось загрузить граф · " + e.message));
    const pop = () => {
      I(where());
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    const retry = () => {
      if (dirty.current) save();
    };
    const before = (e: BeforeUnloadEvent) => {
      map.current?.flush();
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (image) V("");
        else if (menu) U("");
        else open("");
      }
      if (edit && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        map.current?.flush();
        save();
      }
    };
    window.addEventListener("online", retry);
    window.addEventListener("beforeunload", before);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("beforeunload", before);
      window.removeEventListener("keydown", key);
    };
  });
  const created = useRef("");
  useLayoutEffect(() => {
    if (id && created.current === id) {
      created.current = "";
      document.querySelector<HTMLInputElement>(".titleInput")?.select();
    }
  }, [id]);
  function add(parent?: Topic) {
    map.current?.flush();
    let uid = crypto.randomUUID(),
      origin = parent || map.current?.centre() || { x: 0, y: 0 };
    let { x, y } = origin;
    for (let i = 0; i < 5000; i++) {
      const angle = i * 2.39996 - 0.51;
      const r = 142 * Math.sqrt(1 + Math.floor(i / 6));
      if (!parent && i === 0) {
        x = origin.x;
        y = origin.y;
      } else {
        x = origin.x + Math.cos(angle) * r;
        y = origin.y + Math.sin(angle) * r;
      }
      if (data.current.every((t) => Math.hypot(x - t.x, y - t.y) > 109)) break;
    }
    let node = {
      id: uid,
      title: "новая тема",
      group: parent?.group || "",
      color: parent ? parent.sectionColor || tone(parent) : undefined,
      sectionColor: parent?.sectionColor,
      body: "",
      links: [],
      x,
      y,
    };
    created.current = uid;
    changed([
      ...data.current.map((n) =>
        n.id === parent?.id ? { ...n, links: [...n.links, uid] } : n,
      ),
      node,
    ]);
    open(uid);
  }
  const onPick = (n: Topic) => open(n.id);
  function connect(n: Topic, remove = false) {
    map.current?.flush();
    if (remove)
      changed(
        data.current.map((t) =>
          t.id === id
            ? { ...t, links: t.links.filter((k) => k !== n.id) }
            : t.id === n.id
              ? { ...t, links: t.links.filter((k) => k !== id) }
              : t,
        ),
      );
    else if (cur && !related.includes(n))
      patch(id, { links: [...cur.links, n.id] });
    notify(remove ? "связь удалена" : "связь добавлена");
  }
  async function importData(f: File) {
    try {
      if (f.size > 16000000) throw Error("файл слишком большой");
      const rows: Topic[] = validate(JSON.parse(await f.text()));
      if (JSON.stringify(rows).length > 5900000)
        throw Error("превышен размер базы");
      if (
        confirm(
          "тем: " +
            rows.length +
            " · первая: " +
            rows[0].title +
            ". заменить черновик?",
        )
      ) {
        map.current?.flush();
        open("");
        changed(rows, "", true);
      }
    } catch (e) {
      notify("импорт: " + (e as Error).message);
    }
  }
  function download() {
    map.current?.flush();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(data.current, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = "atlas.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function glance() {
    map.current?.flush();
    P(!preview);
    U("");
    R((v) => v + 1);
  }
  const toggle = (s: string) => U(s === menu ? "" : s);
  return (
    <main
      className={
        (admin ? "admin " : "") +
        (edit ? "edit " : "") +
        (cur ? "withPanel" : "")
      }
    >
      <header>
        <div className="wordmark">
          <button
            className="brand"
            title="весь граф"
            onClick={() => {
              open("");
              map.current?.fit();
            }}
          >
            <svg
              width="48"
              height="36"
              viewBox="0 0 48 36"
              fill="none"
              stroke="#fc514b"
              strokeWidth="2.5"
            >
              <circle cx="18" cy="18" r="15" />
              <circle cx="30" cy="18" r="15" />
            </svg>
            <b>
              coss.<span>АТЛАС</span>
            </b>
          </button>
          <a
            href="https://t.me/cossium"
            target="_blank"
            rel="noopener noreferrer"
          >
            @cossium
          </a>
        </div>
        <div className="searchbox">
          <div className="total">
            {word(items.length, "тема", "темы", "тем")}
          </div>
          <Lookup items={items} choose={onPick} sign={sign} />
        </div>
        <div id="tools" />
        {edit && (
          <div className="saved" role="note" aria-live="polite">
            <span>{status}</span>
          </div>
        )}
        <div className="bar">
          {edit && (
            <>
              <button
                className="add"
                title="новая тема"
                onClick={() => add(cur || items[0])}
              >
                <Plus />
              </button>
              <button
                className="accent"
                disabled={busy}
                title="сохранить и опубликовать"
                onClick={() => save(true)}
              >
                {busy ? <Loader /> : <Upload />}
                <span>{busy ? "сохраняю" : "сохранить"}</span>
              </button>
            </>
          )}
          {admin && preview && (
            <button className="accent" onClick={glance}>
              <Pencil />
              правка
            </button>
          )}
          {edit && (
            <button title="действия" onClick={() => toggle("more")}>
              <MoreHorizontal />
            </button>
          )}
        </div>
      </header>
      {menu && (
        <>
          <div className="cover" onClick={() => U("")} />
          <div className="popup">
            {menu === "history" ? (
              <>
                <h3>
                  <button onClick={() => U("more")}>
                    <ChevronLeft />
                    версии
                  </button>
                </h3>
                {versions.map((v) => (
                  <button
                    key={v.id}
                    disabled={busy}
                    onClick={() => {
                      if (confirm("заменить черновик этой версией?")) {
                        save(false, v.id);
                        U("");
                      }
                    }}
                  >
                    №{v.id}　
                    {new Date(
                      v.stamp.includes("T")
                        ? v.stamp
                        : v.stamp.replace(" ", "T") + "Z",
                    ).toLocaleString("ru")}
                    {v.pub ? <Check /> : null}
                  </button>
                ))}
              </>
            ) : (
              <>
                <button onClick={() => add()}>
                  <Plus />
                  тема без связи
                </button>
                <button onClick={glance}>
                  <Eye />
                  предпросмотр черновика
                </button>
                <button onClick={() => U("history")}>
                  <History />
                  история версий
                </button>
                <button onClick={download}>
                  <Download />
                  экспорт json
                </button>
                <button onClick={() => file.current?.click()}>
                  {busy ? <Loader /> : <Upload />}
                  импорт json
                </button>
                <input
                  hidden
                  ref={file}
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importData(f);
                    e.target.value = "";
                  }}
                />
                <button
                  className="danger"
                  onClick={async () => {
                    map.current?.flush();
                    if (dirty.current || working.current)
                      return notify("дождись сохранения");
                    try {
                      await logout();
                      location.reload();
                    } catch {
                      notify("выход не подтверждён сервером");
                    }
                  }}
                >
                  <LogOut />
                  выйти из редактора
                </button>
              </>
            )}
          </div>
        </>
      )}
      <div className="work">
        {items.length > 0 && (
          <MapView
            count={word(items.length, "тема", "темы", "тем")}
            ref={map}
            key={"graph:" + epoch}
            data={items}
            active={cur?.id || ""}
            editor={edit}
            moveNode={(key, point) => {
              if (edit) patch(key, point);
            }}
            join={(from, to) => {
              if (!edit || from === to) return;
              const a = data.current.find((t) => t.id === from),
                b = data.current.find((t) => t.id === to);
              if (!a || !b) return;
              if (a.links.includes(to)) return notify("связь уже есть");
              const reverse = b.links.includes(from);
              changed(
                data.current.map((t) =>
                  t === a
                    ? { ...t, links: [...t.links, to] }
                    : t === b && reverse
                      ? { ...t, links: t.links.filter((k) => k !== from) }
                      : t,
                ),
              );
              notify(reverse ? "направление изменено" : "связь добавлена");
            }}
            onPick={open}
          />
        )}
        {cur && (
          <aside key={"topic:" + id}>
            <div className="panelTop">
              <small>
                <Swatch t={cur} />
                {edit ? "правка темы" : cur.group || "тема"}
              </small>
              <div>
                <button title="закрыть" onClick={() => open("")}>
                  <X />
                </button>
              </div>
            </div>
            <div className="inner">
              {edit ? (
                <>
                  <input
                    className="titleInput"
                    aria-label="название"
                    maxLength={180}
                    placeholder="название темы"
                    value={cur.title}
                    onChange={(e) =>
                      patch(id, { title: e.target.value }, id + "title")
                    }
                  />
                  <div className="meta">
                    <Sections
                      topic={cur}
                      items={items}
                      assign={(group, base) =>
                        patch(
                          id,
                          {
                            group,
                            sectionColor: base,
                            color: base || tone(cur),
                          },
                          id + "group",
                        )
                      }
                    />
                    <Color
                      topic={cur}
                      notify={notify}
                      choose={(color, whole) => {
                        if (!whole)
                          return patch(id, {
                            color,
                            sectionColor:
                              cur.sectionColor ||
                              (norm(cur.group) ? tone(cur) : undefined),
                          });
                        changed(
                          data.current.map((t) =>
                            norm(t.group) === norm(cur.group)
                              ? { ...t, sectionColor: color, color }
                              : t,
                          ),
                        );
                      }}
                    />
                    <Photo
                      topic={cur}
                      notify={notify}
                      apply={(cover) => patch(id, { cover })}
                    />
                  </div>
                  <div className="legend">связь от этой темы</div>
                  <Lookup
                    items={items.filter(
                      (n) => n !== cur && !related.includes(n),
                    )}
                    choose={connect}
                  />
                </>
              ) : (
                <>
                  <h1>{cur.title}</h1>
                  <Article t={cur} onZoom={V} notify={notify} />
                </>
              )}
              {
                <Links
                  items={related}
                  edit={edit}
                  open={onPick}
                  remove={(n) => connect(n, true)}
                />
              }
              {edit && (
                <Article
                  t={cur}
                  patch={(v, field) => patch(id, v, field)}
                  onZoom={V}
                  notify={notify}
                />
              )}
            </div>
            {edit ? (
              <div className="bottom">
                <button onClick={() => add(cur)}>
                  <Plus />
                  дочерняя тема
                </button>
                <button
                  className="danger"
                  title="удалить тему"
                  disabled={items.length < 2}
                  onClick={() => {
                    if (confirm("удалить «" + cur.title + "» и связи?")) {
                      changed(
                        data.current
                          .filter((t) => t.id !== id)
                          .map((t) => ({
                            ...t,
                            links: t.links.filter((l) => l !== id),
                          })),
                      );
                      open("");
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ) : (
              <div className="bottom">
                <button
                  onClick={() =>
                    open(
                      items[
                        (items.indexOf(cur) + items.length - 1) % items.length
                      ].id,
                    )
                  }
                >
                  <ArrowLeft />
                  назад
                </button>
                <button
                  onClick={() =>
                    open(items[(items.indexOf(cur) + 1) % items.length].id)
                  }
                >
                  далее
                  <ArrowRight />
                </button>
              </div>
            )}
          </aside>
        )}
      </div>
      {image && (
        <button className="lightbox" onClick={() => V("")}>
          <img src={image} alt="увеличенное изображение" />
        </button>
      )}
      {(toast || error) && (
        <div
          role="status"
          onClick={() => {
            Z("");
            F("");
          }}
        >
          {toast || error}
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

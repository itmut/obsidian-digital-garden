import { live } from "./online";
import { Handles, readerRows, layout } from "./panels";
import React, { useLayoutEffect, useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  MoreHorizontal,
  ChevronsUp,
  ChevronsDown,
  X,
  Plus,
  Check,
  Trash2,
  LogOut,
  Download,
  Upload,
  History,
  Columns2,
  X as CloseTab,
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
import { Explorer, branchOf, numberTitles } from "./atlas";
const noInk: NonNullable<Topic["ink"]> = [];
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
    [allRows, S] = useState<Topic[]>([]),
    [id, I] = useState(where),
    [epoch, R] = useState(0);
  const [menu, U] = useState(""),
    [status, M] = useState("сохранено"),
    [error, F] = useState(""),
    [busy, B] = useState(false),
    [toast, Z] = useState(""),
    [image, V] = useState(""),
    [preview, P] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const edit = admin && !preview,
    items = React.useMemo(
      () => (edit ? allRows : readerRows(allRows)),
      [allRows, edit],
    ),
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
  const [expanded, expand] = useState(false);
  const trail = useRef<string[]>(where() ? [where()] : []);
  const cursor = useRef(trail.current.length - 1);
  const [writing, write] = useState(false);
  const [branch, setBranch] = useState("");
  const displayed = React.useMemo(
    () => branchOf(items, branch),
    [items, branch],
  );
  const scene = React.useMemo(
    () => branchOf(layout(items), branch),
    [items, branch],
  );
  const [tabs, setTabs] = useState<string[]>([]);
  const [fixed, setFixed] = useState("");
  const byKey = React.useMemo(
    () => new Map(items.map((t) => [t.id, t])),
    [items],
  );
  const pinned = !edit && fixed !== id ? byKey.get(fixed) : undefined;
  const holdCamera = useRef(false);
  const [windows, setWindows] = useState<
    { key: string; x: number; y: number }[]
  >([]);
  const swallowed = useRef(false);
  const tabBar = useRef<HTMLDivElement>(null);
  const scrolls = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (edit || !cur) return;
    setTabs((prev) => (prev.includes(id) ? prev : [...prev, id]));
    const node = document.querySelector<HTMLElement>("aside>.inner");
    if (node) node.scrollTop = scrolls.current.get(id) ?? 0;
    return () => {
      if (node) scrolls.current.set(id, node.scrollTop);
    };
  }, [edit, id, !!cur]);
  useLayoutEffect(() => {
    const rail = tabBar.current,
      btn = rail?.querySelector<HTMLElement>("[aria-current=true]");
    if (rail && btn)
      rail.scrollTo({
        left: btn.offsetLeft - (rail.clientWidth - btn.offsetWidth) / 2,
        behavior: "smooth",
      });
  }, [id]);
  function lift(k: string, x: number, y: number) {
    const box = document.querySelector(".work")!.getBoundingClientRect();
    setWindows((prev) => [
      ...prev.filter((v) => v.key !== k),
      { key: k, x: x - box.left - 140, y: y - box.top - 18 },
    ]);
    setTabs((prev) => prev.filter((t) => t !== k));
    if (k === fixed) setFixed("");
    if (k === id) drop(k);
    if (branch && !displayed.some((t) => t.id === k)) setBranch("");
    requestAnimationFrame(() => map.current?.focus(k));
  }
  function grabTab(e: React.PointerEvent<HTMLButtonElement>, k: string) {
    if (e.button !== 0) return;
    const rail = tabBar.current!,
      el = e.currentTarget,
      root = el.parentElement!,
      startX = e.clientX,
      startY = e.clientY;
    swallowed.current = false;
    el.setPointerCapture(e.pointerId);
    let moving = false;
    el.onpointermove = (p) => {
      if (!moving && Math.hypot(p.clientX - startX, p.clientY - startY) < 6)
        return;
      moving = true;
      swallowed.current = true;
      const r = rail.getBoundingClientRect();
      if (p.clientX > r.right - 22) rail.scrollLeft += 10;
      if (p.clientX < r.left + 22) rail.scrollLeft -= 10;
      root.style.opacity = ".48";
      rail.classList.toggle("tearing", Math.abs(p.clientY - startY) > 35);
      root.style.transform = "translateX(" + (p.clientX - startX) + "px)";
    };
    const finish = (p: PointerEvent) => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      root.style.opacity = root.style.transform = "";
      rail.classList.remove("tearing");
      if (!moving || p.type === "pointercancel") return;
      setTimeout(() => (swallowed.current = false), 120);
      const r = rail.getBoundingClientRect();
      if (
        p.clientY < r.top - 22 ||
        p.clientY > r.bottom + 22 ||
        p.clientX < r.left - 32 ||
        p.clientX > r.right + 32
      ) {
        lift(k, p.clientX, p.clientY);
        return;
      }
      const rest = tabs.filter((t) => t !== k);
      const pos = Array.from(rail.children).filter(
        (n) =>
          n !== root &&
          n.getBoundingClientRect().left + n.clientWidth / 2 < p.clientX,
      ).length;
      rest.splice(pos, 0, k);
      setTabs(rest);
    };
    el.onpointerup = el.onpointercancel = finish;
  }
  function drop(k: string) {
    const rest = tabs.filter((x) => x !== k && byKey.has(x));
    if (k === fixed || k === id) setFixed("");
    if (k === id) {
      const next =
        pinned?.id || rest[Math.min(tabs.indexOf(k), rest.length - 1)] || "";
      holdCamera.current = true;
      if (branch && next && !displayed.some((t) => t.id === next))
        setBranch("");
      I(next);
      if (!next) expand(false);
      history.replaceState(
        null,
        "",
        location.pathname + location.search + (next ? "#" + next : ""),
      );
      trail.current = trail.current.filter((v) => v !== k);
      cursor.current = trail.current.lastIndexOf(next);
    }
    setTabs(rest);
  }
  const last = useRef(where());
  if (cur) last.current = cur.id;
  useEffect(() => {
    if (!items.length) return;
    const ids = new Set(items.map((t) => t.id));
    const old = trail.current;
    cursor.current =
      old.slice(0, cursor.current + 1).filter((k) => ids.has(k)).length - 1;
    trail.current = old.filter((k) => ids.has(k));
    if (id && !ids.has(id)) {
      I("");
      window.history.replaceState(
        null,
        "",
        location.pathname + location.search,
      );
    }
  }, [items, id]);
  function returnHere() {
    const t =
      items.find((t) => t.id === last.current) ||
      items.find((t) => t.id === "0") ||
      items[0];
    if (t) open(t.id);
  }
  function toggleBranch() {
    if (branch) {
      setBranch("");
      return;
    }
    const root = cur?.id || last.current;
    if (!root || !items.some((t) => t.id === root))
      return notify("сначала выбери тему");
    setBranch(root);
  }
  useEffect(() => {
    if (
      branch &&
      (!items.some((t) => t.id === branch) || (cur && !displayed.includes(cur)))
    )
      setBranch("");
  }, [branch, displayed, id]);
  function open(next: string, step = 0) {
    holdCamera.current = false;
    if (next && next === fixed && id !== next) setFixed(id);
    if (next && windows.some((v) => v.key === next))
      setWindows((prev) => prev.filter((v) => v.key !== next));
    if (next !== id) write(false);
    if (!next) setFixed("");
    if (next && branch && !displayed.some((t) => t.id === next)) setBranch("");
    if (step) cursor.current += step;
    else if (next && trail.current[cursor.current] !== next) {
      trail.current.splice(++cursor.current, Infinity, next);
    }
    if (!next) expand(false);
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
    if (reset) {
      setBranch("");
      setTabs([]);
      setWindows([]);
      setFixed("");
      scrolls.current.clear();
      trail.current = [];
      cursor.current = -1;
    }
    if (reset) R((v) => v + 1);
  }
  const localTimer = useRef(0);
  function local() {
    clearTimeout(localTimer.current);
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
    if (!admin || resetting.current) return;
    if (
      !field.endsWith("title") &&
      (reset ||
        rows.length !== data.current.length ||
        rows.some(
          (t, i) => t !== data.current[i] && tone(t) !== tone(data.current[i]),
        ))
    )
      rows = numberTitles(rows);
    update(rows, reset);
    dirty.current = true;
    clearTimeout(localTimer.current);
    if (field) localTimer.current = window.setTimeout(local, 180);
    else local();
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

    update(numberTitles(rec.data), true);
    if (where() && rec.data.some((t) => t.id === where())) {
      trail.current = [where()];
      cursor.current = 0;
    }
    const l = get(draftKey);
    if (owner && l) {
      try {
        let tmp = JSON.parse(l);
        if (
          rec.id === tmp.id &&
          confirm("восстановить несохранённые правки?")
        ) {
          for (const row of tmp.rows)
            if (typeof row.title === "string" && !row.title.trim())
              row.title = "без названия";
          validate(tmp.rows);
          update(numberTitles(tmp.rows), true);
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
    const rows = numberTitles(data.current);
    if (rows !== data.current) update(rows);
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
      if (restore && out.data) {
        open("");
        update(out.data, true);
      }
      if (restore || rows === data.current) {
        clearTimeout(localTimer.current);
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
      const dest = where();
      if (dest && dest !== trail.current[cursor.current]) {
        if (trail.current[cursor.current - 1] === dest) cursor.current--;
        else if (trail.current[cursor.current + 1] === dest) cursor.current++;
        else trail.current.splice(++cursor.current, Infinity, dest);
      }
      I(dest);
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
      if (dirty.current || resetting.current) {
        if (dirty.current) local();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const key = (e: KeyboardEvent) => {
      if (resetting.current || document.querySelector("dialog[open]")) return;
      if (
        e.code === "KeyH" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.repeat &&
        !(e.target as HTMLElement)?.closest(
          "input,textarea,select,dialog,[contenteditable=true]",
        )
      ) {
        U("");
        setQuiet((v) => !v);
        return;
      }
      if (
        e.key === "/" &&
        quiet &&
        !(e.target as HTMLElement)?.closest(
          "input,textarea,[contenteditable=true]",
        )
      ) {
        e.preventDefault();
        setQuiet(false);
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>(".global input")?.focus(),
        );
      }
      if (
        (e.key === "Enter" || e.key === " ") &&
        cur &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.repeat &&
        !(e.target as HTMLElement)?.closest(
          "input,textarea,select,button,a,[contenteditable=true],dialog",
        )
      ) {
        e.preventDefault();
        const allowed = new Set(displayed.map((t) => t.id));
        const forward = trail.current[cursor.current + 1];
        if (forward && allowed.has(forward)) {
          open(forward, 1);
          return;
        }
        const ordered = [...cur.links, ...related.map((t) => t.id)].filter(
          (k) => allowed.has(k),
        );
        const next =
          ordered.find((k) => !trail.current.includes(k)) ||
          displayed[(displayed.indexOf(cur) + 1) % displayed.length]?.id;
        if (next) open(next);
        return;
      }
      if (e.key === "Escape") {
        if (document.querySelector(".inkTray")) return;
        if (image) V("");
        else if (menu) U("");
        else if (writing) write(false);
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
    if (data.current.length >= 10000)
      return notify("достигнут предел в 10000 тем");
    map.current?.flush();
    let uid = crypto.randomUUID(),
      origin = parent || map.current?.centre() || { x: 0, y: 0 };
    let { x, y } = origin;
    for (let i = 0; i < 5000; i++) {
      const angle = i * 2.39996 - 0.51;
      const r = 119 * Math.sqrt(1 + Math.floor(i / 6));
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
  const [backup, setBackup] = useState<Topic[] | null>(null);
  const resetting = useRef(false);
  async function resetDraft(undo = false) {
    if (!edit || working.current || resetting.current) return;
    if (
      !confirm(
        undo
          ? "Вернуть черновик до сброса? Текущие изменения будут заменены."
          : "Заменить весь черновик опубликованной версией? Вернуть черновик можно в этом меню до перезагрузки. Сайт не изменится.",
      )
    )
      return;
    const before = data.current;
    if (!undo && before.some((t) => !t.title.trim()))
      return notify(
        "сначала заполни пустое название, чтобы черновик можно было вернуть",
      );
    resetting.current = true;
    working.current = true;
    B(true);
    U("");
    F("");
    clearTimeout(timer.current);
    M("проверяю версию");
    try {
      const remote = !undo && demo?.public ? await live() : null;
      const rows = undo ? backup : (remote?.data ?? (await load(false)).data);
      if (!rows) throw Error("нет резервной копии");
      validate(rows);
      if (before !== data.current)
        throw Error("черновик изменился, повтори сброс");
      const next = numberTitles(rows);
      const out = await commit(
        rev.current,
        next,
        false,
        undefined,
        remote?.base,
      );
      rev.current = out.id;
      clearTimeout(localTimer.current);
      dirty.current = false;
      try {
        localStorage.removeItem(draftKey);
      } catch {}
      setBackup(undo ? null : before);
      write(false);
      open("");
      last.current = "";
      update(next, true);
      M("сохранено");
      notify(undo ? "черновик возвращён" : "правки сброшены · сайт не изменён");
    } catch (e) {
      F("черновик не изменён · " + (e as Error).message);
      M("сброс не выполнен");
      if (dirty.current) local();
    } finally {
      resetting.current = false;
      working.current = false;
      B(false);
    }
  }
  function download() {
    map.current?.flush();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(numberTitles(data.current), null, 2)], {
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
        (quiet ? "quiet " : "") +
        (admin ? "admin " : "") +
        (edit ? "edit " : "") +
        (cur ? "withPanel" : "")
      }
    >
      <div className="shutter">
        <div className="headerClip">
          <header inert={quiet || resetting.current}>
            <div className="wordmark">
              <button
                className="brand"
                title="весь граф"
                onClick={() => {
                  if (branch) {
                    setBranch("");
                    return;
                  }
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
              <Lookup
                items={items}
                choose={(t) => {
                  expand(false);
                  onPick(t);
                }}
                sign={sign}
              />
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
                    onClick={() => add()}
                  >
                    <Plus />
                  </button>
                  <button
                    className="accent"
                    disabled={busy}
                    title={
                      demo?.public
                        ? "сохранить и опубликовать на GitHub Pages"
                        : "сохранить для просмотра в этом браузере"
                    }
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
        </div>
      </div>
      {menu && (
        <>
          <div className="cover" onClick={() => U("")} />
          <div className="popup">
            <button onClick={glance}>
              <Eye />
              предпросмотр черновика
            </button>
            <button disabled={busy} onClick={() => resetDraft()}>
              <History />
              сбросить изменения
            </button>
            {backup && (
              <button disabled={busy} onClick={() => resetDraft(true)}>
                <History />
                вернуть черновик
              </button>
            )}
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
          </div>
        </>
      )}
      <div className="work" inert={resetting.current}>
        <Explorer
          rows={items}
          current={id}
          branch={branch}
          toggle={toggleBranch}
          center={returnHere}
          pick={onPick}
          quiet={quiet}
          hide={() => {
            U("");
            setQuiet(!quiet);
          }}
        />
        {items.length > 0 && (
          <MapView
            count={word(items.length, "тема", "темы", "тем")}
            ref={map}
            holdCamera={holdCamera}
            key={"graph:" + epoch}
            data={scene}
            branch={branch}
            ink={allRows[0]?.ink || noInk}
            paint={(ink) => {
              const first = data.current[0];
              if (!edit || !first || resetting.current) return false;
              if (
                ink.length > 350 ||
                JSON.stringify([{ ...first, ink }, ...data.current.slice(1)])
                  .length > 5899900
              ) {
                notify("нет места для нового рисунка");
                return false;
              }
              patch(first.id, { ink });
              return true;
            }}
            active={cur?.id || ""}
            editor={edit}
            moveGroup={(points) => {
              if (edit)
                changed(
                  data.current.map((t) =>
                    points.has(t.id) ? { ...t, ...points.get(t.id)! } : t,
                  ),
                );
            }}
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
          <aside
            className={
              (expanded ? "expanded " : "") +
              (pinned ? "duo " : "") +
              (writing && edit ? "writing" : "")
            }
          >
            <Handles name="topic" />
            <button
              className="sheetGrip"
              aria-expanded={expanded}
              aria-label={
                expanded ? "свернуть карточку" : "развернуть карточку"
              }
              onClick={() => expand(!expanded)}
            >
              {expanded ? <ChevronsDown /> : <ChevronsUp />}
            </button>
            {!edit && tabs.length > 0 && (
              <div
                className="readerTabs"
                ref={tabBar}
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) > Math.abs(e.deltaX))
                    e.currentTarget.scrollLeft += e.deltaY;
                }}
              >
                {tabs.map((k) => {
                  const t = byKey.get(k);
                  return (
                    t && (
                      <span key={k} className={fixed === k ? "held" : ""}>
                        <button
                          aria-current={k === id}
                          title={t.title}
                          onPointerDown={(e) => grabTab(e, k)}
                          onClick={() => {
                            if (!swallowed.current) open(k);
                          }}
                        >
                          {t.title}
                        </button>
                        <button
                          title={"закрыть вкладку «" + t.title + "»"}
                          onClick={() => drop(k)}
                        >
                          <CloseTab />
                        </button>
                      </span>
                    )
                  );
                })}
              </div>
            )}
            {!edit && (
              <div className="panelTop">
                <small>
                  <Swatch t={cur} />
                  {cur.group || "тема"}
                </small>
                <div>
                  <button
                    className="compare"
                    aria-pressed={!!fixed}
                    title={
                      fixed
                        ? "закончить сравнение"
                        : "закрепить и открыть вторую тему"
                    }
                    onClick={() => {
                      if (fixed) {
                        setFixed("");
                        return;
                      }
                      setFixed(id);
                      const other = tabs
                        .slice()
                        .reverse()
                        .find((k) => k !== id && byKey.has(k));
                      if (other) open(other);
                      else notify("выбери ещё одну тему на карте или в поиске");
                    }}
                  >
                    <Columns2 />
                  </button>
                  <button
                    title="закрыть"
                    onClick={() => {
                      drop(id);
                    }}
                  >
                    <X />
                  </button>
                </div>
              </div>
            )}
            {pinned && (
              <section key={"fixed" + pinned.id} className="readPair">
                <button
                  className="pairClose"
                  title="закрыть закреплённую статью"
                  onClick={() => drop(pinned.id)}
                >
                  <X />
                </button>
                <small>{pinned.group}</small>
                <h1>{pinned.title}</h1>
                <Article t={pinned} onZoom={V} notify={notify} />
                <Links
                  items={items.filter(
                    (t) =>
                      pinned.links.includes(t.id) ||
                      t.links.includes(pinned.id),
                  )}
                  edit={false}
                  open={onPick}
                  remove={() => {}}
                />
              </section>
            )}
            <div key={id} className="inner">
              {edit ? (
                <>
                  <div className="topicHead">
                    <input
                      className="titleInput"
                      aria-label="название"
                      maxLength={180}
                      placeholder="название темы"
                      value={cur.title}
                      onBlur={() => {
                        const fixed = numberTitles(data.current);
                        if (fixed !== data.current) changed(fixed);
                      }}
                      onChange={(e) =>
                        patch(id, { title: e.target.value }, id + "title")
                      }
                    />
                    <button
                      className="danger"
                      title="удалить тему"
                      disabled={items.length < 2}
                      onClick={() => {
                        if (confirm("удалить «" + cur.title + "» и связи?")) {
                          changed(
                            data.current
                              .filter((t) => t.id !== id)
                              .map((t, i) => ({
                                ...t,
                                ...(!i && cur.ink ? { ink: cur.ink } : {}),
                                links: t.links.filter((l) => l !== id),
                              })),
                          );
                          open("");
                        }
                      }}
                    >
                      <Trash2 />
                    </button>
                    <button title="закрыть" onClick={() => open("")}>
                      <X />
                    </button>
                  </div>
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
                  writing={writing}
                  toggle={() => write(!writing)}
                  patch={(v, field) => patch(id, v, field)}
                  onZoom={V}
                  notify={notify}
                />
              )}
            </div>
          </aside>
        )}
        {!edit &&
          windows.map((v) => {
            const topic = byKey.get(v.key);
            if (!topic) return null;
            return (
              <Paper
                key={v.key}
                x={v.x}
                y={v.y}
                title={topic.title}
                close={() =>
                  setWindows((prev) => prev.filter((n) => n.key !== v.key))
                }
                dock={() => open(v.key)}
                locate={() => map.current?.focus(v.key)}
                raise={() =>
                  setWindows((prev) =>
                    prev.at(-1) === v
                      ? prev
                      : [...prev.filter((n) => n !== v), v],
                  )
                }
              >
                <h1>{topic.title}</h1>
                <Article t={topic} onZoom={V} notify={notify} />
                <Links
                  items={items.filter(
                    (t) =>
                      topic.links.includes(t.id) || t.links.includes(v.key),
                  )}
                  edit={false}
                  open={onPick}
                  remove={() => {}}
                />
              </Paper>
            );
          })}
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

function Paper({
  x,
  y,
  title,
  children,
  close,
  dock,
  locate,
  raise,
}: {
  x: number;
  y: number;
  title: string;
  children: React.ReactNode;
  close: () => void;
  dock: () => void;
  locate: () => void;
  raise: () => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const paper = node.current!,
      area = paper.parentElement!;
    let px = x,
      py = y;
    const place = () => {
      paper.style.left =
        Math.max(0, Math.min(area.clientWidth - paper.offsetWidth, px)) + "px";
      paper.style.top =
        Math.max(0, Math.min(area.clientHeight - paper.offsetHeight, py)) +
        "px";
    };
    const ro = new ResizeObserver(place);
    ro.observe(area);
    ro.observe(paper);
    place();
    const handle = paper.querySelector<HTMLElement>(".paperGrip")!;
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return;
      const dx = e.clientX - paper.offsetLeft,
        dy = e.clientY - paper.offsetTop;
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (p) => {
        px = p.clientX - dx;
        py = p.clientY - dy;
        place();
      };
      handle.onlostpointercapture = () => (handle.onpointermove = null);
    };
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={node} className="paper" onPointerDown={raise}>
      <div className="paperBar">
        <span className="paperGrip">{title}</span>
        <button title="найти на карте" onClick={locate}>
          ◎
        </button>
        <button title="вернуть во вкладки" onClick={dock}>
          <Columns2 />
        </button>
        <button title="закрыть окно" onClick={close}>
          <X />
        </button>
      </div>
      <div className="paperText">{children}</div>
    </div>
  );
}

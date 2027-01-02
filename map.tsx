import { Handles } from "./panels";
import { createPortal } from "react-dom";
import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  forwardRef,
  useImperativeHandle,
} from "react";
import {
  Minus,
  Plus,
  Scan,
  BoxSelect,
  PenLine,
  Map as MiniIcon,
  EyeOff,
  Undo2,
  Redo2,
  Eraser,
  RotateCcw,
} from "lucide-react";
import { get, prefKey } from "./store";
import {
  build,
  tone,
  reach,
  size,
  tick,
  type Particle,
  type Pt,
} from "./engine";
import type { Topic, Stroke } from "./store";
const labelKey = prefKey + ".labels";
export type Actions = {
  focus: (id: string) => void;
  fit: () => void;
  centre: () => Pt;
  flush: () => void;
};
type Props = {
  data: Topic[];
  branch: string;
  holdCamera: React.MutableRefObject<boolean>;
  ink: Stroke[];
  paint: (strokes: Stroke[]) => boolean;
  active: string;
  count: string;
  editor: boolean;
  moveGroup: (points: Map<string, Pt>) => void;
  moveNode: (key: string, point: Pt) => void;
  join: (a: string, b: string) => void;

  onPick: (id: string) => void;
};
type Box = { x: number; y: number; w: number; h: number };
const inside = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 5 &&
  Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 4;
export const MapView = forwardRef<Actions, Props>(function MapView(props, ref) {
  const el = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    nodes = useRef(new Map<string, HTMLButtonElement>()),
    agent = useRef<any>(null);
  const [orbit, setOrbit] = useState(false);
  const [miniOff, setMiniOff] = useState(() => get("atlas.hideMini") === "1");
  function flipMini() {
    try {
      localStorage.setItem("atlas.hideMini", miniOff ? "0" : "1");
    } catch {}
    setMiniOff(!miniOff);
  }
  const spatial = orbit;
  const raster = true;
  const [pen, penSet] = useState(false),
    [brush, setBrush] = useState({
      color: "#f4aa72",
      dash: false,
      width: 3,
      opacity: 0.76,
      straight: false,
    });
  const past = useRef<Stroke[][]>([]),
    future = useRef<Stroke[][]>([]);
  function drawChange(next: Stroke[]) {
    const current = latest.current;
    if (!current.paint(next)) return;
    past.current.push(current.ink);
    if (past.current.length > 80) past.current.shift();
    future.current = [];
  }
  function stepInk(redo = false) {
    const from = redo ? future : past,
      to = redo ? past : future;
    const current = latest.current;
    const target =
      from.current.at(-1) ??
      (!redo && current.ink.length ? current.ink.slice(0, -1) : null);
    if (!target || !current.paint(target)) return;
    from.current.pop();
    to.current.push(current.ink);
  }
  useEffect(() => {
    if (!pen || spatial || !props.editor) return;
    const key = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.closest(
          "input:not([type=range]),textarea,select,dialog,[contenteditable=true]",
        ) ||
        document.querySelector("dialog[open]")
      )
        return;
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        penSet(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && ["KeyZ", "KeyY"].includes(e.code)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        stepInk(e.shiftKey || e.code === "KeyY");
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [pen, spatial, props.editor]);
  useLayoutEffect(() => {
    if (!pen || spatial) return;
    const tray = document.querySelector<HTMLElement>(".inkTray");
    if (!tray) return;
    const host = tray.closest<HTMLElement>(".explorer")!;
    let last = "",
      frame = 0;
    function align() {
      if (!tray) return;
      const r = host.getBoundingClientRect();
      const left = Math.max(
        6,
        Math.min(innerWidth - tray.offsetWidth - 6, r.left),
      );
      const top = Math.max(
        6,
        Math.min(
          innerHeight - tray.offsetHeight - 6,
          r.top +
            host.querySelector(".treeTools")!.getBoundingClientRect().bottom -
            r.top +
            5,
        ),
      );
      const key = [left, top, r.x, r.y].join(",");
      if (last !== key) {
        last = key;
        tray.style.setProperty("left", left - r.x - 1 + "px", "important");
        tray.style.setProperty("top", top - r.y - 1 + "px", "important");
      }
    }
    const queue = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          align();
        });
    };
    const watch = new MutationObserver(queue);
    watch.observe(host, { attributes: true });
    const ro = new ResizeObserver(queue);
    ro.observe(tray);
    ro.observe(host);
    window.addEventListener("resize", queue);
    align();
    return () => {
      watch.disconnect();
      ro.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", queue);
    };
  }, [pen, spatial]);
  const tool = useRef({ pen, brush });
  tool.current = { pen: pen && !spatial && props.editor, brush };
  const latest = useRef(props);
  latest.current = props;
  const [arrows, setArrows] = useState(
    () => get(prefKey + ".arrows") === "true",
  );
  const showArrows = useRef(arrows);
  const [selectMode, select] = useState(false);
  const modeRef = useRef(false);
  const outline = useRef<HTMLDivElement>(null);
  const [manual, setManual] = useState(false);
  const pct = useRef(100);
  const meter = useRef<HTMLButtonElement>(null);
  const [detail, detailSet] = useState(() => Number(get(labelKey) ?? 50));
  const detailRef = useRef(detail);
  const visual = useRef(props.data);
  const old = visual.current;
  if (
    old.length !== props.data.length ||
    props.data.some((t, i) => {
      const a = old[i];
      return (
        t !== a &&
        (a.id !== t.id ||
          a.title !== t.title ||
          a.links !== t.links ||
          a.x !== t.x ||
          a.y !== t.y ||
          tone(a) !== tone(t) ||
          a.cover !== t.cover)
      );
    })
  )
    visual.current = props.data;
  const graph = visual.current;
  const signature = React.useMemo(
    () =>
      JSON.stringify(
        graph.map((t) => [t.id, t.links, tone(t), !!t.cover, t.x, t.y]),
      ),
    [graph],
  );
  useImperativeHandle(
    ref,
    () => ({
      focus: (id) => agent.current.focus(id),
      fit: () => agent.current.fit(),
      centre: () => agent.current.centre(),
      flush: () => agent.current.flush(),
    }),
    [],
  );
  useLayoutEffect(() => {
    const root = el.current!,
      cv = canvas.current!,
      c = cv.getContext("2d")!;
    let disposed = false;
    let W = 0,
      H = 0,
      dpr = 1,
      z = 1,
      goalZ = 1,
      ox = 0,
      oy = 0,
      raf = 0,
      anim = 0,
      hover = "",
      motion = 0,
      lastPct = 0;
    let portrait = false;
    let space = false,
      blend = 0,
      flight = 0;
    let yaw = 0.24,
      pitch = -0.19,
      pressYaw = 0,
      pressPitch = 0;
    const projected = new Map<Pt, { x: number; y: number; k: number }>();
    let geometry: typeof w | undefined,
      cx = 0,
      cy = 0,
      dist = 1;
    let pivot: Particle | undefined,
      turn = false,
      anchorX = 0,
      anchorY = 0;
    let planes: {
      p: Particle;
      x: number;
      y: number;
      h: number;
      v: { x: number; y: number; k: number };
    }[] = [];
    function project() {
      if (!space) return;
      if (geometry !== w) {
        geometry = w;
        projected.clear();
        const xs = w.points.map((p) => p.x),
          ys = w.points.map((p) => p.y);
        cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        const span = Math.max(
          500,
          Math.max(...xs) - Math.min(...xs),
          Math.max(...ys) - Math.min(...ys),
        );
        dist = 2.7 * span;
        const colors = Array.from(
          new Set(w.points.map((p) => p.color.toLowerCase())),
        ).sort();
        const separation = Math.min(
          1050,
          (span * 0.55) / Math.max(1, colors.length - 1),
        );
        const heights = new Map(
          colors.map((key, i) => [
            key,
            (i - (colors.length - 1) / 2) * separation,
          ]),
        );
        const maxima = new Map<string, number>();
        for (const p of w.points) {
          const key = p.color.toLowerCase();
          maxima.set(key, Math.max(2, p.degree, maxima.get(key) ?? 0));
        }
        planes = w.points.map((p) => {
          const level =
            Math.log2(Math.max(1, p.degree)) /
            Math.log2(maxima.get(p.color.toLowerCase())!);
          const h =
            heights.get(p.color.toLowerCase())! +
            separation * 0.89 * (level - 0.5);
          const v = { x: 0, y: 0, k: 1 };
          projected.set(p, v);
          projected.set(p.home, v);
          return { p, x: p.x - cx, y: p.y - cy, h, v };
        });
      }
      const ca = Math.cos(yaw),
        sa = Math.sin(yaw),
        cb = Math.cos(pitch),
        sb = Math.sin(pitch);
      for (const { x, y, h, v } of planes) {
        const t = h * ca - x * sa,
          k = dist / (dist - t * cb - y * sb);
        v.x = cx + x + ((x * ca + h * sa) * k - x) * blend;
        v.y = cy + y + ((y * cb - t * sb) * k - y) * blend;
        v.k = 1 + (k - 1) * blend;
      }
      dirtyMini = true;
    }
    const depth = (p: Pt) => (space ? (projected.get(p)?.k ?? 1) : 1);
    const flatX = (n: Pt) => (portrait ? -n.y : n.x),
      flatY = (n: Pt) => (portrait ? n.x * 1.14 : n.y);
    const sx = (n: Pt) => flatX(space ? (projected.get(n) ?? n) : n),
      sy = (n: Pt) => flatY(space ? (projected.get(n) ?? n) : n);
    const metrics = new Map<string, number>();
    function width(text: string, weight: number) {
      const key = weight + ":" + text;
      let v = metrics.get(key);
      if (v === undefined) {
        c.font = weight + " 100px Manrope, sans-serif";
        v = c.measureText(text).width / 100;
        if (metrics.size > 5000) metrics.clear();
        metrics.set(key, v);
      }
      return v;
    }
    const inverse = (x: number, y: number) =>
      portrait ? { x: y / 1.14, y: -x } : { x, y };
    let w = build(latest.current.data),
      pin: Particle | undefined;
    let stroke: Stroke | undefined,
      inkPointer = -1;
    const unproject = (v: Pt) => inverse((v.x - ox) / z, (v.y - oy) / z);
    let wire: { source: string; end: Pt; target: string } | null = null;
    type DrawPoint = {
      p: Particle;
      x: number;
      y: number;
      s: number;
      k: number;
    };
    const visible: DrawPoint[] = [];
    const textHits: (Box & { id: string })[] = [];
    const sides = new Map<string, number>();
    const fade = new Map<
      string,
      {
        alpha: number;
        frame: number;
        dx: number;
        dy: number;
        lines: string[];
        font: number;
        weight: number;
        color: string;
        p: Particle;
      }
    >();
    let lastPaint = 0;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let serial = 0;
    const readable = new Map<string, string>();
    function ink(color: string) {
      let out = readable.get(color);
      if (!out) {
        const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
        const l = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
        out =
          l < 128
            ? "rgb(" +
              rgb.map((x) => Math.round(x * 0.54 + 117)).join(",") +
              ")"
            : color;
        readable.set(color, out);
      }
      return out;
    }
    const images = new Map<string, HTMLImageElement>();
    let topics = new Map(latest.current.data.map((t) => [t.id, t]));
    function closestTile(e: PointerEvent, fallback: string) {
      if (raster) {
        const x = e.clientX - box.left,
          y = e.clientY - box.top;
        let best = Infinity,
          hit = "";
        for (let i = visible.length - 1; i >= 0; i--) {
          const a = visible[i],
            dx = Math.abs(a.x - x),
            dy = Math.abs(a.y - y);
          if (
            Math.max(dx, dy) >
            Math.max(a.s / 2 + 2, e.pointerType === "touch" ? 16 : 6)
          )
            continue;
          if (dx * dx + dy * dy < best) {
            best = dx * dx + dy * dy;
            hit = a.p.id;
          }
        }
        if (!hit && (space || !latest.current.editor))
          for (const r of textHits)
            if (Math.abs(r.x - x) < r.w / 2 && Math.abs(r.y - y) < r.h / 2)
              return r.id;
        return hit;
      }
      if (
        z > 0.75 ||
        (!fallback &&
          (z >= 0.45 || w.points.length < 80 || e.shiftKey || modeRef.current))
      )
        return fallback;
      const x = e.clientX - box.left,
        y = e.clientY - box.top;
      let best = Infinity,
        hit = fallback;
      for (const p of w.points) {
        const dx = ox + sx(p) * z - x,
          dy = oy + sy(p) * z - y,
          d = dx * dx + dy * dy;
        const radius = Math.max(
          e.pointerType === "touch" ? 17 : fallback ? 15 : 6,
          (size(p.degree) * Math.pow(z, 0.88)) / 2,
        );
        if (d < best && Math.max(Math.abs(dx), Math.abs(dy)) <= radius) {
          best = d;
          hit = p.id;
        }
      }
      return hit;
    }
    function at(e: PointerEvent) {
      return closestTile(
        e,
        document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest<HTMLElement>("[data-topic]")?.dataset.topic || "",
      );
    }
    const pointers = new Map<number, Pt>();
    const selected = new Set<string>();
    let corner: Pt | null = null;
    const starts = new Map<string, Pt>();
    function endBox() {
      corner = null;
      if (outline.current) outline.current.hidden = true;
    }
    function cancel() {
      endBox();
      starts.clear();
      selected.clear();
      drag = null;
      wire = null;
      stop();
      modeRef.current = false;
      select(false);
    }
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        (selected.size || corner || modeRef.current) &&
        !(e.target as HTMLElement)?.closest("input,textarea,dialog")
      ) {
        e.stopPropagation();
        cancel();
      }
    }
    window.addEventListener("keydown", escape, true);
    let drag: { id: string; start: Pt; old: Pt; moved: boolean } | null = null;
    const queued = () => {
      if (!disposed && !raf) raf = requestAnimationFrame(paint);
    };
    let returning = 0;
    function stop() {
      returning = 0;
      motion = 0;
      pin = undefined;
      for (const p of w.points) {
        p.x = p.home.x;
        p.y = p.home.y;
        p.vx = p.vy = 0;
      }
      queued();
    }
    function run() {
      returning = performance.now();
      motion = 60;
      queued();
    }
    const growth = new Map<string, { from: number; start: number }>();
    function radius(p: Particle, now: number) {
      const target = size(p.degree),
        g = growth.get(p.id);
      if (!g) return target;
      const progress = Math.min(1, (now - g.start) / 230);
      if (progress >= 1) {
        growth.delete(p.id);
        return target;
      }
      queued();
      return target + (g.from - target) * (1 - progress) ** 3;
    }
    const lastLabel = new WeakMap<HTMLElement, string>();
    // Cache one overscanned world layer. While navigating, only move the camera.
    const world = cv.parentElement!;
    let contained = false;
    let padX = 0,
      padY = 0,
      baseZ = 0,
      baseX = 0,
      baseY = 0,
      fast = false,
      settle = 0;
    function navigate(immediate = false) {
      if (w.points.length >= 80 && !motion && !pin && !wire && !corner) {
        fast = true;
        clearTimeout(settle);
        settle = window.setTimeout(() => {
          fast = false;
          queued();
        }, 95);
      }
      if (immediate) {
        cancelAnimationFrame(raf);
        paint();
      } else queued();
    }
    const mini = root.querySelector<HTMLDivElement>(".atlasMini")!;
    const dots = mini.querySelector("canvas")!,
      frame = mini.querySelector("i")!;
    let dirtyMini = true,
      vertical = false,
      ratio = 1,
      mx = 0,
      my = 0,
      spanX = 0,
      spanY = 0;
    let miniCenterX = 0,
      miniCenterY = 0,
      miniDraw = true;
    function overview() {
      if (dirtyMini || vertical !== portrait) {
        vertical = portrait;
        dirtyMini = false;
        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity;
        for (const p of w.points) {
          const x = sx(p.home),
            y = sy(p.home);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        spanX = maxX - minX;
        spanY = maxY - minY;
        ratio = Math.min(170 / (spanX + 1), 110 / (spanY + 1));
        mx = 90 - ((minX + maxX) * ratio) / 2;
        my = 60 - ((minY + maxY) * ratio) / 2;
        if (space) {
          const center = { x: cx, y: cy };
          ratio = 105 / ((dist / 2.7) * (portrait ? 1.32 : 1.15));
          mx = 90 - flatX(center) * ratio;
          my = 60 - flatY(center) * ratio;
        }
        miniCenterX = (minX + maxX) / 2;
        miniCenterY = (minY + maxY) / 2;
        miniDraw = true;
      }
      mini.hidden =
        w.points.length < 12 ||
        (!mini.matches(":active,.manualMini,.floating") &&
          spanX * z < W &&
          spanY * z < H &&
          Math.abs(ox + z * miniCenterX - W / 2) < (W - spanX * z) / 2 &&
          Math.abs(oy + z * miniCenterY - H / 2) < (H - spanY * z) / 2);
      if (mini.hidden) return;
      if (miniDraw) {
        miniDraw = false;
        const pen = dots.getContext("2d")!;
        pen.setTransform(3, 0, 0, 3, 0, 0);
        pen.clearRect(0, 0, 180, 120);

        let previousColor = "";
        w.points.forEach((p) => {
          if (previousColor !== p.color)
            pen.fillStyle = previousColor = p.color;
          const r = w.points.length < 700 ? 1 : p.degree >= 6 ? 0.96 : 0.44;
          pen.fillRect(
            mx + sx(p.home) * ratio - r,
            my + sy(p.home) * ratio - r,
            r * 2,
            r * 2,
          );
        });
      }
      frame.style.left = (mx - (ox * ratio) / z) / 1.8 + "%";
      frame.style.top = (my - (oy * ratio) / z) / 1.2 + "%";
      frame.style.width = (W * ratio) / z / 1.8 + "%";
      frame.style.height = (H * ratio) / z / 1.2 + "%";
    }
    function jump(e: PointerEvent) {
      const b = mini.getBoundingClientRect();
      tween(
        W / 2 -
          ((((e.clientX - b.left - grabX) * 180) / b.width - mx) * z) / ratio,
        H / 2 -
          ((((e.clientY - b.top - grabY) * 120) / b.height - my) * z) / ratio,
        z,
        0,
      );
    }
    let grabX = 0,
      grabY = 0;
    mini.onpointerdown = (e) => {
      e.stopPropagation();
      if ((e.target as HTMLElement).closest("button,.panelHandles")) return;
      mini.setPointerCapture(e.pointerId);
      const b = frame.getBoundingClientRect();
      const inside =
        e.clientX >= b.left - 7 &&
        e.clientX <= b.right + 7 &&
        e.clientY >= b.top - 7 &&
        e.clientY <= b.bottom + 7;
      grabX = inside ? e.clientX - b.left - b.width / 2 : 0;
      grabY = inside ? e.clientY - b.top - b.height / 2 : 0;
      jump(e);
    };
    mini.onpointermove = (e) => {
      e.stopPropagation();
      if (mini.hasPointerCapture(e.pointerId)) jump(e);
    };
    mini.onpointerup = (e) => e.stopPropagation();
    let selectedAt = 0,
      previousID = "",
      lastID = "";
    function paint() {
      const power = Math.log2(Math.max(0.001, z));
      const frac = power - Math.floor(power);
      const step = 18 * 2 ** frac;
      const layer = (v: number) => v + "px " + v + "px";
      const pos = (v: number) =>
        (ox % v) - v / 2 + "px " + ((oy % v) - v / 2) + "px";
      root.style.backgroundSize = layer(step) + "," + layer(step / 2);
      root.style.backgroundPosition = pos(step) + "," + pos(step / 2);
      root.style.setProperty(
        "--fine",
        String(Math.max(0, frac * 2 - 1) * 0.14),
      );
      root.style.setProperty(
        "--coarse",
        String(0.14 * (1 - Math.max(0, frac * 2 - 1))),
      );
      overview();
      raf = 0;
      if (motion) {
        if (pin) {
          tick(w, pin);
          queued();
        } else {
          const now = performance.now();
          const decay = Math.exp(-Math.min(34, now - returning) / 118);
          returning = now;
          let remaining = 0;
          for (const p of w.points) {
            p.x = p.home.x + (p.x - p.home.x) * decay;
            p.y = p.home.y + (p.y - p.home.y) * decay;
            p.vx = p.vy = 0;
            remaining = Math.max(
              remaining,
              Math.abs(p.x - p.home.x),
              Math.abs(p.y - p.home.y),
            );
          }
          if (!reduced && remaining * z > 0.12) queued();
          else stop();
        }
      }
      let active = tool.current.pen
        ? ""
        : wire?.target || wire?.source || latest.current.active || hover;
      const nbs = w.neighbors.get(active);
      if (lastID !== active) {
        previousID = lastID;
        lastID = active;
        selectedAt = performance.now();
      }
      const amount = reduced
        ? 1
        : Math.min(1, (performance.now() - selectedAt) / 195);
      const oldNbs = w.neighbors.get(previousID);
      if (amount < 1) queued();
      if (Math.round(z * 100) !== lastPct) {
        lastPct = pct.current = Math.round(z * 100);
        if (meter.current) meter.current.textContent = lastPct + "%";
      }
      if (
        !raster &&
        fast &&
        baseZ &&
        !motion &&
        !growth.size &&
        !wire &&
        !corner
      ) {
        const k = z / baseZ,
          dx = ox - k * baseX,
          dy = oy - k * baseY;
        if (
          k < 1.85 &&
          k > 0.52 &&
          (contained ||
            (dx <= padX * k &&
              dy <= padY * k &&
              dx + (W + padX) * k >= W &&
              dy + (H + padY) * k >= H))
        ) {
          world.style.transform =
            "translate3d(" + dx + "px," + dy + "px,0) scale(" + k + ")";
          return;
        }
      }
      world.style.transform = "";
      contained = true;
      world.classList.toggle("overview", w.points.length >= 80 && z < 0.45);
      baseZ = z;
      baseX = ox;
      baseY = oy;
      c.clearRect(0, 0, cv.width / dpr, cv.height / dpr);
      const scale = Math.pow(z, 0.88);
      const now = performance.now();
      const rsize = (p: Particle) =>
        Math.max(
          raster ? Math.min(4, Math.max(1.6, z * 55)) : 4,
          radius(p, now) * scale * depth(p),
        );
      const X = (n: Pt) => ox + sx(n) * z,
        Y = (n: Pt) => oy + sy(n) * z;
      if (!space && (latest.current.ink.length || stroke)) {
        c.save();
        c.lineCap = "round";
        c.lineJoin = "round";
        for (const line of stroke
          ? [...latest.current.ink, stroke]
          : latest.current.ink) {
          const pts = line.points,
            thickness = Math.max(0.65, line.width * z);
          c.lineWidth = thickness;
          c.globalAlpha = line.opacity;
          c.strokeStyle = line.color;
          c.setLineDash(line.dash ? [thickness * 2.7, thickness * 2.1] : []);
          c.beginPath();
          c.moveTo(X(pts[0]), Y(pts[0]));
          for (let i = 1; i < pts.length; i++) c.lineTo(X(pts[i]), Y(pts[i]));
          if (line.color === "#000000") {
            c.shadowColor = "#ffffff66";
            c.shadowBlur = 2;
          }
          c.stroke();
          c.shadowBlur = 0;
        }
        c.restore();
      }
      const cells = new Map<number, Box[]>();
      function visit(box: Box, add = false) {
        for (
          let i = Math.floor((box.x - box.w / 2 - 3) / 100);
          i <= Math.floor((box.x + box.w / 2 + 3) / 100);
          i++
        )
          for (
            let j = Math.floor((box.y - box.h / 2 - 3) / 60);
            j <= Math.floor((box.y + box.h / 2 + 3) / 60);
            j++
          ) {
            const k = i * 100000 + j,
              b = cells.get(k);
            if (add) {
              if (b) b.push(box);
              else cells.set(k, [box]);
            } else if (b?.some((o) => inside(o, box))) return true;
          }
        return false;
      }
      const masks: (Box & { alpha: number })[] = [];
      const positions: {
        p: Particle;
        s: number;
        e: HTMLButtonElement;
        lit: boolean;
      }[] = [];
      visible.length = 0;
      if (raster) {
        for (const p of w.points) {
          const x = X(p),
            y = Y(p);
          if (x < -60 || x > W + 60 || y < -60 || y > H + 60) continue;
          visible.push({ p, x, y, s: rsize(p), k: depth(p) });
        }
      } else
        for (const p of w.points) {
          const e = nodes.current.get(p.id);
          if (!e) continue;
          const x = X(p),
            y = Y(p),
            s = rsize(p),
            lit = p.id === active;
          if (
            x < -padX + 40 ||
            x > W + padX - 40 ||
            y < -padY + 40 ||
            y > H + padY - 40
          )
            contained = false;
          if (
            x < -180 - padX ||
            x > W + 180 + padX ||
            y < -75 - padY ||
            y > H + 75
          ) {
            e.style.display = "none";
            continue;
          }
          e.style.display = "grid";
          e.style.transform =
            "translate(" + x + "px," + y + "px) translate(-50%,-50%)";
          e.style.setProperty("--s", s + "px");
          if (e.dataset.tint !== p.color) {
            e.dataset.tint = p.color;
            e.style.setProperty("--color", p.color);
            e.style.setProperty("--fill", p.color);
            const lum =
              0.3 * parseInt(p.color.slice(1, 3), 16) +
              0.59 * parseInt(p.color.slice(3, 5), 16) +
              0.11 * parseInt(p.color.slice(5, 7), 16);

            e.style.setProperty(
              "--label",
              lum < 95
                ? "color-mix(in srgb, " + p.color + " 42%, white)"
                : p.color,
            );
          }
          e.classList.toggle(
            "multi",
            latest.current.editor && selected.has(p.id),
          );
          e.classList.toggle(
            "picked",
            !tool.current.pen && p.id === latest.current.active,
          );
          e.classList.toggle("lit", lit);
          e.classList.toggle("nearby", !!nbs?.has(p.id));
          e.classList.toggle("faint", !!active && !lit && !nbs?.has(p.id));
          e.classList.toggle("hub", p.degree >= 3);

          e.style.zIndex = lit ? "4" : nbs?.has(p.id) ? "3" : "1";
          visit({ x, y, w: s, h: s }, true);
          positions.push({ p, s, e, lit });
        }
      const batches = new Map<string, Path2D>();
      for (const edge of w.edges) {
        const { a, b } = edge;
        const ax = X(a),
          ay = Y(a),
          bx = X(b),
          by = Y(b),
          dx = bx - ax,
          dy = by - ay;
        if (
          raster &&
          (Math.max(ax, bx) < 0 ||
            Math.max(ay, by) < 0 ||
            Math.min(ax, bx) > W ||
            Math.min(ay, by) > H)
        )
          continue;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (
          raster &&
          w.edges.length > 900 &&
          z < 0.22 &&
          !showArrows.current &&
          a.id !== active &&
          b.id !== active &&
          a.color === b.color
        ) {
          let path = batches.get(a.color);
          if (!path) batches.set(a.color, (path = new Path2D()));
          path.moveTo(ax, ay);
          path.lineTo(bx, by);
          continue;
        }
        if (
          d < (raster ? 2 : 10) ||
          Math.max(ax, bx) < -50 - padX ||
          Math.min(ax, bx) > W + 50 + padX ||
          Math.max(ay, by) < -50 - padY ||
          Math.min(ay, by) > H + 50 + padY
        )
          continue;
        const highlight = active === a.id || active === b.id;
        const ux = dx / d,
          uy = dy / d,
          vx = -ux,
          vy = -uy;
        const ra = reach(ux, uy, rsize(a)),
          rb = reach(vx, vy, rsize(b));
        if (ra + rb >= d) continue;
        c.beginPath();
        const x1 = ax + ux * ra,
          y1 = ay + uy * ra,
          x2 = bx + vx * rb,
          y2 = by + vy * rb;
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        if (a.color === b.color) c.strokeStyle = a.color;
        else {
          const gradient = c.createLinearGradient(x1, y1, x2, y2);
          gradient.addColorStop(0, a.color);
          gradient.addColorStop(1, b.color);
          c.strokeStyle = gradient;
        }
        const oldEdge =
          previousID === a.id || previousID === b.id
            ? 0.98
            : previousID
              ? 0.18
              : 0.61;
        c.globalAlpha =
          oldEdge * (1 - amount) +
          amount * (highlight ? 0.98 : active ? 0.18 : 0.61);
        c.lineWidth =
          (highlight ? 2.45 : 1.55) * Math.max(0.6, Math.pow(z, 0.65));
        c.lineCap = "round";
        c.stroke();
        if (showArrows.current) {
          const len = Math.min(10 * Math.sqrt(z), (d - ra - rb) * 0.38);
          function arrow(
            x: number,
            y: number,
            u: number,
            v: number,
            color: string,
          ) {
            c.fillStyle = color;
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(
              x - u * len - v * len * 0.46,
              y - v * len + u * len * 0.46,
            );
            c.lineTo(
              x - u * len + v * len * 0.46,
              y - v * len - u * len * 0.46,
            );
            c.closePath();
            c.fill();
          }
          arrow(x2, y2, ux, uy, b.color);
          if (edge.both) arrow(x1, y1, vx, vy, a.color);
        }
      }
      for (const [color, path] of batches) {
        c.strokeStyle = color;
        c.lineWidth = 0.8;
        c.globalAlpha = active ? 0.16 : 0.55;
        c.stroke(path);
      }
      if (wire) {
        const src = w.byId.get(wire.source),
          dst = w.byId.get(wire.target);
        if (src) {
          const dx = wire.end.x - X(src),
            dy = wire.end.y - Y(src),
            d = Math.hypot(dx, dy) || 1;
          const gap = reach(dx / d, dy / d, rsize(src));
          c.beginPath();
          c.moveTo(X(src) + (dx / d) * gap, Y(src) + (dy / d) * gap);
          c.lineTo(wire.end.x, wire.end.y);
          c.strokeStyle = dst?.color || src.color;
          c.lineWidth = 2;
          c.globalAlpha = 1;
          c.stroke();
        }
      }
      c.globalAlpha = 1;
      if (raster) {
        textHits.length = 0;
        serial++;
        if (space) visible.sort((a, b) => a.k - b.k);
        const labels: DrawPoint[] = [];
        const detail = detailRef.current;
        const gain = Math.pow(2, (detail - 50) / 23) * (portrait ? 1.32 : 1);
        const density = Math.min(
          1.3,
          Math.max(0.7, Math.sqrt((visible.length * 480) / (W * H))),
        );
        const dt = Math.min(50, Math.max(1, now - lastPaint));
        lastPaint = now;
        const transition = reduced ? 1 : 1 - Math.exp(-dt / 90);
        function writeLabel(r: {
          alpha: number;
          dx: number;
          dy: number;
          lines: string[];
          font: number;
          weight: number;
          color: string;
          p: Particle;
        }) {
          const x = X(r.p) + r.dx,
            y = Y(r.p) + r.dy;
          c.font = r.weight + " " + r.font + "px Manrope,sans-serif";
          c.globalAlpha = r.alpha;
          c.fillStyle = r.color;
          r.lines.forEach((l, i) => {
            const yy = y + (i - (r.lines.length - 1) / 2) * r.font * 1.24;
            if (visible.length < 460 || nbs?.has(r.p.id)) {
              c.lineWidth = 2.3;
              c.strokeStyle = "#111216";
              c.strokeText(l, x, yy);
            }
            c.fillText(l, x, yy);
          });
        }
        for (const a of visible) {
          const { x, y, s, k, p } = a;
          const lit = p.id === active,
            near = nbs?.has(p.id);
          const t = topics.get(p.id)!;
          const left = x - s / 2,
            top = y - s / 2;
          c.globalAlpha =
            (1 - amount) *
              (previousID && previousID !== p.id && !oldNbs?.has(p.id)
                ? 0.32
                : Math.min(1, k * 0.98)) +
            amount * (active && !lit && !near ? 0.32 : Math.min(1, k * 0.98));
          c.fillStyle = p.color;
          if (s < 3 && !t.cover && !lit && !selected.has(p.id))
            c.fillRect(left, top, s, s);
          else {
            c.beginPath();
            c.roundRect(left, top, s, s, s * 0.205);
            c.fill();
            if (t.cover) {
              let img = images.get(t.cover);
              if (!img) {
                img = new Image();
                images.set(t.cover, img);
                img.onload = () => {
                  if (!disposed) queued();
                };
                img.src = t.cover;
              }
              if (img.naturalWidth) {
                c.save();
                c.clip();
                c.drawImage(img, left, top, s, s);
                c.restore();
              }
            }
          }
          if (lit || selected.has(p.id)) {
            c.globalAlpha = 1;
            c.strokeStyle = p.color;
            const gap = Math.min(4, Math.max(0.85, s * 0.105));
            c.lineWidth = Math.min(1.65, Math.max(0.58, s * 0.059));
            c.beginPath();
            c.roundRect(
              left - gap,
              top - gap,
              s + gap * 2,
              s + gap * 2,
              s * 0.205 + gap,
            );
            c.stroke();
          }
          if (s > 4 || w.points.length < 700) visit({ x, y, w: s, h: s }, true);
          if (
            lit ||
            near ||
            detail === 100 ||
            (detail > 0 && (p.degree >= 7 || z * k * gain > 0.047))
          )
            labels.push(a);
        }
        labels.sort(
          (a, b) =>
            Number(b.p.id === active) - Number(a.p.id === active) ||
            Number(nbs?.has(b.p.id) ?? false) -
              Number(nbs?.has(a.p.id) ?? false) ||
            b.p.degree - a.p.degree,
        );
        c.textAlign = "center";
        c.textBaseline = "middle";
        let count = 0;
        for (const { p, x, y, s, k } of labels) {
          const lit = p.id === active,
            near = nbs?.has(p.id);
          const lo =
            p.degree >= 7
              ? 0.006
              : p.degree >= 3
                ? 0.048
                : p.degree === 2
                  ? 0.067
                  : 0.084;
          const f =
            lit || detail === 100
              ? 1
              : detail === 0
                ? 0
                : Math.min(
                    1,
                    Math.max(
                      near ? 0.95 : 0,
                      (z * k * gain - lo * density) /
                        (p.degree >= 7 ? 0.049 : 0.107),
                    ),
                  );
          if (f <= 0.035) continue;
          const title = topics.get(p.id)!.title || "без названия";
          const weight = p.degree >= 3 ? 640 : 510;
          const font = Math.min(
            22,
            Math.max(portrait ? 13 : 12, 16 * Math.pow(z * k, 0.32)),
          );
          const lines = [title];
          if (title.length > 14) {
            const gap = title.lastIndexOf(" ", 14);
            const cut = gap > 3 ? gap : 14;
            const rest = title.slice(cut).trimStart();
            lines[0] = title.slice(0, cut);
            lines.push(
              rest.length > 14 ? rest.slice(0, 13).trimEnd() + "…" : rest,
            );
          }
          const ww = Math.max(...lines.map((l) => width(l, weight) * font)) + 4,
            hh = font * 1.24 * lines.length;
          const off = (s + hh) / 2 + 6;
          let rect: Box | undefined;
          const options = [
            [0, off],
            [0, -off],
            [(ww + s) / 2 + 4, 0],
            [-(ww + s) / 2 - 4, 0],
          ];
          const pinned = sides.get(p.id);
          // Prefer the side facing away from the adjacent edges on first placement.
          let order = [0, 1, 2, 3];
          if (pinned === undefined && p.degree > 0 && labels.length < 480) {
            let dx = 0,
              dy = 0;
            for (const id of w.neighbors.get(p.id) || []) {
              const n = w.byId.get(id)!;
              const a = X(n) - x,
                b = Y(n) - y,
                m = Math.hypot(a, b) || 1;
              dx += a / m;
              dy += b / m;
            }
            const scores = [dy, -dy, dx, -dx];
            order.sort((a, b) => scores[a] - scores[b]);
          }
          for (const side of pinned === undefined ? order : [pinned]) {
            const [dx, dy] = options[side];
            const r = { x: x + dx, y: y + dy, w: ww, h: hh };
            if (
              r.x < ww / 2 ||
              r.x > W - ww / 2 ||
              r.y < hh / 2 ||
              r.y > H - hh / 2 ||
              (!lit && visit(r))
            )
              continue;
            sides.set(p.id, side);
            rect = r;
            break;
          }
          if (!rect && near && active === latest.current.active && z < 0.5) {
            const dir = x < X(w.byId.get(active)!) ? -1 : 1;
            for (const step of [0, -1, 1, -2, 2]) {
              const r = {
                x: x + dir * (ww / 2 + s / 2 + 6),
                y: y + step * (hh + 3),
                w: ww,
                h: hh,
              };
              if (
                r.x > ww / 2 &&
                r.x < W - ww / 2 &&
                r.y > hh / 2 &&
                r.y < H - hh / 2 &&
                !visit(r)
              ) {
                rect = r;
                break;
              }
            }
          }
          if (!rect) continue;
          textHits.push({ ...rect, id: p.id });
          const target =
            (p.degree >= 7 ? 0.5 + 0.5 * f : f * f * (3 - 2 * f)) *
            (active && !lit && !near ? 0.42 : 1);
          const prevLabel = fade.get(p.id);
          const prior = prevLabel?.alpha ?? 0;
          if (prevLabel && prior > 0.04 && !reduced) {
            const u = 1 - Math.exp(-dt / 65);
            const dx = rect.x - x,
              dy = rect.y - y;
            rect.x = x + prevLabel.dx + (dx - prevLabel.dx) * u;
            rect.y = y + prevLabel.dy + (dy - prevLabel.dy) * u;
            if (
              Math.abs(prevLabel.dx - dx) + Math.abs(prevLabel.dy - dy) > 0.6 &&
              !wheelFrame
            )
              queued();
          }
          const alpha = prior + (target - prior) * transition;
          const state = {
            alpha,
            frame: serial,
            dx: rect.x - x,
            dy: rect.y - y,
            lines,
            font,
            weight,
            color: ink(p.color),
            p,
          };
          fade.set(p.id, state);
          if (Math.abs(alpha - target) > 0.012 && !wheelFrame && !motion)
            queued();
          visit(rect, true);
          writeLabel(state);
          if (++count > Math.max(60, (W * H) / 1700)) break;
        }
        for (const [id, r] of fade) {
          if (r.frame === serial) continue;
          r.alpha *= 1 - transition;
          if (r.alpha < 0.015 || !w.byId.has(id)) {
            fade.delete(id);
            continue;
          }
          writeLabel(r);
          if (!wheelFrame && !motion) queued();
        }
        c.globalAlpha = 1;
        return;
      }
      if (active)
        positions.sort(
          (a, b) =>
            Number(b.lit) - Number(a.lit) ||
            Number(nbs?.has(b.p.id)) - Number(nbs?.has(a.p.id)),
        );
      for (const { p, s, e, lit } of positions) {
        const label = e.lastElementChild as HTMLSpanElement,
          x = X(p),
          y = Y(p);
        const detail = detailRef.current;
        const base =
          p.degree >= 7
            ? 0.115
            : p.degree >= 3
              ? 0.29
              : p.degree === 2
                ? 0.42
                : 0.53;
        const cutoff =
          (portrait ? base * 0.56 : base) * Math.pow(2, (50 - detail) / 23);
        const f = Math.max(
          0,
          Math.min(1, (z - cutoff * 0.57) / (cutoff * 0.85)),
        );
        const alpha = lit
          ? 1
          : detail === 0
            ? 0
            : detail === 100
              ? 1
              : f * f * (3 - 2 * f);
        function dim() {
          lastLabel.delete(label);
          label.style.opacity = "0";
          label.style.pointerEvents = "none";
        }
        if (alpha < 0.001) {
          dim();
          continue;
        }
        const font = Math.max(
          innerWidth <= 760 ? 13 : 11,
          Math.min(
            23,
            (p.degree > 4 ? 20 : p.degree >= 3 ? 17 : 15) * Math.pow(z, 0.32),
          ),
        );
        const title = label.textContent || "";
        const weight = p.degree >= 3 ? 640 : 510;
        const max = portrait
            ? Math.min(
                title.includes(" ") ? 90 : 122,
                Math.max(105, width("без названияаа", weight) * font + 4),
              )
            : width("без названияаа", weight) * font + 4,
          m = width(title, weight) * font,
          ww = Math.min(max, m + 6),
          hh = font * 1.32 * (m + 6 > max ? 2 : 1);
        const off = s / 2 + 4.1 + hh / 2;
        const candidates = [
          [0, off],
          [0, -off],
          [s * 0.5 + ww * 0.5 + 5.1, 0],
          [-s * 0.5 - ww * 0.5 - 5.1, 0],
          ...(portrait
            ? [
                [ww * 0.31, off],
                [ww * 0.21, off],
                [-ww * 0.21, off],
                [ww * 0.21, -off],
                [-ww * 0.21, -off],
                [-ww * 0.31, off],
                [ww * 0.31, -off],
                [-ww * 0.31, -off],
                [ww * 0.47, off],
                [-ww * 0.47, off],
                [ww * 0.47, -off],
                [-ww * 0.47, -off],
              ]
            : []),
        ];
        if (portrait) {
          const u = Math.max(
            -ww * 0.48,
            Math.min(
              ww * 0.48,
              Math.max(ww / 2 + 6 - x, Math.min(0, W - x - ww / 2 - 6)),
            ),
          );
          for (const delta of [0, 7, 15])
            candidates.push([u, off + delta], [u, -off - delta]);
        }
        const valid = candidates.filter(
          ([a, b]) =>
            x + a - ww / 2 >= 3 &&
            x + a + ww / 2 <= W - 3 &&
            y + b - hh / 2 >= 3 &&
            y + b + hh / 2 <= H - 3 &&
            !visit({ x: x + a, y: y + b, w: ww, h: hh }),
        );
        const clear = valid.find(([a, b]) => {
          for (const k of w.neighbors.get(p.id) || []) {
            const q = w.byId.get(k)!;
            const dx = X(q) - x,
              dy = Y(q) - y;
            const t = b ? b / dy : a / dx;
            if (
              t > 0 &&
              t < 1 &&
              Math.abs(dx * t - a) < ww / 2 + 6 &&
              Math.abs(dy * t - b) < hh / 2 + 5
            )
              return false;
          }
          return true;
        });
        let place = clear ?? valid[0] ?? (lit ? candidates[0] : undefined);
        if (!place) {
          dim();
          continue;
        }
        const rect = { x: x + place[0], y: y + place[1], w: ww, h: hh };
        visit(rect, true);
        if (!clear) masks.push({ ...rect, alpha });
        const css =
          "display:-webkit-box;max-width:" +
          max +
          "px;opacity:" +
          alpha +
          ";pointer-events:" +
          (alpha > 0.42 ? "auto" : "none") +
          ";font-size:" +
          font +
          "px;transform:translate(-50%,-50%) translate(" +
          place[0] +
          "px," +
          place[1] +
          "px)";
        if (lastLabel.get(label) !== css) {
          label.style.cssText = css;
          lastLabel.set(label, css);
        }
      }
      // Only de-emphasise the stroke behind text. No label background.
      c.globalCompositeOperation = "destination-out";
      c.fillStyle = "rgba(0,0,0,.48)";
      for (const b of masks) {
        c.globalAlpha = b.alpha;
        c.fillRect(b.x - b.w * 0.5, b.y - b.h * 0.5, b.w, b.h);
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    }
    const centre = () => inverse((W * 0.5 - ox) / z, (H * 0.5 - oy) / z);
    function tween(x: number, y: number, k: number, ms = 300) {
      hover = "";
      stopWheel();
      goalZ = k;
      cancelAnimationFrame(anim);
      const start = performance.now(),
        u = ox,
        v = oy,
        g = z,
        startWidth = W,
        startHeight = H;
      if (!ms || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        ox = x;
        oy = y;
        z = k;
        queued();
        return;
      }
      function frame(now: number) {
        const progress = Math.max(0, Math.min(1, (now - start) / ms));
        const t = progress ** 3 * (10 + progress * (6 * progress - 15));
        ox = u + (x - u) * t + (W - startWidth) / 2;
        oy = v + (y - v) * t + (H - startHeight) / 2;
        z = g + (k - g) * t;
        if (t < 1) navigate(true);
        else {
          fast = false;
          queued();
        }
        if (t < 1) anim = requestAnimationFrame(frame);
      }
      anim = requestAnimationFrame(frame);
    }
    function fit(ms = 385) {
      const xs = w.points.map(sx),
        ys = w.points.map(sy);
      const a = Math.min(...xs),
        b = Math.max(...xs),
        t = Math.min(...ys),
        f = Math.max(...ys);
      if (!xs.length) return tween(W / 2, H / 2, 1, 0);
      const factor = Math.min(
        1.07,
        (W - (portrait ? 46 : 36)) / (b - a + (W <= 600 ? 65 : 202)),
        (H - (W <= 760 ? 75 : 45)) / (f - t + 110),
      );
      const k = Math.max(0.01, factor);
      tween(
        W / 2 - (a + b) * 0.5 * k,
        H / 2 - (f + t) * 0.5 * k - (W <= 760 ? 3 : 9),
        k,
        ms,
      );
    }
    function focus(id: string, ms = 570) {
      const p = w.byId.get(id);
      if (!p) return;
      const neighborhood = Array.from(w.neighbors.get(id) || [])
        .map((k) => w.byId.get(k)!)
        .filter(Boolean);
      const distances = neighborhood
        .map((n) =>
          Math.max(
            (Math.abs(sx(n) - sx(p)) * 2) / Math.max(180, W - 140),
            (Math.abs(sy(n) - sy(p)) * 2) / Math.max(180, H - 110),
          ),
        )
        .sort((a, b) => a - b);
      const extent =
        distances[Math.max(0, Math.ceil(distances.length * 0.8) - 1)] || 0;
      const k = Math.max(0.16, Math.min(0.91, 0.86 / extent));
      tween(W / 2 - sx(p.home) * k, H / 2 - 14 - sy(p.home) * k, k, ms);
    }
    function resize() {
      const old = centre(),
        first = !W,
        wasWidth = W,
        wasHeight = H;
      W = root.clientWidth;
      H = root.clientHeight;
      box = root.getBoundingClientRect();
      if (!first && W === wasWidth && H === wasHeight) return;
      portrait = innerWidth <= 760 && innerHeight > innerWidth;
      dpr = Math.min(devicePixelRatio, portrait ? 1.5 : 2);
      baseZ = 0;
      padX = raster ? 0 : Math.ceil(W * 0.24);
      padY = raster ? 0 : Math.ceil(H * 0.24);
      const cw = W + 2 * padX,
        ch = H + 2 * padY;
      dpr = Math.min(dpr, Math.sqrt(6000000 / (cw * ch)));
      if (!W || !H) return;
      // Keep spare backing pixels during continuous panel/header resizes.
      const bucket = (size: number) => Math.ceil((size * dpr) / 128) * 128;
      const bw = bucket(cw),
        bh = bucket(ch);
      if (cv.width !== bw) cv.width = bw;
      if (cv.height !== bh) cv.height = bh;
      cv.style.cssText =
        "left:0;top:0;width:" + bw / dpr + "px;height:" + bh / dpr + "px";
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (first) {
        if (latest.current.active) focus(latest.current.active, 0);
        else fit(0);
      } else {
        ox += (W - wasWidth) * 0.5;
        oy += (H - wasHeight) * 0.5;
      }
      cancelAnimationFrame(raf);
      paint();
    }
    function zoom(factor: number, x = W / 2, y = H / 2, smooth = false) {
      const k = Math.max(0.01, Math.min(4, z * factor));
      tween(
        x - ((x - ox) * k) / z,
        y - ((y - oy) * k) / z,
        k,
        smooth ? 235 : 0,
      );
    }
    let wheelFrame = 0,
      anchor = { x: 0, y: 0 },
      previous = 0;
    function stopWheel() {
      cancelAnimationFrame(wheelFrame);
      wheelFrame = 0;
    }
    function wheelStep(now: number) {
      hover = "";
      const blend = 1 - Math.exp(-Math.max(1, now - previous) / 76);
      previous = now;
      const next =
        Math.abs(goalZ - z) < 0.001 ? goalZ : z + (goalZ - z) * blend;
      ox = anchor.x - ((anchor.x - ox) * next) / z;
      oy = anchor.y - ((anchor.y - oy) * next) / z;
      z = next;
      navigate(true);
      wheelFrame = z === goalZ ? 0 : requestAnimationFrame(wheelStep);
    }
    function wheel(e: WheelEvent) {
      if (
        (e.target as HTMLElement).closest(
          "nav,.boxSelect,.atlasMini,.panelHandles",
        )
      )
        return;
      e.preventDefault();
      if (corner || drag || wire || stroke) return;
      cancelAnimationFrame(anim);
      if (!wheelFrame) {
        previous = performance.now() - 10;
        box = root.getBoundingClientRect();
      }
      anchor = { x: e.clientX - box.left, y: e.clientY - box.top };
      const dy =
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1);
      goalZ = Math.max(
        0.01,
        Math.min(
          4,
          goalZ *
            Math.exp(
              -Math.max(-200, Math.min(200, dy)) *
                (e.ctrlKey ? 0.0078 : 0.00176),
            ),
        ),
      );
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        zoom(goalZ / z, anchor.x, anchor.y);
        navigate();
      } else if (!wheelFrame) wheelFrame = requestAnimationFrame(wheelStep);
    }
    let box = root.getBoundingClientRect();
    function local(e: MouseEvent) {
      if (e.type === "pointerdown" || !pointers.size)
        box = root.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    }
    function target(e: PointerEvent) {
      return closestTile(
        e,
        (e.target as HTMLElement).closest<HTMLButtonElement>("[data-topic]")
          ?.dataset.topic || "",
      );
    }
    function down(e: PointerEvent) {
      box = root.getBoundingClientRect();
      if (
        (e.target as HTMLElement).closest(
          ".paintTools,.atlasMini,.boxSelect,.showMini",
        )
      )
        return;
      if (tool.current.pen && e.button !== 0) return;
      if (tool.current.pen && e.button === 0) {
        if (stroke) return;
        stopWheel();
        cancelAnimationFrame(anim);
        root.setPointerCapture(e.pointerId);
        inkPointer = e.pointerId;
        const { color, width, dash, opacity } = tool.current.brush;
        stroke = { color, width, dash, opacity, points: [unproject(local(e))] };
        queued();
        return;
      }
      turn = space && (e.shiftKey ? z >= 0.26 : z < 0.26);
      if (turn) {
        pivot = undefined;
        let best = Infinity;
        for (const a of visible) {
          const d = (a.x - W / 2) ** 2 + (a.y - H / 2) ** 2;
          if (d < best) {
            best = d;
            pivot = a.p;
            anchorX = a.x;
            anchorY = a.y;
          }
        }
      }
      pressYaw = yaw;
      pressPitch = pitch;
      const drawing =
        !space && e.button === 2 && latest.current.editor && !!target(e);
      if (
        (!drawing && e.button !== 0) ||
        (e.target as HTMLElement).closest(
          "nav,.boxSelect,.atlasMini,.panelHandles",
        )
      )
        return;
      stopWheel();
      fast = false;
      goalZ = z;
      cancelAnimationFrame(anim);
      const v = local(e);
      if (drawing) {
        wire = { source: target(e), end: v, target: "" };
        e.preventDefault();
        queued();
      }
      root.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, v);
      if (pointers.size > 1) {
        endBox();
        starts.clear();
        drag = null;
        wire = null;
        stop();
        pin = undefined;
        return;
      }
      const id = target(e),
        n = w.byId.get(id);
      starts.clear();
      if (!space && latest.current.editor && !drawing) {
        if (!id && (e.shiftKey || modeRef.current)) {
          selected.clear();
          corner = v;
          drag = null;
          hover = "";
          queued();
          return;
        }
        if (!selected.has(id)) {
          selected.clear();
          queued();
        }
        if (selected.has(id))
          for (const k of selected) {
            const p = w.byId.get(k);
            if (p) starts.set(k, { x: p.x, y: p.y });
          }
      }
      drag = {
        id,
        start: v,
        old:
          n && !space && !(e.pointerType === "touch" && !latest.current.editor)
            ? { x: n.x, y: n.y }
            : { x: ox, y: oy },
        moved: false,
      };
      hover = "";
      queued();
    }
    function move(e: PointerEvent) {
      if (
        (e.target as HTMLElement).closest(
          ".paintTools,.atlasMini,.boxSelect,.showMini",
        )
      )
        return;
      if (stroke && inkPointer === e.pointerId) {
        const p = unproject(local(e)),
          pts = stroke.points,
          l = pts[pts.length - 1];
        if (tool.current.brush.straight) pts[1] = p;
        else if (
          pts.length < 4096 &&
          Math.hypot(p.x - l.x, p.y - l.y) * z >= 1.8
        )
          pts.push(p);
        queued();
        return;
      }
      if (!pointers.has(e.pointerId)) {
        if (e.pointerType === "mouse" && !drag && !fast) {
          const h = tool.current.pen ? "" : target(e);
          if (h !== hover) {
            hover = h;
            queued();
          }
        }
        return;
      }
      const v = local(e),
        old = pointers.get(e.pointerId)!;
      pointers.set(e.pointerId, v);
      if (wire) {
        wire.end = v;
        wire.target = at(e);
        queued();
        return;
      }
      if (pointers.size > 1) {
        const peer = Array.from(pointers).find(
          ([id]) => id !== e.pointerId,
        )![1];
        const f =
          Math.hypot(v.x - peer.x, v.y - peer.y) /
          Math.max(1, Math.hypot(old.x - peer.x, old.y - peer.y));
        zoom(f, (old.x + peer.x) * 0.5, (old.y + peer.y) * 0.5);
        ox += (v.x - old.x) * 0.5;
        oy += (v.y - old.y) * 0.5;
        navigate();
        return;
      }
      if (corner) {
        const x = Math.min(v.x, corner.x),
          y = Math.min(v.y, corner.y),
          width = Math.abs(v.x - corner.x),
          height = Math.abs(v.y - corner.y);
        const box = outline.current!;
        box.hidden = false;
        box.style.cssText =
          "left:" +
          x +
          "px;top:" +
          y +
          "px;width:" +
          width +
          "px;height:" +
          height +
          "px";
        selected.clear();
        for (const n of w.points) {
          const a = ox + sx(n) * z,
            b = oy + sy(n) * z;
          if (a >= x && a <= x + width && b >= y && b <= y + height)
            selected.add(n.id);
        }
        queued();
        return;
      }
      if (!drag) return;
      const dx = v.x - drag.start.x,
        dy = v.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      root.classList.add("grabbing");
      const n = w.byId.get(drag.id);
      if (turn) {
        const sensitivity = 0.0046 / Math.max(1, z * 5);
        yaw = pressYaw + dx * sensitivity;
        pitch = Math.max(-1.32, Math.min(1.32, pressPitch - dy * sensitivity));
        project();
        if (pivot) {
          ox = anchorX - sx(pivot) * z;
          oy = anchorY - sy(pivot) * z;
        }
      } else if (
        space ||
        !n ||
        (e.pointerType === "touch" && !latest.current.editor)
      ) {
        ox = drag.old.x + dx;
        oy = drag.old.y + dy;
        navigate();
      } else {
        const shift = inverse(dx / z, dy / z);

        for (const [key, start] of starts) {
          const p = w.byId.get(key);
          if (p) {
            p.x = start.x + shift.x;
            p.y = start.y + shift.y;
          }
        }
        pin = n;
        n.x = drag.old.x + shift.x;
        n.y = drag.old.y + shift.y;
        if (!latest.current.editor) run();
      }
      queued();
    }
    function up(e: PointerEvent) {
      if (stroke && inkPointer === e.pointerId) {
        const result = stroke;
        stroke = undefined;
        if (e.type === "pointerup" && result.points.length > 1)
          drawChange([...latest.current.ink, result]);
        queued();
        return;
      }
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (corner) {
        endBox();
        if (e.type !== "pointerup") selected.clear();
        modeRef.current = false;
        select(false);
        queued();
        return;
      }
      root.classList.remove("grabbing");
      if (wire) {
        const dest = at(e);
        if (dest && wire.source !== dest && e.type === "pointerup")
          latest.current.join(wire.source, dest);
        wire = null;
        drag = null;
        hover = "";
        queued();
        return;
      }
      if (drag && !drag.moved && e.type === "pointerup")
        latest.current.onPick(drag.id);
      if (pin) {
        if (latest.current.editor) {
          if (e.type === "pointerup" && starts.size > 1) {
            const moved = new Map<string, Pt>();
            for (const k of starts.keys()) {
              const n = w.byId.get(k);
              if (n) moved.set(k, { x: n.x, y: n.y });
            }
            latest.current.moveGroup(moved);
          } else if (e.type === "pointerup")
            latest.current.moveNode(pin.id, { x: pin.x, y: pin.y });
          else stop();
        } else run();
        pin = undefined;
      }
      drag = null;
      queued();
    }
    const leave = () => {
      hover = "";
      queued();
    };
    const bindings: [string, any][] = [
      [
        "touchend",
        (e: TouchEvent) => {
          if (
            e.cancelable &&
            !(e.target as HTMLElement).closest(
              ".boxSelect,.atlasMini,.paintTools",
            )
          )
            e.preventDefault();
        },
      ],
      ["pointerdown", down],
      ["pointermove", move],
      ["pointerup", up],
      ["pointercancel", up],
      ["pointerleave", leave],
      ["wheel", wheel],
    ];
    for (const [name, fn] of bindings)
      root.addEventListener(name, fn, { passive: false });
    const refresh = () => {
      metrics.clear();
      queued();
    };
    document.fonts.ready.then(refresh);
    const ro = new ResizeObserver(resize);
    ro.observe(root);
    project();
    resize();
    document.fonts.ready.then(queued);
    agent.current = {
      fit,
      focus,
      centre,
      dimension(enable: boolean) {
        cancelAnimationFrame(flight);
        if (!space && !enable) return;
        stopWheel();
        cancelAnimationFrame(anim);
        fast = false;
        stop();
        selected.clear();
        endBox();
        stroke = undefined;
        wire = null;
        drag = null;
        const origin = blend,
          time = performance.now();
        const p =
          w.byId.get(latest.current.active) ??
          w.points.reduce(
            (best, n) =>
              Math.hypot(sx(n) * z + ox - W / 2, sy(n) * z + oy - H / 2) <
              Math.hypot(sx(best) * z + ox - W / 2, sy(best) * z + oy - H / 2)
                ? n
                : best,
            w.points[0],
          );
        space = true;
        const advance = (now: number) => {
          const a = reduced ? 1 : Math.min(1, Math.max(0, (now - time) / 535));
          const x = p ? sx(p) : 0,
            y = p ? sy(p) : 0;
          blend = origin + ((enable ? 1 : 0) - origin) * a * a * (3 - 2 * a);
          project();
          if (p) {
            ox += (x - sx(p)) * z;
            oy += (y - sy(p)) * z;
          }
          if (a < 1) flight = requestAnimationFrame(advance);
          else {
            space = enable;
            dirtyMini = true;
          }
          queued();
        };
        advance(time);
      },
      cancelTool: () => {
        hover = "";
        cancel();
      },
      flush: stop,
      absolute: (value: number) => zoom(value / z, W / 2, H / 2, true),
      zoom: (n: number) => zoom(n, W / 2, H / 2, true),
      queue: queued,
      update() {
        if (!latest.current.editor) cancel();
        baseZ = 0;
        const prev = w;
        const key = latest.current.active || latest.current.branch;
        const oldPoint = prev.byId.get(key);
        const snapshot =
          space && oldPoint ? [sx(oldPoint), sy(oldPoint)] : null;
        dirtyMini = true;
        w = build(latest.current.data);
        project();
        const currentPoint = w.byId.get(key);
        if (snapshot && currentPoint) {
          ox += (snapshot[0] - sx(currentPoint)) * z;
          oy += (snapshot[1] - sy(currentPoint)) * z;
        }
        topics = new Map(latest.current.data.map((t) => [t.id, t]));
        for (const k of selected) if (!w.byId.has(k)) selected.delete(k);
        const now = performance.now();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
          for (const p of w.points) {
            const old = prev.byId.get(p.id);
            if (old && old.degree !== p.degree)
              growth.set(p.id, { from: radius(old, now), start: now });
          }
        for (const id of growth.keys()) if (!w.byId.has(id)) growth.delete(id);
        pin = undefined;
        motion = 0;
        wire = null;
        queued();
      },
    };
    return () => {
      window.removeEventListener("keydown", escape, true);
      stopWheel();
      clearTimeout(settle);
      disposed = true;
      cancelAnimationFrame(flight);
      ro.disconnect();
      for (const [name, fn] of bindings) root.removeEventListener(name, fn);
      cancelAnimationFrame(anim);
      cancelAnimationFrame(raf);
    };
  }, [raster]);
  useLayoutEffect(() => agent.current.dimension(spatial), [spatial]);
  useLayoutEffect(
    () => agent.current.update(),
    [signature, props.editor, graph],
  );

  useEffect(() => {
    const a = agent.current;
    a.queue();
    if (props.active && !props.holdCamera.current) a.focus(props.active);
    props.holdCamera.current = false;
  }, [props.active]);
  useEffect(() => agent.current.queue(), [graph, props.ink, pen]);
  return (
    <div
      className={tool.current.pen ? "board inking" : "board"}
      ref={el}
      onContextMenu={(e) => {
        if (props.editor) e.preventDefault();
      }}
    >
      {miniOff && (
        <button
          className="showMini"
          title="показать мини-карту"
          onClick={flipMini}
        >
          <MiniIcon />
        </button>
      )}
      <div className="atlasMini" data-off={miniOff} hidden title="обзор атласа">
        <button
          className="hideMini"
          title="скрыть мини-карту"
          onClick={flipMini}
        >
          <EyeOff />
        </button>
        <button className="miniPlus" title="изменить размер мини-карты">
          ⤢
        </button>
        <Handles name="mini" />
        <canvas width="540" height="360" />
        <i />
      </div>
      <div hidden ref={outline} className="selectionRect" />
      {createPortal(
        <>
          {props.editor && !spatial && (
            <button
              className="boxSelect"
              aria-pressed={selectMode}
              title="выделить рамкой · Shift + перетаскивание"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              onClick={() => {
                penSet(false);
                modeRef.current = !modeRef.current;
                select(modeRef.current);
              }}
            >
              <BoxSelect />
            </button>
          )}
          {props.editor && !spatial && (
            <div className="paintTools">
              <button
                title="рисовать на карте"
                aria-pressed={pen}
                onClick={() => {
                  if (!pen) agent.current.cancelTool();
                  penSet(!pen);
                  modeRef.current = false;
                  select(false);
                }}
              >
                <PenLine />
              </button>
              {pen && (
                <div className="inkTray">
                  <input
                    aria-label="цвет линии"
                    type="color"
                    value={brush.color}
                    onChange={(e) =>
                      setBrush({ ...brush, color: e.target.value })
                    }
                  />
                  <button
                    title="чёрная линия"
                    onClick={() =>
                      setBrush({ ...brush, color: "#000000", opacity: 1 })
                    }
                  >
                    <i />
                  </button>
                  <button
                    title="прямая или от руки"
                    aria-pressed={brush.straight}
                    onClick={() =>
                      setBrush({ ...brush, straight: !brush.straight })
                    }
                  >
                    {brush.straight ? "прямая" : "кисть"}
                  </button>
                  <button
                    title="пунктир"
                    aria-pressed={brush.dash}
                    onClick={() => setBrush({ ...brush, dash: !brush.dash })}
                  >
                    ┄
                  </button>
                  <input
                    title="толщина"
                    type="range"
                    min="1"
                    max="24"
                    value={brush.width}
                    onChange={(e) =>
                      setBrush({ ...brush, width: +e.target.value })
                    }
                  />
                  <input
                    title="прозрачность"
                    type="range"
                    min=".1"
                    max="1"
                    step=".05"
                    value={brush.opacity}
                    onChange={(e) =>
                      setBrush({ ...brush, opacity: +e.target.value })
                    }
                  />
                  <button
                    disabled={!props.ink.length && !past.current.length}
                    title="отменить действие кисти · Ctrl+Z"
                    onClick={() => stepInk()}
                  >
                    <Undo2 />
                  </button>
                  <button
                    disabled={!future.current.length}
                    title="повторить действие кисти · Ctrl+Y"
                    onClick={() => stepInk(true)}
                  >
                    <Redo2 />
                  </button>
                  <button
                    title="сбросить настройки кисти"
                    onClick={() =>
                      setBrush({
                        color: "#f4aa72",
                        dash: false,
                        width: 3,
                        opacity: 0.76,
                        straight: false,
                      })
                    }
                  >
                    <RotateCcw />
                  </button>
                  <button
                    className="wipe"
                    title="очистить рисунок"
                    disabled={!props.ink.length}
                    onClick={() => {
                      if (
                        confirm(
                          "Убрать все штрихи карты? Темы и связи останутся. Отменить можно стрелкой назад в кисти.",
                        )
                      )
                        drawChange([]);
                    }}
                  >
                    <Eraser />
                    очистить
                  </button>
                </div>
              )}
            </div>
          )}
        </>,
        document.getElementById("mapEditTools")!,
      )}
      <div
        className="world"
        style={{
          position: "absolute",
          inset: 0,
          transformOrigin: "0 0",
          willChange: "transform",
        }}
      >
        <canvas ref={canvas} />
        {React.useMemo(
          () =>
            raster
              ? null
              : graph.map((t) => {
                  return (
                    <button
                      className="dot"
                      data-topic={t.id}
                      key={t.id}
                      aria-label={t.title}
                      ref={(e) => {
                        if (e) nodes.current.set(t.id, e);
                        else nodes.current.delete(t.id);
                      }}
                      onClick={(e) => {
                        if (e.detail === 0) latest.current.onPick(t.id);
                      }}
                    >
                      <span className={t.cover ? "tile photo" : "tile"}>
                        {t.cover && (
                          <img alt="" src={t.cover} draggable={false} />
                        )}
                      </span>
                      <span className="caption">
                        {t.title || "без названия"}
                      </span>
                    </button>
                  );
                }),
          [graph, raster],
        )}
      </div>
      {createPortal(
        <nav>
          <button title="отдалить" onClick={() => agent.current.zoom(0.78)}>
            <Minus />
          </button>
          {manual ? (
            <input
              aria-label="масштаб в процентах"
              className="pct"
              autoFocus
              defaultValue={pct.current}
              inputMode="numeric"
              onFocus={(e) => e.target.select()}
              onBlur={(e) => {
                const v = Number(
                  e.target.value.replace("%", "").replace(",", "."),
                );
                if (v > 0 && Number.isFinite(v))
                  agent.current.absolute(v / 100);
                setManual(false);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  e.currentTarget.value = "";
                  setManual(false);
                }
              }}
            />
          ) : (
            <button
              ref={meter}
              className="pct"
              title="двойной щелчок — ввести масштаб"
              onClick={() => {
                if (innerWidth <= 760) setManual(true);
              }}
              onDoubleClick={() => setManual(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setManual(true);
              }}
            >
              {pct.current}%
            </button>
          )}
          <button title="приблизить" onClick={() => agent.current.zoom(1.28)}>
            <Plus />
          </button>
          <em />
          <button
            title="показать весь граф"
            onClick={() => agent.current.fit()}
          >
            <Scan />
          </button>
          <em />
          <div className="level">
            <button
              title="влево — только при выборе, вправо — дольше при отдалении"
              onClick={() => {
                detailSet(50);
                detailRef.current = 50;
                agent.current.queue();
                try {
                  localStorage.setItem(labelKey, "50");
                } catch {}
              }}
            >
              подписи
            </button>
            <input
              aria-label="видимость подписей"
              type="range"
              min="0"
              max="100"
              value={detail}
              onChange={(e) => {
                const v = +e.target.value;
                detailRef.current = v;
                detailSet(v);
                agent.current.queue();
                try {
                  localStorage.setItem(labelKey, String(v));
                } catch {}
              }}
            />
          </div>
          <em />
          <button
            className="mode"
            title="направление связей"
            aria-pressed={arrows}
            onClick={() => {
              const next = !arrows;
              setArrows(next);
              showArrows.current = next;
              agent.current.queue();
              try {
                localStorage.setItem(prefKey + ".arrows", String(next));
              } catch {}
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="M3 12H21M14 5L21 12L14 19" />
            </svg>
          </button>
          {
            <button
              className="mode orbit"
              aria-pressed={spatial}
              title="3D · до 26% вращение, ближе — перемещение. Shift меняет действие"
              onClick={() => {
                select(false);
                modeRef.current = false;
                penSet(false);
                setOrbit(!orbit);
              }}
            >
              3D
            </button>
          }
        </nav>,
        document.getElementById("tools")!,
      )}
    </div>
  );
});

import { createPortal } from "react-dom";
import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  forwardRef,
  useImperativeHandle,
} from "react";
import { Minus, Plus, Scan, BoxSelect } from "lucide-react";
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
import type { Topic } from "./store";
const labelKey = prefKey + ".labels";
export type Actions = {
  focus: (id: string) => void;
  fit: () => void;
  centre: () => Pt;
  flush: () => void;
};
type Props = {
  data: Topic[];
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
  const signature = React.useMemo(
    () =>
      JSON.stringify(
        props.data.map((t) => [t.id, t.links, tone(t), !!t.cover, t.x, t.y]),
      ),
    [props.data],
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
    const sx = (n: Pt) => (portrait ? -n.y : n.x),
      sy = (n: Pt) => (portrait ? n.x * 1.14 : n.y);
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
    let wire: { source: string; end: Pt; target: string } | null = null;
    function closestTile(e: PointerEvent, fallback: string) {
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
    function stop() {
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
    function paint() {
      raf = 0;
      if (motion) {
        const speed = tick(w, pin);
        if (pin || (--motion && speed > 0.018)) queued();
        else stop();
      }
      let active =
        wire?.target || wire?.source || hover || latest.current.active;
      const nbs = w.neighbors.get(active);
      if (Math.round(z * 100) !== lastPct) {
        lastPct = pct.current = Math.round(z * 100);
        if (meter.current) meter.current.textContent = lastPct + "%";
      }
      if (fast && baseZ && !motion && !growth.size && !wire && !corner) {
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
      c.clearRect(-padX, -padY, W + 2 * padX, H + 2 * padY);
      const scale = Math.pow(z, 0.88);
      const now = performance.now();
      const rsize = (p: Particle) => Math.max(4, radius(p, now) * scale);
      const X = (n: Pt) => ox + sx(n) * z,
        Y = (n: Pt) => oy + sy(n) * z;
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
        e.classList.toggle("picked", p.id === latest.current.active);
        e.classList.toggle("lit", lit);
        e.classList.toggle("nearby", !!nbs?.has(p.id));
        e.classList.toggle("faint", !!active && !lit && !nbs?.has(p.id));
        e.classList.toggle("hub", p.degree >= 3);

        e.style.zIndex = lit ? "4" : nbs?.has(p.id) ? "3" : "1";
        visit({ x, y, w: s, h: s }, true);
        positions.push({ p, s, e, lit });
      }
      for (const edge of w.edges) {
        const { a, b } = edge;
        const ax = X(a),
          ay = Y(a),
          bx = X(b),
          by = Y(b),
          dx = bx - ax,
          dy = by - ay,
          d = Math.hypot(dx, dy);
        if (
          d < 10 ||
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
        c.globalAlpha = highlight ? 0.98 : active ? 0.18 : 0.61;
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
        const base = p.degree >= 3 ? 0.29 : p.degree === 2 ? 0.42 : 0.53;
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
        const weight = p.degree >= 3 ? 700 : 550;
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
      stopWheel();
      goalZ = k;
      cancelAnimationFrame(anim);
      const start = performance.now(),
        u = ox,
        v = oy,
        g = z;
      if (!ms || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        ox = x;
        oy = y;
        z = k;
        queued();
        return;
      }
      function frame(now: number) {
        let t = 1 - (1 - Math.max(0, Math.min(1, (now - start) / ms))) ** 3;
        ox = u + (x - u) * t;
        oy = v + (y - v) * t;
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
    function fit(ms = 320) {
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
      const k = Math.max(0.035, factor);
      tween(
        W / 2 - (a + b) * 0.5 * k,
        H / 2 - (f + t) * 0.5 * k - (W <= 760 ? 3 : 9),
        k,
        ms,
      );
    }
    function focus(id: string, ms = 320) {
      const p = w.byId.get(id);
      if (!p) return;
      let k = Math.min(1.6, Math.max(0.83, z));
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
      padX = Math.ceil(W * 0.24);
      padY = Math.ceil(H * 0.24);
      const cw = W + 2 * padX,
        ch = H + 2 * padY;
      dpr = Math.min(dpr, Math.sqrt(6000000 / (cw * ch)));
      cv.style.cssText =
        "left:" +
        -padX +
        "px;top:" +
        -padY +
        "px;width:" +
        cw +
        "px;height:" +
        ch +
        "px";
      cv.width = Math.ceil(cw * dpr);
      cv.height = Math.ceil(ch * dpr);
      c.setTransform(dpr, 0, 0, dpr, padX * dpr, padY * dpr);
      const ms = !first && (wasWidth !== W || wasHeight !== H) ? 300 : 0;
      if (!W || !H) return;
      if (latest.current.active) focus(latest.current.active, ms);
      else if (first || !drag) fit(ms);
      else tween(W / 2 - sx(old) * z, H / 2 - sy(old) * z, z, 0);
      queued();
    }
    function zoom(factor: number, x = W / 2, y = H / 2, smooth = false) {
      const k = Math.max(0.035, Math.min(4, z * factor));
      tween(
        x - ((x - ox) * k) / z,
        y - ((y - oy) * k) / z,
        k,
        smooth ? 180 : 0,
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
      const blend = 1 - Math.exp(-Math.max(1, now - previous) / 48);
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
      if ((e.target as HTMLElement).closest("nav,.boxSelect")) return;
      e.preventDefault();
      if (corner || drag || wire) return;
      cancelAnimationFrame(anim);
      if (!wheelFrame) {
        previous = performance.now() - 10;
        box = root.getBoundingClientRect();
      }
      anchor = { x: e.clientX - box.left, y: e.clientY - box.top };
      const dy =
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1);
      goalZ = Math.max(
        0.035,
        Math.min(
          4,
          goalZ *
            Math.exp(
              -Math.max(-200, Math.min(200, dy)) * (e.ctrlKey ? 0.009 : 0.002),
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
      const drawing = e.button === 2 && latest.current.editor && !!target(e);
      if (
        (!drawing && e.button !== 0) ||
        (e.target as HTMLElement).closest("nav,.boxSelect")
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
      if (latest.current.editor && !drawing) {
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
          n && !(e.pointerType === "touch" && !latest.current.editor)
            ? { x: n.x, y: n.y }
            : { x: ox, y: oy },
        moved: false,
      };
      hover = "";
      queued();
    }
    function move(e: PointerEvent) {
      if (!pointers.has(e.pointerId)) {
        if (e.pointerType === "mouse" && !drag && !fast) {
          const h = target(e);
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
      if (!n || (e.pointerType === "touch" && !latest.current.editor)) {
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
          if (e.cancelable && !(e.target as HTMLElement).closest(".boxSelect"))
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
    resize();
    document.fonts.ready.then(queued);
    agent.current = {
      fit,
      focus,
      centre,
      flush: stop,
      absolute: (value: number) => zoom(value / z, W / 2, H / 2, true),
      zoom: (n: number) => zoom(n, W / 2, H / 2, true),
      queue: queued,
      update() {
        if (!latest.current.editor) cancel();
        baseZ = 0;
        const prev = w;
        w = build(latest.current.data);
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
      ro.disconnect();
      for (const [name, fn] of bindings) root.removeEventListener(name, fn);
      cancelAnimationFrame(anim);
      cancelAnimationFrame(raf);
    };
  }, []);
  useLayoutEffect(() => agent.current.update(), [signature, props.editor]);

  useEffect(() => {
    const a = agent.current;
    a.queue();
    if (props.active) a.focus(props.active);
  }, [props.active]);
  useEffect(() => agent.current.queue(), [props.data]);
  return (
    <div
      className="board"
      ref={el}
      onContextMenu={(e) => {
        if (props.editor) e.preventDefault();
      }}
    >
      <div hidden ref={outline} className="selectionRect" />
      {props.editor && (
        <button
          className="boxSelect"
          aria-pressed={selectMode}
          title="выделить рамкой · Shift + перетаскивание"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={() => {
            modeRef.current = !modeRef.current;
            select(modeRef.current);
          }}
        >
          <BoxSelect />
        </button>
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
            props.data.map((t) => {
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
                    {t.cover && <img alt="" src={t.cover} draggable={false} />}
                  </span>
                  <span className="caption">{t.title || "без названия"}</span>
                </button>
              );
            }),
          [props.data],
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
        </nav>,
        document.getElementById("tools")!,
      )}
    </div>
  );
});

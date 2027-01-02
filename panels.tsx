import React, { useLayoutEffect, useRef } from "react";
import { GripHorizontal, RotateCcw } from "lucide-react";
import type { Topic } from "./store";

export function readerRows(rows: Topic[]) {
  const clean = rows.filter(
    (t) => !/^новая тема(?:\s+\d+)?$/i.test(t.title.trim()) && t.title.trim(),
  );
  const ids = new Set(clean.map((t) => t.id));
  return clean.map((t) => ({ ...t, links: t.links.filter((k) => ids.has(k)) }));
}

// Move only the original positions of the introductory branches. Edited positions stay put.
const initial: Record<string, number[]> = {
  "1": [-699, -84, -396, -78],
  "2": [97, -139, 1, -107],
  "3": [92, -276, 15, -247],
  "4": [-389, 383, -270, 176],
  "5": [-823, -90, -532, -80],
  "6": [264, -184, 146, -137],
  "7": [-335, -397, -267, -305],
  "8": [63, -408, -24, -388],
  "9": [-356, 500, -219, 304],
  "10": [-473, 484, -366, 299],
  "11": [-951, 330, -639, 60],
  "12": [-966, -106, -676, -95],
  "13": [-912, -191, -621, -200],
  "14": [379, -283, 251, -226],
  "15": [396, -157, 292, -117],
  "16": [341, -76, 221, -24],
  "17": [233, -377, 135, -347],
  "18": [-531, 381, -411, 167],
};
export function layout(rows: Topic[]) {
  if (!rows.some((t) => t.id === "0" && t.title === "coss.")) return rows;
  return rows.map((t) => {
    const a = initial[t.id];
    return a && Math.round(t.x) === a[0] && Math.round(t.y) === a[1]
      ? { ...t, x: a[2], y: a[3] }
      : t;
  });
}
type Placement = {
  w?: number;
  x?: number;
  y?: number;
  h?: number;
  original?: number;
  expanded?: boolean;
};
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, hi));
export function Handles({ name }: { name: "topic" | "tree" | "mini" }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const controls = ref.current!,
      panel = controls.parentElement!,
      area = panel.parentElement!;
    const mini = name === "mini",
      left = name === "tree",
      key = "coss.dock.2." + name;
    let cfg: Placement = {};
    try {
      cfg = JSON.parse(localStorage.getItem(key) || "{}") || {};
    } catch {}
    const save = () => {
      try {
        localStorage.setItem(key, JSON.stringify(cfg));
      } catch {}
    };
    const compact = () =>
      !mini &&
      matchMedia("(max-width:760px),(max-width:970px) and (max-height:490px)")
        .matches;
    function apply() {
      const w = area.clientWidth,
        h = area.clientHeight;
      if (!w || !h) return;
      const enabled = !compact();
      const floating = enabled && cfg.x != null;
      panel.classList.toggle("floating", floating);
      const max = mini
        ? Math.min(460, w - 20, 1.5 * (h - 20))
        : left
          ? Math.min(530, w - 60)
          : Math.min(w - 100, 980);
      if (
        enabled &&
        (!left || panel.classList.contains("unfolded")) &&
        cfg.w != null
      )
        panel.style.width =
          clamp(
            cfg.w,
            Math.min(
              max,
              mini ? 130 : left ? 202 : panel.closest(".edit") ? 410 : 320,
            ),
            max,
          ) + "px";
      else panel.style.removeProperty("width");
      if (mini && cfg.w != null)
        panel.style.height = (parseFloat(panel.style.width) * 2) / 3 + "px";
      else panel.style.removeProperty("height");
      if (
        enabled &&
        !mini &&
        cfg.h &&
        (!left || panel.classList.contains("unfolded"))
      )
        panel.style.height = clamp(cfg.h, 210, h - 30) + "px";
      else if (floating && !mini && !left) panel.style.height = h - 12 + "px";
      const topic = !mini && !left;
      if (floating) {
        const r = panel.getBoundingClientRect();
        panel.style.left =
          clamp(
            cfg.x!,
            topic ? 58 - r.width / 2 : 6,
            topic ? w - r.width / 2 - 58 : w - r.width - 6,
          ) + "px";
        panel.style.top =
          clamp(cfg.y!, 6, topic ? h - 42 : h - r.height - 6) + "px";
      } else {
        panel.style.removeProperty("left");
        panel.style.removeProperty("top");
      }
      if (mini) {
        panel.style.removeProperty("translate");
        const tree = area.parentElement?.querySelector<HTMLElement>(
          ".explorer:not(.unfolded)",
        );
        if (tree && panel.offsetWidth) {
          const a = area.getBoundingClientRect(),
            t = tree.getBoundingClientRect(),
            m = panel.getBoundingClientRect();
          if (
            m.left < t.right + 5 &&
            m.right > t.left - 5 &&
            m.top < t.bottom + 5 &&
            m.bottom > t.top - 5
          ) {
            const fits = [
              [0, t.bottom + 6 - m.top],
              [0, t.top - 6 - m.bottom],
              [t.right + 6 - m.left, 0],
              [t.left - 6 - m.right, 0],
            ]
              .filter(
                ([dx, dy]) =>
                  m.left + dx >= a.left &&
                  m.right + dx <= a.right &&
                  m.top + dy >= a.top &&
                  m.bottom + dy <= a.bottom,
              )
              .sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
            const [dx, dy] = fits[0] ?? [0, t.bottom + 6 - m.top];
            panel.style.translate = dx + "px " + dy + "px";
          }
        }
      }
    }
    const ro = new ResizeObserver(apply);
    ro.observe(area);
    ro.observe(panel);
    const tree = mini ? area.parentElement?.querySelector(".explorer") : null;
    const watch = new MutationObserver(apply);
    if (tree) {
      watch.observe(tree, { attributes: true });
      ro.observe(tree);
    }
    apply();
    let finish = () => {};
    function begin(e: PointerEvent) {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      const el = e.currentTarget as HTMLElement,
        resize = el.classList.contains("panelResize");
      const a = area.getBoundingClientRect(),
        r = panel.getBoundingClientRect();
      const x = r.left - a.left,
        y = r.top - a.top;
      const startX = e.clientX,
        startY = e.clientY;
      el.setPointerCapture(e.pointerId);
      let moved = false;
      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - startX,
          dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        moved = true;
        panel.classList.add("gripped");
        if (mini) {
          panel.classList.remove("big");
          panel.classList.add("manualMini");
          cfg.w = r.width;
        }
        if (el.classList.contains("panelBottom"))
          cfg.h = clamp(r.height + dy, 210, a.height - 12 - y);
        else if (resize) {
          cfg.expanded = false;
          panel
            .querySelector(".miniPlus")
            ?.setAttribute("aria-pressed", "false");
          cfg.w = clamp(
            r.width + (left ? dx : -dx),
            mini ? 130 : left ? 202 : panel.closest(".edit") ? 410 : 320,
            Math.min(left ? 530 : mini ? 460 : 980, a.width - 60),
          );
          if (!left && cfg.x != null) cfg.x = x + r.width - cfg.w;
        } else {
          cfg.x =
            mini || left
              ? clamp(x + dx, 6, a.width - r.width - 6)
              : clamp(x + dx, 58 - r.width / 2, a.width - r.width / 2 - 58);
          cfg.y = clamp(
            y + dy,
            6,
            a.height -
              (mini ? r.height : left ? Math.min(r.height, 180) : 36) -
              6,
          );
        }
        apply();
      };
      finish = () => {
        el.onpointermove = null;
        el.onlostpointercapture = null;
        panel.classList.remove("gripped");
        save();
      };
      el.onpointermove = move;
      el.onlostpointercapture = finish;
    }
    const reset = () => {
      cfg = {};
      panel.querySelector(".miniPlus")?.setAttribute("aria-pressed", "false");
      save();
      panel.classList.remove("manualMini", "big");
      apply();
    };
    if (mini && cfg.w) panel.classList.add("manualMini");
    controls
      .querySelectorAll<HTMLElement>(".panelMove,.panelResize,.panelBottom")
      .forEach((el) => {
        el.onpointerdown = begin;
        el.ondblclick = reset;
      });
    controls.querySelector<HTMLElement>(".panelHome")!.onclick = reset;
    if (mini) {
      const plus = panel.querySelector<HTMLElement>(".miniPlus")!;
      plus.setAttribute("aria-pressed", String(!!cfg.expanded));
      plus.onclick = () => {
        const r = panel.getBoundingClientRect();
        if (cfg.expanded) {
          cfg.w = cfg.original;
          cfg.expanded = false;
        } else {
          cfg.original = r.width;
          cfg.expanded = true;
          cfg.w = Math.min(460, r.width * 1.52);
        }
        plus.setAttribute("aria-pressed", String(cfg.expanded));
        panel.classList.add("manualMini");
        apply();
        save();
      };
    }
    return () => {
      ro.disconnect();
      watch.disconnect();
      if (left) {
        panel.classList.remove("floating");
        for (const prop of ["left", "top", "width", "height"])
          panel.style.removeProperty(prop);
      }
      finish();
    };
  }, [name]);
  return (
    <div className="panelHandles" ref={ref}>
      <button
        className="panelMove"
        title="перетащить окно · двойной щелчок для сброса"
      >
        <GripHorizontal />
      </button>
      <button className="panelHome" title="вернуть на место">
        <RotateCcw />
      </button>
      {name !== "mini" && (
        <span className="panelBottom" title="изменить высоту" />
      )}
      <span className="panelResize" title="изменить ширину" />
    </div>
  );
}

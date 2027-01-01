import { original } from "./originals";
import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
type Point = { x: number; y: number };
export function Crop({
  owner,
  src,
  width,
  square = false,
  done,
  cancel,
}: {
  owner: string;
  src: string;
  width: number;
  square?: boolean;
  done: (url: string, width: number) => void;
  cancel: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    img = useRef(new Image()),
    drawing = useRef(false);
  const [points, set] = useState<Point[]>([]),
    [free, mode] = useState(false),
    [percent, scale] = useState(width),
    [err, error] = useState("");
  const [source, show] = useState(src),
    [full, remember] = useState<Blob>(),
    [reset, R] = useState(false);
  useEffect(() => {
    if (!src.startsWith("blob:"))
      original(owner, src)
        .then(remember)
        .catch(() => {});
  }, []);
  useEffect(
    () => () => {
      if (source !== src && source.startsWith("blob:"))
        URL.revokeObjectURL(source);
    },
    [source],
  );
  const [ready, load] = useState(false);
  useEffect(() => {
    const im = img.current;
    im.onload = () => load(true);
    im.onerror = () => error("не удалось открыть фото");
    im.src = source;
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        cancel();
      }
    }
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [source]);
  function shape() {
    const im = img.current,
      w = im.naturalWidth,
      h = im.naturalHeight;
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    let x = points.length ? Math.min(...xs) : 0,
      y = points.length ? Math.min(...ys) : 0;
    let a = points.length ? Math.max(...xs) - x : w,
      b = points.length ? Math.max(...ys) - y : h;
    if (square && !free) {
      const d = Math.min(a, b);
      x += (a - d) / 2;
      y += (b - d) / 2;
      a = b = d;
    }
    const path = new Path2D();
    if (free && points.length) {
      for (const p of points) path.lineTo(p.x, p.y);
      path.closePath();
    } else path.rect(x, y, a, b);
    return { x, y, a, b, path, w, h };
  }
  useEffect(() => {
    if (!ready) return;
    const cv = ref.current!,
      c = cv.getContext("2d")!,
      { w, h, path } = shape();
    const r = Math.min(1, 1400 / Math.max(w, h));
    cv.width = Math.max(1, w * r);
    cv.height = Math.max(1, h * r);
    c.scale(cv.width / w, cv.height / h);
    c.drawImage(img.current, 0, 0);
    c.fillStyle = "#000a";
    c.fillRect(0, 0, w, h);
    c.save();
    c.clip(path);
    c.drawImage(img.current, 0, 0);
    c.restore();
    const line = (1.6 * w) / Math.max(1, cv.getBoundingClientRect().width);
    c.lineWidth = line * 2.5;
    c.strokeStyle = "#000b";
    c.stroke(path);
    c.lineWidth = line;
    c.strokeStyle = "#ff846e";
    c.stroke(path);
    if (!free && points.length > 1) {
      const { x, y, a, b } = shape();
      c.fillStyle = "#fff";
      for (const i of [x, x + a])
        for (const j of [y, y + b])
          c.fillRect(i - line * 2, j - line * 2, line * 4, line * 4);
    }
  }, [ready, points, free]);
  function pos(e: React.PointerEvent) {
    const r = ref.current!.getBoundingClientRect(),
      im = img.current;
    return {
      x:
        Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) *
        im.naturalWidth,
      y:
        Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) *
        im.naturalHeight,
    };
  }
  async function save() {
    if (!points.length && !square && !reset) return done(src, percent);
    const { x, y, a, b, path } = shape();
    if (a < 1 || b < 1 || (free && points.length > 0 && points.length < 3))
      return error("выдели область крупнее");
    const cv = document.createElement("canvas"),
      c = cv.getContext("2d")!;
    const r = Math.min(1, (square ? 224 : 1400) / Math.max(a, b));
    cv.width = Math.max(1, Math.round((square ? Math.max(a, b) : a) * r));
    cv.height = Math.max(1, Math.round((square ? Math.max(a, b) : b) * r));
    c.translate((cv.width - a * r) / 2, (cv.height - b * r) / 2);
    c.scale(r, r);
    c.translate(-x, -y);
    c.clip(path);
    c.drawImage(img.current, 0, 0);
    const url = cv.toDataURL("image/webp", 0.9);
    if (url.length > 1250000) return error("выбери область поменьше");
    try {
      await original(owner, url, full || (await (await fetch(src)).blob()));
    } catch {
      return error(
        "не удалось сохранить исходник в браузере. проверь свободное место",
      );
    }
    done(url, percent);
  }
  return createPortal(
    <div className="crop">
      <section role="dialog" aria-label="кадрирование">
        <div>
          <button
            className={!free ? "on" : ""}
            onClick={() => {
              mode(false);
              set([]);
            }}
          >
            {square ? "квадрат" : "прямоугольник"}
          </button>
          <button
            className={free ? "on" : ""}
            onClick={() => {
              mode(true);
              set([]);
            }}
          >
            лассо
          </button>
          <button
            onClick={() => {
              set([]);
              scale(100);
              mode(false);
              R(true);
              if (full && !reset) {
                load(false);
                show(URL.createObjectURL(full));
              }
              error("");
            }}
          >
            {full ? "вернуть оригинал" : "сбросить"}
          </button>
        </div>
        <p>
          {free
            ? "обведи нужный фрагмент мышью"
            : "протяни рамку по изображению"}
        </p>
        <canvas
          ref={ref}
          onPointerDown={(e) => {
            if (!ready) return;
            drawing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            set([pos(e)]);
            error("");
          }}
          onPointerMove={(e) => {
            if (drawing.current) {
              const p = pos(e);
              set((old) => (free ? [...old, p] : [old[0], p]));
            }
          }}
          onPointerUp={(e) => {
            if (drawing.current) {
              const p = pos(e);
              set((old) => (free ? [...old, p] : [old[0], p]));
              drawing.current = false;
            }
          }}
          onLostPointerCapture={() => (drawing.current = false)}
        />
        {!square && (
          <label>
            ширина{" "}
            <input
              type="range"
              min="15"
              max="100"
              value={percent}
              onChange={(e) => scale(+e.target.value)}
            />
            {percent}%
          </label>
        )}
        <div>
          {err}
          <button onClick={cancel}>отмена</button>
          <button disabled={!ready} className="on" onClick={save}>
            готово
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

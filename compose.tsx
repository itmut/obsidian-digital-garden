import { Crop } from "./crop";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Star, Check, ChevronDown, ImagePlus, X } from "lucide-react";
import { tone, palette } from "./engine";
import { get, prefKey, type Topic } from "./store";

function hue(h: number, l: number) {
  const a = 0.74 * Math.min(l, 1 - l);
  const f = (n: number) => {
    let k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}
function Wheel({ onColor }: { onColor: (s: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    for (let y = 0; y < 240; y++)
      for (let x = 0; x < 240; x++) {
        const d = Math.hypot(x - 120, y - 120) / 120;
        if (d > 1) continue;
        c.fillStyle = hue(
          ((Math.atan2(y - 120, x - 120) * 180) / Math.PI + 360) % 360,
          1 - 0.8 * d,
        );
        c.fillRect(x, y, 1, 1);
      }
  }, []);
  function pick(e: React.PointerEvent<HTMLCanvasElement>) {
    const el = e.currentTarget,
      box = el.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 2 - 1,
      y = ((e.clientY - box.top) / box.height) * 2 - 1;
    onColor(
      hue(
        ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
        1 - 0.8 * Math.min(1, Math.hypot(x, y)),
      ),
    );
  }
  return (
    <canvas
      className="wheelHue"
      ref={ref}
      width={240}
      height={240}
      title="выбрать оттенок"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pick(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e);
      }}
    />
  );
}
const shades = [
  ...palette,
  "#ffffff",
  "#bbbbbb",
  "#777777",
  "#444444",
  "#000000",
];
const key = prefKey + ".favorites";
const matches = (x: string) => /^#[0-9a-f]{6}$/i.test(x);
function saved() {
  try {
    return (JSON.parse(get(key) || "[]") as string[]).filter(matches);
  } catch {
    return [];
  }
}
export function Color({
  topic,
  choose,
  notify,
}: {
  topic: Topic;
  choose: (hex: string, whole: boolean) => void;
  notify: (v: string) => void;
}) {
  const [whole, scope] = useState(true);
  const value = tone(topic);
  const [open, O] = useState(false),
    [list, S] = useState(saved),
    [hex, H] = useState(value);
  const el = useRef<HTMLDivElement>(null);
  const color = matches(hex) ? hex.toLowerCase() : value;
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!el.current?.contains(e.target as Node)) O(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        O(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  function favorite() {
    const next = list.includes(color)
      ? list.filter((x) => x !== color)
      : [color, ...list];
    try {
      localStorage.setItem(key, JSON.stringify(next));
      S(next);
    } catch {
      notify("не удалось сохранить палитру");
    }
  }
  const chip = (c: string, i: number) => (
    <button key={i} style={{ background: c }} title={c} onClick={() => H(c)}>
      {color === c && <Check />}
    </button>
  );
  return (
    <div className="picker" ref={el}>
      <button
        title="цвет узла"
        className="sample"
        onClick={() => {
          O(!open);
          scope(true);
          H(value);
        }}
      >
        <i style={{ background: value }} />
        <ChevronDown />
      </button>
      {open && (
        <div className="palette">
          <div className="custom">
            <input
              type="color"
              aria-label="свой оттенок"
              value={color}
              onChange={(e) => H(e.target.value)}
            />
            <input
              maxLength={7}
              aria-label="код цвета"
              value={hex}
              onChange={(e) => H(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches(hex)) {
                  choose(color, whole && !!norm(topic.group));
                  O(false);
                }
              }}
            />
            <button
              title={
                list.includes(color)
                  ? "убрать из сохранённых"
                  : "сохранить цвет"
              }
              disabled={!matches(hex)}
              onClick={favorite}
            >
              <Star fill={list.includes(color) ? "#ffce77" : "none"} />
            </button>
            <button
              className="apply"
              disabled={!matches(hex)}
              onClick={() => {
                choose(color, whole && !!norm(topic.group));
                O(false);
              }}
            >
              применить
            </button>
          </div>
          {norm(topic.group) && (
            <label className="scope">
              <input
                type="checkbox"
                checked={whole}
                onChange={(e) => scope(e.target.checked)}
              />
              <span>весь раздел «{topic.group.trim()}»</span>
            </label>
          )}

          {list.length > 0 && (
            <>
              <small>сохранённые</small>
              <div className="chips favorites">{list.map(chip)}</div>
            </>
          )}
          <Wheel onColor={H} />
          <div className="chips">{shades.map(chip)}</div>
        </div>
      )}
    </div>
  );
}
type Pic = { width?: number; src: string; at: number };
type Props = {
  writing?: boolean;
  toggle?: () => void;
  t: Topic;
  patch?: (v: Partial<Topic>, field?: string) => void;
  onZoom: (v: string) => void;
  notify: (v: string) => void;
};
function Text({
  value,
  n,
  change,
  focus,
  count,
  paste,
}: {
  value: string;
  n: number;
  change: (s: string) => void;
  focus: (a: number) => void;
  count: number;
  paste: (f: File) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const e = ref.current!;
    function grow() {
      e.style.height = "1px";
      e.style.height = e.scrollHeight + "px";
    }
    grow();
    window.addEventListener("resize", grow);
    return () => window.removeEventListener("resize", grow);
  }, [value]);
  return (
    <textarea
      ref={ref}
      aria-label={"текст " + (n + 1)}
      rows={1}
      placeholder={!count ? "о чём эта тема?" : "продолжить текст…"}
      value={value}
      onChange={(e) => change(e.target.value)}
      onSelect={(e) => focus(e.currentTarget.selectionEnd)}
      onBlur={(e) => focus(e.currentTarget.selectionEnd)}
      onPaste={(e) => {
        const f = e.clipboardData.files[0];
        if (f) {
          e.preventDefault();
          focus(e.currentTarget.selectionStart);
          paste(f);
        }
      }}
    />
  );
}
export function Article({ t, patch, onZoom, notify, writing, toggle }: Props) {
  const [cut, C] = useState(-1);
  const pics: Pic[] =
    t.pictures ?? (t.pic ? [{ src: t.pic, at: t.body.length }] : []);
  const input = useRef<HTMLInputElement>(null),
    caret = useRef({ index: pics.length, at: t.body.length }),
    el = useRef<HTMLDivElement>(null);
  const latest = useRef({ t, pics });
  latest.current = { t, pics };
  function add(f: File) {
    if (f.size > 900000 || !/^image\/(png|jpeg|webp)$/.test(f.type))
      return notify("png, jpeg или webp до 900 кб");
    const { index, at } = caret.current;
    const reader = new FileReader();
    reader.onerror = () => notify("ошибка чтения изображения");
    reader.onload = () => {
      if (!el.current) return;
      const { t: live, pics: current } = latest.current;
      const inserted = new Image();
      inserted.onerror = () => notify("файл не удалось открыть");
      inserted.onload = () => {
        if (!el.current) return;
        if (
          live.body !== latest.current.t.body ||
          t.body !== live.body ||
          latest.current.pics.length !== current.length
        )
          return notify("текст изменился, поставь курсор ещё раз");
        const next = [...current];
        const pos = Math.max(
          current[index - 1]?.at || 0,
          Math.min(current[index]?.at ?? live.body.length, at),
        );
        next.splice(index, 0, { at: pos, src: inserted.src });
        patch?.({ pictures: next, pic: undefined });
        caret.current = { index: index + 1, at: pos };
        requestAnimationFrame(() => {
          const target = el.current?.querySelectorAll("textarea")[index + 1];
          target?.focus();
          target?.setSelectionRange(0, 0);
        });
      };
      inserted.src = String(reader.result);
    };
    reader.readAsDataURL(f);
  }
  return (
    <div ref={el} className="article">
      {patch && pics[cut] && (
        <Crop
          owner={t.id}
          src={pics[cut].src}
          width={pics[cut].width || 100}
          cancel={() => C(-1)}
          done={(src, width) => {
            patch({
              pictures: pics.map((v, j) =>
                j === cut ? { ...v, width, src } : v,
              ),
              pic: undefined,
            });
            C(-1);
          }}
        />
      )}
      {patch && (
        <div className="writebar">
          <span style={{ marginRight: "auto" }}>текст</span>
          <button
            className="writer"
            aria-pressed={writing}
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggle}
          >
            {writing ? "свернуть" : "развернуть"}
          </button>
          <button
            title="вставить изображение в позицию курсора"
            onClick={() => input.current?.click()}
          >
            <ImagePlus />
            изображение
          </button>
          <input
            hidden
            type="file"
            ref={input}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) add(f);
              e.target.value = "";
            }}
          />
        </div>
      )}
      <div className={patch ? "story" : "prose"}>
        {Array.from({ length: pics.length + 1 }, (_, i) => {
          const start = pics[i - 1]?.at || 0,
            end = pics[i]?.at ?? t.body.length;
          const piece = t.body.slice(start, end);
          return (
            <React.Fragment key={i}>
              {patch ? (
                <Text
                  n={i}
                  count={pics.length}
                  value={piece}
                  paste={add}
                  focus={(a) => (caret.current = { index: i, at: start + a })}
                  change={(s) => {
                    const body = t.body.slice(0, start) + s + t.body.slice(end);
                    if (body.length > 120000)
                      return notify("максимум 120 000 знаков");
                    patch(
                      {
                        body,
                        pic: undefined,
                        pictures: pics.map((p, j) =>
                          j < i
                            ? p
                            : { ...p, at: p.at + s.length - piece.length },
                        ),
                      },
                      t.id + "text" + i,
                    );
                  }}
                />
              ) : (
                piece
                  .split(
                    /(https:\/\/(?:plato\.stanford\.edu|www\.reddit\.com|otvet\.mail\.ru)\/[a-zA-Z0-9_\/-]+)/g,
                  )
                  .map((part, k) =>
                    k % 2 ? (
                      <a
                        key={k}
                        className="readingSource"
                        href={part}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {part.includes("stanford")
                          ? "разбор идеи · Stanford Encyclopedia"
                          : part.includes("reddit")
                            ? "обсуждение · Reddit"
                            : "обсуждение · Ответы Mail"}{" "}
                        ↗
                      </a>
                    ) : (
                      part
                    ),
                  )
              )}
              {pics[i] && (
                <figure>
                  <img
                    alt={t.title}
                    style={{ width: (pics[i].width || 100) + "%" }}
                    src={pics[i].src}
                    onClick={() => onZoom(pics[i].src)}
                  />
                  {patch && (
                    <button className="cut" onClick={() => C(i)}>
                      обрезать и изменить размер
                    </button>
                  )}
                  {patch && (
                    <button
                      title="удалить изображение"
                      onClick={() => {
                        caret.current = { index: i, at: end };
                        patch({
                          pictures: pics.filter((_, k) => k !== i),
                          pic: undefined,
                        });
                      }}
                    >
                      <X />
                    </button>
                  )}
                </figure>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

export function norm(v: string) {
  return v.trim().toLocaleLowerCase("ru");
}
export function Sections({
  topic,
  items,
  assign,
}: {
  topic: Topic;
  items: Topic[];
  assign: (s: string, color?: string) => void;
}) {
  const [open, show] = useState(false),
    [typed, filter] = useState(false),
    [index, select] = useState(-1);
  const groups = new Map<
    string,
    { name: string; color: string; count: number }
  >();
  for (const t of items) {
    const key = norm(t.group);
    if (!key) continue;
    let row = groups.get(key);
    if (!row)
      groups.set(
        key,
        (row = {
          name: t.group.trim(),
          color: t.sectionColor || tone(t),
          count: 0,
        }),
      );
    row.count++;
    if (t.sectionColor) row.color = t.sectionColor;
  }
  const opts = [...groups.values()]
    .filter((g) => !typed || norm(g.name).includes(norm(topic.group)))
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));
  function close() {
    show(false);
    filter(false);
    select(-1);
  }
  function choose(i: number) {
    const entry = opts[i];
    if (entry) assign(entry.name, entry.color);
    close();
  }
  const field = useRef<HTMLInputElement>(null);
  return (
    <div
      className="sections"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <input
        ref={field}
        aria-label="раздел"
        autoComplete="off"
        maxLength={120}
        value={topic.group}
        placeholder="выбери или создай раздел"
        onFocus={(e) => {
          show(true);
          e.target.select();
        }}
        onClick={() => show(true)}
        onChange={(e) => {
          show(true);
          filter(true);
          select(-1);
          const s = e.target.value;
          assign(s, groups.get(norm(s))?.color);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            close();
          }
          if (e.key === "Enter") {
            choose(index);
            field.current?.blur();
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show(true);
            const next = Math.max(
              0,
              Math.min(
                opts.length - 1,
                index + (e.key === "ArrowDown" ? 1 : -1),
              ),
            );
            select(next);
            e.currentTarget.parentElement
              ?.querySelectorAll(".groupmenu button")
              [next]?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      <button
        className="arrow"
        title="разделы и цвета"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open && !typed) close();
          else {
            field.current?.focus();
            show(true);
            filter(false);
          }
        }}
      >
        <ChevronDown />
      </button>
      {open && (
        <div className="groupmenu">
          <small>разделы и цвета</small>
          {opts.map((g, i) => (
            <button
              className={index === i ? "active" : ""}
              key={g.name}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              <i style={{ background: g.color }} />
              <span>{g.name}</span>
              <small>{g.count}</small>
            </button>
          ))}
          <small>новый раздел можно вписать в поле</small>
        </div>
      )}
    </div>
  );
}

export function Photo({
  topic,
  apply,
  notify,
}: {
  topic: Topic;
  apply: (v?: string) => void;
  notify: (msg: string) => void;
}) {
  const file = useRef<HTMLInputElement>(null),
    serial = useRef(0);
  useEffect(
    () => () => {
      serial.current++;
    },
    [],
  );
  const [url, setUrl] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  function load(f: File) {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(f.type) ||
      f.size > 8 * 1024 * 1024
    )
      return notify("выбери jpg, png или webp до 8 мб");
    setUrl(URL.createObjectURL(f));
  }
  return (
    <div className="nodephoto">
      {url && (
        <Crop
          owner={topic.id}
          square
          src={url}
          width={100}
          cancel={() => setUrl("")}
          done={(src) => {
            apply(src);
            setUrl("");
          }}
        />
      )}
      {topic.cover && (
        <button
          className="recrop"
          title="кадрировать фото узла"
          onClick={() => setUrl(topic.cover!)}
        >
          <img alt="" src={topic.cover} />
        </button>
      )}
      <button
        className="upload"
        title={topic.cover ? "заменить фото узла" : "загрузить фото узла"}
        onClick={() => file.current?.click()}
      >
        {!topic.cover && <ImagePlus />}
        {topic.cover ? "заменить" : "фото узла"}
      </button>
      {topic.cover && (
        <button
          title="убрать фото узла"
          onClick={() => {
            serial.current++;
            apply();
          }}
        >
          <X />
        </button>
      )}
      <input
        type="file"
        aria-label="фото узла"
        hidden
        accept="image/png,image/webp,image/jpeg"
        ref={file}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) load(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}

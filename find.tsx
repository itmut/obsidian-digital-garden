import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  Plus,
  Search,
  Unlink,
  X,
} from "lucide-react";
import { tone } from "./engine";
import type { Topic } from "./store";
export const lower = (s: string) =>
  s.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
const index = new WeakMap<
  Topic,
  { title: string; group: string; body: string; words: string[] }
>();
function words(text: string) {
  return text
    .split(/[^а-яa-z0-9]+/)
    .filter(Boolean)
    .map((w) => {
      if (/^ревн(ость|ост[ьи]|у|ив)/.test(w)) return "ревн";
      if (/^дру(зей|зья|г|га|жба|жбы)$/.test(w)) return "дружб";
      return w.length > 5
        ? w.replace(/(ами|ями|ого|ой|ам|ах|ая|ые|ую|и|ы|а|у|е|я)$/, "")
        : w;
    });
}
export function search(rows: Topic[], q: string, full = false) {
  const key = lower(q);
  if (!key) return [];
  const terms = words(key);
  return rows
    .map((t) => {
      let row = index.get(t);
      if (!row) {
        const title = lower(t.title);
        row = {
          title,
          group: lower(t.group),
          body: lower(t.body),
          words: words(title),
        };
        index.set(t, row);
      }
      const { title, group, body } = row;
      return {
        t,
        score:
          title === key
            ? 0
            : title.startsWith(key)
              ? 1
              : title.includes(key)
                ? 2
                : terms.length &&
                    terms.every((term) => row.words.includes(term))
                  ? 2.5
                  : group.includes(key)
                    ? 3
                    : full && body.includes(key)
                      ? 4
                      : 5,
      };
    })
    .filter((r) => r.score < 5)
    .sort((a, b) => a.score - b.score)
    .map((r) => r.t);
}
export function Swatch({ t }: { t: Topic }) {
  return <span className="swatch" style={{ background: tone(t) }} />;
}
function Highlight({ text, q }: { text: string; q: string }) {
  const k = lower(text).indexOf(lower(q));
  return k < 0 || !q.trim() ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, k)}
      <mark>{text.slice(k, k + q.trim().length)}</mark>
      {text.slice(k + q.trim().length)}
    </>
  );
}
type Lookup = {
  items: Topic[];
  choose: (n: Topic) => void;
  sign?: (v: string) => void;
};
export function Lookup({ items, choose, sign }: Lookup) {
  const [q, Q] = useState(""),
    [cursor, C] = useState(0),
    [expanded, E] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const secret = !!sign && q.startsWith("/edit");
  const directory = !!sign && expanded && !q.trim() && innerWidth <= 760;
  const [category, setCategory] = useState(""),
    [limit, setLimit] = useState(40);
  const groups = React.useMemo(
    () =>
      sign
        ? []
        : Array.from(
            new Set(items.map((t) => t.group.trim() || "без раздела")),
          ).sort((a, b) => a.localeCompare(b, "ru")),
    [items, sign],
  );
  const pool =
    expanded && category
      ? items.filter((t) => (t.group.trim() || "без раздела") === category)
      : items;
  const matches = !sign && expanded ? (q.trim() ? search(pool, q) : pool) : [];
  const results = sign
    ? directory
      ? items.slice(0, 100)
      : secret
        ? []
        : search(items, q, true).slice(0, 7)
    : matches.slice(0, limit);
  const on = sign ? directory || (!!q.trim() && !secret && expanded) : expanded;
  const clear = () => {
    Q("");
    C(0);
  };
  useEffect(() => {
    if (!sign) return;
    const fn = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(e.target as HTMLElement)?.closest("input,textarea")
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  function pick(n: Topic) {
    choose(n);
    clear();
    if (sign) input.current?.blur();
    else {
      E(false);
      input.current?.blur();
    }
  }
  return (
    <section
      className={sign ? "lookup global" : "lookup inline"}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          E(false);
          if (secret) clear();
        }
      }}
    >
      {!sign && (
        <select
          aria-label="раздел для новой связи"
          value={category}
          onFocus={() => E(true)}
          onChange={(e) => {
            setCategory(e.target.value);
            C(0);
            setLimit(40);
            input.current?.focus();
            E(true);
          }}
        >
          <option value="">все разделы</option>
          {category && !groups.includes(category) && (
            <option value={category}>{category}</option>
          )}
          {groups.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      )}
      <div className="field">
        {sign ? <Search /> : <Link2 />}
        <input
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={sign ? "найти тему" : "поиск связи"}
          ref={input}
          type="text"
          placeholder={sign ? "найти тему" : "связать с темой"}
          value={q}
          onFocus={() => E(true)}
          onClick={() => E(true)}
          onChange={(e) => {
            Q(e.target.value);
            setLimit(40);
            C(0);
            E(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              clear();
              input.current?.blur();
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (sign && secret) {
                const v = q;
                clear();
                input.current?.blur();
                sign(v);
                return;
              }
              if (results[cursor]) pick(results[cursor]);
            }
            if (
              results.length &&
              (e.key === "ArrowDown" || e.key === "ArrowUp")
            ) {
              e.preventDefault();
              const ix =
                (cursor + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                results.length;
              C(ix);
              e.currentTarget
                .closest("section")
                ?.querySelectorAll(".result")
                [ix]?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
        {q ? (
          <button
            title="очистить"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              clear();
              input.current?.focus();
            }}
          >
            <X />
          </button>
        ) : null}
      </div>
      {on && (
        <div
          className="results"
          key={category + q}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (
              !sign &&
              limit < matches.length &&
              el.scrollHeight - el.scrollTop - el.clientHeight < 90
            )
              setLimit((v) => v + 40);
          }}
        >
          {results.map((n, i) => (
            <button
              onMouseDown={(e) => e.preventDefault()}
              className={"result " + (i === cursor ? "chosen" : "")}
              key={n.id}
              onClick={() => pick(n)}
            >
              <Swatch t={n} />
              <div>
                <Highlight text={n.title} q={q} />
                <small>
                  {n.group || "без раздела"}
                  {!sign && n.body ? " · " + n.body.slice(0, 65) : ""}
                  {sign && !directory && lower(n.body).includes(lower(q))
                    ? " · " +
                      n.body
                        .slice(
                          Math.max(0, lower(n.body).indexOf(lower(q)) - 14),
                        )
                        .slice(0, 58)
                    : ""}
                </small>
              </div>
              {sign ? <ArrowUpRight /> : <Plus />}
            </button>
          ))}
          {!results.length && (
            <p>{sign ? "совпадений нет" : "нет новых совпадений"}</p>
          )}
        </div>
      )}
    </section>
  );
}
export function Links({
  items,
  open,
  remove,
  edit,
}: {
  items: Topic[];
  open: (n: Topic) => void;
  remove: (n: Topic) => void;
  edit: boolean;
}) {
  const [page, P] = useState(0),
    [q, Q] = useState("");
  const list = q ? search(items, q) : items,
    pg = Math.min(page, Math.max(0, Math.ceil(list.length / 6) - 1));
  return (
    <div className="near">
      <div className="linkHead">
        <div className="legend">
          связанные темы <b>{items.length}</b>
        </div>
        {(edit || items.length > 6) && (
          <input
            placeholder="фильтр по связанным"
            aria-label="фильтр по связанным"
            value={q}
            onChange={(e) => {
              Q(e.target.value);
              P(0);
            }}
          />
        )}
        {list.length > 6 && (
          <div className="pages">
            <button
              title="предыдущие связи"
              disabled={pg === 0}
              onClick={() => P(pg - 1)}
            >
              <ChevronLeft />
            </button>
            {pg + 1}/{Math.ceil(list.length / 6)}
            <button
              title="следующие связи"
              disabled={(pg + 1) * 6 >= list.length}
              onClick={() => P(pg + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <div className="pairs">
        {list.slice(pg * 6, pg * 6 + 6).map((n) => (
          <div key={n.id} className="connected">
            <button title={n.title + " · " + n.group} onClick={() => open(n)}>
              <Swatch t={n} />
              <span>{n.title}</span>
              <ArrowUpRight />
            </button>
            {edit && (
              <button title="разъединить" onClick={() => remove(n)}>
                <Unlink />
              </button>
            )}
          </div>
        ))}
      </div>
      {!list.length && <p>{q ? "совпадений нет" : "пока нет связей"}</p>}
    </div>
  );
}

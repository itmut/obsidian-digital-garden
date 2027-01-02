import { Handles } from "./panels";
import { PanelTopClose, PanelTopOpen } from "lucide-react";
import React, { useState, useMemo } from "react";
import {
  Folder,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  PanelLeft,
  LocateFixed,
  GitBranch,
  X,
} from "lucide-react";
import { tone } from "./engine";
import type { Topic } from "./store";
const keyOf = (t: Topic) =>
  tone(t).toLowerCase() +
  "|" +
  t.title
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("ru")
    .replaceAll("ё", "е");
export function numberTitles(rows: Topic[]) {
  const reserved = new Set<string>(),
    counts = new Map<string, number>(),
    next = new Map<string, number>();
  for (const t of rows) {
    const key = keyOf(t);
    reserved.add(key);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let dirty = false;
  const out = rows.map((t) => {
    const key = keyOf(t);
    if (!t.title.trim() || counts.get(key) === 1) return t;
    dirty = true;
    let i = next.get(key) || 1,
      n = t;
    do {
      const suffix = " " + i++;
      n = {
        ...t,
        title:
          t.title
            .trim()
            .slice(0, 180 - suffix.length)
            .trimEnd() + suffix,
      };
    } while (reserved.has(keyOf(n)));
    next.set(key, i);
    reserved.add(keyOf(n));
    return n;
  });
  return dirty ? out : rows;
}
export function branchOf(rows: Topic[], root: string) {
  if (!root) return rows;
  const index = new Map(rows.map((t) => [t.id, t]));
  const origin = index.get(root);
  if (!origin) return rows;
  const seen = new Set([root]);
  if (origin.links.length) {
    for (const k of seen)
      for (const id of index.get(k)?.links || []) seen.add(id);
  } else for (const t of rows) if (t.links.includes(root)) seen.add(t.id);
  return rows.filter((t) => seen.has(t.id));
}
export function Explorer({
  rows,
  current,
  branch,
  toggle,
  center,
  pick,
  quiet,
  hide,
}: {
  quiet: boolean;
  hide: () => void;
  rows: Topic[];
  current: string;
  branch: string;
  toggle: () => void;
  center: () => void;
  pick: (t: Topic) => void;
}) {
  const [show, S] = useState(false),
    [folder, F] = useState<string>(""),
    [q, Q] = useState("");
  const groups = useMemo(() => {
    const map = new Map<string, Topic[]>(),
      filter = q.trim().toLowerCase();
    for (const t of rows) {
      const key = t.group.trim() || "без раздела";
      if (filter && !(key + " " + t.title).toLowerCase().includes(filter))
        continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return [...map.entries()].sort(
      (a, b) =>
        Number(a[0] === "без раздела") - Number(b[0] === "без раздела") ||
        Number(b[0] === "точка отсчёта") - Number(a[0] === "точка отсчёта") ||
        a[0].localeCompare(b[0], "ru"),
    );
  }, [show ? rows : null, q]);
  return (
    <div className={"explorer" + (show ? " unfolded" : "")}>
      <div className="toolRow">
        <div
          className="treeTools"
          onClickCapture={(e) => {
            if (e.detail) (e.target as HTMLElement).closest("button")?.blur();
          }}
        >
          <button
            className="openTree"
            aria-pressed={show}
            title="разделы атласа"
            onClick={() => S(!show)}
          >
            {show ? <X /> : <PanelLeft />}
          </button>
          <button
            className="locate"
            title="вернуться к последней теме"
            onClick={center}
          >
            <LocateFixed />
          </button>
          <button
            className="isolate"
            aria-pressed={!!branch}
            title={branch ? "показать весь граф" : "показать только ветку"}
            onClick={toggle}
          >
            <GitBranch />
          </button>
          <button
            className="foldTop"
            title={quiet ? "показать шапку · H" : "скрыть шапку · H"}
            onClick={hide}
          >
            {quiet ? <PanelTopOpen /> : <PanelTopClose />}
          </button>
        </div>
        <div id="mapEditTools" />
      </div>
      <Handles name="tree" />
      {show && (
        <div className="treeBody">
          <input
            placeholder="раздел или тема"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          <div className="treeList">
            {groups.map(([group, items]) => {
              const expanded =
                folder === group || (!!q.trim() && groups.length === 1);
              return (
                <div key={group}>
                  <button
                    className="folder"
                    aria-expanded={expanded}
                    onClick={() => F(expanded ? "" : group)}
                  >
                    {expanded ? <ChevronDown /> : <ChevronRight />}
                    {expanded ? <FolderOpen /> : <Folder />}
                    <span>{group}</span>
                    <small>{items.length}</small>
                  </button>
                  {expanded &&
                    items.map((t) => (
                      <button
                        key={t.id}
                        title={t.title}
                        aria-current={current === t.id}
                        className="fileLink"
                        onClick={(e) => {
                          pick(t);
                          e.currentTarget.blur();
                          if (innerWidth < 950) S(false);
                        }}
                      >
                        <i style={{ background: tone(t) }} />
                        <span>{t.title}</span>
                      </button>
                    ))}
                </div>
              );
            })}
            {!groups.length && <p>нет совпадений</p>}
          </div>
        </div>
      )}
    </div>
  );
}

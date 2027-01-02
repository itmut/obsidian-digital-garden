import { live, publish, forget } from "./online";
import { validate } from "./schema.mjs";
export type Stroke = {
  points: { x: number; y: number }[];
  color: string;
  width: number;
  dash: boolean;
  opacity: number;
};
export type Topic = {
  ink?: Stroke[];
  id: string;
  title: string;
  body: string;
  group: string;
  x: number;
  y: number;
  links: string[];
  pic?: string;
  cover?: string;
  tint?: number;
  color?: string;
  sectionColor?: string;
  pictures?: { width?: number; at: number; src: string }[];
  icon?: string;
};
export type Version = { id: number; stamp: string; pub: number };
export type RecordSet = { id: number; history: Version[]; data: Topic[] };
let base = "";
export const demo = (window as any).offline;
const ns = demo
  ? "coss03." + (demo.public ? "public" : demo.hash.slice(0, 12))
  : "coss03.server.";
export const draftKey = ns + "draft";
export const prefKey = ns + "prefs";
export const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const api = async (
  route: string,
  post = false,
  body?: unknown,
  pass?: string,
) => {
  const res = await fetch("/" + route, {
    method: post ? "POST" : "GET",
    headers: {
      "x-atlas": "1",
      ...(pass ? { authorization: "Bearer " + pass } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const v = await res.json();
  if (!res.ok) throw Error(String(v));
  return v;
};
const db = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(ns, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("atlas");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const initial = () => ({
  id: 1,
  history: [{ id: 1, stamp: new Date().toISOString(), pub: 1 }],
  data: demo.data,
});
async function readLocal() {
  const d = await db();
  try {
    return await new Promise<RecordSet>((ok, no) => {
      const r = d.transaction("atlas").objectStore("atlas").get("work");
      r.onsuccess = () => ok(r.result || initial());
      r.onerror = () => no(r.error);
    });
  } finally {
    d.close();
  }
}
export const logged = () =>
  demo ? Promise.resolve(get(ns + "open") === "true") : api("session");
export async function login(pass: string) {
  if (!demo) return api("login", true, null, pass);
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(pass),
  );
  if (
    Array.from(new Uint8Array(raw), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("") !== demo.hash
  )
    throw Error("неверный код");
  localStorage.setItem(ns + "open", "true");
}
export const logout = async () =>
  demo ? (forget(), localStorage.removeItem(ns + "open")) : api("logout", true);
export async function load(edit: boolean): Promise<RecordSet> {
  if (!demo)
    return edit
      ? api("private")
      : { id: 0, data: await api("public"), history: [] };
  if (demo.public) {
    if (edit) {
      const rec = (await readLocal()) as RecordSet & { base?: string };
      if (rec.base) {
        base = rec.base;
        // A manual upload can have identical content with different JSON formatting.
        const draftBase = base;
        void live()
          .then((remote) => {
            if (
              base === draftBase &&
              remote.base !== draftBase &&
              JSON.stringify(rec.data) === JSON.stringify(remote.data)
            )
              base = remote.base;
          })
          .catch(() => {});
        return rec;
      }
    }
    const result = await live();
    base = result.base;
    demo.data = result.data;
    return initial();
  }
  if (edit) return readLocal();
  try {
    const d = await db();
    try {
      return await new Promise<RecordSet>((ok, no) => {
        const r = d.transaction("atlas").objectStore("atlas").get("live");
        r.onsuccess = () => ok(r.result || initial());
        r.onerror = () => no(r.error);
      });
    } finally {
      d.close();
    }
  } catch {
    return initial();
  }
}
export async function commit(
  id: number,
  data: Topic[],
  pub = false,
  restore?: number,
  resetBase?: string,
): Promise<{ id: number; data?: Topic[]; github?: boolean }> {
  if (!restore) validate(data);
  if (!demo) return api("private", true, { id, data, pub, restore });
  if (demo.public && pub) {
    const draft = await commit(id, data, false);
    try {
      const sha = await publish(data, base);
      base = sha;
      const conn = await db();
      try {
        await new Promise<void>((ok, no) => {
          const tx = conn.transaction("atlas", "readwrite"),
            st = tx.objectStore("atlas"),
            req = st.get("work");
          req.onsuccess = () => {
            const v = req.result;
            if (v.id === draft.id) {
              v.base = sha;
              v.history[0].pub = 1;
              st.put(v, "work");
            }
          };
          tx.oncomplete = () => ok();
          tx.onabort = () => no(Error("проверь версию на github"));
        });
      } finally {
        conn.close();
      }
      return { ...draft, github: true };
    } catch (e) {
      throw Object.assign(e as Error, { savedId: draft.id });
    }
  }
  const d = await db();
  try {
    return await new Promise((ok, no) => {
      const txn = d.transaction("atlas", "readwrite"),
        st = txn.objectStore("atlas"),
        r = st.get("work");
      txn.onabort = () => no(Error("запись прервана. проверь доступное место"));
      txn.oncomplete = () => {
        if (resetBase) base = resetBase;
        ok({ id: id + 1, data });
      };
      r.onsuccess = () => {
        const old = r.result || initial();
        if (id !== old.id) {
          no(
            Error(
              "есть новая версия в другой вкладке. экспортируй свои правки",
            ),
          );
          txn.abort();
          return;
        }
        const write = () => {
          const history = [
            { id: id + 1, stamp: new Date().toISOString(), pub: pub ? 1 : 0 },
            ...old.history,
          ];
          if (history.length > 25) st.delete(history.pop().id);
          const next = { id: id + 1, data, history, base: resetBase || base };
          st.put(old.data, id);
          st.put(data, id + 1);
          st.put(next, "work");
          if (pub) st.put(next, "live");
        };
        if (restore) {
          const item = st.get(restore);
          item.onsuccess = () => {
            data = item.result || (restore === 1 ? demo.data : null);
            if (data) write();
            else txn.abort();
          };
        } else write();
      };
    });
  } finally {
    d.close();
  }
}

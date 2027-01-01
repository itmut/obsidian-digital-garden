// Keep uncropped images off the public JSON and GitHub.
export async function original(
  id: string,
  src: string,
  save?: Blob,
): Promise<Blob | undefined> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(src),
  );
  const key = id + ":" + Array.from(new Uint8Array(hash)).join("-");
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("coss-photo-originals", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("images");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction("images", save ? "readwrite" : "readonly"),
        st = tx.objectStore("images");
      const r = save ? st.put(save, key) : st.get(key);
      tx.oncomplete = () => ok(save || (r.result as Blob));
      tx.onabort = () => no(tx.error);
    });
  } finally {
    db.close();
  }
}

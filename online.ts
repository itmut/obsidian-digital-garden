import { validate } from "./schema.mjs";
const endpoint =
  "https://api.github.com/repos/itmut/obsidian-digital-garden/contents/docs/atlas.json";
let token = "";
export const forget = () => {
  token = "";
};
export async function blobId(bytes: Uint8Array) {
  const tag = new TextEncoder().encode("blob " + bytes.length + "\0");
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-1", new Uint8Array([...tag, ...bytes])),
    ),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function live() {
  const res = await fetch("./atlas.json", { cache: "no-store" });
  if (!res.ok) throw Error("данные пока недоступны, обнови страницу");
  const bytes = new Uint8Array(await res.arrayBuffer()),
    data = JSON.parse(new TextDecoder().decode(bytes));
  validate(data);
  return { data, base: await blobId(bytes) };
}
function authorize(): Promise<string> {
  return new Promise((ok, no) => {
    const box = document.createElement("dialog");
    box.className = "authorize";
    box.innerHTML =
      '<form><strong>публикация в github</strong><p>черновик сохранён в этом браузере. чтобы обновить атлас для всех, нужен ключ github для itmut/obsidian-digital-garden.</p><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">создать ключ на github ↗</a><p>only select repositories → obsidian-digital-garden → contents → read and write. ключ действует здесь до выхода или перезагрузки вкладки.</p><input required type="password" placeholder="github_pat_…" autocomplete="off" aria-label="ключ github"><p>все темы и фото станут публичными и останутся в истории репозитория.</p><div><button type="button">отмена</button><button class="accent">опубликовать</button></div></form>';
    document.body.append(box);
    const field = box.querySelector("input")!;
    box.querySelector("button")!.onclick = () => box.close();
    box.oncancel = (e) => e.stopPropagation();
    box.onkeydown = (e) => e.stopPropagation();
    box.onclose = () => {
      field.value = "";
      box.remove();
      no(Error("публикация отменена · черновик сохранён"));
    };
    box.querySelector("form")!.onsubmit = (e) => {
      e.preventDefault();
      const v = field.value.trim();
      if (!/^github_pat_[a-zA-Z0-9_]+$/.test(v)) {
        field.value = "";
        field.placeholder = "нужен fine-grained token";
        return;
      }
      ok(v);
      box.close();
    };
    box.showModal();
    field.focus();
  });
}
export async function publish(data: unknown, base: string) {
  if (!base) throw Error("нет исходной версии для сравнения");
  if (!token) token = await authorize();
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  const response = await fetch(endpoint, {
    method: "PUT",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: "обновление coss.атлас",
      branch: "main",
      sha: base,
      content: btoa(binary),
    }),
  });
  if (!response.ok) {
    forget();
    throw Error(
      response.status === 409
        ? "в github уже другая версия. экспортируй черновик перед переносом правок"
        : "github не подтвердил запись (" +
            response.status +
            "). проверь ключ и права. черновик сохранён",
    );
  }
  const result = await response.json();
  if (!result.commit?.sha || !result.content?.sha)
    throw Error("нет подтверждения записи github");
  return result.content.sha;
}

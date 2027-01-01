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
      '<form><strong>публикация в github</strong><p>черновик сохранён в этом браузере. чтобы обновить атлас для всех, нужен ключ github для itmut/obsidian-digital-garden.</p><a href="https://github.com/settings/personal-access-tokens/new?name=coss-atlas&amp;target_name=itmut&amp;contents=write" target="_blank" rel="noopener noreferrer">создать ключ на github ↗</a><p>only select repositories → obsidian-digital-garden → contents → read and write. ключ действует здесь до выхода или перезагрузки вкладки.</p><input required type="password" placeholder="github_pat_…" autocomplete="off" aria-label="ключ github"><p>все темы и фото станут публичными и останутся в истории репозитория.</p><div><button type="button">отмена</button><button class="accent">опубликовать</button></div></form>';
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
    const info = await response.json().catch(() => ({}));
    const msg = String(info?.message || "")
      .replace(/github_pat_[a-zA-Z0-9_]+/g, "…")
      .slice(0, 350);
    const reason =
      response.status === 409
        ? "файл уже изменился. сравни версии перед публикацией"
        : response.status === 401
          ? "ключ недействителен или истёк"
          : /rate limit/i.test(msg)
            ? "лимит запросов. повтори позже"
            : /protected|rule violation|pull request/i.test(msg)
              ? "правила ветки main запрещают прямую запись"
              : /resource not accessible|permission|write access/i.test(msg)
                ? "проверь доступ ключа к obsidian-digital-garden и Contents → Read and write"
                : "запись отклонена";
    const title = "GitHub " + response.status + " · " + reason;
    const box = document.createElement("dialog");
    box.className = "authorize";
    box.innerHTML =
      '<strong></strong><p></p><p>черновик сохранён в этом браузере. повторное сохранение запросит ключ заново.</p><a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener noreferrer">проверить права ключа ↗</a><p>запасной способ — скачай atlas.json и загрузи его в docs через github. проверь изменения перед подтверждением. все темы и фото станут публичными.</p><button>скачать atlas.json</button> <a href="https://github.com/itmut/obsidian-digital-garden/upload/main/docs" target="_blank" rel="noopener noreferrer">открыть загрузку ↗</a><p><button>закрыть</button></p>';
    box.querySelector("strong")!.textContent = title;
    box.querySelector("p")!.textContent = msg;
    box.querySelector("button")!.onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      a.download = "atlas.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    box.querySelector("p button")!.addEventListener("click", () => box.close());
    box.onclose = () => box.remove();
    box.onkeydown = (e) => e.stopPropagation();
    document.body.append(box);
    box.showModal();
    throw Error(title + " · черновик сохранён");
  }
  const result = await response.json();
  if (!result.commit?.sha || !result.content?.sha)
    throw Error("нет подтверждения записи github");
  return result.content.sha;
}

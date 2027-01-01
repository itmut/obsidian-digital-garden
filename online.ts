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
type Row = { id: string; title: string; links: string[] };
function review(local: Row[], remote: Row[]): Promise<boolean> {
  const index = (rows: Row[]) => new Map(rows.map((t) => [t.id, t]));
  const draft = index(local),
    published = index(remote);
  const changes: string[] = [];
  for (const t of remote) {
    const next = draft.get(t.id);
    if (!next) changes.push("удалится · " + t.title);
    else if (JSON.stringify(t) !== JSON.stringify(next)) {
      const a = t as any,
        b = next as any;
      const keys = Array.from(
        new Set([...Object.keys(t), ...Object.keys(next)]),
      ).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      const fields: Record<string, string> = {
        title: "название",
        x: "позиция",
        y: "позиция",
        group: "раздел",
        body: "текст",
        links: "связи",
        cover: "фото",
        pictures: "изображения",
      };
      changes.push(
        t.title +
          (next.title !== t.title ? " → " + next.title : "") +
          " · " +
          Array.from(new Set(keys.map((k) => fields[k] || k))).join(", "),
      );
    }
  }
  for (const t of local)
    if (!published.has(t.id)) changes.push("добавится · " + t.title);
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "authorize";
    dialog.innerHTML =
      '<strong>сравнение версий</strong><p></p><pre style="max-height:30dvh;overflow:auto;white-space:pre-wrap"></pre><p>публикация заменит весь файл на github твоим черновиком. если сомневаешься, скачай обе версии и сравни их.</p><button>скачать с github</button> <button>скачать черновик</button><hr><button>отмена</button> <button class="accent">опубликовать черновик</button>';
    const summary = (r: Row[]) =>
      r.length +
      " тем, " +
      r.reduce((n, t) => n + t.links.length, 0) +
      " связей";
    dialog.querySelector("p")!.textContent =
      "github — " + summary(remote) + " · черновик — " + summary(local);
    dialog.querySelector("pre")!.textContent =
      changes.join("\n") || "изменился порядок тем";
    const buttons = dialog.querySelectorAll("button");
    [remote, local].forEach(
      (value, i) =>
        (buttons[i].onclick = () => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob([JSON.stringify(value, null, 2)], {
              type: "application/json",
            }),
          );
          a.download = i ? "atlas-draft.json" : "atlas-github.json";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        }),
    );
    buttons[2].onclick = () => dialog.close();
    buttons[3].onclick = () => dialog.close("yes");
    dialog.onkeydown = (e) => e.stopPropagation();
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "yes");
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}

export async function publish(
  data: unknown,
  base: string,
  retry = true,
): Promise<string> {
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
  if (response.status === 409 && retry) {
    const current = await fetch(endpoint + "?ref=main", {
      cache: "no-store",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github.raw+json",
      },
    });
    if (current.ok) {
      const bytes = new Uint8Array(await current.arrayBuffer());
      const remote = JSON.parse(new TextDecoder().decode(bytes));
      validate(remote);
      const sha = await blobId(bytes);
      if (JSON.stringify(remote) === JSON.stringify(data)) return sha;
      if (sha !== base) {
        if (!(await review(data as Row[], remote)))
          throw Error("публикация отменена · черновик сохранён");
        return publish(data, sha, false);
      }
    }
  }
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

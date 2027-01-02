function validate(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 10000)
    throw Error("нужно от 1 до 10000 тем");
  const ids = new Set(rows.map((n) => n.id));
  if (ids.size !== rows.length) throw Error("повтор идентификатора");
  let count = 0;
  for (const n of rows) {
    if (
      typeof n.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(n.id) ||
      typeof n.title !== "string" ||
      !n.title.trim() ||
      n.title.length > 180 ||
      typeof n.group !== "string" ||
      n.group.length > 120 ||
      typeof n.body !== "string" ||
      n.body.length > 120000
    )
      throw Error("проверь название, текст и раздел");
    if (
      ![n.x, n.y].every((x) => Number.isFinite(x) && Math.abs(x) < 1e6) ||
      !Array.isArray(n.links) ||
      n.links.some((x) => x === n.id || !ids.has(x)) ||
      new Set(n.links).size !== n.links.length
    )
      throw Error("ошибка в координатах или связях");
    if (
      n.tint != null &&
      (!Number.isInteger(n.tint) || n.tint < 0 || n.tint > 6)
    )
      throw Error("неверный цвет");
    if (
      n.color !== undefined &&
      (typeof n.color !== "string" || !/^#[a-fA-F0-9]{6}$/.test(n.color))
    )
      throw Error("неверный оттенок");
    if (
      n.sectionColor !== undefined &&
      (typeof n.sectionColor !== "string" ||
        !/^#[0-9a-f]{6}$/i.test(n.sectionColor))
    )
      throw Error("неверный оттенок раздела");
    if (
      n.cover !== undefined &&
      (typeof n.cover !== "string" ||
        n.cover.length > 1250000 ||
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(n.cover))
    )
      throw Error("неверное фото узла");
    if (
      n.ink !== undefined &&
      (!Array.isArray(n.ink) ||
        n.ink.length > 350 ||
        n.ink.some(
          (s) =>
            !s ||
            !Array.isArray(s.points) ||
            s.points.length > 4096 ||
            s.points.length < 2 ||
            s.points.some(
              (p) =>
                !p ||
                ![p.x, p.y].every(
                  (x) => Number.isFinite(x) && Math.abs(x) < 1e7,
                ),
            ) ||
            typeof s.color !== "string" ||
            !/^#[a-f0-9]{6}$/i.test(s.color) ||
            typeof s.dash !== "boolean" ||
            !Number.isFinite(s.width) ||
            s.width < 1 ||
            s.width > 50 ||
            !Number.isFinite(s.opacity) ||
            s.opacity < 0 ||
            s.opacity > 1,
        ))
    )
      throw Error("проверь рисунки");
    if (n.pictures !== undefined) {
      if (!Array.isArray(n.pictures)) throw Error("неверные иллюстрации");
      let previous = 0;
      for (const image of n.pictures) {
        if (
          (image.width !== undefined &&
            (!Number.isInteger(image.width) ||
              image.width < 15 ||
              image.width > 100)) ||
          !Number.isInteger(image.at) ||
          image.at < previous ||
          image.at > n.body.length ||
          typeof image.src !== "string" ||
          image.src.length > 1250000 ||
          !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(
            image.src,
          )
        )
          throw Error("неверная иллюстрация");
        previous = image.at;
      }
    }
    if (n.icon != null && typeof n.icon !== "string")
      throw Error("неверная иконка");
    if (
      n.pic &&
      (typeof n.pic !== "string" ||
        n.pic.length > 1250000 ||
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(n.pic))
    )
      throw Error("неверное изображение");
    count += n.links.length;
  }
  if (count > 40000) throw Error("слишком много связей");
  return rows;
}
export { validate };

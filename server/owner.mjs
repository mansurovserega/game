import { one, all, run, serial } from "./database.mjs";
import { age } from "./social.mjs";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createRequire } from "node:module";
const check = (ok, msg = "Проверьте данные профиля") => {
  if (!ok) throw Error(msg);
};
const countries = new Intl.DisplayNames("ru", { type: "region" });
const aliases = new Map(
  "Moscow:Москва|Saint Petersburg:Санкт-Петербург|London:Лондон|Paris:Париж|Pavlodar:Павлодар|Astana:Астана|Almaty:Алматы|Minsk:Минск|New York City:Нью-Йорк|Kyiv:Киев|Yekaterinburg:Екатеринбург|Bishkek:Бишкек|Tashkent:Ташкент"
    .split("|")
    .map((x) => x.split(":")),
);
const latin =
  "a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh shch _ y _ e yu ya".split(
    " ",
  );
function fold(s) {
  return s
    .toLowerCase()
    .replace(
      /[а-яё]/g,
      (c) => latin[c === "ё" ? 6 : c.charCodeAt(0) - 1072 + (c > "е" ? 1 : 0)],
    )
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
}
let cities;
function catalog() {
  return (cities ??= createRequire(import.meta.url)("all-the-cities")
    .filter((x) => /^[A-Z]{2}$/.test(x.country))
    .map((x) => ({
      id: x.cityId,
      name: aliases.get(x.name) || x.name,
      local: fold(aliases.get(x.name) || x.name),
      key: fold(x.name),
      country: x.country,
      region: x.adminCode,
      pop: x.population,
    }))
    .sort((a, b) => b.pop - a.pop));
}
const defaults = {
  messages: "all",
  presence: "all",
  invites: "friends",
  sounds: 1,
};
export async function configure(id, b) {
  const k = b.field,
    v = b.value;
  check(
    Object.hasOwn(defaults, k) &&
      (k === "sounds"
        ? [0, 1]
        : k === "invites"
          ? ["none", "friends"]
          : ["none", "friends", "all"]
      ).includes(v),
  );
  await run(
    "INSERT INTO orbita.preferences(uid," +
      k +
      ") VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET " +
      k +
      "=excluded." +
      k,
    id,
    v,
  );
}
export async function permission(id, to, k) {
  const mode =
    (
      await one(
        "SELECT " + k + " AS mode FROM orbita.preferences WHERE uid=?",
        to,
      )
    )?.mode ?? defaults[k];
  check(
    mode === "all" ||
      (mode === "friends" &&
        (await one(
          "SELECT 1 FROM orbita.friends WHERE sender=? AND recipient=?",
          to,
          id,
        ))),
    "Действие ограничено настройками приватности",
  );
}
export async function decorate(p, id) {
  const mine = id === p.id;
  p.pics = await all(
    "SELECT pic,slot" +
      (mine ? ",crop" : "") +
      " FROM orbita.pictures WHERE uid=? AND slot IS NOT NULL ORDER BY slot",
    p.id,
  );
  if (!mine) return;
  p.settings =
    (await one("SELECT * FROM orbita.preferences WHERE uid=?", id)) || defaults;
  p.blocks = await all(
    "SELECT recipient AS id FROM orbita.profile_edges WHERE sender=? AND kind='block'",
    id,
  );
  p.interests = await all(
    "SELECT sender AS id,last_at FROM orbita.interests WHERE recipient=? ORDER BY last_at DESC",
    id,
  );
}
export async function saveOwner(id, b) {
  const name = typeof b.name === "string" ? b.name.trim().normalize("NFC") : "";
  check(
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{1,23}$/u.test(name) &&
      !/(https?|www\.|vk\.|администрация|модератор|официальная орбита)/iu.test(
        name,
      ),
    "Ник должен содержать от 2 до 24 символов без ссылок и служебных названий",
  );
  const old = await one(
    "SELECT city,birthday FROM orbita.account LEFT JOIN orbita.onboarding ON uid=id WHERE id=?",
    id,
  );
  const birthday = b.birthday === undefined ? old.birthday : b.birthday;
  if (birthday !== old.birthday && birthday !== null) {
    check(
      typeof birthday === "string" &&
        /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(birthday),
    );
    const [d, m, y] = birthday.split(".").map(Number),
      t = new Date(Date.UTC(y, m - 1, d));
    check(
      t.getUTCDate() === d && t.getUTCMonth() === m - 1 && age(birthday) >= 18,
      "Проверьте дату рождения. Минимальный возраст — 18 лет",
    );
  }
  const city =
    b.cityId === undefined
      ? old.city
      : b.cityId === null
        ? ""
        : catalog().find((x) => x.id === b.cityId)?.name;
  check(city !== undefined, "Выберите город из списка");
  await run(
    "UPDATE orbita.account SET name=?,city=? WHERE id=?",
    name,
    city,
    id,
  );
  await run(
    "INSERT INTO orbita.onboarding(uid,birthday) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET birthday=excluded.birthday",
    id,
    birthday,
  );
  if (b.cityId !== undefined)
    await run(
      "INSERT INTO orbita.preferences(uid,city_id) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET city_id=excluded.city_id",
      id,
      b.cityId,
    );
  if (b.pics === undefined) return;
  check(b.color === null || /^#[0-9a-f]{6}$/i.test(b.color));
  check(
    Array.isArray(b.pics) &&
      b.pics.length <= 5 &&
      [null, "aurora", "dawn"].includes(b.cover),
  );
  const keys = [b.banner, ...b.pics];
  check(
    new Set(keys).size === keys.length &&
      b.pics.every((x) => typeof x === "string" && x.length === 36),
  );
  await run(
    "INSERT INTO orbita.profile_data(color,cover,uid) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET color=excluded.color,cover=excluded.cover",
    b.color,
    b.cover,
    id,
  );
  const previous = await all(
    "SELECT pic FROM orbita.pictures WHERE uid=? AND slot IS NOT NULL",
    id,
  );
  await run(
    "UPDATE orbita.pictures SET slot=NULL WHERE uid=? AND slot IS NOT NULL",
    id,
  );
  for (const [slot, key] of keys.entries())
    if (key)
      check(
        (
          await run(
            "UPDATE orbita.pictures SET slot=? WHERE uid=? AND pic=? AND wide=?",
            slot,
            id,
            key,
            Number(!slot),
          )
        ).changes,
        "Загрузите фотографию заново",
      );
  for (const { pic } of previous)
    if (!keys.includes(pic))
      await run("DELETE FROM orbita.pictures WHERE uid=? AND pic=?", id, pic);
}
export function ownerRoutes(app, express, hash) {
  app.get("/api/photo/:key", async (req, res) => {
    const row = await one(
      "SELECT preview FROM orbita.pictures WHERE pic=?",
      req.params.key,
    );
    if (!row) return res.sendStatus(404);
    res
      .set("Cache-Control", "private,max-age=300")
      .type("image/webp")
      .send(Buffer.from(row.preview));
  });
  async function auth(req, res, next) {
    const a = await one(
      "SELECT uid FROM orbita.sessions WHERE token=? AND expires>? AND NOT EXISTS(SELECT 1 FROM orbita.restrictions WHERE target=uid AND kind='ban' AND expires>?)",
      hash(req.headers.authorization || ""),
      Date.now(),
      Date.now(),
    );
    if (!a) return res.sendStatus(401);
    req.uid = a.uid;
    res.set("Cache-Control", "no-store");
    next();
  }
  app.get("/api/cities", auth, (req, res) => {
    const q = fold(String(req.query.q || "").slice(0, 60)),
      start = Math.min(150000, Math.max(0, Number(req.query.start) || 0));
    const rows = catalog()
      .filter((x) => x.key.startsWith(q) || x.local.startsWith(q))
      .slice(start, start + 20);
    res.json(
      rows.map((x) => ({
        id: x.id,
        name: x.name,
        country: countries.of(x.country),
        region: x.region,
      })),
    );
  });
  app.get("/api/original/:key", auth, async (req, res) => {
    const row = await one(
      "SELECT original FROM orbita.pictures WHERE uid=? AND pic=?",
      req.uid,
      req.params.key,
    );
    if (!row) return res.sendStatus(404);
    res.type("image/webp").send(Buffer.from(row.original));
  });
  app.post(
    "/api/photo",
    auth,
    express.raw({ type: "image/*", limit: "8mb" }),
    async (req, res) => {
      try {
        const id = req.uid,
          wide = Number(req.query.wide === "1"),
          ratio = wide ? 16 / 9 : 1;
        const [x, y, z] = ["x", "y", "z"].map((k) => Number(req.query[k]));
        check(x >= 0 && x <= 1 && y >= 0 && y <= 1 && z >= 1 && z <= 4);
        let original;
        if (req.query.from)
          original = Buffer.from(
            (
              await one(
                "SELECT original FROM orbita.pictures WHERE uid=? AND pic=?",
                id,
                req.query.from,
              )
            ).original,
          );
        else {
          check(Buffer.isBuffer(req.body));
          const src = sharp(req.body, { limitInputPixels: 32000000 });
          const meta = await src.metadata();
          check(
            ["jpeg", "png", "webp"].includes(meta.format) && !(meta.pages > 1),
          );
          original = await src
            .rotate()
            .resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
            .webp({ quality: 92 })
            .toBuffer();
        }
        const src = sharp(original),
          { width: w, height: h } = await src.metadata();
        const width = Math.max(1, Math.floor(Math.min(w, h * ratio) / z)),
          height = Math.max(1, Math.floor(width / ratio));
        const preview = await src
          .extract({
            width,
            height,
            left: Math.round((w - width) * x),
            top: Math.round((h - height) * y),
          })
          .resize(wide ? 1200 : 640)
          .webp()
          .toBuffer();
        const pic = randomUUID(),
          crop = JSON.stringify({ x, y, z });
        await serial(async () => {
          await run(
            "DELETE FROM orbita.pictures WHERE slot IS NULL AND created<?",
            Date.now() - 86400000,
          );
          check(
            (
              await one(
                "SELECT count(*) AS n FROM orbita.pictures WHERE uid=? AND slot IS NULL",
                id,
              )
            ).n < 30,
          );
          await run(
            "INSERT INTO orbita.pictures VALUES(?,?,NULL,?,?,?,?,?)",
            pic,
            id,
            wide,
            original,
            preview,
            crop,
            Date.now(),
          );
        });
        res.json({ pic, crop });
      } catch {
        res.sendStatus(400);
      }
    },
  );
}

const flags = new Map();
export function cityFlag(id) {
  if (!id) return "";
  if (!flags.size)
    for (const x of catalog())
      flags.set(
        x.id,
        String.fromCodePoint(
          ...Array.from(x.country, (c) => c.charCodeAt(0) + 127397),
        ),
      );
  return flags.get(id) || "";
}

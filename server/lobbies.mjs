import {
  randomInt,
  randomUUID,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { create, join, leave, view, canStart, play } from "./games.mjs";
import { labels } from "../mafiaEngine.ts";
const costs = {
  bottle: { 1: 1000, 3: 2700, 6: 5000, 12: 9000, 24: 16000 },
  mafia: { 1: 100, 3: 270, 6: 500, 24: 1500 },
};
const modes = ["open", "password", "invite", "friends"];
const check = (v, m = "Недоступно") => {
  if (!v) throw Error(m);
};
const title = (x) => {
  check(
    typeof x === "string" && x.trim().length && x.trim().length <= 32,
    "Укажите название до 32 символов",
  );
  return x.trim();
};
const price = (kind, h) => {
  check(
    Object.hasOwn(costs, kind) && Number.isInteger(h) && costs[kind][h],
    "Выберите срок аренды",
  );
  return costs[kind][h];
};
function password(p) {
  check(
    typeof p === "string" && p.length >= 4 && p.length <= 64,
    "Пароль от 4 до 64 символов",
  );
  const salt = randomBytes(16).toString("hex");
  return { salt, digest: scryptSync(p, salt, 32).toString("hex") };
}
function meta(number) {
  return {
    number,
    owner: 0,
    until: 0,
    mode: "open",
    title: "",
    watch: true,
    invited: [],
    banned: [],
    manual: false,
    capacity: 10,
    theme: 0,
  };
}
export async function directory({
  rooms,
  online,
  one,
  all,
  save,
  drop,
  people,
  credit,
  tx,
  alert,
}) {
  const number = async () =>
    (await one("INSERT INTO orbita.room_numbers DEFAULT VALUES RETURNING n")).n;
  async function provision() {
    for (const kind of ["bottle", "mafia"]) {
      const list = [...rooms.values()].filter(
        (x) => x.kind === kind && !x.meta.owner,
      );
      let spare = list.filter((x) => !x.players.length && !x.spectators.length);
      while (spare.length > 1 && list.length > 3) {
        await drop(spare.pop());
        list.pop();
      }
      while (list.length < 3 || !spare.length) {
        const r = {
          ...create(kind, Date.now()),
          meta: meta(await number()),
          spectators: [],
        };
        await save(r);
        list.push(r);
        spare.push(r);
      }
    }
  }
  for (const r of rooms.values())
    if (!r.meta) {
      r.meta = meta(await number());
      r.spectators = [];
      await save(r);
    }
  await provision();
  const current = (id) =>
    [...rooms.values()].find(
      (x) =>
        (x.players.includes(id) && !x.left.includes(id)) ||
        x.spectators.includes(id),
    );
  const eligible = (r, id, u) =>
    r.players.length < r.meta.capacity &&
    !r.players.includes(id) &&
    (r.phase === "wait" || (r.kind === "bottle" && r.phase === "ready")) &&
    (r.kind === "mafia" ||
      r.players.filter((x) => u[x].gender === u[id].gender).length < 5);
  function allowed(r, id, friends) {
    const m = r.meta;
    if (m.banned.includes(id)) return false;
    if (!m.owner || m.owner === id || m.invited.includes(id)) return true;
    if (m.mode === "friends")
      return (
        friends.some((x) => x.sender === id && x.recipient === m.owner) &&
        friends.some((x) => x.sender === m.owner && x.recipient === id)
      );
    return m.mode !== "invite";
  }
  function info(r, id, u) {
    const m = r.meta;
    return {
      id: r.id,
      kind: r.kind,
      number: m.number,
      owner: m.owner,
      expires: m.until,
      capacity: m.capacity,
      mode: m.mode,
      manual: m.manual,
      title: m.title || (r.kind === "mafia" ? "Город" : "Общий стол"),
      theme: m.theme,
      watch: m.watch,
      watchers: r.spectators.length,
      count: r.players.length - r.left.length,
      state:
        r.phase === "wait"
          ? "Ожидание"
          : r.kind === "mafia"
            ? labels[r.phase]
            : "Игра идёт",
      joinable: eligible(r, id, u),
      invited: m.invited.includes(id),
    };
  }
  function list(id, u, friends) {
    return [...rooms.values()]
      .filter(
        (r) =>
          r.kind !== "arrows" &&
          allowed(r, id, friends) &&
          (!r.meta.until || r.meta.until > Date.now()),
      )
      .map((r) => info(r, id, u))
      .sort((a, b) => a.number - b.number);
  }
  function room(r, id, u) {
    const watching = r.spectators.includes(id);
    const data = view(r, id, u);
    if (r.kind !== "mafia") delete data.channel;
    delete data.log;
    if (watching) data.canStart = false;
    return { ...data, watching, meta: info(r, id, u) };
  }
  async function reset(r, now) {
    const next = {
      ...create(r.kind, now),
      id: r.id,
      meta: r.meta,
      spectators: r.spectators,
      log: r.log.filter((x) => x.channel === "room").slice(-40),
    };
    const u = await people();
    for (const x of r.players)
      if (!r.left.includes(x) && (r.kind !== "bottle" || !r.dead.includes(x)))
        join(next, x, u, now);
    if (r.lastTable)
      next.lastTable = Object.fromEntries(
        next.players
          .filter((x) => r.lastTable[x])
          .map((x) => [x, r.lastTable[x]]),
      );
    if (r.kind === "bottle" && next.players.length && r.roomChat)
      next.roomChat = r.roomChat;
    if (
      next.kind === "mafia" &&
      next.phase === "wait" &&
      canStart(next, u) &&
      next.players.every((x) => r.rematch?.includes(x)) &&
      (!next.meta.manual || next.players.includes(next.meta.owner))
    ) {
      play(
        next,
        next.meta.manual ? next.meta.owner : next.players[0],
        { nonce: next.nonce, value: "start" },
        now,
        u,
      );
    }
    await save(next);
  }
  async function exit(r, id, t) {
    if (r.lastTable) delete r.lastTable[id];
    if (r.spectators.includes(id))
      r.spectators = r.spectators.filter((x) => x !== id);
    else leave(r, id, t, await people());
    if (!r.players.some((x) => !r.left.includes(x))) {
      if (r.kind === "arrows") await drop(r);
      else await reset(r, t);
    } else await save(r);
  }
  function configure(m, b) {
    check(modes.includes(b.mode));
    m.title = title(b.title);
    m.mode = b.mode;
    m.watch = !!b.watch;
    m.theme = [0, 1, 2].includes(b.theme) ? b.theme : 0;
    if (m.mode === "password") {
      if (!m.pass || b.password) m.pass = password(b.password);
    } else delete m.pass;
  }
  async function handle(id, b, now, previous) {
    const r = current(id),
      u = await people();
    if (b.type === "switchTable") {
      check(
        r?.kind === "bottle" && r.id === b.room && !r.spectators.includes(id),
        "Стол уже изменился",
      );
      const present = online();
      const candidates = [...rooms.values()].filter(
        (dest) =>
          dest !== r &&
          dest.kind === "bottle" &&
          dest.meta.mode === "open" &&
          (!dest.meta.until || dest.meta.until > now) &&
          allowed(dest, id, []) &&
          eligible(dest, id, u) &&
          dest.players.some(
            (x) =>
              present.has(x) &&
              !dest.left.includes(x) &&
              !dest.dead.includes(x),
          ),
      );
      check(candidates.length, "Нет других свободных столов с игроками");
      const alternatives = candidates.filter(
        (table) => table.id !== r.lastTable?.[id],
      );
      const pool = alternatives.length ? alternatives : candidates;
      const dest = pool[randomInt(pool.length)];
      (dest.lastTable ??= {})[id] = r.id;
      await exit(r, id, now);
      join(dest, id, u, now);
      await save(dest);
      await provision();
      return;
    }
    if (b.type === "join" || b.type === "watch") {
      check(!r, "Сначала выйдите из игры");
      check(["mafia", "bottle", "arrows"].includes(b.kind));
      const blocked = new Set();
      if (b.kind === "arrows") {
        check(u[id].age == null || u[id].age >= 18, "Стрелы доступны с 18 лет");
        check(
          !b.room && b.type === "join" && ["f", "m"].includes(u[id].gender),
        );
        for (const edge of await all(
          "SELECT sender,recipient FROM orbita.profile_edges WHERE kind='block' AND (sender=? OR recipient=?)",
          id,
          id,
        ))
          blocked.add(edge.sender === id ? edge.recipient : edge.sender);
      }
      let dest = b.room
        ? rooms.get(b.room)
        : [...rooms.values()]
            .filter(
              (x) =>
                x.kind === b.kind &&
                !x.meta.owner &&
                eligible(x, id, u) &&
                !x.players.some((p) => blocked.has(p)),
            )
            .sort((a, b) => b.players.length - a.players.length)[0];
      if (!dest && !b.room)
        dest = {
          ...create(b.kind, now),
          meta: meta(await number()),
          spectators: [],
        };
      check(
        dest &&
          dest.kind === b.kind &&
          allowed(
            dest,
            id,
            dest.meta.mode === "friends"
              ? await all(
                  "SELECT * FROM orbita.friends WHERE sender=? OR recipient=?",
                  id,
                  id,
                )
              : [],
          ) &&
          (!dest.meta.until || dest.meta.until > now),
        "Комната недоступна",
      );
      const m = dest.meta;
      if (m.mode === "password" && m.owner !== id && !m.invited.includes(id))
        check(
          typeof b.password === "string" &&
            b.password.length <= 64 &&
            timingSafeEqual(
              scryptSync(b.password, m.pass.salt, 32),
              Buffer.from(m.pass.digest, "hex"),
            ),
          "Неверный пароль",
        );
      if (b.type === "watch") {
        check(m.watch && dest.kind !== "arrows" && !dest.players.includes(id));
        dest.spectators.push(id);
      } else {
        check(eligible(dest, id, u), "Нет подходящего места");
        if (previous) (dest.previous ??= {})[id] = previous;
        join(dest, id, u, now);
      }
      await save(dest);
      await provision();
      return;
    }
    if (b.type === "rent") {
      check(b.kind !== "arrows");
      check(!r, "Сначала выйдите из игры");
      const amount = price(b.kind, b.hours);
      const dest = {
          ...create(b.kind, now),
          meta: meta(await number()),
          spectators: [],
        },
        m = dest.meta;
      configure(m, b);
      m.owner = id;
      m.until = now + b.hours * 3600000;
      if (b.kind === "mafia") {
        check([6, 8, 10, 12].includes(b.capacity));
        m.capacity = b.capacity;
        m.manual = !!b.manual;
      }
      join(dest, id, u, now);
      await tx(async () => {
        await credit(id, -amount, "Аренда №" + m.number, "rent:" + dest.id);
        await save(dest);
      });
      return;
    }
    check(r);
    const m = r.meta;
    if (b.type === "sit") {
      check(r.spectators.includes(id) && eligible(r, id, u));
      join(r, id, u, now);
      r.spectators = r.spectators.filter((x) => x !== id);
      await save(r);
      return;
    }
    if (b.type === "invite") {
      check(
        (!m.owner || m.owner === id) &&
          !r.spectators.includes(id) &&
          u[b.to] &&
          Number.isSafeInteger(b.to) &&
          b.to !== id &&
          !m.banned.includes(b.to) &&
          r.kind !== "arrows",
      );
      if (!m.invited.includes(b.to)) m.invited.push(b.to);
      await alert(
        b.to,
        u[id].name +
          " приглашает · " +
          (r.kind === "bottle" ? "Бутылочка" : "Мафия") +
          " №" +
          m.number,
      );
      await save(r);
      return;
    }
    check(m.owner === id, "Только владелец комнаты");
    if (b.type === "renew") {
      const amount = price(r.kind, b.hours);
      const next = structuredClone(r);
      next.meta.until = Math.max(m.until, now) + b.hours * 3600000;
      await tx(async () => {
        await credit(id, -amount, "Продление №" + m.number, randomUUID());
        await save(next);
      });
      return;
    }
    if (b.type === "settings") {
      const next = structuredClone(r);
      configure(next.meta, b);
      if (!next.meta.watch) next.spectators = [];
      await save(next);
      return;
    }
    if (b.type === "ban") {
      check(
        b.to !== id &&
          r.players.includes(b.to) &&
          (r.kind !== "mafia" || r.phase === "wait"),
      );
      m.banned.push(b.to);
      await exit(r, b.to, now);
      return;
    }
    if (b.type === "close") {
      check(
        r.kind !== "mafia" || ["wait", "end"].includes(r.phase),
        "Дождитесь окончания партии",
      );
      await drop(r);
      return;
    }
    check(false);
  }
  return { current, list, room, exit, reset, handle, provision };
}

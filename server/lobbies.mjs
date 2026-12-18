import {
  randomUUID,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { create, join, leave, view } from "./games.mjs";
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
export function directory({
  rooms,
  db,
  one,
  run,
  save,
  drop,
  people,
  credit,
  tx,
  alert,
}) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS room_numbers(n INTEGER PRIMARY KEY AUTOINCREMENT)",
  );
  const number = () =>
    Number(run("INSERT INTO room_numbers DEFAULT VALUES").lastInsertRowid);
  function provision() {
    for (const kind of ["bottle", "mafia"]) {
      const list = [...rooms.values()].filter(
        (x) => x.kind === kind && !x.meta.owner,
      );
      let spare = list.filter((x) => !x.players.length && !x.spectators.length);
      while (spare.length > 1 && list.length > 3) {
        drop(spare.pop());
        list.pop();
      }
      while (list.length < 3 || !spare.length) {
        const r = {
          ...create(kind, Date.now()),
          meta: meta(number()),
          spectators: [],
        };
        save(r);
        list.push(r);
        spare.push(r);
      }
    }
  }
  for (const r of rooms.values())
    if (!r.meta) {
      r.meta = meta(number());
      r.spectators = [];
      save(r);
    }
  provision();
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
  function allowed(r, id) {
    const m = r.meta;
    if (m.banned.includes(id)) return false;
    if (!m.owner || m.owner === id || m.invited.includes(id)) return true;
    if (m.mode === "friends")
      return !!one(
        "SELECT 1 FROM friends a JOIN friends b ON a.sender=b.recipient AND a.recipient=b.sender WHERE a.sender=? AND a.recipient=?",
        id,
        m.owner,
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
  function list(id, u) {
    return [...rooms.values()]
      .filter(
        (r) =>
          r.kind !== "arrows" &&
          allowed(r, id) &&
          (!r.meta.until || r.meta.until > Date.now()),
      )
      .map((r) => info(r, id, u))
      .sort((a, b) => a.number - b.number);
  }
  function room(r, id, u) {
    const watching = r.spectators.includes(id);
    const data = view(r, id, u);
    if (watching) {
      data.channel = "spectator";
      data.log = r.log
        .filter((m) => ["room", "spectator"].includes(m.channel))
        .slice(-40);
      data.canStart = false;
    }
    return { ...data, watching, meta: info(r, id, u) };
  }
  function reset(r, now) {
    const next = {
      ...create(r.kind, now),
      id: r.id,
      meta: r.meta,
      spectators: r.spectators,
      log: r.log.filter((x) => x.channel === "room").slice(-40),
    };
    const u = people();
    for (const x of r.players)
      if (!r.left.includes(x) && (r.kind !== "bottle" || !r.dead.includes(x)))
        join(next, x, u, now);
    save(next);
  }
  function exit(r, id, t) {
    if (r.spectators.includes(id))
      r.spectators = r.spectators.filter((x) => x !== id);
    else leave(r, id, t, people());
    if (!r.players.some((x) => !r.left.includes(x))) {
      if (r.kind === "arrows") drop(r);
      else reset(r, t);
    } else save(r);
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
  function handle(id, b, now) {
    const r = current(id),
      u = people();
    if (b.type === "join" || b.type === "watch") {
      check(!r, "Сначала выйдите из игры");
      check(["mafia", "bottle", "arrows"].includes(b.kind));
      let dest = b.room
        ? rooms.get(b.room)
        : [...rooms.values()]
            .filter(
              (x) => x.kind === b.kind && !x.meta.owner && eligible(x, id, u),
            )
            .sort((a, b) => b.players.length - a.players.length)[0];
      if (!dest && !b.room)
        dest = { ...create(b.kind, now), meta: meta(number()), spectators: [] };
      check(
        dest &&
          dest.kind === b.kind &&
          allowed(dest, id) &&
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
        join(dest, id, u, now);
      }
      save(dest);
      provision();
      return;
    }
    if (b.type === "rent") {
      check(!r, "Сначала выйдите из игры");
      const amount = price(b.kind, b.hours);
      const dest = {
          ...create(b.kind, now),
          meta: meta(number()),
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
      tx(() => {
        credit(id, -amount, "Аренда №" + m.number, "rent:" + dest.id);
        save(dest);
      });
      return;
    }
    check(r);
    const m = r.meta;
    if (b.type === "sit") {
      check(r.spectators.includes(id) && eligible(r, id, u));
      join(r, id, u, now);
      r.spectators = r.spectators.filter((x) => x !== id);
      save(r);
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
      alert(
        b.to,
        u[id].name +
          " приглашает · " +
          (r.kind === "bottle" ? "Бутылочка" : "Мафия") +
          " №" +
          m.number,
      );
      save(r);
      return;
    }
    check(m.owner === id, "Только владелец комнаты");
    if (b.type === "renew") {
      const amount = price(r.kind, b.hours);
      const next = structuredClone(r);
      next.meta.until = Math.max(m.until, now) + b.hours * 3600000;
      tx(() => {
        credit(id, -amount, "Продление №" + m.number, randomUUID());
        save(next);
      });
      return;
    }
    if (b.type === "settings") {
      const next = structuredClone(r);
      configure(next.meta, b);
      if (!next.meta.watch) next.spectators = [];
      save(next);
      return;
    }
    if (b.type === "ban") {
      check(
        b.to !== id &&
          r.players.includes(b.to) &&
          (r.kind !== "mafia" || r.phase === "wait"),
      );
      m.banned.push(b.to);
      exit(r, b.to, now);
      return;
    }
    if (b.type === "close") {
      check(
        r.kind !== "mafia" || ["wait", "end"].includes(r.phase),
        "Дождитесь окончания партии",
      );
      drop(r);
      return;
    }
    check(false);
  }
  return { current, list, room, exit, reset, handle, provision };
}

import { archiveArrows } from "./arrows.mjs";
import {
  cityFlag,
  ownerRoutes,
  saveOwner,
  configure,
  decorate,
  permission,
} from "./owner.mjs";
import {
  age,
  recordEvents,
  interact,
  guardInteraction,
  viewProfile,
  photoURL,
  flushPresence,
  startPresence,
} from "./social.mjs";
import { olderAudit, adminState, manage, reportCase } from "./admin.mjs";
import { installVkAuth } from "./vk-auth.mjs";
import { directory } from "./lobbies.mjs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { one, all, run, tx, database, serial } from "./database.mjs";
import {
  randomBytes,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import {
  create,
  join,
  play,
  leave,
  progress,
  view,
  practiceGame,
  tickPractice,
  channel,
} from "./games.mjs";
import { gifts, prices } from "../gifts.ts";
const {
  PORT = "3000",
  HOST = process.env.RENDER ? "0.0.0.0" : "127.0.0.1",

  VK_APP_ID = "",
  VK_SECRET = "",
  ORIGIN = "",
} = process.env;
if (!VK_APP_ID || !VK_SECRET) throw Error("Configure VK_APP_ID and VK_SECRET");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const eq = (a, b) =>
  timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
const secret = () => randomBytes(32).toString("hex");
const day = () => Math.floor((Date.now() + 10800000) / 86400000);
const rewards = [25, 50, 100, 125, 150, 200, 500];
function check(v, message = "Проверьте данные") {
  if (!v) throw Error(message);
}
const clean = (s, max, min = 1) => {
  check(
    typeof s === "string" && s.trim().length >= min && s.trim().length <= max,
  );
  return s.trim();
};
async function credit(uid, amount, label, operation) {
  await run(
    "INSERT INTO orbita.ledger(uid,amount,label,stamp,operation) VALUES(?,?,?,?,?)",
    uid,
    amount,
    label,
    Date.now(),
    operation,
  );
  check(
    (
      await run(
        "UPDATE orbita.account SET balance=balance+? WHERE id=? AND balance+?>=0",
        amount,
        uid,
        amount,
      )
    ).changes,
    "Недостаточно OC",
  );
}
const alert = async (id, body) =>
  await run(
    "INSERT INTO orbita.alerts(uid,body,stamp) VALUES(?,?,?)",
    id,
    body,
    Date.now(),
  );
const rooms = new Map(
  (await all("SELECT body FROM orbita.games")).map((x) => {
    const r = JSON.parse(x.body);
    if (r.kind === "arrows" && ["rate", "scores"].includes(r.phase))
      r.phase = "end";
    for (const m of r.roomChat ?? []) m.id ??= m.stamp;
    return [r.id, r];
  }),
);
const save = async (r) => {
  await archiveArrows(r, run);
  await recordEvents(r);
  await run(
    "INSERT INTO orbita.games VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
    r.id,
    JSON.stringify(r),
  );
  rooms.set(r.id, r);
};
const drop = async (r) => {
  await archiveArrows(r, run, true);
  await recordEvents(r);
  await run("DELETE FROM orbita.games WHERE id=?", r.id);
  rooms.delete(r.id);
};
const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1" || process.env.RENDER)
  app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.set("Referrer-Policy", "no-referrer");
  res.set("X-Content-Type-Options", "nosniff");
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' wss: https://id.vk.ru https://login.vk.ru https://api.vk.ru https://id.vk.com; frame-src 'self' https://id.vk.com https://id.vk.ru https://login.vk.ru; img-src 'self' data: blob: https://*.userapi.com https://*.vkuserphoto.ru https://*.vk.com https://*.vk.ru; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
  );
  next();
});

app.use(express.json({ limit: "12kb" }));
app.get("/health", async (_, res) => {
  try {
    await one("SELECT 1");
    res.json({ ok: true, database, release: "vk-early-init-1" });
  } catch {
    res.status(503).json({ ok: false });
  }
});
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store");
  if (process.env.MAINTENANCE === "1")
    return res
      .status(503)
      .json({ maintenance: true, error: "Технические работы" });
  next();
});
app.post("/api/photo", rateLimit({ windowMs: 60000, limit: 40 }));
ownerRoutes(app, express, hash);
async function vkSession(
  user,
  profile,
  lookup = false,
  inviter = 0,
  sync = false,
) {
  const key = "vk:" + user;
  let a = await one("SELECT id FROM orbita.account WHERE login=?", key);
  if (!a && (lookup || sync)) return null;
  if (!a) {
    check(
      profile && String(profile.id) === user,
      "VK: не удалось получить профиль. Откройте приложение заново.",
    );
    const name = clean(profile.first_name, 100).slice(0, 24);
    const gender = profile.sex === 1 ? "f" : profile.sex === 2 ? "m" : "";
    const birth =
      typeof profile.bdate === "string" &&
      /^\d{1,2}\.\d{1,2}(?:\.\d{4})?$/.test(profile.bdate)
        ? profile.bdate
        : null;
    a = await serial(() =>
      tx(async () => {
        const existing = await one(
          "SELECT id FROM orbita.account WHERE login=?",
          key,
        );
        if (existing) return existing;
        const account = await one(
          "INSERT INTO orbita.account(login,name,gender,created) VALUES(?,?,?,?) RETURNING id",
          key,
          name,
          gender,
          Date.now(),
        );
        await run(
          "INSERT INTO orbita.onboarding(uid,birthday) VALUES(?,?)",
          account.id,
          birth,
        );
        await run(
          "INSERT INTO orbita.profile_data(uid,photo,inviter) VALUES(?,?,?)",
          account.id,
          photoURL(profile.photo),
          inviter &&
            inviter !== account.id &&
            (await one("SELECT id FROM orbita.account WHERE id=?", inviter))
            ? inviter
            : null,
        );
        await credit(account.id, 1000, "Регистрация", "initial");
        return account;
      }),
    );
  }
  if (profile && String(profile.id) === user && photoURL(profile.photo))
    await run(
      "INSERT INTO orbita.profile_data(uid,photo) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET photo=excluded.photo WHERE profile_data.photo IS NULL OR profile_data.photo<>''",
      a.id,
      photoURL(profile.photo),
    );
  if (sync) return null;
  const token = secret();
  await run("DELETE FROM orbita.sessions WHERE expires<=?", Date.now());
  await run(
    "INSERT INTO orbita.sessions VALUES(?,?,?)",
    hash(token),
    a.id,
    Date.now() + 7 * 86400000,
  );
  return token;
}
installVkAuth(app, vkSession);
app.get("/api/config", (_, res) =>
  res.json({
    appId: VK_APP_ID,
    vk: true,
  }),
);
app.post(
  "/api/session",
  rateLimit({ windowMs: 60000, limit: 30 }),
  async (req, res) => {
    try {
      check(req.is("application/json"));
      const { mode, launch, profile } = req.body;
      check(mode === "vk");
      const params = new URLSearchParams(clean(launch, 8192));
      const vk = new URLSearchParams();
      for (const [k, v] of params)
        if (k.startsWith("vk_")) {
          check(!vk.has(k));
          vk.append(k, v);
        }
      vk.sort();
      const signature = createHmac("sha256", VK_SECRET)
        .update(vk.toString())
        .digest("base64url");
      const user = vk.get("vk_user_id");
      check(
        eq(signature, params.get("sign") || "") &&
          vk.get("vk_app_id") === VK_APP_ID &&
          /^[1-9]\d*$/.test(user) &&
          Math.abs(Date.now() / 1000 - Number(vk.get("vk_ts"))) < 3600,
        "VK: проверьте параметры запуска и доступ",
      );
      const token = await vkSession(
        user,
        profile,
        req.body.lookup === true,
        Number(/^ref_(\d{1,9})$/.exec(vk.get("vk_ref") || "")?.[1]) || 0,
        req.body.sync === true,
      );
      if (req.body.sync === true) return res.json({ synced: true });
      if (!token) return res.json({ first: true });
      res.set("Cache-Control", "no-store").json({ token });
    } catch (e) {
      res.status(400).json({
        error: /^[А-ЯЁ]|^VK:/.test(e.message) ? e.message : "Вход не выполнен",
      });
    }
  },
);
app.use(["/admin", "/api/admin"], (_, res) => res.sendStatus(403));
app.use(express.static("dist", { index: "index.html", dotfiles: "deny" }));
const server = createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 16384,
  allowRequest: (req, cb) =>
    cb(null, !ORIGIN || !req.headers.origin || req.headers.origin === ORIGIN),
});
const clients = () => [...io.sockets.sockets.values()];
const online = () => new Set(clients().map((c) => c.data.uid));
const people = async () =>
  Object.fromEntries(
    (
      await all(
        "SELECT id,name,gender,city,bio,o.birthday,pref.city_id,account.created,p.color,COALESCE('/api/photo/'||pic,p.photo) AS photo FROM orbita.account LEFT JOIN orbita.profile_data p ON p.uid=id LEFT JOIN orbita.onboarding o ON o.uid=id LEFT JOIN orbita.preferences pref ON pref.uid=id LEFT JOIN orbita.pictures ON pictures.uid=id AND slot=1",
      )
    ).map(({ birthday, city_id, ...a }) => [
      a.id,
      { ...a, age: age(birthday), flag: cityFlag(city_id) },
    ]),
  );
const lobby = await directory({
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
});
await run(
  "CREATE TABLE IF NOT EXISTS orbita.practice_sessions(uid INTEGER PRIMARY KEY, payload TEXT NOT NULL, stamp BIGINT NOT NULL)",
);
await run(
  "DELETE FROM orbita.practice_sessions WHERE stamp < ?",
  Date.now() - 300000,
);
const practices = new Map(
  (await all("SELECT uid,payload FROM orbita.practice_sessions")).map(
    ({ uid, payload }) => [uid, JSON.parse(payload)],
  ),
);
async function checkpoint(id) {
  const room = practices.get(id);
  if (!room) return run("DELETE FROM orbita.practice_sessions WHERE uid=?", id);
  await run(
    "INSERT INTO orbita.practice_sessions(uid,payload,stamp) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET payload=excluded.payload, stamp=excluded.stamp",
    id,
    JSON.stringify(room),
    Date.now(),
  );
}
const roomOf = (id) => practices.get(id) ?? lobby.current(id);
const topics = [
  "Орбита",
  "Млечный путь",
  "Венера",
  "Тёмная сторона Луны",
  "Невесомость",
  "Радиоволна",
  "Созвездие",
  "Сигнал SOS",
  "Затмение",
];
const personalQueries = {
  unreadTopics:
    "SELECT m.topic,count(*) AS total FROM (SELECT 0 AS topic,id,sender FROM orbita.messages WHERE recipient IS NULL UNION ALL SELECT topic,id,sender FROM orbita.topic_messages WHERE topic<=8) m LEFT JOIN orbita.chat_prefs p ON p.topic=m.topic AND p.uid=? WHERE m.sender<>? AND m.id>COALESCE(p.last_read,0) AND NOT EXISTS(SELECT 1 FROM orbita.hidden_posts h WHERE h.topic=m.topic AND h.message_id=m.id) GROUP BY m.topic",
  me: "SELECT id,balance,day,streak,birthday,tutorial,(SELECT sounds FROM orbita.preferences WHERE uid=account.id) AS sounds FROM orbita.account LEFT JOIN orbita.onboarding ON uid=id WHERE id=?",
  offers:
    "SELECT proposer,proposal FROM orbita.relationships WHERE (lo=? OR hi=?) AND proposer IS NOT NULL AND proposer<>?",
  friends: "SELECT * FROM orbita.friends WHERE sender=? OR recipient=?",
  messages:
    "SELECT * FROM (SELECT * FROM orbita.messages WHERE recipient IS NULL AND id NOT IN (SELECT message_id FROM orbita.hidden_posts WHERE topic=0) ORDER BY id DESC LIMIT 50) general UNION ALL SELECT * FROM (SELECT * FROM orbita.messages WHERE (sender=? AND recipient IS NOT NULL) OR recipient=? ORDER BY id DESC LIMIT 200) personal ORDER BY id",
  alerts: "SELECT * FROM orbita.alerts WHERE uid=? ORDER BY id DESC LIMIT 100",
  ledger:
    "SELECT label,amount,stamp FROM orbita.ledger WHERE uid=? ORDER BY id DESC LIMIT 50",
};
// One database round trip per connected account over the Supabase pooler.
const bundle =
  "SELECT " +
  Object.entries(personalQueries)
    .map(
      ([key, q]) =>
        "ARRAY(SELECT row_to_json(t) FROM (" + q + ') t) AS "' + key + '"',
    )
    .join(",");
async function personal(id) {
  if (database === "postgresql") {
    const row = await one(bundle, ...Array(12).fill(id));
    return { ...row, me: row.me[0] };
  }
  const { me, friends, messages, alerts, ledger } = personalQueries;
  return {
    unreadTopics: await all(personalQueries.unreadTopics, id, id),
    me: await one(me, id),
    offers: await all(personalQueries.offers, id, id, id),
    friends: await all(friends, id, id),
    messages: await all(messages, id, id),
    alerts: await all(alerts, id),
    ledger: await all(ledger, id),
  };
}
function snapshot(c, users, present, top, details, feeds, access, visibility) {
  const rights = access(c.data.uid, c.data.review);
  const { admin } = rights;
  const role = admin
    ? { level: admin.level, permissions: admin.permissions, scope: admin.scope }
    : null;
  const key = JSON.stringify(role);
  if (c.data.roleKey !== key) {
    c.data.roleKey = key;
    c.emit("admin.role.updated", role);
  }

  const id = c.data.uid,
    r = roomOf(id),
    { friends } = details;
  if (rights.restrictions.some((p) => p.kind === "ban")) {
    c.emit("state", {
      now: Date.now(),
      me: details.me,
      users: { [id]: users[id] },
      admin: null,
      restrictions: rights.restrictions,
      topics,
      topic: 0,
      alerts: [],
      friends: [],
      messages: [],
      present: [],
      top: [],
      ledger: [],
      waiting: [],
      rooms: [],
      room: null,
      rewards,
    });
    return;
  }
  const hidden = new Set(
    [...visibility]
      .filter(
        ([x, v]) =>
          x !== id &&
          (v === "none" ||
            !friends.some((f) => f.sender === x && f.recipient === id)),
      )
      .map(([x]) => x),
  );
  if (admin) {
    admin.staffOnline = access.staff.filter((x) => present.has(x.uid)).length;
    admin.chats = Object.fromEntries(
      clients()
        .filter(
          (x) =>
            x.data.inChat &&
            !hidden.has(x.data.uid) &&
            (admin.level >= 2 ||
              admin.scope === -1 ||
              admin.scope === x.data.topic),
        )
        .map((x) => [x.data.uid, x.data.topic]),
    );
  }
  if (c.data.card && hidden.has(c.data.card.id)) {
    c.data.card.last = null;
    delete c.data.card.topic;
  }
  c.emit("state", {
    device: c.data.device,
    now: Date.now(),
    users,
    onlineCount: present.size,
    present: [...present].filter((x) => !hidden.has(x)),
    hidden: [...hidden],
    top,
    ...details,
    profile: c.data.card,
    ...rights,
    topics,
    topic: c.data.topic,
    participants: topics.map((_, i) => [
      ...new Set(
        clients()
          .filter(
            (x) =>
              x.data.inChat && x.data.topic === i && !hidden.has(x.data.uid),
          )
          .map((x) => x.data.uid),
      ),
    ]),

    feed: feeds.get(c.data.topic),
    rewards,
    room: r?.practice
      ? {
          ...lobby.room(r, id, r.seats),
          bots: r.bots,
          humanGender: r.humanGender,
        }
      : r
        ? lobby.room(r, id, users)
        : null,
    rooms: lobby.list(id, users, friends),
    waiting: [...rooms.values()]
      .filter((x) => x.phase === "wait" && !x.meta.owner)
      .map((x) => ({ kind: x.kind, count: x.players.length })),
  });
}
let queued = false,
  dirty = false;
function broadcast() {
  if (queued) {
    dirty = true;
    return;
  }
  queued = true;
  setTimeout(async () => {
    try {
      await serial(async () => {
        dirty = false;
        const sockets = clients(),
          present = online();
        await flushPresence(present);
        if (!sockets.length) return;
        const active = [...new Set(sockets.map((c) => c.data.topic))].filter(
          Boolean,
        );
        const [visibility, access, users, top, pairs, channels] =
          await Promise.all([
            all(
              "SELECT uid,presence FROM orbita.preferences WHERE presence<>'all'",
            ).then((rows) => new Map(rows.map((x) => [x.uid, x.presence]))),
            adminState(sockets),
            people(),
            all(
              "SELECT a.id,count(*) AS total FROM orbita.account a JOIN orbita.friends f ON f.sender=a.id JOIN orbita.friends t ON f.recipient=t.sender AND t.recipient=f.sender GROUP BY a.id ORDER BY total DESC,a.id LIMIT 20",
            ),
            Promise.all(
              [...present].map(async (id) => [id, await personal(id)]),
            ),
            Promise.all(
              active.map(async (topic) => [
                topic,
                (
                  await all(
                    "SELECT id,sender,body,stamp,reply_to,is_notice FROM orbita.topic_messages t WHERE topic=? AND NOT EXISTS(SELECT 1 FROM orbita.hidden_posts h WHERE h.topic=t.topic AND h.message_id=t.id) ORDER BY id DESC LIMIT 50",
                    topic,
                  )
                ).reverse(),
              ]),
            ),
          ]);
        await Promise.all(
          sockets.map(async (c) => {
            const to = c.data.visiting;
            c.data.card = to ? await viewProfile(c.data.uid, to) : null;
            if (c.data.card) await decorate(c.data.card, c.data.uid);
            if (c.data.card)
              c.data.card.topic = sockets.find(
                (x) => x.data.uid === to && x.data.inChat,
              )?.data.topic;
          }),
        );
        for (const s of access.staff)
          if (users[s.uid])
            Object.assign(users[s.uid], {
              rank: s.level,
              staffNumber: s.number,
            });
        const states = new Map(pairs),
          feeds = new Map(channels);
        for (const c of sockets)
          if (c.connected)
            snapshot(
              c,
              users,
              present,
              top,
              states.get(c.data.uid),
              feeds,
              access,
              visibility,
            );
      });
    } catch {
      console.error("Snapshot unavailable");
      setTimeout(broadcast, 1500).unref();
    } finally {
      queued = false;
      if (dirty) broadcast();
    }
  }, 35);
}
io.use(async (c, next) => {
  try {
    const token = c.handshake.auth?.token;
    const session =
      typeof token === "string" &&
      (await one(
        "SELECT token,uid,expires FROM orbita.sessions JOIN orbita.account ON uid=id WHERE token=? AND expires>? AND login LIKE 'vk:%'",
        hash(token),
        Date.now(),
      ));
    if (!session) return next(Error("SESSION"));
    c.data = session;
    next();
  } catch {
    next(Error("DATABASE"));
  }
});
const offline = new Map([...practices.keys()].map((id) => [id, Date.now()]));
const exitRoom = lobby.exit;
async function publicMessage(topic, messageId) {
  check(Number.isSafeInteger(messageId) && messageId > 0);
  const original = topic
    ? await one(
        "SELECT sender,body,is_notice FROM orbita.topic_messages WHERE id=? AND topic=?",
        messageId,
        topic,
      )
    : await one(
        "SELECT sender,body,is_notice FROM orbita.messages WHERE id=? AND recipient IS NULL",
        messageId,
      );
  check(original, "Сообщение недоступно");
  return original;
}
async function publicAuthor(topic, messageId) {
  const post = await publicMessage(topic, messageId);
  check(!post.is_notice, "Системное сообщение");
  return post.sender;
}
async function notifyMention(id, to, body, name) {
  const mentioned = await one("SELECT name FROM orbita.account WHERE id=?", to);
  if (
    to !== id &&
    typeof body === "string" &&
    body.startsWith("@" + mentioned.name + " ") &&
    !(await one(
      "SELECT 1 FROM orbita.profile_edges WHERE kind='block' AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))",
      id,
      to,
      to,
      id,
    ))
  )
    await alert(
      to,
      (await one("SELECT name FROM orbita.account WHERE id=?", id)).name +
        " упоминает вас в чате «" +
        name +
        "»",
    );
}
function roomPost(r, key) {
  const post = r.roomChat?.find((m) => m.id === key);
  check(
    Number.isSafeInteger(key) && post && !post.is_notice,
    "Сообщение уже недоступно",
  );
  return post;
}
async function command(c, b) {
  const id = c.data.uid,
    r = roomOf(id),
    now = Date.now(),
    other = b.to;
  check(now < c.data.expires, "Сессия истекла");
  if (b.type === "appeal") return manage(id, { ...b, action: "appeal" }, {});
  if (!["logout", "leave", "seen"].includes(b.type)) {
    const limits = await all(
      "SELECT kind,topic FROM orbita.restrictions WHERE target=? AND expires>?",
      id,
      now,
    );
    check(!limits.some((x) => x.kind === "ban"), "Аккаунт заблокирован");
    if (b.type === "social" && b.action === "transfer")
      check(!limits.some((x) => x.kind === "coins"), "Переводы запрещены");
    if (
      [
        "join",
        "watch",
        "rent",
        "sit",
        "practice",
        "reviewArrows",
        "switchTable",
      ].includes(b.type)
    ) {
      const kind = ["sit", "reviewArrows", "switchTable"].includes(b.type)
        ? r?.kind
        : b.kind;
      const bit =
        kind === "bottle"
          ? 1
          : kind === "arrows"
            ? 2
            : kind === "mafia"
              ? 4
              : 0;
      check(
        !limits.some((x) => x.kind === "game" && x.topic & bit),
        "Вход в игру запрещён",
      );
    }
    if (b.type === "roomChat")
      check(
        !limits.some(
          (x) =>
            x.kind === "mute" &&
            (x.topic === -1 || x.topic === -1 - r?.meta.number),
        ),
        "Отправка сообщений ограничена",
      );
    if (b.type === "message" && other == null)
      check(
        !limits.some(
          (x) =>
            x.kind === "mute" && (x.topic === -1 || x.topic === c.data.topic),
        ),
        "Отправка сообщений ограничена",
      );
  }
  if (b.type === "olderAudit") return olderAudit(id, b);
  if (b.type === "review") {
    check(Number.isSafeInteger(b.target) && b.target >= 0);
    if (b.target)
      check(
        await one(
          "SELECT uid FROM orbita.staff WHERE uid=? AND suspended<=?",
          id,
          now,
        ),
        "Нет полномочий",
      );
    c.data.review = b.target;
    return;
  }
  if (b.type === "location") {
    const to = b.visiting;
    check(
      !to ||
        (Number.isSafeInteger(to) &&
          (await one("SELECT id FROM orbita.account WHERE id=?", to))),
    );
    c.data.visiting = to || 0;
    c.data.inChat = b.chat === true;
    return;
  }
  if (b.type === "settings" && b.field !== undefined) return configure(id, b);
  if (b.type === "invite" || (b.type === "message" && other != null)) {
    check(Number.isSafeInteger(other));
    await guardInteraction(id, other);
    await permission(id, other, b.type === "invite" ? "invites" : "messages");
  }
  if (b.type === "social") {
    const result = await interact(id, b, { alert, credit });
    if (
      b.action === "block" &&
      r?.kind === "arrows" &&
      r.phase === "wait" &&
      r.players.includes(b.to)
    )
      await exitRoom(r, id, now);
    return result;
  }
  if (b.type === "gift" || b.type === "friend") {
    check(Number.isSafeInteger(other));
    await guardInteraction(id, other);
  }
  if (b.type === "admin") {
    check(b.action !== "appeal");
    return manage(id, b, { alert, publicMessage, topics });
  }

  if (
    ["friend", "remove", "gift", "read"].includes(b.type) ||
    (b.type === "message" && other != null)
  )
    check(
      Number.isSafeInteger(other) &&
        other !== id &&
        (await one("SELECT id FROM orbita.account WHERE id=?", other)),
    );
  const sender = ["claim", "friend", "gift"].includes(b.type)
    ? await one("SELECT name,day,streak FROM orbita.account WHERE id=?", id)
    : null;
  switch (b.type) {
    case "learned":
      await run("UPDATE orbita.onboarding SET tutorial=0 WHERE uid=?", id);
      break;
    case "logout":
      await run("DELETE FROM orbita.sessions WHERE token=?", c.data.token);
      for (const x of clients())
        if (x.data.token === c.data.token) {
          x.emit("session.end");
          x.disconnect();
        }
      return;
    case "profile":
      return saveOwner(id, b);
    case "claim":
      await tx(async () => {
        const d = day();
        check(sender.day < d, "Бонус уже получен");
        const i = sender.day === d - 1 ? sender.streak % 7 : 0;
        await credit(id, rewards[i], "Ежедневный бонус", "daily:" + d);
        await run(
          "UPDATE orbita.account SET day=?,streak=? WHERE id=?",
          d,
          i + 1,
          id,
        );
      });
      break;
    case "gift": {
      check(
        Number.isInteger(b.item) &&
          prices[b.item] &&
          typeof b.key === "string" &&
          b.key.length === 36,
      );
      check(
        !r ||
          r.kind !== "mafia" ||
          ["wait", "end"].includes(r.phase) ||
          (["day", "tie"].includes(r.phase) && alivePair(r, id, other)),
        "Подарки сейчас недоступны",
      );
      await tx(async () => {
        await credit(
          id,
          -prices[b.item],
          gifts[b.item] + " → " + other,
          "gift:" + b.key,
        );
        await alert(other, sender.name + " · " + gifts[b.item]);
        await run(
          "INSERT INTO orbita.messages(sender,recipient,body,stamp) VALUES(?,?,?,?)",
          id,
          other,
          gifts[b.item],
          now,
        );
      });
      break;
    }
    case "chatPref": {
      check(Number.isInteger(b.topic) && !!topics[b.topic]);
      check(
        b.field === "last_read" && c.data.inChat && b.topic === c.data.topic,
      );
      await publicMessage(b.topic, b.value);
      await run(
        "INSERT INTO orbita.chat_prefs(uid,topic,last_read) VALUES(?,?,?) ON CONFLICT(uid,topic) DO UPDATE SET last_read=excluded.last_read WHERE chat_prefs.last_read<excluded.last_read",
        id,
        b.topic,
        b.value,
      );
      break;
    }
    case "topic":
      check(
        Number.isInteger(b.topic) && b.topic >= 0 && b.topic < topics.length,
      );
      c.data.topic = b.topic;
      break;
    case "report": {
      check(
        ["Флуд", "Неадекватное поведение", "Реклама", "Интим"].includes(
          b.reason,
        ),
        "Выберите причину жалобы",
      );
      check(b.topic === c.data.topic);
      const author = await publicAuthor(b.topic, b.messageId);
      check(author !== id);
      await run(
        "INSERT INTO orbita.chat_reports(reporter,topic,message_id,stamp,reason) VALUES(?,?,?,?,?) ON CONFLICT(reporter,topic,message_id) DO UPDATE SET reason=excluded.reason,stamp=excluded.stamp",
        id,
        b.topic,
        b.messageId,
        now,
        b.reason,
      );
      await reportCase(id, b, author, now);
      break;
    }
    case "message": {
      let target = null;
      if (other == null) {
        check(
          (b.topic ?? 0) === c.data.topic,
          "Чат изменился. Повторите отправку.",
        );
        target =
          b.replyId == null
            ? null
            : await publicAuthor(c.data.topic, b.replyId);
        if (b.mentionId != null) {
          const to = await publicAuthor(c.data.topic, b.mentionId);
          await notifyMention(id, to, b.body, topics[c.data.topic]);
        }
        if (c.data.topic) {
          await run(
            "INSERT INTO orbita.topic_messages(topic,sender,body,stamp,reply_to) VALUES(?,?,?,?,?)",
            c.data.topic,
            id,
            clean(b.body, 500),
            now,
            target,
          );
          break;
        }
      }
      await run(
        "INSERT INTO orbita.messages(sender,recipient,body,stamp,reply_to) VALUES(?,?,?,?,?)",
        id,
        other ?? null,
        clean(b.body, 500),
        now,
        target,
      );
      break;
    }
    case "read":
      await run(
        "UPDATE orbita.messages SET seen=1 WHERE recipient=? AND sender=?",
        id,
        other,
      );
      break;
    case "muteSeen":
      check(typeof b.key === "string" && b.key.length <= 64);
      await run(
        "UPDATE orbita.restrictions SET notice_seen=1 WHERE id=? AND target=? AND kind='mute'",
        b.key,
        id,
      );
      break;
    case "seen":
      await run(
        "UPDATE orbita.alerts SET seen=1 WHERE uid=? AND (?=0 OR id=?)",
        id,
        b.id,
        b.id,
      );
      break;
    case "friend":
      if (
        (
          await run(
            "INSERT INTO orbita.friends VALUES(?,?) ON CONFLICT DO NOTHING",
            id,
            other,
          )
        ).changes
      )
        await alert(
          other,
          (await one(
            "SELECT 1 FROM orbita.friends WHERE sender=? AND recipient=?",
            other,
            id,
          ))
            ? "Взаимная дружба · " + sender.name
            : sender.name + " · добавил(а) вас в друзья",
        );
      break;
    case "remove":
      await run(
        "DELETE FROM orbita.friends WHERE sender=? AND recipient=?",
        id,
        other,
      );
      break;
    case "roomAction": {
      check(["mafia", "bottle"].includes(r?.kind) && r.id === b.room);
      const key = (channel(r, id) || "room") + "Chat";
      const active = { roomChat: r[key] ?? [] };
      if (r.kind === "mafia")
        check(b.channel === channel(r, id), "Канал изменился");
      const topic = -1 - r.meta.number;
      const name =
        (r.kind === "mafia" ? "Мафия №" : "Бутылочка №") + r.meta.number;
      if (b.action === "report") {
        const post = roomPost(active, b.messageId);
        check(
          post.sender !== id &&
            ["Флуд", "Неадекватное поведение", "Реклама", "Интим"].includes(
              b.reason,
            ),
        );
        await reportCase(
          id,
          { topic, messageId: post.id, reason: b.reason },
          post.sender,
          now,
        );
        break;
      }
      check(b.action === "hide" || b.action === "mute");
      if (b.action === "mute")
        check(
          !r.practice &&
            r.players.includes(b.target) &&
            !r.left.includes(b.target),
        );
      await manage(
        id,
        {
          action: b.action,
          topic,
          target: b.target,
          reason: b.reason,
          minutes: b.minutes,
          messageId: b.messageId,
        },
        {
          alert,
          room: active,
          topics: { [topic]: name },
          publicMessage: () => roomPost(active, b.messageId),
        },
      );
      r[key] = active.roomChat;
      if (!r.practice) await save(r);
      break;
    }
    case "roomChat": {
      check(
        ["mafia", "bottle"].includes(r?.kind) &&
          r.id === b.room &&
          r.players.includes(id) &&
          !r.left.includes(id),
        "Чат доступен участникам стола",
      );
      const ch = channel(r, id);
      check(
        ch && (r.kind !== "mafia" || ch === b.channel),
        "Сейчас этот канал недоступен",
      );
      const key = ch + "Chat";
      const active = { roomChat: r[key] ?? [] };
      const body = clean(b.body, 180);
      const reply_to =
        b.replyId == null ? null : roomPost(active, b.replyId).sender;
      if (b.mentionId != null)
        await notifyMention(
          id,
          roomPost(active, b.mentionId).sender,
          body,
          (r.kind === "mafia" ? "Мафия №" : "Бутылочка №") + r.meta.number,
        );
      const line = {
        id: Math.max(
          now,
          (r.lastMessage ?? 0) + 1,
          (active.roomChat.at(-1)?.id ?? 0) + 1,
        ),
        sender: id,
        body,
        stamp: now,
        reply_to,
      };
      r.lastMessage = line.id;
      r[key] = [...active.roomChat, line].slice(r.kind === "mafia" ? -40 : -4);
      if (!r.practice) await save(r);
      break;
    }
    case "reviewArrows": {
      check(r?.kind === "arrows" && !r.practice && r.id === b.room);
      if (r.phase === "wait" && r.previous?.[id]) {
        const prev = r.previous[id];
        await exitRoom(r, id, now);
        await pauseArrows(id, r, prev, now);
      } else if (r.phase === "paused") {
        await drop(r);
        await lobby.handle(
          id,
          { kind: "arrows", type: "join" },
          now,
          r.previous[id],
        );
      } else {
        check(r.tracks?.[id]);
        r.tracks[id].review = !!b.review;
        await save(r);
      }
      break;
    }
    case "practice": {
      check(!r, "Сначала выйдите из игры");
      check(["mafia", "bottle", "arrows"].includes(b.kind));
      const { gender } = await one(
        "SELECT gender FROM orbita.account WHERE id=?",
        id,
      );
      practices.set(id, practiceGame(b.kind, id, gender, now));
      break;
    }
    case "switchTable":
    case "join":
    case "watch":
    case "rent":
    case "renew":
    case "settings":
    case "close":
    case "invite":
    case "ban":
    case "sit":
      check(!r?.practice, "Сначала выйдите из игры с ботами");
      if (
        ["join", "rent", "sit", "switchTable"].includes(b.type) &&
        (r?.kind || b.kind) !== "mafia"
      )
        check(
          (await one("SELECT gender FROM orbita.account WHERE id=?", id))
            .gender,
          "Для этой игры нужен пол в профиле VK",
        );
      await lobby.handle(id, b, now);
      break;
    case "leave":
      // A delayed cancel must never eject someone from a match that just started.
      if (
        b.queueId !== undefined &&
        (r?.kind !== "arrows" || r.phase !== "wait" || r.id !== b.queueId)
      )
        return;
      check(r);
      if (r.practice) practices.delete(id);
      else await exitRoom(r, id, now);
      break;
    case "play":
      check(r && !r.spectators.includes(id));
      if (r.practice) {
        play(r, id, b, now, r.seats);
        break;
      }
      play(r, id, b, now, await people());
      await save(r);
      break;
    default:
      check(false);
  }
}
function alivePair(r, a, b) {
  return [a, b].every((x) => r.players.includes(x) && !r.dead.includes(x));
}
io.on("connection", (c) => {
  startPresence(c.data.uid);
  // Per-connection UI hint only. Never use for permissions.
  const device = c.handshake.auth?.device;
  c.data.device =
    device === "mobile" || device === "desktop" ? device : "unknown";
  const topic = c.handshake.auth?.topic;
  c.data.topic =
    Number.isInteger(topic) && topic >= 0 && topic < topics.length ? topic : 0;
  offline.delete(c.data.uid);
  let window = 0,
    count = 0;
  c.on("command", async (b, ack) => {
    try {
      if (Date.now() > window) {
        window = Date.now() + 5000;
        count = 0;
      }
      check(++count <= 30, "Слишком много действий");
      const result = await serial(async () => {
        const uid = c.data.uid;
        if (b.type !== "practice" && !practices.has(uid))
          return transaction(() => command(c, b));
        const previous = structuredClone(practices.get(uid));
        try {
          return await transaction(async () => {
            const result = await command(c, b);
            if (
              [
                "practice",
                "play",
                "leave",
                "roomChat",
                "roomAction",
                "review",
              ].includes(b.type)
            )
              await checkpoint(uid);
            return result;
          });
        } catch (e) {
          if (previous) practices.set(uid, previous);
          else practices.delete(uid);
          throw e;
        }
      });
      if (b.type === "olderAudit") {
        if (typeof ack === "function") ack({ ok: true, rows: result });
        return;
      }
      broadcast();
      if (typeof ack === "function") ack({ ok: true });
    } catch (e) {
      if (typeof ack === "function")
        ack({
          error: /^[А-ЯЁ]/.test(e.message)
            ? e.message
            : "Операция не выполнена",
        });
    }
  });
  c.on("disconnect", () => {
    if (!online().has(c.data.uid)) offline.set(c.data.uid, Date.now());
    broadcast();
  });
  broadcast();
});
setInterval(() => {
  if (clients().length) broadcast();
}, 15000).unref();
let prior = day();
async function transaction(f) {
  const before = structuredClone(rooms);
  try {
    return await tx(f);
  } catch (e) {
    rooms.clear();
    for (const [id, r] of before) rooms.set(id, r);
    throw e;
  }
}
let ticking = false;
setInterval(async () => {
  if (ticking) return;
  ticking = true;
  try {
    await serial(tick);
  } catch {
    console.error("Game clock storage failure");
  } finally {
    ticking = false;
  }
}, 200).unref();
async function pauseArrows(id, r, prev, t) {
  await save({
    ...create("arrows", t),
    meta: r.meta,
    players: [id],
    spectators: [],
    phase: "paused",
    previous: { [id]: prev },
  });
}
async function finishArrows(r, t, present) {
  const prev = { players: r.players, selected: r.selected, dead: r.dead };
  for (const id of r.players) {
    const a = r.tracks[id];
    if (a.phase !== "finished" || r.left.includes(id) || a.released) continue;
    a.released = true;
    r.left.push(id);
    if (!present.has(id) || !r.selected[id]) continue;
    const person = await one(
      "SELECT gender,birthday FROM orbita.account LEFT JOIN orbita.onboarding ON uid=id WHERE id=?",
      id,
    );
    if (!person?.gender || (age(person.birthday) ?? 18) < 18) continue;
    const limits = await all(
      "SELECT kind,topic FROM orbita.restrictions WHERE target=? AND expires>?",
      id,
      t,
    );
    if (
      limits.some((x) => x.kind === "ban" || (x.kind === "game" && x.topic & 2))
    )
      continue;
    if (a.review) await pauseArrows(id, r, prev, t);
    else await lobby.handle(id, { type: "join", kind: "arrows" }, t, prev);
  }
  if (r.players.every((x) => r.left.includes(x))) await drop(r);
  else await save(r);
}
async function tick() {
  const now = Date.now(),
    present = online();
  if (prior !== day()) {
    prior = day();
    broadcast();
  }
  for (const c of clients())
    if (c.data.expires <= now) {
      c.emit("session.end");
      c.disconnect();
    }
  for (const [id, r] of practices) {
    if (!present.has(id)) {
      if (now - (offline.get(id) ?? now) > 60000) {
        await run("DELETE FROM orbita.practice_sessions WHERE uid=?", id);
        practices.delete(id);
      }
      continue;
    }
    if (r.phase === "end" && now >= r.until) {
      if (r.kind === "mafia" && r.rematch?.includes(id))
        practices.set(id, practiceGame("mafia", id, r.humanGender, now));
      else if (r.kind === "arrows" && r.selected[id])
        practices.set(id, practiceGame("arrows", id, r.humanGender, now));
      else practices.delete(id);
    } else if (!tickPractice(r, now)) continue;
    await checkpoint(id);
    broadcast();
  }
  const due = [...rooms.values()].filter((r) => {
    let changed =
      !!(r.until && now >= r.until) ||
      !!(
        r.meta.until &&
        now >= r.meta.until &&
        ["wait", "ready", "end"].includes(r.phase)
      );
    for (const id of [...r.players, ...r.spectators])
      if (!present.has(id) && !r.left.includes(id)) {
        if (!offline.has(id)) offline.set(id, now);
        if (now - offline.get(id) > 60000) changed = true;
      }
    return changed;
  });
  if (!due.length) return;
  await transaction(async () => {
    for (const r of due) {
      if (
        r.meta.until &&
        now >= r.meta.until &&
        (r.kind === "bottle"
          ? ["wait", "ready", "end"]
          : ["wait", "end"]
        ).includes(r.phase)
      ) {
        await drop(r);
        broadcast();
        continue;
      }
      for (const id of [...r.players, ...r.spectators])
        if (!present.has(id) && !r.left.includes(id)) {
          if (!offline.has(id)) offline.set(id, now);
          if (now - offline.get(id) > 60000) {
            await exitRoom(r, id, now);
            broadcast();
          }
        }
      if (rooms.get(r.id) !== r || !r.until || now < r.until) continue;
      if (r.phase === "end") {
        if (r.kind === "arrows") await drop(r);
        else await lobby.reset(r, now);
      } else {
        progress(r, now, await people());
        if (r.phase === "rating") await finishArrows(r, now, present);
        else await save(r);
      }
      broadcast();
    }
  });
}
server.listen(Number(PORT), HOST, () =>
  console.log("ORBITA listening on " + HOST + ":" + server.address().port),
);

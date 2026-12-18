import { directory } from "./lobbies.mjs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  createHash,
  createHmac,
  timingSafeEqual,
  scrypt,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync } from "node:fs";
import {
  create,
  join,
  play,
  leave,
  progress,
  view,
  channel,
} from "./games.mjs";
import { gifts, prices } from "../gifts.ts";
const {
  PORT = "3000",
  HOST = process.env.RENDER ? "0.0.0.0" : "127.0.0.1",
  DATA_DIR = "data",
  INVITE_CODE = "",
  VK_APP_ID = "",
  VK_SECRET = "",
  ORIGIN = "",
  VK_USERS = "",
} = process.env;
if (INVITE_CODE && INVITE_CODE.length < 16)
  throw Error("INVITE_CODE: минимум 16 символов");
if (!INVITE_CODE && !(VK_APP_ID && VK_SECRET && VK_USERS))
  throw Error("Задайте INVITE_CODE или параметры VK в .env");
mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DATA_DIR + "/orbita.sqlite");
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS account(id INTEGER PRIMARY KEY AUTOINCREMENT,login TEXT UNIQUE NOT NULL,hash TEXT,salt TEXT,name TEXT NOT NULL,gender TEXT NOT NULL,city TEXT DEFAULT '',bio TEXT DEFAULT '',created INTEGER,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),day INTEGER DEFAULT 0,streak INTEGER DEFAULT 0);
-- Registration numbers stay attached to their original identity.
CREATE TRIGGER IF NOT EXISTS account_identity_fixed BEFORE UPDATE ON account
WHEN NEW.id IS NOT OLD.id OR NEW.login IS NOT OLD.login
BEGIN SELECT RAISE(ABORT,'account identity is permanent'); END;
CREATE TRIGGER IF NOT EXISTS account_no_delete BEFORE DELETE ON account
BEGIN SELECT RAISE(ABORT,'account ID cannot be deleted'); END;
-- REPLACE can implicitly delete a row without firing DELETE triggers.
CREATE TRIGGER IF NOT EXISTS account_no_replace BEFORE INSERT ON account
WHEN EXISTS(SELECT 1 FROM account WHERE id=NEW.id OR login=NEW.login)
BEGIN SELECT RAISE(ABORT,'account identity already exists'); END;
CREATE TRIGGER IF NOT EXISTS account_sequence AFTER INSERT ON account
WHEN NEW.id <> (SELECT MAX(id) FROM account)
  OR NEW.id <> COALESCE((SELECT MAX(id) FROM account WHERE id < NEW.id),0)+1
BEGIN SELECT RAISE(ABORT,'expected next account ID'); END;
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER REFERENCES account,expires INTEGER);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES account,amount INTEGER,label TEXT,stamp INTEGER,operation TEXT,UNIQUE(uid,operation));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,sender INTEGER REFERENCES account,recipient INTEGER REFERENCES account,body TEXT,stamp INTEGER,seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS inbox ON messages(recipient,sender,id);
CREATE TABLE IF NOT EXISTS friends(sender INTEGER REFERENCES account,recipient INTEGER REFERENCES account,PRIMARY KEY(sender,recipient));
CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES account,body TEXT,stamp INTEGER,seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,body TEXT);`);
const one = (q, ...args) => db.prepare(q).get(...args),
  all = (q, ...args) => db.prepare(q).all(...args),
  run = (q, ...args) => db.prepare(q).run(...args);
function tx(f) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const v = f();
    db.exec("COMMIT");
    return v;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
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
const pwd = async (s, salt) =>
  (await promisify(scrypt)(s, salt, 64)).toString("hex");
function credit(uid, amount, label, operation) {
  run(
    "INSERT INTO ledger(uid,amount,label,stamp,operation) VALUES(?,?,?,?,?)",
    uid,
    amount,
    label,
    Date.now(),
    operation,
  );
  check(
    run(
      "UPDATE account SET balance=balance+? WHERE id=? AND balance+?>=0",
      amount,
      uid,
      amount,
    ).changes,
    "Недостаточно OC",
  );
}
const alert = (id, body) =>
  run("INSERT INTO alerts(uid,body,stamp) VALUES(?,?,?)", id, body, Date.now());
const rooms = new Map(
  all("SELECT body FROM games").map((x) => {
    const r = JSON.parse(x.body);
    return [r.id, r];
  }),
);
const save = (r) => {
  run("INSERT OR REPLACE INTO games VALUES(?,?)", r.id, JSON.stringify(r));
  rooms.set(r.id, r);
};
const drop = (r) => {
  run("DELETE FROM games WHERE id=?", r.id);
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
    "default-src 'self'; connect-src 'self' wss:; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
  );
  next();
});
app.use(express.json({ limit: "12kb" }));
app.get("/health", (_, res) =>
  res.json({ ok: one("SELECT 1 ok").ok === 1, release: "rooms-1" }),
);
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store");
  if (process.env.MAINTENANCE === "1")
    return res
      .status(503)
      .json({ maintenance: true, error: "Технические работы" });
  next();
});
app.get("/api/config", (_, res) =>
  res.json({
    browser: !!INVITE_CODE,
    vk: !!(VK_APP_ID && VK_SECRET && VK_USERS),
  }),
);
app.post(
  "/api/session",
  rateLimit({ windowMs: 60000, limit: 30 }),
  async (req, res) => {
    try {
      check(req.is("application/json"));
      const { mode, login, password, invite, name, gender, adult, launch } =
        req.body;
      let key,
        a,
        h = null,
        salt = null;
      if (mode === "vk") {
        check(VK_APP_ID && VK_SECRET && VK_USERS);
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
            Math.abs(Date.now() / 1000 - Number(vk.get("vk_ts"))) < 3600 &&
            VK_USERS.split(",")
              .map((x) => x.trim())
              .includes(user),
          "VK: проверьте параметры запуска и доступ",
        );
        key = "vk:" + user;
        a = one("SELECT * FROM account WHERE login=?", key);
        if (!a && req.body.lookup === true) return res.json({ first: true });
      } else {
        check(INVITE_CODE && ["register", "login"].includes(mode));
        key = "web:" + clean(login, 32, 3).toLowerCase();
        check(
          /^web:[a-z0-9_.-]+$/.test(key),
          "Логин: латиница, цифры, точка, дефис или подчёркивание",
        );
        check(
          typeof password === "string" &&
            password.length >= 10 &&
            password.length <= 128,
          "Пароль от 10 до 128 символов",
        );
        a = one("SELECT * FROM account WHERE login=?", key);
        if (mode === "login") {
          const candidate = await pwd(password, a?.salt || secret());
          check(a && eq(a.hash, candidate), "Неверный логин или пароль");
        } else {
          check(
            typeof invite === "string" && eq(invite, INVITE_CODE) && !a,
            "Неверное приглашение или логин занят",
          );
          salt = secret();
          h = await pwd(password, salt);
        }
      }
      if (!a) {
        check(
          adult === true && ["m", "f"].includes(gender),
          "Подтвердите возраст 18+ и выберите сторону",
        );
        const id = tx(() => {
          const uid = Number(
            run(
              "INSERT INTO account(login,hash,salt,name,gender,created) VALUES(?,?,?,?,?,?)",
              key,
              h,
              salt,
              clean(name, 24),
              gender,
              Date.now(),
            ).lastInsertRowid,
          );
          credit(uid, 1000, "Регистрация", "initial");
          return uid;
        });
        a = { id };
      }
      const token = secret();
      run("DELETE FROM sessions WHERE expires<=?", Date.now());
      run(
        "INSERT INTO sessions VALUES(?,?,?)",
        hash(token),
        a.id,
        Date.now() + 7 * 86400000,
      );
      res.set("Cache-Control", "no-store").json({ token });
    } catch (e) {
      res.status(400).json({
        error: /^[А-ЯЁ]|^VK:/.test(e.message) ? e.message : "Вход не выполнен",
      });
    }
  },
);
app.use(express.static("dist", { index: "index.html", dotfiles: "deny" }));
const server = createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 16384,
  allowRequest: (req, cb) =>
    cb(null, !ORIGIN || !req.headers.origin || req.headers.origin === ORIGIN),
});
const clients = () => [...io.sockets.sockets.values()];
const online = () => new Set(clients().map((c) => c.data.uid));
const people = () =>
  Object.fromEntries(
    all("SELECT id,name,gender,city,bio,created FROM account").map((a) => [
      a.id,
      a,
    ]),
  );
const lobby = directory({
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
});
const roomOf = lobby.current;
function snapshot(c, users, present) {
  const id = c.data.uid,
    r = roomOf(id);
  const me = one("SELECT id,balance,day,streak FROM account WHERE id=?", id);
  const friends = all(
    "SELECT * FROM friends WHERE sender=? OR recipient=?",
    id,
    id,
  );
  const top = all(
    "SELECT a.id,count(*) AS total FROM account a JOIN friends f ON f.sender=a.id JOIN friends t ON f.recipient=t.sender AND t.recipient=f.sender GROUP BY a.id ORDER BY total DESC,a.id LIMIT 20",
  );
  const messages = all(
    "SELECT * FROM (SELECT * FROM messages WHERE recipient IS NULL ORDER BY id DESC LIMIT 50) UNION ALL SELECT * FROM (SELECT * FROM messages WHERE (sender=? AND recipient IS NOT NULL) OR recipient=? ORDER BY id DESC LIMIT 200) ORDER BY id",
    id,
    id,
  );
  c.emit("state", {
    now: Date.now(),
    me,
    users,
    present: [...present],
    messages,
    friends,
    top,
    alerts: all(
      "SELECT * FROM alerts WHERE uid=? ORDER BY id DESC LIMIT 100",
      id,
    ),
    ledger: all(
      "SELECT label,amount,stamp FROM ledger WHERE uid=? ORDER BY id DESC LIMIT 50",
      id,
    ),
    rewards,
    room: r ? lobby.room(r, id, users) : null,
    rooms: lobby.list(id, users),
    waiting: [...rooms.values()]
      .filter((x) => x.phase === "wait" && !x.meta.owner)
      .map((x) => ({ kind: x.kind, count: x.players.length })),
  });
}
let queued = false;
function broadcast() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    const users = people(),
      present = online();
    for (const c of clients()) snapshot(c, users, present);
  }, 35);
}
io.use((c, next) => {
  const token = c.handshake.auth?.token;
  const session =
    typeof token === "string" &&
    one(
      "SELECT * FROM sessions WHERE token=? AND expires>?",
      hash(token),
      Date.now(),
    );
  if (!session) return next(Error("SESSION"));
  c.data = session;
  next();
});
const offline = new Map();
const exitRoom = lobby.exit;
function command(c, b) {
  const id = c.data.uid,
    r = roomOf(id),
    now = Date.now(),
    other = b.to;
  check(now < c.data.expires, "Сессия истекла");
  if (
    ["friend", "remove", "gift", "read"].includes(b.type) ||
    (b.type === "message" && other != null)
  )
    check(
      Number.isSafeInteger(other) &&
        other !== id &&
        one("SELECT id FROM account WHERE id=?", other),
    );
  const sender = one("SELECT * FROM account WHERE id=?", id);
  switch (b.type) {
    case "logout":
      run("DELETE FROM sessions WHERE token=?", c.data.token);
      for (const x of clients())
        if (x.data.token === c.data.token) x.disconnect();
      return;
    case "profile":
      run(
        "UPDATE account SET name=?,city=?,bio=? WHERE id=?",
        clean(b.name, 24),
        clean(b.city, 48, 0),
        clean(b.bio, 300, 0),
        id,
      );
      break;
    case "claim":
      tx(() => {
        const d = day();
        check(sender.day < d, "Бонус уже получен");
        const i = sender.day === d - 1 ? sender.streak % 7 : 0;
        credit(id, rewards[i], "Ежедневный бонус", "daily:" + d);
        run("UPDATE account SET day=?,streak=? WHERE id=?", d, i + 1, id);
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
      tx(() => {
        credit(
          id,
          -prices[b.item],
          gifts[b.item] + " → " + other,
          "gift:" + b.key,
        );
        alert(other, sender.name + " · " + gifts[b.item]);
        run(
          "INSERT INTO messages(sender,recipient,body,stamp) VALUES(?,?,?,?)",
          id,
          other,
          gifts[b.item],
          now,
        );
      });
      break;
    }
    case "message":
      run(
        "INSERT INTO messages(sender,recipient,body,stamp) VALUES(?,?,?,?)",
        id,
        other ?? null,
        clean(b.body, 500),
        now,
      );
      break;
    case "read":
      run(
        "UPDATE messages SET seen=1 WHERE recipient=? AND sender=?",
        id,
        other,
      );
      break;
    case "seen":
      run(
        "UPDATE alerts SET seen=1 WHERE uid=? AND (?=0 OR id=?)",
        id,
        b.id,
        b.id,
      );
      break;
    case "friend":
      if (run("INSERT OR IGNORE INTO friends VALUES(?,?)", id, other).changes)
        alert(other, sender.name + " · добавил(а) вас в друзья");
      break;
    case "remove":
      run(
        "DELETE FROM friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)",
        id,
        other,
        other,
        id,
      );
      break;
    case "join":
    case "watch":
    case "rent":
    case "renew":
    case "settings":
    case "close":
    case "invite":
    case "ban":
    case "sit":
      lobby.handle(id, b, now);
      break;
    case "leave":
      check(r);
      exitRoom(r, id, now);
      break;
    case "play":
      check(r && !r.spectators.includes(id));
      play(r, id, b, now, people());
      save(r);
      break;
    case "room": {
      check(
        r && (r.spectators.includes(id) || channel(r, id)),
        "Сейчас чат закрыт",
      );
      r.log.push({
        sender: id,
        body: clean(b.body, 300),
        channel: r.spectators.includes(id) ? "spectator" : channel(r, id),
        stamp: now,
      });
      r.log = r.log.slice(-120);
      save(r);
      break;
    }
    default:
      check(false);
  }
  broadcast();
}
function alivePair(r, a, b) {
  return [a, b].every((x) => r.players.includes(x) && !r.dead.includes(x));
}
io.on("connection", (c) => {
  offline.delete(c.data.uid);
  let window = 0,
    count = 0;
  c.on("command", (b, ack) => {
    try {
      if (Date.now() > window) {
        window = Date.now() + 5000;
        count = 0;
      }
      check(++count <= 30, "Слишком много действий");
      command(c, b);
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
let prior = day();
setInterval(() => {
  const now = Date.now(),
    present = online();
  if (prior !== day()) {
    prior = day();
    broadcast();
  }
  for (const c of clients()) if (c.data.expires <= now) c.disconnect();
  for (const r of [...rooms.values()]) {
    if (
      r.meta.until &&
      now >= r.meta.until &&
      (r.kind === "bottle"
        ? ["wait", "ready", "end"]
        : ["wait", "end"]
      ).includes(r.phase)
    ) {
      drop(r);
      broadcast();
      continue;
    }
    for (const id of [...r.players, ...r.spectators])
      if (!present.has(id) && !r.left.includes(id)) {
        if (!offline.has(id)) offline.set(id, now);
        if (now - offline.get(id) > 60000) {
          exitRoom(r, id, now);
          broadcast();
        }
      }
    if (rooms.get(r.id) !== r || !r.until || now < r.until) continue;
    if (r.phase === "end") {
      if (r.kind !== "arrows") {
        lobby.reset(r, now);
        broadcast();
        continue;
      }
      drop(r);
      if (r.kind === "arrows") {
        const u = people(),
          next = { ...create(r.kind, now), meta: r.meta, spectators: [] };
        for (const id of r.players)
          if (
            !r.left.includes(id) &&
            present.has(id) &&
            (r.kind === "mafia" || !r.dead.includes(id))
          )
            join(next, id, u, now);
        if (next.players.length) save(next);
      }
    } else {
      progress(r, now, people());
      save(r);
    }
    broadcast();
  }
}, 200).unref();
server.listen(Number(PORT), HOST, () =>
  console.log("ORBITA listening on " + HOST + ":" + server.address().port),
);

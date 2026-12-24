import pg from "pg";
const testURL = process.env.TEST_POSTGRES_URL || "";
if (testURL) {
  const url = new URL(testURL);
  assert(
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
      /^\/orbita_test_\w+$/.test(url.pathname) &&
      !url.search,
    "Use an empty local orbita_test_* database",
  );
  const client = new pg.Client({ connectionString: testURL });
  await client.connect();
  try {
    assert.equal(
      (await client.query("SELECT to_regnamespace('orbita') AS existing"))
        .rows[0].existing,
      null,
      "Expected empty test DB",
    );
  } finally {
    await client.end();
  }
}
import { DatabaseSync } from "node:sqlite";
import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes, createHmac } from "node:crypto";
import { io } from "socket.io-client";
import { mkdtempSync, rmSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { create, join, play, progress, view } from "./games.mjs";
const root = mkdtempSync("data-test-"),
  invite = randomBytes(24).toString("hex"),
  secret = randomBytes(32).toString("hex");
let server, url, browser;
const clients = [];
async function start() {
  server = spawn(process.execPath, ["server/index.mjs"], {
    env: {
      ...process.env,
      DATABASE_URL: testURL,
      PORT: "0",
      HOST: "127.0.0.1",
      INVITE_CODE: invite,
      DATA_DIR: root,
      ORIGIN: "",
      VK_USERS: "123,456",
      VK_SECRET: secret,
      VK_APP_ID: "789",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const line = await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("startup");
    }),
  ]);
  url = "http://127.0.0.1:" + line[0].toString().trim().split(":").pop();
  assert.equal((await fetch(url + "/health")).status, 200);
}
const auth = async (a) =>
  (
    await fetch(url + "/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(a),
    })
  ).json();
async function wait(test) {
  for (let i = 0; i < 120; i++) {
    if (test()) return;
    await delay(50);
  }
  throw Error("Timeout " + test);
}
import { detectDevice } from "../online/device.ts";
const pc = { platform: "Win32", userAgent: "Windows NT", maxTouchPoints: 10 };
assert.equal(detectDevice(null, pc), "desktop");
assert.equal(detectDevice("desktop_web", pc), "desktop");
assert.equal(detectDevice("mobile_iphone", pc), "mobile");
assert.equal(
  detectDevice(null, { ...pc, platform: "MacIntel", maxTouchPoints: 5 }),
  "mobile",
);
assert.equal(
  detectDevice(null, { ...pc, userAgent: "Linux; Android 14" }),
  "mobile",
);
assert.equal(detectDevice(null, { ...pc, userAgent: "iPhone OS" }), "mobile");
async function connect(token, device) {
  const c = io(url, {
    auth: { token, device },
    reconnection: false,
    forceNew: true,
  });
  clients.push(c);
  c.on("state", (s) => (c.s = s));
  await wait(() => c.s);
  return c;
}
const act = async (c, type, b = {}) => {
  const ack = await c.timeout(3000).emitWithAck("command", { type, ...b });
  assert(ack.ok, JSON.stringify(ack));
};
const stop = async () => {
  clients.forEach((x) => x.disconnect());
  if (server && server.exitCode === null) {
    const end = once(server, "exit");
    server.kill();
    await end;
  }
};
try {
  await start();
  const reg = (i) => {
    const id = i + 1000;
    const q =
      "vk_app_id=789&vk_ts=" +
      Math.floor(Date.now() / 1000) +
      "&vk_user_id=" +
      id;
    return {
      mode: "vk",
      launch:
        q +
        "&sign=" +
        createHmac("sha256", secret).update(q).digest("base64url"),
      profile: { id, first_name: "Игрок " + i, sex: i % 2 ? 2 : 1 },
    };
  };
  assert(!(await auth({ mode: "register", invite })).token);
  assert(!(await auth({ ...reg(1), profile: reg(2).profile })).token);
  const query =
    "vk_app_id=789&vk_ts=" + Math.floor(Date.now() / 1000) + "&vk_user_id=123";
  const vk = {
    mode: "vk",
    profile: { id: 123, first_name: "VK", sex: 2, bdate: "1.2.2000" },
    gender: "m",
    adult: true,
    launch:
      query +
      "&sign=" +
      createHmac("sha256", secret).update(query).digest("base64url"),
  };
  assert.deepEqual(
    await auth({ mode: "vk", lookup: true, launch: vk.launch }),
    { first: true },
  );
  const first = await connect((await auth(vk)).token);
  assert.equal(first.s.me.birthday, "1.2.2000");
  assert.equal(first.s.me.tutorial, 1);
  await act(first, "learned");
  await wait(() => !first.s.me.tutorial);
  first.disconnect();
  assert((await auth({ mode: "vk", lookup: true, launch: vk.launch })).token);
  assert(!(await auth({ ...vk, launch: vk.launch + "bad" })).token);
  const tokens = [];
  for (let i = 1; i <= 10; i++) tokens.push((await auth(reg(i))).token);
  const users = await Promise.all(tokens.map((token) => connect(token)));
  const [a, b, c] = users,
    uid = a.s.me.id,
    to = b.s.me.id;
  assert.deepEqual(
    users.map((x) => x.s.me.id),
    [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  );
  await act(a, "profile", {
    id: 999,
    name: "Новый ник",
    city: "Павлодар",
    bio: "",
  });
  await wait(() => a.s.users[uid].name === "Новый ник");
  assert.equal(a.s.me.id, uid);
  const double = await connect(tokens[0]);
  await wait(() => a.s.present.length === 10);
  const claims = await Promise.all(
    [a, double].map((x) => x.emitWithAck("command", { type: "claim" })),
  );
  assert.equal(claims.filter((x) => x.ok).length, 1);
  await act(a, "message", { to, body: "Только двоим" });
  await wait(() => b.s.messages.length === 1);
  assert.equal(c.s.messages.length, 0);
  await act(a, "friend", { to });
  await act(b, "friend", { to: uid });
  const gift = { to, item: 0, key: crypto.randomUUID() };
  await act(a, "gift", gift);
  assert((await a.emitWithAck("command", { type: "gift", ...gift })).error);
  await wait(() => a.s.me.balance === 975);
  const owner = users[4],
    guest = users[5];
  await act(owner, "rent", {
    kind: "mafia",
    hours: 1,
    title: "Полночь",
    mode: "password",
    password: "2222",
    capacity: 6,
    manual: true,
    watch: true,
  });
  await wait(
    () => owner.s.room && guest.s.rooms.some((x) => x.id === owner.s.room.id),
  );
  const entry = { kind: "mafia", room: owner.s.room.id };
  assert.equal(owner.s.me.balance, 900);
  assert(!JSON.stringify(guest.s.rooms).includes("digest"));
  assert(
    (
      await guest.emitWithAck("command", {
        type: "join",
        ...entry,
        password: "1111",
      })
    ).error,
  );
  await act(guest, "watch", { ...entry, password: "2222" });
  await wait(() => guest.s.room?.watching);
  await act(guest, "sit");
  await wait(() => owner.s.room.players.includes(guest.s.me.id));
  const recipient = users[6];
  const invitation = { type: "invite", to: recipient.s.me.id };
  assert((await owner.emitWithAck("command", invitation)).error);
  await act(recipient, "settings", { field: "invites", value: "all" });
  await act(owner, "invite", { to: recipient.s.me.id });
  await wait(() =>
    recipient.s.rooms.some((x) => x.id === entry.room && x.invited),
  );
  await act(recipient, "settings", { field: "invites", value: "none" });
  assert((await owner.emitWithAck("command", invitation)).error);
  await act(recipient, "settings", { field: "invites", value: "friends" });
  await act(owner, "renew", { hours: 1 });
  await wait(() => owner.s.me.balance === 800);
  await act(owner, "close");
  await wait(() => !guest.s.room && !owner.s.room);
  for (const x of [a, b, c]) await act(x, "join", { kind: "bottle" });
  await wait(() => a.s.room?.players.length === 3);
  assert.equal(a.s.room.phase, "wait");
  const original = a.s.room.id;
  const switchRequest = { type: "switchTable", room: original };
  assert.match(
    (await c.emitWithAck("command", switchRequest)).error,
    /Нет других свободных столов/,
  );
  assert.equal(c.s.room.id, original);
  const second = a.s.rooms.find(
    (x) => x.kind === "bottle" && x.id !== original && !x.owner,
  ).id;
  await act(guest, "join", { kind: "bottle", room: second });
  await act(c, "switchTable", { room: original });
  await wait(
    () =>
      c.s.room?.id === second &&
      a.s.room.players.length === 2 &&
      guest.s.room?.players.includes(c.s.me.id),
  );
  assert((await c.emitWithAck("command", switchRequest)).error);
  const third = a.s.rooms.find(
    (x) =>
      x.kind === "bottle" && x.id !== original && x.id !== second && !x.owner,
  ).id;
  await act(owner, "join", { kind: "bottle", room: third });
  await act(c, "switchTable", { room: second });
  await wait(() => c.s.room?.id === third);
  await act(guest, "leave");
  await act(c, "switchTable", { room: third });
  await wait(() => c.s.room?.id === original);
  await act(c, "switchTable", { room: original });
  await wait(() => c.s.room?.id === third);
  await act(c, "switchTable", { room: third });
  await wait(() => c.s.room?.id === original && a.s.room.players.length === 3);
  await act(owner, "leave");
  await act(users[3], "join", { kind: "bottle" });
  await wait(() => a.s.room?.phase === "ready");
  for (let i = 1; i <= 5; i++)
    await act(a, "roomChat", { room: a.s.room.id, body: "Тест " + i });
  await wait(() => c.s.room?.roomChat?.at(-1)?.body === "Тест 5");
  assert.deepEqual(
    c.s.room.roomChat.map((x) => x.body),
    ["Тест 2", "Тест 3", "Тест 4", "Тест 5"],
  );
  assert(
    (
      await guest.emitWithAck("command", {
        type: "roomChat",
        room: a.s.room.id,
        body: "Чужой стол",
      })
    ).error,
  );
  const spin = users.find((x) => x.s.me.id === a.s.room.turn);
  await act(spin, "play", { nonce: a.s.room.nonce, value: "spin" });
  await wait(() => b.s.room?.phase === "spin");
  assert.equal(b.s.room.target, a.s.room.target);
  for (const x of users.slice(0, 4)) await act(x, "leave");
  await act(a, "social", { action: "block", to });
  for (const x of [a, b]) await act(x, "join", { kind: "arrows" });
  await wait(() => a.s.room?.kind === "arrows" && b.s.room?.kind === "arrows");
  assert.notEqual(a.s.room.id, b.s.room.id);
  for (const x of [a, b]) await act(x, "leave");
  await act(a, "social", { action: "unblock", to });
  for (const x of users) await act(x, "join", { kind: "arrows" });
  await wait(() => a.s.room?.phase === "select");
  await act(a, "leave", { queueId: a.s.room.id });
  assert.equal(a.s.room.phase, "select");
  for (const x of users)
    await act(x, "play", {
      nonce: a.s.room.nonce,
      value:
        x === a
          ? Array(10).fill(to)
          : x.s.users[x.s.me.id].gender === a.s.users[uid].gender
            ? [to]
            : [uid],
    });
  await wait(() => a.s.room?.phase === "reveal");
  await wait(
    () =>
      a.s.room?.phase === "rate" &&
      b.s.room?.phase === "rate" &&
      c.s.room?.phase === "wait",
  );
  await act(c, "reviewArrows", { room: c.s.room.id, review: true });
  await wait(() => c.s.room?.phase === "paused");
  await act(c, "reviewArrows", { room: c.s.room.id, review: false });
  const restoredRound = await connect(tokens[0]);
  assert.equal(restoredRound.s.room.until, a.s.room.until);
  assert.equal(restoredRound.s.room.partner, to);
  restoredRound.disconnect();
  await act(a, "play", { nonce: a.s.room.nonce, value: 5 });
  await wait(() => a.s.room?.phase === "pending");
  assert.deepEqual(b.s.room.ratings, {});
  await act(b, "play", { nonce: b.s.room.nonce, value: 1 });
  await wait(() => a.s.room?.phase === "scores");
  assert.deepEqual(a.s.room.ratings[to], [5, 1]);
  const priorRound = a.s.room.id;
  await act(a, "reviewArrows", { room: priorRound, review: true });
  await act(a, "location", { visiting: to });
  await wait(() => a.s.room?.phase === "paused" && a.s.profile?.id === to);
  await act(a, "location", { visiting: 0 });
  await act(a, "reviewArrows", { room: a.s.room.id, review: false });

  await wait(() => a.s.room?.phase === "select" && a.s.room.id !== priorRound);
  assert.equal(a.s.room.players.length, 10);
  for (const x of users) await act(x, "leave");
  for (const x of users.slice(0, 6)) await act(x, "join", { kind: "mafia" });
  await wait(() => a.s.room?.canStart);
  const postClub = { room: a.s.room.id, body: "club test" };
  await act(a, "roomChat", { ...postClub, channel: "room" });
  await wait(() => a.s.room.roomChat.some((m) => m.body === postClub.body));
  assert.equal(
    (
      await a.timeout(3000).emitWithAck("command", {
        type: "roomChat",
        ...postClub,
        channel: "team",
      })
    ).error,
    "Сейчас этот канал недоступен",
  );
  await act(a, "play", { nonce: a.s.room.nonce, value: "start" });
  await wait(() => a.s.room?.phase === "count");
  assert.equal(Object.keys(a.s.room.roles).length, 0);
  await act(users[9], "practice", { kind: "mafia" });
  await wait(() => users[9].s.room?.bots);
  const practiceId = users[9].s.room.id;
  await stop();
  const logs = Array.from(
    { length: 110 },
    (_, i) => "('prior-" + i + "',1,'warn',2,'Тест',10)",
  ).join(",");
  if (testURL) {
    const db = new pg.Client({ connectionString: testURL });
    await db.connect();
    await db.query("INSERT INTO orbita.staff_log VALUES " + logs);
    await db.query(
      "INSERT INTO orbita.staff(uid,level,is_founder,appointed) VALUES(1,4,1,0)",
    );
    try {
      await assert.rejects(
        db.query("UPDATE orbita.account SET id=999 WHERE id=2"),
        /permanent/,
      );
      await assert.rejects(
        db.query("DELETE FROM orbita.account WHERE id=2"),
        /cannot be deleted/,
      );
      await assert.rejects(
        db.query(
          "INSERT INTO orbita.account(id,login,name,gender) VALUES(999,'other','other','m')",
        ),
        /next account ID/,
      );
      await assert.rejects(
        db.query(
          "INSERT INTO orbita.account(login,name,gender) SELECT login,name,gender FROM orbita.account WHERE id=1",
        ),
        /duplicate key/,
      );
    } finally {
      await db.end();
    }
  } else {
    const db = new DatabaseSync(root + "/orbita.sqlite");
    assert.equal(
      db.prepare("SELECT sympathy FROM arrows_statistics WHERE uid=?").get(to)
        .sympathy,
      100,
    );
    assert.equal(
      db.prepare("SELECT COUNT(*) n FROM arrows_rewards").get().n,
      2,
    );
    assert.equal(
      db
        .prepare(
          "SELECT SUM(amount) n FROM game_events WHERE uid=? AND metric=8",
        )
        .get(to).n,
      100,
    );
    assert.equal(
      db
        .prepare(
          "SELECT quantity FROM arrows_selections WHERE sender=? AND recipient=?",
        )
        .get(uid, to).quantity,
      10,
    );
    db.exec("INSERT INTO staff_log VALUES " + logs);
    db.exec(
      "INSERT INTO staff(uid,level,is_founder,appointed) VALUES(1,4,1,0)",
    );
    try {
      assert.throws(
        () => db.exec("UPDATE account SET id=999 WHERE id=2"),
        /permanent/,
      );
      assert.throws(
        () => db.exec("UPDATE account SET rowid=999 WHERE id=2"),
        /permanent/,
      );
      assert.throws(
        () => db.exec("DELETE FROM account WHERE id=2"),
        /cannot be deleted/,
      );
      assert.throws(
        () =>
          db.exec(
            "INSERT OR REPLACE INTO account(id,login,name,gender) VALUES(2,'other','other','m')",
          ),
        /already exists/,
      );
      assert.throws(
        () =>
          db.exec(
            "INSERT INTO account(id,login,name,gender) VALUES(999,'other','other','m')",
          ),
        /next account ID/,
      );
    } finally {
      db.close();
    }
  }
  await start();
  const training = await connect(tokens[9]);
  assert.equal(training.s.room.id, practiceId);
  assert.ok(training.s.room.bots);
  await act(training, "leave");
  training.disconnect();
  const restored = await connect(tokens[0], "mobile");
  assert.equal(restored.s.device, "mobile");
  assert.equal(training.s.device, "unknown");
  assert.equal(restored.s.me.balance, 975);
  assert.equal(restored.s.room.kind, "mafia");
  assert.equal(restored.s.messages.length, 2);
  const fresh = await connect((await auth(reg(1))).token);
  assert.equal(fresh.s.me.id, uid);
  assert.equal(fresh.s.users[uid].name, "Новый ник");
  assert.equal((await connect((await auth(vk)).token)).s.me.id, 1);
  assert.equal((await connect((await auth(reg(99))).token)).s.me.id, 12);
  const founder = await connect((await auth(vk)).token);
  assert.equal(founder.s.admin.level, 4);
  const candidate = await connect(tokens[6]);
  assert.equal(candidate.s.admin, null);
  const appoint = {
    action: "role",
    level: 1,
    topic: 0,
    target: candidate.s.me.id,
    reason: "Тест",
  };
  assert(
    (
      await candidate.emitWithAck("command", {
        ...appoint,
        type: "admin",
        level: 4,
      })
    ).error,
  );
  const update = once(candidate, "admin.role.updated");
  await act(founder, "admin", appoint);
  assert.equal((await update)[0].level, 1);
  await wait(() => candidate.s.admin?.level === 1);
  assert(
    (
      await candidate.emitWithAck("command", {
        ...appoint,
        type: "admin",
        target: 1,
      })
    ).error,
  );
  assert(
    (
      await candidate.emitWithAck("command", {
        type: "admin",
        action: "mute",
        hours: 25,
        topic: 0,
        target: 3,
        reason: "Тест",
      })
    ).error,
  );
  await act(founder, "admin", { ...appoint, action: "task" });
  await wait(() => candidate.s.admin.count === 1);
  await act(candidate, "admin", {
    action: "resolve",
    key: candidate.s.admin.queue[0].id,
    reason: "Готово",
  });
  await wait(() => candidate.s.admin.count === 0);
  await act(founder, "admin", { ...appoint, level: 2 });
  await wait(() => candidate.s.admin.level === 2);
  const writer = await connect(tokens[7]);
  await act(writer, "topic", { topic: 4 });
  await act(restored, "topic", { topic: 4 });
  await act(writer, "message", { body: "Проверка", topic: 4 });
  await wait(() => restored.s.feed?.length);
  const messageId = restored.s.feed[0].id;
  await act(restored, "location", { chat: true });
  assert(
    (
      await restored.emitWithAck("command", {
        type: "react",
        topic: 4,
        messageId,
        emoji: "🔥",
      })
    ).error,
  );
  assert(
    (
      await founder.emitWithAck("command", {
        type: "admin",
        action: "pin",
        topic: 4,
        messageId,
        reason: "Тест",
      })
    ).error,
  );
  await act(restored, "chatPref", {
    topic: 4,
    field: "last_read",
    value: messageId,
  });
  await wait(() => !restored.s.unreadTopics.some((x) => x.topic === 4));
  await act(restored, "location", { chat: false });
  assert(
    (await restored.emitWithAck("command", { type: "topic", topic: 104 }))
      .error,
  );

  await act(restored, "report", { topic: 4, messageId, reason: "Флуд" });
  await wait(() => candidate.s.admin.count === 1);
  assert(!("evidence" in candidate.s.admin.queue[0]));
  assert.equal(founder.s.admin.count, 1);
  const key = candidate.s.admin.queue[0].id;
  await act(candidate, "admin", { action: "take", key, reason: "В работе" });
  await wait(() => candidate.s.admin.queue[0].assignee === candidate.s.me.id);
  assert(
    (
      await candidate.emitWithAck("command", {
        type: "admin",
        action: "configure",
        setting: "chat",
        paused: true,
        reason: "Проверка",
      })
    ).error,
  );
  await act(candidate, "admin", {
    action: "mute",
    target: writer.s.me.id,
    topic: -1,
    minutes: 5,
    caseId: key,
    reason: "Проверка",
  });
  await wait(() => writer.s.restrictions.length);
  assert.equal(
    writer.s.restrictions[0].expires - writer.s.restrictions[0].stamp,
    300000,
  );
  await wait(() => candidate.s.admin.queue.length === 0);
  await act(candidate, "review", { target: writer.s.me.id });
  await wait(() => candidate.s.admin.record?.reports.length === 1);
  assert.equal(candidate.s.admin.record.reports[0].closed, 3);
  assert(
    (await writer.emitWithAck("command", { type: "review", target: 1 })).error,
  );
  assert(
    (
      await writer.emitWithAck("command", {
        type: "message",
        body: "мут",
        topic: 4,
      })
    ).error,
  );
  await act(writer, "appeal", {
    key: writer.s.restrictions[0].id,
    reason: "Ошибка",
  });
  await wait(() => founder.s.admin.count === 1);
  await act(founder, "admin", {
    action: "revoke",
    key: writer.s.restrictions[0].id,
    reason: "Проверка",
  });
  await wait(() => !writer.s.restrictions.length);
  const serial = candidate.s.admin.number;
  assert(serial > founder.s.admin.number);
  const denied = async (action, extra = {}) =>
    assert(
      (
        await candidate.emitWithAck("command", {
          type: "admin",
          action,
          target: writer.s.me.id,
          reason: "Проверка",
          ...extra,
        })
      ).error,
    );
  await denied("hide", { topic: 4, messageId });
  await denied("ban", { minutes: 5 });
  await denied("mute", { topic: 1, minutes: 10081 });
  await act(founder, "admin", { ...appoint, level: 3, topic: undefined });
  await wait(() => candidate.s.admin?.level === 3);
  assert.equal(candidate.s.admin.number, serial);
  await denied("ban", { minutes: 43201 });
  for (const action of ["warn", "ban"]) {
    await act(candidate, "admin", {
      action,
      minutes: 5,
      target: writer.s.me.id,
      reason: "Тест",
    });
    await wait(() => writer.s.restrictions.some((x) => x.kind === action));
    await act(founder, "admin", {
      action: "revoke",
      key: writer.s.restrictions[0].id,
      reason: "Отмена",
    });
    await wait(() => !writer.s.restrictions.length);
  }
  await wait(() =>
    ["warn", "mute", "ban"].every(
      (kind) =>
        founder.s.admin.history.some(
          (x) =>
            x.action === "revoke_" + kind &&
            x.target === writer.s.me.id &&
            x.actor === founder.s.me.id,
        ) &&
        founder.s.admin.history.some(
          (x) =>
            x.action === kind &&
            x.target === writer.s.me.id &&
            x.actor === candidate.s.me.id,
        ),
    ),
  );
  await act(restored, "report", { topic: 4, messageId, reason: "Флуд" });
  await wait(() => candidate.s.admin.queue.some((x) => x.id === key));
  await act(candidate, "admin", {
    action: "reject",
    key,
    reason: "Наказаний нет",
  });
  await wait(() =>
    candidate.s.admin.past.some((x) => x.id === key && x.closed === 2),
  );
  await act(founder, "admin", {
    action: "hide",
    topic: 4,
    messageId,
    reason: "Проверка",
  });
  await wait(() => !writer.s.feed.length);
  await act(founder, "topic", { topic: 4 });
  await act(founder, "message", { topic: 4, body: "Сообщение главы" });
  await wait(() => writer.s.feed.length === 1);
  await act(candidate, "admin", {
    action: "hide",
    topic: 4,
    messageId: writer.s.feed[0].id,
    body: "Подмена текста",
  });
  await wait(() => !writer.s.feed.length);
  await wait(() =>
    founder.s.admin.history.some(
      (x) =>
        x.action === "hide" &&
        x.target === founder.s.me.id &&
        x.detail.endsWith("«Сообщение главы»"),
    ),
  );
  await act(founder, "topic", { topic: 0 });
  await act(restored, "topic", { topic: 0 });

  await act(founder, "admin", { ...appoint, level: 2 });
  await wait(() => candidate.s.admin?.level === 2);
  await act(founder, "admin", { ...appoint, action: "suspend", hours: 1 });
  await wait(() => !candidate.s.admin);
  assert(
    (
      await candidate.emitWithAck("command", {
        type: "admin",
        action: "warn",
        reason: "test",
        target: 3,
      })
    ).error,
  );
  await act(founder, "admin", { ...appoint, action: "suspend", hours: 0 });
  await wait(() => candidate.s.admin?.level === 2);
  await act(founder, "admin", { ...appoint, level: 0 });
  await wait(() => !candidate.s.admin);
  await act(founder, "admin", { ...appoint, topic: -1 });
  await wait(() => candidate.s.admin?.scope === -1);
  assert.equal(candidate.s.admin.number, serial);
  await act(candidate, "admin", {
    action: "reset",
    field: "name",
    target: writer.s.me.id,
    reason: "Тест",
  });
  await wait(
    () => writer.s.users[writer.s.me.id].name === "Игрок " + writer.s.me.id,
  );
  await act(founder, "admin", { ...appoint, level: 0 });
  await wait(() => !candidate.s.admin);
  const chief = await connect((await auth(vk)).token);
  await act(chief, "topic", { topic: 7 });
  await act(writer, "topic", { topic: 7 });
  await act(writer, "message", { topic: 7, body: "Помощь" });
  await wait(() => chief.s.feed?.some((x) => x.body === "Помощь"));
  const mention = {
    topic: 7,
    body: "@" + chief.s.users[writer.s.me.id].name + " тест",
    mentionId: chief.s.feed.at(-1).id,
  };
  await act(chief, "message", mention);
  await wait(() =>
    writer.s.alerts.some((x) => x.body.includes("упоминает вас")),
  );
  for (const field of ["muted", "favorite"])
    assert(
      (
        await writer.emitWithAck("command", {
          type: "chatPref",
          topic: 7,
          field,
          value: 1,
        })
      ).error,
    );
  await act(chief, "message", mention);
  await wait(() => writer.s.feed?.length === 3);
  assert.equal(
    writer.s.alerts.filter((x) => x.body.includes("упоминает вас")).length,
    2,
  );

  await act(chief, "admin", {
    action: "mute",
    topic: 7,
    target: writer.s.me.id,
    minutes: 4320,
    reason: "Флуд",
  });
  await wait(
    () => writer.s.feed?.at(-1)?.is_notice && writer.s.restrictions.length,
  );
  const scopedMute = writer.s.restrictions[0];
  assert.equal(scopedMute.term, "на 3 дн.");
  assert.equal(scopedMute.actor, undefined);
  assert.equal(
    writer.s.feed.at(-1).body,
    writer.s.users[writer.s.me.id].name +
      " получил мут на 3 дн. от модератора #" +
      chief.s.admin.number +
      " по причине «Флуд»",
  );
  assert(!writer.s.messages.some((m) => m.is_notice));
  await act(chief, "muteSeen", { key: scopedMute.id });
  await act(writer, "topic", { topic: 6 });
  await wait(() => writer.s.topic === 6);
  assert(!writer.s.feed.some((m) => m.is_notice));
  assert.equal(writer.s.restrictions[0].notice_seen, 0);
  await act(writer, "muteSeen", { key: scopedMute.id });
  await wait(() => writer.s.restrictions[0].notice_seen === 1);
  await act(chief, "admin", {
    action: "revoke",
    key: scopedMute.id,
    reason: "Проверка",
  });
  await wait(() => !writer.s.restrictions.length);
  await act(writer, "topic", { topic: 7 });
  const last = chief.s.admin.history.at(-1),
    page = { type: "olderAudit", stamp: last.stamp, before: last.id };
  const older = await chief.emitWithAck("command", page);
  assert(older.ok && older.rows.length > 0);
  assert.equal(
    new Set(
      [...chief.s.admin.history, ...older.rows]
        .filter((x) => x.id.startsWith("prior-"))
        .map((x) => x.id),
    ).size,
    110,
  );
  assert((await writer.emitWithAck("command", page)).error);
  for (const action of ["mute", "ban"]) {
    await act(chief, "admin", {
      action,
      topic: -1,
      minutes: 0,
      target: writer.s.me.id,
      reason: "Тест",
    });
    await wait(() =>
      writer.s.restrictions.some(
        (x) => x.kind === action && x.expires === 8640000000000000,
      ),
    );
    await act(chief, "admin", {
      action: "revoke",
      key: writer.s.restrictions[0].id,
      reason: "Отмена",
    });
    await wait(() => !writer.s.restrictions.length);
  }
  for (const action of ["game", "post", "coins", "verify"]) {
    await act(chief, "admin", {
      action,
      target: writer.s.me.id,
      mask: 5,
      minutes: 525600,
      reason: "Проверка",
    });
    await wait(() => writer.s.restrictions.some((x) => x.kind === action));
    if (action === "game")
      for (const kind of ["mafia", "bottle"])
        assert.match(
          (await writer.emitWithAck("command", { type: "join", kind })).error,
          /Вход в игру запрещён/,
        );
    if (action === "post")
      assert(
        (
          await chief.emitWithAck("command", {
            type: "admin",
            ...appoint,
            target: writer.s.me.id,
          })
        ).error,
      );
    if (action === "coins")
      assert.match(
        (
          await writer.emitWithAck("command", {
            type: "social",
            action: "transfer",
            to: candidate.s.me.id,
            amount: 1,
            key: crypto.randomUUID(),
          })
        ).error,
        /Переводы запрещены/,
      );
    await act(chief, "admin", {
      action: "revoke",
      key: writer.s.restrictions.find((x) => x.kind === action).id,
      reason: "Проверка",
    });
    await wait(() => !writer.s.restrictions.length);
  }

  {
    const chief = await connect((await auth(vk)).token),
      candidate = await connect(tokens[6]),
      writer = await connect(tokens[7]);
    await act(chief, "join", { kind: "bottle" });
    await wait(() => chief.s.room?.kind === "bottle");
    const tableId = chief.s.room.id;
    for (const player of [candidate, writer])
      await act(player, "join", { kind: "bottle", room: tableId });
    await act(writer, "roomChat", { room: tableId, body: "Проверка стола" });
    await wait(() => chief.s.room.roomChat.length > 0);
    const tablePost = chief.s.room.roomChat.at(-1);
    const roomAction = { room: tableId, messageId: tablePost.id };
    assert(
      (
        await candidate.emitWithAck("command", {
          type: "roomAction",
          action: "hide",
          ...roomAction,
        })
      ).error,
    );
    await act(candidate, "roomAction", {
      ...roomAction,
      action: "report",
      reason: "Флуд",
    });
    await wait(() =>
      chief.s.admin.queue.some((x) => x.message_id === tablePost.id),
    );
    await act(chief, "roomAction", { ...roomAction, action: "hide" });
    await wait(
      () => !writer.s.room.roomChat.some((m) => m.id === tablePost.id),
    );
    await act(chief, "roomAction", {
      room: tableId,
      action: "mute",
      target: writer.s.me.id,
      minutes: 5,
      reason: "Флуд",
    });
    await wait(() => writer.s.restrictions.length > 0);
    assert.equal(writer.s.restrictions[0].topic, -1 - chief.s.room.meta.number);
    assert(
      (
        await writer.emitWithAck("command", {
          type: "roomChat",
          room: tableId,
          body: "Мут",
        })
      ).error,
    );
    await act(writer, "topic", { topic: 7 });
    await act(writer, "message", { topic: 7, body: "Другой чат" });
    await act(chief, "admin", {
      action: "revoke",
      key: writer.s.restrictions[0].id,
      reason: "Проверка",
    });
    for (const player of [candidate, writer, chief]) await act(player, "leave");
    for (const player of [candidate, writer, chief]) player.disconnect();
  }
  console.log("Role changes and access checks OK");
  console.log("Permanent sequential account IDs OK");
  console.log(
    "Network: VK fixture, 10 accounts, sessions, gifts, midnight claim, privacy, games and restart OK",
  );

  const social = (x, y, action, extra = {}) =>
    act(x, "social", { to: y.s.me.id, action, ...extra });
  await act(candidate, "location", { visiting: writer.s.me.id });
  await wait(() => candidate.s.profile?.id === writer.s.me.id);
  await social(candidate, writer, "like");
  await wait(() => candidate.s.profile.liked);
  const prior = writer.s.me.balance;
  await social(candidate, writer, "transfer", {
    amount: 2,
    key: crypto.randomUUID(),
  });
  await wait(() => writer.s.me.balance === prior + 2);
  await social(candidate, writer, "propose", { status: "Супруги" });
  await social(writer, candidate, "accept");
  await social(candidate, writer, "upgrade");
  await social(writer, candidate, "accept");
  await wait(
    () =>
      candidate.s.profile.relation?.status === "Супруги" &&
      !candidate.s.profile.relation.proposer,
  );
  await social(candidate, writer, "end");
  await social(candidate, writer, "block");
  await wait(() => candidate.s.profile.restricted);
  await social(candidate, writer, "unblock");

  await act(writer, "location", { visiting: writer.s.me.id });
  await wait(() =>
    writer.s.profile?.interests?.some((x) => x.id === candidate.s.me.id),
  );
  assert(!candidate.s.profile.interests);
  await act(writer, "settings", { field: "presence", value: "none" });
  await wait(
    () =>
      !candidate.s.present.includes(writer.s.me.id) &&
      candidate.s.profile.last === null,
  );
  await act(writer, "settings", { field: "messages", value: "friends" });
  const msg = { type: "message", to: writer.s.me.id, body: "Тест приватности" };
  assert((await candidate.emitWithAck("command", msg)).error);
  await act(writer, "friend", { to: candidate.s.me.id });
  await act(candidate, "message", msg);
  await act(writer, "settings", { field: "presence", value: "friends" });
  await wait(() => candidate.s.present.includes(writer.s.me.id));
  const headers = { Authorization: tokens[0], "Content-Type": "image/png" };
  const image = await (
    await import("sharp")
  )
    .default({
      create: { width: 80, height: 70, channels: 3, background: "red" },
    })
    .png()
    .toBuffer();
  const upload = await fetch(url + "/api/photo?wide=0&x=0.5&y=0.5&z=1", {
    method: "POST",
    headers,
    body: image,
  });
  assert.equal(upload.status, 200);
  const { pic } = await upload.json();
  assert.equal(
    (
      await fetch(url + "/api/original/" + pic, {
        headers: { Authorization: tokens[1] },
      })
    ).status,
    404,
  );
  const photoUser = await connect(tokens[0]);
  const edit = {
    type: "profile",
    name: "Орион",
    birthday: "29.2.2000",
    pics: [pic],
    banner: null,
    cover: "dawn",
    color: "#ffffff",
  };
  assert(
    (await photoUser.emitWithAck("command", { ...edit, birthday: "29.2.2001" }))
      .error,
  );
  await act(photoUser, "profile", edit);
  await wait(
    () => photoUser.s.users[photoUser.s.me.id].photo === "/api/photo/" + pic,
  );
  assert.equal((await fetch(url + "/api/photo/" + pic)).status, 200);
  console.log("Owner, private originals, settings and social OK");
  if (process.env.EDGE_TEST) {
    const { chromium } = await import("playwright");
    browser = await chromium.launch({ channel: "msedge" });
    const errors = [];
    const splash = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    splash.on("pageerror", (e) => errors.push(e.message));
    splash.setDefaultTimeout(8000);
    await splash.route("**/auth/vk/onetap", (route) =>
      route.fulfill({ status: 503 }),
    );
    await splash.route(
      "**/api/config",
      (route) => route.fulfill({ status: 503, json: { maintenance: true } }),
      { times: 1 },
    );
    await splash.goto(url);
    await splash.getByText("Технические работы").waitFor();
    await splash.route("**/api/config", (route) => route.abort(), { times: 1 });
    await splash.getByText("Проверить снова").click();
    await splash.getByText("Нет подключения").waitFor();
    await splash.route(
      "**/api/config",
      async (route) => {
        await delay(5600);
        await route.continue();
      },
      { times: 1 },
    );
    await splash.getByText("Повторить").click();
    await splash.locator("#slow").waitFor();
    assert.equal(await splash.locator("#percent").innerText(), "10%");
    await splash.locator("#launch").waitFor({ state: "detached" });
    await splash.goto(url + "/?" + vk.launch);
    await splash.locator("main .oc-home").waitFor();
    await splash.locator("#launch").waitFor({ state: "detached" });
    assert(await splash.evaluate(() => performance.now() >= 1500));
    const banner = splash.locator("main .oc-home > .staff-banner:first-child");
    await banner.getByText("Глава #1", { exact: true }).waitFor();
    await splash.locator(".oc-reward").click();
    const calendar = splash.locator(".oc-calendar");
    await calendar.waitFor();
    assert.equal(
      await calendar.evaluate((el) => getComputedStyle(el).animationName),
      "oc-grow",
    );
    await banner.click();
    await splash.locator(".staff-panel").waitFor();
    await splash.setViewportSize({ width: 375, height: 812 });
    assert.equal(await splash.locator(".staff-grid button").count(), 6);
    const popup = splash.waitForEvent("dialog");
    const click = splash.locator('[data-section="options"]').click();
    const dialog = await popup;
    assert.match(dialog.message(), /технические работы/);
    await dialog.accept();
    await click;
    await splash.screenshot({ path: ".test-admin.png" });
    for (const k of ["cases", "people", "team", "penalties", "log"]) {
      await splash.locator('[data-section="' + k + '"]').click();
      if (k === "people") {
        await splash.screenshot({ path: ".test-people.png" });
        assert.equal(
          await splash
            .locator(".staff-people")
            .evaluate(
              (el) =>
                getComputedStyle(el).gridTemplateColumns.split(" ").length,
            ),
          3,
        );
        await splash.getByPlaceholder("Никнейм или ID").fill("ID 2");
        assert.equal(await splash.locator(".staff-people button").count(), 1);
        await splash.locator(".staff-people button").first().click();
        await splash
          .getByText("Управление должностью", { exact: true })
          .click();
        await splash.getByLabel("Без привязки к чату").check();
        assert(await splash.locator(".staff-panel select").nth(1).isDisabled());
        await splash.locator(".staff-panel select").first().selectOption("2");
        assert.equal(await splash.locator(".staff-panel select").count(), 1);
        await splash
          .locator(".staff-panel")
          .getByText("Отмена", { exact: true })
          .click();
        await splash.getByText("Выдать мут", { exact: true }).click();
        assert(
          await splash
            .getByText("Выдать наказание", { exact: true })
            .isDisabled(),
        );
      }
      assert(
        await splash
          .locator(".staff-scroll")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      await splash.locator(".staff-panel nav").getByText("Главная").click();
    }
    await splash.locator(".staff-panel").getByText("‹ На главную").click();
    assert.deepEqual(
      await calendar.evaluate((el) => [
        getComputedStyle(el).animationName,
        getComputedStyle(el.querySelector("img")).animationName,
        getComputedStyle(el, "::after").animationName,
      ]),
      ["none", "none", "none"],
    );
    await splash.setViewportSize({ width: 375, height: 568 });
    await splash.waitForFunction(
      () =>
        document.querySelector(".oc-nav").getBoundingClientRect().bottom ===
        innerHeight,
    );
    const positions = await splash.evaluate(async () => {
      const main = document.querySelector("main");
      const measure = () =>
        [
          ".oc-brand",
          ".oc-account button:first-child",
          ".oc-account button:last-child",
          "main .oc-card",
        ].map((q) => document.querySelector(q).getBoundingClientRect().top);
      const before = measure();
      main.scrollTop = 300;
      await new Promise(requestAnimationFrame);
      return [before, measure()];
    });
    assert.deepEqual(positions[0].slice(0, 3), positions[1].slice(0, 3));
    assert(positions[0][3] > positions[1][3]);
    const panels = () =>
      splash
        .locator(".oc-head,.oc-account,.oc-nav")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getBoundingClientRect().top),
        );
    assert(
      await splash.evaluate(async () => {
        const link = document.querySelector('link[rel="apple-touch-icon"]');
        const icon = new Image();
        icon.src = link.href;
        await icon.decode();
        const img = document.querySelector(".oc-account img");
        const name = document.querySelector(".oc-account span");
        const input = document.createElement("textarea");
        document.body.append(input);
        const allowed = (el, type) =>
          el.dispatchEvent(
            new Event(type, { bubbles: true, cancelable: true }),
          );
        const ok =
          icon.naturalWidth === 180 &&
          icon.naturalHeight === 180 &&
          getComputedStyle(name).userSelect === "none" &&
          !allowed(name, "selectstart") &&
          !allowed(img, "contextmenu") &&
          !allowed(img, "dragstart") &&
          getComputedStyle(input).userSelect === "text" &&
          allowed(input, "contextmenu");
        input.remove();
        return ok;
      }),
    );
    const fixed = await panels();
    assert.equal(fixed.length, 3);
    for (const title of ["Друзья", "Профиль", "Чат", "Играть"]) {
      await splash.locator(".oc-nav").getByText(title, { exact: true }).click();
      await splash.locator("main").evaluate((node) => (node.scrollTop = 300));
      assert.deepEqual(await panels(), [fixed[0], fixed[2]]);
      assert.equal(await splash.locator(".oc-brand,.home-profile").count(), 0);
      assert.match(await splash.locator(".oc-head .wallet").innerText(), /OC/);
      assert.equal(
        await splash.evaluate(
          () =>
            document.querySelector("main").getBoundingClientRect().top -
            document.querySelector(".oc-head").getBoundingClientRect().bottom,
        ),
        0,
      );
    }

    const arrowCard = splash
      .locator(".cards button")
      .filter({ hasText: "Стрелы" });
    const playTab = splash.locator(".oc-nav .play-tab");
    await arrowCard.click();
    await splash.locator(".queue-card").waitFor();
    assert.equal(await splash.locator(".ax").count(), 0);
    assert.equal(await playTab.innerText(), "");
    assert.equal(await playTab.locator(".queue-spinner").count(), 1);
    await splash.screenshot({ path: ".test-queue.png" });
    await arrowCard.click();
    await playTab.getByText("Играть").waitFor();
    await arrowCard.click();
    await splash.locator(".queue-card").waitFor();
    await splash.locator(".oc-nav").getByText("Чат", { exact: true }).click();
    await playTab.locator(".queue-spinner").waitFor();
    await playTab.click();
    await playTab.getByText("Играть").waitFor();
    assert.equal(await splash.locator(".public-chat").count(), 1);
    await playTab.click();
    for (const game of ["Бутылочка", "Мафия", "Стрелы"]) {
      await splash
        .locator(".practice-games")
        .getByText(game + " с ботами")
        .click();
      const table = splash.locator(".mf,.bt-room,.ax");
      await table.waitFor();
      assert.equal(await splash.locator(".oc-nav").count(), 0);
      if (game === "Бутылочка") {
        await splash.setViewportSize({ width: 390, height: 844 });
        await splash.screenshot({ path: ".test-bottle-ten.png" });
        await table.locator(".bt-seat").nth(1).click();
        const bot = table.locator(".bt-bot-card");
        await bot.getByLabel("Увеличить аватар").click();
        await bot.locator(".gallery-back").click();
        await bot.getByLabel("Назад к столу").click();
        const composer = table.getByLabel("Сообщение в комнату");
        await composer.focus();
        const board = table.locator(".bt-board");
        const before = await board.boundingBox();
        const field = await composer.boundingBox();
        const header = splash.locator(".oc-head");
        const headerBefore = await header.boundingBox();
        const pan = async (offset) =>
          splash.evaluate(async (y) => {
            const viewport = window.visualViewport;
            if (y)
              Object.defineProperty(viewport, "offsetTop", {
                configurable: true,
                value: y,
              });
            else delete viewport.offsetTop;
            viewport.dispatchEvent(new Event("scroll"));
            viewport.dispatchEvent(new Event("resize"));
            await new Promise((done) =>
              requestAnimationFrame(() => requestAnimationFrame(done)),
            );
          }, offset);
        await pan(80);
        assert.deepEqual(await board.boundingBox(), before);
        assert.deepEqual(await header.boundingBox(), headerBefore);
        await splash.setViewportSize({ width: 390, height: 530 });
        await splash.waitForFunction(
          () =>
            document.querySelector(".bt-chat input").getBoundingClientRect()
              .bottom <= innerHeight,
        );
        assert.deepEqual(await board.boundingBox(), before);
        assert.equal(
          Math.round(field.y - (await composer.boundingBox()).y),
          314,
        );
        await composer.blur();
        await splash.setViewportSize({ width: 390, height: 806 });
        await pan(32);
        assert.deepEqual(await board.boundingBox(), before);
        assert.deepEqual(await header.boundingBox(), headerBefore);
        await splash.setViewportSize({ width: 390, height: 844 });
        await pan(0);
        assert.deepEqual(await composer.boundingBox(), field);
        await composer.fill("Сообщение за столом");
        await composer.press("Enter");
        await table.locator(".chat-line").click();
        await table.getByText("Удалить сообщение", { exact: true }).click();
        await table.getByText("Да", { exact: true }).click();
        await table.locator(".chat-line").waitFor({ state: "detached" });
        await splash.setViewportSize({ width: 320, height: 568 });
        await splash.screenshot({ path: ".test-bottle-small.png" });
        await splash.setViewportSize({ width: 375, height: 812 });
      }
      assert.equal(
        await splash
          .locator(".bt-seat img.avatar,.mf-seat img.avatar,.ax img.avatar")
          .count(),
        10,
      );
      if (game === "Мафия") {
        await splash.setViewportSize({ width: 390, height: 844 });
        await splash.waitForTimeout(750);
        await splash.screenshot({ path: ".test-mafia.png" });
        await table.locator(".mf-seat").nth(1).click();
        await table.getByText("Тренировочный бот", { exact: true }).waitFor();
        const menu = table.locator(".mf-options");
        assert.equal(
          await menu
            .getByText(/Пожаловаться|Наказать|Доверяю|Подозреваю/)
            .count(),
          0,
        );
        await menu.getByText("Профиль", { exact: true }).click();
        await menu.getByLabel("Увеличить аватар").waitFor();
        await table.getByLabel("Закрыть", { exact: true }).click();
        assert.equal(await table.locator(".mf-seat em").count(), 0);
        await table.locator(".mf-deal").waitFor();
        await splash.waitForTimeout(1700);
        await splash.screenshot({ path: ".test-deal.png" });
      }
      if (game === "Стрелы") {
        for (const width of [320, 390]) {
          await splash.setViewportSize({
            width,
            height: width === 320 ? 568 : 844,
          });
          assert(
            await table.evaluate(
              (el) =>
                el.scrollHeight <= el.clientHeight + 1 &&
                el.scrollWidth <= el.clientWidth + 1,
            ),
          );
        }
        for (const el of await table.locator(".ax-person:enabled").all())
          await el.click();
        const firstCard = table.locator(".ax-person:enabled").first();
        for (let tap = 0; tap < 10; tap++) await firstCard.click();
        assert.equal(await firstCard.locator(".ax-mark").innerText(), "×10");
        await table.locator(".ax-minus").first().click();
        assert.equal(await firstCard.locator(".ax-mark").innerText(), "×9");
        await splash.screenshot({ path: ".test-ax.png" });
        await table.getByLabel("Подтвердить выбор").click();
        await table.locator(".ax-lines").waitFor();
        await splash.waitForTimeout(1300);
        await splash.screenshot({ path: ".test-ax-reveal.png" });
        assert.equal(
          await splash.getByText("Это действие сейчас недоступно").count(),
          0,
        );
        const filter = table.locator("button.ax-tag").first();
        await filter.click();
        assert((await table.locator(".ax-lines g").count()) < 22);
        await filter.click();
        assert.equal(await table.locator(".ax-lines g").count(), 22);
        assert(
          await table.locator(".ax-lines g").evaluateAll((gs) =>
            gs.every((g) => {
              const line = g.querySelector("path");
              return (
                getComputedStyle(line).stroke === getComputedStyle(g).color
              );
            }),
          ),
        );
        if (await table.locator(".ax-person.me.mutual").count()) {
          const stars = table.locator(".ax-stars button");
          await stars.first().waitFor();
          await splash.waitForTimeout(460);
          await splash.screenshot({ path: ".test-ax-rate.png" });
          for (let i = 0; i < 5 && (await stars.count()); i++) {
            await stars.last().click();
            await splash.waitForTimeout(450);
          }
          await table.locator(".ax-duo,.ax-orbit").first().waitFor();
          const stage = table.locator(".ax-duo,.ax-orbit");
          const size = await stage.locator(".ax-photo").count();
          assert.equal(await stage.locator("b").count(), (size - 1) * 2);
          assert.equal(
            await table.locator(".ax-duo").count(),
            size === 2 ? 1 : 0,
          );
          await splash.waitForTimeout(620);
          await splash.screenshot({
            path: size === 2 ? ".test-ax-duo.png" : ".test-ax-orbit.png",
          });
          await table.locator(".ax-field").waitFor({ timeout: 4200 });
        }
      }
      splash.once("dialog", (d) => d.accept());
      await table.getByRole("button", { name: "Выйти из игры" }).click();
      await table.waitFor({ state: "hidden" });
    }
    await splash.locator(".oc-nav").getByText("Профиль").click();
    await splash.locator(".visitor-grid").waitFor();
    assert.equal(await splash.locator(".visitor-actions").count(), 0);
    await splash.getByLabel("Действия с профилем").click();
    await splash.getByText("Редактировать профиль").click();
    await splash.screenshot({ path: ".test-editor.png" });
    const fileChooser = splash.waitForEvent("filechooser");
    await splash.locator(".owner-tile").first().click();
    await (
      await fileChooser
    ).setFiles({ name: "image.png", mimeType: "image/png", buffer: image });
    await splash.getByText("Применить", { exact: true }).click();
    await splash.locator(".owner-tile img").first().waitFor();
    const secondPhoto = splash.waitForEvent("filechooser");
    await splash.locator(".owner-tile").nth(1).click();
    await (
      await secondPhoto
    ).setFiles({ name: "second.png", mimeType: "image/png", buffer: image });
    await splash.getByText("Применить", { exact: true }).click();
    await splash.locator(".owner-tile img").nth(1).waitFor();
    await splash.getByLabel("Город проживания").fill("Павло");
    await splash
      .locator(".owner-cities button")
      .filter({ hasText: "Павлодар" })
      .first()
      .click();
    await splash.getByText("Сохранить изменения").click();
    await splash
      .locator(".visitor")
      .getByText(/Павлодар/)
      .waitFor();
    assert.equal(await splash.locator("main").evaluate((n) => n.scrollTop), 0);
    await splash.getByLabel("Увеличить аватар").click();
    const gallery = splash.locator(".avatar-gallery");
    await gallery.getByText("1 / 2").waitFor();
    await gallery.locator(".gallery-image img").click();
    await gallery.getByText("2 / 2").waitFor();
    await gallery.locator(".gallery-image img").click();
    await gallery.getByText("1 / 2").waitFor();
    await gallery.locator(".gallery-back").click();
    await splash.screenshot({ path: ".test-own.png" });
    assert.equal(await splash.locator("#launch").count(), 0);
    await splash.reload();
    await splash.locator("main .oc-home").waitFor();
    await splash.locator("#launch").waitFor({ state: "detached" });
    const newVk = query.replace("user_id=123", "user_id=456");
    const firstLaunch =
      url +
      "/?" +
      newVk +
      "&sign=" +
      createHmac("sha256", secret).update(newVk).digest("base64url");
    await splash.route("**/api/session", async (route) => {
      const body = route.request().postDataJSON();
      if (body.lookup && body.launch.includes("user_id=456")) {
        const response = await route.fetch({
          postData: {
            ...body,
            lookup: false,
            profile: { id: 456, first_name: "Тест запуска", sex: 1 },
          },
        });
        await route.fulfill({ response });
      } else await route.continue();
    });
    await splash.goto(firstLaunch);
    await splash.locator("main .oc-home").waitFor();
    await splash.getByText("Пропустить").click();
    await splash.goto(firstLaunch);
    await splash.locator("#launch").waitFor({ state: "detached" });
    await splash.locator(".oc-account").getByText("Тест запуска").waitFor();

    await splash.getByText("Чат", { exact: true }).click();
    await splash.locator(".talk input").fill("Проверка мута");
    await splash.locator(".talk input").press("Enter");
    await splash
      .locator(".chat-line")
      .filter({ hasText: "Проверка мута" })
      .click();
    assert.equal(
      await splash.getByText("Наказать", { exact: true }).count(),
      0,
    );
    await splash.goto(url + "/?" + vk.launch);
    await splash.locator("#launch").waitFor({ state: "detached" });
    await splash.getByText("Чат", { exact: true }).click();
    await splash
      .locator(".chat-line")
      .filter({ hasText: "Проверка мута" })
      .click();
    const punishment = splash.locator(".chat-actions");
    await punishment.getByText("Наказать", { exact: true }).click();
    await punishment.getByText("Бессрочно").waitFor();
    await punishment.getByText("5 мин", { exact: true }).click();
    await punishment.getByLabel("Причина мута").fill("Флуд");
    await punishment.getByText("Выдать мут").click();
    await punishment.waitFor({ state: "hidden" });
    await splash.locator(".talk input").fill("Удаляю своё сообщение");
    await splash.locator(".talk input").press("Enter");
    const ownPost = splash
      .locator(".chat-line")
      .filter({ hasText: "Удаляю своё сообщение" });
    await ownPost.click();
    await punishment.getByText("Удалить сообщение", { exact: true }).click();
    await punishment
      .getByText("Вы действительно хотите удалить сообщение?", { exact: true })
      .waitFor();
    await punishment.getByText("Нет", { exact: true }).click();
    await ownPost.click();
    await punishment.getByText("Удалить сообщение", { exact: true }).click();
    await punishment.getByText("Да", { exact: true }).click();
    await ownPost.waitFor({ state: "detached" });
    const announcement = splash.locator(".mute-announcement .message-text");
    await announcement.waitFor();
    assert.equal(
      await announcement.innerText(),
      "Тест запуска получил мут на 5 мин от модератора #1 по причине «Флуд»",
    );
    await splash.goto(firstLaunch);
    const notice = splash.locator(".mute-notice");
    await notice.getByText("Вам выдан мут на 5 мин").waitFor();
    await notice.getByText("Причина — Флуд").waitFor();
    await notice.getByText("Понятно").click();
    await notice.waitFor({ state: "detached" });
    await splash.reload();
    await splash.locator("main .oc-home").waitFor();
    assert.equal(await notice.count(), 0);
    await splash.getByText("Чат", { exact: true }).click();
    const countdown = splash.getByRole("timer");
    const start = await countdown.innerText();
    assert.match(start, /^До конца мута 00:0[0-5]:[0-5][0-9]$/);
    assert.equal(await splash.locator(".talk form").count(), 0);
    await splash.waitForFunction(
      (first) => document.querySelector(".mute-countdown")?.innerText < first,
      start,
      { timeout: 4000 },
    );
    await splash.getByLabel("Переключить чат").click();
    await splash
      .locator(".channel-title")
      .filter({ hasText: "Радиоволна" })
      .click();
    await splash.locator(".talk input").waitFor();
    await splash.getByLabel("Переключить чат").click();
    await splash
      .locator(".channel-title")
      .filter({ hasText: "Орбита" })
      .click();
    await countdown.waitFor();
    const moderator = await connect((await auth(vk)).token);
    const activeMute = moderator.s.admin.penalties.find(
      (p) => p.kind === "mute" && p.topic === 0 && p.reason === "Флуд",
    );
    await act(moderator, "admin", {
      action: "revoke",
      key: activeMute.id,
      reason: "Проверка",
    });
    await splash.locator(".talk input").waitFor();
    assert.equal(await countdown.count(), 0);
    moderator.disconnect();
    await splash.close();
    console.log(
      "Launch: retry, maintenance, slow network, VK onboarding and returning user, resume OK",
    );
    const pages = await Promise.all(
      [11, 12, 13, 14].map(async (i) => {
        const p = await browser.newPage({
          hasTouch: true,
          viewport: { width: 390, height: 844 },
        });
        p.on("pageerror", (e) => errors.push(e.message));
        p.setDefaultTimeout(5000);
        // Exercise the local fallback without external VK ID requests.
        await p.route("**/auth/vk/onetap", (route) =>
          route.fulfill({ status: 503 }),
        );
        await p.goto(url);
        await p.getByText("Войти через VK", { exact: true }).waitFor();
        await auth(reg(i));
        await p.goto(url + "/?" + reg(i).launch);
        await p.locator("main .oc-home").waitFor();
        assert.equal(await p.locator(".staff-banner").count(), 0);
        await p.screenshot({ path: ".test-live" + i + ".png" });
        await p.getByText("Чат", { exact: true }).click();
        return p;
      }),
    );
    const chat = pages[0];
    await chat.locator(".public-chat form").waitFor();
    assert.equal(await chat.locator(".public-chat h3").count(), 0);
    await chat.setViewportSize({ width: 375, height: 510 });
    await chat.waitForFunction(
      () =>
        Math.abs(
          document.querySelector(".public-chat form").getBoundingClientRect()
            .bottom -
            document.querySelector(".oc-nav").getBoundingClientRect().top,
        ) < 2 &&
        document.querySelector(".oc-nav").getBoundingClientRect().bottom ===
          innerHeight,
    );
    await chat.setViewportSize({ width: 390, height: 844 });
    await pages[0].locator(".talk input").fill("Онлайн работает");
    await pages[0]
      .getByRole("button", { name: "Отправить", exact: true })
      .click();
    await pages[1].getByText("Онлайн работает").waitFor();
    const recipient = pages[1];
    const friendsTab = async (p) =>
      p.locator(".oc-nav").getByText("Друзья", { exact: true }).click();
    async function checkCopy(page, line, expected) {
      await page.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (text) => {
              window.copied = text;
            },
          },
        }),
      );
      assert(
        await line.evaluate(
          (el) =>
            el.querySelector("time").getBoundingClientRect().left >=
              el.querySelector(".message-text").getBoundingClientRect().right &&
            getComputedStyle(el).borderTopWidth === "1px" &&
            !el.querySelector("img"),
        ),
      );
      const stamp = await line.locator("time").innerText();
      await line.click();
      const actions = page.locator(".chat-actions");
      await actions.getByText("Скопировать", { exact: true }).click();
      await actions.getByText("Скопировано", { exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => window.copied),
        expected.replace("TIME", stamp),
      );
      await actions.getByLabel("Закрыть").click();
    }
    const original = recipient
      .locator(".chat-line")
      .filter({ hasText: "Онлайн работает" });
    await checkCopy(recipient, original, "Игрок 11 TIME: Онлайн работает");
    await original.click();
    const menu = recipient.locator(".chat-actions");
    await menu.getByText("Ответить").click();
    const tag = recipient.locator(".reply-tag");
    assert.equal(await tag.innerText(), "Игрок ×");
    await recipient.locator(".talk input").fill("Привет!");
    await recipient.locator(".talk input").press("Enter");
    await chat.locator(".chat-line strong").waitFor();
    assert.match(
      await chat.locator(".chat-line .message-text").last().innerText(),
      /^Игрок 12 вам: Привет!$/,
    );
    for (const viewer of [recipient, pages[2]])
      await viewer.getByText("Игрок 12 для Игрок 11: Привет!").waitFor();
    await checkCopy(
      chat,
      chat.locator(".chat-line").last(),
      "Игрок 12 для Игрок 11 TIME: Привет!",
    );
    await chat.screenshot({ path: ".test-lines.png" });
    await tag.click();
    await recipient.locator(".talk input").fill("Для всех");
    await recipient.locator(".talk input").press("Enter");
    await chat.getByText("Игрок 12: Для всех").waitFor();
    await original.click();
    assert.equal(await menu.getByText("Удалить сообщение").count(), 0);
    assert.equal(await menu.getByText("Наказать").count(), 0);
    await menu.getByText("Пожаловаться").click();
    for (const reason of ["Флуд", "Неадекватное поведение", "Реклама", "Интим"])
      await menu.getByText(reason, { exact: true }).waitFor();
    await menu.getByText("Назад").click();
    await menu.getByText("Ответить").waitFor();
    await menu.getByText("Назад").click();
    await menu.waitFor({ state: "hidden" });
    await original.click();
    await recipient.mouse.click(4, 4);
    await menu.waitFor({ state: "hidden" });
    await original.click();
    await menu.getByText("Пожаловаться").click();
    await menu.getByText("Реклама").click();
    await menu.getByText("Жалоба сохранена").waitFor();
    await menu.getByLabel("Закрыть").click();
    await original.click();
    await menu.getByText("Профиль").click();
    await recipient.locator(".visitor h2").waitFor();
    assert.equal(await recipient.locator(".visitor-grid > div").count(), 18);
    await recipient.screenshot({ path: ".test-profile.png" });
    await recipient.getByText("Лайк", { exact: true }).click();
    await recipient.getByText("Дизлайк").click();
    await recipient.getByText("В друзья", { exact: true }).click();
    await recipient.getByText("Убрать из друзей").waitFor();
    await friendsTab(recipient);
    await recipient.locator("main .row").first().waitFor();
    await recipient.getByLabel("Личные сообщения", { exact: true }).click();
    await recipient.getByText("Нет сообщений", { exact: true }).waitFor();
    assert.equal(await recipient.locator("main button").count(), 0);
    await friendsTab(recipient);
    await friendsTab(chat);
    await chat.getByText("Нет друзей", { exact: true }).waitFor();
    await chat.getByLabel("Уведомления", { exact: true }).click();
    await chat.getByText("Добавил вас", { exact: true }).click();
    await chat.getByText("В друзья").click();
    await chat.getByText("Убрать из друзей").waitFor();
    for (const p of [chat, recipient]) {
      await friendsTab(p);
      await p.locator("main .row").first().waitFor();
      assert.equal(await p.locator("main .row").count(), 1);
      await p.locator(".oc-nav").getByText("Чат", { exact: true }).click();
    }

    const checkFlat = async (page, selector) => {
      const style = await page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.borderTopWidth, s.backgroundColor, s.overscrollBehaviorY];
        });
      assert.deepEqual(style, ["0px", "rgba(0, 0, 0, 0)", "none"]);
    };
    await checkFlat(chat, ".public-chat .talk");
    await friendsTab(chat);
    await checkFlat(chat, "main .flat-list");
    await chat.locator("main .row").click();
    await chat.getByText("Написать", { exact: true }).click();
    await checkFlat(chat, ".private-chat .talk");
    async function reconnectWithDraft(field) {
      await field.fill("Черновик");
      await chat.context().setOffline(true);
      await chat.getByText("Соединение потеряно", { exact: true }).waitFor();
      await chat.context().setOffline(false);
      await chat.getByText("Восстановить соединение", { exact: true }).click();
      await chat.locator(".net-retry").waitFor({ state: "detached" });
      assert.equal(await field.inputValue(), "Черновик");
    }
    await reconnectWithDraft(chat.locator(".private-chat input"));
    for (let n = 0; n < 6; n++) {
      const body = "Тест " + n + "а".repeat(280);
      await chat.locator(".talk input").fill(body);
      await chat.locator(".talk input").press("Enter");
      await chat.getByText(body, { exact: true }).waitFor();
    }
    assert.match(
      await chat
        .locator(".private-chat .chat-line .message-text")
        .first()
        .innerText(),
      /^Игрок 11: Тест/,
    );
    await checkCopy(
      chat,
      chat.locator(".private-chat .chat-line").first(),
      "Игрок 11 TIME: Тест 0" + "а".repeat(280),
    );
    const bounds = await chat.locator(".talk>div").evaluate((el) => {
      const form = el.nextElementSibling;
      const bottom = form.getBoundingClientRect().bottom;
      el.scrollTop = -200;
      const top = el.scrollTop;
      el.scrollTop = el.scrollHeight + 100;
      return [
        getComputedStyle(el).overscrollBehaviorY,
        top,
        el.scrollTop > 0,
        el.scrollWidth <= el.clientWidth,
        bottom === form.getBoundingClientRect().bottom,
        Math.abs(
          bottom -
            document.querySelector(".oc-nav").getBoundingClientRect().top,
        ) < 2,
      ];
    });
    assert.deepEqual(bounds, ["none", 0, true, true, true, true]);
    await chat.screenshot({ path: ".test-direct.png" });
    await chat.locator(".conversation-name").click();
    await chat.locator(".visitor h2").getByText("Игрок 12").waitFor();
    await chat.getByText("Написать", { exact: true }).click();
    await chat.locator(".conversation-back").click();
    await checkFlat(chat, "main .flat-list");
    await chat.getByLabel("Уведомления", { exact: true }).click();
    await checkFlat(chat, "main .flat-list");
    await chat.locator(".oc-nav").getByText("Чат", { exact: true }).click();
    const switcher = chat.getByLabel("Переключить чат");
    await switcher.click();
    const directory = chat.locator("dialog.directory");
    assert.equal(await directory.locator(".channel-row button").count(), 9);
    assert(
      await directory.evaluate((d) => {
        d.scrollTop = d.scrollHeight;
        return (
          document.activeElement.id === "channel-directory-title" &&
          getSelection().isCollapsed
        );
      }),
    );
    await directory.getByLabel("Закрыть список").click();
    await switcher.click();
    assert.equal(await chat.locator(".channel-title").count(), 9);
    await chat.screenshot({ path: ".test-channels.png" });
    await chat
      .locator(".channel-title")
      .filter({ hasText: "Радиоволна" })
      .click();
    await chat.getByText("Здесь пока нет сообщений").waitFor();
    await chat.locator(".talk input").fill("В другом канале");
    await chat.locator(".talk input").press("Enter");
    await chat.getByText("В другом канале").waitFor();
    assert.equal(await pages[1].getByText("В другом канале").count(), 0);
    await pages[1].getByLabel("Переключить чат").click();
    await pages[1]
      .locator(".channel-title")
      .filter({ hasText: "Радиоволна" })
      .click();
    await pages[1].getByText("В другом канале").waitFor();
    await switcher.click();
    await chat.locator(".channel-title").filter({ hasText: "Орбита" }).click();
    await chat.getByText("Онлайн работает").waitFor();
    for (const p of pages) {
      await p.getByText("Играть", { exact: true }).click();
      await p.getByText("Бутылочка", { exact: true }).click();
      assert.equal(await p.locator(".talk").count(), 0);
      await p.getByText("Быстрая игра").click();
      await p.locator(".bt-room").waitFor();
      if (p === pages[0]) {
        await p.getByLabel("Меню комнаты").click();
        await p.getByRole("button", { name: "Сменить стол" }).click();
        await p.getByText("Нет других свободных столов с игроками").waitFor();
        assert(await p.locator(".bt-room").isVisible());
      }
      if (p === pages[2]) {
        await p.getByText("Ждём других", { exact: true }).waitFor();
        await p.locator(".bt-seat").first().tap();
        await p.locator(".visitor h2").getByText("Игрок 11").waitFor();
        const wallet = p.locator(".oc-head .wallet");
        assert(
          await wallet.evaluate(
            (el) =>
              getComputedStyle(el).whiteSpace === "nowrap" &&
              el.scrollWidth <= el.clientWidth &&
              el.scrollHeight <= el.clientHeight &&
              el.getBoundingClientRect().right <=
                el.nextElementSibling.getBoundingClientRect().left,
          ),
        );
        await p.screenshot({ path: ".test-wallet.png" });
        await p.getByLabel("Увеличить аватар").tap();
        const photo = p.locator(".avatar-gallery");
        assert(await photo.evaluate((el) => document.activeElement === el));
        const backArrow = photo.getByRole("button", { name: "Назад" });
        assert.equal(await backArrow.innerText(), "");
        assert.equal(await backArrow.locator("svg").count(), 1);
        await p.screenshot({ path: ".test-gallery-arrow.png" });
        assert.deepEqual(await photo.boundingBox(), {
          x: 0,
          y: 0,
          width: 390,
          height: 844,
        });
        await photo.locator(".gallery-back").tap();
        await p.locator(".visitor h2").waitFor();
        await p.getByLabel("Вернуться в игру").tap();
        await p.locator(".bt-room").waitFor();
      }
    }
    await Promise.all(
      pages.map((p) => p.locator(".bt-seat.current").waitFor()),
    );

    const current = await Promise.all(
      pages.map((p) => p.locator(".bt-spin.ready").count()),
    );
    assert.equal(
      current.reduce((x, y) => x + y, 0),
      1,
    );
    const spinButton = pages[current.indexOf(1)].locator(".bt-spin.ready");
    assert.equal(
      await spinButton.evaluate(
        (el) => getComputedStyle(el).webkitTapHighlightColor,
      ),
      "rgba(0, 0, 0, 0)",
    );
    await spinButton.tap();
    await Promise.all(
      pages.map((p) => p.locator('.bt-room[data-phase="spin"]').waitFor()),
    );
    await reconnectWithDraft(chat.getByLabel("Сообщение в комнату"));
    await chat.getByLabel("Сообщение в комнату").fill("Привет за столом");
    await chat.getByLabel("Отправить в комнату").click();
    await pages[1]
      .locator(".bt-chat .chat-line")
      .filter({ hasText: "Привет за столом" })
      .click();
    const roomMenu = pages[1].locator(".bt-chat .chat-actions");
    for (const text of [
      "Скопировать",
      "Профиль",
      "Пожаловаться",
      "Подарок",
      "Упомянуть",
      "Ответить",
    ])
      await roomMenu.getByText(text, { exact: true }).waitFor();
    await roomMenu.getByText("Ответить").click();
    await pages[1].getByLabel("Сообщение в комнату").fill("Ответ за столом");
    await pages[1].getByLabel("Отправить в комнату").click();
    await chat
      .locator(".bt-chat strong")
      .filter({ hasText: "Ответ за столом" })
      .waitFor();
    await Promise.all(
      pages.map((p) => p.locator(".bt-decision").waitFor({ timeout: 16000 })),
    );
    const pair = await Promise.all(
      pages.map((p) => p.getByText("Поцеловать", { exact: true }).count()),
    );
    assert.equal(
      pair.reduce((x, y) => x + y, 0),
      2,
    );
    const first = pages[pair.indexOf(1)],
      second = pages[pair.lastIndexOf(1)];
    assert(
      (await first.locator(".bt-decision button").first().boundingBox())
        .height === 24,
    );
    await first.screenshot({ path: ".test-bottle-pair.png" });
    await first.getByText("Поцеловать", { exact: true }).click();
    await first.getByText("Ждём выбора партнёра").waitFor();
    await second.getByText("Поцеловать", { exact: true }).click();
    await Promise.all(pages.map((p) => p.locator(".bt-kiss").waitFor()));
    assert.equal(await first.locator(".bt-state").count(), 0);
    await first.waitForFunction(() => {
      const seats = document.querySelectorAll(".bt-seat.paired");
      return (
        seats.length === 2 &&
        Math.abs(seats[0].offsetLeft - seats[1].offsetLeft) <
          document.querySelector(".bt-board").offsetWidth * 0.23 &&
        document.querySelector(".bt-kiss")?.getBoundingClientRect().width > 45
      );
    });
    await first.screenshot({ path: ".test-bottle-kiss.png" });
    const spacing = () =>
      first
        .locator(".bt-seat.paired")
        .evaluateAll((nodes) =>
          Math.abs(nodes[0].offsetLeft - nodes[1].offsetLeft),
        );
    const together = await spacing();
    await first.waitForFunction(
      () =>
        Number(getComputedStyle(document.querySelector(".bt-arrows")).opacity) >
        0.98,
    );
    assert.equal(await first.locator(".bt-arrows .bt-arc").count(), 2);
    assert((await spacing()) > together * 1.7);
    await first.waitForTimeout(260);
    await first.screenshot({ path: ".test-bottle-arrows.png" });
    await pages[(current.indexOf(1) + 1) % pages.length]
      .locator(".bt-spin.ready")
      .waitFor({ timeout: 5000 });
    // Resize the same active session. The table must stay mounted on the same server room.
    await chat.setViewportSize({ width: 910, height: 700 });
    await chat.locator(".pc.playing .bt-room").waitFor();
    const seat = chat.locator(".pc .bt-seat").first();
    const position = await seat.boundingBox();
    await seat.hover();
    assert.deepEqual(await seat.boundingBox(), position);
    await chat.locator(".pc-tools button").nth(1).click();
    await chat.locator(".pc-details button").first().click();
    await chat.locator(".pc-overlay .visitor").waitFor();
    await chat.locator(".pc-overlay-back").click();
    await chat.locator('.pc-nav button[title="Главная"]').click();
    await chat.locator(".pc-return").click();
    await chat.locator(".pc.playing .bt-room").waitFor();
    await chat.setViewportSize({ width: 390, height: 844 });
    await chat.locator("#root > main .bt-room").waitFor();
    assert.equal(await chat.locator(".pc").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Four independent Edge windows: chat and a full bottle turn OK",
    );
  }
} finally {
  await browser?.close();
  await stop();
  rmSync(root, { recursive: true, force: true });
}

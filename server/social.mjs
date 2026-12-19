import { one, all, run } from "./database.mjs";
const requireValue = (x, msg = "Действие недоступно") => {
  if (!x) throw Error(msg);
};
export function photoURL(input) {
  try {
    const u = new URL(input);
    if (
      input.length <= 2048 &&
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /\.(userapi\.com|vkuserphoto\.ru|vk\.com|vk\.ru)$/.test(u.hostname)
    )
      return u.href;
  } catch {}
  return null;
}
const statuses = ["Влюблённые", "Встречаются", "Супруги"];
export async function guardInteraction(id, to) {
  requireValue(
    !(await one(
      "SELECT 1 FROM orbita.profile_edges WHERE kind='block' AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))",
      id,
      to,
      to,
      id,
    )),
    "Взаимодействие ограничено",
  );
}
export async function interact(id, b, { alert, credit }) {
  const to = b.to,
    now = Date.now(),
    action = b.action;
  requireValue(
    Number.isSafeInteger(to) &&
      to !== id &&
      (await one("SELECT id FROM orbita.account WHERE id=?", to)),
  );
  const { name } = await one("SELECT name FROM orbita.account WHERE id=?", id);
  const lo = Math.min(to, id),
    hi = Math.max(to, id);
  if (action === "report") {
    requireValue(
      [
        "Флуд",
        "Неадекватное поведение",
        "Реклама",
        "Интим",
        "Нарушение в профиле",
      ].includes(b.reason),
    );
    await run(
      "INSERT INTO orbita.staff_cases(id,kind,author,target,body,stamp) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,stamp=excluded.stamp,assignee=0,closed=0",
      "profile-" + id + "-" + to,
      "report",
      id,
      to,
      "Профиль · " +
        b.reason +
        " " +
        String(b.comment || "")
          .trim()
          .slice(0, 300),
      now,
    );
    return;
  }
  if (action === "block") {
    await run(
      "INSERT INTO orbita.profile_edges VALUES(?,?,'block') ON CONFLICT DO NOTHING",
      id,
      to,
    );
    await run(
      "DELETE FROM orbita.relationships WHERE lo=? AND hi=? AND started IS NULL",
      lo,
      hi,
    );
    await run(
      "UPDATE orbita.relationships SET proposal=NULL,proposer=NULL WHERE lo=? AND hi=?",
      lo,
      hi,
    );
    return;
  }
  if (action === "unblock" || action === "unlike")
    return run(
      "DELETE FROM orbita.profile_edges WHERE sender=? AND recipient=? AND kind=?",
      id,
      to,
      action === "unblock" ? "block" : "like",
    );
  if (action === "end")
    return run("DELETE FROM orbita.relationships WHERE lo=? AND hi=?", lo, hi);
  await guardInteraction(id, to);
  if (action === "like") {
    if (
      (
        await run(
          "INSERT INTO orbita.profile_edges VALUES(?,?,'like') ON CONFLICT DO NOTHING",
          id,
          to,
        )
      ).changes
    ) {
      const mutual = await one(
        "SELECT 1 FROM orbita.profile_edges WHERE sender=? AND recipient=? AND kind='like'",
        to,
        id,
      );
      await alert(
        to,
        mutual ? "Взаимный лайк · " + name : name + " поставил вам лайк",
      );
    }
    return;
  }
  if (action === "transfer") {
    requireValue(
      Number.isSafeInteger(b.amount) &&
        b.amount > 0 &&
        b.amount <= 2147483647 &&
        typeof b.key === "string" &&
        b.key.length === 36,
      "Введите целое положительное число",
    );
    await credit(id, -b.amount, "Перевод → " + to, "send:" + b.key);
    await credit(
      to,
      b.amount,
      "Перевод от " + name,
      "receive:" + id + ":" + b.key,
    );
    await alert(to, name + " передал вам " + b.amount + " OC");
    return;
  }
  const rel = await one(
    "SELECT * FROM orbita.relationships WHERE lo=? AND hi=?",
    lo,
    hi,
  );
  if (action === "decline") {
    requireValue(rel?.proposer);
    if (!rel.started)
      return run(
        "DELETE FROM orbita.relationships WHERE lo=? AND hi=?",
        lo,
        hi,
      );
    return run(
      "UPDATE orbita.relationships SET proposer=NULL,proposal=NULL WHERE lo=? AND hi=?",
      lo,
      hi,
    );
  }
  if (!rel?.started) {
    for (const x of [id, to])
      requireValue(
        (
          await one(
            "SELECT count(*) AS n FROM orbita.relationships WHERE (lo=? OR hi=?) AND started IS NOT NULL",
            x,
            x,
          )
        ).n < 15,
        "Лимит отношений — 15 партнёров",
      );
  }
  if (action === "upgrade") {
    requireValue(rel?.started && !rel.proposer);
    await run(
      "UPDATE orbita.relationships SET proposer=?,proposal=? WHERE lo=? AND hi=?",
      id,
      "Повышение уровня",
      lo,
      hi,
    );
    await alert(to, name + " предлагает повысить уровень отношений");
  } else if (action === "propose") {
    requireValue(
      !rel?.proposer && statuses.includes(b.status) && b.status !== rel?.status,
    );
    await run(
      "INSERT INTO orbita.relationships(lo,hi,proposer,proposal) VALUES(?,?,?,?) ON CONFLICT(lo,hi) DO UPDATE SET proposer=excluded.proposer,proposal=excluded.proposal",
      lo,
      hi,
      id,
      b.status,
    );
    if (!rel?.started)
      await run(
        "INSERT INTO orbita.interests VALUES(?,?,?,?) ON CONFLICT(sender,recipient) DO UPDATE SET last_at=excluded.last_at",
        id,
        to,
        now,
        now,
      );
    await alert(to, name + " предлагает отношения · " + b.status);
  } else if (action === "accept") {
    requireValue(rel?.proposer === to);
    if (rel.proposal === "Повышение уровня")
      await run(
        "UPDATE orbita.relationships SET level=level+1,proposer=NULL,proposal=NULL WHERE lo=? AND hi=?",
        lo,
        hi,
      );
    else
      await run(
        "UPDATE orbita.relationships SET started=COALESCE(started,?),status=proposal,proposal=NULL,proposer=NULL WHERE lo=? AND hi=?",
        now,
        lo,
        hi,
      );
    await alert(to, name + " принял(а) предложение · " + rel.proposal);
  } else requireValue(false);
}
export function age(b) {
  const [d, m, y] = String(b).split(".").map(Number);
  const now = new Date(Date.now() + 10800000);
  const years =
    now.getUTCFullYear() -
    y -
    Number((now.getUTCMonth() + 1) * 100 + now.getUTCDate() < m * 100 + d);
  return years > 0 && years <= 120 ? years : null;
}
export async function viewProfile(id, to) {
  const [info, edges, partners, totals] = await Promise.all([
    one(
      `SELECT a.id,p.photo,p.color,p.cover,p.online_ms,p.last_seen,o.birthday,
(SELECT count(*) FROM orbita.profile_edges WHERE recipient=a.id AND kind='like') AS likes,
(SELECT count(*) FROM orbita.ledger WHERE uid=a.id AND operation LIKE 'gift:%') AS sent,
(SELECT count(*) FROM orbita.ledger WHERE operation LIKE 'gift:%' AND label LIKE '% → '||a.id) AS received,
(SELECT count(*) FROM orbita.profile_data WHERE inviter=a.id) AS invites,
(SELECT count(*) FROM orbita.missions WHERE category='main') AS missions,
(SELECT count(*) FROM orbita.mission_progress g JOIN orbita.missions m ON m.code=g.code WHERE g.uid=a.id AND m.category='main') AS completed
FROM orbita.account a LEFT JOIN orbita.profile_data p ON p.uid=a.id LEFT JOIN orbita.onboarding o ON o.uid=a.id WHERE a.id=?`,
      to,
    ),
    all(
      "SELECT sender,kind FROM orbita.profile_edges WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)",
      id,
      to,
      to,
      id,
    ),
    all(
      "SELECT lo,hi,status,started,proposer,proposal FROM orbita.relationships WHERE (lo=? OR hi=?) AND (started IS NOT NULL OR lo=? OR hi=?) ORDER BY started",
      to,
      to,
      id,
      id,
    ),
    all(
      "SELECT metric,SUM(amount) AS total FROM orbita.game_events WHERE uid=? GROUP BY metric",
      to,
    ),
  ]);
  if (!info) return null;
  const stats = Array(12).fill(0);
  for (const row of totals) stats[row.metric] = Number(row.total);
  stats.push(
    info.likes,
    info.sent,
    info.received,
    (info.missions ? Math.round((info.completed * 100) / info.missions) : 0) +
      "%",
    Math.floor(info.online_ms / 60000),
    info.invites,
  );
  const edge = (x, k) => edges.some((e) => e.sender === x && e.kind === k);
  return {
    id: to,
    age: age(info.birthday),
    photo: info.photo,
    color: info.color,
    cover: info.cover,
    last: info.last_seen,
    stats,
    liked: edge(id, "like"),
    likesMe: edge(to, "like"),
    blocked: edge(id, "block"),
    restricted: edges.some((e) => e.kind === "block"),
    partners: partners
      .filter((x) => x.started)
      .map((x) => ({
        id: x.lo === to ? x.hi : x.lo,
        status: x.status,
        started: x.started,
      })),
    relation: partners.find((x) => x.lo === id || x.hi === id),
  };
}
const sessions = new Map();
export function startPresence(id) {
  if (!sessions.has(id)) sessions.set(id, Date.now());
}
export async function flushPresence(present) {
  const now = Date.now(),
    values = [],
    args = [];
  for (const [id, start] of sessions) {
    if (present.has(id) && now - start < 15000) continue;
    values.push("(?,?,?)");
    args.push(id, now - start, now);
    if (present.has(id)) sessions.set(id, now);
    else sessions.delete(id);
  }
  if (values.length)
    await run(
      "INSERT INTO orbita.profile_data(uid,online_ms,last_seen) VALUES " +
        values.join(",") +
        " ON CONFLICT(uid) DO UPDATE SET online_ms=profile_data.online_ms+excluded.online_ms,last_seen=excluded.last_seen",
      ...args,
    );
}
export async function recordEvents(r) {
  if (!r.metrics?.length) return;
  const entries = r.metrics.splice(0);
  await run(
    "INSERT INTO orbita.game_events(event_id,uid,metric,amount) VALUES " +
      entries.map(() => "(?,?,?,?)").join(",") +
      " ON CONFLICT DO NOTHING",
    ...entries.flat(),
  );
}

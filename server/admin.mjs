import { randomUUID } from "node:crypto";
import { all, one, run } from "./database.mjs";
const allow = (ok, msg = "Нет полномочий") => {
  if (!ok) throw Error(msg);
};
const permissions = (level, founder) => [
  "mute",
  "hide",
  "warn",
  "revoke",
  "resolve",
  "take",
  "reject",
  "transfer",
  ...(level >= 2 ? ["ban", "task"] : []),
  ...(level >= 3 ? ["role", "suspend", "closeRoom", "audit"] : []),
  ...(founder ? ["deputy", "configure"] : []),
];
const active = (s, now) => s && s.suspended <= now;
const canHandle = (item, s, roles) => {
  const target = roles.get(item.target)?.level || 0;
  if (item.kind === "task") return item.assignee === s.uid;
  if (item.target === s.uid || item.author === s.uid) return false;
  if (s.level === 4) return true;
  if (item.kind === "appeal") return s.level >= 3;
  if (item.kind === "management") return s.level === 4;
  if (item.kind === "transfer") return s.level === 2 && s.level > target;
  if (target) return s.level === 4 || (s.level === 3 && target < 3);
  return s.level === 2 || s.level === 3;
};
export async function adminState(viewers = []) {
  const now = Date.now();
  const [staff, restrictions] = await Promise.all([
    all("SELECT * FROM orbita.staff"),
    all("SELECT * FROM orbita.restrictions WHERE expires>?", now),
  ]);
  const roles = new Map(staff.map((s) => [s.uid, s]));
  const enabled = staff.filter((s) => active(s, now));
  const [cases, history, past, expired, controls] = enabled.length
    ? await Promise.all([
        all(
          "SELECT c.*,COALESCE(m.body,t.body) AS evidence FROM orbita.staff_cases c LEFT JOIN orbita.messages m ON c.topic=0 AND c.message_id=m.id AND m.recipient IS NULL LEFT JOIN orbita.topic_messages t ON c.topic=t.topic AND c.message_id=t.id WHERE c.closed=0 ORDER BY c.stamp",
        ),
        all("SELECT * FROM orbita.staff_log ORDER BY stamp DESC LIMIT 100"),
        all(
          "SELECT * FROM orbita.staff_cases WHERE closed<>0 ORDER BY stamp DESC LIMIT 100",
        ),
        all(
          "SELECT * FROM orbita.restrictions WHERE expires<=? ORDER BY stamp DESC LIMIT 100",
          now,
        ),
        all("SELECT * FROM orbita.app_controls"),
      ])
    : [[], [], [], [], []];
  const focus = [
    ...new Set(
      viewers
        .filter((c) => active(roles.get(c.data.uid), now))
        .map((c) => c.data.review)
        .filter(Boolean),
    ),
  ];
  const records = new Map();
  if (focus.length) {
    const ids = focus.map(() => "?").join(",");
    const [oldCases, oldPenalties] = await Promise.all([
      all(
        "SELECT c.*,COALESCE(m.body,t.body) AS evidence FROM orbita.staff_cases c LEFT JOIN orbita.messages m ON c.topic=0 AND c.message_id=m.id AND m.recipient IS NULL LEFT JOIN orbita.topic_messages t ON c.topic=t.topic AND c.message_id=t.id WHERE c.closed<>0 AND c.kind='report' AND c.target IN (" +
          ids +
          ") ORDER BY c.stamp DESC",
        ...focus,
      ),
      all(
        "SELECT * FROM orbita.restrictions WHERE expires<=? AND target IN (" +
          ids +
          ") ORDER BY stamp DESC",
        now,
        ...focus,
      ),
    ]);
    for (const target of focus)
      records.set(target, {
        reports: oldCases.filter((x) => x.target === target),
        expired: oldPenalties.filter((x) => x.target === target),
      });
  }
  const access = (id, review) => {
    const mine = restrictions.filter((x) => x.target === id);
    const s = roles.get(id);
    if (!active(s, now)) return { admin: null, restrictions: mine };
    const extra = records.get(review);
    const queue = cases.filter((c) => canHandle(c, s, roles));
    return {
      restrictions: mine,
      admin: {
        ...s,
        permissions: permissions(s.level, s.is_founder),
        staff: staff.map(({ uid, level, scope, suspended, is_founder }) => ({
          uid,
          level,
          scope,
          suspended,
          is_founder,
        })),
        queue,
        record: extra
          ? {
              id: review,
              reports: extra.reports.filter((c) => canHandle(c, s, roles)),
              expired: extra.expired.filter(
                (x) =>
                  x.actor === id || (roles.get(x.actor)?.level || 0) < s.level,
              ),
            }
          : null,
        count: queue.length,
        past: past.filter((c) => canHandle(c, s, roles)),
        expired: expired.filter(
          (x) => x.actor === id || (roles.get(x.actor)?.level || 0) < s.level,
        ),
        controls: s.is_founder
          ? Object.fromEntries(controls.map((x) => [x.setting, !!x.paused]))
          : undefined,
        history: history.filter((x) => s.level >= 3 || x.actor === id),
        penalties: restrictions.filter(
          (x) => x.actor === id || (roles.get(x.actor)?.level || 0) < s.level,
        ),
      },
    };
  };
  access.staff = enabled;
  return access;
}
export async function reportCase(id, b, author, now) {
  await run(
    "INSERT INTO orbita.staff_cases(id,kind,author,target,topic,message_id,body,stamp) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,stamp=excluded.stamp,assignee=0,closed=0",
    "report-" + id + "-" + b.topic + "-" + b.messageId,
    "report",
    id,
    author,
    b.topic,
    b.messageId,
    b.reason,
    now,
  );
}
export async function manage(
  id,
  b,
  { rooms, drop, alert, publicAuthor, topics },
) {
  const now = Date.now(),
    action = b.action;
  const roles = new Map(
    (await all("SELECT * FROM orbita.staff")).map((x) => [x.uid, x]),
  );
  const s = roles.get(id);
  const reason =
    typeof b.reason === "string" ? b.reason.trim().slice(0, 300) : "";
  let target = b.target,
    detail = reason;
  const ticket = async (kind, assignee = 0) =>
    run(
      "INSERT INTO orbita.staff_cases(id,kind,author,target,assignee,body,stamp) VALUES(?,?,?,?,?,?,?)",
      randomUUID(),
      kind,
      id,
      target,
      assignee,
      reason,
      now,
    );
  if (action === "appeal") {
    const penalty = await one(
      "SELECT * FROM orbita.restrictions WHERE id=? AND target=? AND expires>?",
      b.key,
      id,
      now,
    );
    allow(penalty && reason);
    target = penalty.actor;
    await run(
      "INSERT INTO orbita.staff_cases(id,kind,author,target,body,stamp) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      "appeal-" + penalty.id,
      "appeal",
      id,
      target,
      reason,
      now,
    );
    return;
  }
  allow(active(s, now) && permissions(s.level, s.is_founder).includes(action));
  if (action === "configure") {
    allow(
      reason &&
        ["chat", "rent"].includes(b.setting) &&
        typeof b.paused === "boolean",
    );
    await run(
      "INSERT INTO orbita.app_controls VALUES(?,?) ON CONFLICT(setting) DO UPDATE SET paused=excluded.paused",
      b.setting,
      +b.paused,
    );
    target = id;
    detail =
      (b.setting === "chat" ? "Публичные чаты" : "Аренда комнат") +
      (b.paused ? " приостановлено" : " возобновлено") +
      " · " +
      reason;
  } else if (["resolve", "reject", "take"].includes(action)) {
    const item = await one(
      "SELECT * FROM orbita.staff_cases WHERE id=? AND closed=0",
      b.key,
    );
    allow(item && canHandle(item, s, roles) && reason);
    const holder = roles.get(item.assignee);
    allow(
      !item.assignee ||
        item.assignee === id ||
        !active(holder, now) ||
        !canHandle(item, holder, roles) ||
        s.level > holder.level,
      "Обращение уже рассматривается",
    );
    if (action === "take") {
      allow(item.kind !== "task" && item.assignee !== id);
      await run(
        "UPDATE orbita.staff_cases SET assignee=? WHERE id=?",
        id,
        item.id,
      );
      target = item.target;
      detail = item.id;
    } else {
      allow(
        (
          await run(
            "UPDATE orbita.staff_cases SET closed=?,assignee=? WHERE id=? AND closed=0",
            action === "reject" ? 2 : 1,
            id,
            item.id,
          )
        ).changes,
      );
      target = item.author;
      detail = item.id + " · " + reason;
      await alert(
        target,
        (action === "reject"
          ? "Обращение отклонено · "
          : "Обращение рассмотрено · ") + reason,
      );
    }
  } else if (action === "revoke") {
    const p = await one(
      "SELECT * FROM orbita.restrictions WHERE id=? AND expires>?",
      b.key,
      now,
    );
    allow(
      p &&
        reason &&
        (p.actor === id || s.level > (roles.get(p.actor)?.level || 0)),
    );
    target = p.target;
    detail = p.id + " · " + reason;
    await run("UPDATE orbita.restrictions SET expires=? WHERE id=?", now, p.id);
    await alert(target, "Ограничение отменено · " + reason);
  } else {
    allow(reason, "Укажите причину");
    const scoped = s.level >= 3 || s.scope === b.topic;
    if (action === "hide") {
      allow(scoped && Number.isInteger(b.topic) && topics[b.topic]);
      target = await publicAuthor(b.topic, b.messageId);
    }
    let room;
    if (action === "closeRoom") {
      room = rooms.get(b.key);
      allow(room?.meta.owner);
      target = room.meta.owner;
    }
    allow(
      Number.isSafeInteger(target) &&
        target !== id &&
        (await one("SELECT id FROM orbita.account WHERE id=?", target)),
    );
    const t = roles.get(target);
    allow(
      !t?.is_founder &&
        (!t ||
          t.level < s.level ||
          (s.is_founder &&
            t.level === 4 &&
            ["role", "suspend"].includes(action))),
    );
    switch (action) {
      case "role":
        allow(
          Number.isInteger(b.level) &&
            b.level >= 0 &&
            (b.level < s.level || (s.is_founder && b.level === 4)),
        );
        allow(Number.isInteger(b.topic) && topics[b.topic]);
        if (!b.level) {
          allow(t);
          await run("DELETE FROM orbita.staff WHERE uid=?", target);
        } else
          await run(
            "INSERT INTO orbita.staff(uid,level,scope,appointed) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET level=excluded.level,scope=excluded.scope,appointed=excluded.appointed",
            target,
            b.level,
            b.topic,
            now,
          );
        detail =
          (t?.level || 0) +
          " → " +
          b.level +
          " · " +
          topics[b.topic] +
          " · " +
          reason;
        await alert(target, "Изменение должности · " + detail);
        break;
      case "suspend":
        allow(
          t && Number.isInteger(b.hours) && b.hours >= 0 && b.hours <= 8760,
        );
        await run(
          "UPDATE orbita.staff SET suspended=? WHERE uid=?",
          now + b.hours * 3600000,
          target,
        );
        detail = b.hours + " ч · " + reason;
        await alert(
          target,
          b.hours ? "Отстранение · " + detail : "Полномочия восстановлены",
        );
        break;
      case "transfer":
        await ticket(s.level === 1 ? "transfer" : "management");
        break;
      case "task":
        allow(t);
        await ticket("task", target);
        break;
      case "warn":
        await alert(target, "Предупреждение · " + reason);
        break;
      case "hide":
        await run(
          "INSERT INTO orbita.hidden_posts(topic,message_id,stamp) VALUES(?,?,?) ON CONFLICT DO NOTHING",
          b.topic,
          b.messageId,
          now,
        );
        detail = topics[b.topic] + " №" + b.messageId + " · " + reason;
        break;
      case "closeRoom":
        detail = room.id + " · " + reason;
        await drop(room);
        break;
      case "mute":
      case "ban": {
        if (b.caseId) {
          const item = await one(
            "SELECT * FROM orbita.staff_cases WHERE id=? AND closed=0",
            b.caseId,
          );
          allow(
            item &&
              item.target === target &&
              canHandle(item, s, roles) &&
              item.kind !== "task" &&
              (!item.assignee || item.assignee === id),
            "Сначала возьмите обращение на рассмотрение",
          );
          await manage(
            id,
            {
              action: "resolve",
              key: item.id,
              reason: "Нарушение подтверждено, меры приняты",
            },
            { alert },
          );
        }
        const max =
          s.level === 4
            ? 876000
            : action === "ban" && s.level === 3
              ? 8760
              : s.level === 1
                ? 24
                : 720;
        const minutes =
          b.minutes === undefined
            ? Number.isSafeInteger(b.hours)
              ? b.hours * 60
              : NaN
            : b.minutes;
        allow(
          Number.isSafeInteger(minutes) &&
            ((minutes >= 5 && minutes <= max * 60) ||
              (!minutes && s.level === 4)),
          "Недопустимый срок",
        );
        const topic = action === "ban" ? -1 : b.topic;
        allow(
          topic === -1 || (Number.isInteger(topic) && topics[topic] && scoped),
        );
        const end = minutes ? now + minutes * 60000 : 8640000000000000;
        await run(
          "INSERT INTO orbita.restrictions(id,actor,target,kind,topic,expires,reason,stamp) VALUES(?,?,?,?,?,?,?,?)",
          randomUUID(),
          id,
          target,
          action,
          topic,
          end,
          reason,
          now,
        );
        detail =
          (topics[topic] || "Все") +
          " · " +
          (minutes
            ? minutes % 60
              ? minutes + " мин"
              : minutes / 60 + " ч"
            : "бессрочно") +
          " · " +
          reason;
        await alert(
          target,
          (action === "ban" ? "Блокировка" : "Мут") + " · " + detail,
        );
        break;
      }
      default:
        allow(false);
    }
  }
  await run(
    "INSERT INTO orbita.staff_log(id,actor,action,target,detail,stamp) VALUES(?,?,?,?,?,?)",
    randomUUID(),
    id,
    action,
    target,
    detail,
    now,
  );
}

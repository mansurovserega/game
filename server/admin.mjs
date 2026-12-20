import { randomUUID } from "node:crypto";
import { all, one, run } from "./database.mjs";
const allow = (ok, msg = "Нет полномочий") => {
  if (!ok) throw Error(msg);
};
const permissions = (level, founder) => [
  "mute",
  "reset",

  ...(level >= 3
    ? ["warn", "hide", "ban", "game", "post", "coins", "verify"]
    : []),
  "revoke",
  "resolve",
  "take",
  "reject",
  "transfer",
  ...(level >= 2 ? ["audit", "task"] : []),
  ...(level >= 3 ? ["role", "suspend"] : []),
  ...(level === 4 ? ["fullAudit", "permanent"] : []),
  ...(founder ? ["deputy"] : []),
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
// Earlier releases used closed=1 for every resolution and recorded the outcome in the log.
const archivedCases =
  "SELECT c.id,c.kind,c.author,c.target,c.assignee,c.topic,c.message_id,c.body,c.stamp,CASE WHEN c.closed=1 AND c.kind='report' AND EXISTS(SELECT 1 FROM orbita.staff_log l WHERE l.action='resolve' AND l.stamp>=c.stamp AND l.detail=c.id||' · Нарушение подтверждено, меры приняты') THEN 3 ELSE c.closed END AS closed FROM orbita.staff_cases c WHERE c.closed<>0";
const auditSQL =
  "SELECT lr.rank,n.number,l.id,l.actor,l.target,l.stamp,CASE WHEN p.id IS NULL THEN l.action ELSE 'revoke_'||p.kind END AS action,CASE WHEN p.id IS NULL THEN l.detail ELSE substr(l.detail,40) END AS detail FROM orbita.staff_log l LEFT JOIN orbita.log_roles lr ON lr.entry=l.id LEFT JOIN orbita.staff_numbers n ON n.uid=l.actor LEFT JOIN orbita.restrictions p ON l.action='revoke' AND p.id=substr(l.detail,1,36) AND p.target=l.target";
export async function olderAudit(id, b) {
  allow(
    await one(
      "SELECT uid FROM orbita.staff WHERE uid=? AND level=4 AND suspended<=?",
      id,
      Date.now(),
    ),
  );
  allow(
    Number.isSafeInteger(b.stamp) &&
      typeof b.before === "string" &&
      b.before.length <= 128,
  );
  return all(
    auditSQL +
      " WHERE (l.stamp,l.id)<(?,?) ORDER BY l.stamp DESC,l.id DESC LIMIT 101",
    b.stamp,
    b.before,
  );
}
function muteTerm(minutes) {
  if (!minutes) return "бессрочно";
  if (minutes === 43200) return "на 1 месяц";
  if (minutes % 1440 === 0) return "на " + minutes / 1440 + " дн.";
  if (minutes % 60 === 0) return "на " + minutes / 60 + " ч";
  return "на " + minutes + " мин";
}
export async function adminState(viewers = []) {
  const now = Date.now();
  const [staff, restrictions] = await Promise.all([
    all("SELECT * FROM orbita.staff JOIN orbita.staff_numbers USING(uid)"),
    all("SELECT * FROM orbita.restrictions WHERE expires>?", now),
  ]);
  const roles = new Map(staff.map((s) => [s.uid, s]));
  const enabled = staff.filter((s) => active(s, now));
  const [cases, history, past, expired] = enabled.length
    ? await Promise.all([
        all(
          "SELECT c.* FROM orbita.staff_cases c WHERE c.closed=0 ORDER BY c.stamp",
        ),
        all(auditSQL + " ORDER BY l.stamp DESC,l.id DESC LIMIT 100"),
        all(archivedCases + " ORDER BY c.stamp DESC LIMIT 100"),
        all(
          "SELECT * FROM orbita.restrictions WHERE expires<=? ORDER BY stamp DESC LIMIT 100",
          now,
        ),
      ])
    : [[], [], [], []];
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
    const [photos, oldCases, oldPenalties] = await Promise.all([
      all(
        "SELECT uid,pic,slot FROM orbita.pictures WHERE slot>0 AND uid IN (" +
          ids +
          ") ORDER BY slot",
        ...focus,
      ),
      all(
        archivedCases +
          " AND c.kind='report' AND c.target IN (" +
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
        photos: photos.filter((x) => x.uid === target),
        reports: oldCases.filter((x) => x.target === target),
        expired: oldPenalties.filter((x) => x.target === target),
      });
  }
  const access = (id, review) => {
    const mine = restrictions
      .filter((x) => x.target === id)
      .map((x) => {
        if (x.kind !== "mute") return x;
        const { actor, ...penalty } = x;
        return {
          ...penalty,
          term: muteTerm(
            x.expires === 8640000000000000 ? 0 : (x.expires - x.stamp) / 60000,
          ),
        };
      });
    const s = roles.get(id);
    if (!active(s, now)) return { admin: null, restrictions: mine };
    const extra = records.get(review);
    const queue = cases.filter((c) => canHandle(c, s, roles));
    return {
      restrictions: mine,
      admin: {
        ...s,
        permissions: permissions(s.level, s.is_founder),
        staff: staff.map(
          ({ uid, level, scope, suspended, is_founder, number }) => ({
            number,
            uid,
            level,
            scope,
            suspended,
            is_founder,
          }),
        ),
        queue,
        record: extra
          ? {
              id: review,
              photos: extra.photos,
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

        history: history.filter(
          (x) =>
            s.level >= 3 || (s.level === 2 ? x.rank === 1 : x.actor === id),
        ),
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
  { alert, publicMessage, topics, room },
  punished = false,
) {
  const now = Date.now(),
    action = b.action;
  const roles = new Map(
    (
      await all(
        "SELECT * FROM orbita.staff JOIN orbita.staff_numbers USING(uid)",
      )
    ).map((x) => [x.uid, x]),
  );
  const s = roles.get(id);
  const reason =
    typeof b.reason === "string" ? b.reason.trim().slice(0, 300) : "";
  let logged = action,
    target = b.target,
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
  if (["resolve", "reject", "take"].includes(action)) {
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
            punished
              ? 3
              : action === "reject" || item.kind === "report"
                ? 2
                : 1,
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
    logged = "revoke_" + p.kind;
    detail = reason;
    await run("UPDATE orbita.restrictions SET expires=? WHERE id=?", now, p.id);
    await alert(
      target,
      {
        post: "Запрет на должность отменён",
        game: "Запрет на игры отменён",
        verify: "Запрет на верификацию отменён",
        coins: "Запрет на переводы отменён",
        warn: "Предупреждение отменено",
        mute: "Мут отменён",
        ban: "Блокировка отменена",
      }[p.kind] +
        " · " +
        reason,
    );
  } else {
    const scoped = s.level >= 2 || s.scope === -1 || s.scope === b.topic;
    if (action === "hide") {
      allow(scoped && Number.isInteger(b.topic) && topics[b.topic]);
      const original = await publicMessage(b.topic, b.messageId);
      target = original.sender;
      detail =
        topics[b.topic] + " №" + b.messageId + " · «" + original.body + "»";
    } else allow(reason, "Укажите причину");
    allow(
      Number.isSafeInteger(target) &&
        (await one("SELECT id FROM orbita.account WHERE id=?", target)),
    );
    const t = roles.get(target);
    if (action !== "hide")
      allow(
        target !== id &&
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
        const scope = b.level === 1 ? b.topic : -1;
        allow(scope === -1 || (Number.isInteger(scope) && topics[scope]));
        if (b.level === 1 || b.level === 2)
          allow(
            !(await one(
              "SELECT 1 FROM orbita.restrictions WHERE target=? AND kind='post' AND expires>?",
              target,
              now,
            )),
            "Запрещено назначение на должность",
          );
        if (!b.level) {
          allow(t);
          await run("DELETE FROM orbita.staff WHERE uid=?", target);
        } else
          await run(
            "INSERT INTO orbita.staff(uid,level,scope,appointed) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET level=excluded.level,scope=excluded.scope,appointed=excluded.appointed",
            target,
            b.level,
            scope,
            now,
          );
        detail =
          (t?.level || 0) +
          " → " +
          b.level +
          " · " +
          (topics[scope] || "Без привязки") +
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
      case "hide":
        if (room) {
          room.roomChat = room.roomChat.filter((m) => m.id !== b.messageId);
          break;
        }
        await run(
          "INSERT INTO orbita.hidden_posts(topic,message_id,stamp) VALUES(?,?,?) ON CONFLICT DO NOTHING",
          b.topic,
          b.messageId,
          now,
        );

        break;
      case "reset": {
        const field = b.field;
        allow(["photo", "name", "cover", "bio"].includes(field));
        if (field === "name")
          await run(
            "UPDATE orbita.account SET name=? WHERE id=?",
            "Игрок " + target,
            target,
          );
        if (field === "bio")
          await run("UPDATE orbita.account SET bio='' WHERE id=?", target);
        if (field === "cover") {
          await run(
            "DELETE FROM orbita.pictures WHERE uid=? AND slot=0",
            target,
          );
          await run(
            "UPDATE orbita.profile_data SET cover=NULL WHERE uid=?",
            target,
          );
        }
        if (field === "photo") {
          if (b.pic) {
            const row = await one(
              "SELECT slot FROM orbita.pictures WHERE uid=? AND pic=? AND slot>0",
              target,
              b.pic,
            );
            allow(row, "Фото уже изменено");
            await run(
              "DELETE FROM orbita.pictures WHERE uid=? AND pic=?",
              target,
              b.pic,
            );
            if (row.slot === 1)
              await run(
                "UPDATE orbita.pictures SET slot=1 WHERE uid=? AND slot=(SELECT MIN(slot) FROM orbita.pictures WHERE uid=? AND slot>0)",
                target,
                target,
              );
          } else
            await run(
              "UPDATE orbita.profile_data SET photo='' WHERE uid=?",
              target,
            );
        }
        detail =
          { name: "Ник", bio: "О себе", photo: "Фото", cover: "Обложка" }[
            field
          ] +
          " · " +
          reason;
        await alert(target, "Сброс профиля · " + detail);
        break;
      }
      case "game":
      case "post":
      case "coins":
      case "verify": {
        const game = action === "game";
        if (game)
          allow(
            Number.isInteger(b.mask) &&
              b.mask >= 1 &&
              b.mask <= 7 &&
              Number.isSafeInteger(b.minutes) &&
              b.minutes >= 5 &&
              b.minutes <= 525600,
            "Проверьте игры и срок",
          );
        const expires = game ? now + b.minutes * 60000 : 8640000000000000;
        allow(
          !(await one(
            "SELECT 1 FROM orbita.restrictions WHERE target=? AND kind=? AND expires>? AND (topic & ?)<>0",
            target,
            action,
            now,
            game ? b.mask : -1,
          )),
          "Запрет уже действует",
        );
        await run(
          "INSERT INTO orbita.restrictions(id,actor,target,kind,topic,expires,reason,stamp) VALUES(?,?,?,?,?,?,?,?)",
          randomUUID(),
          id,
          target,
          action,
          game ? b.mask : -1,
          expires,
          reason,
          now,
        );
        detail =
          (game
            ? ["Бутылочка", "Стрелы", "Мафия"]
                .filter((_, i) => b.mask & (1 << i))
                .join(", ") +
              " · " +
              b.minutes +
              " мин · "
            : "") + reason;
        await alert(
          target,
          {
            game: "Запрет на игры",
            post: "Запрет на должность",
            coins: "Запрет на переводы",
            verify: "Запрет на верификацию",
          }[action] +
            " · " +
            detail,
        );
        break;
      }
      case "warn":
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
              item.kind === "report" &&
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
            true,
          );
        }
        if (action === "warn") {
          await run(
            "INSERT INTO orbita.restrictions(id,actor,target,kind,topic,expires,reason,stamp) VALUES(?,?,?,?,?,?,?,?)",
            randomUUID(),
            id,
            target,
            action,
            -1,
            8640000000000000,
            reason,
            now,
          );
          await alert(target, "Предупреждение · " + reason);
          break;
        }
        const max = [0, 24, 168, 720, 876000][s.level];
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
        if (action === "mute" && (topic >= 0 || room)) {
          const { name } = await one(
            "SELECT name FROM orbita.account WHERE id=?",
            target,
          );
          const body =
            name +
            " получил мут " +
            muteTerm(minutes) +
            " от модератора #" +
            s.number +
            " по причине «" +
            reason +
            "»";
          if (room)
            room.roomChat = [
              ...(room.roomChat ?? []),
              { id: now, sender: target, body, stamp: now, is_notice: 1 },
            ].slice(-4);
          else if (topic === 0)
            await run(
              "INSERT INTO orbita.messages(sender,body,stamp,is_notice) VALUES(?,?,?,1)",
              target,
              body,
              now,
            );
          else
            await run(
              "INSERT INTO orbita.topic_messages(topic,sender,body,stamp,is_notice) VALUES(?,?,?,?,1)",
              topic,
              target,
              body,
              now,
            );
        }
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
  const entry = randomUUID();
  await run(
    "INSERT INTO orbita.staff_log(id,actor,action,target,detail,stamp) VALUES(?,?,?,?,?,?)",
    entry,
    id,
    logged,
    target,
    detail,
    now,
  );
  await run("INSERT INTO orbita.log_roles VALUES(?,?)", entry, s.level);
}

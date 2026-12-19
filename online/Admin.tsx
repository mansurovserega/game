import { useState } from "react";
import { ShieldCheck, ChevronRight } from "lucide-react";
import type { State, Cmd } from "./App";
import "./admin.css";
export const roles = [
  "Пользователь",
  "Модератор",
  "Старший модератор",
  "Администратор",
  "Глава",
];
const descriptions = [
  "",
  "Модерация чатов",
  "Контроль чатов и жалоб",
  "Управление приложением",
  "Управление проектом",
];
const actions: Record<string, string> = {
  mute: "Мут",
  ban: "Блокировка",
  warn: "Предупреждение",
  role: "Изменить должность",
  suspend: "Отстранить или восстановить",
  task: "Дать поручение",
  transfer: "Передать выше",
  hide: "Удалить сообщение",
  revoke: "Отменить наказание",
  resolve: "Ответить и закрыть",
  closeRoom: "Закрыть комнату",
  audit: "Журнал",
  deputy: "Назначить заместителя",
};
const kinds: Record<string, string> = {
  report: "Жалоба",
  appeal: "Обжалование",
  task: "Поручение",
  management: "Руководству",
  transfer: "Переданное нарушение",
};
type Staff = {
  uid: number;
  level: number;
  scope: number;
  suspended: number;
  is_founder: number;
};
export type Penalty = {
  id: string;
  target: number;
  kind: string;
  reason: string;
  topic: number;
  expires: number;
};
export type Admin = Staff & {
  permissions: string[];
  count: number;
  staff: Staff[];
  penalties: Penalty[];
  queue: {
    id: string;
    kind: string;
    author: number;
    target: number;
    topic: number;
    message_id: number;
    body: string;
    evidence?: string;
  }[];
  history: {
    id: string;
    actor: number;
    action: string;
    target: number;
    detail: string;
    stamp: number;
  }[];
};
export function Banner({ admin: a, open }: { admin: Admin; open: () => void }) {
  return (
    <button className={"staff-banner level" + a.level} onClick={open}>
      <ShieldCheck size={26} />
      <span>
        Административная панель<strong>{roles[a.level]}</strong>
        <small>{descriptions[a.level]}</small>
      </span>
      {a.count > 0 && (
        <b aria-label={"Новых обращений " + a.count}>{a.count}</b>
      )}
      <ChevronRight size={16} />
    </button>
  );
}
type Props = { data: State; cmd: Cmd };
export function Restrictions({ data, cmd }: Props) {
  return (
    <>
      {data.restrictions.map((p) => (
        <section key={p.id}>
          <strong>
            {actions[p.kind]} · {data.topics[p.topic] || "Все разделы"}
          </strong>
          <p>{p.reason}</p>
          <small>
            {p.expires === 8640000000000000
              ? "Бессрочно"
              : "До " + new Date(p.expires).toLocaleString("ru")}
          </small>
          <button
            onClick={async () => {
              const reason = prompt("Почему вы не согласны с решением?");
              if (reason && (await cmd("appeal", { key: p.id, reason })))
                alert("Обжалование отправлено");
            }}
          >
            Обжаловать
          </button>
        </section>
      ))}
    </>
  );
}
export function Panel({ data, cmd, back }: Props & { back: () => void }) {
  const a = data.admin!;
  const [target, T] = useState(""),
    [action, A] = useState("warn"),
    [level, L] = useState(1),
    [topic, C] = useState(a.scope),
    [hours, H] = useState("1"),
    [status, S] = useState("");
  const can = (x: string) => a.permissions.includes(x);
  const person = (id: number) =>
    (data.users[id]?.name || "Участник") + " · ID " + id;
  const permitted = roles.slice(0, can("deputy") ? 5 : a.level);
  async function submit(op: string, params: Record<string, unknown>) {
    const reason = prompt(
      op === "resolve"
        ? "Ответ заявителю"
        : op === "task"
          ? "Текст поручения"
          : actions[op] + " · укажите причину",
    );
    if (!reason?.trim()) return;
    S("");
    if (await cmd("admin", { action: op, ...params, reason }))
      S("Готово · " + actions[op]);
  }
  return (
    <div className="staff-panel">
      <button onClick={back}>‹ На главную</button>
      <h2>Административная панель</h2>
      <p>
        {roles[a.level]} ·{" "}
        {a.is_founder
          ? "Основатель"
          : a.level === 4
            ? "Заместитель"
            : a.level < 3
              ? data.topics[a.scope]
              : "Все чаты"}
      </p>
      {status && <p role="status">{status}</p>}
      <details open>
        <summary>Обращения · {a.queue.length}</summary>
        {!a.queue.length && <p>Новых обращений нет</p>}
        {a.queue.map((x) => (
          <section key={x.id}>
            <b>
              {kinds[x.kind]} · {person(x.author)}
            </b>
            <p>{x.body}</p>
            {x.kind !== "task" && (
              <small>
                {person(x.target)} · {data.topics[x.topic]}
              </small>
            )}
            {x.evidence && <blockquote>{x.evidence}</blockquote>}
            <button onClick={() => submit("resolve", { key: x.id })}>
              {actions.resolve}
            </button>
            {x.evidence && (a.level >= 3 || a.scope === x.topic) && (
              <button
                onClick={() =>
                  submit("hide", { topic: x.topic, messageId: x.message_id })
                }
              >
                {actions.hide}
              </button>
            )}
          </section>
        ))}
      </details>
      <details>
        <summary>Участники и полномочия</summary>
        <label>
          Действие
          <select value={action} onChange={(e) => A(e.target.value)}>
            {["warn", "mute", "ban", "role", "suspend", "task", "transfer"]
              .filter(can)
              .map((x) => (
                <option key={x} value={x}>
                  {actions[x]}
                </option>
              ))}
          </select>
        </label>
        <label>
          ID Орбиты
          <input
            type="number"
            min="1"
            value={target}
            onChange={(e) => T(e.target.value)}
          />
        </label>
        {data.users[+target] && <p>{person(+target)}</p>}
        {action === "role" && (
          <label>
            Должность
            <select value={level} onChange={(e) => L(+e.target.value)}>
              {permitted.map((x, i) => (
                <option value={i} key={x}>
                  {i ? x : "Снять с должности"}
                </option>
              ))}
            </select>
          </label>
        )}
        {["role", "mute"].includes(action) && (
          <label>
            Чат
            <select value={topic} onChange={(e) => C(+e.target.value)}>
              {action === "mute" && <option value={-1}>Все чаты</option>}
              {data.topics.map(
                (x, i) =>
                  (a.level >= 3 || a.scope === i) && (
                    <option key={x} value={i}>
                      {x}
                    </option>
                  ),
              )}
            </select>
          </label>
        )}
        {["mute", "ban", "suspend"].includes(action) && (
          <label>
            Срок в часах{" "}
            {action === "suspend"
              ? "(0 — восстановить)"
              : a.level === 4
                ? "(0 — бессрочно)"
                : ""}
            <input
              type="number"
              min="0"
              value={hours}
              onChange={(e) => H(e.target.value)}
            />
          </label>
        )}
        <button
          className="primary"
          disabled={!data.users[+target] || +target === a.uid || !hours}
          onClick={() =>
            submit(action, { target: +target, level, topic, hours: +hours })
          }
        >
          {actions[action]}
        </button>
        <h3>Состав</h3>
        {a.staff.map((x) => (
          <p key={x.uid}>
            {person(x.uid)} · {roles[x.level]}{" "}
            {x.suspended > data.now && "· Отстранён"}
          </p>
        ))}
      </details>
      <details>
        <summary>Активные ограничения · {a.penalties.length}</summary>
        {a.penalties.map((p) => (
          <section key={p.id}>
            {person(p.target)} · {actions[p.kind]}
            <p>{p.reason}</p>
            <button onClick={() => submit("revoke", { key: p.id })}>
              {actions.revoke}
            </button>
          </section>
        ))}
      </details>
      {can("closeRoom") && (
        <details>
          <summary>Приватные комнаты</summary>
          {data.rooms
            .filter((r) => r.owner)
            .map((r) => (
              <p key={r.id}>
                {r.title} №{r.number}
                <button onClick={() => submit("closeRoom", { key: r.id })}>
                  Закрыть
                </button>
              </p>
            ))}
        </details>
      )}
      <details>
        <summary>{can("audit") ? "Журнал действий" : "Мои действия"}</summary>
        {a.history.map((h) => (
          <p key={h.id}>
            <small>{new Date(h.stamp).toLocaleString("ru")}</small>
            {person(h.actor)} · {actions[h.action]} → {person(h.target)} ·{" "}
            {h.detail}
          </p>
        ))}
      </details>
    </div>
  );
}

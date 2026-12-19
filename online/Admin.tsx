import { useEffect, useState } from "react";
import {
  ShieldCheck,
  ChevronRight,
  Flag,
  Users,
  MessagesSquare,
  Gamepad2,
  Gavel,
  Shield,
  History,
  Settings,
  House,
  ArrowLeft,
} from "lucide-react";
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
  take: "Взято на рассмотрение",
  reject: "Отклонено",
  configure: "Настройки",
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
  stamp: number;
  actor: number;
  expires: number;
};
export type Admin = Staff & {
  permissions: string[];
  count: number;
  staffOnline: number;
  chats: Record<number, number>;
  controls?: Record<string, boolean>;
  tables?: {
    id: string;
    kind: string;
    owner: number;
    phase: string;
    title: string;
    number: number;
    count: number;
  }[];
  record?: { id: number; reports: Admin["queue"]; expired: Penalty[] };
  expired: Penalty[];
  past: Admin["queue"];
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
    stamp: number;
    assignee: number;
    closed: number;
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
const modules = [
  ["cases", "Жалобы", "Разбор обращений", Flag, "resolve"],
  ["people", "Пользователи", "Поиск и управление", Users, "warn"],
  ["chat", "Чаты", "Контроль общения", MessagesSquare, "hide"],
  ["rooms", "Игровые комнаты", "Управление столами", Gamepad2, "closeRoom"],
  ["penalties", "Наказания", "Муты и блокировки", Gavel, "mute"],
  ["team", "Администрация", "Управление составом", Shield, "role"],
  ["log", "Журнал действий", "История действий", History, "audit"],
  ["options", "Настройки", "Управление приложением", Settings, "configure"],
] as const;
const durations = [5, 15, 30, 60, 180, 720, 1440, 10080, 43200];
const format = (stamp: number) =>
  new Date(stamp).toLocaleString("ru", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  });
const duration = (m: number) =>
  !m
    ? "Бессрочно"
    : m < 60
      ? m + " мин"
      : m < 1440
        ? m / 60 + " ч"
        : m / 1440 + " дн.";
type Screen = { view: string; id?: number; key?: string };
export function Panel({
  data,
  cmd,
  back,
  open,
}: Props & { back: () => void; open: (x: number) => void }) {
  const a = data.admin!,
    u = data.users,
    me = u[a.uid],
    can = (k: string) => a.permissions.includes(k);
  const [stack, set] = useState<Screen[]>([{ view: "home" }]),
    [query, Q] = useState(""),
    [notice, N] = useState(""),
    [busy, B] = useState(false),
    [minutes, M] = useState(60),
    [topic, T] = useState(a.scope),
    [reason, R] = useState(""),
    [role, L] = useState(1),
    [hours, H] = useState(24),
    [limit, more] = useState(40);
  const { view, id = 0, key } = stack[stack.length - 1];
  const go = (view: string, id?: number, key?: string, root = false) => {
    N("");
    R("");
    more(40);
    M(60);
    L(1);
    H(24);
    const channel = key ? a.queue.find((x) => x.id === key)?.topic : undefined;
    const preferred =
      channel != null && channel >= 0 ? channel : (a.chats[id || 0] ?? a.scope);
    T(a.level >= 3 ? preferred : a.scope);
    set((prev) => [...(root ? [] : prev), { view, id, key }]);
  };
  const home = () => go("home", 0, undefined, true);
  const person = (x: number) => (u[x]?.name || "Участник") + " · ID " + x;
  const member = (x: number) => a.staff.find((y) => y.uid === x);
  const lower = (x: number) =>
    !!u[x] && x !== a.uid && (member(x)?.level || 0) < a.level;
  const manage = (x: number) =>
    lower(x) || !!(a.is_founder && x !== a.uid && member(x)?.level === 4);
  const review = ["user", "case", "past", "record"].includes(view) ? id : 0;
  useEffect(() => {
    cmd("review", { target: review });
  }, [review]);
  useEffect(
    () => () => {
      cmd("review", { target: 0 });
    },
    [],
  );
  const record = a.record?.id === id ? a.record : null;
  const selected = a.queue
    .concat(record?.reports ?? [], a.past)
    .find((x) => x.id === key);
  const active = a.penalties.filter((p) => p.target === id);
  const cases = a.queue
    .concat(record?.reports ?? a.past)
    .filter((x) => x.target === id && x.kind === "report");
  const penalties = a.penalties
    .concat(record?.expired ?? a.expired)
    .filter((x) => x.target === id);
  const link = (x: number) => (
    <button className="staff-link" onClick={() => go("user", x)}>
      {person(x)} <ChevronRight size={14} />
    </button>
  );
  const title =
    modules.find((m) => m[0] === view)?.[1] ||
    (
      {
        home: "Административная панель",
        user: "Управление пользователем",
        case: "Обращение",
        mute: "Выдать мут",
        ban: "Заблокировать аккаунт",
        roles: "Управление должностью",
        past: "История жалоб",
        record: "История наказаний",
      } as Record<string, string>
    )[view];
  async function submit(
    action: string,
    params: Record<string, unknown>,
    text?: string,
    after?: () => void,
  ) {
    if (busy) return;
    const why = (
      text ??
      prompt(
        action === "resolve"
          ? "Ответ заявителю"
          : action === "task"
            ? "Текст поручения"
            : "Укажите причину",
      )
    )?.trim();
    if (!why) return;
    const target = Number(params.target);
    if (
      action !== "take" &&
      !confirm(
        (actions[action] || action) +
          (target ? " · " + person(target) : "") +
          "\n" +
          why +
          "\nПодтвердить действие?",
      )
    )
      return;
    B(true);
    N("");
    const ok = await cmd("admin", { action, ...params, reason: why });
    B(false);
    if (ok) {
      after?.();
      N("Готово · " + actions[action]);
    }
  }
  const status = (x: Admin["queue"][number]) =>
    x.closed === 2
      ? "Отклонено"
      : x.closed
        ? "Закрыто"
        : x.assignee
          ? "На рассмотрении · " + person(x.assignee)
          : "Новое";
  const tickets = (rows: Admin["queue"]) =>
    rows.length ? (
      rows.map((x) => (
        <button
          key={x.id}
          className="staff-ticket"
          onClick={() => go("case", x.target, x.id)}
        >
          <small>
            {format(x.stamp)} · {status(x)}
          </small>
          <b>
            {kinds[x.kind]} · {person(x.target)}
          </b>
          <span>{x.body}</span>
        </button>
      ))
    ) : (
      <p>Обращений нет</p>
    );
  const punishments = (rows: Penalty[]) =>
    rows.length ? (
      rows.map((x) => (
        <section key={x.id}>
          {link(x.target)}
          <b>
            {actions[x.kind]} · {data.topics[x.topic] || "Все разделы"}
          </b>
          <p>{x.reason}</p>
          <small>
            {format(x.stamp)} · {person(x.actor)}
          </small>
          <small>
            {x.expires === 8640000000000000
              ? "Бессрочно"
              : "До " + format(x.expires)}
          </small>
          {x.expires > data.now && (
            <button
              disabled={busy}
              onClick={() => submit("revoke", { key: x.id })}
            >
              Отменить наказание
            </button>
          )}
        </section>
      ))
    ) : (
      <p>Наказаний нет</p>
    );
  const punish = (target: number, k?: string) =>
    lower(target) && (
      <div className="staff-buttons">
        <button onClick={() => go("mute", target, k)}>Выдать мут</button>
        {can("ban") && (
          <button className="danger" onClick={() => go("ban", target, k)}>
            Заблокировать аккаунт
          </button>
        )}
      </div>
    );
  const topics = data.topics.map(
    (name, i) =>
      (a.level >= 3 || a.scope === i) && (
        <option key={i} value={i}>
          {name}
        </option>
      ),
  );
  const search = Object.values(u).filter(
    (x) =>
      !query.trim() ||
      String(x.id) === query.trim().replace(/^(id|№|#)\s*/i, "") ||
      x.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const nav = [
    ["home", "Главная", House],
    ["cases", "Жалобы", Flag],
    ["people", "Пользователи", Users],
    ["log", "Журнал", History],
  ] as const;
  const counts = [
    [Object.keys(u).length, "Пользователей"],
    [data.onlineCount ?? data.present.length, "Сейчас онлайн"],
    [a.queue.filter((x) => x.kind === "report").length, "Активные жалобы"],
    [a.staffOnline + " / " + a.staff.length, "Администрация онлайн"],
  ];
  return (
    <div className="staff-panel">
      <div className="staff-scroll" key={view + id + key}>
        <button
          className="staff-back"
          onClick={() => {
            if (view === "home") back();
            else if (stack.length === 1) home();
            else {
              N("");
              set(stack.slice(0, -1));
            }
          }}
        >
          {view === "home" ? (
            "‹ На главную"
          ) : (
            <>
              <ArrowLeft size={15} /> Назад
            </>
          )}
        </button>
        <h2>{title}</h2>
        {notice && <p role="status">{notice}</p>}
        {view === "home" && (
          <>
            <div className="staff-me">
              <ShieldCheck />
              <div>
                <b>{me.name}</b>
                <small>
                  {roles[a.level]} · ID {a.uid}
                </small>
              </div>
              <span>● На связи</span>
            </div>
            <div className="staff-grid staff-counts">
              {counts.map(([value, label]) => (
                <div key={label}>
                  <b>{value}</b>
                  <small>{label}</small>
                </div>
              ))}
            </div>
            {a.queue.length > 0 && (
              <button className="staff-pending" onClick={() => go("cases")}>
                Ожидают рассмотрения · {a.queue.length}
                <ChevronRight size={16} />
              </button>
            )}
            <div className="staff-grid">
              {modules
                .filter((x) => can(x[4]))
                .map(([k, name, desc, Icon]) => (
                  <button key={k} data-section={k} onClick={() => go(k)}>
                    <Icon size={22} />
                    {k === "cases" && a.count > 0 && <em>{a.count}</em>}
                    <b>{name}</b>
                    <small>{desc}</small>
                  </button>
                ))}
            </div>
            {!can("audit") && (
              <button onClick={() => go("log")}>Мои действия</button>
            )}
            <small className="staff-foot">
              Орбита · Система администрирования
            </small>
          </>
        )}
        {view === "cases" && (
          <>
            <h3>Открытые · {a.queue.length}</h3>
            {tickets(a.queue)}
            <details>
              <summary>Завершённые · {a.past.length}</summary>
              {tickets(a.past)}
            </details>
          </>
        )}
        {view === "case" &&
          (selected ? (
            <>
              <h3>
                {kinds[selected.kind]} №
                {selected.message_id || selected.id.slice(-8)}
              </h3>
              <small>
                {status(selected)} · {format(selected.stamp)}
              </small>
              <small>Отправитель</small>
              {link(selected.author)}
              <small>
                {selected.kind === "task" ? "Исполнитель" : "Пользователь"}
              </small>
              {link(selected.target)}
              <h3>
                {data.topics[selected.topic]
                  ? "Чат «" + data.topics[selected.topic] + "»"
                  : selected.kind === "report"
                    ? "Профиль"
                    : "Содержание"}
              </h3>
              <p>{selected.body}</p>
              {selected.evidence && (
                <>
                  <small>
                    Доказательство · сообщение №{selected.message_id}
                  </small>
                  <blockquote>{selected.evidence}</blockquote>
                </>
              )}
              {!selected.closed && (
                <div className="staff-buttons">
                  {selected.kind !== "task" && selected.assignee !== a.uid && (
                    <button
                      disabled={busy}
                      onClick={() => submit("take", { key }, "В работе")}
                    >
                      Взять на рассмотрение
                    </button>
                  )}
                  {selected.kind === "report" && punish(id, key)}
                  {selected.evidence &&
                    (a.level >= 3 || a.scope === selected.topic) &&
                    lower(id) && (
                      <button
                        onClick={() =>
                          submit("hide", {
                            topic: selected.topic,
                            messageId: selected.message_id,
                          })
                        }
                      >
                        Удалить сообщение
                      </button>
                    )}
                  <button onClick={() => submit("resolve", { key })}>
                    Ответить и закрыть
                  </button>
                  {selected.kind !== "task" && (
                    <button
                      className="danger"
                      onClick={() => submit("reject", { key })}
                    >
                      Отклонить жалобу
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <p>Обращение недоступно</p>
          ))}
        {view === "people" && (
          <>
            <input
              placeholder="Никнейм или ID"
              value={query}
              onChange={(e) => {
                Q(e.target.value);
                more(40);
              }}
            />
            <small>Найдено · {search.length}</small>
            {search.slice(0, limit).map((x) => (
              <div key={x.id}>{link(x.id)}</div>
            ))}
            {limit < search.length && (
              <button onClick={() => more(limit + 40)}>Показать ещё</button>
            )}
          </>
        )}
        {view === "user" && u[id] && (
          <>
            <h3>{person(id)}</h3>
            <small>
              {data.hidden?.includes(id)
                ? "Статус скрыт"
                : data.present.includes(id)
                  ? "В сети"
                  : "Не в сети"}
            </small>
            <p>Регистрация · {format(u[id].created)}</p>
            <p>Текущий чат · {data.topics[a.chats[id]] || "—"}</p>
            <p>
              Активные наказания ·{" "}
              {active.map((x) => actions[x.kind]).join(", ") || "Нет"}
            </p>
            <div className="staff-buttons">
              <button onClick={() => open(id)}>Открыть профиль</button>
              <button onClick={() => go("record", id)}>
                История наказаний · {record ? penalties.length : "…"}
              </button>
              <button onClick={() => go("past", id)}>
                История жалоб · {record ? cases.length : "…"}
              </button>
            </div>
            {punish(id)}
            {lower(id) && (
              <div className="staff-buttons">
                <button onClick={() => submit("warn", { target: id })}>
                  Предупреждение
                </button>
                <button onClick={() => submit("transfer", { target: id })}>
                  Передать выше
                </button>
                {can("task") && member(id) && (
                  <button onClick={() => submit("task", { target: id })}>
                    Дать поручение
                  </button>
                )}
              </div>
            )}
            {can("role") && manage(id) && (
              <button onClick={() => go("roles", id)}>
                Управление должностью
              </button>
            )}
          </>
        )}
        {view === "record" && punishments(penalties)}
        {view === "past" && tickets(cases)}
        {(view === "mute" || view === "ban") && (
          <>
            <h3>{person(id)}</h3>
            {view === "mute" && (
              <label>
                Область действия
                <select value={topic} onChange={(e) => T(+e.target.value)}>
                  {topics}
                  <option value={-1}>Все чаты</option>
                </select>
              </label>
            )}
            <h3>Срок наказания</h3>
            <div className="staff-times">
              {[...durations, ...(a.level === 4 ? [0] : [])]
                .filter((x) => a.level > 1 || x <= 1440)
                .map((x) => (
                  <button
                    key={x}
                    aria-pressed={minutes === x}
                    onClick={() => M(x)}
                  >
                    {duration(x)}
                  </button>
                ))}
            </div>
            <label>
              Причина наказания
              <textarea
                value={reason}
                maxLength={300}
                onChange={(e) => R(e.target.value)}
              />
            </label>
            <small>
              Действие будет записано в журнал.{key && " Жалоба будет закрыта."}
            </small>
            <button
              className="primary"
              disabled={busy || !reason.trim()}
              onClick={() =>
                submit(
                  view,
                  { target: id, minutes, topic, caseId: key },
                  reason,
                  () => go(key ? "cases" : "penalties", 0, undefined, true),
                )
              }
            >
              Выдать наказание
            </button>
          </>
        )}
        {view === "roles" && can("role") && (
          <>
            <h3>{person(id)}</h3>
            <label>
              Должность
              <select value={role} onChange={(e) => L(+e.target.value)}>
                {roles.slice(0, can("deputy") ? 5 : a.level).map((x, i) =>
                  i || member(id) ? (
                    <option key={x} value={i}>
                      {i ? x : "Снять с должности"}
                    </option>
                  ) : null,
                )}
              </select>
            </label>
            <label>
              Чат
              <select value={topic} onChange={(e) => T(+e.target.value)}>
                {topics}
              </select>
            </label>
            <button
              onClick={() => submit("role", { target: id, topic, level: role })}
            >
              Изменить должность
            </button>
            {member(id) && (
              <>
                <label>
                  Отстранение в часах
                  <input
                    type="number"
                    min={1}
                    max={8760}
                    value={hours}
                    onChange={(e) => H(+e.target.value)}
                  />
                </label>
                <button
                  disabled={hours < 1}
                  onClick={() => submit("suspend", { target: id, hours })}
                >
                  Отстранить
                </button>
                {member(id)!.suspended > data.now && (
                  <button
                    onClick={() => submit("suspend", { target: id, hours: 0 })}
                  >
                    Восстановить
                  </button>
                )}
              </>
            )}
          </>
        )}
        {view === "team" && can("role") && (
          <>
            <button onClick={() => go("people")}>
              Найти и назначить сотрудника
            </button>
            {a.staff.map((x) => (
              <section key={x.uid}>
                {link(x.uid)}
                <small>
                  {roles[x.level]} ·{" "}
                  {x.suspended > data.now
                    ? "Отстранён"
                    : x.level >= 3
                      ? "Все чаты"
                      : data.topics[x.scope]}
                </small>
              </section>
            ))}
          </>
        )}
        {view === "penalties" && (
          <>
            <h3>Активные</h3>
            {punishments(a.penalties)}
            <details>
              <summary>История наказаний</summary>
              {punishments(a.expired)}
            </details>
          </>
        )}
        {view === "chat" && (
          <>
            <select
              aria-label="Чат для модерации"
              value={a.level >= 3 ? data.topic : a.scope}
              onChange={(e) => cmd("topic", { topic: +e.target.value })}
            >
              {topics}
            </select>
            {a.level < 3 && data.topic !== a.scope ? (
              <button onClick={() => cmd("topic", { topic: a.scope })}>
                Открыть закреплённый чат
              </button>
            ) : (
              (data.topic
                ? (data.feed ?? [])
                : data.messages.filter((x) => !x.recipient)
              )
                .slice()
                .reverse()
                .map((x) => (
                  <section key={x.id}>
                    <small>{format(x.stamp)}</small>
                    {link(x.sender)}
                    <p>{x.body}</p>
                    {lower(x.sender) && (
                      <button
                        onClick={() =>
                          submit("hide", { topic: data.topic, messageId: x.id })
                        }
                      >
                        Удалить сообщение
                      </button>
                    )}
                  </section>
                ))
            )}
          </>
        )}
        {view === "rooms" && can("closeRoom") && (
          <>
            {!a.tables?.length && <p>Активных комнат нет</p>}
            {a.tables?.map((x) => (
              <section key={x.id}>
                <b>
                  {x.title ||
                    (
                      {
                        bottle: "Бутылочка",
                        mafia: "Мафия",
                        arrows: "Стрелы",
                      } as Record<string, string>
                    )[x.kind]}{" "}
                  №{x.number || x.id.slice(-5)}
                </b>
                <small>
                  Игроков · {x.count} ·{" "}
                  {x.phase === "wait" ? "Ожидание" : "Игра"}
                </small>
                {!!x.owner && (
                  <>
                    {link(x.owner)}
                    {lower(x.owner) && (
                      <button
                        className="danger"
                        onClick={() => submit("closeRoom", { key: x.id })}
                      >
                        Закрыть комнату
                      </button>
                    )}
                  </>
                )}
              </section>
            ))}
          </>
        )}
        {view === "log" && (
          <>
            {!a.history.length && <p>Записей нет</p>}
            {a.history.map((h) => (
              <section key={h.id}>
                <small>
                  {format(h.stamp)} · {person(h.actor)}
                </small>
                <b>
                  {actions[h.action]} · {person(h.target)}
                </b>
                <p>{h.detail}</p>
              </section>
            ))}
          </>
        )}
        {view === "options" &&
          can("configure") &&
          (["chat", "rent"] as const).map((setting) => (
            <section key={setting}>
              <h3>
                {setting === "chat" ? "Публичные чаты" : "Новая аренда комнат"}
              </h3>
              <p>{a.controls?.[setting] ? "Приостановлено" : "Включено"}</p>
              <button
                onClick={() =>
                  submit("configure", {
                    setting,
                    paused: !a.controls?.[setting],
                  })
                }
              >
                {a.controls?.[setting] ? "Возобновить" : "Приостановить"}
              </button>
            </section>
          ))}
      </div>
      <nav aria-label="Разделы администрации">
        {nav
          .filter(([k]) => k !== "log" || can("audit"))
          .map(([k, label, Icon]) => (
            <button
              key={k}
              aria-current={view === k ? "page" : undefined}
              onClick={() => go(k, 0, undefined, true)}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
      </nav>
    </div>
  );
}

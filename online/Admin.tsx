import { useEffect, useState } from "react";
import {
  ShieldCheck,
  ChevronRight,
  Flag,
  Users,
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
  pin: "Закрепление сообщения",
  reset: "Сброс профиля",
  game: "Запрет на игры",
  post: "Запрет на должность",
  coins: "Запрет на переводы коинов",
  verify: "Запрет на верификацию",
  revoke_game: "Отмена запрета на игры",
  revoke_post: "Отмена запрета на должность",
  revoke_coins: "Отмена запрета на переводы",
  revoke_verify: "Отмена запрета на верификацию",
  take: "Взято на рассмотрение",
  reject: "Без наказания",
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
  revoke_warn: "Отменил предупреждение",
  revoke_mute: "Отменил мут",
  revoke_ban: "Отменил блокировку",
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
  number: number;
  uid: number;
  level: number;
  scope: number;
  suspended: number;
  is_founder: number;
};
export type Penalty = {
  notice_seen?: number;
  term?: string;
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
  record?: {
    photos: { pic: string; slot: number }[];
    id: number;
    reports: Admin["queue"];
    expired: Penalty[];
  };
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
  }[];
  history: {
    id: string;
    rank?: number;
    number?: number;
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
        Административная панель
        <strong>
          {roles[a.level]} #{a.number}
        </strong>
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
            {actions[p.kind]} · {area(p, data)}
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
  ["cases", "Жалобы", "Разбор обращений", Flag, "audit"],
  ["people", "Пользователи", "Поиск и управление", Users, "reset"],
  ["penalties", "Наказания", "Действующие и история", Gavel, "mute"],
  ["team", "Администрация", "Управление составом", Shield, "role"],
  ["log", "Журнал действий", "История действий", History, "audit"],
  ["options", "Настройки", "Технические работы", Settings, "deputy"],
] as const;
const games = ["Бутылочка", "Стрелы", "Мафия"];
function area(p: Penalty, data: State) {
  return p.kind === "game"
    ? games.filter((_, i) => p.topic & (1 << i)).join(", ")
    : p.topic < -1
      ? "Бутылочка №" + (-1 - p.topic)
      : data.topics[p.topic] || "Все разделы";
}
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
  face,
}: Props & {
  face: (user: State["users"][number], n: number) => React.ReactNode;
  back: () => void;
  open: (x: number) => void;
}) {
  const a = data.admin!,
    u = data.users,
    me = u[a.uid],
    can = (k: string) => a.permissions.includes(k);
  const [archive, archiveSet] = useState<Admin["history"]>([]),
    [end, finish] = useState(false);
  const journal = archive.length ? archive : a.history;
  async function older() {
    const last = journal.at(-1);
    if (!last || busy) return;
    B(true);
    await cmd("olderAudit", { stamp: last.stamp, before: last.id }, (rows) => {
      archiveSet([...journal, ...rows.slice(0, 100)]);
      finish(rows.length <= 100);
    });
    B(false);
  }
  const [stack, set] = useState<Screen[]>([{ view: "home" }]),
    [query, Q] = useState(""),
    [notice, N] = useState(""),
    [busy, B] = useState(false),
    [minutes, M] = useState(60),
    [topic, T] = useState(a.scope),
    [reason, R] = useState(""),
    [role, L] = useState(1),
    [hours, H] = useState(24),
    [free, F] = useState(false),
    [mask, G] = useState(0),
    [filter, V] = useState(""),
    [rankFilter, Z] = useState(0),
    [operation, O] = useState(""),
    [limit, more] = useState(42);
  const { view, id = 0, key } = stack[stack.length - 1];
  const maintenance = () =>
    window.alert("В данном разделе проходят технические работы.");
  const go = (view: string, id?: number, key?: string, root = false) => {
    if (
      view === "options" ||
      (view === "cases" && !a.queue.length && !a.past.length) ||
      (view === "penalties" && !a.penalties.length && !a.expired.length) ||
      (view === "log" && !a.history.length) ||
      (view === "team" && !a.staff.length) ||
      (view === "past" && !cases.length) ||
      (view === "record" && !penalties.length)
    )
      return maintenance();
    if (view === "log") {
      archiveSet([]);
      finish(false);
    }
    N("");
    R("");
    more(42);
    M(60);
    F(false);
    G(0);
    L(1);
    H(24);
    const channel = key ? a.queue.find((x) => x.id === key)?.topic : undefined;
    const preferred =
      channel != null && channel >= 0 ? channel : (a.chats[id || 0] ?? a.scope);
    T(
      view === "roles"
        ? 0
        : a.level >= 2 || a.scope === -1
          ? Math.max(0, preferred)
          : a.scope,
    );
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
        game: "Запрет на игры",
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
    x.kind === "report"
      ? x.closed === 3
        ? "Наказан"
        : x.closed
          ? "Наказаний нет"
          : x.assignee
            ? person(x.assignee) + " · взял на рассмотрение"
            : ""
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
            {format(x.stamp)}
            {status(x) && " · " + status(x)}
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
            {actions[x.kind]} · {area(x, data)}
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
        {can("warn") && (
          <button
            disabled={busy}
            onClick={() =>
              submit(
                "warn",
                { target, caseId: k },
                undefined,
                k ? () => go("cases", 0, undefined, true) : undefined,
              )
            }
          >
            Выдать предупреждение
          </button>
        )}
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
      (a.level >= 2 || a.scope === -1 || a.scope === i) && (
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
    <div className="staff-panel" data-view={view}>
      {document.documentElement.dataset.layout === "desktop" && (
        <>
          <h2>Административная панель · {roles[a.level]}</h2>
          <div className="pc-tabs">
            {modules
              .filter((x) => can(x[4]))
              .map(([k, name, , Icon]) => (
                <button
                  key={k}
                  aria-current={
                    k === view || (view === "case" && k === "cases")
                      ? "page"
                      : undefined
                  }
                  onClick={() => go(k)}
                >
                  <Icon size={18} />
                  {name}
                </button>
              ))}
          </div>
        </>
      )}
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
                  {roles[a.level]} #{a.number} · ID {a.uid}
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
              <summary
                onClick={(e) => {
                  if (!a.past.length) {
                    e.preventDefault();
                    maintenance();
                  }
                }}
              >
                Завершённые · {a.past.length}
              </summary>
              {tickets(a.past)}
            </details>
          </>
        )}
        {document.documentElement.dataset.layout === "desktop" &&
          view === "case" && (
            <div className="pc-cases">
              <h3>Очередь</h3>
              {tickets(a.queue)}
            </div>
          )}
        {view === "case" &&
          (selected ? (
            <>
              <h3>
                {kinds[selected.kind]} №
                {selected.message_id || selected.id.slice(-8)}
              </h3>
              <small>
                {status(selected) && status(selected) + " · "}
                {format(selected.stamp)}
              </small>
              <small>Отправитель</small>
              {link(selected.author)}
              <small>
                {selected.kind === "task" ? "Исполнитель" : "Пользователь"}
              </small>
              {link(selected.target)}
              <h3>
                {selected.topic < -1
                  ? "Бутылочка №" + (-1 - selected.topic)
                  : data.topics[selected.topic]
                    ? "Чат «" + data.topics[selected.topic] + "»"
                    : selected.kind === "report"
                      ? "Профиль"
                      : "Содержание"}
              </h3>
              <p>{selected.body}</p>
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
                  {selected.kind !== "report" && (
                    <button onClick={() => submit("resolve", { key })}>
                      Ответить и закрыть
                    </button>
                  )}
                  {selected.kind !== "task" && (
                    <button
                      className="danger"
                      onClick={() =>
                        submit(
                          "reject",
                          { key },
                          selected.kind === "report"
                            ? "Наказаний нет"
                            : undefined,
                        )
                      }
                    >
                      {selected.kind === "report"
                        ? "Наказаний нет"
                        : "Отклонить"}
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
                more(42);
              }}
            />
            <small>Найдено · {search.length}</small>
            <div className="staff-people">
              {search.slice(0, limit).map((x) => (
                <button key={x.id} onClick={() => go("user", x.id)}>
                  {face(x, 66)}
                  <span style={{ color: x.color }}>{x.name}</span>
                </button>
              ))}
            </div>
            {limit < search.length && (
              <button onClick={() => more(limit + 42)}>Показать ещё</button>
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
              <>
                <details>
                  <summary>Сброс данных профиля</summary>
                  <div className="staff-buttons">
                    {[
                      ["name", "Ник"],
                      ["cover", "Обложка"],
                      ["bio", "О себе"],
                    ].map(([field, title]) => (
                      <button
                        key={field}
                        onClick={() => submit("reset", { target: id, field })}
                      >
                        {title}
                      </button>
                    ))}
                    {record?.photos.map((x) => (
                      <button
                        key={x.pic}
                        onClick={() =>
                          submit("reset", {
                            target: id,
                            field: "photo",
                            pic: x.pic,
                          })
                        }
                      >
                        <img
                          width="42"
                          height="42"
                          src={"/api/photo/" + x.pic}
                        />
                        {x.slot === 1
                          ? "Основная фотография"
                          : "Фото " + x.slot}
                      </button>
                    ))}
                    {record && !record.photos.length && u[id].photo && (
                      <button
                        onClick={() =>
                          submit("reset", { target: id, field: "photo" })
                        }
                      >
                        Основная фотография VK
                      </button>
                    )}
                  </div>
                </details>
                {can("game") && (
                  <details>
                    <summary>Дополнительные запреты</summary>
                    <div className="staff-buttons">
                      <button onClick={() => go("game", id)}>
                        Запрет на игры
                      </button>
                      {["post", "coins", "verify"].map((action) => (
                        <button
                          key={action}
                          onClick={() => submit(action, { target: id })}
                        >
                          {actions[action]} · до отмены
                        </button>
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
            {lower(id) && (
              <div className="staff-buttons">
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
        {(view === "mute" || view === "ban" || view === "game") && (
          <>
            <h3>{person(id)}</h3>
            {view === "game" && (
              <div className="staff-buttons">
                {games.map((x, i) => (
                  <button
                    key={x}
                    aria-pressed={!!(mask & (1 << i))}
                    onClick={() => G(mask ^ (1 << i))}
                  >
                    {mask & (1 << i) ? "✓ " : ""}
                    {x}
                  </button>
                ))}
                <button onClick={() => G(7)}>Все игры</button>
              </div>
            )}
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
              {[
                ...durations,
                ...(view === "game"
                  ? [129600, 259200, 525600]
                  : can("permanent")
                    ? [0]
                    : []),
              ]
                .filter((x) => x <= [0, 1440, 10080, 525600, 525600][a.level])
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
              disabled={busy || !reason.trim() || (view === "game" && !mask)}
              onClick={() =>
                submit(
                  view,
                  { target: id, minutes, topic, mask, caseId: key },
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
            {role === 1 && (
              <>
                <label>
                  Чат
                  <select
                    disabled={free}
                    value={topic}
                    onChange={(e) => T(+e.target.value)}
                  >
                    {topics}
                  </select>
                </label>
                <label className="staff-unbound">
                  <input
                    type="checkbox"
                    checked={free}
                    onChange={(e) => F(e.target.checked)}
                  />
                  Без привязки к чату
                </label>
              </>
            )}
            <button
              onClick={() =>
                submit(
                  "role",
                  {
                    target: id,
                    topic: role === 1 ? (free ? -1 : topic) : undefined,
                    level: role,
                  },
                  role ? "Назначить · " + roles[role] : "Снять с должности",
                  () => go("team", 0, undefined, true),
                )
              }
            >
              {role ? "Выдать" : "Снять с должности"}
            </button>
            <button onClick={() => set(stack.slice(0, -1))}>Отмена</button>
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
                  {roles[x.level]} #{x.number} ·{" "}
                  {x.suspended > data.now
                    ? "Отстранён"
                    : x.level >= 2
                      ? "Все чаты"
                      : x.scope > 7
                        ? "Архивный чат"
                        : data.topics[x.scope] || "Без привязки"}
                </small>
              </section>
            ))}
          </>
        )}
        {view === "penalties" && (
          <>
            <h3>Действующие</h3>
            {punishments(a.penalties)}
            <details>
              <summary
                onClick={(e) => {
                  if (!a.expired.length) {
                    e.preventDefault();
                    maintenance();
                  }
                }}
              >
                История наказаний
              </summary>
              {punishments(a.expired)}
            </details>
          </>
        )}
        {view === "log" && (
          <>
            {a.level >= 3 ? (
              <>
                <input
                  placeholder="Сотрудник, номер # или ID"
                  value={filter}
                  onChange={(e) => V(e.target.value)}
                />
                <select value={rankFilter} onChange={(e) => Z(+e.target.value)}>
                  <option value={0}>Все должности</option>
                  {roles.slice(1).map((r, i) => (
                    <option value={i + 1} key={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <select value={operation} onChange={(e) => O(e.target.value)}>
                  <option value="">Все действия</option>
                  {[...new Set(journal.map((h) => h.action))].map((k) => (
                    <option key={k} value={k}>
                      {actions[k] || k}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              a.level === 2 && <p>Только действия модераторов</p>
            )}
            {journal
              .filter(
                (h) =>
                  (!operation || h.action === operation) &&
                  (!rankFilter || rankFilter === h.rank) &&
                  (!filter ||
                    "#" + h.number === filter ||
                    person(h.actor)
                      .toLowerCase()
                      .includes(filter.toLowerCase())),
              )
              .map((h) => (
                <section key={h.id}>
                  <small>
                    {format(h.stamp)} · {person(h.actor)}{" "}
                    {h.rank && roles[h.rank]} {h.number && "#" + h.number}
                  </small>
                  <b>
                    {(
                      {
                        hide: "Удалил сообщение",
                        warn: "Выдал предупреждение",
                        mute: "Выдал мут",
                        ban: "Заблокировал аккаунт",
                      } as Record<string, string>
                    )[h.action] || actions[h.action]}{" "}
                    · {person(h.target)}
                  </b>
                  <p
                    style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  >
                    {h.detail}
                  </p>
                </section>
              ))}
            {can("fullAudit") && journal.length >= 100 && (
              <div className="staff-buttons">
                {!end && (
                  <button disabled={busy} onClick={older}>
                    Загрузить более ранние действия
                  </button>
                )}
                {archive.length > 0 && (
                  <button
                    onClick={() => {
                      archiveSet([]);
                      finish(false);
                      document.querySelector(".staff-scroll")?.scrollTo(0, 0);
                    }}
                  >
                    К последним действиям
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <nav aria-label="Разделы администрации">
        {nav
          .filter(([k]) => !["log", "cases"].includes(k) || can("audit"))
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

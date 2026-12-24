import { useState } from "react";
import {
  Play,
  Shuffle,
  ArrowLeft,
  Plus,
  Eye,
  Lock,
  Users,
  Settings,
  UserPlus,
  ChevronRight,
  Clock3,
} from "lucide-react";
import type { Cmd, State, Kind } from "./App";
import { Glass } from "./Art";
import masks from "@lobehub/fluent-emoji-3d/assets/1f3ad.webp";
import "./lobby.css";
export type Meta = {
  id: string;
  number: number;
  title: string;
  kind: Kind;
  owner: number;
  expires: number;
  mode: string;
  manual: boolean;
  watch: boolean;
  watchers: number;
  count: number;
  capacity: number;
  state: string;
  joinable: boolean;
  invited: boolean;
  theme: number;
};
const modes = ["open", "password", "friends", "invite"];
const labels = [
  "Открытый вход",
  "По паролю",
  "Только друзья",
  "По приглашению",
];
const fmt = (n: number) => String(n).padStart(4, "0");
const clock = (expires: number, now: number) => {
  const t = Math.max(0, Math.ceil((expires - now) / 1000));
  return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
};
type Props = { data: State; cmd: Cmd; now: number };
type Game = "bottle" | "mafia";
function Rental({
  kind,
  meta,
  cmd,
  data,
  done,
}: { kind: Game; meta?: Meta; done: () => void } & Props) {
  const bottle = kind === "bottle",
    plans = bottle ? [1, 3, 6, 12, 24] : [1, 3, 6, 24],
    fees = bottle ? [1000, 2700, 5000, 9000, 16000] : [100, 270, 500, 1500];
  const [tier, T] = useState(0),
    [title, N] = useState(
      meta?.title ?? (bottle ? "Космический бар" : "Полночь"),
    ),
    [mode, M] = useState(meta?.mode ?? "open"),
    [watch, W] = useState(meta?.watch ?? true),
    [cap, C] = useState(10),
    [manual, A] = useState(false),
    [pass, P] = useState(""),
    [theme, H] = useState(meta?.theme || 0),
    [busy, B] = useState(false);
  const cost = fees[tier];
  async function action(type: string) {
    if (busy) return;
    B(true);
    const ok = await cmd(type, {
      kind,
      hours: plans[tier],
      title,
      mode,
      watch,
      capacity: cap,
      manual,
      password: pass,
      theme,
    });
    B(false);
    if (ok) done();
  }
  return (
    <section className="rent">
      <h3>
        {meta
          ? "Управление"
          : bottle
            ? "Создание приватного стола"
            : "Создание приватной комнаты"}
      </h3>
      <label>
        Название
        <input
          value={title}
          maxLength={32}
          onChange={(e) => N(e.target.value)}
        />
      </label>
      {!bottle && !meta && (
        <>
          <label>
            Количество игроков
            <select value={cap} onChange={(e) => C(+e.target.value)}>
              {[6, 8, 10, 12].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={manual}
              onChange={() => A(!manual)}
            />{" "}
            Ручной запуск владельцем
          </label>
        </>
      )}
      <label>
        Доступ
        <select value={mode} onChange={(e) => M(e.target.value)}>
          {modes.map((x, i) => (
            <option key={x} value={x}>
              {labels[i]}
            </option>
          ))}
        </select>
      </label>
      {mode === "password" && (
        <input
          value={pass}
          type="password"
          maxLength={64}
          placeholder={
            meta?.mode === "password"
              ? "Оставьте пустым, чтобы сохранить пароль"
              : "Пароль от 4 символов"
          }
          onChange={(e) => P(e.target.value)}
        />
      )}
      <label>
        <input type="checkbox" checked={watch} onChange={() => W(!watch)} />{" "}
        Разрешить наблюдателей
      </label>
      <label>
        Оформление
        <select value={theme} onChange={(e) => H(+e.target.value)}>
          {["Галактика", "Лагуна", "Сакура"].map((x, i) => (
            <option key={x} value={i}>
              {x}
            </option>
          ))}
        </select>
      </label>
      {meta && (
        <button disabled={busy} onClick={() => action("settings")}>
          Сохранить настройки
        </button>
      )}
      <h3>{meta ? "Продление" : "Срок аренды"}</h3>
      <div className="plans">
        {plans.map((x, i) => (
          <button key={x} aria-pressed={tier === i} onClick={() => T(i)}>
            {x} ч<small>{fees[i]} OC</small>
          </button>
        ))}
      </div>
      <p>
        Баланс {data.me.balance} OC ·{" "}
        {data.me.balance < cost
          ? "Недостаточно OC"
          : "Останется " + (data.me.balance - cost) + " OC"}
      </p>
      <button
        className="primary"
        disabled={busy || cost > data.me.balance}
        onClick={() => action(meta ? "renew" : "rent")}
      >
        {meta ? "Продлить" : "Арендовать"} за {cost} OC
      </button>
      {meta && (
        <button
          disabled={busy}
          onClick={() => {
            if (confirm("Закрыть без возврата OC?")) action("close");
          }}
        >
          Закрыть досрочно
        </button>
      )}
    </section>
  );
}
export function Lobby({
  desktop = false,
  initialQuery = "",
  eclipse,
  kind,
  back,

  ...props
}: Props & {
  desktop?: boolean;
  initialQuery?: string;
  kind: Game;
  back: () => void;
  eclipse: () => void;
}) {
  const { data, cmd, now } = props,
    bottle = kind === "bottle";
  const [tab, T] = useState(desktop ? "rooms" : "main"),
    [q, Q] = useState(initialQuery),
    [type, F] = useState("all"),
    [status, U] = useState("all"),
    [pw, P] = useState<Record<string, string>>({});
  const show = (v: string) => {
    T(desktop && v === "main" ? "rooms" : v);
    Q("");
    document.querySelector("#root > main")?.scrollTo(0, 0);
  };
  const list = data.rooms
    .filter(
      (r) =>
        r.kind === kind &&
        (type === "all" || (type === "private") === !!r.owner) &&
        (status === "all" ||
          (status === "wait") === (r.state === "Ожидание")) &&
        (r.title + " №" + fmt(r.number))
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.invited) - Number(a.invited));
  function directory(filter: string) {
    F(filter);
    U("all");
    show("rooms");
  }
  return (
    <div className="hall">
      <button onClick={() => (tab === "main" ? back() : show("main"))}>
        <ArrowLeft size={16} />
        {tab === "main" ? "Все игры" : bottle ? "Бутылочка" : "Мафия"}
      </button>
      {tab === "main" ? (
        <>
          <div className={"hall-cover " + (bottle ? "" : "midnight")}>
            <div>
              <small>{bottle ? "KISS PARTY" : "MIDNIGHT"}</small>
              <h1>{bottle ? "Бутылочка" : "Мафия"}</h1>
              <p>
                {data.rooms.filter((x) => x.kind === kind).length}{" "}
                {bottle ? "столов" : "комнат"} · {data.present.length} онлайн
              </p>
              <button className="primary" onClick={() => cmd("join", { kind })}>
                <Play size={16} />
                Быстрая игра
              </button>
            </div>
            {bottle ? (
              <Glass angle={27} skin={0} spin={false} />
            ) : (
              <img src={masks} alt="" />
            )}
          </div>
          <div className="lobby-links">
            <button onClick={() => directory(bottle ? "public" : "all")}>
              <Users />
              {bottle ? "Общие столы" : "Комнаты"}
              <ChevronRight />
            </button>
            {bottle && (
              <button onClick={() => directory("private")}>
                <Lock />
                Приватные столы
                <ChevronRight />
              </button>
            )}
            <button onClick={() => show("rent")}>
              <Plus />
              {bottle ? "Создать приватный стол" : "Создать комнату"}
              <ChevronRight />
            </button>
            {!bottle && (
              <>
                <button onClick={() => show("rules")}>
                  ♠ Правила игры <ChevronRight />
                </button>
                <button onClick={eclipse}>
                  ☾ Общий чат «Затмение» <ChevronRight />
                </button>
              </>
            )}
          </div>
        </>
      ) : tab === "rules" ? (
        <section className="mf-rules">
          <h2>Правила «Мафии»</h2>
          <p>
            За столом 6, 8, 10 или 12 игроков. Город побеждает, когда выбывает
            вся мафия. Мафии достаточно сравняться числом с городом.
          </p>
          <h3>Ночь</h3>
          <p>
            Мафия выбирает жертву за 20 секунд. При равенстве решает голос Дона
            среди лидеров. Дон ищет комиссара, комиссар проверяет принадлежность
            к мафии, доктор спасает одного игрока, включая себя. Дважды подряд
            лечить одного человека нельзя. На каждый из этих ходов отводится 10
            секунд.
          </p>
          <p>
            Мирный житель может сделать одну тайную догадку за ночь. Она не
            влияет на голосование.
          </p>
          <h3>День</h3>
          <p>
            Обсуждение длится минуту, голосование — 20 секунд. При ничьей даётся
            ещё 15 секунд на обсуждение и 10 на переголосование. Повторная ничья
            оставляет всех за столом. У выбывающего есть 15 секунд на последнее
            слово.
          </p>
          <p>
            Два пропуска обязательного выбора подряд приводят к выбыванию.
            Нажмите на аватар для выбора действия. После игры откройте «Как всё
            было» для разбора партии.
          </p>
        </section>
      ) : tab === "rent" ? (
        <Rental kind={kind} {...props} done={() => show("main")} />
      ) : (
        <>
          {desktop ? (
            <div className="pc-hall-title">
              <h2>{bottle ? "Столы Бутылочки" : "Комнаты Мафии"}</h2>
              <button className="primary" onClick={() => cmd("join", { kind })}>
                Быстрая игра
              </button>
              <button onClick={() => show("rent")}>＋ Создать</button>
              {!bottle && (
                <button onClick={() => show("rules")}>Правила</button>
              )}
            </div>
          ) : (
            <h2>{bottle ? "Игровые столы" : "Комнаты"}</h2>
          )}
          <input
            placeholder="Название или номер"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          <select
            aria-label="Тип"
            value={type}
            onChange={(e) => F(e.target.value)}
          >
            <option value="all">Все типы</option>
            <option value="public">Общие</option>
            <option value="private">Приватные</option>
          </select>
          <select
            aria-label="Статус"
            value={status}
            onChange={(e) => U(e.target.value)}
          >
            <option value="all">Все стадии</option>
            <option value="wait">{bottle ? "Ждём других" : "Ожидание"}</option>
            <option value="playing">В игре</option>
          </select>
          {!list.length && <p>Подходящих комнат пока нет.</p>}
          {list.map((x) => (
            <section className="lobby-card" key={x.id}>
              <b>
                {x.title} №{fmt(x.number)}
              </b>
              <small>
                {x.owner === data.me.id
                  ? "Вы владелец"
                  : x.invited
                    ? "Вас пригласили"
                    : x.owner
                      ? labels[modes.indexOf(x.mode)]
                      : "Общая"}{" "}
                · {bottle && x.state === "Ожидание" ? "Ждём других" : x.state}
              </small>
              <p>
                {x.count}/{x.capacity} игроков · {x.watchers} зрителей{" "}
                {x.expires > 0 && " · " + clock(x.expires, now)}
              </p>
              {x.mode === "password" &&
                !x.invited &&
                x.owner !== data.me.id && (
                  <input
                    type="password"
                    placeholder="Пароль"
                    value={pw[x.id] || ""}
                    onChange={(e) => P({ ...pw, [x.id]: e.target.value })}
                  />
                )}
              {x.joinable && (
                <button
                  className="primary"
                  onClick={() =>
                    cmd("join", { kind, room: x.id, password: pw[x.id] })
                  }
                >
                  Войти
                </button>
              )}
              {x.watch && (
                <button
                  onClick={() =>
                    cmd("watch", { kind, room: x.id, password: pw[x.id] })
                  }
                >
                  <Eye size={16} />
                  {bottle ? "Наблюдать" : "Смотреть"}
                </button>
              )}
            </section>
          ))}
          <button onClick={() => show("rent")}>
            <Plus />
            Создать {bottle ? "стол" : "комнату"}
          </button>
        </>
      )}
    </div>
  );
}
export function Tools({
  tab,
  setTab,
  ...props
}: Props & { tab: string; setTab: (x: string) => void }) {
  const { data, cmd, now } = props,
    r = data.room!,
    m = r.meta;
  const toggle = (v: string) => setTab(v === tab ? "" : v);
  if (r.kind === "arrows") return null;
  return (
    <div className="lobby-tools">
      <b>
        {m.title} №{fmt(m.number)}
      </b>
      <small>
        {m.watchers} зрителей{" "}
        {m.expires > 0 && " · Аренда " + clock(m.expires, now)}
      </small>
      {r.watching ? (
        <>
          <p>Вы наблюдаете за игрой</p>
          {m.joinable && (
            <button onClick={() => cmd("sit")}>Занять место</button>
          )}
        </>
      ) : (
        <>
          {r.kind === "bottle" && (
            <button
              onClick={(event) => {
                event.currentTarget.closest("dialog")?.close();
                cmd("switchTable", { room: r.id });
              }}
            >
              <Shuffle size={16} />
              Сменить стол
            </button>
          )}
          {(!m.owner || m.owner === data.me.id) && (
            <button onClick={() => toggle("invite")}>
              <UserPlus size={16} />
              Пригласить
            </button>
          )}
          {m.owner === data.me.id && (
            <button onClick={() => toggle("manage")}>
              <Settings size={16} />
              Управление
            </button>
          )}
        </>
      )}
      {tab === "invite" && (
        <section>
          <p>Выберите участника для приглашения в №{fmt(m.number)}</p>
          {Object.values(data.users)
            .filter((x) => !r.players.includes(x.id))
            .map((x) => (
              <button
                key={x.id}
                onClick={async () => {
                  if (await cmd("invite", { to: x.id })) setTab("sent");
                }}
              >
                <span style={{ color: x.color }}>{x.name}</span> · ID {x.id}
              </button>
            ))}
        </section>
      )}
      {tab === "sent" && <p>Приглашение отправлено</p>}
      {tab === "manage" &&
        (r.kind === "bottle" || r.phase === "wait") &&
        r.players
          .filter((x) => x !== data.me.id)
          .map((x) => (
            <button
              key={x}
              onClick={() =>
                confirm("Исключить игрока?") && cmd("ban", { to: x })
              }
            >
              Исключить ·{" "}
              <span style={{ color: data.users[x].color }}>
                {data.users[x].name}
              </span>
            </button>
          ))}
      {tab === "manage" && (
        <Rental kind={r.kind} meta={m} {...props} done={() => setTab("")} />
      )}
    </div>
  );
}

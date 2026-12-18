import { useState, useEffect, useRef } from "react";
import type { Props } from "./Party";
import {
  roles,
  evil,
  newGame,
  advance,
  mix,
  actors,
  targets,
  labels,
  alive,
  type Game,
} from "./mafiaEngine";
import {
  ArrowLeft,
  DoorOpen,
  Plus,
  Play,
  Send,
  MoonStar,
  Sun,
  FastForward,
  X,
  Settings,
  Eye,
  Gift,
  Shield,
  Drama,
} from "lucide-react";
import { gifts, prices } from "./gifts";
import "./mafia.css";
const plans = [1, 3, 6, 24],
  pricesRoom = [100, 270, 500, 1500];
const pool = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const template = {
  id: 0,
  title: "Полночь",
  size: 10,
  count: 0,
  owner: false,
  end: 0,
  manual: false,
  access: 0,
  password: "",
  watch: true,
  running: false,
};
type Room = typeof template;
type Line = { user: number; body: string };
const common = [
  { ...template, id: 1, title: "Старый порт", count: 3 },
  { ...template, id: 2, title: "Ночной проспект", count: 9 },
  { ...template, id: 3, title: "Сити", count: 6 },
  { ...template, id: 4, title: "Тихий квартал", count: 10, running: true },
  {
    ...template,
    id: 5,
    title: "Закрытый клуб",
    count: 5,
    access: 1,
    password: "1234",
  },
];
const defaults = {
  rentals: [] as Room[],
  serial: 100,
  played: 0,
  wins: 0,
  checks: 0,
  saves: 0,
  log: {
    lobby: [
      { user: 0, body: "Всем привет! Кто идёт в «Мафию»?" },
      { user: 2, body: "В комнате №2 осталось одно место." },
      { user: 3, body: "Я за быстрый старт!" },
    ],
  } as Record<string, Line[]>,
};
type Session = {
  room: Room;
  seats: number[];
  game: Game | null;
  watch: boolean;
};
const read = (): typeof defaults =>
  JSON.parse(localStorage.midnight || "null") ?? defaults;
const clock = (n: number) =>
  [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
const desc = [
  "Ночью голосуйте с мафией и ищите комиссара. При ничьей ваш голос решает исход среди лидеров.",
  "Выберите жертву вместе с командой. Победите, когда вас будет не меньше, чем мирных.",
  "Проверяйте одного игрока за ночь на принадлежность к мафии.",
  "Спасайте одного игрока за ночь. Можно лечить себя. Нельзя лечить одного игрока две ночи подряд.",
  "Слушайте участников и голосуйте днём. Найдите всех членов мафии.",
];
export function MafiaStats() {
  const a = read();
  return (
    <div className="ar-stats">
      <b>Мафия</b> · Игр {a.played} · Побед {a.wins} ·{" "}
      {a.played ? Math.round((100 * a.wins) / a.played) : 0}%
      <small>
        Проверки {a.checks} · Спасения {a.saves}{" "}
        {a.wins > 0 ? "· 🏆 Первая победа" : ""}
      </small>
    </div>
  );
}
const position = (i: number, n: number) => ({
  left: 50 + 40 * Math.sin((i * 2 * Math.PI) / n) + "%",
  top: 50 - 40 * Math.cos((i * 2 * Math.PI) / n) + "%",
});
export default function Mafia({
  s,
  patch,
  avatar,
  names,
  profile,
  back,
  money,
}: Props) {
  const [data, set] = useState(read),
    [session, B] = useState<Session | null>(() =>
      JSON.parse(sessionStorage.midnight || "null"),
    ),
    [now, N] = useState(Date.now),
    [panel, P] = useState(""),
    [draft, D] = useState(template),
    [plan, F] = useState(0),
    [q, Q] = useState(""),
    [type, T] = useState(0),
    [filter, L] = useState(0),
    [who, W] = useState(-1),
    [msg, M] = useState(""),
    [pw, K] = useState(""),
    [pick, C] = useState(-1),
    [tab, U] = useState(""),
    [alert, A] = useState(""),
    [gift, G] = useState<{ id: number; icon: string } | null>(null),
    [flipped, J] = useState(false);
  const modal = useRef<HTMLDialogElement>(null),
    feed = useRef<HTMLDivElement>(null);
  const r = session?.room ?? template,
    g = session?.game,
    p = g?.phase,
    watch = !!session?.watch,
    ids = session?.seats ?? [],
    me = g?.me ?? ids.indexOf(9),
    dead = !!g?.dead.includes(me),
    role = g && me >= 0 ? g.deck[me] : null;
  const rooms = [...common, ...data.rentals.filter((x) => x.end > now)],
    bots = pool.filter((i) => !s.blocked.includes(i)),
    name = (v: number) => (v === 9 ? s.name : names[v]);
  const remaining = Math.max(0, Math.ceil((r.end - now) / 1000)),
    left = g ? Math.max(0, Math.ceil((g.until - now) / 1000)) : 0,
    night = !!p && ["attack", "check", "heal", "don"].includes(p),
    day = p === "day" || p === "tie",
    voting = p === "vote" || p === "again",
    ended = p === "end",
    playing = g && !ended && p !== "count";
  const myTurn = !!g && actors(g).includes(me) && g.choice === null,
    legal = g && myTurn ? targets(g, me) : [],
    team = p === "attack" && role && evil(role) && !dead,
    showVotes = p === "word" || p === "tie" || p === "verdict" || ended;
  const publicRoom = "room" + r.id,
    privateChannel = watch
      ? "Зрители"
      : dead
        ? "Выбывшие"
        : team
          ? "Мафия"
          : "",
    localChannel = privateChannel && playing ? privateChannel : "Комната",
    channel = !session ? "Лобби" : tab || localChannel;
  const key =
    channel === "Лобби"
      ? "lobby"
      : channel === "Комната"
        ? publicRoom
        : publicRoom + channel + g?.started;
  const enabled =
    channel === "Лобби" ||
    channel === privateChannel ||
    (channel === "Комната" &&
      !watch &&
      (!g ||
        ended ||
        p === "count" ||
        (!dead && (day || (p === "word" && me === g.nominee)))));
  const messages = data.log[key] || [];
  const log = (body: string, user = -1, k = publicRoom) =>
    set((a) => ({
      ...a,
      log: { ...a.log, [k]: [...(a.log[k] || []), { body, user }].slice(-60) },
    }));
  const change = (v: Partial<Session>) =>
    B((old) => (old ? { ...old, ...v } : null));
  const store = (room: Room) => {
    set((a) => ({
      ...a,
      serial: Math.max(a.serial, room.id),
      rentals: [
        ...a.rentals.filter((x) => x.id !== room.id && x.end > now),
        room,
      ],
    }));
  };
  const open = (id: number) => {
    W(id);
    P("Участник");
  };
  const leave = () => {
    B(null);
    P("");
    C(-1);
    U("");
    M("");
    A("");
    G(null);
  };
  const start = (seats: number[]) => {
    change({ game: newGame(seats, Date.now()) });
    P("");
    A("");
    J(false);
    C(-1);
    U("");
  };
  const join = (room: Room) => {
    if (room.end && room.end <= Date.now()) return;
    if (!room.owner && room.access === 1 && pw !== room.password) {
      D(room);
      K("");
      P("Пароль");
      return;
    }
    if (bots.length < room.size - (room.running ? 0 : 1)) {
      A("Для полного состава разблокируйте участников в настройках.");
      P("");
      return;
    }
    const seats = mix(bots).slice(0, room.count);
    if (!room.running) seats.unshift(9);
    B({
      room,
      seats,
      watch: room.running,
      game: room.running ? newGame(seats, Date.now(), true) : null,
    });
    log(
      room.running ? "Вы наблюдаете за игрой" : s.name + " за столом",
      -1,
      "room" + room.id,
    );
    P("");
    K("");
    C(-1);
    A("");
    M("");
    J(false);
    U("");
    window.scrollTo(0, 0);
  };
  const step = () => {
    if (!session || !g) return;
    if (ended) {
      if (r.end && !remaining) {
        leave();
        A("Аренда завершена");
        return;
      }
      change({ game: null, seats: watch ? ids.slice(0, -1) : ids });
      C(-1);
      U("");
      P("");
      J(false);
      return;
    }
    const next = advance(g, Date.now());
    change({ game: next });
    C(-1);
    U("");
    M("");
    if (next.phase === "deal") J(false);
    if (next.phase === "attack" && role && evil(role) && !dead) {
      const ally = Object.keys(next.teamVotes)[0];
      if (ally !== undefined)
        log(
          "Мой выбор — №" + (next.teamVotes[+ally] + 1),
          ids[+ally],
          publicRoom + "Мафия" + next.started,
        );
    }
    if (next.phase === "end") P("");
    if (next.phase === "day") {
      const live = alive(next);
      const bot = live.find((i) => i !== me);
      if (bot !== undefined) {
        const suspect = mix(live.filter((i) => i !== bot))[0];
        log("Что думаете про №" + (suspect + 1) + "?", ids[bot]);
        const reply = live.find((i) => i !== me && i !== bot);
        if (reply !== undefined)
          log("Давайте послушаем остальных.", ids[reply]);
      }
    }
    if (next.phase === "word" && next.nominee !== me)
      log("Запомните, кто голосовал против меня.", ids[next.nominee]);
    if (["dawn", "tie", "verdict"].includes(next.phase)) log(next.news);
    if (next.removed && !g.removed)
      log("№" + (me + 1) + " исключён за неактивность");
    if (next.phase === "end") {
      log("Победа · " + next.winner);
      if (role) {
        const won = !next.removed && evil(role) === (next.winner === "Мафия");
        set((a) => ({
          ...a,
          played: a.played + 1,
          wins: a.wins + Number(won),
          checks: a.checks + (role === "Комиссар" ? next.checks : 0),
          saves: a.saves + (role === "Доктор" ? next.saves : 0),
        }));
      }
    }
  };
  useEffect(() => {
    localStorage.midnight = JSON.stringify(data);
  }, [data]);
  useEffect(() => {
    if (session) sessionStorage.midnight = JSON.stringify(session);
    else sessionStorage.removeItem("midnight");
  }, [session]);
  useEffect(() => {
    const t = setInterval(() => N(Date.now()), 200);
    return () => {
      clearInterval(t);
      sessionStorage.removeItem("midnight");
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    if (r.end && remaining === 0 && (!g || p === "count")) {
      leave();
      A("Аренда завершена");
      return;
    }
    if (g && (now >= g.until || (voting && g.choice !== null))) step();
    else if (!g && !watch && ids.length === r.size && !r.manual) start(ids);
  }, [now]);
  useEffect(() => {
    if (g || watch || !session || ids.length >= r.size || r.manual) return;
    const t = setTimeout(() => {
      const v = bots.find((x) => !ids.includes(x));
      if (v !== undefined) {
        change({ seats: [...ids, v] });
        log(name(v) + " за столом");
      }
    }, 1400);
    return () => clearTimeout(t);
  }, [session]);
  useEffect(() => {
    if (panel) modal.current?.showModal();
    else modal.current?.close();
  }, [panel]);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages, channel]);
  useEffect(() => {
    if (gift) {
      const t = setTimeout(() => G(null), 1500);
      return () => clearTimeout(t);
    }
  }, [gift]);
  useEffect(() => {
    if (remaining === 600 || remaining === 60)
      log("До окончания аренды " + clock(remaining));
  }, [remaining]);
  const selected = ids.indexOf(who);
  const canGift =
    session &&
    !watch &&
    selected >= 0 &&
    selected !== me &&
    (!g || ended || (day && !dead && !g.dead.includes(selected)));
  const choose = (x: number) => {
    if (
      !g ||
      Date.now() >= g.until ||
      !myTurn ||
      !(legal.includes(x) || (voting && x === -1))
    )
      return;
    change({ game: { ...g, choice: x, miss: 0 } });
    C(-1);
  };
  const submit = () => {
    if (!enabled || !msg.trim()) return;
    log(msg.trim(), 9, key);
    M("");
  };
  const chat = (
    <section className="mf-chat">
      {session ? (
        <div className="mf-tabs">
          {[...new Set([localChannel, "Комната", "Лобби"])].map((v) => (
            <button
              key={v}
              className={channel === v ? "active" : ""}
              onClick={() => {
                U(v);
                M("");
              }}
            >
              {v}
            </button>
          ))}
        </div>
      ) : (
        <h3>Общий чат · Мафия</h3>
      )}
      <div ref={feed} className="mf-feed">
        {messages.map((x, i) => (
          <div key={i}>
            {x.user >= 0 ? (
              <button disabled={x.user === 9} onClick={() => open(x.user)}>
                {avatar(x.user, 28)}
                {name(x.user)}
              </button>
            ) : (
              <small>Ведущий · </small>
            )}
            {x.body}
          </div>
        ))}
        {!messages.length && <small>Здесь пока нет сообщений</small>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          disabled={!enabled}
          maxLength={260}
          placeholder={
            enabled ? "Написать сообщение…" : "Чат доступен для чтения"
          }
          value={msg}
          onChange={(e) => M(e.target.value)}
        />
        <button disabled={!enabled} aria-label="Отправить">
          <Send size={18} />
        </button>
      </form>
    </section>
  );
  const rates = (
    <select
      aria-label="Аренда"
      value={plan}
      onChange={(e) => F(+e.target.value)}
    >
      {plans.map((v, i) => (
        <option key={i} value={i}>
          {v} ч · {pricesRoom[i]} орбов
        </option>
      ))}
    </select>
  );
  const options = (
    <>
      <label>
        Название
        <input
          maxLength={25}
          value={draft.title}
          onChange={(e) => D({ ...draft, title: e.target.value })}
        />
      </label>
      <select
        aria-label="Доступ"
        value={draft.access}
        onChange={(e) => D({ ...draft, access: +e.target.value })}
      >
        {["Открытый вход", "По паролю", "Только по приглашению"].map((x, i) => (
          <option key={i} value={i}>
            {x}
          </option>
        ))}
      </select>
      {draft.access === 1 && (
        <input
          type="password"
          placeholder="Вымышленный пароль"
          value={draft.password}
          onChange={(e) => D({ ...draft, password: e.target.value })}
        />
      )}
      <label>
        <input
          type="checkbox"
          checked={draft.watch}
          onChange={() => D({ ...draft, watch: !draft.watch })}
        />{" "}
        Разрешить наблюдателей
      </label>
    </>
  );
  const invalid =
    !draft.title.trim() || (draft.access === 1 && !draft.password);
  const again = () => {
    if (watch) {
      change({
        watch: false,
        seats: [9, ...ids.slice(0, r.size - 1)],
        game: null,
      });
      return;
    }
    start(ids);
  };
  const roleName = role && p !== "count" ? role : "";
  const canSee = (i: number) =>
    g &&
    (ended ||
      g.dead.includes(i) ||
      (!!roleName && evil(roleName) && evil(g.deck[i]) && i !== me));
  const action = (
    {
      attack: "Выберите жертву",
      don: "Найдите комиссара",
      check: "Проверьте игрока",
      heal: "Кого спасти?",
      vote: "Кого исключить?",
      again: "Выберите из лидеров",
    } as Record<string, string>
  )[p || ""];

  return (
    <div className="mf">
      <div className="mf-bar">
        <button
          aria-label="Назад"
          onClick={() =>
            !session
              ? back()
              : playing && !dead && !watch
                ? P("Покинуть игру?")
                : leave()
          }
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <b>{session ? r.title + " · №" + r.id : "Мафия"}</b>
          <small>
            {session
              ? watch
                ? "Вы наблюдаете за игрой"
                : ids.length +
                  "/" +
                  r.size +
                  " · " +
                  (dead ? "Вы выбыли" : "Боты")
              : "MIDNIGHT · 18+ · Боты"}{" "}
            {r.end > 0 && " · " + clock(remaining)}
          </small>
        </div>
        {r.owner && (
          <button
            aria-label="Управление"
            onClick={() => {
              D(r);
              F(0);
              P("Управление");
            }}
          >
            <Settings size={18} />
          </button>
        )}
        <button onClick={() => P("Статистика")}>Статистика</button>
      </div>
      {alert && <p>{alert}</p>}
      {!session ? (
        <>
          <div className="mf-city">
            <div>
              <small>ОРБИТА / MIDNIGHT</small>
              <h1>Мафия</h1>Город засыпает. Кому ты веришь?
            </div>
            <Drama />
          </div>
          {chat}
          <div className="mf-menu">
            <button
              className="primary"
              onClick={() =>
                join(
                  common
                    .filter((x) => !x.running && !x.access && x.count < x.size)
                    .sort((a, b) => b.count - a.count)[0],
                )
              }
            >
              <Play />
              Быстрая игра
            </button>
            <button
              onClick={() => {
                P("Комнаты");
                Q("");
                T(0);
                L(0);
              }}
            >
              <DoorOpen />
              Комнаты
            </button>
            <button
              onClick={() => {
                D(template);
                F(0);
                P("Создать комнату");
              }}
            >
              <Plus />
              Создать комнату
            </button>
          </div>
        </>
      ) : (
        <>
          {r.end > 0 && remaining <= 600 && (
            <p>
              {remaining
                ? "До окончания аренды " + clock(remaining)
                : "Аренда истекла. Доиграйте текущую партию."}
            </p>
          )}
          <section className={"mf-game " + (night ? "night" : "")}>
            <div className="mf-heading">
              <b>{p ? labels[p] : "Ожидание игроков"}</b>
              {g && <strong>{clock(left).slice(3)}</strong>}
            </div>
            <div className="mf-table">
              <div className="mf-ring" />
              <div className="mf-center">
                {night ? (
                  <MoonStar />
                ) : day || p === "dawn" ? (
                  <Sun />
                ) : (
                  <Drama />
                )}
                <b>
                  {ended
                    ? g?.winner + " побеждает!"
                    : g
                      ? (night ? "Ночь " : "День ") + g.day
                      : "Набор игроков"}
                </b>
                <small>
                  {myTurn
                    ? action
                    : ended
                      ? "Роли раскрыты"
                      : g
                        ? alive(g).length + " в игре"
                        : ids.length + " из " + r.size}
                </small>
              </div>
              {Array.from({ length: r.size }, (_, i) => {
                const v = ids[i],
                  out = g?.dead.includes(i),
                  votes = g
                    ? Object.entries(g.votes)
                        .filter(([, x]) => x === i)
                        .map(([k]) => "№" + (+k + 1))
                    : [];
                return (
                  <div
                    key={i}
                    style={position(i, r.size)}
                    className={
                      "mf-seat " +
                      (out ? "out " : "") +
                      (i === me ? "me " : "") +
                      (legal.includes(i) ? "legal " : "") +
                      (pick === i || g?.choice === i ? "selected " : "")
                    }
                  >
                    <button
                      className="mf-face"
                      aria-label={"Место " + (i + 1)}
                      onClick={() =>
                        v === undefined
                          ? P("Пригласить")
                          : legal.includes(i)
                            ? C(i)
                            : i === me
                              ? roleName && P("Моя роль")
                              : open(v)
                      }
                    >
                      {v !== undefined ? avatar(v, 52) : "+"}
                      <em>{i + 1}</em>
                      {showVotes && votes.length > 0 && (
                        <strong>{votes.length}</strong>
                      )}
                      {i === me && g?.miss === 1 && <sup>Zz</sup>}
                    </button>
                    {v !== undefined && (
                      <button
                        className="mf-name"
                        onClick={() =>
                          i === me ? roleName && P("Моя роль") : open(v)
                        }
                      >
                        {i === me ? "Вы" : name(v)}
                      </button>
                    )}
                    {canSee(i) && (
                      <small>
                        {g?.deck[i] === "Мирный житель" ? "Мирный" : g?.deck[i]}
                      </small>
                    )}
                  </div>
                );
              })}
              {g && p === "deal" && !watch && (
                <button
                  className={"mf-card " + (flipped ? "flip" : "")}
                  onClick={() => J(true)}
                >
                  <Shield />
                  {flipped ? role : "Открыть роль"}
                  <small>{flipped ? "Ваша карта" : "Нажмите на карту"}</small>
                </button>
              )}
              {gift && (
                <span
                  className="mf-parcel"
                  style={
                    {
                      ...position(ids.indexOf(gift.id), r.size),
                      "--a": position(me, r.size).left,
                      "--b": position(me, r.size).top,
                    } as React.CSSProperties
                  }
                >
                  {gift.icon}
                </span>
              )}
            </div>
            {!g ? (
              <>
                {watch ? (
                  <button className="primary" onClick={again}>
                    Занять место
                  </button>
                ) : (
                  <>
                    {ids.length < r.size && (
                      <button onClick={() => P("Пригласить")}>
                        Пригласить
                      </button>
                    )}
                    {r.manual && (
                      <button
                        disabled={ids.length !== r.size}
                        className="primary"
                        onClick={again}
                      >
                        Начать игру
                      </button>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                {watch && <small>Вы наблюдаете за игрой</small>}
                {g.removed && <p>Вы исключены за два пропуска</p>}
                {myTurn && (
                  <div>
                    <b>
                      {pick >= 0
                        ? "№" + (pick + 1) + " · " + name(ids[pick])
                        : action}
                    </b>
                    <br />
                    <button
                      className="primary"
                      disabled={!legal.includes(pick)}
                      onClick={() => choose(pick)}
                    >
                      {voting ? "Подтвердить голос" : "Подтвердить"}
                    </button>
                    {voting && (
                      <button onClick={() => choose(-1)}>Воздержаться</button>
                    )}
                  </div>
                )}
                {g.choice !== null && <small>Ваш выбор принят</small>}
                {team && (
                  <p>
                    Голоса команды ·{" "}
                    {Object.entries(g.teamVotes)
                      .map(([k, v]) => "№" + (+k + 1) + " → №" + (v + 1))
                      .join(" · ")}
                  </p>
                )}
                {["dawn", "tie", "word", "verdict"].includes(g.phase) && (
                  <b>{g.news}</b>
                )}
                {day && <p>Обсудите подозрения в чате комнаты</p>}
                {showVotes && (
                  <details>
                    <summary>Кто за кого голосовал</summary>
                    {Object.entries(g.votes).map(([k, v]) => (
                      <small key={k}>
                        №{+k + 1} → {v < 0 ? "Воздержался" : "№" + (v + 1)}
                      </small>
                    ))}
                  </details>
                )}
                {p === "dawn" &&
                  g.attack >= 0 &&
                  g.dead.includes(g.attack) &&
                  g.attack !== g.heal && (
                    <div className="mf-focus">
                      {avatar(ids[g.attack], 46)}
                      {name(ids[g.attack])}
                    </div>
                  )}{" "}
                {p === "word" && (
                  <div className="mf-focus">
                    {avatar(ids[g.nominee], 46)}
                    {name(ids[g.nominee])}
                  </div>
                )}{" "}
                {g.notes.length > 0 && !ended && (
                  <small>Только вам · {g.notes.at(-1)}</small>
                )}
                {ended && (
                  <>
                    <p>
                      Партия{" "}
                      {clock(Math.floor((g.finished - g.started) / 1000))} ·
                      Проверок {g.checks} · Спасений {g.saves}
                    </p>
                    <small>Возвращение в комнату через {left} с</small>
                  </>
                )}
                <div className="mf-controls">
                  {roleName && (
                    <button onClick={() => P("Моя роль")}>
                      <Shield size={16} />
                      Моя роль
                    </button>
                  )}
                  <button disabled={myTurn} onClick={step}>
                    <FastForward size={16} />
                    Ускорить этап
                  </button>
                </div>
              </>
            )}
          </section>
          {chat}
        </>
      )}
      <dialog ref={modal} onCancel={() => P("")}>
        <button
          style={{ float: "right" }}
          aria-label="Закрыть"
          onClick={() => P("")}
        >
          <X size={16} />
        </button>
        <h3>{panel}</h3>
        {panel === "Статистика" && <MafiaStats />}
        {panel === "Комнаты" && (
          <>
            <input
              placeholder="Название или номер комнаты"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            <select
              aria-label="Тип"
              value={type}
              onChange={(e) => T(+e.target.value)}
            >
              <option value="0">Все типы</option>
              <option value="1">Общие</option>
              <option value="2">Приватные</option>
            </select>
            <select
              aria-label="Состояние"
              value={filter}
              onChange={(e) => L(+e.target.value)}
            >
              <option value="0">Все состояния</option>
              <option value="1">Ожидание</option>
              <option value="2">В игре</option>
            </select>
            {rooms
              .filter(
                (x) =>
                  (!type || type === (x.owner || x.access ? 2 : 1)) &&
                  (!filter || filter === (x.running ? 2 : 1)) &&
                  (x.title + " №" + x.id)
                    .toLowerCase()
                    .includes(q.toLowerCase().trim()),
              )
              .map((x) => (
                <div className="mf-entry" key={x.id}>
                  <div>
                    <b>
                      {x.title} №{x.id}
                    </b>
                    <small>
                      {x.count}/{x.size} ·{" "}
                      {x.owner ? "Владелец" : x.access ? "Приватная" : "Общая"}{" "}
                      · {x.running ? "В игре" : "Ожидание"}
                    </small>
                  </div>
                  {(!x.running || x.watch) && (
                    <button onClick={() => join(x)}>
                      {x.running ? (
                        <>
                          <Eye size={14} />
                          Смотреть
                        </>
                      ) : (
                        "Войти"
                      )}
                    </button>
                  )}
                </div>
              ))}
          </>
        )}
        {panel === "Пароль" && (
          <>
            <p>Демопароль 1234</p>
            <input
              type="password"
              value={pw}
              onChange={(e) => K(e.target.value)}
            />
            <button
              disabled={pw !== draft.password}
              onClick={() => join(draft)}
            >
              Войти
            </button>
          </>
        )}
        {panel === "Создать комнату" && (
          <>
            {options}
            <select
              aria-label="Вместимость"
              value={draft.size}
              onChange={(e) => D({ ...draft, size: +e.target.value })}
            >
              {[6, 8, 10, 12].map((v) => (
                <option key={v} value={v}>
                  {v} игроков
                </option>
              ))}
            </select>
            {rates}
            <label>
              <input
                type="checkbox"
                checked={draft.manual}
                onChange={() => D({ ...draft, manual: !draft.manual })}
              />{" "}
              Ручной запуск
            </label>
            <p>
              Баланс {s.balance} · Стоимость {pricesRoom[plan]} орбов
            </p>
            <button
              className="primary"
              disabled={
                invalid ||
                s.balance < pricesRoom[plan] ||
                bots.length < draft.size - 1
              }
              onClick={() => {
                const x = {
                  ...draft,
                  count: draft.manual ? 0 : draft.size - 2,
                  id: data.serial + 1,
                  owner: true,
                  end: Date.now() + plans[plan] * 3600000,
                };
                money(-pricesRoom[plan], "Аренда · Мафия");
                store(x);
                join(x);
              }}
            >
              Арендовать
            </button>
          </>
        )}
        {panel === "Управление" && (
          <>
            {options}
            <button
              disabled={invalid}
              onClick={() => {
                store(draft);
                change({ room: draft });
                P("");
              }}
            >
              Сохранить
            </button>
            <p>До окончания аренды {clock(remaining)}</p>
            {rates}
            <button
              disabled={s.balance < pricesRoom[plan]}
              onClick={() => {
                const x = {
                  ...r,
                  end: Math.max(Date.now(), r.end) + plans[plan] * 3600000,
                };
                store(x);
                change({ room: x });
                money(-pricesRoom[plan], "Продление · Мафия");
                log("Аренда продлена");
                P("");
              }}
            >
              Продлить
            </button>
          </>
        )}
        {panel === "Пригласить" && !g && (
          <>
            {bots
              .filter((x) => !ids.includes(x))
              .map((v) => (
                <button
                  key={v}
                  disabled={ids.length >= r.size}
                  onClick={() => {
                    change({ seats: [...ids, v] });
                    log(name(v) + " за столом");
                    P("");
                  }}
                >
                  {name(v)}
                </button>
              ))}
            <button
              disabled={ids.length >= r.size}
              onClick={() => {
                change({
                  seats: [
                    ...ids,
                    ...mix(bots.filter((v) => !ids.includes(v))),
                  ].slice(0, r.size),
                });
                P("");
              }}
            >
              Заполнить ботами
            </button>
          </>
        )}
        {panel === "Моя роль" && role && (
          <>
            <h2>{role}</h2>
            <p>{desc[roles.indexOf(role)]}</p>
            {g?.notes.map((x) => (
              <p key={x}>{x}</p>
            ))}
          </>
        )}
        {panel === "Участник" && who >= 0 && (
          <>
            {profile(who)}
            {showVotes && g && (
              <p>
                Голоса против ·{" "}
                {Object.entries(g.votes)
                  .filter(([, v]) => v === selected)
                  .map(([k]) => "№" + (+k + 1))
                  .join(", ") || "нет"}
              </p>
            )}
            <button
              onClick={() =>
                patch({
                  friends: s.friends.includes(who)
                    ? s.friends.filter((x) => x !== who)
                    : [...s.friends, who],
                })
              }
            >
              {s.friends.includes(who) ? "Убрать из друзей" : "Дружить"}
            </button>
            {!playing && (
              <button onClick={() => P("Личное сообщение")}>Написать</button>
            )}
            {session && (
              <button disabled={!canGift} onClick={() => P("Подарок")}>
                <Gift size={16} />
                Подарок
              </button>
            )}
            {r.owner && !g && selected > 0 && (
              <button
                onClick={() => {
                  change({ seats: ids.filter((v) => v !== who) });
                  P("");
                }}
              >
                Исключить
              </button>
            )}
          </>
        )}
        {panel === "Личное сообщение" &&
          (!playing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(
                  new FormData(e.currentTarget).get("body"),
                ).trim();
                if (value) {
                  patch({
                    chat: { ...s.chat, [who]: [...(s.chat[who] || []), value] },
                  });
                  P("");
                }
              }}
            >
              <input name="body" maxLength={300} />
              <button>Отправить</button>
            </form>
          ) : (
            <p>Недоступно во время игры</p>
          ))}
        {panel === "Подарок" &&
          (canGift ? (
            gifts.map((v, i) => (
              <button
                key={v}
                disabled={prices[i] > s.balance}
                onClick={() => {
                  money(-prices[i], v + " → " + name(who));
                  log(v + " → " + name(who), 9);
                  G({ id: who, icon: Array.from(v)[0] });
                  P("");
                }}
              >
                {v} · {prices[i]}
              </button>
            ))
          ) : (
            <p>На этом этапе подарки недоступны</p>
          ))}
        {panel === "Покинуть игру?" && (
          <>
            <p>
              Вы выйдете из текущей партии. Партия с ботами будет остановлена.
            </p>
            <button onClick={() => P("")}>Остаться</button>
            <button onClick={leave}>Покинуть</button>
          </>
        )}
      </dialog>
    </div>
  );
}

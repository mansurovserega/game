import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ArrowLeft,
  Gift,
  Smile,
  UserPlus,
  Trophy,
  Settings,
  Send,
  X,
  Heart,
  Lock,
  Users,
  ChartColumn,
  Play,
  Plus,
  Eye,
} from "lucide-react";
import type { initial } from "./main";
import "./party.css";
type Account = typeof initial;
type Props = {
  s: Account;
  patch: (v: Partial<Account>) => void;
  money: (amount: number, title: string) => void;
  names: string[];
  avatar: (id: number, size?: number) => ReactNode;
  profile: (id: number) => ReactNode;
  back: () => void;
};
const me = 9,
  order = [9, 0, 2, 1, 4, 3, 6, 5, 8, 7],
  costs = [1000, 2700, 5000, 9000, 16000],
  hours = [1, 3, 6, 12, 24];
const access = [
  "Открытый вход",
  "По паролю",
  "По приглашению",
  "Только друзья",
];
const gifts = [
  "🌹 Роза",
  "💋 Поцелуй",
  "🍸 Коктейль",
  "🧸 Мишка",
  "💐 Букет",
  "🍾 Шампанское",
  "💍 Кольцо",
  "👑 Корона",
  "🪐 Планета",
];
const prices = [50, 100, 150, 250, 500, 750, 2000, 5000, 10000];
const skins = [
  "Классическая",
  "Романтическая",
  "Золотая",
  "Галактика",
  "Ледяная",
  "Огненная",
];
const options = [
  "Быстрая игра",
  "Общие столы",
  "Приватные столы",
  "Создать приватный стол",
  "Рейтинг",
  "Статистика",
];
const icons = [Play, Users, Lock, Plus, Trophy, ChartColumn];
const times = {
  ready: 15,
  spin: 6,
  point: 1,
  join: 1,
  choice: 20,
  result: 3,
  return: 1,
  next: 1,
  wait: 0,
};
type Phase = keyof typeof times;
const pick = (a: number[]) => a[Math.floor(Math.random() * a.length)];
const toggle = (a: number[], x: number) =>
  a.includes(x) ? a.filter((i) => i !== x) : [...a, x];
const clock = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
const config = {
  name: "Ночной клуб",
  mode: 0,
  password: "",
  watch: true,
  theme: 0,
};
type Room = typeof config & {
  id: number;
  end: number;
  count: number;
  owner: boolean;
  ban: number[];
  mods: number[];
};
function make(id: number, count: number, end = 0): Room {
  return {
    ...config,
    name: end ? "Космический бар" : "Общий стол",
    id,
    count,
    end,
    owner: false,
    ban: [],
    mods: [],
  };
}
type Line = { id: number; text: string; time: string; heart?: boolean };
const defaults = {
  rooms: [] as Room[],
  chat: {} as Record<number, Line[]>,
  spins: 0,
  kisses: 0,
  sent: 0,
  spent: 0,
  rents: 0,
  seen: [] as number[],
  skin: 0,
  mute: [] as number[],
  sound: false,
  system: true,
  publicKiss: true,
  seconds: 0,
};
const seatPos = (i: number, r = 40) => ({
  left: 50 + r * Math.sin((i * Math.PI) / 5) + "%",
  top: 50 - r * Math.cos((i * Math.PI) / 5) + "%",
});
function Glass({
  angle,
  skin,
  spin,
}: {
  angle: number;
  skin: number;
  spin: boolean;
}) {
  return (
    <svg
      className="glass"
      viewBox="0 0 80 200"
      style={{
        transform: "rotate(" + angle + "deg)",
        transition: spin
          ? "transform " + times.spin + "s cubic-bezier(.18,.64,.21,1)"
          : "none",
        filter:
          "hue-rotate(" +
          [0, 160, 245, 95, 32, 210][skin] +
          "deg) drop-shadow(0 0 10px #57fff95c)",
      }}
      aria-label="Бутылочка"
    >
      <defs>
        <linearGradient id="jade">
          <stop stopColor="#07576b" />
          <stop offset=".14" stopColor="#55fadc" />
          <stop offset=".26" stopColor="#178783" />
          <stop offset=".68" stopColor="#062e4b" />
          <stop offset=".92" stopColor="#0ba69f" />
          <stop offset="1" stopColor="#97fff0" />
        </linearGradient>
      </defs>
      <path
        d="M30 10H50L52 64Q53 76 64 84Q73 92 73 108V181Q73 193 61 193H19Q7 193 7 181V108Q7 92 16 84Q27 76 28 64Z"
        fill="url(#jade)"
        stroke="#79fbe0"
        strokeWidth="2"
      />
      <rect x="26" y="5" width="28" height="15" rx="4" fill="#ffc16e" />
      <path
        d="M27 24H53M26 64H54M8 110H72M8 167H72"
        stroke="#ffe6ad"
        strokeWidth="4"
      />
      <rect x="8" y="112" width="64" height="53" fill="#122342" />
      <path
        d="M40 118L45 134L60 139L45 144L40 159L35 144L20 139L35 134Z"
        fill="#ffde97"
      />
      <path
        d="M33 30L32 64M16 103L16 178"
        stroke="white"
        opacity=".45"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}
export default function Party({
  s,
  patch,
  money,
  avatar,
  names,
  profile,
  back,
}: Props) {
  const [b, set] = useState<typeof defaults>(
    () => JSON.parse(localStorage.kiss || "null") ?? defaults,
  );
  const update = (v: Partial<typeof defaults>) =>
    set((old) => ({ ...old, ...v }));
  useEffect(() => {
    localStorage.kiss = JSON.stringify(b);
  }, [b]);
  const [now, N] = useState(Date.now),
    [id, ID] = useState(0),
    [panel, P] = useState(""),
    [cfg, D] = useState(config),
    [plan, F] = useState(0),
    [query, Q] = useState(""),
    [password, K] = useState(""),
    [spectate, watchMode] = useState(false),
    [mutedUntil, muteBot] = useState<Record<number, number>>({}),
    [locked, L] = useState(0),
    [seats, S] = useState<number[]>([]),
    [turn, T] = useState(0),
    [target, A] = useState(-1),
    [phase, H] = useState<Phase>("wait"),
    [start, U] = useState(0),
    [angle, G] = useState(0),
    [yes, Y] = useState<boolean | null>(null),
    [kiss, J] = useState(false),
    [text, B] = useState(""),
    [who, W] = useState(0),
    [item, I] = useState(0),
    [to, C] = useState<number[]>([]),
    [privacy, V] = useState(0),
    [note, E] = useState(""),
    [flight, Z] = useState<number[]>([]),
    [period, R] = useState(0),
    [category, M] = useState(0),
    [status, O] = useState("");
  const modal = useRef<HTMLDialogElement>(null),
    feed = useRef<HTMLDivElement>(null),
    miss = useRef(0),
    audio = useRef<AudioContext | null>(null),
    entered = useRef(0);
  const demo = useRef(Date.now() + 3600000);
  const rooms = [
    ...[10, 9, 7, 5, 3, 0].map((n, i) => make(i + 1, n)),
    { ...make(1052, 6, demo.current), mode: 1, password: "1234" },
    { ...make(1053, 7, demo.current + 3600000), name: "Вечеринка" },
    ...b.rooms,
  ];
  const room = rooms.find((r) => r.id === id) ?? rooms[0],
    remaining = Math.max(0, Math.ceil((room.end - now) / 1000));
  const name = (i: number) => (i === me ? s.name : names[i]),
    bots = seats.filter((i) => i >= 0 && i !== me),
    my = seats.indexOf(me);
  const lines = b.chat[id] || [];
  const log = (text: string, player = -1, key = id) =>
    set((old) => ({
      ...old,
      chat: {
        ...old.chat,
        [key]: [
          ...(old.chat[key] || []),
          { id: player, text, time: new Date().toTimeString().slice(0, 5) },
        ].slice(-50),
      },
    }));
  const save = (r: Room) =>
    update({
      rooms: [...b.rooms.filter((x) => x.id !== r.id && x.end > Date.now()), r],
    });
  const stage = (p: Phase) => {
    H(p);
    U(Date.now());
    N(Date.now());
  };
  const sound = () => {
    if (!b.sound || !audio.current) return;
    const ctx = audio.current,
      o = ctx.createOscillator(),
      g = ctx.createGain();
    o.frequency.value = 660;
    g.gain.value = 0.05;
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
  };
  const leave = () => {
    if (id) log("Вы покинули стол");
    update({
      seconds: b.seconds + Math.floor((Date.now() - entered.current) / 1000),
    });
    ID(0);
    P("");
    stage("wait");
    S([]);
    B("");
    Z([]);
  };
  const layout = (r: Room) =>
    order.map((v, i) => {
      const bot = i === 0 ? 12 : v;
      return (i === 0 ? r.count === 10 : i <= r.count) &&
        !s.blocked.includes(bot) &&
        !r.ban.includes(bot)
        ? bot
        : -1;
    });
  const enter = (r: Room, watch = false) => {
    if (r.end && r.end <= Date.now()) return;
    if (!r.owner && r.mode === 1 && password !== r.password) {
      L(r.id);
      watchMode(watch);
      P("Пароль стола");
      return;
    }
    const a = layout(r);
    if (!watch && a[0] < 0) a[0] = me;
    ID(r.id);
    muteBot({});
    if (b.sound) {
      audio.current ??= new AudioContext();
      audio.current.resume();
    }
    S(a);
    T(pick(a.map((x, i) => (x < 0 ? -1 : i)).filter((i) => i >= 0)) ?? 0);
    A(-1);
    G(0);
    P("");
    K("");
    O("");
    Q("");
    miss.current = 0;
    entered.current = Date.now();
    stage("wait");
    update({
      seen: [...new Set([...b.seen, ...a.filter((x) => x >= 0 && x !== me)])],
    });
    log(
      a.includes(me) ? s.name + " за столом" : "Вы наблюдаете за игрой",
      -1,
      r.id,
    );
    const first = a.find((x) => x >= 0 && x !== me);
    if (first !== undefined) log("Всем привет! 👋", first, r.id);
    window.scrollTo(0, 0);
  };
  const candidates = (i: number) =>
    seats
      .map((v, j) => (v >= 0 && j % 2 !== i % 2 ? j : -1))
      .filter((j) => j >= 0);
  const active = seats.filter((x) => x >= 0).length;
  const involved = my >= 0 && (my === turn || my === target);
  const elapsed = (now - start) / 1000,
    left = Math.max(0, Math.ceil(times[phase] - elapsed));
  const spin = () => {
    const t = pick(candidates(turn));
    if (t === undefined) return;
    A(t);
    G((a) => a + 1800 + ((t * 36 - (a % 360) + 360) % 360));
    Y(null);
    J(false);
    stage("spin");
    log(name(seats[turn]) + " вращает бутылочку");
    if (turn === my) {
      miss.current = 0;
      update({ spins: b.spins + 1 });
    }
  };
  const next = () => {
    for (let k = 1; k <= 10; k++) {
      const i = (turn + k) % 10;
      if (seats[i] >= 0) {
        T(i);
        A(-1);
        stage("ready");
        if (i === my) sound();
        break;
      }
    }
  };
  useEffect(() => {
    const t = setInterval(() => N(Date.now()), 125);
    return () => {
      clearInterval(t);
      audio.current?.close();
    };
  }, []);
  useEffect(() => {
    if (panel) modal.current?.showModal();
    else modal.current?.close();
  }, [panel]);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [lines]);
  useEffect(() => {
    if (
      !id ||
      my >= 0 ||
      seats[0] !== 12 ||
      now - entered.current < 12000 ||
      !["next", "ready", "wait"].includes(phase)
    )
      return;
    S(seats.map((v, i) => (i === 0 ? -1 : v)));
    log("Дима вышел. Нажмите +1, чтобы занять место.");
  }, [now]);
  useEffect(() => {
    if (!id) return;
    const t = setInterval(() => {
      const available = seats.filter(
        (v) => v >= 0 && v !== me && !(mutedUntil[v] > Date.now()),
      );
      if (available.length)
        log(
          [
            "Кто ещё из Павлодара?",
            "Давайте ещё круг!",
            "Как у вас настроение?",
            "Вот это поворот 😄",
            "Всем хорошего вечера!",
          ][pick([0, 1, 2, 3, 4])],
          pick(available),
        );
    }, 18000);
    return () => clearInterval(t);
  }, [id, seats, mutedUntil]);
  useEffect(() => {
    if (!id) return;
    if (room.end && !remaining && ["ready", "wait", "next"].includes(phase)) {
      leave();
      O("Аренда завершена");
      return;
    }
    if (active < 3 || !candidates(turn).length) {
      if (phase !== "wait") {
        A(-1);
        stage("wait");
      }
      return;
    }
    if (phase === "wait") {
      if (seats[turn] < 0) next();
      else {
        stage("ready");
        if (turn === my) sound();
      }
      return;
    }
    if (seats[turn] < 0 || (target >= 0 && seats[target] < 0)) {
      next();
      return;
    }
    switch (phase) {
      case "ready":
        if (turn !== my && elapsed >= 1.6) spin();
        else if (!left) {
          if (++miss.current >= 3) {
            S(seats.map((v) => (v === me ? -1 : v)));
            log("Три пропуска. Вы наблюдатель.");
          }
          next();
        }
        break;
      case "spin":
        if (!left) stage("point");
        break;
      case "point":
        if (!left) stage("join");
        break;
      case "join":
        if (!left) stage("choice");
        break;
      case "choice":
        if (!left || (elapsed >= 2 && (!involved || yes !== null))) {
          const ok =
            (!involved || yes === true) &&
            Math.random() < 0.72 &&
            (involved || Math.random() < 0.72);
          J(ok);
          stage("result");
          if (ok) {
            sound();
            if (!involved || b.publicKiss)
              log(
                "💋 " +
                  name(seats[turn]) +
                  " и " +
                  name(seats[target]) +
                  " обменялись поцелуем",
              );
          }
          if (involved) {
            money(20, "Бутылочка");
            if (ok) update({ kisses: b.kisses + 1 });
          }
        }
        break;
      case "result":
        if (!left) stage("return");
        break;
      case "return":
        if (!left) stage("next");
        break;
      case "next":
        if (!left) next();
    }
  }, [now, id]);
  useEffect(() => {
    if (id && room.end && [900, 300, 60, 10].includes(remaining))
      log("До закрытия " + clock(remaining));
  }, [remaining, id]);
  useEffect(() => {
    if (flight.length) {
      const timer = setTimeout(() => Z([]), 1800);
      return () => clearTimeout(timer);
    }
  }, [flight]);

  const show = (title: string) => {
    O("");
    P(title);
  };
  const user = (i: number) => {
    if (i === me) {
      show("Настройки");
      return;
    }
    W(i);
    show("Участник");
  };
  const shop = (ids: number[]) => {
    C(ids);
    E("");
    show("Подарки");
  };
  const total = to.length * prices[item];
  const sendGift = () => {
    if (!total || total > s.balance || to.some((i) => !bots.includes(i)))
      return;
    money(-total, "Подарки · " + gifts[item]);
    update({ sent: b.sent + to.length, spent: b.spent + total });
    Z(to);
    const label =
      gifts[item] +
      " → " +
      to.map(name).join(", ") +
      (note ? " · " + note : "");
    log(
      [s.name, "🔒 Лично", "🔒 Тайный поклонник"][privacy] + " · " + label,
      privacy ? -3 : -2,
    );
    P("");
  };
  const invite = (v: number) => {
    const index = seats.findIndex((x, i) => x < 0 && order[i] === v);
    if (index < 0) return;
    S(seats.map((x, i) => (i === index ? v : x)));
    log(name(v) + " за столом по приглашению");
    update({ seen: [...new Set([...b.seen, v])] });
    P("");
  };
  const remove = (v: number) => {
    S(seats.map((x) => (x === v ? -1 : x)));
    log(name(v) + " покидает стол");
    P("");
  };
  const openMenu = (i: number) => {
    if (i === 0) {
      const free = rooms.filter((r) => !r.end && r.count >= 3 && r.count < 10);
      enter(free[pick(free.map((_, i) => i))]);
      return;
    }
    D(config);
    F(0);
    Q("");
    show(options[i]);
  };
  const center = ["join", "choice", "result"].includes(phase);
  const pair =
    phase !== "spin" &&
    phase !== "ready" &&
    phase !== "wait" &&
    phase !== "next";
  const current = name(seats[turn]);
  const title = {
    wait: "Ждём игроков",
    ready: turn === my ? "Ваш ход" : "Ход · " + current,
    spin: "Бутылочка вращается",
    point: current + " и " + name(seats[target]),
    join: "В центре стола",
    choice: involved
      ? yes === null
        ? "Вы будете целоваться?"
        : "Ждём второго игрока"
      : "Пара принимает решение",
    result: kiss ? "Взаимный поцелуй!" : "Поцелуй не состоялся",
    return: "Возвращение на места",
    next: "Передача хода",
  }[phase];
  const rates = (
    <select
      aria-label="Время аренды"
      value={plan}
      onChange={(e) => F(+e.target.value)}
    >
      {hours.map((h, i) => (
        <option key={h} value={i}>
          {h} ч · {costs[i]} орбов
        </option>
      ))}
    </select>
  );
  const price = (
    <p>
      Баланс {s.balance} ·{" "}
      {s.balance >= costs[plan]
        ? "Останется " + (s.balance - costs[plan])
        : "Недостаточно орбов"}
    </p>
  );
  const owned = room.owner;
  const rankNames = [
    "Сердцеед",
    "Щедрость",
    "Популярность",
    "Активность",
    "Душа компании",
    "Коллекционер",
  ];
  return (
    <div className="party">
      {!id ? (
        <>
          <button onClick={back}>
            <ArrowLeft size={16} /> Все игры
          </button>
          <div className="club">
            <div>
              <strong>KISS PARTY</strong>
              <h1>Бутылочка</h1>
              <p>До 10 игроков · Демо с ботами</p>
              <button className="primary" onClick={() => openMenu(0)}>
                <Play size={17} />
                Быстрая игра
              </button>
            </div>
            <Glass skin={b.skin} angle={28} spin={false} />
          </div>
          {!panel && status && <p>{status}</p>}
          <div className="party-menu">
            {options.slice(1).map((v, i) => {
              const Icon = icons[i + 1];
              return (
                <button key={v} onClick={() => openMenu(i + 1)}>
                  <Icon />
                  {v}
                </button>
              );
            })}
            <button onClick={() => show("Настройки")}>
              <Settings />
              Настройки
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="tools">
            <button onClick={leave} aria-label="Выйти из-за стола">
              <ArrowLeft size={18} />
            </button>
            <div>
              <b>
                {room.name} № {String(id).padStart(4, "0")}
              </b>
              <small>
                <i />
                {active}/10 · {my < 0 ? "Наблюдение" : "Боты"}{" "}
                {room.end > 0 && " · " + clock(remaining)}
              </small>
            </div>
            {owned && (
              <button
                onClick={() => {
                  D(room);
                  F(0);
                  show("Управление");
                }}
              >
                Управление
              </button>
            )}
            <button
              aria-label="Настройки стола"
              onClick={() => show("Настройки")}
            >
              <Settings size={18} />
            </button>
          </div>
          <div className="party-layout">
            <section className={"arena theme" + room.theme}>
              <div className="ticker" aria-live="polite">
                {title} {phase !== "wait" && <b>{left} с</b>}
              </div>
              <div className="mat">
                <div className="felt" />
                <div className="dial" />
                {!center && (
                  <Glass
                    angle={angle}
                    spin={phase === "spin"}
                    skin={turn === my ? b.skin : turn % 6}
                  />
                )}
                {seats.map((v, i) => {
                  const moving = center && (turn === i || target === i),
                    r = phase === "result" && kiss ? 7.5 : 13;
                  return (
                    <button
                      key={i}
                      className={
                        "seat " +
                        (i % 2 ? "pink " : "") +
                        (i === turn && phase !== "wait"
                          ? "golden "
                          : pair && i === target
                            ? "rose "
                            : "") +
                        (moving ? "moving " : "") +
                        (v < 0 ? "empty" : "")
                      }
                      style={
                        moving
                          ? {
                              left: 50 + (i === turn ? -r : r) + "%",
                              top: "50%",
                            }
                          : seatPos(i)
                      }
                      disabled={v < 0 && (my >= 0 || i % 2 !== 0)}
                      onClick={() => {
                        if (v >= 0) user(v);
                        else {
                          S(seats.map((x, j) => (i === j ? me : x)));
                          miss.current = 0;
                          log("Вы заняли место № " + (i + 1));
                        }
                      }}
                    >
                      {v < 0 ? (
                        <span>+{i + 1}</span>
                      ) : (
                        <>
                          {avatar(v, 54)}
                          <small>
                            {v === me ? "Вы" : name(v)}
                            {room.mods.includes(v) ? " ★" : ""}
                          </small>
                        </>
                      )}
                    </button>
                  );
                })}
                {kiss && phase === "result" && <div className="love">💖</div>}
                {flight.map((v) => (
                  <div
                    key={v}
                    className="parcel"
                    style={seatPos(seats.indexOf(v))}
                  >
                    {Array.from(gifts[item])[0]}
                  </div>
                ))}
              </div>
              <div className="controls">
                {phase === "ready" && my === turn ? (
                  <button className="primary" onClick={spin}>
                    Крутить бутылочку
                  </button>
                ) : phase === "choice" && involved && yes === null ? (
                  <>
                    <button className="primary" onClick={() => Y(true)}>
                      <Heart size={16} />
                      Целоваться
                    </button>
                    <button onClick={() => Y(false)}>Не целоваться</button>
                  </>
                ) : my < 0 ? (
                  <small>
                    {seats.some((v, i) => v < 0 && i % 2 === 0)
                      ? "Нажмите на свободное синее место"
                      : "Вы наблюдаете за игрой"}
                  </small>
                ) : phase === "result" && involved ? (
                  <b>+20 орбов за участие</b>
                ) : (
                  <small>
                    {phase === "wait"
                      ? "Пригласите друзей за стол"
                      : phase === "choice"
                        ? "Выбор участников скрыт"
                        : "Ход передаётся по часовой стрелке"}
                  </small>
                )}
              </div>
              <div className="actions">
                <button onClick={() => shop([])}>
                  <Gift />
                  Подарки
                </button>
                <button onClick={() => show("Эмоции")}>
                  <Smile />
                  Эмоции
                </button>
                <button onClick={() => show("Пригласить")}>
                  <UserPlus />
                  Пригласить
                </button>
                <button onClick={() => show("Рейтинг")}>
                  <Trophy />
                  Топ
                </button>
              </div>
            </section>
            <section className="roomchat">
              <details open>
                <summary>
                  Чат стола <small>№ {id}</small>
                </summary>
                <div ref={feed} className="lines">
                  {lines.map((l, j) =>
                    (l.id === -1 && !b.system) ||
                    b.mute.includes(l.id) ||
                    s.blocked.includes(l.id) ? null : (
                      <div key={j} className={l.id < 0 ? "event" : ""}>
                        <small>{l.time} </small>
                        {l.id >= 0 && (
                          <button onClick={() => user(l.id)}>
                            {name(l.id)}
                          </button>
                        )}
                        {l.id === -3 && "Только вам · "}
                        {l.text}{" "}
                        {l.id >= 0 && (
                          <button
                            aria-label="Реакция"
                            onClick={() =>
                              update({
                                chat: {
                                  ...b.chat,
                                  [id]: lines.map((x, k) =>
                                    k === j ? { ...x, heart: !x.heart } : x,
                                  ),
                                },
                              })
                            }
                          >
                            {l.heart ? "❤️" : "♡"}
                          </button>
                        )}
                      </div>
                    ),
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (text.trim()) {
                      log(text.trim(), me);
                      B("");
                    }
                  }}
                >
                  <input
                    placeholder="Сообщение…"
                    maxLength={300}
                    value={text}
                    onChange={(e) => B(e.target.value)}
                  />
                  <button className="primary" aria-label="Отправить">
                    <Send size={17} />
                  </button>
                </form>
              </details>
            </section>
          </div>
        </>
      )}
      <dialog ref={modal} onCancel={() => P("")}>
        <button className="dismiss" aria-label="Закрыть" onClick={() => P("")}>
          <X size={18} />
        </button>
        <h3>{panel === "Участник" ? name(who) : panel}</h3>
        {(panel === options[1] || panel === options[2]) && (
          <>
            <input
              placeholder="Поиск по номеру"
              value={query}
              onChange={(e) => Q(e.target.value)}
            />
            {rooms
              .filter(
                (r) =>
                  (panel === options[1] ? !r.end : r.end > now) &&
                  String(r.id).padStart(4, "0").includes(query),
              )
              .map((r) => {
                const a = layout(r),
                  n = a.filter((v) => v >= 0).length;
                return (
                  <div className="entry" key={r.id}>
                    <b>
                      {r.name} № {String(r.id).padStart(4, "0")}
                    </b>
                    <small>
                      {n}/10 · Свободно {10 - n} · Друзей{" "}
                      {a.filter((v) => s.friends.includes(v)).length}{" "}
                      {r.end > 0 &&
                        " · " +
                          (r.owner ? "Владелец" : access[r.mode]) +
                          " · " +
                          clock(Math.ceil((r.end - now) / 1000))}
                    </small>
                    {n < 10 && <button onClick={() => enter(r)}>Войти</button>}
                    {r.watch && (
                      <button onClick={() => enter(r, true)}>
                        <Eye size={15} />
                        Наблюдать
                      </button>
                    )}
                  </div>
                );
              })}
          </>
        )}
        {panel === "Пароль стола" && (
          <>
            <p>Демопароль 1234</p>
            <input
              type="password"
              value={password}
              onChange={(e) => K(e.target.value)}
            />
            <button
              disabled={password !== "1234"}
              onClick={() =>
                enter(
                  rooms.find((r) => r.id === locked)!,
                  spectate,
                )
              }
            >
              Войти
            </button>
          </>
        )}
        {(panel === options[3] || panel === "Управление") && (
          <>
            <label>
              Название стола
              <input
                maxLength={28}
                value={cfg.name}
                onChange={(e) => D({ ...cfg, name: e.target.value })}
              />
            </label>
            <select
              value={cfg.mode}
              onChange={(e) => D({ ...cfg, mode: +e.target.value })}
            >
              {access.map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
            {cfg.mode === 1 && (
              <input
                placeholder="Только вымышленный пароль"
                type="password"
                value={cfg.password}
                onChange={(e) => D({ ...cfg, password: e.target.value })}
              />
            )}
            <p>
              <input
                type="checkbox"
                checked={cfg.watch}
                onChange={() => D({ ...cfg, watch: !cfg.watch })}
              />{" "}
              Разрешить наблюдателей
            </p>
            <select
              value={cfg.theme}
              onChange={(e) => D({ ...cfg, theme: +e.target.value })}
            >
              {["Галактика", "Лагуна", "Сакура"].map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
            {!id ? (
              <>
                {rates}
                {price}
                <button
                  disabled={
                    !cfg.name.trim() ||
                    (cfg.mode === 1 && !cfg.password) ||
                    s.balance < costs[plan]
                  }
                  className="primary"
                  onClick={() => {
                    const r = {
                      ...make(
                        1054 + b.rents,
                        5,
                        Date.now() + hours[plan] * 3600000,
                      ),
                      ...cfg,
                      owner: true,
                    };
                    money(-costs[plan], "Аренда № " + r.id);
                    save(r);
                    update({ rents: b.rents + 1 });
                    enter(r);
                  }}
                >
                  Арендовать стол
                </button>
              </>
            ) : (
              <>
                <button
                  disabled={
                    !cfg.name.trim() || (cfg.mode === 1 && !cfg.password)
                  }
                  onClick={() => {
                    save({ ...room, ...cfg });
                    P("");
                  }}
                >
                  Сохранить
                </button>
                <p>Осталось {clock(remaining)}</p>
                {rates}
                {price}
                <button
                  disabled={!remaining || s.balance < costs[plan]}
                  onClick={() => {
                    money(-costs[plan], "Продление № " + id);
                    save({ ...room, end: room.end + hours[plan] * 3600000 });
                    log("Аренда продлена на " + hours[plan] + " ч");
                    P("");
                  }}
                >
                  Продлить аренду
                </button>
                <button onClick={() => show("Закрыть стол без возврата?")}>
                  Закрыть стол
                </button>
              </>
            )}
          </>
        )}
        {panel === "Закрыть стол без возврата?" && (
          <button
            onClick={() => {
              update({ rooms: b.rooms.filter((r) => r.id !== id) });
              leave();
            }}
          >
            Подтвердить закрытие
          </button>
        )}

        {panel === "Подарки" && (
          <>
            <div className="catalog">
              {gifts.map((g, i) => (
                <button
                  key={g}
                  className={item === i ? "active" : ""}
                  onClick={() => I(i)}
                >
                  {g}
                  <small>{prices[i]} 🟡</small>
                </button>
              ))}
            </div>
            <p>Получатели · {to.length}</p>
            {["Всем девушкам", "Всем парням", "Всем"].map((v, i) => (
              <button
                key={v}
                onClick={() =>
                  C(
                    bots.filter(
                      (x) => i === 2 || seats.indexOf(x) % 2 === 1 - i,
                    ),
                  )
                }
              >
                {v}
              </button>
            ))}
            <p />
            {bots.map((v) => (
              <button
                key={v}
                className={to.includes(v) ? "active" : ""}
                onClick={() => C(toggle(to, v))}
              >
                {name(v)}
              </button>
            ))}
            <select
              aria-label="Видимость"
              value={privacy}
              onChange={(e) => V(+e.target.value)}
            >
              {["Публичный", "Приватный", "Анонимный"].map((x, i) => (
                <option key={x} value={i}>
                  {x}
                </option>
              ))}
            </select>
            <input
              maxLength={100}
              placeholder="Сообщение к подарку"
              value={note}
              onChange={(e) => E(e.target.value)}
            />
            <p>
              Итого {total} · Баланс {s.balance}
            </p>
            <button
              className="primary"
              disabled={!total || total > s.balance}
              onClick={sendGift}
            >
              Отправить подарок
            </button>
          </>
        )}
        {panel === "Эмоции" &&
          ["💖", "🥰", "😂", "🙌", "🔥", "🎉"].map((x) => (
            <button
              key={x}
              onClick={() => {
                log(x, me);
                P("");
              }}
            >
              {x}
            </button>
          ))}
        {panel === "Пригласить" && (
          <>
            <p>Друзья со свободным местом за столом</p>
            {s.friends
              .filter(
                (v) =>
                  !s.blocked.includes(v) &&
                  !room.ban.includes(v) &&
                  seats[order.indexOf(v)] === -1,
              )
              .map((v) => (
                <button key={v} onClick={() => invite(v)}>
                  {name(v)}
                </button>
              ))}
            <small>Если список пуст, свободных мест для друзей нет.</small>
          </>
        )}
        {panel === "Участник" && (
          <>
            {profile(who)}
            <button onClick={() => shop([who])} disabled={!bots.includes(who)}>
              Подарок
            </button>
            <button
              onClick={() => {
                E("");
                show("Личное сообщение");
              }}
            >
              Написать
            </button>
            <button onClick={() => patch({ friends: toggle(s.friends, who) })}>
              {s.friends.includes(who) ? "Убрать из друзей" : "Дружить"}
            </button>
            <button onClick={() => update({ mute: toggle(b.mute, who) })}>
              {b.mute.includes(who) ? "Показать сообщения" : "Скрыть сообщения"}
            </button>
            <button
              onClick={() => {
                patch({ blocked: [...s.blocked, who] });
                remove(who);
              }}
            >
              Заблокировать
            </button>
            {["Симпатия", "Предложить отношения", "Пожаловаться"].map((v) => (
              <button
                key={v}
                onClick={() => {
                  log(v + " · " + name(who) + " · Только демо", -3);
                  O("Действие записано локально");
                }}
              >
                {v}
              </button>
            ))}
            {owned && (
              <>
                <hr />
                <button
                  onClick={() =>
                    muteBot({
                      ...mutedUntil,
                      [who]: mutedUntil[who] > now ? 0 : Date.now() + 60000,
                    })
                  }
                >
                  {mutedUntil[who] > now ? "Снять мут" : "Мут на минуту"}
                </button>
                <button onClick={() => remove(who)}>Удалить из комнаты</button>
                <button
                  onClick={() => {
                    save({ ...room, ban: [...room.ban, who] });
                    remove(who);
                  }}
                >
                  Запретить вход
                </button>
                <button
                  onClick={() =>
                    save({ ...room, mods: toggle(room.mods, who) })
                  }
                >
                  {room.mods.includes(who)
                    ? "Снять роль"
                    : "Назначить модератором"}
                </button>
              </>
            )}
            {status}
          </>
        )}
        {panel === "Личное сообщение" && (
          <>
            <p>{name(who)}</p>
            <input value={note} onChange={(e) => E(e.target.value)} />
            <button
              disabled={!note.trim()}
              onClick={() => {
                patch({
                  chat: { ...s.chat, [who]: [...(s.chat[who] || []), note] },
                });
                P("");
              }}
            >
              Отправить
            </button>
          </>
        )}
        {panel === "Настройки" && (
          <>
            <p>Моя бутылочка</p>
            <select
              value={b.skin}
              onChange={(e) => update({ skin: +e.target.value })}
            >
              {skins.map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={b.sound}
                onChange={() => {
                  audio.current ??= new AudioContext();
                  audio.current.resume();
                  update({ sound: !b.sound });
                }}
              />{" "}
              Звуки
            </label>
            <label>
              <input
                type="checkbox"
                checked={b.system}
                onChange={() => update({ system: !b.system })}
              />{" "}
              Системные сообщения
            </label>
            <label>
              <input
                type="checkbox"
                checked={b.publicKiss}
                onChange={() => update({ publicKiss: !b.publicKiss })}
              />{" "}
              Показывать мои поцелуи в чате
            </label>
            <p>
              15 секунд на ход, 6 на вращение, 20 на решение. После трёх
              пропущенных вращений вы станете наблюдателем.
            </p>
          </>
        )}
        {panel === "Статистика" &&
          Object.entries({
            Вращения: b.spins,
            "Взаимные поцелуи": b.kisses,
            Подарено: b.sent,
            "Потрачено на подарки": b.spent,
            Участники: b.seen.length,
            "Арендовано столов": b.rents,
            "Время за столами": clock(b.seconds),
          }).map(([k, v]) => (
            <p key={k}>
              {k} · {v}
            </p>
          ))}
        {panel === "Рейтинг" && (
          <>
            <select value={category} onChange={(e) => M(+e.target.value)}>
              {rankNames.map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
            <select value={period} onChange={(e) => R(+e.target.value)}>
              {["Сутки", "Неделя", "Месяц", "Всё время"].map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
            <p>Демонстрационный топ</p>
            {order.slice(1, 6).map((_, i) => (
              <p key={i}>
                {i + 1}. {name(order[1 + ((i + category + period) % 9)])} ·{" "}
                {(6 - i) * (period + 1)}
              </p>
            ))}
          </>
        )}
      </dialog>
    </div>
  );
}

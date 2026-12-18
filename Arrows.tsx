import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Heart,
  Star,
  Send,
  Gift,
  X,
  Reply,
  Smile,
  MessagesSquare,
  MoveUpRight,
} from "lucide-react";
import type { Props } from "./Party";
import { gifts, prices } from "./gifts";
import "./arrows.css";

const me = 9,
  women = [0, 1, 3, 5, 7, 13, 14, 15, 16],
  men = [2, 4, 6, 8, 12, 17, 18, 19, 20];
const duration = {
  search: 4,
  select: 20,
  reveal: 4,
  rate: 10,
  result: 5,
  paused: 0,
};
type Phase = keyof typeof duration;
type Message = { by: number; body: string; quote?: string };
const defaults = {
  games: 0,
  done: 0,
  sent: 0,
  received: 0,
  mutual: 0,
  reports: [] as number[],
  messages: [
    { by: 0, body: "Всем удачи! 💜" },
    { by: 2, body: "Кто со мной в следующий раунд?" },
    { by: 1, body: "Уже в поиске ✨" },
  ] as Message[],
};
function read() {
  return (JSON.parse(localStorage.arrows || "null") ??
    defaults) as typeof defaults;
}
export function ArrowStats() {
  const a = read();
  return (
    <div className="ar-stats">
      <b>Стрелы</b> · Игр {a.games} · Завершено {a.done}
      <small>
        Симпатии · Отправлено {a.sent} · Получено {a.received} · Взаимных{" "}
        {a.mutual}
      </small>
    </div>
  );
}
function shuffle(ids: number[]) {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const score = () =>
  Math.random() < 0.09 ? 0 : 1 + Math.floor(Math.random() * 5);
function Connections({
  rows,
  votes,
}: {
  rows: number[];
  votes: Record<number, number[]>;
}) {
  return (
    <svg
      className="ar-lines"
      viewBox="0 0 500 120"
      preserveAspectRatio="none"
      aria-label="Результаты симпатий"
    >
      <defs>
        {["#a397ff", "#ff69b1"].map((color, k) => (
          <marker
            key={k}
            id={"tip" + k}
            markerUnits="userSpaceOnUse"
            markerWidth="14"
            markerHeight="12"
            refX="11"
            refY="6"
            orient="auto-start-reverse"
          >
            <path fill={color} d="M0 0L13 6L0 12L3 6Z" />
          </marker>
        ))}
      </defs>
      {[false, true].map((layer) =>
        rows.slice(0, 5).map((w, i) =>
          rows.slice(5).map((m, j) => {
            const down = votes[w]?.includes(m),
              up = votes[m]?.includes(w),
              both = Boolean(up && down);
            if (!(up || down) || both !== layer) return null;
            const x = 50 + i * 100,
              y = 50 + j * 100;
            return (
              <g key={i + "-" + j} className={both ? "ar-both" : ""}>
                <line
                  x1={down ? x : y}
                  x2={down ? y : x}
                  y1={down ? 5 : 115}
                  y2={down ? 115 : 5}
                  stroke={both ? "#ff69b1" : "#a397ff"}
                  strokeWidth={both ? 4 : 2}
                  markerEnd={both ? "url(#tip1)" : "url(#tip0)"}
                  markerStart={both ? "url(#tip1)" : undefined}
                />
                {both && (
                  <text
                    x={x * 0.62 + y * 0.38}
                    y="53"
                    textAnchor="middle"
                    fill="#ff83bf"
                    stroke="#481338"
                    strokeWidth="1"
                    fontSize="26"
                  >
                    ♥
                  </text>
                )}
              </g>
            );
          }),
        ),
      )}
    </svg>
  );
}
export default function Arrows({
  s,
  patch,
  money,
  names,
  profile,
  avatar,
  back,
}: Props) {
  const [saved] = useState(
    () =>
      JSON.parse(sessionStorage.arrowRound || "null") as null | {
        phase: Phase;
        start: number;
        rows: number[];
        chosen: number[];
        locked: boolean;
        votes: Record<number, number[]>;
        pairs: number[];
        idx: number;
        sleep: boolean;
        mine: number;
        sent: boolean;
        other: number;
        hint: string;
      },
  );
  const [data, set] = useState(read),
    [phase, H] = useState<Phase>(saved?.phase ?? "search"),
    [now, N] = useState(Date.now),
    [start, U] = useState(saved?.start ?? Date.now()),
    [rows, S] = useState<number[]>(saved?.rows ?? []),
    [chosen, C] = useState<number[]>(saved?.chosen ?? []),
    [locked, L] = useState(saved?.locked ?? false),
    [votes, V] = useState<Record<number, number[]>>(saved?.votes ?? {}),
    [pairs, P] = useState<number[]>(saved?.pairs ?? []),
    [idx, I] = useState(saved?.idx ?? 0),
    [sleep, Z] = useState(saved?.sleep ?? false),
    [mine, M] = useState(saved?.mine ?? 0),
    [sent, F] = useState(saved?.sent ?? false),
    [other, O] = useState(saved?.other ?? 0),
    [msg, B] = useState(""),
    [quote, Q] = useState(""),
    [who, W] = useState(-1),
    [tab, T] = useState(""),
    [dm, D] = useState(""),
    [parcel, G] = useState<{ to: number; text: string } | null>(null),
    [hint, A] = useState(saved?.hint ?? ""),
    [stickers, E] = useState(false);
  useEffect(() => {
    sessionStorage.arrowRound = JSON.stringify({
      phase,
      start,
      rows,
      chosen,
      locked,
      votes,
      pairs,
      idx,
      sleep,
      mine,
      sent,
      other,
      hint,
    });
  }, [
    phase,
    start,
    rows,
    chosen,
    locked,
    votes,
    pairs,
    idx,
    sleep,
    mine,
    sent,
    other,
    hint,
  ]);
  useEffect(
    () => () => {
      sessionStorage.removeItem("arrowRound");
    },
    [],
  );
  const feed = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    last = useRef(0);
  const stage = (p: Phase) => {
    const t = Date.now();
    H(p);
    N(t);
    U(t);
  };
  const update = (v: Partial<typeof defaults>) => set((a) => ({ ...a, ...v }));
  const name = (id: number) => (id === me ? s.name : names[id]);
  const allowed = (id: number) => !s.blocked.includes(id);
  const say = (m: Message) =>
    set((a) => ({ ...a, messages: [...a.messages, m].slice(-80) }));
  const open = (id: number, t = "profile") => {
    W(id);
    T(t);
    D("");
  };
  const elapsed = (now - start) / 1000,
    left = Math.max(0, Math.ceil(duration[phase] - elapsed));
  const queue = phase === "search" || phase === "paused",
    select = phase === "select",
    rate = phase === "rate",
    result = phase === "result",
    pair = pairs[idx];
  const ready = Math.min(9, Math.floor(elapsed / 1.4)) + (locked ? 1 : 0);
  function begin() {
    const team = (ids: number[], size: number) =>
      shuffle(ids.filter(allowed))
        .sort((a, b) => Number(rows.includes(a)) - Number(rows.includes(b)))
        .slice(0, size);
    const top = team(women, 5),
      bottom = shuffle([me, ...team(men, 4)]);
    if (top.length < 5 || bottom.length < 5) {
      stage("paused");
      A("Недостаточно доступных ботов. Проверьте блокировки в настройках.");
      return;
    }
    S([...top, ...bottom]);
    V({});
    C([]);
    P([]);
    I(0);
    Z(false);
    L(false);
    F(false);
    M(0);
    O(0);
    A("");
    stage("select");
    update({ games: data.games + 1 });
  }
  function reveal() {
    const a = rows.slice(0, 5),
      b = rows.slice(5);
    const v: Record<number, number[]> = { [me]: chosen };
    for (const id of [...a, ...b.filter((x) => x !== me)]) {
      const pool = a.includes(id) ? b : a;
      v[id] = shuffle(pool).slice(0, Math.random() < 0.25 ? 2 : 1);
    }
    const incoming = a.filter((x) => v[x].includes(me)),
      mutual = chosen.filter((x) => incoming.includes(x));
    Z(!locked && !chosen.length);
    V(v);
    P(mutual);
    stage("reveal");
    patch({ matches: [...new Set([...s.matches, ...mutual])] });
    update({
      received: data.received + incoming.length,
      sent: data.sent + chosen.length,
      mutual: data.mutual + mutual.length,
    });
  }
  const rating = (i: number) => {
    I(i);
    M(0);
    F(false);
    O(score());
    stage("rate");
  };
  function finish() {
    if (!sleep) {
      money(30, "Стрелы");
      update({ done: data.done + 1 });
      stage("search");
    } else {
      A("Вы пропустили предыдущую игру.");
      stage("paused");
    }
  }
  useEffect(() => {
    localStorage.arrows = JSON.stringify(data);
  }, [data]);
  useEffect(() => {
    const t = setInterval(() => N(Date.now()), 125);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (phase === "search" && !left) begin();
    else if (select && (!left || ready === 10)) reveal();
    else if (phase === "reveal" && !left) {
      if (pairs.length) rating(0);
      else finish();
    } else if (rate && (!left || (sent && other && elapsed >= 2))) {
      if (!sent) {
        Z(true);
        M(0);
      }
      stage("result");
    } else if (result && !left) {
      if (idx + 1 < pairs.length) rating(idx + 1);
      else finish();
    }
  }, [now, locked, sent]);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [data.messages, queue]);
  useEffect(() => {
    if (who >= 0) dialog.current?.showModal();
    else dialog.current?.close();
  }, [who]);
  useEffect(() => {
    if (parcel) {
      const t = setTimeout(() => G(null), 1600);
      return () => clearTimeout(t);
    }
  }, [parcel]);
  useEffect(() => {
    const timer = setInterval(() => {
      const pool = (rows.length ? rows : [...women, ...men]).filter(
        (i) => i !== me && allowed(i),
      );
      if (pool.length)
        say({
          by: shuffle(pool)[0],
          body: [
            "Кто ещё играет?",
            "Удачи в новом раунде!",
            "💘",
            "Снова ищу пару ✨",
          ][Math.floor(Math.random() * 4)],
        });
    }, 15000);
    return () => clearInterval(timer);
  }, [rows, s.blocked]);
  function send(i: number) {
    if (prices[i] > s.balance) return;
    money(-prices[i], gifts[i] + " → " + name(who));
    say({ by: me, body: gifts[i] + " → " + name(who) });
    G({ to: who, text: Array.from(gifts[i])[0] });
    W(-1);
  }
  function block() {
    patch({
      blocked: [...s.blocked, who],
      matches: s.matches.filter((x) => x !== who),
      friends: s.friends.filter((x) => x !== who),
      links: s.links.filter((x) => x !== who),
    });
    if (!queue && rows.includes(who)) {
      stage("paused");
      A("Вы покинули раунд после блокировки.");
    }
    W(-1);
  }
  const team = (ids: number[]) => (
    <div className="ar-team">
      {ids.map((id) => {
        const self = id === me,
          selected = chosen.includes(id),
          can = select && !locked && women.includes(id),
          zzz = self && sleep;
        return (
          <div
            key={id}
            className={zzz ? "ar-sleep" : selected ? "ar-picked" : ""}
          >
            <button
              className="ar-face"
              aria-label={can ? "Выбрать " + name(id) : name(id)}
              aria-pressed={selected}
              disabled={self}
              onClick={() =>
                can
                  ? C(
                      selected
                        ? chosen.filter((x) => x !== id)
                        : [...chosen, id],
                    )
                  : open(id)
              }
            >
              {avatar(id, 68)}
              {selected && <Heart size={19} fill="currentColor" />}
              {zzz && <b>Zz</b>}
            </button>
            <button
              className="ar-name"
              disabled={self}
              onClick={() => open(id)}
            >
              {self ? "Вы" : name(id)}
            </button>
          </div>
        );
      })}
    </div>
  );
  const spot = (v: number) => {
    const i = rows.indexOf(v);
    return { left: 10 + (i % 5) * 20 + "%", top: i < 5 ? "16%" : "84%" };
  };
  const person = (id: number, n: number) => (
    <div className={!n ? "ar-sleep" : ""}>
      {avatar(id, 66)}
      <b>{id === me ? "Вы" : name(id)}</b>
      <strong>{n ? n + " / 5 ★" : "Zz · Нет оценки"}</strong>
    </div>
  );
  return (
    <div className="arrows">
      <div className="ar-bar">
        <button onClick={back} aria-label="Выйти из Стрел">
          <ArrowLeft size={19} />
        </button>
        <h2>Стрелы</h2>
        <small>18+ · Демо с ботами</small>
      </div>
      {!queue && (
        <section className="ar-play">
          <div className="ar-title">
            <b>
              {select
                ? "Выберите симпатии"
                : rate
                  ? "Взаимная симпатия!"
                  : result
                    ? "Результат пары"
                    : "Результаты симпатий"}
            </b>
            {phase !== "reveal" && (
              <strong>00:{String(left).padStart(2, "0")}</strong>
            )}
          </div>
          <div className="ar-field">
            <div
              inert={rate || result}
              className={rate || result ? "ar-blur" : ""}
            >
              {team(rows.slice(0, 5))}
              <div className="ar-gap">
                {select ? (
                  <div>
                    <Heart size={25} />
                    <small>
                      {locked
                        ? "Выбор сохранён"
                        : "Аватар — выбор · Имя — профиль"}
                    </small>
                  </div>
                ) : (
                  <Connections rows={rows} votes={votes} />
                )}
              </div>
              {team(rows.slice(5))}
            </div>
            {(rate || result) && (
              <div className="ar-overlay" key={idx + "-" + phase}>
                <small>
                  Только для вас двоих · {idx + 1} из {pairs.length}
                </small>
                {rate ? (
                  <>
                    <button className="ar-portrait" onClick={() => open(pair)}>
                      {avatar(pair, 88)}
                      <b>{name(pair)}</b>
                    </button>
                    <div className="ar-stars">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          aria-label={n + " из 5"}
                          disabled={sent}
                          onClick={() => M(n)}
                        >
                          <Star fill={mine >= n ? "currentColor" : "none"} />
                        </button>
                      ))}
                    </div>
                    <button
                      className="primary"
                      disabled={!mine || sent}
                      onClick={() => F(true)}
                    >
                      {sent ? "Ждём вторую оценку" : "Подтвердить оценку"}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="ar-pair">
                      {person(me, mine)}
                      <Heart fill="currentColor" />
                      {person(pair, other)}
                    </div>
                    <small>
                      {mine && other
                        ? "Каждый поставил свою оценку"
                        : "Время истекло. Пропуск не считается нулём."}
                    </small>
                    <button onClick={() => open(pair)}>Профиль</button>
                    <button onClick={() => open(pair, "dm")}>Написать</button>
                  </>
                )}
                <button
                  aria-label="Подарить"
                  onClick={() => open(pair, "gift")}
                >
                  <Gift size={16} />
                  Подарок
                </button>
              </div>
            )}
            {parcel && rows.includes(parcel.to) && (
              <span
                className="ar-flight"
                style={
                  {
                    ...spot(parcel.to),
                    "--fromX": spot(me).left,
                    "--fromY": spot(me).top,
                  } as React.CSSProperties
                }
              >
                {parcel.text}
              </span>
            )}
          </div>
          {select ? (
            <>
              <div className="ar-info">
                <span>Выбрано {chosen.length} из 5</span>
                <span>Готовы {ready}/10</span>
              </div>
              <div className="ar-buttons">
                {locked ? (
                  <b>Ждём остальных участников</b>
                ) : (
                  <>
                    <button
                      className="primary"
                      disabled={!chosen.length}
                      onClick={() => L(true)}
                    >
                      Подтвердить выбор
                    </button>
                    <button
                      onClick={() => {
                        C([]);
                        L(true);
                      }}
                    >
                      Никого не выбираю
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            phase === "reveal" && (
              <p>
                {sleep
                  ? "Zz · Вы пропустили выбор"
                  : pairs.length
                    ? "Взаимных симпатий · " + pairs.length
                    : "В этой игре нет взаимных симпатий"}
              </p>
            )
          )}
        </section>
      )}
      <section className={"ar-chat " + (queue ? "expanded" : "")}>
        <h3>
          <MessagesSquare size={19} /> Общий чат <small>Стрелы</small>
        </h3>
        <div className="ar-log" ref={feed}>
          {data.messages
            .filter((m) => allowed(m.by))
            .map((m, i) => (
              <div key={i}>
                <button disabled={m.by === me} onClick={() => open(m.by)}>
                  {avatar(m.by, 32)}
                  {name(m.by)}
                </button>
                <span>
                  {m.quote && <small>↳ {m.quote}</small>}
                  {m.body}
                </span>
                <button
                  aria-label="Ответить"
                  onClick={() => {
                    Q(name(m.by) + ": " + m.body.slice(0, 40));
                    B("@" + name(m.by) + " ");
                  }}
                >
                  <Reply size={16} />
                </button>
              </div>
            ))}
        </div>
        {quote && <button onClick={() => Q("")}>{quote} ×</button>}
        {stickers && (
          <div>
            {["💘", "😍", "🔥", "🥰", "🌹"].map((v) => (
              <button
                key={v}
                onClick={() => {
                  B(msg + v);
                  E(false);
                }}
              >
                {v}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!msg.trim() || Date.now() - last.current < 700) return;
            last.current = Date.now();
            say({ by: me, body: msg.trim(), quote });
            B("");
            Q("");
          }}
        >
          <button
            type="button"
            aria-label="Эмодзи"
            onClick={() => E(!stickers)}
          >
            <Smile size={18} />
          </button>
          <input
            value={msg}
            maxLength={280}
            placeholder="Написать сообщение…"
            onChange={(e) => B(e.target.value)}
          />
          <button className="primary" aria-label="Отправить">
            <Send size={17} />
          </button>
        </form>
      </section>
      {queue && (
        <div className="ar-search">
          {phase === "search" ? (
            <>
              <div className="radar">
                <MoveUpRight />
              </div>
              <b>Подбираем участников</b>
              <small>
                Найдено {Math.min(10, 1 + Math.floor(elapsed * 2.5))}/10 · 5
                девушек и 5 парней
              </small>
              <button
                onClick={() => {
                  A("");
                  stage("paused");
                }}
              >
                Отменить поиск
              </button>
            </>
          ) : (
            <>
              <b>Поиск игры остановлен</b>
              <p>{hint}</p>
              <button className="primary" onClick={() => stage("search")}>
                Возобновить поиск
              </button>
            </>
          )}
        </div>
      )}
      <dialog ref={dialog} onCancel={() => W(-1)}>
        <button
          style={{ float: "right" }}
          aria-label="Закрыть"
          onClick={() => W(-1)}
        >
          <X size={16} />
        </button>
        {who >= 0 && (
          <>
            {tab === "profile" ? (
              <>
                {profile(who)}
                <button onClick={() => T("dm")}>Написать</button>
                <button onClick={() => T("gift")}>Подарок</button>
                <button onClick={block}>Заблокировать</button>
                <button
                  disabled={data.reports.includes(who)}
                  onClick={() => update({ reports: [...data.reports, who] })}
                >
                  {data.reports.includes(who)
                    ? "Жалоба сохранена локально"
                    : "Пожаловаться"}
                </button>
              </>
            ) : tab === "dm" ? (
              <>
                <h3>{name(who)}</h3>
                <input
                  placeholder="Личное сообщение"
                  value={dm}
                  onChange={(e) => D(e.target.value)}
                />
                <button
                  disabled={!dm.trim()}
                  onClick={() => {
                    patch({
                      chat: { ...s.chat, [who]: [...(s.chat[who] || []), dm] },
                    });
                    W(-1);
                  }}
                >
                  Отправить лично
                </button>
              </>
            ) : (
              <>
                <h3>Подарок · {name(who)}</h3>
                <p>Баланс {s.balance} орбов</p>
                {gifts.map((g, i) => (
                  <button
                    key={g}
                    disabled={prices[i] > s.balance}
                    onClick={() => send(i)}
                  >
                    {g} · {prices[i]}
                  </button>
                ))}
              </>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}

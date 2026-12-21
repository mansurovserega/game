import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Heart, Orbit, X } from "lucide-react";
import type { Room, Seat, Cmd } from "./App";
import "./arrows.css";

type Board = Pick<Room, "players" | "dead" | "selected">;
type Game = Room & {
  previous?: Board;
  ready: number[];
  matches: number[];
  index: number;
  partner: number;
  review?: boolean;
  ratings: Record<number, [number | null, number | null]>;
};
type Person = Seat & { age?: number; city?: string; flag?: string };
const points = (n: number | null) => (n === null ? "—" : (n - 1) * 25);
// Offsets are percentages of the square results stage.
const orbits: Record<number, number[][]> = {
  2: [
    [-33, -30],
    [33, -30],
  ],
  3: [
    [0, -37],
    [33, 23],
    [-33, 23],
  ],
  4: [
    [-33, -30],
    [33, -30],
    [33, 30],
    [-33, 30],
  ],
  5: [
    [0, -37],
    [35, -9],
    [23, 37],
    [-23, 37],
    [-35, -9],
  ],
};
let audio: AudioContext | undefined;
function tone(freq: number) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(),
      g = audio.createGain();
    o.connect(g).connect(audio.destination);
    o.frequency.value = freq;
    o.frequency.exponentialRampToValueAtTime(
      freq * 1.5,
      audio.currentTime + 0.15,
    );
    g.gain.value = 0.035;
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.32);
    o.start();
    o.stop(audio.currentTime + 0.33);
  } catch {}
}
export function Arrows({
  room,
  users,
  id,
  cmd,
  visit,
  now,
  face,
  sound,
}: {
  room: Room;
  users: Record<number, Person>;
  id: number;
  cmd: Cmd;
  visit: (id: number) => void;
  now: number;
  face: (u: Seat, n: number) => ReactNode;
  sound: boolean;
}) {
  const r = room as Game,
    p = r.phase,
    select = p === "select",
    waiting = p === "wait",
    paused = p === "paused";
  const [picks, set] = useState<number[]>(r.draft ?? []);
  const [local, setLocal] = useState(false),
    [bot, setBot] = useState(0);
  const review = paused || r.review || local;
  const board = paused ? r.previous! : r;
  const male = users[id].gender === "m";
  const left = board.players.filter(
      (x) => users[x].gender === users[id].gender,
    ),
    right = board.players.filter((x) => !left.includes(x));
  const chosen = r.done && select ? (r.draft ?? []) : picks;
  const matches = r.matches ?? [],
    other = r.partner,
    ratings = r.ratings ?? {};
  const total = Object.values(ratings).reduce(
    (n, v) => n + (v[1] === null ? 0 : (v[1] - 1) * 25),
    0,
  );
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (p !== "summary") return;
    const start = performance.now();
    const timer = setInterval(() => {
      const part = Math.min(1, (performance.now() - start) / 700);
      setCount(Math.round(total * part));
      if (part === 1) clearInterval(timer);
    }, 25);
    return () => clearInterval(timer);
  }, [p, total]);
  useEffect(() => {
    if (sound && ["reveal", "rate", "scores", "summary"].includes(p))
      tone(p === "reveal" ? 390 : 710);
  }, [r.nonce]);
  const seconds = Math.max(0, Math.ceil((r.until - now) / 1000));
  const duration: Record<string, number> = {
    select: 15,
    reveal: 3,
    rate: 10,
    scores: 2,
    summary: 3,
  };
  const showBoard = select || p === "reveal" || review;
  const canReview = waiting ? !!r.previous : !select && p !== "reveal";
  function leave() {
    if (waiting || paused || confirm("Выйти из игры?")) cmd("leave");
  }
  function back() {
    if (!canReview) return leave();
    if (r.bots) setLocal(!local);
    else cmd("reviewArrows", { room: r.id, review: !review });
  }
  const targetName = male
    ? chosen.length === 1
      ? "девушку"
      : "девушек"
    : chosen.length === 1
      ? "мужчину"
      : "мужчин";
  const title = review
    ? "Результаты выбора"
    : waiting
      ? "Ищем участников"
      : select
        ? r.done
          ? "Вы выбрали " + chosen.length + " " + targetName
          : male
            ? "Выберите девушек"
            : "Выберите мужчин"
        : p === "reveal"
          ? "Результаты выбора"
          : p === "rate"
            ? "Взаимная симпатия · " + users[other].name
            : p === "pending"
              ? "Ожидаем ответную оценку"
              : p === "scores"
                ? "Обмен звёздами"
                : "Ваши взаимные симпатии";
  function card(x: number) {
    const u = users[x],
      active = chosen.includes(x) && select,
      ready = r.ready.includes(x),
      sleep = board.dead.includes(x);
    const incoming = board.players.filter((y) =>
      board.selected[y]?.includes(x),
    );
    const mutual = board.selected[x]?.some((y) => incoming.includes(y));
    return (
      <button
        key={x}
        className={
          "ax-person" +
          (x === id ? " me" : "") +
          (active ? " picked" : "") +
          (sleep ? " asleep" : "") +
          (mutual ? " mutual" : "")
        }
        disabled={select && (r.done || left.includes(x))}
        onClick={() => {
          if (!select) return x < 0 ? setBot(x) : visit(x);
          const next = active ? chosen.filter((y) => y !== x) : [...chosen, x];
          set(next);
          cmd("play", { nonce: r.nonce, value: next, draft: true });
        }}
      >
        {face(u, 180)}
        <span className="ax-name">
          <b style={{ color: u.color }}>{u.name}</b>
          <small>{[u.flag, u.city, u.age].filter(Boolean).join(" ")}</small>
        </span>
        <span className="ax-tag">
          {x === id && "Вы "}
          {sleep ? (
            "💤"
          ) : select ? (
            <i className={ready ? "ready" : ""} />
          ) : (
            <>♥ {incoming.length}</>
          )}
        </span>
        {active && <Check className="ax-mark" opacity={r.done ? 1 : 0.64} />}
      </button>
    );
  }
  function portrait(x: number, sleep = false) {
    const u = users[x];
    return (
      <div className={"ax-photo" + (sleep ? " asleep" : "")}>
        {face(u, 360)}
        <strong>
          {sleep ? "💤 " : ""}
          {x === id ? "Вы" : u.name}
          <small>{[u.flag, u.city, u.age].filter(Boolean).join(" ")}</small>
        </strong>
      </div>
    );
  }
  const result = ratings[other];
  return (
    <div className="ax">
      <div className="ax-head">
        <button aria-label="Назад" onClick={back}>
          <ArrowLeft />
        </button>
        <div>
          <small>
            СТРЕЛЫ {r.bots ? "· ТРЕНИРОВКА" : ""}{" "}
            {seconds > 0 && duration[p]
              ? " · 00:" + String(seconds).padStart(2, "0")
              : ""}
          </small>
          <b>{title}</b>
        </div>
        <button aria-label="Выйти из игры" onClick={leave}>
          <X />
        </button>
        {duration[p] && (
          <i
            style={{
              width:
                Math.min(100, Math.max(0, (r.until - now) / 10 / duration[p])) +
                "%",
              background:
                seconds <= 3 ? "#ff546c" : seconds <= 5 ? "#ffa447" : "#ae87ff",
            }}
          />
        )}
      </div>
      {waiting ? (
        <div className="ax-panel">
          <Orbit size={90} />
          <h2>{r.previous ? "Поиск следующей игры" : "Орбита знакомств"}</h2>
          {r.previous &&
            !r.previous.selected[id]?.some((x) =>
              r.previous!.selected[x]?.includes(id),
            ) && <p>В этом раунде нет взаимных симпатий</p>}
          {["m", "f"].map((g) => {
            const n = r.players.filter((x) => users[x].gender === g).length;
            return (
              <div key={g}>
                {g === "m" ? "Мужчины" : "Девушки"} · {n}/5
                <div className="ax-dots">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <i key={i} style={{ opacity: i < n ? 1 : 0.2 }} />
                  ))}
                </div>
              </div>
            );
          })}
          <button onClick={leave}>Отменить поиск</button>
        </div>
      ) : showBoard ? (
        <div className="ax-field">
          <div className="ax-label">{male ? "Мужчины" : "Девушки"}</div>
          <small>{select ? r.ready.length + "/10 готовы" : "♥ Стрелы"}</small>
          <div className="ax-label">{male ? "Девушки" : "Мужчины"}</div>
          <div className="ax-row">{left.map(card)}</div>
          <div className="ax-mid">
            {select ? (
              chosen.length > 0 && (
                <>
                  {!r.done && (
                    <button
                      aria-label="Подтвердить выбор"
                      onClick={() => {
                        if (sound) tone(260);
                        cmd("play", { nonce: r.nonce, value: chosen });
                      }}
                    >
                      <Check size={30} />
                    </button>
                  )}
                  <small>{chosen.length} из 5</small>
                </>
              )
            ) : (
              <svg
                className="ax-lines"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                {board.players.flatMap((x) =>
                  (board.selected[x] ?? []).map((y) => {
                    const reverse = right.includes(x),
                      both = board.selected[y]?.includes(x);
                    const start =
                      (reverse ? right : left).indexOf(x) * 20 +
                      10 +
                      (both ? (reverse ? 1 : -1) : 0);
                    const stop =
                      (reverse ? left : right).indexOf(y) * 20 +
                      10 +
                      (both ? (reverse ? 1 : -1) : 0);
                    const d =
                      "M " +
                      (reverse ? 100 : 0) +
                      " " +
                      start +
                      " L " +
                      (reverse ? 3 : 97) +
                      " " +
                      stop;
                    return (
                      <g
                        key={x + "-" + y}
                        className={
                          (reverse ? "reverse " : "") +
                          (both
                            ? "both"
                            : x === id || y === id
                              ? "personal"
                              : "")
                        }
                      >
                        <path d={d} vectorEffect="non-scaling-stroke" />
                        <polygon
                          points={
                            reverse
                              ? "0,0 10,-1.2 10,1.2"
                              : "0,0 -10,-1.2 -10,1.2"
                          }
                          transform={
                            "translate(" +
                            (reverse ? 0 : 100) +
                            " " +
                            stop +
                            ")"
                          }
                        />
                      </g>
                    );
                  }),
                )}
              </svg>
            )}
          </div>
          <div className="ax-row">{right.map(card)}</div>
          {review && (
            <button className="ax-return" onClick={back}>
              {paused
                ? "Продолжить поиск"
                : p === "rate"
                  ? "Вернуться к оценке"
                  : "Вернуться к игре"}
            </button>
          )}
        </div>
      ) : p === "rate" ? (
        <div key={other} className="ax-panel rate">
          <b>
            Оценка {r.index + 1} из {matches.length}
          </b>
          {portrait(other)}
          <div>Насколько сильна ваша симпатия?</div>
          <div className="ax-stars">
            {[1, 2, 3, 4, 5].map((v) => (
              <button
                key={v}
                onClick={() => {
                  if (sound) tone(480 + v * 60);
                  cmd("play", { nonce: r.nonce, value: v });
                }}
              >
                {points(v)}
              </button>
            ))}
          </div>
        </div>
      ) : p === "scores" && result ? (
        <div key={other} className="ax-panel">
          <h2>+{points(result[1]) === "—" ? 0 : points(result[1])} симпатии</h2>
          <div className="ax-duo">
            {portrait(id, result[0] === null)}
            {portrait(other, result[1] === null)}
            {result.map(
              (v, i) =>
                v !== null && (
                  <b key={i} className={i ? "incoming" : ""}>
                    ★ {points(v)}
                  </b>
                ),
            )}
          </div>
          <div>
            Отправлено {points(result[0])} · Получено {points(result[1])}
          </div>
        </div>
      ) : p === "finished" ? (
        <div className="ax-panel">
          {matches.length
            ? "Ищем следующую игру…"
            : "В этом раунде нет взаимных симпатий"}
        </div>
      ) : p === "pending" ? (
        <div className="ax-panel">
          <Heart size={70} />
          Ждём завершения оценки
        </div>
      ) : (
        <div className="ax-panel">
          <h2>+{count} симпатии</h2>
          <div className="ax-orbit">
            {portrait(id)}
            {matches.map((x, i) => {
              const [dx, dy] = orbits[matches.length][i];
              return (
                <div
                  key={x}
                  style={{ left: 50 + dx + "%", top: 50 + dy + "%" }}
                >
                  {portrait(x, ratings[x]?.[1] === null)}
                  {ratings[x]?.map((stars, direction) => {
                    if (stars === null) return null;
                    const incoming = direction === 1;
                    const lane =
                      ((incoming ? 1 : -1) *
                        (Math.abs(dy) > Math.abs(dx) ? 26 : 16)) /
                      Math.hypot(dx, dy);
                    return (
                      <b
                        key={direction}
                        className={incoming ? "incoming" : "outgoing"}
                        style={{
                          marginLeft: -dy * lane,
                          marginTop: dx * lane,
                          transform: "translate(" + -dx + "cqw," + -dy + "cqw)",
                        }}
                      >
                        ★ {points(stars)}
                      </b>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <small>
            {r.bots
              ? "Тренировка без изменения статистики"
              : "Ищем следующую игру…"}
          </small>
        </div>
      )}
      {bot !== 0 && (
        <button className="ax-bot" onClick={() => setBot(0)}>
          {portrait(bot)}Закрыть
        </button>
      )}
    </div>
  );
}

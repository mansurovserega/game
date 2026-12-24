import {
  useLayoutEffect,
  useRef,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ArrowLeft, Check, Heart, X } from "lucide-react";
import type { Room, Seat, Cmd } from "./App";
import "./arrows.css";

type Board = Pick<Room, "players" | "dead" | "selected">;
type Game = Room & {
  ready: number[];
  matches: number[];
  index: number;
  partner: number;
  review?: boolean;
  ratings: Record<number, [number | null, number | null]>;
};
type Person = Seat & { age?: number; city?: string; flag?: string };
const ink = (u: Person) =>
  u.color || (u.gender === "f" ? "#f7a9dc" : "#a1bcff");
function Flights({
  board,
  left,
  right,
  users,
  focus,
}: {
  board: Board;
  left: number[];
  right: number[];
  users: Record<number, Person>;
  focus: number | null;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [[width, height], size] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = svg.current!;
    const measure = () => size([el.clientWidth, el.clientHeight]);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Order both ends of a bundle identically, so opposite directions never share a line.
  const lines = left.flatMap((a, i) =>
    right.flatMap((b, j) => {
      if (focus !== null && focus !== a && focus !== b) return [];
      const ab = board.selected[a]?.filter((x) => x === b).length ?? 0;
      const ba = board.selected[b]?.filter((x) => x === a).length ?? 0;
      return Array.from({ length: ab + ba }, (_, k) => ({
        a,
        b,
        i,
        j,
        count: ab + ba,
        reverse: k >= ab,
        both: ab > 0 && ba > 0,
        k,
      }));
    }),
  );
  const ports = new Map<number, typeof lines>();
  for (const l of lines)
    for (const x of [l.a, l.b]) {
      if (!ports.has(x)) ports.set(x, []);
      ports.get(x)!.push(l);
    }
  const row = height / 5;
  function port(l: (typeof lines)[number], x: number, index: number) {
    const list = ports.get(x)!;
    const gap = Math.min(16, (row * 0.76) / Math.max(1, list.length - 1));
    return (
      (index + 0.5) * row + (list.indexOf(l) - (list.length - 1) / 2) * gap
    );
  }
  return (
    <svg className="ax-lines" ref={svg} aria-hidden="true">
      {width > 0 &&
        lines.map((l) => {
          const { a, b, i, j, reverse, both, k } = l;
          const start = port(l, a, i),
            end = port(l, b, j);
          const from = reverse ? b : a,
            to = reverse ? a : b;
          const y1 = reverse ? end : start,
            y2 = reverse ? start : end;
          const dir = reverse ? -1 : 1;
          const x1 = reverse ? width : 0,
            x2 = width - x1;
          const gap =
            (row * 0.76) /
            Math.max(1, ports.get(to)!.length - 1, ports.get(from)!.length - 1);
          const h = Math.min(4.5, gap * 0.4),
            w = Math.min(9, h * 2.2);
          // Fan steep diagonals across the available width, keeping both ends horizontal.
          const bend = Math.min(0.35, (l.count - 1) * 0.042);
          const pivot =
            width *
            (0.5 -
              Math.sign(end - start) *
                bend *
                ((2 * k) / Math.max(1, l.count - 1) - 1));
          const d = ["M", x1, y1, "C", pivot, y1, pivot, y2, x2, y2].join(" ");
          return (
            <g
              key={[a, b, k].join("-")}
              data-from={from}
              data-to={to}
              className={both ? "both" : ""}
              style={{ color: ink(users[from]) }}
            >
              <path
                d={d}
                pathLength="1"
                strokeWidth={Math.min(l.count > 12 ? 1.45 : 2.1, gap * 0.44)}
              />
              <polygon
                points={"0,0 " + -dir * w + "," + -h + " " + -dir * w + "," + h}
                transform={"translate(" + x2 + " " + y2 + ")"}
              />
            </g>
          );
        })}
    </svg>
  );
}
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
    paused = p === "paused";
  const [picks, set] = useState<number[]>(r.draft ?? []);
  const [local, setLocal] = useState(false),
    [bot, setBot] = useState(0);
  const review = paused || r.review || local;
  const board = paused ? r.previous! : r;

  const left = board.players.filter(
      (x) => users[x].gender === users[id].gender,
    ),
    right = board.players.filter((x) => !left.includes(x));
  const chosen = r.done && select ? (r.draft ?? []) : picks;
  const [focus, highlight] = useState<number | null>(null);
  const dirty = useRef(false);
  useEffect(() => {
    if (!select || r.done || !dirty.current) return;
    const timer = setTimeout(() => {
      if (!dirty.current) return;
      dirty.current = false;
      cmd("play", { nonce: r.nonce, value: picks, draft: true });
    }, 200);
    return () => clearTimeout(timer);
  }, [picks, r.nonce, r.done, select]);
  function adjust(x: number, delta: number) {
    const count = chosen.filter((y) => x === y).length;
    if (count + delta < 0 || count + delta > 10) return;
    dirty.current = true;
    set([...chosen.filter((y) => x !== y), ...Array(count + delta).fill(x)]);
  }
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
  const canReview = !select && p !== "reveal";
  function leave() {
    if (paused || confirm("Выйти из игры?")) cmd("leave");
  }
  function back() {
    if (!canReview) return leave();
    if (r.bots) setLocal(!local);
    else cmd("reviewArrows", { room: r.id, review: !review });
  }
  const title = review ? (
    "Результаты выбора"
  ) : select ? (
    r.done ? (
      "Выбор подтверждён"
    ) : (
      "Выберите, кому отправить стрелы"
    )
  ) : p === "reveal" ? (
    "Результаты выбора"
  ) : p === "rate" ? (
    <>
      Взаимная симпатия ·{" "}
      <span style={{ color: ink(users[other]) }}>{users[other].name}</span>
    </>
  ) : p === "pending" ? (
    "Ожидаем ответную оценку"
  ) : p === "scores" ? (
    "Обмен звёздами"
  ) : (
    "Ваши взаимные симпатии"
  );
  function card(x: number) {
    const u = users[x],
      active = chosen.includes(x) && select,
      ready = r.ready.includes(x),
      sleep = board.dead.includes(x);
    const amount = chosen.filter((y) => y === x).length;
    const received = board.players.reduce(
      (n, y) =>
        n + (board.selected[y]?.filter((target) => target === x).length ?? 0),
      0,
    );
    const incoming = board.players.filter((y) =>
      board.selected[y]?.includes(x),
    );
    const mutual = board.selected[x]?.some((y) => incoming.includes(y));
    return (
      <div
        key={x}
        className="ax-seat"
        {...(!select && document.documentElement.dataset.layout === "desktop"
          ? {
              onMouseEnter: () => highlight(x),
              onMouseLeave: () => highlight(null),
            }
          : {})}
      >
        <button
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
            adjust(x, 1);
          }}
        >
          {face(u, 180)}
          <span className="ax-name">
            <b style={{ color: ink(u) }}>{u.name}</b>
            <small>{[u.flag, u.city, u.age].filter(Boolean).join(" ")}</small>
          </span>
          {select && (
            <span className="ax-tag">
              {x === id && "Вы "}
              <i className={ready ? "ready" : ""} />
            </span>
          )}
          {active && (
            <span className="ax-mark">
              {r.done ? "✓ " : ""}×{amount}
            </span>
          )}
        </button>
        {active && !r.done && (
          <button
            className="ax-minus"
            aria-label={"Убрать стрелу · " + u.name}
            onClick={() => adjust(x, -1)}
          >
            −
          </button>
        )}
        {!select && (
          <button
            className="ax-tag"
            aria-label={"Стрелы · " + u.name}
            aria-pressed={focus === x}
            onClick={() => highlight(focus === x ? null : x)}
          >
            {x === id ? "Вы " : ""}
            {sleep ? "💤 " : ""}♥ {received}
          </button>
        )}
      </div>
    );
  }
  function openProfile(x: number) {
    if (x < 0) {
      setBot(x);
      return;
    }
    // The clock keeps running. Hold the next search in the results view.
    if (!r.bots && !paused && !review)
      cmd("reviewArrows", { room: r.id, review: true });
    visit(x);
  }
  function portrait(x: number, sleep = false, clickable = false) {
    const u = users[x];
    const className = "ax-photo" + (sleep ? " asleep" : "");
    const content = (
      <>
        {face(u, 360)}
        <strong style={{ color: ink(u) }}>
          {sleep ? "💤 " : ""}
          {x === id ? "Вы" : u.name}
          <small>{[u.flag, u.city, u.age].filter(Boolean).join(" ")}</small>
        </strong>
      </>
    );
    return clickable ? (
      <button
        type="button"
        className={className}
        aria-label={"Профиль · " + u.name}
        onClick={() => openProfile(x)}
      >
        {content}
      </button>
    ) : (
      <div className={className}>{content}</div>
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
      {showBoard ? (
        <div className="ax-field">
          <small className="ax-hint">
            {select ? (
              r.ready.length +
              "/10 готовы" +
              (r.done ? "" : " · Нажатие на фото добавляет стрелу")
            ) : focus === null ? (
              "Нажмите ♥, чтобы увидеть стрелы игрока"
            ) : (
              <button onClick={() => highlight(null)}>Все стрелы</button>
            )}
          </small>
          <div className="ax-row">{left.map(card)}</div>
          <div className="ax-mid">
            {select &&
              document.documentElement.dataset.layout === "desktop" && (
                <>
                  <strong className="pc-clock">
                    00:{String(seconds).padStart(2, "0")}
                  </strong>
                  <b>Готовы {r.ready.length} из 10</b>
                </>
              )}
            {select ? (
              chosen.length > 0 && (
                <>
                  {!r.done && (
                    <button
                      aria-label="Подтвердить выбор"
                      onClick={() => {
                        dirty.current = false;
                        if (sound) tone(260);
                        cmd("play", { nonce: r.nonce, value: chosen });
                      }}
                    >
                      <Check size={30} />
                    </button>
                  )}
                  <small>Стрелы · {chosen.length}</small>
                </>
              )
            ) : (
              <Flights {...{ board, left, right, users, focus }} />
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
          {r.index > 0 && (
            <div className="ax-rated">
              {matches.slice(0, r.index).map((x) => (
                <button
                  key={x}
                  onClick={() => openProfile(x)}
                  style={{ color: ink(users[x]) }}
                >
                  {face(users[x], 34)}
                  {users[x].name}
                </button>
              ))}
            </div>
          )}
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
            {portrait(other, result[1] === null, true)}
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
          <div className="ax-rated">
            {matches.map((x) => (
              <button
                key={x}
                onClick={() => openProfile(x)}
                style={{ color: ink(users[x]) }}
              >
                {face(users[x], 34)}
                {users[x].name}
              </button>
            ))}
          </div>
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
                  {portrait(x, ratings[x]?.[1] === null, true)}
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

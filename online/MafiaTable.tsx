import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  EllipsisVertical,
  NotebookPen,
  X,
  Eye,
  Moon,
  Sun,
  Search,
  Syringe,
  Scale,
  HatGlasses,
  Mic,
  Play,
  Trophy,
} from "lucide-react";
import { AvatarGallery } from "./AvatarGallery";
import { Tools } from "./Lobby";
import {
  durations,
  evil,
  leaders,
  type Phase,
  type Role,
} from "../mafiaEngine";
import type { Room, Seat, Cmd, State } from "./App";
import planet from "../orbit.svg";
import "./mafia.css";

// Keep only the current player's latest dossier in this tab, including across profile visits.
const cache = new Map<string, { key: string; value: unknown }>();
export function useDossier<T>(
  room: Room,
  id: number,
  field: string,
  initial: T,
) {
  const key = JSON.stringify([id, room.id, room.round]);
  const [state, update] = useState(() => ({
    key,
    value:
      cache.get(field)?.key === key ? (cache.get(field)!.value as T) : initial,
  }));
  const value = state.key === key ? state.value : initial;
  useEffect(() => {
    cache.set(field, { key, value });
  }, [key, value, field]);
  return [
    value,
    (next: T | ((old: T) => T)) =>
      update((prev) => ({
        key,
        value:
          typeof next === "function"
            ? (next as (old: T) => T)(prev.key === key ? prev.value : initial)
            : next,
      })),
  ] as const;
}
type Entry = {
  phase: string;
  day: number;
  target?: number;
  votes: Record<number, number>;
};
type Party = Room & {
  fallen?: number;
  nominee?: number;
  history: Entry[];
  guesses: Record<number, number>;
  favorites?: Record<number, number>;
  rematch?: number[];
};
type Props = {
  room: Room;
  data: State;
  cmd: Cmd;
  now: number;
  users: Record<number, Seat>;
  face: (s: Seat, n: number) => ReactNode;
  visit: (id: number) => void;
  gift: (id: number) => void;
  chat: ReactNode;
  punishment?: (
    target: number,
    back: () => void,
    close: () => void,
  ) => ReactNode;
  saved: { id: number; sender: number; body: string }[];
};
const titles: Record<string, string> = {
  wait: "Ждём игроков",
  count: "Город засыпает…",
  deal: "Карты на стол",
  attack: "Мафия выходит из тени",
  don: "Дон ищет комиссара",
  check: "Комиссар ведёт расследование",
  heal: "Доктор на дежурстве",
  dawn: "Город просыпается",
  day: "Обсуждение",
  vote: "Кто покинет стол?",
  tie: "Снова обсудим",
  again: "Переголосование",
  word: "Последнее слово",
  verdict: "Вердикт города",
};

const isMob = (role: string) => evil(role as Role);
function awards(r: Party) {
  const entries: [string, number][] = [];
  const correct = (x: number) =>
    r.history.filter(
      (e) => ["vote", "again"].includes(e.phase) && isMob(r.roles[e.votes[x]]),
    ).length;
  const most = Math.max(...r.players.map(correct));
  for (const x of r.players) {
    const role = r.roles[x];
    if (
      isMob(role) &&
      !r.dead.includes(x) &&
      !r.history.some(
        (e) =>
          ["vote", "again"].includes(e.phase) &&
          Object.values(e.votes).includes(x),
      )
    )
      entries.push(["Мастер обмана", x]);
    if (
      role === "Комиссар" &&
      r.history.some((e) => e.phase === "check" && isMob(r.roles[e.votes[x]]))
    )
      entries.push(["Шерлок", x]);
    if (
      role === "Доктор" &&
      r.history.some(
        (e) =>
          e.phase === "heal" &&
          e.votes[x] &&
          r.history.some(
            (m) =>
              m.day === e.day &&
              m.phase === "attack" &&
              m.target === e.votes[x],
          ),
      )
    )
      entries.push(["Ангел-хранитель", x]);
    if (most && correct(x) === most) entries.push(["Голос разума", x]);
  }
  for (const x of leaders(r.favorites ?? {}))
    entries.push(["Любимчик города", x]);
  return entries;
}
export function MafiaTable({
  room,
  data,
  cmd,
  now,
  users,
  face,
  visit,
  gift,
  chat,
  punishment,
  saved,
}: Props) {
  const r = room as Party,
    id = data.me.id,
    p = r.phase,
    role = r.roles[id],
    dead = r.dead.includes(id),
    end = p === "end",
    night = ["attack", "don", "check", "heal"].includes(p);
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(""),
    [person, choose] = useState(0),
    [thanks, thank] = useDossier<number[]>(r, id, "thanks", []),
    [replay, seek] = useState(-1);
  const [panel, show] = useState("");
  const open = (name: string, x = 0) => {
    show(name);
    choose(x);
    dialog.current?.showModal();
  };
  useEffect(() => {
    seek(-1);
    dialog.current?.close();
  }, [r.round]);
  useEffect(() => {
    if (replay < 0) return;
    const t = setTimeout(
      () => seek(replay + 1 < r.history.length ? replay + 1 : -1),
      1900,
    );
    return () => clearTimeout(t);
  }, [replay]);
  const event = r.history[replay];
  const play = (value: number | string, extra?: string) =>
    cmd("play", { value, extra, nonce: r.nonce });
  const seconds = Math.max(0, Math.ceil((r.until - now) / 1000));
  const progress = Math.min(1, seconds / (durations[p as Phase] || 1));
  const guessing =
    night && role === "Мирный житель" && !dead && !r.guesses[r.day];
  const eligible = (x: number) =>
    !r.watching &&
    !r.done &&
    (guessing ? x !== id && !r.dead.includes(x) : r.choices.includes(x));
  const name = (x?: number) =>
    x === -1 ? "Пропуск" : x ? (users[x]?.name ?? "—") : "—";
  const focus =
    event?.target ??
    (p === "word" ? r.nominee : p === "dawn" ? r.fallen : undefined);
  const voted = (x: number) =>
    r.history.filter(
      (e) => ["vote", "again"].includes(e.phase) && e.votes[x] != null,
    );
  const Host =
    (
      {
        attack: HatGlasses,
        don: Eye,
        check: Search,
        heal: Syringe,
        day: Sun,
        dawn: Sun,
        vote: Scale,
        again: Scale,
        word: Mic,
        end: Trophy,
      } as Record<string, typeof Moon>
    )[event?.phase ?? p] ?? Moon;
  const voting = ["vote", "again"].includes(p);
  const action = r.acting && !r.done && !r.watching;
  const text = event
    ? "День " + event.day + " · " + titles[event.phase]
    : end
      ? r.news
      : titles[p];
  const detail = event
    ? ["vote", "again"].includes(event.phase)
      ? Object.entries(event.votes)
          .map(
            ([x, y]) =>
              "#" +
              (r.players.indexOf(+x) + 1) +
              "→" +
              (y === -1 ? "–" : r.players.indexOf(y) + 1),
          )
          .join(" ")
      : name(event.target)
    : p === "deal"
      ? r.watching
        ? "Роли распределены"
        : role
      : p === "dawn" && focus
        ? name(focus) + " · " + r.roles[focus]
        : p === "word"
          ? name(focus)
          : r.news ||
            (r.done
              ? "Выбор принят"
              : action
                ? (
                    {
                      attack: "Выберите жертву",
                      don: "Кого проверить?",
                      check: "Кого проверить?",
                      heal: "Кого спасти?",
                    } as Record<string, string>
                  )[p] || "Выберите игрока"
                : night
                  ? "На улицах тишина"
                  : p === "day"
                    ? "Обсудите подозрения"
                    : "");
  const channel = r.watching
    ? "Наблюдение"
    : r.channel === "dead"
      ? "Чат выбывших"
      : r.channel === "team"
        ? "Чат мафии"
        : r.channel
          ? "Чат комнаты"
          : "Тишина";
  const entry = (x: number) => open("actions", x);
  const menu = (
    <button aria-label="Меню комнаты" onClick={() => open("menu")}>
      <EllipsisVertical size={19} />
    </button>
  );
  return (
    <div
      className={
        "mf " + (night || ["count", "deal"].includes(p) ? "dark" : "light")
      }
      data-phase={p}
    >
      <div className="mf-bar">
        <button
          aria-label="Выйти из игры"
          onClick={() => {
            if (
              end ||
              p === "wait" ||
              r.watching ||
              confirm("Покинуть партию?")
            )
              cmd("leave");
          }}
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <b>МАФИЯ</b>
          <small>
            {r.bots ? "Тренировка" : "Комната №" + r.meta.number} ·{" "}
            {r.meta.count}/{r.meta.capacity}
          </small>
        </div>
        <button aria-label="Личное досье" onClick={() => open("notes")}>
          <NotebookPen size={18} />
        </button>
        {menu}
      </div>
      <div className="mf-scene">
        <div className="mf-rain" />
        <div className="mf-role">
          {r.watching
            ? "Наблюдатель"
            : role && p !== "deal"
              ? (dead ? "Выбыли · " : "Вы · ") + role
              : "З А Т М Е Н И Е"}
          {r.note && <small>{r.note}</small>}
        </div>
        <div className="mf-board" data-count={r.meta.capacity}>
          {Array.from({ length: r.meta.capacity }, (_, i) => {
            const x = r.players[i],
              a = (i * Math.PI * 2) / r.meta.capacity,
              dx = 41 * Math.sin(a),
              dy = -40 * Math.cos(a);
            const style = {
              left: 50 + dx + "%",
              top: 50 + dy + "%",
              "--from-x": -dx + "cqw",
              "--from-y": -dy * 0.78 + "cqh",
            };
            if (!x)
              return (
                <span className="mf-empty" key={i} style={style}>
                  №{i + 1}
                </span>
              );
            const u = users[x],
              out = r.dead.includes(x),
              vote = r.teamVotes?.[x] ?? r.votes[x];
            return (
              <button
                key={i}
                style={style}
                className={[
                  "mf-seat",
                  out ? "out" : "",
                  eligible(x) ? "available" : "",

                  x === id ? "self" : "",
                  focus && focus !== x ? "dim" : "",
                  focus === x ? "spot" : "",
                ].join(" ")}
                onClick={() => entry(x)}
              >
                {face(u, 64)}
                <i>{i + 1}</i>
                <b style={{ color: u.color }}>{u.name}</b>
                {vote != null && (
                  <u>→{vote === -1 ? "–" : r.players.indexOf(vote) + 1}</u>
                )}
                {p !== "deal" && r.roles[x] && x !== id && (
                  <small>{r.roles[x]}</small>
                )}
                {p === "deal" && (
                  <span
                    className="mf-card"
                    style={{ animationDelay: i * 75 + "ms" }}
                  >
                    ♠
                  </span>
                )}
              </button>
            );
          })}
          <div className="mf-host" key={event ? replay : r.nonce}>
            <img src={planet} alt="" />
            {p === "deal" && !r.watching ? (
              <div className="mf-deal">♠</div>
            ) : (
              <div className="mf-clock">
                <svg viewBox="0 0 48 48">
                  <circle
                    cx="24"
                    cy="24"
                    r="22"
                    pathLength="100"
                    strokeDasharray="100"
                    strokeDashoffset={100 - progress * 100}
                  />
                </svg>
                <Host size={17} />
                {r.until > 0 && <b>{seconds}</b>}
              </div>
            )}
            <strong>{text}</strong>
            <small>{detail}</small>
          </div>
        </div>
      </div>
      <div className="mf-actions">
        {event ? (
          <button onClick={() => seek(-1)}>Завершить разбор</button>
        ) : end ? (
          <>
            <button onClick={() => seek(0)}>
              <Play size={13} /> Как всё было
            </button>
            <button onClick={() => open("results")}>Итоги</button>
            <button
              disabled={r.rematch?.includes(id) || r.watching}
              onClick={() => play(0, "rematch")}
            >
              Ещё раз
            </button>
          </>
        ) : p === "wait" &&
          r.canStart &&
          !r.watching &&
          (!r.meta.manual || r.meta.owner === id) ? (
          <button onClick={() => play("start")}>Начать игру</button>
        ) : action || guessing ? (
          <>
            <small>
              {guessing
                ? "Выберите предполагаемого мафиози"
                : "Нажмите на игрока для выбора"}
            </small>
            {voting && <button onClick={() => play(-1)}>Пропустить</button>}
          </>
        ) : (
          <small>
            {r.guesses[r.day] && night
              ? "Догадка принята"
              : r.done
                ? "Ожидаем остальных"
                : p === "wait"
                  ? "Для старта нужно 6, 8, 10 или 12 игроков"
                  : "Нажмите на игрока для действий"}
          </small>
        )}
      </div>
      <div className="mf-channel">
        {channel} · День {r.day}
      </div>
      {chat}
      <dialog
        ref={dialog}
        className="mf-dialog"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <article>
          <button
            aria-label="Закрыть"
            className="mf-close"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
          {panel === "menu" && (
            <>
              {!r.bots && <Tools {...{ data, cmd, now, tab, setTab }} />}
              <h3>Игроки</h3>
              {r.players.map((x) => (
                <button key={x} onClick={() => entry(x)}>
                  {name(x)}
                </button>
              ))}
            </>
          )}
          {panel === "notes" && (
            <>
              <h3>Личное досье</h3>
              {r.players.map((x) => (
                <button key={x} onClick={() => open("file", x)}>
                  {name(x)}
                </button>
              ))}
              <h4>Сохранённые сообщения</h4>
              {saved.length
                ? saved.map((m) => (
                    <p key={m.id}>
                      {name(m.sender)} · {m.body}
                    </p>
                  ))
                : "Нажмите на сообщение и выберите «В досье»."}
            </>
          )}

          {panel === "actions" && !!person && (
            <div className="mf-options">
              <h3>{name(person)}</h3>
              {eligible(person) && (action || guessing) && (
                <button
                  onClick={() => {
                    dialog.current?.close();
                    play(person, guessing ? "guess" : undefined);
                  }}
                >
                  {guessing
                    ? "Проверить догадку"
                    : voting
                      ? "Голосовать"
                      : p === "heal"
                        ? "Лечить"
                        : p === "attack"
                          ? "Атаковать"
                          : "Проверить"}
                </button>
              )}
              {person > 0 ? (
                <>
                  <button
                    onClick={() => {
                      dialog.current?.close();
                      visit(person);
                    }}
                  >
                    Профиль
                  </button>
                  {person !== id && (
                    <>
                      <button onClick={() => show("report")}>
                        Пожаловаться
                      </button>
                      {punishment && (
                        <button onClick={() => show("mute")}>Наказать</button>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <button onClick={() => show("bot")}>Профиль</button>
                  <small>Тренировочный бот</small>
                </>
              )}
            </div>
          )}
          {panel === "bot" && users[person] && (
            <div className="mf-options">
              <AvatarGallery fallback={face(users[person], 512)}>
                {face(users[person], 116)}
              </AvatarGallery>
              <h3>{name(person)} · Бот</h3>
              <button onClick={() => show("actions")}>Назад</button>
            </div>
          )}
          {panel === "mute" &&
            punishment?.(
              person,
              () => show("actions"),
              () => dialog.current?.close(),
            )}
          {panel === "report" && (
            <div className="mf-options">
              <h3>Пожаловаться · {name(person)}</h3>
              {[
                "Флуд",
                "Неадекватное поведение",
                "Реклама",
                "Интим",
                "Нарушение в профиле",
              ].map((reason) => (
                <button
                  key={reason}
                  onClick={async () => {
                    if (
                      await cmd("social", {
                        action: "report",
                        to: person,
                        reason,
                        comment: "Мафия №" + r.meta.number,
                      })
                    )
                      show("sent");
                  }}
                >
                  {reason}
                </button>
              ))}
              <button onClick={() => show("actions")}>Назад</button>
            </div>
          )}
          {panel === "sent" && <p role="status">Жалоба отправлена</p>}
          {panel === "file" && person && (
            <>
              <h3>{name(person)}</h3>
              {r.roles[person] && <p>{r.roles[person]}</p>}
              {person > 0 && (
                <button onClick={() => visit(person)}>Профиль</button>
              )}
              {person > 0 && person !== id && (
                <>
                  {end && !r.watching && (
                    <button
                      disabled={thanks.includes(person)}
                      onClick={async () => {
                        const sent = await cmd("roomChat", {
                          room: r.id,
                          channel: "room",
                          body: "Спасибо за игру, " + name(person) + "!",
                        });
                        if (sent) thank((old) => [...old, person]);
                      }}
                    >
                      {thanks.includes(person)
                        ? "Спасибо отправлено"
                        : "Поблагодарить в чате"}
                    </button>
                  )}
                  <button onClick={() => gift(person)}>Подарок</button>
                  <button onClick={() => cmd("friend", { to: person })}>
                    В друзья
                  </button>
                </>
              )}
              <h4>Голосования</h4>
              {voted(person).map((e, i) => (
                <p key={i}>
                  День {e.day} → {name(e.votes[person])}
                </p>
              ))}
              {saved
                .filter((m) => m.sender === person)
                .map((m) => (
                  <p key={m.id}>{m.body}</p>
                ))}
            </>
          )}
          {panel === "results" && end && (
            <>
              <h3>{r.news}</h3>
              {awards(r).map(([label, x]) => (
                <p key={label + x}>
                  {label} · {name(x)}
                </p>
              ))}
              <h4>Ваши догадки</h4>
              {Object.entries(r.guesses).map(([day, x]) => (
                <p key={day}>
                  Ночь {day} · {name(x)} ·{" "}
                  {isMob(r.roles[x]) ? "Верно" : "Мимо"}
                </p>
              ))}
              <h4>Любимчик города</h4>
              {r.players
                .filter((x) => x !== id)
                .map((x) => (
                  <button
                    key={x}
                    disabled={r.watching || !!r.favorites?.[id]}
                    onClick={() => play(x, "favorite")}
                  >
                    {name(x)}
                  </button>
                ))}
            </>
          )}
        </article>
      </dialog>
    </div>
  );
}

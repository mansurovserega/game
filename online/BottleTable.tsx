import {
  useLayoutEffect,
  type CSSProperties,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowLeft, EllipsisVertical, X, Crown } from "lucide-react";
import lips from "@lobehub/fluent-emoji-3d/assets/1f48b.webp";
import type { Room, Seat, Cmd, State } from "./App";
import { AvatarGallery } from "./AvatarGallery";
import { Tools } from "./Lobby";
import { TableSurface, CrystalBottle } from "./BottleArt";

type Props = {
  room: Room;
  users: Record<number, Seat>;
  data: State;
  now: number;
  cmd: Cmd;
  face: (seat: Seat, n: number) => ReactNode;
  chat: ReactNode;
  visit: (id: number) => void;
};
function KissArrows({
  choices,
  names,
}: {
  choices: (boolean | null)[];
  names: string[];
}) {
  return (
    <svg
      className="bt-arrows"
      viewBox="0 0 100 76"
      role="img"
      aria-label={names.join(" · ")}
    >
      {choices.map(
        (kiss, i) =>
          kiss === true && (
            <g key={i} transform={i === 1 ? "rotate(180 50 38)" : undefined}>
              <path className="bt-arc" d="M6 51 Q50 84 94 51" pathLength="1" />
              <path d="M81 51 L94 51 L90 64" />
              <path
                className="bt-heart"
                transform={i === 1 ? "rotate(180 50 67)" : undefined}
                d="M50 74 C46 70 39 66 43 61 Q46 58 50 62 Q54 58 57 61 C61 66 54 70 50 74Z"
              />
            </g>
          ),
      )}
    </svg>
  );
}
export function BottleTable(props: Props) {
  const { room: r, users, data, now, cmd, face } = props;
  const [tab, setTab] = useState("");
  const [bot, setBot] = useState<number | null>(null);
  const card = useRef<HTMLDialogElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const id = data.me.id,
    p = r.phase;
  const pair = [r.turn, r.target],
    mine = pair.includes(id);
  const centered = !!r.target && ["center", "choice", "result"].includes(p);
  const ready = p === "ready" && r.turn === id;
  const mutual = p === "result" && r.kiss?.every((v) => v === true);
  const seconds = Math.max(0, Math.ceil((r.until - now) / 1000));
  const play = (value: string | boolean) =>
    cmd("play", { value, nonce: r.nonce });
  const angle = (x: number) => (360 * r.players.indexOf(x)) / r.players.length;

  const board = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (p !== "result" || !r.kiss || !board.current) return;
    const elapsed = Math.max(0, 4000 - (r.until - data.now));
    for (const animation of board.current.getAnimations({ subtree: true })) {
      if (
        animation instanceof CSSAnimation &&
        ["bt-approach", "bt-pop", "bt-show-arrows", "bt-trace"].includes(
          animation.animationName,
        )
      )
        animation.currentTime = elapsed;
    }
  }, [r.nonce]);
  const spinner = useRef<HTMLSpanElement>(null);
  // Sync a late join or a reopened view to the server's ongoing spin.
  useEffect(() => {
    if (p !== "spin" || !spinner.current) return;
    const radians = (angle(r.target) * Math.PI) / 180;
    const bearing =
      (Math.atan2(Math.sin(radians), 0.76 * Math.cos(radians)) * 180) / Math.PI;
    const animation = spinner.current.animate(
      [
        { transform: "rotate(64deg)" },
        { transform: "rotate(" + (bearing + 3600) + "deg)" },
      ],
      { duration: 10000, easing: "cubic-bezier(.19,.55,.24,1)", fill: "both" },
    );
    animation.currentTime = Math.max(0, 10000 - (r.until - now));
    return () => animation.cancel();
  }, [r.nonce]);
  return (
    <section className="bt-room" data-phase={p}>
      <div className="bt-bar">
        <button
          aria-label="Выйти из игры"
          onClick={() => {
            if (
              r.watching ||
              p === "wait" ||
              p === "end" ||
              confirm("Покинуть партию?")
            )
              cmd("leave");
          }}
        >
          <ArrowLeft />
        </button>
        <div>
          <b>Бутылочка</b>
          <small>
            {r.bots ? "С ботами" : "Комната №" + r.meta.number} · {r.meta.count}
            /{r.meta.capacity}
            {!!r.until && <time> · {seconds} с</time>}
          </small>
        </div>
        <button
          aria-label="Меню комнаты"
          onClick={() => menu.current?.showModal()}
        >
          <EllipsisVertical />
        </button>
      </div>
      <div className="bt-scene">
        <div className="bt-board" ref={board}>
          <TableSurface skin={r.meta.theme} />
          {r.players.map((x) => {
            const a = (angle(x) * Math.PI) / 180;
            const side = pair.indexOf(x);
            const middle = centered && side >= 0;
            const sign = side === 0 ? -1 : 1;
            let distance = 24;
            if (middle && p === "result" && r.kiss) {
              if (mutual) distance = 11;
              else if (r.kiss[side] === true && r.kiss[1 - side] !== true)
                distance = -5;
              else if (r.kiss[side] === false && r.kiss[1 - side] === true)
                distance = 28;
            }
            const current = x === r.turn && !centered;
            return (
              <button
                type="button"
                aria-label={"Профиль " + users[x].name}
                onClick={() => {
                  if (x > 0) props.visit(x);
                  else {
                    setBot(x);
                    card.current?.showModal();
                  }
                }}
                className={
                  "bt-seat" +
                  (middle ? " paired" : "") +
                  (distance !== 24 ? " approaching" : "") +
                  (current ? " current" : "") +
                  (r.dead.includes(x) ? " inactive" : "")
                }
                key={x}
                style={
                  {
                    "--choice": 50 + sign * 24 + "%",
                    "--contact": 50 + sign * distance + "%",
                    left:
                      (middle ? 50 + sign * 24 : 50 + 39 * Math.sin(a)) + "%",
                    top: (middle ? 50 : 50 - 35.29 * Math.cos(a)) + "%",
                    zIndex: middle ? 6 : current ? 4 : 2,
                  } as CSSProperties
                }
              >
                {face(users[x], 72)}
                {current && <Crown size={18} fill="#ffb234" />}
                <small>{x === id ? "Вы" : users[x].name}</small>
              </button>
            );
          })}
          <button
            className={"bt-spin" + (ready ? " ready" : "")}
            disabled={!ready}
            hidden={centered}
            aria-label="Покрути меня"
            onClick={() => play("spin")}
          >
            <span ref={spinner}>
              <CrystalBottle />
            </span>
          </button>
          {p === "wait" && <span className="bt-hint">Ждём других</span>}
          {ready && <span className="bt-hint">Покрути меня</span>}
          {p === "choice" && (
            <div className="bt-decision">
              {mine && !r.done ? (
                <>
                  <button onClick={() => play(true)}>Поцеловать</button>
                  <button onClick={() => play(false)}>Отказаться</button>
                </>
              ) : (
                <span>{mine ? "Ждём выбора партнёра" : "Пара выбирает"}</span>
              )}
            </div>
          )}
          {p === "result" && r.kiss?.some(Boolean) && (
            <KissArrows
              choices={r.kiss}
              names={pair.flatMap((x, i) =>
                r.kiss?.[i]
                  ? [users[x].name + " → " + users[pair[1 - i]].name]
                  : [],
              )}
            />
          )}
          {mutual && <img className="bt-kiss" src={lips} alt="Поцелуй" />}
        </div>
      </div>
      {props.chat}
      <dialog
        ref={card}
        className="bt-bot-card"
        onClick={(e) => {
          if (e.target === e.currentTarget) card.current?.close();
        }}
      >
        {bot !== null && users[bot] && (
          <div>
            <button
              aria-label="Назад к столу"
              onClick={() => card.current?.close()}
            >
              <ArrowLeft />
            </button>
            <AvatarGallery fallback={face(users[bot], 512)}>
              {face(users[bot], 116)}
            </AvatarGallery>
            <h2>{users[bot].name}</h2>
            <small>Бот</small>
          </div>
        )}
      </dialog>
      <dialog
        className="bt-menu"
        ref={menu}
        onClick={(e) => {
          if (e.target === e.currentTarget) menu.current?.close();
        }}
      >
        <article>
          <button
            aria-label="Закрыть меню"
            onClick={() => menu.current?.close()}
          >
            <X size={18} />
          </button>
          {!r.bots && <Tools {...{ data, cmd, now, tab, setTab }} />}
          <h3>Игроки</h3>
          {r.players.map((x) => (
            <div className="bt-person" key={x}>
              {face(users[x], 32)} {users[x].name}
              {x === id ? " · Вы" : x < 0 ? " · Бот" : ""}
            </div>
          ))}
        </article>
      </dialog>
    </section>
  );
}

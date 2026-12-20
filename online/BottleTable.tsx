import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, EllipsisVertical, Send, X, Crown } from "lucide-react";
import lips from "@lobehub/fluent-emoji-3d/assets/1f48b.webp";
import type { Room, Seat, Cmd, State } from "./App";
import { Tools } from "./Lobby";
import { TableSurface, CrystalBottle } from "./BottleArt";

type Props = {
  room: Room;
  users: Record<number, Seat>;
  data: State;
  now: number;
  cmd: Cmd;
  face: (seat: Seat, n: number) => ReactNode;
  muted: string | null;
};
const time = new Intl.DateTimeFormat("ru", {
  hour: "2-digit",
  minute: "2-digit",
});
function RoomChat({ room: r, data, cmd, muted }: Props) {
  const [text, set] = useState("");
  const [busy, send] = useState(false);
  const lines = r.roomChat ?? [];
  return (
    <section className="bt-chat" aria-label="Чат комнаты">
      <div role="log" aria-label="Последние сообщения">
        {!lines.length && <small>Чат комнаты</small>}
        {lines.map((line, i) => {
          const user = data.users[line.sender];
          return (
            <div key={line.stamp + "-" + i}>
              <span>
                <b style={{ color: user?.color }}>{user?.name ?? "Игрок"}</b>{" "}
                {line.body}
              </span>
              <time>{time.format(line.stamp)}</time>
            </div>
          );
        })}
      </div>
      {r.watching ? (
        <small>Режим наблюдения</small>
      ) : muted ? (
        <output role="timer">{muted}</output>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim() || busy) return;
            const body = text;
            send(true);
            if (await cmd("roomChat", { room: r.id, body }))
              set((old) => (old === body ? "" : old));
            send(false);
          }}
        >
          <input
            aria-label="Сообщение в комнату"
            placeholder="Написать в комнату…"
            maxLength={180}
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <button
            aria-label="Отправить в комнату"
            disabled={busy || !text.trim()}
          >
            <Send size={20} />
          </button>
        </form>
      )}
    </section>
  );
}
export function BottleTable(props: Props) {
  const { room: r, users, data, now, cmd, face } = props;
  const [tab, setTab] = useState("");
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
  const turn = users[r.turn]?.name;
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
  const label =
    p === "wait"
      ? "Ждём игроков"
      : p === "ready"
        ? ready
          ? "Ваш ход"
          : "Ход · " + turn
        : p === "spin"
          ? "Бутылочка вращается"
          : p === "center"
            ? "Пара выбрана"
            : p === "choice"
              ? "Решение пары"
              : r.news || "Ход завершён";
  return (
    <section className="bt-room">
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
        <div className="bt-board">
          <TableSurface skin={r.meta.theme} />
          {r.players.map((x) => {
            const a = (angle(x) * Math.PI) / 180;
            const side = pair.indexOf(x);
            const middle = centered && side >= 0;
            const sign = side === 0 ? -1 : 1;
            let distance = 23;
            if (p === "result" && r.kiss) {
              if (mutual) distance = 8.5;
              else if (r.kiss[side] === true && r.kiss[1 - side] === false)
                distance = -9;
              else if (r.kiss[side] === false && r.kiss[1 - side] === true)
                distance = 28;
            }
            const current = x === r.turn && !centered;
            return (
              <div
                className={
                  "bt-seat" +
                  (middle ? " paired" : "") +
                  (current ? " current" : "") +
                  (r.dead.includes(x) ? " inactive" : "")
                }
                key={x}
                style={{
                  left:
                    (middle ? 50 + sign * distance : 50 + 39 * Math.sin(a)) +
                    "%",
                  top: (middle ? 50 : 50 - 35.29 * Math.cos(a)) + "%",
                  zIndex: middle ? 6 : current ? 4 : 2,
                }}
              >
                {face(users[x], 72)}
                {current && <Crown size={18} fill="#ffb234" />}
                <small>{x === id ? "Вы" : users[x].name}</small>
              </div>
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
          {mutual && <img className="bt-kiss" src={lips} alt="Поцелуй" />}
        </div>
      </div>
      <div className="bt-state">
        <span>{label}</span>
        {!!r.until && <time>{seconds} с</time>}
        {r.watching && r.meta.joinable && (
          <button onClick={() => cmd("sit")}>Занять место</button>
        )}
      </div>
      <RoomChat {...props} />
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

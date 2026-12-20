import { Visitor, type VisitorData } from "./Visitor";
import { Banner, Panel, Restrictions, type Admin, type Penalty } from "./Admin";
import { Lobby, Tools, type Meta } from "./Lobby";
import { BottleTable } from "./BottleTable";
import { Connections } from "./Art";
import type { Startup } from "./launch";
import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { io, type Socket } from "socket.io-client";
import bridge from "@vkontakte/vk-bridge";
import {
  House,
  Users,
  Gamepad2,
  UserRound,
  Bell,
  MessageSquareText,
  ArrowLeft,
  CalendarCheck,
  ChevronRight,
  Radio,
  UserPlus,
  ChartColumn,
  Send,
  Shield,
  MoonStar,
  Sun,
  Check,
} from "lucide-react";
import { createAvatar } from "@dicebear/core";
import * as micah from "@dicebear/micah";
import { gifts, prices } from "../gifts";
import "@fontsource-variable/manrope";
import "@fontsource-variable/unbounded";
import "../style.css";
import "../mobile.css";
import "./online.css";
import "./bottle.css";
import planet from "../orbit.svg";
import box from "@lobehub/fluent-emoji-3d/assets/1f381.webp";
import cup from "@lobehub/fluent-emoji-3d/assets/1f3c6.webp";
import bottle from "@lobehub/fluent-emoji-3d/assets/1f37e.webp";
import cupid from "@lobehub/fluent-emoji-3d/assets/1f498.webp";
import masks from "@lobehub/fluent-emoji-3d/assets/1f3ad.webp";
import coin from "@lobehub/fluent-emoji-3d/assets/1fa99.webp";
const games = { bottle: "Бутылочка", arrows: "Стрелы", mafia: "Мафия" };
export type Kind = keyof typeof games;
type User = {
  photo?: string;
  color?: string;
  rank?: number;
  staffNumber?: number;
  id: number;
  name: string;
  gender: string;
  city: string;
  bio: string;
  created: number;
};
type Message = {
  is_notice?: number;
  id: number;
  reply_to?: number;
  sender: number;
  recipient?: number;
  stamp: number;
  seen?: number;
  body: string;
};
export type Seat = Pick<User, "name" | "gender" | "color" | "photo"> & {
  id?: number;
};
export type Room = {
  kiss?: (boolean | null)[];
  roomChat?: Message[];
  bots?: Record<number, Seat>;
  humanGender?: string;
  meta: Meta;
  watching: boolean;
  id: string;
  phase: string;
  nonce: string;
  until: number;
  kind: Kind;
  players: number[];
  dead: number[];
  turn: number;
  target: number;
  canStart: boolean;
  acting: boolean;
  choices: number[];

  roles: Record<number, string>;
  votes: Record<number, number>;
  teamVotes?: Record<number, number>;
  pair: number[];
  draft?: number[];
  scores?: Record<number, number>;
  selected: Record<number, number[]>;

  done: boolean;
  label?: string;
  note?: string;
  news?: string;
  day: number;
};
export type State = {
  profile?: VisitorData | null;
  offers: { proposer: number; proposal: string }[];
  admin: Admin | null;
  restrictions: Penalty[];
  topics: string[];
  participants: number[][];

  unreadTopics: { topic: number; total: number }[];

  topic: number;
  feed?: Message[];
  rooms: Meta[];
  top: { id: number; total: number }[];
  users: Record<number, User>;
  me: {
    birthday?: string;
    tutorial?: number;
    id: number;
    balance: number;
    day: number;
    streak: number;
  };
  hidden?: number[];
  onlineCount?: number;
  present: number[];
  alerts: { id: number; seen: number; body: string; stamp: number }[];
  ledger: { label: string; stamp: number; amount: number }[];
  messages: Message[];
  friends: { sender: number; recipient: number }[];
  rewards: number[];
  room: Room | null;
  waiting: { kind: Kind; count: number }[];
  now: number;
};
export type Cmd = (
  type: string,
  payload?: Record<string, unknown>,
  receive?: (rows: Admin["history"]) => void,
) => Promise<boolean>;
export async function initVK() {
  if (window.parent !== window || bridge.isEmbedded() || bridge.isWebView())
    await bridge.send("VKWebAppInit");
}
export async function vkProfile() {
  const { id, first_name, sex, bdate, photo_200 } = await bridge.send(
    "VKWebAppGetUserInfo",
  );
  return { id, first_name, sex, bdate, photo: photo_200 };
}
const cached = new Map<string, string>();
function face(u: Seat, n = 42) {
  const seed = (u.id ?? "bot-" + u.name) + "-" + u.gender;
  if (!cached.has(seed))
    cached.set(
      seed,
      createAvatar(micah, {
        seed,
        backgroundColor: [u.gender === "f" ? "e8a9df" : "acaafe"],
        ...(u.gender === "f"
          ? { facialHairProbability: 0, hair: ["full", "pixie"] }
          : {}),
      }).toDataUri(),
    );
  return (
    <img
      className="avatar"
      width={n}
      height={n}
      referrerPolicy="no-referrer"
      src={u.photo || cached.get(seed)}
      onError={(e) => {
        e.currentTarget.src = cached.get(seed)!;
      }}
      alt=""
    />
  );
}
const stamp = (t: number) =>
  new Date(t).toLocaleString("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const day = (t: number) => Math.floor((t + 10800000) / 86400000);
const badge = (n: number) =>
  n > 0 ? <b className="oc-badge">{n > 99 ? "99+" : n}</b> : null;
const mini =
  new URLSearchParams(location.search).has("vk_app_id") ||
  bridge.isEmbedded() ||
  bridge.isWebView();
function Login({ appId }: { appId: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [fallback, showFallback] = useState(false);
  useEffect(() => {
    if (mini || !frame.current) return;
    let closed = false,
      dispose = () => {};
    const fail = () => {
      if (!closed) showFallback(true);
    };
    async function render() {
      const [VKID, response] = await Promise.all([
        import("@vkid/sdk"),
        fetch("/auth/vk/onetap", {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }),
      ]);
      if (!response.ok) throw Error();
      const { app, redirectUrl, state, codeChallenge } = await response.json();
      if (closed || !frame.current) return;
      VKID.Config.init({
        app,
        redirectUrl,
        state,
        codeChallenge,
        responseMode: VKID.ConfigResponseMode.Callback,
        source: VKID.ConfigSource.LOWCODE,
        scope: "",
      });
      const widget = new VKID.OneTap();
      dispose = () => widget.close();
      widget
        .render({
          container: frame.current,
          scheme: VKID.Scheme.DARK,
          showAlternativeLogin: true,
        })
        .on(VKID.WidgetEvents.ERROR, fail)
        .on(
          VKID.OneTapInternalEvents.LOGIN_SUCCESS,
          ({ code, device_id }: { code: string; device_id: string }) => {
            if (closed) return;
            if (!code || !device_id) return fail();
            location.replace(
              "/auth/vk/callback?" +
                new URLSearchParams({ code, device_id, state }),
            );
          },
        );
    }
    render().catch(fail);
    return () => {
      closed = true;
      dispose();
    };
  }, []);
  if (mini)
    return (
      <div className="gate">
        <section>Откройте Орбиту заново во ВКонтакте.</section>
      </div>
    );
  return (
    <div className="gate">
      <section>
        <img src={planet} width="86" />
        <h1>ОРБИТА</h1>
        <p>Игры и общение с друзьями</p>
        <div
          hidden={fallback}
          ref={frame}
          aria-label="Войти через VK"
          style={{ width: "100%", minHeight: 48 }}
        />
        {fallback && (
          <button
            style={{ background: "#0077ff", color: "white", padding: 16 }}
            onClick={() => location.assign("/auth/vk")}
          >
            <svg
              width="25"
              height="25"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden
            >
              <path d="M1 5h4c.3 5 2.5 8 4.5 8.5V5h3.8v5c2.6-.3 5-3 5.8-5H23c-.7 3-3 6-5.4 7.2 2.4 1 5 4 6 7h-4.3c-1-2.5-3.4-5-6-5.3v5.3C5.6 19.2 1.4 14 1 5Z" />
            </svg>{" "}
            Войти через VK
          </button>
        )}
        <button onClick={() => location.assign("https://vk.com/app" + appId)}>
          Открыть внутри ВКонтакте
        </button>
        {new URLSearchParams(location.search).has("vk_error") && (
          <p role="alert">
            Вход не завершён. Повторите попытку или откройте игру внутри
            ВКонтакте.
          </p>
        )}
      </section>
    </div>
  );
}
const chatTime = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  hour: "2-digit",
  minute: "2-digit",
});
const segments = new Intl.Segmenter("ru", { granularity: "grapheme" });
const shortName = (name: string) =>
  Array.from(segments.segment(name.trim()), (x) => x.segment)
    .slice(0, 6)
    .join("")
    .trimEnd();

const channels = [
  ["🪐", "Главный общий чат"],
  ["✨", "Для новичков"],
  ["💗", "Флирт и знакомства"],
  ["🌙", "Разговоры по душам"],
  ["☄️", "Чат свободы"],
  ["📻", "Чат радио"],
  ["🌟", "Поиск друзей"],
  ["🆘", "Помощь по приложению"],
];
function ChannelBar({
  data: d,
  cmd,
  open,
}: {
  data: State;
  cmd: Cmd;
  open: (x: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [people, P] = useState(false);
  const t = d.topic,
    members = d.participants[t] || [];
  const heading = useRef<HTMLElement>(null);
  function show(list: boolean) {
    P(list);
    dialog.current?.showModal();
    heading.current?.focus({ preventScroll: true });
    if (dialog.current) dialog.current.scrollTop = 0;
  }

  return (
    <>
      <div className="channel-head">
        <button aria-label="Переключить чат" onClick={() => show(false)}>
          {channels[t][0]} {d.topics[t]} ⌄
        </button>
        <button onClick={() => show(true)}>{members.length} онлайн</button>
      </div>

      <dialog
        className="directory"
        aria-labelledby="channel-directory-title"
        ref={dialog}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <article>
          <div className="channel-head">
            <b id="channel-directory-title" ref={heading} tabIndex={-1}>
              {people ? "Сейчас в чате" : "Чаты"}
            </b>
            <button
              aria-label="Закрыть список"
              onClick={() => dialog.current?.close()}
            >
              ✕
            </button>
          </div>
          {people
            ? members.map((id) => (
                <button
                  key={id}
                  className="row"
                  onClick={() => {
                    dialog.current?.close();
                    open(id);
                  }}
                >
                  {face(d.users[id], 38)}
                  <b style={{ color: d.users[id].color }}>{d.users[id].name}</b>
                </button>
              ))
            : d.topics.map((_, i) => (
                <div className="channel-row" key={i}>
                  <button
                    className="channel-title"
                    aria-current={i === t ? "true" : undefined}
                    onClick={async () => {
                      if (i === t || (await cmd("topic", { topic: i })))
                        dialog.current?.close();
                    }}
                  >
                    <span>{channels[i][0]}</span>
                    <span>
                      <b>{d.topics[i]}</b>
                      <small>{channels[i][1]}</small>
                    </span>
                    <small className="channel-online">
                      {d.participants[i]?.length || 0} онлайн{" "}
                      {i !== t &&
                      d.unreadTopics.find((x) => x.topic === i)?.total
                        ? " · +" +
                          d.unreadTopics.find((x) => x.topic === i)?.total
                        : ""}
                    </small>
                  </button>
                </div>
              ))}
        </article>
      </dialog>
    </>
  );
}

type ChatModeration = { admin: Admin; topic: number; name: string; cmd: Cmd };
function ChatMute({
  moderation,
  target,
  back,
  close,
}: {
  moderation: ChatModeration;
  target: number;
  back: () => void;
  close: () => void;
}) {
  const { admin, topic, name, cmd } = moderation;
  const [minutes, choose] = useState<number | null>(null);
  const [reason, describe] = useState("");
  const [pending, busy] = useState(false);
  const max = [0, 1440, 10080, 43200, 43200][admin.level];
  const options: [number, string][] = [
    [5, "5 мин"],
    [15, "15 мин"],
    [30, "30 мин"],
    [60, "1 ч"],
    [180, "3 ч"],
    [300, "5 ч"],
    [1440, "1 д"],
    [4320, "3 д"],
    [10080, "7 д · 1 нед"],
    [43200, "1 мес"],
  ];
  if (admin.permissions.includes("permanent")) options.push([0, "Бессрочно"]);
  return (
    <>
      <b>Мут в чате «{name}»</b>
      <div className="mute-times" role="group" aria-label="Срок мута">
        {options
          .filter(([value]) => value <= max)
          .map(([value, label]) => (
            <button
              key={value}
              disabled={pending}
              aria-pressed={minutes === value}
              onClick={() => choose(value)}
            >
              {label}
            </button>
          ))}
      </div>
      <textarea
        aria-label="Причина мута"
        placeholder="Причина мута"
        maxLength={300}
        value={reason}
        onChange={(e) => describe(e.target.value)}
      />
      <button
        disabled={pending || minutes === null || !reason.trim()}
        onClick={async () => {
          busy(true);
          if (
            await cmd("admin", {
              action: "mute",
              target,
              topic,
              minutes,
              reason: reason.trim(),
            })
          )
            close();
          else busy(false);
        }}
      >
        Выдать мут
      </button>
      <button className="menu-back" disabled={pending} onClick={back}>
        Назад
      </button>
    </>
  );
}
function chatMuteTimer(data: State, now: number, topic = data.topic) {
  const until = data.restrictions.reduce(
    (end, p) =>
      p.kind === "mute" && (p.topic === -1 || p.topic === topic)
        ? Math.max(end, p.expires)
        : end,
    0,
  );
  if (until <= now) return null;
  if (until === 8640000000000000) return "Бессрочный мут";
  const seconds = Math.ceil((until - now) / 1000);
  const days = Math.floor(seconds / 86400);
  const time = [
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
  return "До конца мута " + (days ? days + " дн. " : "") + time;
}
function Chat({
  inRoom = false,
  muteTimer,
  moderation,
  gift,
  hide,
  me,
  report,
  items,
  send,
  users,
  visit,
  enabled = true,
}: {
  inRoom?: boolean;
  muteTimer?: string | null;
  moderation?: ChatModeration;
  gift?: (x: number) => void;
  items: Message[];
  me?: number;
  hide?: (id: number) => Promise<boolean>;
  report?: (id: number, reason: string) => Promise<boolean>;
  send: (
    body: string,
    replyId?: number,
    mentionId?: number,
  ) => Promise<boolean>;
  users: State["users"];
  visit?: (id: number) => void;
  enabled?: boolean;
}) {
  const [copyState, copyStatus] = useState("");
  function copyText(m: Message) {
    const target = m.reply_to != null ? " для " + users[m.reply_to].name : "";
    return (
      users[m.sender].name +
      target +
      " " +
      chatTime.format(m.stamp) +
      ": " +
      m.body
    );
  }
  async function copyMessage(m: Message) {
    const current = flow.current;
    try {
      await navigator.clipboard.writeText(copyText(m));
      if (current === flow.current) copyStatus("Скопировано");
    } catch {
      if (current === flow.current) copyStatus("manual");
    }
  }
  const mention = useRef<Message | null>(null);
  const [selected, select] = useState<Message | null>(null),
    [reply, setReply] = useState<Message | null>(null),
    [stage, setStage] = useState<
      | "actions"
      | "confirmDelete"
      | "deleting"
      | "mute"
      | "reasons"
      | "sending"
      | "done"
      | "error"
    >("actions");
  const flow = useRef(0);
  const actionFlow = flow.current;
  const modal = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  const close = () => {
    flow.current++;
    modal.current?.close();
    select(null);
  };
  const [text, S] = useState(""),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [items.length, items.at(-1)?.stamp]);
  useEffect(() => {
    if (inRoom) {
      if (reply && !items.some((m) => m.id === reply.id)) setReply(null);
      if (mention.current && !items.some((m) => m.id === mention.current?.id))
        mention.current = null;
    }
  }, [items, reply, inRoom]);
  return (
    <section className={inRoom ? "bt-chat" : "talk"}>
      <div ref={ref} role={inRoom ? "log" : undefined}>
        {!items.length &&
          (inRoom ? (
            <small>Чат комнаты</small>
          ) : (
            <p>Здесь пока нет сообщений</p>
          ))}
        {items.map((m) => {
          if (m.is_notice)
            return (
              <div key={m.id}>
                <div className="chat-line mute-announcement">
                  <span className="message-text">{m.body}</span>
                  <time>{chatTime.format(m.stamp)}</time>
                </div>
              </div>
            );
          const line = (
            <>
              <span className="message-text">
                <b style={{ color: users[m.sender]?.color }}>
                  {users[m.sender]?.name}
                </b>
                {m.reply_to != null &&
                  (m.reply_to === me ? (
                    " вам"
                  ) : (
                    <>
                      {" "}
                      для{" "}
                      <span style={{ color: users[m.reply_to]?.color }}>
                        {users[m.reply_to]?.name}
                      </span>
                    </>
                  ))}
                {": "}
                {m.reply_to === me && me != null ? (
                  <strong>{m.body}</strong>
                ) : (
                  <span>{m.body}</span>
                )}
              </span>
              <time>{chatTime.format(m.stamp)}</time>
            </>
          );
          return (
            <div key={m.id}>
              <button
                type="button"
                className="chat-line"
                onClick={() => {
                  copyStatus("");
                  setStage("actions");
                  select(m);
                  modal.current?.showModal();
                }}
              >
                {line}
              </button>
            </div>
          );
        })}
      </div>
      {inRoom && !enabled ? (
        <small>Режим наблюдения</small>
      ) : muteTimer ? (
        <output className="mute-countdown" role="timer" aria-live="off">
          {muteTimer}
        </output>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              text.trim() &&
              (await send(
                text,
                reply?.id,
                mention.current &&
                  text.startsWith(
                    "@" + users[mention.current.sender].name + " ",
                  )
                  ? mention.current.id
                  : undefined,
              ))
            )
              S((current) => (current === text ? "" : current));
          }}
        >
          {reply && (
            <button
              type="button"
              className="reply-tag"
              aria-label={"Убрать ответ для " + users[reply.sender].name}
              onClick={() => {
                setReply(null);
                input.current?.focus({ preventScroll: inRoom });
              }}
            >
              {shortName(users[reply.sender].name)} ×
            </button>
          )}
          <input
            ref={input}
            onFocus={
              inRoom
                ? (e) => {
                    // Prevent iOS from centering the focused input before the keyboard settles.
                    const field = e.currentTarget;
                    if (!CSS.supports("-webkit-touch-callout", "none")) return;
                    field.style.opacity = "0";
                    requestAnimationFrame(() =>
                      requestAnimationFrame(() =>
                        field.style.removeProperty("opacity"),
                      ),
                    );
                  }
                : undefined
            }
            disabled={!enabled}
            value={text}
            aria-label={inRoom ? "Сообщение в комнату" : undefined}
            maxLength={inRoom ? 180 : 300}
            placeholder={
              inRoom
                ? "Написать в комнату…"
                : enabled
                  ? "Сообщение…"
                  : "Чат закрыт на этом этапе"
            }
            onChange={(e) => S(e.target.value)}
          />
          <button
            onPointerDown={(e) => {
              if (inRoom && document.activeElement === input.current)
                e.preventDefault();
            }}
            aria-label={inRoom ? "Отправить в комнату" : "Отправить"}
            disabled={!enabled}
          >
            <Send size={18} />
          </button>
        </form>
      )}
      <dialog
        className="chat-actions"
        aria-label="Действия с сообщением"
        ref={modal}
        onCancel={close}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        {selected && (
          <article>
            <header>
              <b style={{ color: users[selected.sender].color }}>
                {users[selected.sender].name}
              </b>
              <button aria-label="Закрыть" onClick={close}>
                ×
              </button>
            </header>
            <p>{selected.body}</p>
            {stage === "confirmDelete" || stage === "deleting" ? (
              <>
                <b>Вы действительно хотите удалить сообщение?</b>
                <button
                  className="report-action"
                  disabled={!hide || stage === "deleting"}
                  onClick={async () => {
                    if (!hide) return;
                    setStage("deleting");
                    const ok = await hide(selected.id);
                    if (flow.current !== actionFlow) return;
                    if (ok) close();
                    else setStage("confirmDelete");
                  }}
                >
                  Да
                </button>
                <button disabled={stage === "deleting"} onClick={close}>
                  Нет
                </button>
              </>
            ) : stage === "mute" && moderation ? (
              <ChatMute
                key={moderation.admin.level}
                moderation={moderation}
                target={selected.sender}
                back={() => setStage("actions")}
                close={() => {
                  if (modal.current?.open && flow.current === actionFlow)
                    close();
                }}
              />
            ) : stage === "done" ? (
              <>
                <p role="status">Жалоба сохранена</p>
                <button onClick={close}>Готово</button>
              </>
            ) : stage !== "actions" && stage !== "mute" ? (
              <>
                <b>Что нарушил пользователь?</b>
                {stage === "error" && (
                  <p role="alert">
                    Не удалось отправить жалобу. Попробуйте снова.
                  </p>
                )}
                {["Флуд", "Неадекватное поведение", "Реклама", "Интим"].map(
                  (reason) => (
                    <button
                      key={reason}
                      disabled={stage === "sending"}
                      onClick={async () => {
                        const current = flow.current;
                        setStage("sending");
                        const ok = await report?.(selected.id, reason);
                        if (current === flow.current)
                          setStage(ok ? "done" : "error");
                      }}
                    >
                      {reason}
                    </button>
                  ),
                )}
                <button
                  className="menu-back"
                  disabled={stage === "sending"}
                  onClick={() => setStage("actions")}
                >
                  Назад
                </button>
              </>
            ) : (
              <>
                <button onClick={() => copyMessage(selected)}>
                  {copyState === "Скопировано" ? copyState : "Скопировать"}
                </button>
                {copyState === "manual" && (
                  <textarea
                    readOnly
                    aria-label="Текст для копирования"
                    ref={(el) => el?.select()}
                    value={copyText(selected)}
                  />
                )}
                {visit && (
                  <>
                    {selected.sender !== me && (
                      <>
                        <button
                          onClick={() => {
                            close();
                            gift?.(selected.sender);
                          }}
                        >
                          Подарок
                        </button>
                        <button
                          disabled={!enabled || !!muteTimer}
                          onClick={() => {
                            mention.current = selected;
                            S((v) =>
                              (
                                "@" +
                                users[selected.sender].name +
                                " " +
                                v
                              ).slice(0, inRoom ? 180 : 300),
                            );
                            close();
                            input.current?.focus({ preventScroll: inRoom });
                          }}
                        >
                          Упомянуть
                        </button>
                      </>
                    )}
                    <button
                      disabled={!enabled || !!muteTimer}
                      onClick={() => {
                        setReply(selected);
                        close();
                        input.current?.focus({ preventScroll: inRoom });
                      }}
                    >
                      Ответить
                    </button>
                    <button
                      onClick={() => {
                        close();
                        visit(selected.sender);
                      }}
                    >
                      Профиль
                    </button>
                    {moderation && selected.sender !== me && (
                      <button onClick={() => setStage("mute")}>Наказать</button>
                    )}
                    {hide && (
                      <button onClick={() => setStage("confirmDelete")}>
                        Удалить сообщение
                      </button>
                    )}
                    <button
                      className="report-action"
                      disabled={selected.sender === me}
                      onClick={() => setStage("reasons")}
                    >
                      Пожаловаться
                    </button>
                  </>
                )}
                <button className="menu-back" onClick={close}>
                  Назад
                </button>
              </>
            )}
          </article>
        )}
      </dialog>
    </section>
  );
}
function Table({
  room: r,
  visit,
  gift,
  data,
  cmd,
  now,
}: {
  room: Room;
  visit: (id: number) => void;
  gift: (id: number) => void;
  data: State;
  cmd: Cmd;
  now: number;
}) {
  const id = data.me.id,
    p = r.phase;
  const users: Record<number, Seat> = r.bots
    ? {
        ...r.bots,
        [id]: {
          ...data.users[id],
          gender: r.humanGender ?? data.users[id].gender,
        },
      }
    : data.users;
  const split =
    r.kind === "arrows"
      ? r.players.filter((x) => users[x].gender === "f").length
      : 5;
  const uneven = split === 6;
  const [selection, S] = useState<number[]>([]);
  useEffect(() => S(p === "select" ? r.draft || [] : []), [r.nonce]);
  const play = (value: unknown) => cmd("play", { nonce: r.nonce, value });
  const mine = r.pair.includes(id);
  const [tab, setTab] = useState("");
  if (r.kind === "bottle") {
    const topic = -1 - r.meta.number;
    const action: Cmd = (_, payload) =>
      cmd("roomAction", { ...payload, room: r.id });
    const admin = data.admin;
    return (
      <BottleTable
        {...{ data, cmd, now, users, face }}
        room={r}
        chat={
          <Chat
            inRoom
            me={id}
            users={data.users}
            visit={visit}
            gift={gift}
            items={r.roomChat ?? []}
            enabled={!r.watching}
            muteTimer={chatMuteTimer(data, now, topic)}
            send={(body, replyId, mentionId) =>
              cmd("roomChat", { room: r.id, body, replyId, mentionId })
            }
            report={(messageId, reason) =>
              action("report", { action: "report", messageId, reason })
            }
            hide={
              admin?.permissions.includes("hide")
                ? (messageId) => action("admin", { action: "hide", messageId })
                : undefined
            }
            moderation={
              admin?.permissions.includes("mute") &&
              (admin.level >= 2 || admin.scope === -1)
                ? {
                    admin,
                    topic,
                    name: "Бутылочка №" + r.meta.number,
                    cmd: action,
                  }
                : undefined
            }
          />
        }
      />
    );
  }
  const labels: Record<string, React.ReactNode> = {
    wait: "Ожидание игроков",
    select: "Выберите симпатии",
    reveal: "Результаты симпатий",
    rate: mine ? "Оцените друг друга" : "Участники ставят оценки",
    scores: "Результаты пары",
    end: "Игра завершена",
  };
  const voting = ["vote", "again"].includes(p);
  const ring = r.kind !== "arrows";
  const place = (x: number) => r.players.indexOf(x);
  const spot = (i: number) => ({
    left: 50 + 39 * Math.sin((2 * Math.PI * i) / r.meta.capacity) + "%",
    top: 50 - 39 * Math.cos((2 * Math.PI * i) / r.meta.capacity) + "%",
  });
  const seat = (x: number, i: number) => {
    const option =
      !r.done &&
      ((p === "select" && users[x].gender !== users[id].gender) ||
        r.choices.includes(x));
    return (
      <button
        key={x}
        disabled={!option}
        style={
          !ring
            ? uneven
              ? { gridColumn: i < split ? "span 2" : "span 3" }
              : {}
            : spot(place(x))
        }
        className={[
          r.dead.includes(x) ? "gone" : "",
          selection.includes(x) ? "chosen" : "",
          option ? "eligible" : "",
          x === r.turn ? "current" : "",
        ].join(" ")}
        onClick={() => {
          const next =
            p === "select"
              ? selection.includes(x)
                ? selection.filter((y) => y !== x)
                : [...selection, x]
              : [x];
          S(next);
          if (p === "select")
            cmd("play", { nonce: r.nonce, value: next, draft: true });
        }}
      >
        {face(users[x], 52)}
        <small>
          {place(x) + 1} ·{" "}
          <span style={{ color: users[x].color }}>
            {x === id ? "Вы" : users[x].name}
          </span>
        </small>
        {r.roles[x] && <small>{r.roles[x]}</small>}
      </button>
    );
  };
  const votes = (v: Record<number, number>) =>
    Object.entries(v).map(([k, x]) => (
      <small key={k}>
        <span style={{ color: users[+k].color }}>{users[+k].name}</span> →{" "}
        <span style={{ color: users[x]?.color }}>
          {users[x]?.name || "Воздержался"}
        </span>
      </small>
    ));
  return (
    <>
      <section className={"net-game theme" + r.meta.theme}>
        <div className="net-row">
          <b>
            {games[r.kind]} · {r.players.length}/{r.meta.capacity}
          </b>
          <button
            onClick={() => {
              if (p === "wait" || p === "end" || confirm("Покинуть партию?"))
                cmd("leave");
            }}
          >
            Выйти из игры
          </button>
        </div>
        {r.bots ? (
          <small>Игра с ботами · Без изменения статистики</small>
        ) : (
          <Tools {...{ data, now, cmd, tab, setTab }} />
        )}
        <h3>
          {r.label || labels[p]}{" "}
          {r.until > 0 && (
            <strong>{Math.max(0, Math.ceil((r.until - now) / 1000))} с</strong>
          )}
        </h3>
        <div
          className={
            ring ? "net-ring" : uneven ? "net-grid uneven" : "net-grid"
          }
        >
          {ring && (
            <div className="net-core">
              {["attack", "check", "heal", "don"].includes(p) ? (
                <MoonStar />
              ) : (
                <Sun />
              )}
              <small>{p === "wait" ? "Город ждёт" : "Сутки " + r.day}</small>
            </div>
          )}
          {ring &&
            Array.from(
              { length: r.meta.capacity },
              (_, i) =>
                !r.players.some((x) => place(x) === i) && (
                  <button
                    className="vacant"
                    key={"v" + i}
                    style={spot(i)}
                    disabled={
                      r.watching || (!!r.meta.owner && r.meta.owner !== id)
                    }
                    onClick={() => setTab("invite")}
                  >
                    {i + 1}
                  </button>
                ),
            )}
          {p === "reveal" && !ring ? (
            <>
              {r.players.slice(0, split).map(seat)}
              <Connections rows={r.players} votes={r.selected} split={split} />
              {r.players.slice(split).map((x, i) => seat(x, i + split))}
            </>
          ) : (
            r.players.map(seat)
          )}
        </div>
        {p === "wait" && (
          <>
            <p>
              {r.kind === "mafia"
                ? r.meta.owner
                  ? "Для старта нужно игроков: " + r.meta.capacity
                  : "Для старта нужно 6, 8 или 10 игроков."
                : r.kind === "arrows"
                  ? "Нужно 5 девушек и 5 парней."
                  : "От 3 участников, нужны обе стороны."}
            </p>
            {r.canStart && (!r.meta.manual || r.meta.owner === id) && (
              <button className="primary" onClick={() => play("start")}>
                Начать игру
              </button>
            )}
          </>
        )}
        {r.news && <h3>{r.news}</h3>}
        {r.dead.includes(id) && <p>Вы вне активной игры</p>}
        {r.note && <p>Только вам · {r.note}</p>}
        {!r.done && p === "select" && (
          <>
            <button
              disabled={!selection.length}
              className="primary"
              onClick={() => play(selection)}
            >
              Подтвердить выбор ({selection.length})
            </button>
            <button onClick={() => play([])}>Никого не выбираю</button>
          </>
        )}
        {p === "reveal" &&
          Object.entries(r.selected).map(([a, ids]) => (
            <p key={a}>
              <span style={{ color: users[+a].color }}>{users[+a].name}</span> →{" "}
              {ids.length
                ? ids.map((x, i) => (
                    <span key={x} style={{ color: users[x].color }}>
                      {i ? ", " : ""}
                      {users[x].name}
                      {r.selected[x]?.includes(+a) ? " 💜" : ""}
                    </span>
                  ))
                : "—"}
            </p>
          ))}
        {mine && p === "rate" && (
          <>
            <p>
              Взаимная симпатия ·{" "}
              <span
                style={{ color: users[r.pair.find((x) => x !== id)!].color }}
              >
                {users[r.pair.find((x) => x !== id)!].name}
              </span>
            </p>
            {!r.done &&
              [1, 2, 3, 4, 5].map((x) => (
                <button key={x} onClick={() => play(x)}>
                  {x} ★
                </button>
              ))}
          </>
        )}
        {r.scores &&
          r.pair.map((x) => (
            <p key={x}>
              <span style={{ color: users[x].color }}>{users[x].name}</span> ·{" "}
              {r.scores![x] || "Нет оценки"} ★
            </p>
          ))}
        {r.done && <p>Выбор принят</p>}
        {r.acting && !r.done && (
          <>
            <button
              disabled={!selection.length}
              className="primary"
              onClick={() => play(selection[0])}
            >
              {selection.length
                ? "Подтвердить · " + users[selection[0]].name
                : "Выберите игрока"}
            </button>
            {voting && <button onClick={() => play(-1)}>Воздержаться</button>}
          </>
        )}
        {r.teamVotes && votes(r.teamVotes)}
        {votes(r.votes)}
      </section>
    </>
  );
}

function DailyReward({
  claimed,
  d,
  cmd,
  i,
  rewards,
  now,
  streak,
}: {
  claimed: boolean;
  d: number;
  cmd: Cmd;
  i: number;
  rewards: number[];
  now: number;
  streak: number;
}) {
  const [collectedHere, setCollectedHere] = useState(false);
  return !claimed ? (
    <button
      className="oc-card oc-reward"
      onClick={async () => {
        if (await cmd("claim")) setCollectedHere(true);
      }}
    >
      <CalendarCheck />
      <span>
        Ежедневный бонус<small>Забрать награду</small>
      </span>
      <img src={box} />
      <b>+{rewards[i]} OC</b>
      <ChevronRight />
    </button>
  ) : (
    <div
      className={
        collectedHere
          ? "oc-card oc-calendar"
          : "oc-card oc-calendar reward-static"
      }
    >
      <div>
        <span>
          День {streak} из 7 · +{rewards[i]} OC
        </span>
        <img src={box} />
      </div>
      <div className="oc-week">
        {rewards.map((v, k) => (
          <span key={k} className={k <= i ? "taken" : ""}>
            <small>День {k + 1}</small>
            {k <= i ? <Check size={15} /> : <img src={coin} />}
            {v}
          </span>
        ))}
      </div>
      <small>
        Завтра +{rewards[(i + 1) % 7]} OC · Через{" "}
        {new Date((d + 1) * 86400000 - 10800000 - now)
          .toISOString()
          .slice(11, 19)}
      </small>
    </div>
  );
}

function MuteNotice({ data, cmd }: { data: State; cmd: Cmd }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mute = data.restrictions.find(
    (p) => p.kind === "mute" && !p.notice_seen && p.expires > data.now,
  );
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, [mute?.id]);
  if (!mute) return null;
  return (
    <dialog
      ref={dialog}
      className="chat-actions mute-notice"
      aria-label="Вам выдан мут"
      onCancel={(e) => e.preventDefault()}
    >
      <article>
        <b>Вам выдан мут {mute.term}</b>
        <p>
          {mute.topic === -1
            ? "Все чаты"
            : mute.topic < -1
              ? "Бутылочка №" + (-1 - mute.topic)
              : "Чат «" + data.topics[mute.topic] + "»"}
        </p>
        <p>Причина — {mute.reason}</p>
        <button onClick={() => cmd("muteSeen", { key: mute.id })}>
          Понятно
        </button>
      </article>
    </dialog>
  );
}
function World({
  live,
  data,
  cmd,
  logout,
}: {
  data: State;
  cmd: Cmd;
  live: boolean;
  logout: () => void;
}) {
  const [hall, setHall] = useState<"bottle" | "mafia" | null>(null);
  const [page, P] = useState(0),
    [who, W] = useState(0),
    [now, N] = useState(data.now),
    [q, Q] = useState("");
  useEffect(() => {
    const delta = data.now - Date.now();
    N(data.now);
    const t = setInterval(() => N(Date.now() + delta), 300);
    return () => clearInterval(t);
  }, [data.now]);
  const {
    users,
    me,
    room,
    messages,
    alerts,
    friends,
    present,
    ledger,
    rewards,
  } = data;
  const id = me.id,
    u = users[id],
    other = users[who];
  const d = day(now),
    claimed = me.day === d,
    i = claimed ? me.streak - 1 : me.day === d - 1 ? me.streak % 7 : 0;
  const unread = messages.filter((x) => x.recipient === id && !x.seen);
  const bottleOpen = room?.kind === "bottle" && page === 1;
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.getElementById("root")!;
    const style = root.style;
    let height = viewport.height,
      width = viewport.width,
      frame = 0;
    const fit = () => {
      if (viewport.scale !== 1) return;
      if (!bottleOpen) {
        style.setProperty("--app-height", viewport.height + "px");
        style.setProperty("--app-top", viewport.offsetTop + "px");
        return;
      }
      // The keyboard pans and resizes the visual viewport in separate events.
      // Keep the room in layout coordinates and move only its composer.
      if (Math.abs(viewport.width - width) > 1) {
        width = viewport.width;
        height = viewport.height;
        style.setProperty("--app-height", height + "px");
      }
      style.setProperty(
        "--bt-lift",
        Math.max(0, height - viewport.height) + "px",
      );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    if (bottleOpen) style.setProperty("--app-height", height + "px");
    fit();
    viewport.addEventListener("resize", schedule);
    if (!bottleOpen) viewport.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      style.removeProperty("--app-height");
      style.removeProperty("--app-top");
      style.removeProperty("--bt-lift");
    };
  }, [bottleOpen]);
  const go = (p: number) => {
    P(p);
    document.querySelector("#root > main")?.scrollTo(0, 0);
  };
  useEffect(() => {
    if (room) go(1);
  }, [room?.id]);
  useEffect(() => {
    if (page === 9 && unread.some((x) => x.sender === who))
      cmd("read", { to: who });
  }, [page, who, unread.length]);
  const own = (x: number) =>
      friends.some((f) => f.sender === id && f.recipient === x),
    incoming = (x: number) =>
      friends.some((f) => f.sender === x && f.recipient === id);
  const others = Object.values(users).filter((x) => x.id !== id);
  const visiting = page === 8 ? who : page === 3 ? id : 0,
    isChat = page === 13;
  useEffect(() => {
    if (live) cmd("location", { visiting, chat: isChat });
  }, [live, visiting, isChat]);
  const latest = (
    data.topic ? data.feed : messages.filter((m) => !m.recipient)
  )?.at(-1)?.id;
  useEffect(() => {
    if (live && isChat && latest)
      cmd("chatPref", { topic: data.topic, field: "last_read", value: latest });
  }, [live, isChat, data.topic, latest]);
  const unseen = data.unreadTopics.reduce(
    (n, x) => n + (isChat && x.topic === data.topic ? 0 : Number(x.total)),
    0,
  );
  const confirmed = others.filter((x) => own(x.id));
  const requests = others.filter((x) => incoming(x.id) && !own(x.id));
  const matches = confirmed.filter(
    (x) =>
      x.name.toLowerCase().includes(q.trim().toLowerCase()) ||
      String(x.id) === q.trim().replace(/^(?:id|№)\s*/i, ""),
  );
  const dm = (x: number) =>
    messages.filter(
      (m) =>
        (m.recipient === x && m.sender === id) ||
        (m.recipient === id && m.sender === x),
    );
  const dialogs =
    page === 6
      ? others
          .filter((x) => dm(x.id).length)
          .sort((a, b) => dm(b.id).at(-1)!.stamp - dm(a.id).at(-1)!.stamp)
      : [];
  const row = (x: User, chat = false) => (
    <button
      className="row"
      key={x.id}
      onClick={() => {
        W(x.id);
        go(chat ? 9 : 8);
      }}
    >
      {face(x)}
      <span>
        <b style={{ color: x.color }}>{x.name}</b> · ID {x.id}
        <small>
          {chat
            ? dm(x.id).at(-1)?.body
            : incoming(x.id)
              ? own(x.id)
                ? "Друг"
                : "Добавил вас"
              : own(x.id)
                ? "В друзьях"
                : data.hidden?.includes(x.id)
                  ? ""
                  : present.includes(x.id)
                    ? "В сети"
                    : "Не в сети"}
        </small>
      </span>
      {chat && badge(unread.filter((m) => m.sender === x.id).length)}
      <ChevronRight />
    </button>
  );
  const [step, nextStep] = useState(0);
  const guide = [
    [
      "Добро пожаловать, " + u.name + "!",
      "Нажмите «Играть» внизу экрана. В «Бутылочке» и «Мафии» выберите комнату или нажмите «Быстрая игра». В «Стрелах» подбор автоматический.",
    ],
    [
      "Как общаться",
      "Нажмите «Чат» внизу экрана. Для личного сообщения выберите участника в разделе «Друзья». Диалоги открываются по значку сообщения наверху.",
    ],
    [
      "Бесплатные монеты",
      "На главной нажмите «Ежедневный бонус». В «Миссиях» можно посмотреть сегодняшнее задание и награду.",
    ],
  ];
  useEffect(() => {
    if (page === 14 && !data.admin) go(0);
  }, [page, data.admin?.level]);
  const nav = [
    [0, "Главная", House],
    [13, "Чат", MessageSquareText],
    [1, "Играть", Gamepad2],
    [2, "Друзья", Users],
    [3, "Профиль", UserRound],
  ] as const;

  const wallet = (
    <button className="wallet" onClick={() => go(4)}>
      <img src={coin} alt="" />
      {me.balance} OC
    </button>
  );
  return (
    <>
      <header className="oc-head">
        {room && page !== 1 && (
          <button aria-label="Вернуться в игру" onClick={() => go(1)}>
            <ArrowLeft />
          </button>
        )}
        {page === 0 ? (
          <button className="oc-brand" onClick={() => go(0)}>
            <img src={planet} />
            ОРБИТА
          </button>
        ) : (
          wallet
        )}
        <button aria-label="Уведомления" onClick={() => go(5)}>
          <Bell />
          {badge(alerts.filter((x) => !x.seen).length)}
        </button>
        <button aria-label="Личные сообщения" onClick={() => go(6)}>
          <MessageSquareText />
          {badge(new Set(unread.map((x) => x.sender)).size)}
        </button>
      </header>
      {page === 0 && (
        <div className="oc-home home-profile">
          <div className="oc-account">
            <button onClick={() => go(3)}>
              {face(u, 46)}
              <span style={{ color: u.color }}>{u.name}</span>
            </button>
            {wallet}
          </div>
        </div>
      )}
      {!room && (
        <nav className="oc-nav">
          {nav.map(([n, label, Icon]) => (
            <button
              key={n}
              className={n === 1 ? "play-tab" : undefined}
              aria-current={page === n ? "page" : undefined}
              onClick={() => go(n)}
            >
              <Icon />
              {n === 13 && unseen > 0 && (
                <small className="chat-count">{Math.min(99, unseen)}</small>
              )}
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}
      <MuteNotice data={data} cmd={cmd} />
      <main key={page}>
        {room &&
          page !== 14 &&
          page !== 3 &&
          page !== 8 &&
          page !== 9 &&
          page !== 13 &&
          page !== 1 &&
          page !== 0 &&
          (page !== 6 || dialogs.length > 0) && (
            <button className="primary" onClick={() => go(1)}>
              Вернуться · {games[room.kind]}
            </button>
          )}
        {page === 14 ? (
          data.admin && (
            <Panel
              face={face}
              key={data.admin.level + "-" + data.admin.scope}
              data={data}
              cmd={cmd}
              open={(x) => {
                W(x);
                go(x === id ? 3 : 8);
              }}
              back={() => go(0)}
            />
          )
        ) : page === 0 ? (
          <div className="oc-home">
            {data.admin && <Banner admin={data.admin} open={() => go(14)} />}
            <DailyReward
              key={d}
              {...{ claimed, d, cmd, i, rewards, now }}
              streak={me.streak}
            />
            {!!me.tutorial && (
              <section className="welcome">
                <small>Знакомство с Орбитой · {step + 1}/3</small>
                <h3>{guide[step][0]}</h3>
                <p>{guide[step][1]}</p>
                <button
                  className="primary"
                  onClick={() =>
                    step === 2 ? cmd("learned") : nextStep(step + 1)
                  }
                >
                  {step === 2 ? "Понятно" : "Далее"}
                </button>
                {step < 2 && (
                  <button onClick={() => cmd("learned")}>Пропустить</button>
                )}
              </section>
            )}
            <Restrictions data={data} cmd={cmd} />
            <div className="oc-card oc-news">
              <button className="oc-copy" onClick={() => go(13)}>
                <span className="oc-label">Закрытый тест</span>
                <strong>Играем вместе</strong>
                <small>
                  Заходите в чат «Орбита» и собирайте компанию для игры.
                </small>
                <img src={planet} />
              </button>
            </div>
            <div className="oc-pair">
              <button className="oc-card" onClick={() => go(11)}>
                <img src={box} />
                <span>Миссии</span>
                <ChevronRight />
              </button>
              <button className="oc-card" onClick={() => go(12)}>
                <img src={cup} />
                <span>Топ</span>
                <ChevronRight />
              </button>
            </div>
            <button className="oc-card oc-rules" onClick={() => go(7)}>
              <Shield />
              <span>
                Правила Орбиты<small>Общение и игры</small>
              </span>
              <ChevronRight />
            </button>
            <div className="oc-card oc-stats">
              <b>
                <ChartColumn />
                Орбита в цифрах
              </b>
              <div>
                {[Radio, Users, UserPlus].map((Icon, n) => (
                  <span key={n}>
                    <Icon />
                    {
                      [
                        data.onlineCount ?? present.length,
                        others.length + 1,
                        Object.values(users).filter((x) => day(x.created) === d)
                          .length,
                      ][n]
                    }
                    <small>
                      {["Онлайн", "Пользователей", "Новых сегодня"][n]}
                    </small>
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : page === 1 ? (
          room ? (
            <Table
              visit={(x) => {
                W(x);
                go(x === id ? 3 : 8);
              }}
              gift={(x) => {
                W(x);
                go(10);
              }}
              key={room.id}
              room={room}
              data={data}
              cmd={cmd}
              now={now}
            />
          ) : hall ? (
            <Lobby
              kind={hall}
              data={data}
              now={now}
              cmd={cmd}
              back={() => setHall(null)}
            />
          ) : (
            <>
              <h2>Игры онлайн</h2>
              <div className="cards">
                {(Object.keys(games) as Kind[]).map((k, j) => (
                  <button
                    key={k}
                    onClick={() =>
                      k === "arrows" ? cmd("join", { kind: k }) : setHall(k)
                    }
                  >
                    <img src={[bottle, cupid, masks][j]} />
                    <b>{games[k]}</b>
                    <small>
                      В ожидании ·{" "}
                      {data.waiting
                        .filter((x) => x.kind === k)
                        .reduce((a, x) => a + x.count, 0)}
                    </small>
                  </button>
                ))}
              </div>
              <section className="practice-games">
                <h2>Игра с ботами</h2>
                <small>Вы и 9 ботов · Без ожидания других игроков</small>
                {(Object.keys(games) as Kind[]).map((kind, i) => (
                  <button key={kind} onClick={() => cmd("practice", { kind })}>
                    <img src={[bottle, cupid, masks][i]} alt="" />
                    <b>{games[kind]} с ботами</b>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </section>
            </>
          )
        ) : page === 13 ? (
          <div className="chat-screen public-chat">
            <ChannelBar
              data={data}
              cmd={cmd}
              open={(x) => {
                W(x);
                go(x === id ? 3 : 8);
              }}
            />
            <Chat
              gift={(x) => {
                W(x);
                go(10);
              }}
              key={data.topic}
              muteTimer={chatMuteTimer(data, now)}
              me={id}
              moderation={
                data.admin?.permissions.includes("mute") &&
                (data.admin.level >= 2 ||
                  data.admin.scope === -1 ||
                  data.admin.scope === data.topic)
                  ? {
                      admin: data.admin,
                      topic: data.topic,
                      name: data.topics[data.topic],
                      cmd,
                    }
                  : undefined
              }
              hide={
                data.admin?.permissions.includes("hide") &&
                (data.admin.level >= 3 || data.admin.scope === data.topic)
                  ? (messageId) =>
                      cmd("admin", {
                        action: "hide",
                        messageId,
                        topic: data.topic,
                      })
                  : undefined
              }
              report={(messageId, reason) =>
                cmd("report", { messageId, reason, topic: data.topic })
              }
              visit={(sender) => {
                W(sender);
                go(sender === id ? 3 : 8);
              }}
              users={users}
              items={
                data.topic
                  ? (data.feed ?? [])
                  : messages.filter((m) => !m.recipient)
              }
              send={(body, replyId, mentionId) =>
                cmd("message", { body, replyId, mentionId, topic: data.topic })
              }
            />
          </div>
        ) : page === 2 ? (
          confirmed.length ? (
            <section className="flat-list">
              <h2>Друзья</h2>
              <input
                placeholder="Найти друга по имени или ID"
                value={q}
                onChange={(e) => Q(e.target.value)}
              />
              {matches.length ? (
                matches.map((x) => row(x))
              ) : (
                <p>Среди друзей совпадений нет.</p>
              )}
            </section>
          ) : (
            <div className="list-empty">Нет друзей</div>
          )
        ) : page === 3 ? (
          <Visitor
            data={data}
            who={id}
            go={go}
            cmd={cmd}
            face={face}
            logout={logout}
            open={(x) => {
              W(x);
              go(8);
            }}
          />
        ) : page === 4 ? (
          <section className="flat-list">
            <h2>Баланс · {me.balance} OC</h2>
            {ledger.map((l, j) => (
              <p key={j}>
                {l.label} · {l.amount} OC<small>{stamp(l.stamp)}</small>
              </p>
            ))}
          </section>
        ) : page === 5 ? (
          <section className="flat-list">
            <h2>Уведомления</h2>
            {data.offers?.map((o) => (
              <button
                className="row"
                key={o.proposer}
                onClick={() => {
                  W(o.proposer);
                  go(8);
                }}
              >
                {users[o.proposer].name} · {o.proposal} · Открыть профиль
              </button>
            ))}
            {requests.length > 0 && (
              <>
                <h3>Добавили вас</h3>
                {requests.map((x) => row(x))}
              </>
            )}
            {alerts.map((a) => (
              <button
                className="row notice-line"
                key={a.id}
                onClick={() => cmd("seen", { id: a.id })}
              >
                {a.seen ? "" : "● "}
                {a.body}
                <small>{stamp(a.stamp)}</small>
              </button>
            ))}
            {alerts.length ? (
              <button onClick={() => cmd("seen", { id: 0 })}>
                Прочитать все
              </button>
            ) : (
              !data.offers?.length &&
              !requests.length && <p>Уведомлений пока нет</p>
            )}
          </section>
        ) : page === 6 ? (
          dialogs.length ? (
            <section className="flat-list">
              <h2>Личные сообщения</h2>
              {dialogs.map((x) => row(x, true))}
            </section>
          ) : (
            <div className="list-empty">Нет сообщений</div>
          )
        ) : page === 7 ? (
          <section>
            <h2>Правила Орбиты</h2>
            <p>
              Только для приглашённых участников старше 18 лет. Не публикуйте
              персональные данные, не отправляйте спам, уважайте отказ и не
              передавайте секретные роли вне игры.
            </p>
            <p>
              OC — тестовая валюта без денежной стоимости. Переписка сохраняется
              на сервере теста. Для жалоб обратитесь к владельцу сервера.
            </p>
          </section>
        ) : page === 8 ? (
          <Visitor
            key={who}
            data={data}
            who={who}
            go={go}
            cmd={cmd}
            face={face}
            open={(x) => {
              W(x);
              go(x === id ? 3 : 8);
            }}
          />
        ) : page === 9 ? (
          <div className="chat-screen private-chat">
            <div className="conversation-heading">
              <button
                aria-label="К списку диалогов"
                className="conversation-back"
                onClick={() => go(6)}
              >
                <ArrowLeft size={16} />
              </button>
              <button
                className="conversation-name"
                style={{ color: other.color }}
                onClick={() => go(8)}
              >
                {other.name}
              </button>
            </div>
            <Chat
              key={who}
              users={users}
              items={dm(who)}
              send={(body) => cmd("message", { to: who, body })}
            />
          </div>
        ) : page === 10 ? (
          <section className="flat-list">
            <h2>Подарок · {other.name}</h2>
            <p>Доступно {me.balance} OC</p>
            {gifts.map((x, j) => (
              <button
                disabled={prices[j] > me.balance}
                key={x}
                onClick={async () => {
                  if (
                    confirm("Отправить " + x + " за " + prices[j] + " OC?") &&
                    (await cmd("gift", {
                      item: j,
                      to: who,
                      key: crypto.randomUUID(),
                    }))
                  )
                    go(9);
                }}
              >
                {x} · {prices[j]} OC
              </button>
            ))}
          </section>
        ) : page === 11 ? (
          <section>
            <h2>Ежедневная миссия</h2>
            <p>
              Зайдите в Орбиту и заберите ежедневный бонус. Серия обновляется в
              полночь по Москве.
            </p>
            <button disabled={claimed} onClick={() => cmd("claim")}>
              {claimed ? "Выполнено" : "Забрать " + rewards[i] + " OC"}
            </button>
          </section>
        ) : (
          <section className="flat-list">
            <h2>Топ · Друзья</h2>
            {data.top.length ? (
              data.top.map((x) => (
                <p key={x.id}>
                  <b style={{ color: users[x.id].color }}>{users[x.id].name}</b>{" "}
                  · {x.total}
                </p>
              ))
            ) : (
              <p>Пока нет взаимных друзей</p>
            )}
          </section>
        )}
      </main>
    </>
  );
}
function App({ startup }: { startup: Startup }) {
  const [token, T] = useState(startup.token),
    [data, D] = useState<State | null>(null),
    [error, E] = useState(""),
    [live, L] = useState(false);
  const socket = useRef<Socket | null>(null);
  const prepared = useRef(false);
  useEffect(() => {
    if (prepared.current || (token && !data)) return;
    prepared.current = true;
    startup.ready();
  }, [token, data]);
  function clear() {
    localStorage.removeItem("netToken");
    T("");
    D(null);
    L(false);
  }
  useEffect(() => {
    if (!token) return;
    const c = io({ auth: { token } });
    socket.current = c;
    c.on("connect", () => startup.progress(35));
    c.on("admin.role.updated", (role) => {
      if (!role) D((old) => (old ? { ...old, admin: null } : old));
    });
    c.on("state", (s: State) => {
      if (!prepared.current) {
        if (!s?.users?.[s.me?.id]) return startup.fail();
        face(s.users[s.me.id]);
        startup.progress(50);
        if (
          !Number.isSafeInteger(s.me.balance) ||
          !Array.isArray(s.ledger) ||
          !s.rewards?.length
        )
          return startup.fail();
        startup.progress(60);
        if (
          !Array.isArray(s.messages) ||
          !Array.isArray(s.alerts) ||
          !Array.isArray(s.friends)
        )
          return startup.fail();
        startup.progress(70);
        if (!Array.isArray(s.waiting) || (s.room && !games[s.room.kind]))
          return startup.fail();
        startup.progress(85);
        if (!Array.isArray(s.present) || !Number.isFinite(s.now))
          return startup.fail();
      }
      D(s);
      L(true);
    });
    c.on("disconnect", (reason) => {
      L(false);
      if (reason === "io server disconnect") clear();
    });
    c.on("connect_error", (e) => {
      if (e.message === "SESSION") clear();
      else if (!prepared.current) {
        c.disconnect();
        startup.fail();
      }
    });
    return () => {
      c.disconnect();
    };
  }, [token]);
  useEffect(() => {
    if (error) {
      const t = setTimeout(() => E(""), 4000);
      return () => clearTimeout(t);
    }
  }, [error]);
  const cmd: Cmd = async (type, v = {}, receive) => {
    if (!socket.current?.connected) {
      E("Нет связи с сервером");
      return false;
    }
    try {
      const ack = await socket.current
        ?.timeout(6000)
        .emitWithAck("command", { type, ...v });
      if (ack?.error) E(ack.error);
      if (ack?.ok && receive) receive(ack.rows);
      return !!ack?.ok;
    } catch {
      E("Связь прервалась. Проверьте состояние после подключения.");
      return false;
    }
  };
  return (
    <>
      {!token ? (
        <Login appId={startup.appId} />
      ) : data?.restrictions.some((p) => p.kind === "ban") ? (
        <div className="gate">
          <section>
            <h2>Аккаунт заблокирован</h2>
            <Restrictions data={data} cmd={cmd} />
          </section>
        </div>
      ) : data ? (
        <World
          live={live}
          data={data}
          cmd={cmd}
          logout={() => {
            socket.current?.emit("command", { type: "logout" });
          }}
        />
      ) : (
        <div className="gate">Подключение к серверу…</div>
      )}
      {(error || (token && !live)) && (
        <div className="net-alert">
          {error || "Восстанавливаем соединение…"}
        </div>
      )}
    </>
  );
}
export function mount(startup: Startup) {
  createRoot(document.getElementById("root")!).render(
    <App startup={startup} />,
  );
}

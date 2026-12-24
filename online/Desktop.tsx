import {
  useState,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  Menu,
  Mail,
  Bell,
  LogOut,
  Settings,
  BookOpen,
  ShieldCheck,
  ChevronDown,
  Search,
  Maximize,
  Minimize,
  X,
  MessageCircle,
  Wine,
  Crosshair,
  Drama,
  PanelLeft,
  UserPlus,
  Gift,
  Flag,
  Ban,
  type LucideIcon,
} from "lucide-react";
import type { State, Cmd, Kind, Room } from "./App";
import planet from "../orbit.svg";
import "./desktop.css";

const wide = matchMedia("(min-width: 960px)");
function subscribe(cb: () => void) {
  wide.addEventListener("change", cb);
  return () => wide.removeEventListener("change", cb);
}
export function useDesktop() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.device === "desktop" && wide.matches,
  );
}
type User = State["users"][number];
type Props = {
  data: State;
  cmd: Cmd;
  page: number;
  go: (n: number) => void;
  now: number;
  logout: () => void;
  nav: readonly (readonly [number, string, LucideIcon])[];
  games: Record<Kind, string>;
  room: Room | null;
  queue: Room | null;
  confirmed: User[];
  dialogs: User[];
  wallet: ReactNode;
  face: (u: User, n?: number) => ReactNode;
  badge: (n: number) => ReactNode;
  preview: number;
  peek: (x: number) => void;
  hall: "bottle" | "mafia" | null;
  publicChat: ReactNode;
  mini: number;
  openMini: (x: number) => void;
  direct: ReactNode;
  children: ReactNode;
  settings: () => void;
  selectHall: (k: "bottle" | "mafia", query?: string) => void;
  person: (id: number, page?: number) => void;
  unseen: number;
};
const kinds = ["bottle", "arrows", "mafia"] as const;
const icons = [Wine, Crosshair, Drama];
const orbs = ["🪐", "🌌", "🟠", "🌘", "👨‍🚀", "📡", "✨", "🆘", "🌑"];
export function Desktop(p: Props) {
  const {
    data: d,
    cmd,
    page,
    go,
    room,
    queue,
    face,
    person,
    preview,
    peek,
    mini,
    openMini,
  } = p;
  const { users, me, topics, alerts, participants, present } = d;
  const id = me.id,
    u = users[id],
    playing = page === 1 && !!room,
    lobby = page === 1 && !room,
    kind = p.hall || "bottle";
  const [menu, toggle] = useState(""),
    [search, find] = useState(""),
    [filter, filterChat] = useState(""),
    [compact, collapse] = useState(false),
    [full, expand] = useState(false),
    [ignored, ignore] = useState<string[]>([]),
    [focus, quiet] = useState(false),
    [toast, notify] = useState("");
  const unread = d.messages.filter((m) => m.recipient === id && !m.seen);
  const online = p.confirmed.filter((x) => present.includes(x.id));
  const invitation = d.rooms.find(
    (x) => x.invited && !ignored.includes(x.id) && x.id !== room?.id,
  );
  const current = users[preview],
    chat = page === 13,
    dm = page === 9 || page === 6;
  const selected = d.profile?.id === preview ? d.profile : null;
  const matches = (s: string) =>
    s.toLowerCase().includes(
      search
        .trim()
        .toLowerCase()
        .replace(/^(id|№)\s*/, ""),
    );
  function clear() {
    toggle("");
    find("");
  }
  function channel(i: number) {
    clear();
    peek(0);
    cmd("topic", { topic: i });
    go(13);
  }
  function visit(x: number) {
    clear();
    if (chat || playing) peek(x);
    else person(x);
  }
  function message(x: number) {
    clear();
    if (x === id) return person(x);
    if (dm) person(x, 9);
    else openMini(x);
  }
  function showRoom(x: State["rooms"][number]) {
    clear();
    if (room) return go(1);
    if (x.kind !== "arrows")
      p.selectHall(x.kind, "№" + String(x.number).padStart(4, "0"));
  }
  function game(k: Kind) {
    clear();
    if (room) return go(1);
    if (k === "arrows") {
      go(1);
      if (queue) cmd("leave", { queueId: queue.id });
      else cmd("join", { kind: k });
      return;
    }
    p.selectHall(k);
  }
  useEffect(() => {
    if (lobby && !queue) cmd("topic", { topic: kind === "mafia" ? 8 : 0 });
  }, [lobby, kind, !!queue]);
  useEffect(() => {
    clear();
    if (!playing) expand(false);
    filterChat("");
    if (dm) openMini(0);
  }, [page, playing]);
  useEffect(() => {
    if (mini && unread.some((x) => x.sender === mini))
      cmd("read", { to: mini });
  }, [mini, unread.length]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        if (menu) clear();
        else if (mini) openMini(0);
        else if (full) expand(false);
        else peek(0);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => notify(""), 3400);
    return () => clearTimeout(t);
  }, [toast]);
  const last = alerts[0];
  const [seen, remember] = useState(last?.id);
  useEffect(() => {
    if (last && last.id !== seen) {
      remember(last.id);
      if (!focus && !last.seen) notify(last.body);
    }
  }, [last?.id, focus]);
  const personRow = (x: User, dialog = false) => (
    <div className="pc-person" key={x.id}>
      <button onClick={() => (dialog ? message(x.id) : visit(x.id))}>
        {face(x, 44)}
        <span>
          <b style={{ color: x.color }}>{x.name}</b>
          <small>
            {dialog
              ? d.messages
                  .filter(
                    (m) =>
                      (m.sender === id && m.recipient === x.id) ||
                      (m.sender === x.id && m.recipient === id),
                  )
                  .at(-1)?.body
              : participants.some((list) => list.includes(x.id))
                ? "В чате «" +
                  topics[
                    participants.findIndex((list) => list.includes(x.id))
                  ] +
                  "»"
                : present.includes(x.id)
                  ? "В сети"
                  : "ID " + x.id}
          </small>
        </span>
      </button>
      {dialog
        ? p.badge(unread.filter((m) => m.sender === x.id).length)
        : x.id !== id && (
            <button title="Написать" onClick={() => message(x.id)}>
              <MessageCircle />
            </button>
          )}
    </div>
  );
  useEffect(() => {
    if (!full) return;
    const onChange = () => {
      if (!document.fullscreenElement) expand(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, [full]);
  const active = chat || dm || page === 0 || lobby || page === 2;
  const clock = room && Math.max(0, Math.ceil((room.until - p.now) / 1000));
  return (
    <div
      className={
        "pc " +
        (compact || playing || chat || dm || page === 14 ? "slim " : "") +
        (full && playing ? "full " : "") +
        (active ? "split " : "") +
        (chat || dm ? "messenger " : "") +
        (playing ? "playing " : "")
      }
      data-page={page}
      onClick={() => {
        if (menu) clear();
      }}
    >
      <div className="pc-top" onClick={(e) => e.stopPropagation()}>
        <button title="Свернуть меню" onClick={() => collapse(!compact)}>
          <Menu />
        </button>
        <button
          className="pc-brand"
          onClick={() => {
            clear();
            go(0);
          }}
        >
          <img src={planet} />
          ОРБИТА
        </button>
        <div className="pc-search">
          <Search />
          <input
            placeholder="Найти человека, чат или комнату"
            value={search}
            onKeyDown={(e) => {
              if (e.key === "Enter")
                e.currentTarget.parentElement
                  ?.querySelector<HTMLButtonElement>(".pc-popup button")
                  ?.click();
            }}
            onFocus={() => toggle("find")}
            onChange={(e) => {
              find(e.target.value);
              toggle("find");
            }}
          />
          {menu === "find" && search.trim() && (
            <div className="pc-popup">
              <b>Результаты поиска</b>
              {topics.map(
                (t, i) =>
                  matches(t) && (
                    <button key={t} onClick={() => channel(i)}>
                      {orbs[i]} Чат «{t}»
                    </button>
                  ),
              )}
              {d.rooms
                .filter(
                  (x) =>
                    x.kind !== "arrows" &&
                    matches(x.title + " " + String(x.number).padStart(4, "0")),
                )
                .slice(0, 8)
                .map((x) => (
                  <button key={x.id} onClick={() => showRoom(x)}>
                    {p.games[x.kind]} №{x.number} · {x.title}
                  </button>
                ))}
              {Object.values(users)
                .filter(
                  (x) =>
                    matches(x.name) ||
                    String(x.id) === search.trim().replace(/^id\s*/i, ""),
                )
                .slice(0, 20)
                .map((x) => personRow(x))}
            </div>
          )}
        </div>
        {p.wallet}
        <button
          title="Личные сообщения"
          onClick={() => toggle(menu === "mail" ? "" : "mail")}
        >
          <Mail />
          {p.badge(new Set(unread.map((m) => m.sender)).size)}
        </button>
        <button
          title="Уведомления"
          onClick={() => toggle(menu === "alerts" ? "" : "alerts")}
        >
          <Bell />
          {p.badge(alerts.filter((x) => !x.seen).length)}
        </button>
        <button
          className="pc-account"
          onClick={() => toggle(menu === "user" ? "" : "user")}
        >
          {face(u, 40)}
          <b>{u.name}</b>
          <ChevronDown />
        </button>
        {menu === "mail" && (
          <div className="pc-popup">
            <h3>Личные сообщения</h3>
            {p.dialogs.length
              ? p.dialogs.map((x) => personRow(x, true))
              : "Нет сообщений"}
            <button onClick={() => go(6)}>Все диалоги</button>
          </div>
        )}
        {menu === "alerts" && (
          <div className="pc-popup">
            <h3>Уведомления</h3>
            {alerts.slice(0, 6).map((a) => (
              <button key={a.id} onClick={() => cmd("seen", { id: a.id })}>
                {!a.seen && "● "}
                {a.body}
              </button>
            ))}
            <button onClick={() => go(5)}>Все уведомления</button>
          </div>
        )}
        {menu === "user" && (
          <div className="pc-popup">
            <button
              onClick={() => {
                clear();
                go(3);
              }}
            >
              Профиль
            </button>
            <button
              onClick={() => {
                clear();
                p.settings();
              }}
            >
              Настройки
            </button>
            <button onClick={() => quiet(!focus)}>
              {focus ? "Включить уведомления" : "Режим концентрации"}
            </button>
            <button onClick={p.logout}>Выйти</button>
          </div>
        )}
      </div>
      <div className="pc-nav">
        {p.nav.map(([n, label, Icon]) => (
          <button
            key={n}
            title={label}
            aria-current={
              page === n || (n === 3 && page === 8) ? "page" : undefined
            }
            onClick={() => {
              clear();
              n === 1 && queue ? game("arrows") : go(n);
            }}
          >
            <Icon />
            <span>{n === 1 && queue ? "Отменить поиск" : label}</span>
            {n === 13 && p.badge(p.unseen)}
          </button>
        ))}
        {d.admin && (
          <button
            title="Административная панель"
            aria-current={page === 14 ? "page" : undefined}
            onClick={() => go(14)}
          >
            <ShieldCheck />
            <span>Управление</span>
          </button>
        )}
        {!room && (
          <div className="pc-quick">
            <hr />
            Быстрый вход
            {kinds.map((k, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={k}
                  disabled={!!queue && k !== "arrows"}
                  onClick={() => game(k)}
                >
                  <Icon />
                  {p.games[k]}
                </button>
              );
            })}
          </div>
        )}
        <div style={{ flex: 1 }} />
        {playing && (
          <button
            title="На весь экран"
            onClick={() => {
              expand(true);
              if (document.fullscreenEnabled && !document.fullscreenElement)
                void document.documentElement
                  .requestFullscreen()
                  .catch(() => {});
            }}
          >
            <Maximize />
          </button>
        )}
        <button title="Правила" onClick={() => go(7)}>
          <BookOpen />
          <span>Правила</span>
        </button>
        <button title="Настройки" onClick={p.settings}>
          <Settings />
          <span>Настройки</span>
        </button>
        <button title="Выйти" onClick={p.logout}>
          <LogOut />
          <span>Выйти</span>
        </button>
      </div>
      {full && playing && (
        <button
          className="pc-exit"
          title="Свернуть"
          onClick={() => expand(false)}
        >
          <Minimize />
        </button>
      )}
      {(chat || dm) && (
        <div className="pc-box pc-channels">
          <h2>{chat ? "Чаты" : "Сообщения"}</h2>
          <input
            value={filter}
            placeholder="Поиск"
            onChange={(e) => filterChat(e.target.value)}
          />
          {chat
            ? topics.map(
                (t, i) =>
                  t.toLowerCase().includes(filter.toLowerCase()) && (
                    <button
                      key={i}
                      aria-current={i === d.topic ? "page" : undefined}
                      onClick={() => channel(i)}
                    >
                      <i>{orbs[i]}</i>
                      {t}
                      {p.badge(
                        d.unreadTopics.find((x) => x.topic === i)?.total || 0,
                      )}
                    </button>
                  ),
              )
            : p.dialogs
                .filter((x) =>
                  x.name.toLowerCase().includes(filter.toLowerCase()),
                )
                .map((x) => personRow(x, true))}
        </div>
      )}
      <div className="pc-center">
        {room && !playing && (
          <button className="pc-return" onClick={() => go(1)}>
            {p.games[room.kind]} · №{room.meta.number}{" "}
            {clock ? " · " + clock + " с" : ""} · Вернуться в игру
          </button>
        )}
        {lobby && (
          <div className="pc-games">
            {kinds.map((k) => (
              <button
                key={k}
                className={k}
                disabled={!!queue && k !== "arrows"}
                aria-current={queue ? k === "arrows" : kind === k}
                onClick={() => game(k)}
              >
                {queue && k === "arrows" ? "Отменить поиск" : p.games[k]}
              </button>
            ))}
          </div>
        )}
        {queue && lobby && (
          <div className="pc-queue">
            <span className="queue-spinner" /> Поиск игры ·{" "}
            {queue.players.length}/10{" "}
            {queue.previous && (
              <button
                onClick={() =>
                  cmd("reviewArrows", { room: queue.id, review: true })
                }
              >
                Результаты прошлого раунда
              </button>
            )}
          </div>
        )}
        {p.children}
        {lobby && (
          <div className="pc-practice">
            {kinds.map((k) => (
              <button
                key={k}
                disabled={!!queue}
                onClick={() => cmd("practice", { kind: k })}
              >
                {p.games[k]} с ботами
              </button>
            ))}
          </div>
        )}
      </div>
      {active && !dm && (
        <div className="pc-side" key={page}>
          {lobby ? (
            p.publicChat
          ) : chat ? (
            <div className="pc-box">
              {current ? (
                <>
                  <button style={{ float: "right" }} onClick={() => peek(0)}>
                    <X />
                  </button>
                  <h2>Участник чата</h2>
                  <div className="pc-user">
                    {face(current, 104)}
                    <h2 style={{ color: current.color }}>{current.name}</h2>
                    {[selected?.age, current.city, "ID " + preview]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  {preview !== id && (
                    <button className="pc-cta" onClick={() => message(preview)}>
                      <MessageCircle />
                      Написать
                    </button>
                  )}
                  <button onClick={() => person(preview)}>
                    Открыть профиль
                  </button>
                  {preview !== id && (
                    <>
                      {!p.confirmed.some((x) => x.id === preview) && (
                        <button onClick={() => cmd("friend", { to: preview })}>
                          <UserPlus />В друзья
                        </button>
                      )}
                      <button onClick={() => person(preview, 10)}>
                        <Gift />
                        Отправить подарок
                      </button>
                      <button
                        onClick={async () => {
                          const comment = prompt("Причина жалобы");
                          if (
                            comment?.trim() &&
                            (await cmd("social", {
                              action: "report",
                              to: preview,
                              reason: "Нарушение в профиле",
                              comment,
                            }))
                          )
                            notify("Жалоба отправлена");
                        }}
                      >
                        <Flag />
                        Пожаловаться
                      </button>
                      <button
                        onClick={() => {
                          if (confirm("Добавить в чёрный список?"))
                            cmd("social", { action: "block", to: preview });
                        }}
                      >
                        <Ban />В чёрный список
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <h2>Участники чата</h2>
                  {participants[d.topic]?.map(
                    (x) => users[x] && personRow(users[x]),
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              <div className="pc-box">
                <h2>
                  <i className="pc-dot" /> Друзья в сети
                </h2>
                {online.length ? (
                  online.map((x) => personRow(x))
                ) : (
                  <p>Нет друзей в сети</p>
                )}
                <button className="pc-cta" onClick={() => go(2)}>
                  Все друзья
                </button>
              </div>
              {invitation && (
                <div className="pc-box">
                  <h2>Приглашение</h2>
                  <h3>
                    {p.games[invitation.kind]} №{invitation.number}
                  </h3>
                  <p>
                    {invitation.title} · {invitation.count} из{" "}
                    {invitation.capacity}
                  </p>
                  <button
                    className="pc-cta"
                    onClick={() => showRoom(invitation)}
                  >
                    Посмотреть комнату
                  </button>
                  <button onClick={() => ignore([...ignored, invitation.id])}>
                    Скрыть
                  </button>
                </div>
              )}
              {!invitation && (
                <div className="pc-box">
                  <h2>Чаты</h2>
                  {topics.map((t, i) => (
                    <button key={t} onClick={() => channel(i)}>
                      {orbs[i]} {t}
                      <small>{participants[i]?.length || 0} онлайн</small>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {!!mini && users[mini] && (
        <div className="pc-mini chat-screen">
          <div>
            <button onClick={() => person(mini)}>{users[mini].name}</button>
            <button title="Развернуть" onClick={() => person(mini, 9)}>
              <PanelLeft />
            </button>
            <button title="Закрыть" onClick={() => openMini(0)}>
              <X />
            </button>
          </div>
          {p.direct}
        </div>
      )}
      {toast && <div className="pc-toast">{toast}</div>}
    </div>
  );
}

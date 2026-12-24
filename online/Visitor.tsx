import { AvatarGallery } from "./AvatarGallery";
import { Owner, ownerSections, coverStyle, type Personal } from "./Owner";
import { useState, useRef, useEffect } from "react";
import { EllipsisVertical, MessageCircle, UserPlus, Heart } from "lucide-react";
import type { State, Cmd } from "./App";
import { roles } from "./Admin";
import "./visitor.css";

type Relation = {
  started: number | null;
  status: string;
  proposer: number | null;
  proposal: string | null;
};
export type VisitorData = Personal & {
  id: number;
  age: number | null;
  last: number | null;
  topic?: number;
  liked: boolean;
  likesMe: boolean;
  restricted: boolean;
  blocked: boolean;
  stats: (number | string)[];
  partners: { id: number; status: string; started: number }[];
  relation?: Relation;
};
export type Props = {
  initialSettings?: boolean;
  logout?: () => void;
  data: State;
  who: number;
  go: (n: number) => void;
  open: (id: number) => void;
  cmd: Cmd;
  face: (u: State["users"][number], size: number) => React.ReactNode;
};
const labels = [
  "🍾 Сыграно",
  "Поцеловал",
  "Поцеловали",
  "Взаимно",
  "💘 Сыграно",
  "Взаимно",
  "Получено",
  "Отправлено",
  "Симпатия",
  "🎭 Сыграно",
  "За мирных",
  "За мафию",
  "Лайки",
  "🎁 Отправлено",
  "🎁 Получено",
  "Опыт",
  "Онлайн",
  "Пригл.",
];
const plural = (n: number, forms: string[]) =>
  n +
  " " +
  forms[
    new Intl.PluralRules("ru").select(n) === "one"
      ? 0
      : new Intl.PluralRules("ru").select(n) === "few"
        ? 1
        : 2
  ];
export function Visitor({
  initialSettings = false,
  data,
  who,
  go,
  open,
  cmd,
  face,
  logout,
}: Props) {
  const [section, S] = useState(initialSettings ? 2 : 0);
  const desktop = document.documentElement.dataset.layout === "desktop";
  const u = data.users[who],
    me = data.me.id,
    p = data.profile,
    online = data.present.includes(who);
  const dialog = useRef<HTMLDialogElement>(null),
    [mode, M] = useState(""),
    [notice, N] = useState(""),
    [amount, A] = useState(""),
    [comment, C] = useState(""),
    [reason, R] = useState("Нарушение в профиле"),
    [busy, B] = useState(false);
  const key = useRef("");
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => N(""), 2300);
    return () => clearTimeout(t);
  }, [notice]);
  if (!p || p.id !== who)
    return <div className="list-empty">Загрузка профиля…</div>;
  const mine = who === me,
    photos = p.pics.filter((x) => x.slot),
    banner = p.pics.find((x) => !x.slot);
  if (mine && section)
    return (
      <Owner
        {...{ data, who, go, open, cmd, face, logout, section, p }}
        back={() => {
          document.querySelector("#root>main")?.scrollTo(0, 0);
          S(0);
        }}
      />
    );
  const own = data.friends.some((x) => x.sender === me && x.recipient === who),
    incoming = data.friends.some((x) => x.sender === who && x.recipient === me);
  const rel = p.relation;
  const show = (screen: string) => {
    N("");
    M(screen);
    if (screen === "transfer") key.current = crypto.randomUUID();
    dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();
  async function act(action: string, extra: Record<string, unknown> = {}) {
    if (busy) return;
    B(true);
    const ok = await cmd(
      ["friend", "remove"].includes(action) ? action : "social",
      { to: who, action, ...extra },
    );
    B(false);
    if (ok) {
      close();
      N(
        (
          {
            transfer: "Коины переданы",
            report: "Жалоба отправлена",
            propose: "Предложение отправлено",
            upgrade: "Предложение отправлено",
            accept: "Предложение принято",
            end: "Отношения завершены",
          } as Record<string, string>
        )[action] || "",
      );
    } else N("Не удалось выполнить действие");
  }
  const avatar = (id: number, n: number) => (
    <Photo
      url={data.users[id].photo}
      fallback={face(data.users[id], n)}
      size={n}
    />
  );
  const relationships = (
    <>
      {" "}
      {desktop && u.bio && (
        <div className="pc-about">
          <strong>О себе</strong> · {u.bio}
        </div>
      )}
      {p.partners.map((x) => {
        const partner = data.users[x.id],
          days = Math.max(1, Math.floor((data.now - x.started) / 86400000) + 1);
        return (
          partner && (
            <button key={x.id} className="partner" onClick={() => open(x.id)}>
              {avatar(x.id, 42)}
              <span style={{ color: partner.color || "#e3e2f2" }}>
                {partner.name}
                <small>
                  {x.status} · {plural(days, ["день", "дня", "дней"])}
                </small>
              </span>
            </button>
          )
        );
      })}
    </>
  );
  const social = desktop ? (
    u.bio || p.partners.length ? (
      <div className="pc-relations">
        {p.partners.length > 0 && <h3>Отношения</h3>}
        {relationships}
      </div>
    ) : null
  ) : (
    relationships
  );
  return (
    <div className="visitor">
      <div className="visitor-sky" style={coverStyle(p.cover, banner)}>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(String(who));
              N("ID скопирован");
            } catch {
              N("Не удалось скопировать ID");
            }
          }}
        >
          ID: {who}
        </button>
        {u.rank && (
          <strong className={"level" + u.rank}>
            {roles[u.rank]} #{u.staffNumber}
          </strong>
        )}
        <button aria-label="Действия с профилем" onClick={() => show("menu")}>
          <EllipsisVertical />
        </button>
      </div>
      <AvatarGallery
        sources={photos.map((x) => "/api/photo/" + x.pic)}
        fallback={avatar(who, 720)}
      >
        {avatar(who, 116)}
        {online && <i />}
      </AvatarGallery>
      <h2 style={{ color: u.color || "#e3e2f2" }}>{u.name}</h2>
      {(p.age || u.city) && (
        <div>
          {[p.age ? plural(p.age, ["год", "года", "лет"]) : "", u.city]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
      {!data.hidden?.includes(who) && (
        <small className={online ? "here" : ""}>
          {online
            ? "В сети"
            : p.last
              ? "Последний визит · " +
                new Date(p.last).toLocaleString("ru", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "Не в сети"}
        </small>
      )}
      {!mine && (
        <div className="visitor-actions">
          <button disabled={p.restricted} onClick={() => go(9)}>
            <MessageCircle />
            Написать
          </button>
          <button
            disabled={busy || (p.restricted && !own)}
            onClick={() => act(own ? "remove" : "friend")}
          >
            <UserPlus />
            {own ? "Убрать из друзей" : "В друзья"}
            {incoming && <small>{own ? "Взаимно" : "Добавил вас"}</small>}
          </button>
          <button
            disabled={busy || (p.restricted && !p.liked)}
            onClick={() => act(p.liked ? "unlike" : "like")}
          >
            <Heart fill={p.liked ? "currentColor" : "none"} />
            {p.liked ? "Дизлайк" : "Лайк"}
            {p.likesMe && <small>{p.liked ? "Взаимно" : "Лайкнул вас"}</small>}
          </button>
        </div>
      )}
      {desktop && mine && (
        <div className="visitor-actions">
          {ownerSections.map((label, i) => (
            <button key={i} onClick={() => S(i + 1)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {desktop && photos.length > 0 && (
        <div className="pc-photos">
          {photos.map((photo, i) => (
            <AvatarGallery
              key={photo.pic}
              sources={[...photos.slice(i), ...photos.slice(0, i)].map(
                (x) => "/api/photo/" + x.pic,
              )}
              fallback={avatar(who, 720)}
            >
              <img src={"/api/photo/" + photo.pic} alt={u.name} />
            </AvatarGallery>
          ))}
        </div>
      )}
      {social}{" "}
      <div className="visitor-grid">
        {desktop && <h2>Статистика</h2>}
        {labels.map((label, i) => (
          <div key={i}>
            <small>{label}</small>
            <b>{p.stats[i]}</b>
          </div>
        ))}
      </div>
      {notice && (
        <span className="visitor-note" role="status">
          {notice}
        </span>
      )}
      <dialog
        ref={dialog}
        className="visitor-dialog"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <article>
          {mode === "menu" && mine ? (
            ownerSections.map((title, i) => (
              <button
                key={title}
                onClick={() => {
                  close();
                  S(i + 1);
                  document.querySelector("#root>main")?.scrollTo(0, 0);
                }}
              >
                {title}
              </button>
            ))
          ) : mode === "menu" ? (
            <>
              <b>{u.name}</b>
              {!p.restricted && (
                <>
                  {rel?.proposer ? (
                    <>
                      <p>
                        {rel.proposer === me
                          ? "Ваше предложение"
                          : "Предложение"}{" "}
                        · {rel.proposal}
                      </p>
                      {rel.proposer !== me && (
                        <button onClick={() => act("accept")}>Принять</button>
                      )}
                      <button onClick={() => act("decline")}>
                        {rel.proposer === me
                          ? "Отменить предложение"
                          : "Отклонить"}
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => show("propose")}>
                        {rel?.started
                          ? "Изменить отношения"
                          : "Добавить в отношения"}
                      </button>
                      {rel?.started && (
                        <button onClick={() => show("upgrade")}>
                          Повысить уровень отношений
                        </button>
                      )}
                    </>
                  )}
                  <button onClick={() => show("transfer")}>
                    Передать коины
                  </button>
                  <button
                    onClick={() => {
                      close();
                      go(10);
                    }}
                  >
                    Отправить подарок
                  </button>
                  {p.topic != null && data.topics[p.topic] && (
                    <button
                      onClick={async () => {
                        if (await cmd("topic", { topic: p.topic })) go(13);
                      }}
                    >
                      Перейти в чат «{data.topics[p.topic]}»
                    </button>
                  )}
                </>
              )}
              {rel?.started && (
                <button onClick={() => show("end")}>Убрать отношения</button>
              )}
              <button onClick={() => show("report")}>Пожаловаться</button>
              <button onClick={() => act(p.blocked ? "unblock" : "block")}>
                {p.blocked
                  ? "Вынести из чёрного списка"
                  : "Добавить в чёрный список"}
              </button>
            </>
          ) : mode === "transfer" ? (
            <>
              <b>Передача коинов</b>
              <p>Получатель · {u.name}</p>
              <p>Доступно {data.me.balance} OC</p>
              <input
                inputMode="numeric"
                placeholder="Количество коинов"
                value={amount}
                onChange={(e) => A(e.target.value)}
              />
              <button
                className="primary"
                disabled={
                  busy ||
                  !/^\d+$/.test(amount) ||
                  +amount < 1 ||
                  +amount > data.me.balance
                }
                onClick={() =>
                  act("transfer", { amount: +amount, key: key.current })
                }
              >
                Передать
              </button>
            </>
          ) : mode === "report" ? (
            <>
              <b>Жалоба на профиль</b>
              <select value={reason} onChange={(e) => R(e.target.value)}>
                {[
                  "Нарушение в профиле",
                  "Флуд",
                  "Неадекватное поведение",
                  "Реклама",
                  "Интим",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <textarea
                value={comment}
                placeholder="Комментарий (необязательно)"
                maxLength={300}
                onChange={(e) => C(e.target.value)}
              />
              <button onClick={() => act("report", { reason, comment })}>
                Отправить жалобу
              </button>
            </>
          ) : mode === "propose" ? (
            <>
              <b>Предложить отношения</b>
              {["Влюблённые", "Встречаются", "Супруги"]
                .filter((x) => x !== rel?.status)
                .map((x) => (
                  <button key={x} onClick={() => act("propose", { status: x })}>
                    {x}
                  </button>
                ))}
            </>
          ) : mode === "upgrade" ? (
            <>
              <p>Предложить повышение уровня без списания коинов?</p>
              <button onClick={() => act("upgrade")}>Предложить</button>
            </>
          ) : (
            <>
              <p>Завершить отношения с {u.name}?</p>
              <button onClick={() => act("end")}>Завершить отношения</button>
            </>
          )}
          {notice && <p role="alert">{notice}</p>}
          <button onClick={() => (mode === "menu" ? close() : show("menu"))}>
            {mode === "menu" ? "Закрыть" : "Отмена"}
          </button>
        </article>
      </dialog>
    </div>
  );
}
function Photo({
  url,
  fallback,
  size,
}: {
  url?: string;
  fallback: React.ReactNode;
  size: number;
}) {
  const [failed, F] = useState(false);
  return url && !failed ? (
    <img
      className="avatar"
      referrerPolicy="no-referrer"
      alt=""
      width={size}
      height={size}
      src={url}
      onError={() => F(true)}
    />
  ) : (
    fallback
  );
}

import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  Bell,
  MessageSquareText,
  House,
  Users,
  Gamepad2,
  UserRound,
  Plus,
  ChevronRight,
  ChevronLeft,
  CalendarCheck,
  CalendarDays,
  Megaphone,
  ChartColumn,
  Radio,
  UserPlus,
  Clock3,
  BookOpen,
  Check,
  CircleCheck,
  ArrowLeft,
  Mail,
} from "lucide-react";
import type { initial } from "./main";
import planet from "./orbit.svg";
import coin from "@lobehub/fluent-emoji-3d/assets/1fa99.webp";
import box from "@lobehub/fluent-emoji-3d/assets/1f381.webp";
import books from "@lobehub/fluent-emoji-3d/assets/1f4da.webp";
import trophy from "@lobehub/fluent-emoji-3d/assets/1f3c6.webp";
import target from "@lobehub/fluent-emoji-3d/assets/1f3af.webp";
import snow from "@lobehub/fluent-emoji-3d/assets/2744-fe0f.webp";
import "./mobile.css";
type S = typeof initial;
type Props = {
  s: S;
  patch: (p: Partial<S>) => void;
  go: (p: number) => void;
  page: number;
  avatar: (i: number, n?: number) => ReactNode;
  names: string[];
  talk: (id: number) => void;
  open: (id: number) => void;
  show: (v: string) => void;
  money: (n: number, label: string) => void;
  claim: () => void;
};
export const rewards = [25, 50, 100, 125, 150, 200, 500];
const day = 86400000;
export const moscow = (t: number) => Math.floor((t + 10800000) / day);
export const rewardIndex = (s: S, d: number) =>
  Number(s.day) === d
    ? s.streak - 1
    : Number(s.day) === d - 1
      ? s.streak % 7
      : 0;
const format = (n: number) => n.toLocaleString("ru-RU");
const pad = (n: number) => String(n).padStart(2, "0");
const badge = (n: number) =>
  n > 0 ? <b className="oc-badge">{n > 99 ? "99+" : n}</b> : null;
const when = (t: number) =>
  new Date(t).toLocaleString("ru", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const pages = [0, 2, 8, 4],
  icons = [House, Gamepad2, Users, UserRound];
const notices = [
  {
    title: "Новая заявка в друзья",
    text: "Юля хочет добавить вас в друзья",
    link: 8,
  },
  { title: "Новые игры", text: "Сыграйте в «Мафию» или «Стрелы»", link: 2 },
  { title: "Взаимные симпатии", text: "Посмотрите, кто выбрал вас", link: 1 },
];
export function MobileBars({ s, page, go }: Props) {
  const unread = Object.entries(s.unread).filter(
    ([id, n]) => n > 0 && !s.blocked.includes(+id),
  ).length;
  return (
    <>
      <header className="oc-head">
        <button className="oc-brand" onClick={() => go(0)}>
          <img src={planet} alt="" />
          ОРБИТА
        </button>
        <button aria-label="Уведомления" onClick={() => go(9)}>
          <Bell />
          {badge(notices.filter((_, i) => !s.seen.includes(i)).length)}
        </button>
        <button aria-label="Личные сообщения" onClick={() => go(10)}>
          <MessageSquareText />
          {badge(unread)}
        </button>
      </header>
      <nav className="oc-nav">
        {pages.map((v, i) => {
          const Icon = icons[i],
            active =
              page === v ||
              (v === 0 && [6, 11, 12, 13, 14, 15, 16].includes(page)) ||
              (v === 4 && [5, 7].includes(page)) ||
              (v === 8 && page === 1);
          return (
            <button
              key={v}
              aria-current={active ? "page" : undefined}
              onClick={() => go(v)}
            >
              <Icon />
              {["Главная", "Игры", "Друзья", "Профиль"][i]}
            </button>
          );
        })}
      </nav>
    </>
  );
}
const news = [
  {
    category: "Новости и обновления",
    title: "Новый сезон Орбиты",
    short: "Играйте, знакомьтесь и собирайте ежедневные награды.",
    body: "Теперь на главной есть календарь на семь дней. Заходите каждый день и забирайте OC до полуночи по Москве.",
    img: planet,
    action: 11,
    label: "К миссиям",
  },
  {
    category: "Игровая вселенная",
    title: "Город засыпает",
    short: "Найдите мафию за круглым столом.",
    body: "Присоединитесь к быстрой игре или посмотрите партию в режиме наблюдателя. В комнате от 6 до 12 участников.",
    img: trophy,
    action: 2,
    label: "Открыть игры",
  },
  {
    category: "Новая коллекция",
    title: "Рамки профиля",
    short: "Примерьте «Сакуру» или «Галактику».",
    body: "Выберите рамку в магазине. Приобретённые рамки сохраняются в инвентаре.",
    img: box,
    action: 5,
    label: "В магазин",
  },
];
function News({ go, s }: Props) {
  const [i, I] = useState(0),
    pause = useRef(0),
    x = useRef(0),
    swiped = useRef(false);
  const slide = news[i];
  const change = (to: number) => {
    pause.current = Date.now() + 10000;
    I((to + news.length) % news.length);
  };
  useEffect(() => {
    if (
      news.length < 2 ||
      s.simple ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const id = setInterval(() => {
      if (Date.now() >= pause.current && !document.hidden)
        I((v) => (v + 1) % news.length);
    }, 5000);
    return () => clearInterval(id);
  }, [s.simple]);
  if (!slide) return null;
  return (
    <div
      className="oc-card oc-news"
      onTouchStart={(e) => {
        pause.current = Date.now() + 10000;
        x.current = e.touches[0].clientX;
        swiped.current = false;
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - x.current;
        if (Math.abs(dx) > 40) {
          change(i + (dx < 0 ? 1 : -1));
          swiped.current = true;
          setTimeout(() => (swiped.current = false), 300);
        }
      }}
    >
      <button
        className={"oc-copy news" + i}
        onClick={() => {
          if (!swiped.current) go(14 + i);
        }}
      >
        <span className="oc-label">
          <Megaphone size={16} />
          {slide.category}
        </span>
        <strong>{slide.title}</strong>
        <small>{slide.short}</small>
        <img key={i} src={slide.img} alt="" />
      </button>
      {news.length > 1 && (
        <div className="oc-dots">
          <button aria-label="Предыдущая новость" onClick={() => change(i - 1)}>
            <ChevronLeft />
          </button>
          {news.map((n, j) => (
            <button
              key={n.title}
              aria-label={"Новость " + (j + 1)}
              aria-pressed={j === i}
              onClick={() => change(j)}
            />
          ))}
          <button aria-label="Следующая новость" onClick={() => change(i + 1)}>
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
const rules = [
  [
    "Общие положения",
    "Демоверсия предназначена для совершеннолетних. Используйте вымышленные данные.",
  ],
  [
    "Общение",
    "Уважайте отказ собеседника. Не отправляйте спам, угрозы или оскорбления.",
  ],
  [
    "Профиль",
    "Не выдавайте себя за других. Не публикуйте личные данные и чужие фотографии без согласия.",
  ],
  [
    "Игры",
    "Не мешайте другим игрокам и не используйте ошибки приложения для получения преимущества.",
  ],
  [
    "Орбит Коины",
    "OC используются для оформления, подарков и аренды. В демоверсии у них нет денежной стоимости.",
  ],
  [
    "Нарушения",
    "Для прекращения общения откройте анкету и выберите «Заблокировать». В демоверсии блокировки действуют локально.",
  ],
];
export function MobilePage(props: Props) {
  const { s, go, avatar, claim, show, page, open, talk, names, patch, money } =
    props;
  const [now, N] = useState(Date.now),
    [tab, T] = useState(0),
    [q, Q] = useState("");
  useEffect(() => {
    const id = setInterval(() => N(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const d = moscow(now),
    claimed = Number(s.day) === d,
    index = rewardIndex(s, d),
    midnight = (d + 1) * day - 10800000;
  const start = s.epoch + 300900000,
    end = start + 3 * day,
    active = now >= start;
  const remaining = Math.max(
    0,
    Math.ceil(((active ? end : start) - now) / 1000),
  );
  const countdown = [
    Math.floor(remaining / 86400),
    Math.floor(remaining / 3600) % 24,
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ];
  const visible = (i: number) => !s.blocked.includes(i);
  const friends = s.friends.filter(visible),
    incoming = s.incoming.filter((i) => visible(i) && !friends.includes(i)),
    outgoing = s.outgoing.filter((i) => visible(i) && !friends.includes(i));
  const timeLeft = Math.ceil((midnight - now) / 1000);
  if (page === 0)
    return (
      <div className="oc-home">
        <div className="oc-account">
          <button onClick={() => go(4)}>
            {avatar(9, 46)}
            <span>
              {s.name}
              <small>Добро пожаловать в Орбиту!</small>
            </span>
          </button>
          <button
            aria-label="Пополнить баланс"
            onClick={() => show("Орбит Коины")}
          >
            <img src={coin} alt="OC" />
            {format(s.balance)}
            <Plus size={22} />
          </button>
        </div>
        {!claimed ? (
          <button className="oc-card oc-reward" onClick={claim}>
            <CalendarCheck />
            <span>
              Ежедневный бонус<small>Забрать награду</small>
            </span>
            <img src={box} alt="" />
            <b>+{rewards[index]} OC</b>
            <ChevronRight />
          </button>
        ) : (
          <div className="oc-card oc-calendar" aria-live="polite">
            <div>
              <CircleCheck color="#70D6A4" />
              <span>
                Ежедневный бонус
                <small>
                  День {index + 1} из 7 · Получено +{rewards[index]} OC
                </small>
              </span>
              <img src={box} alt="" />
            </div>
            <div className="oc-week">
              {rewards.map((n, i) => (
                <span key={i} className={i <= index ? "taken" : ""}>
                  <small>День {i + 1}</small>
                  {i <= index ? <Check size={15} /> : <img src={coin} alt="" />}
                  {n}
                </span>
              ))}
            </div>
            <div>
              <small>Завтра +{rewards[(index + 1) % 7]} OC</small>
              <small>
                Через{" "}
                {[
                  Math.floor(timeLeft / 3600),
                  Math.floor(timeLeft / 60) % 60,
                  timeLeft % 60,
                ]
                  .map(pad)
                  .join(":")}
              </small>
            </div>
          </div>
        )}
        <News {...props} />
        {now < end && (
          <button className="oc-card oc-event oc-copy" onClick={() => go(13)}>
            <span className="oc-label">
              <CalendarDays size={16} />
              {active ? "Активное событие" : "Предстоящее событие"}
            </span>
            <strong>Зимний ивент</strong>
            <small>Особые награды и новая миссия для друзей!</small>
            <img src={snow} alt="" />
            <span className="oc-clock">
              <Clock3 size={17} />
              {active ? "До конца" : "До начала"}
              {countdown.map((n, i) => (
                <b key={i}>
                  {pad(n)} {["д", "ч", "м", "с"][i]}
                </b>
              ))}
            </span>
          </button>
        )}
        <div className="oc-pair">
          {["Миссии", "Топ"].map((title, i) => (
            <button
              key={title}
              className="oc-card"
              onClick={() => go(i ? 6 : 11)}
            >
              <img src={i ? trophy : target} alt="" />
              <span>
                {title}
                <small>{i ? "Рейтинги игроков" : "Задания и награды"}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
        <button className="oc-card oc-rules" onClick={() => go(12)}>
          <BookOpen />
          <span>
            Правила Орбиты<small>Правила общения и игр</small>
          </span>
          <img src={books} alt="" />
          <ChevronRight />
        </button>
        <div className="oc-card oc-stats">
          <b>
            <ChartColumn size={19} /> Орбита в цифрах <small>Демо</small>
          </b>
          <div>
            {[Radio, Users, UserPlus].map((Icon, i) => (
              <span key={i}>
                <Icon />
                {["1 284", "24 580", d === moscow(s.epoch) ? "156" : "0"][i]}
                <small>{["Онлайн", "Пользователей", "Новых сегодня"][i]}</small>
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  const article = news[page - 14];
  const list =
    tab === 0
      ? friends
      : tab === 1
        ? [...incoming, ...outgoing]
        : names
            .map((_, i) => i)
            .filter(
              (i) =>
                ![9, 10, 11].includes(i) &&
                visible(i) &&
                names[i].toLowerCase().includes(q.toLowerCase().trim()),
            );
  const dialogs = Object.keys(s.chat)
    .map(Number)
    .filter((i) => visible(i) && i !== 10 && i !== 11)
    .sort((a, b) => (s.times[b] || 0) - (s.times[a] || 0));
  return (
    <section className="oc-page">
      <h2>
        <button aria-label="На главную" onClick={() => go(0)}>
          <ArrowLeft size={18} />
        </button>
        {(
          {
            8: "Друзья",
            9: "Уведомления",
            10: "Личные сообщения",
            11: "Миссии",
            12: "Правила Орбиты",
            13: "Зимний ивент",
          } as Record<number, string>
        )[page] || article?.title}
      </h2>
      {page === 8 ? (
        <>
          <div className="oc-tabs">
            {["Мои друзья", "Заявки", "Поиск"].map((x, i) => (
              <button
                key={i}
                className={i === tab ? "active" : ""}
                onClick={() => T(i)}
              >
                {x}
                {i === 1 && incoming.length ? " · " + incoming.length : ""}
              </button>
            ))}
          </div>
          {tab === 2 && (
            <input
              value={q}
              onChange={(e) => Q(e.target.value)}
              placeholder="Поиск по имени"
            />
          )}
          {!list.length && <p>Список пуст</p>}
          {list.map((i) => (
            <div className="oc-friend" key={i}>
              <button onClick={() => open(i)}>
                {avatar(i, 36)}
                <span>
                  {names[i]}
                  <small>
                    {incoming.includes(i)
                      ? "Входящая заявка"
                      : outgoing.includes(i)
                        ? "Заявка отправлена"
                        : "В сети"}
                  </small>
                </span>
              </button>
              {friends.includes(i) ? (
                <button
                  aria-label={"Написать " + names[i]}
                  onClick={() => talk(i)}
                >
                  <Mail size={18} />
                </button>
              ) : incoming.includes(i) ? (
                <>
                  <button
                    onClick={() =>
                      patch({
                        friends: [...friends, i],
                        incoming: incoming.filter((x) => x !== i),
                      })
                    }
                  >
                    Принять
                  </button>
                  <button
                    aria-label="Отклонить"
                    onClick={() =>
                      patch({ incoming: incoming.filter((x) => x !== i) })
                    }
                  >
                    ×
                  </button>
                </>
              ) : (
                <button
                  onClick={() =>
                    patch({
                      outgoing: outgoing.includes(i)
                        ? outgoing.filter((v) => v !== i)
                        : [...outgoing, i],
                    })
                  }
                >
                  {outgoing.includes(i) ? "Отменить" : "Добавить"}
                </button>
              )}
            </div>
          ))}
          <button className="primary" onClick={() => go(1)}>
            Знакомиться
          </button>
        </>
      ) : page === 9 ? (
        <>
          {notices.map((n, i) => (
            <button
              className="oc-item"
              key={i}
              onClick={() => {
                patch({ seen: [...new Set([...s.seen, i])] });
                go(n.link);
              }}
            >
              <span>
                {!s.seen.includes(i) && "● "}
                {n.title}
                <small>
                  {n.text} · {when(s.epoch - i * 3600000)}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
          <button onClick={() => patch({ seen: [0, 1, 2] })}>
            Отметить все прочитанными
          </button>
        </>
      ) : page === 10 ? (
        <>
          {dialogs.map((i) => (
            <button key={i} className="oc-item" onClick={() => talk(i)}>
              {avatar(i)}
              <span>
                {names[i]} · в сети<small>{s.chat[i].at(-1)}</small>
                <small>{when(s.times[i] || s.epoch)}</small>
              </span>
              {badge(s.unread[i])}
            </button>
          ))}
          {!dialogs.length && <p>Пока нет диалогов</p>}
          <button onClick={() => go(8)}>Найти собеседника</button>
        </>
      ) : page === 11 ? (
        <>
          {[
            "Заберите ежедневный бонус",
            "Отправьте сообщение другу",
            ...(active && now < end ? ["Зимний ивент · Добавьте друга"] : []),
          ].map((v, i) => {
            const done = [
                claimed,
                Object.keys(s.times).some(
                  (key) => friends.includes(+key) && s.times[+key] >= s.epoch,
                ),
                s.lastFriend >= start && s.lastFriend < end,
              ][i],
              key = i === 0 ? "daily" + d : "mission" + i,
              paid = s.missions.includes(key),
              amount = [20, 50, 100][i];
            return (
              <div key={i} className="oc-task">
                <b>{v}</b>
                <small>
                  {done || paid ? 1 : 0}/1 · +{amount} OC
                </small>
                <button
                  disabled={paid}
                  onClick={() => {
                    if (!done) return go(i === 0 ? 0 : 8);
                    money(amount, "Миссия");
                    patch({ missions: [...s.missions, key] });
                  }}
                >
                  {paid ? "Получено" : done ? "Забрать награду" : "Перейти"}
                </button>
              </div>
            );
          })}
        </>
      ) : page === 12 ? (
        rules.map(([title, body]) => (
          <div key={title}>
            <b>{title}</b>
            <p>{body}</p>
          </div>
        ))
      ) : page === 13 ? (
        <>
          <p>
            {when(start)} — {when(end)} МСК
          </p>
          <p>
            Добавьте нового друга во время события и получите 100 OC в разделе
            миссий.
          </p>
          <button onClick={() => go(11)}>Миссии</button>
        </>
      ) : (
        article && (
          <>
            <img width="85" src={article.img} />
            <p>{article.body}</p>
            <button onClick={() => go(article.action)}>{article.label}</button>
          </>
        )
      )}
    </section>
  );
}

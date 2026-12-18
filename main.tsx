import { MobileBars, MobilePage, rewards, rewardIndex, moscow } from "./Mobile";
import Mafia, { MafiaStats } from "./Mafia";
import Arrows, { ArrowStats } from "./Arrows";
import Party from "./Party";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  Heart,
  Gamepad2,
  MessagesSquare,
  UserRound,
  ShoppingBag,
  Trophy,
  Bell,
  Orbit,
  ChevronRight,
  Settings,
  X,
  Send,
  ArrowRight,
  Crown,
} from "lucide-react";
import { createAvatar } from "@dicebear/core";
import * as micah from "@dicebear/micah";
import "@fontsource-variable/manrope";
import "@fontsource-variable/unbounded";
import "./style.css";
import bottle from "@lobehub/fluent-emoji-3d/assets/1f37e.webp";
import cupid from "@lobehub/fluent-emoji-3d/assets/1f498.webp";
import mafia from "@lobehub/fluent-emoji-3d/assets/1f3ad.webp";
import dice from "@lobehub/fluent-emoji-3d/assets/1f3b2.webp";
import gift from "@lobehub/fluent-emoji-3d/assets/1f381.webp";
import hearts from "@lobehub/fluent-emoji-3d/assets/1f495.webp";
const menu = [
  "Главная",
  "Знакомства",
  "Игры",
  "Чаты",
  "Профиль",
  "Магазин",
  "Рейтинги",
  "Настройки",
];
const icons = [
  House,
  Heart,
  Gamepad2,
  MessagesSquare,
  UserRound,
  ShoppingBag,
  Trophy,
  Settings,
];
const games = ["Бутылочка", "Стрелы", "Мафия", "Фортуна"];
const art = [bottle, cupid, mafia, dice];
const names = [
  "Алина",
  "Диана",
  "Макс",
  "Вика",
  "Артём",
  "Юля",
  "Антон",
  "Катя",
  "Игорь",
  "Serega",
  "Общий чат",
  "Игровая группа",
  "Дима",
  "Лера",
  "Мария",
  "София",
  "Кира",
  "Егор",
  "Никита",
  "Олег",
  "Лев",
];
const cities = ["Москва", "Павлодар", "Алматы"];
const avatars = names.map((seed, i) =>
  createAvatar(micah, {
    seed,
    ...([0, 1, 3, 5, 7, 13, 14, 15, 16].includes(i)
      ? {
          facialHairProbability: 0,
          hair: ["pixie", "full", "turban"] as ("pixie" | "full" | "turban")[],
          earringsProbability: 95,
        }
      : {}),
    backgroundColor: [["f7b6aa", "aea7ff", "95dcff", "ef9cd4"][i % 4]],
  }).toDataUri(),
);
export const initial = {
  name: "Serega",
  city: "Павлодар",
  bio: "Люблю общение, игры и новые знакомства.",
  balance: 12450,
  day: "",
  streak: 0,
  epoch: Date.now(),
  missions: [] as string[],
  seen: [] as number[],
  lastFriend: 0,
  incoming: [5],
  outgoing: [] as number[],
  unread: { 1: 2, 2: 1 } as Record<number, number>,
  times: { 1: Date.now() - 60000, 2: Date.now() - 120000 } as Record<
    number,
    number
  >,
  log: [] as string[],
  matches: [1, 3, 5],
  friends: [0, 1, 2, 3, 4],
  blocked: [] as number[],
  items: [] as string[],
  frame: "",
  chat: {
    1: ["Привет!", "Заглянешь в игру?"],
    2: ["До встречи за столом!"],
  } as Record<number, string[]>,
  simple: false,
  links: [1, 2],
  read: false,
};
const people = names.slice(0, 9).map((_, i) => i);
const pick = (n: number) => Math.floor(Math.random() * n);
function App() {
  const [s, set] = useState<typeof initial>(() => {
    const saved = JSON.parse(localStorage.orbita || "null");
    if (!saved) return initial;
    const old = saved.epoch === undefined;
    return {
      ...initial,
      ...saved,
      ...(old ? { unread: {}, times: {} } : {}),
      ...(saved.day === new Date().toDateString()
        ? { streak: 3, day: String(moscow(Date.now())) }
        : {}),
    };
  });
  const patch = (p: Partial<typeof initial>) =>
    set((v) => {
      const times = { ...v.times };
      if (p.chat)
        for (const key of Object.keys(p.chat).map(Number))
          if (p.chat[key] !== v.chat[key]) times[key] = Date.now();
      return {
        ...v,
        ...p,
        times,
        lastFriend:
          p.friends && p.friends.some((i) => !v.friends.includes(i))
            ? Date.now()
            : v.lastFriend,
      };
    });
  const [mobile, setMobile] = useState(
    () => matchMedia("(max-width:880px)").matches,
  );
  const lastScroll = useRef(0);
  useEffect(() => {
    const media = matchMedia("(max-width:880px)");
    const notify = () => setMobile(media.matches);
    media.addEventListener("change", notify);
    return () => media.removeEventListener("change", notify);
  }, []);
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === "orbita" && e.newValue)
        set({ ...initial, ...JSON.parse(e.newValue) });
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    localStorage.orbita = JSON.stringify(s);
  }, [s]);
  const [page, P] = useState(
      sessionStorage.arrowRound || sessionStorage.midnight ? 2 : 0,
    ),
    [modal, M] = useState(""),
    [who, W] = useState(0),
    [thread, T] = useState(0),
    [idx, I] = useState(0),
    [filter, F] = useState(""),
    [game, G] = useState(
      sessionStorage.arrowRound ? 1 : sessionStorage.midnight ? 2 : -1,
    ),
    [phase, H] = useState(0),
    [result, R] = useState(""),
    [msg, B] = useState(""),
    [rank, L] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  const go = (i: number) => {
    if (game === 2 && sessionStorage.midnight) {
      const g = JSON.parse(sessionStorage.midnight).game;
      if (
        g &&
        g.me >= 0 &&
        !g.dead.includes(g.me) &&
        !["end", "count"].includes(g.phase) &&
        !confirm("Покинуть партию? Игра с ботами будет остановлена.")
      )
        return;
    }
    if (mobile && page === 0) lastScroll.current = window.scrollY;
    P(i);
    M("");
    G(-1);
    H(0);
    window.scrollTo(0, 0);
    if (mobile && i === 0 && [6, 11, 12, 13, 14, 15, 16].includes(page))
      requestAnimationFrame(() => window.scrollTo(0, lastScroll.current));
  };
  const open = (i: number) => {
    W(i);
    M("Анкета");
  };
  const talk = (i: number) => {
    T(i);
    patch({ unread: { ...s.unread, [i]: 0 } });
    B("");
    go(3);
  };
  const visible = (i: number) => !s.blocked.includes(i);
  const list = people.filter(visible);
  const friends = s.friends.filter(visible),
    matches = s.matches.filter(visible);
  const deck = list.filter(
    (i) => (!filter || cities[i % 3] === filter) && !matches.includes(i),
  );
  const person = deck[idx % deck.length];
  const today = String(moscow(Date.now()));
  const money = (n: number, label: string) =>
    patch({
      balance: s.balance + n,
      log: [label + "  " + (n > 0 ? "+" : "") + n, ...s.log],
    });
  const avatar = (i: number, size = 44) => (
    <img
      className="avatar"
      style={{
        width: size,
        height: size,
        boxShadow: i === 9 && s.frame ? "0 0 0 3px " + s.frame : "",
      }}
      src={avatars[i]}
      alt=""
    />
  );
  const row = (i: number, fn = open) => (
    <button className="row" key={i} onClick={() => fn(i)}>
      {avatar(i)}
      <span>
        {names[i]}
        <small>
          {fn === talk
            ? s.chat[i]?.at(-1) || "Начать разговор"
            : i % 2
              ? "В сети"
              : "Играет в «Мафию»"}
        </small>
      </span>
      <ChevronRight size={16} />
    </button>
  );
  const bonus = s.day === today;
  const claim = () =>
    set((v) => {
      const d = moscow(Date.now());
      if (+v.day === d || v.day === new Date().toDateString()) return v;
      const index = rewardIndex(v, d),
        amount = rewards[index];
      return {
        ...v,
        balance: v.balance + amount,
        streak: index + 1,
        day: String(d),
        log: ["Ежедневный бонус +" + amount + " OC", ...v.log],
      };
    });
  const mobileProps = {
    s,
    patch,
    page,
    go,
    avatar,
    names,
    talk,
    open,
    show: M,
    money,
    claim,
  };
  const gameCards = (
    <>
      <h2>Игровая вселенная</h2>
      <div className="cards">
        {games.map((g, i) => (
          <button
            key={g}
            onClick={() => {
              go(2);
              G(i);

              R("");
            }}
          >
            <img src={art[i]} />
            <b>{g}</b>
            <small>
              <i />
              {[248, 186, 94, 62][i]} в игре
            </small>
          </button>
        ))}
      </div>
    </>
  );
  const finish = (text: string, n = 0) => {
    R(text);
    H(3);
    if (n) money(n, games[game]);
  };
  const profile = (i: number) => (
    <center>
      {avatar(i, 126)}
      <h2>{i === 9 ? s.name : names[i] + ", " + (23 + i)}</h2>
      {i === 9 ? s.city : cities[i % 3]} ·{" "}
      {i === 9 ? "ID 100001" : "Ищу общение"}
      <p>
        {i === 9
          ? s.bio
          : [
              "Музыка • Игры • Путешествия",
              "Кино • Кофе • Прогулки",
              "Спорт • Концерты",
            ][i % 3]}
      </p>
    </center>
  );
  const room =
    game === 0 ? (
      <Party
        {...{ s, patch, money, avatar, names, profile }}
        back={() => go(2)}
      />
    ) : game === 1 ? (
      <Arrows
        {...{ s, patch, money, avatar, names, profile }}
        back={() => go(2)}
      />
    ) : game === 2 ? (
      <Mafia
        {...{ s, patch, money, avatar, names, profile }}
        back={() => go(2)}
      />
    ) : (
      game > 2 && (
        <section>
          <button onClick={() => go(2)}>← Все игры</button>
          <center>
            <img width="112" src={art[game]} />
            <h2>{games[game]}</h2>
            <p>Демораунд · соперники — боты</p>
            {phase === 3 ? (
              <>
                <h3>{result}</h3>

                <button
                  className="primary"
                  onClick={() => {
                    H(0);
                  }}
                >
                  Ещё раунд
                </button>
              </>
            ) : (
              <>
                {" "}
                <p>Угадайте число от 1 до 5 · бесплатно</p>
                {[1, 2, 3, 4, 5].map((x) => (
                  <button
                    key={x}
                    onClick={() => {
                      const y = pick(5) + 1;
                      finish(x === y ? "Угадали!" : "Выпало " + y);
                    }}
                  >
                    {x}
                  </button>
                ))}
              </>
            )}
          </center>
        </section>
      )
    );
  return (
    <div className={s.simple ? "simple" : ""}>
      {mobile ? (
        <MobileBars {...mobileProps} />
      ) : (
        <aside>
          <h2>
            <Orbit color="#b196ff" size={34} /> ОРБИТА
          </h2>
          {menu.map((title, i) => {
            const Icon = icons[i];
            return (
              <button
                key={title}
                className={page === i ? "active" : ""}
                onClick={() => go(i)}
              >
                <Icon size={21} />
                {title}
              </button>
            );
          })}
          <small>Демоверсия · 18+</small>
        </aside>
      )}
      <main>
        {!mobile && (
          <header>
            <button onClick={() => go(4)}>
              {avatar(9)}
              <span>
                {s.name}
                <small>Уровень 24 · VIP</small>
              </span>
            </button>
            <button onClick={() => M("Кошелёк")}>
              {s.balance.toLocaleString("ru")} OC
            </button>
            <button
              aria-label="Уведомления"
              onClick={() => {
                M("Уведомления");
                patch({ read: true });
              }}
            >
              <Bell size={20} />
              {!s.read && <i />}
            </button>
          </header>
        )}
        {(mobile && page === 0) || page >= 8 ? (
          <MobilePage key={page} {...mobileProps} />
        ) : page === 0 ? (
          <div className="layout">
            <div>
              <article>
                <div className="planet" />
                <img className="floating" src={hearts} />
                <label>
                  <i /> ОРБИТА · 1 248 онлайн
                </label>
                <h1>
                  Найди своё
                  <br />
                  притяжение
                </h1>
                <button className="primary" onClick={() => go(1)}>
                  Знакомиться <ArrowRight size={18} />
                </button>
              </article>
              <div className="promos">
                <button onClick={() => M("Ежедневный бонус")}>
                  <img src={gift} />
                  <span>
                    Ежедневный бонус
                    <small>
                      {bonus
                        ? "Получено сегодня"
                        : "+" + rewards[rewardIndex(s, +today)] + " OC"}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
                <button onClick={() => M("Симпатии")}>
                  <img src={hearts} />
                  <span>
                    Симпатии<small>Совпадений · {matches.length}</small>
                  </span>
                  <ChevronRight />
                </button>
              </div>
              {gameCards}
            </div>
            <section>
              <h3>Друзья онлайн · {friends.length}</h3>
              {friends.slice(0, 5).map((i) => row(i))}
              <button className="wide" onClick={() => M("Моя орбита")}>
                Все друзья
              </button>
              <hr />
              <button className="gold" onClick={() => M("ORBITA PRIME")}>
                <Crown /> ORBITA PRIME
              </button>
            </section>
          </div>
        ) : page === 1 ? (
          <section>
            <h2>Притяжение</h2>
            <select
              aria-label="Город"
              value={filter}
              onChange={(e) => {
                F(e.target.value);
                I(0);
              }}
            >
              <option value="">Все города</option>
              {cities.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <button onClick={() => M("Симпатии")}>Симпатии</button>
            {person === undefined ? (
              <p>Новых анкет нет</p>
            ) : (
              <center>
                {profile(person)}
                <button onClick={() => open(person)}>Анкета</button>
                <button onClick={() => I(idx + 1)}>Пропустить</button>
                <button
                  className="primary"
                  onClick={() => {
                    W(person);
                    patch({ matches: [...matches, person] });
                    M("Вы на одной орбите!");
                  }}
                >
                  <Heart size={17} /> Нравится
                </button>
              </center>
            )}
          </section>
        ) : page === 2 ? (
          room || (
            <>
              {mobile && <button onClick={() => go(1)}>Знакомиться</button>}
              {gameCards}
            </>
          )
        ) : page === 3 ? (
          <div className="chat">
            <section>
              {[
                10,
                11,
                ...list,
                ...Object.keys(s.chat)
                  .map(Number)
                  .filter((x) => x >= 12 && visible(x)),
              ].map((i) => row(i, talk))}
            </section>
            <section>
              {mobile && (
                <button onClick={() => go(10)}>← Личные сообщения</button>
              )}
              <h3>{names[thread]}</h3>
              <p>Демочат · сообщения видны только вам</p>
              {(s.chat[thread] || []).map((m, i) => (
                <p className="bubble" key={i}>
                  {m}
                </p>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (msg.trim()) {
                    patch({
                      chat: {
                        ...s.chat,
                        [thread]: [...(s.chat[thread] || []), msg],
                      },
                    });
                    B("");
                  }
                }}
              >
                <input
                  placeholder="Написать сообщение…"
                  value={msg}
                  onChange={(e) => B(e.target.value)}
                />
                <button className="primary" aria-label="Отправить">
                  <Send />
                </button>
              </form>
            </section>
          </div>
        ) : page === 4 ? (
          <section>
            {profile(9)}
            {mobile && (
              <center>
                <button onClick={() => M("Симпатии")}>Симпатии</button>
                <button onClick={() => M("Кошелёк")}>
                  Кошелёк · {s.balance} OC
                </button>
              </center>
            )}
            <ArrowStats />
            <MafiaStats />
            <center>
              <button className="primary" onClick={() => M("Редактор профиля")}>
                Изменить профиль
              </button>
              <button onClick={() => M("Мои связи")}>
                Мои связи · {s.links.length}/5
              </button>
              <button onClick={() => M("Моя орбита")}>Друзья</button>
              <button onClick={() => go(5)}>
                Инвентарь · {s.items.length}
              </button>
              <button onClick={() => go(6)}>Рейтинги</button>
              <button onClick={() => go(7)}>Настройки</button>
            </center>
          </section>
        ) : page === 5 ? (
          <section>
            <h2>Магазин рамок</h2>
            {["Галактика", "Сакура", "Монарх"].map((item, i) => {
              const color = ["#956aff", "#f58fc7", "#ffca57"][i],
                owned = s.items.includes(item);
              return (
                <p key={item}>
                  <button
                    style={{ border: "2px solid " + color }}
                    disabled={s.frame === color || (!owned && s.balance < 500)}
                    onClick={() => {
                      if (!owned) {
                        money(-500, item);
                        patch({ items: [...s.items, item] });
                      }
                      patch({ frame: color });
                    }}
                  >
                    {item} ·{" "}
                    {s.frame === color
                      ? "Надето"
                      : owned
                        ? "Надеть"
                        : "Купить за 500 OC"}
                  </button>
                </p>
              );
            })}
            <button onClick={() => patch({ frame: "" })}>Снять рамку</button>
          </section>
        ) : page === 6 ? (
          <section>
            <h2>Рейтинги</h2>
            {["Неделя", "Сезон"].map((n, i) => (
              <button
                key={i}
                className={rank === i ? "active" : ""}
                onClick={() => L(i)}
              >
                {n}
              </button>
            ))}
            {[...list]
              .reverse()
              .slice(rank, rank + 5)
              .map((i, k) => (
                <div key={i}>
                  {k + 1} место · {1000 * (rank + 1) - k * 84} опыта{row(i)}
                </div>
              ))}
          </section>
        ) : (
          <section>
            <h2>Настройки</h2>
            <p>
              <input
                type="checkbox"
                checked={s.simple}
                onChange={() => patch({ simple: !s.simple })}
              />{" "}
              Отключить анимации
            </p>
            {s.blocked.map((i) => (
              <button
                key={i}
                onClick={() =>
                  patch({ blocked: s.blocked.filter((x) => x !== i) })
                }
              >
                Разблокировать · {names[i]}
              </button>
            ))}
            <p />
            <button onClick={() => M("Сбросить демоданные?")}>
              Сбросить демоданные
            </button>
          </section>
        )}
        {!(mobile && page === 0) && (
          <footer>
            ОРБИТА · 18+ · Демонстрация с вымышленными участниками
          </footer>
        )}
      </main>
      <dialog ref={dialog} onCancel={() => M("")}>
        <button
          style={{ float: "right" }}
          aria-label="Закрыть"
          onClick={() => M("")}
        >
          <X size={18} />
        </button>
        <h3>{modal}</h3>
        {modal === "Анкета" ? (
          <>
            {profile(who)}
            <button className="primary" onClick={() => talk(who)}>
              Написать
            </button>
            <button
              onClick={() =>
                patch({
                  friends: friends.includes(who)
                    ? friends.filter((i) => i !== who)
                    : [...friends, who],
                })
              }
            >
              {friends.includes(who) ? "Убрать из друзей" : "Дружить"}
            </button>
            <button
              disabled={s.balance < 100}
              onClick={() => {
                money(-100, "Роза → " + names[who]);
                patch({
                  chat: {
                    ...s.chat,
                    [who]: [...(s.chat[who] || []), "🌹 Подарок"],
                  },
                });
                talk(who);
              }}
            >
              Роза · 100 OC
            </button>
            <button
              onClick={() => {
                patch({
                  blocked: [...s.blocked, who],
                  links: s.links.filter((i) => i !== who),
                });
                go(0);
              }}
            >
              Заблокировать
            </button>
          </>
        ) : modal === "Редактор профиля" ? (
          <form
            key={modal}
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              patch({
                name: String(d.get("name")).trim() || s.name,
                city: String(d.get("city")),
                bio: String(d.get("bio")),
              });
              M("");
            }}
          >
            Ник
            <input required name="name" maxLength={16} defaultValue={s.name} />
            Город
            <input name="city" maxLength={30} defaultValue={s.city} />О себе
            <textarea name="bio" maxLength={160} defaultValue={s.bio} />
            <button className="primary">Сохранить</button>
          </form>
        ) : modal === "Мои связи" ? (
          s.links.map((i) => (
            <p key={i}>
              {names[i]} · {i === 1 ? "Подруга" : "Друг"}{" "}
              <button
                onClick={() => patch({ links: s.links.filter((x) => x !== i) })}
              >
                Завершить
              </button>
            </p>
          ))
        ) : modal === "Ежедневный бонус" ? (
          <button
            className="primary"
            disabled={bonus}
            onClick={() => {
              claim();
            }}
          >
            {bonus
              ? "Сегодня уже получено"
              : "Забрать " + rewards[rewardIndex(s, +today)] + " OC"}
          </button>
        ) : modal === "Орбит Коины" ? (
          <>
            <p>Баланс · {s.balance} OC</p>
            <p>Демопополнение без оплаты</p>
            {[100, 500, 1000].map((n) => (
              <button
                key={n}
                onClick={() => {
                  money(n, "Демопополнение");
                  M("Кошелёк");
                }}
              >
                +{n} OC
              </button>
            ))}
          </>
        ) : modal === "Кошелёк" ? (
          <>
            <p>{s.balance} OC</p>
            {s.log.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
            <button onClick={() => go(5)}>Магазин</button>
          </>
        ) : modal === "Симпатии" ? (
          matches.map((i) => row(i))
        ) : modal === "Моя орбита" ? (
          friends.map((i) => row(i))
        ) : modal === "Уведомления" ? (
          <button onClick={() => M("Симпатии")}>
            Взаимные симпатии · {matches.length}
          </button>
        ) : modal === "ORBITA PRIME" ? (
          <p>
            VIP активен в демоверсии. Дополнительные слоты связей и оформление.
            Платежи отключены.
          </p>
        ) : modal === "Сбросить демоданные?" ? (
          <button
            onClick={() => {
              localStorage.removeItem("orbita");
              localStorage.removeItem("kiss");
              localStorage.removeItem("arrows");
              localStorage.removeItem("midnight");
              location.reload();
            }}
          >
            Удалить локальные изменения
          </button>
        ) : (
          <button className="primary" onClick={() => talk(who)}>
            Написать · {names[who]}
          </button>
        )}
      </dialog>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

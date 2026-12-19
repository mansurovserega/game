import { useEffect, useState, useRef } from "react";
import type { Props, VisitorData } from "./Visitor";
import "./owner.css";
type Pic = { pic: string; slot: number; crop: string };
type City = { id: number; name: string; country: string; region: string };
type Entry = { id: number; last_at?: number };
export type Personal = {
  pics: Pic[];
  cover: string | null;
  blocks: Entry[];
  interests: Entry[];
  settings: {
    messages: string;
    invites: string;
    presence: string;
    sounds: number;
  };
};
type Context = Props & { p: VisitorData; section: number; back: () => void };
export const ownerSections = [
  "Редактировать профиль",
  "Настройки",
  "Чёрный список",
  "Список влюблённых",
];
export function coverStyle(theme: string | null, banner?: Pic) {
  const image = banner
    ? "url(/api/photo/" + banner.pic + ")"
    : theme === "aurora"
      ? "linear-gradient(140deg,#142232,#14676f,#6952de)"
      : theme === "dawn"
        ? "linear-gradient(150deg,#431960,#cc5477,#ffc778)"
        : "";
  return image
    ? {
        backgroundImage: "linear-gradient(#0b082b99,transparent)," + image,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }
    : undefined;
}
const auth = () => ({ Authorization: localStorage.netToken });
function dateLabel(t: number) {
  const day = (n: number) => Math.floor((n + 10800000) / 86400000),
    diff = day(Date.now()) - day(t);
  return (
    (diff === 0 ? "Сегодня, " : diff === 1 ? "Вчера, " : "") +
    new Date(t).toLocaleString("ru", {
      timeZone: "Europe/Moscow",
      ...(diff < 2
        ? { hour: "2-digit", minute: "2-digit" }
        : { day: "numeric", month: "long", year: "numeric" }),
    })
  );
}
export function Owner(ctx: Context) {
  const { data, p, section, back, cmd, open, face, logout } = ctx;
  const dirty = useRef(false);
  function leave() {
    if (!dirty.current || confirm("Выйти без сохранения изменений?")) back();
  }
  useEffect(() => {
    function guard(e: MouseEvent) {
      if (
        dirty.current &&
        (e.target as Element).closest(".oc-nav button, .oc-head button") &&
        !confirm("Выйти без сохранения изменений?")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    function unload(e: BeforeUnloadEvent) {
      if (dirty.current) e.preventDefault();
    }
    document.addEventListener("click", guard, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("click", guard, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  const list = section === 3 ? p.blocks : p.interests;
  return (
    <div className="owner">
      <button onClick={leave}>‹ Назад</button>
      <h2>{ownerSections[section - 1]}</h2>
      {section === 1 ? (
        <Editor {...ctx} mark={() => (dirty.current = true)} />
      ) : section === 2 ? (
        <div className="owner-stack">
          {(["messages", "presence", "invites"] as const).map((field, i) => (
            <label key={field}>
              {
                [
                  "Кто может писать мне",
                  "Кто видит время моего посещения",
                  "Кто может приглашать меня в комнату игр",
                ][i]
              }
              <select
                value={p.settings[field]}
                onChange={(e) =>
                  cmd("settings", { field, value: e.target.value })
                }
              >
                <option value="none">Никто</option>
                <option value="friends">Только друзья</option>
                {i !== 2 && <option value="all">Все</option>}
              </select>
            </label>
          ))}
          <label>
            Звуки приложения{" "}
            <input
              type="checkbox"
              checked={!!p.settings.sounds}
              onChange={(e) =>
                cmd("settings", { field: "sounds", value: +e.target.checked })
              }
            />
          </label>
          <button
            onClick={() => {
              if (
                confirm(
                  "Выйти из аккаунта? Для дальнейшего использования потребуется повторная авторизация.",
                )
              )
                logout?.();
            }}
          >
            Выйти из аккаунта
          </button>
        </div>
      ) : (
        <>
          {!list.length ? (
            <p>
              {section === 3
                ? "Чёрный список пуст"
                : "Список влюблённых пока пуст"}
            </p>
          ) : (
            <p>{list.length} чел.</p>
          )}
          {list.map((x) => {
            const u = data.users[x.id];
            return (
              <div className="owner-person" key={x.id}>
                <button onClick={() => open(x.id)}>
                  {face(u, 42)}
                  <span style={{ color: u.color }}>
                    {u.name}
                    <small>
                      {x.last_at ? dateLabel(x.last_at) : "ID: " + x.id}
                    </small>
                  </span>
                </button>
                {section === 3 && (
                  <button
                    onClick={() =>
                      cmd("social", { action: "unblock", to: x.id })
                    }
                  >
                    Разблокировать
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
const colors = [
  "#ffffff #ffcfea #ff83cc #ff5295 #ef9fae #ffa3fe",
  "#ff7979 #ff965f #ffc05b #ffde73 #fff49a #e2bb94",
  "#ceff74 #70eb8a #5affce #6eecfd #74c5ff #8fb3eb",
  "#869cff #a99aff #b888ff #d798ff #e880f1 #bac5ff",
];
type Crop = { x: number; y: number; z: number };
type Source = { url: string; index: number; file?: File; from?: Pic };
function Editor({ data, p, cmd, back, mark }: Context & { mark: () => void }) {
  const u = data.users[data.me.id],
    original = data.me.birthday || "";
  const [name, N] = useState(u.name),
    [color, C] = useState(u.color || null),
    [birth, D] = useState(original.split(".").map(Number)),
    [city, H] = useState(u.city || ""),
    [cityId, J] = useState<number | null>(),
    [search, Q] = useState(false),
    [results, R] = useState<City[]>([]),
    [offset, O] = useState(0);
  const [pics, P] = useState(p.pics.filter((x) => x.slot)),
    [banner, B] = useState(p.pics.find((x) => !x.slot)),
    [theme, T] = useState(p.cover),
    [source, S] = useState<Source>(),
    [target, F] = useState(-2),
    [error, E] = useState(""),
    [busy, G] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    menu = useRef<HTMLDialogElement>(null);
  const [d, m, y] = birth,
    days = new Date(Date.UTC(y || 2000, m || 1, 0)).getUTCDate();
  const current = target < 0 ? banner : pics[target];
  useEffect(() => {
    if (!search) return;
    const controller = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          "/api/cities?q=" + encodeURIComponent(city) + "&start=" + offset,
          { headers: auth(), signal: controller.signal },
        );
        const rows = await res.json();
        R((prev) => (offset ? [...prev, ...rows] : rows));
      } catch {
        if (!controller.signal.aborted) E("Не удалось загрузить города");
      }
    }, 250);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [search, city, offset]);
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source.url);
    },
    [source],
  );
  function choose(index: number) {
    F(index);
    input.current?.click();
  }
  async function recrop() {
    if (!current) return;
    try {
      const res = await fetch("/api/original/" + current.pic, {
        headers: auth(),
      });
      if (!res.ok) throw Error();
      S({
        url: URL.createObjectURL(await res.blob()),
        index: target,
        from: current,
      });
    } catch {
      E("Не удалось открыть фото");
    }
  }
  async function save() {
    if (search && city) return E("Выберите город из списка");
    const unchanged =
      original.split(".").map(Number).join(".") === birth.join(".");
    if (!unchanged && (d || m || y) && !(d && m && y))
      return E("Выберите дату полностью");
    G(true);
    const ok = await cmd("profile", {
      name,
      color,
      cityId,
      birthday: unchanged ? undefined : d ? birth.join(".") : null,
      pics: pics.map((x) => x.pic),
      banner: banner?.pic || null,
      cover: theme,
    });
    G(false);
    if (ok) back();
  }
  return (
    <div className="owner-stack" onChange={mark}>
      <input
        hidden
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (file.size > 8388608) return E("Выберите файл до 8 МБ");
          E("");
          S({ file, url: URL.createObjectURL(file), index: target });
        }}
      />
      <div
        className="visitor-sky owner-cover"
        style={coverStyle(theme, banner)}
      />
      <button onClick={() => choose(-1)}>Загрузить свою обложку</button>
      <small>16:9 · JPEG, PNG или WebP до 8 МБ</small>
      {banner && (
        <button
          onClick={() => {
            F(-1);
            menu.current?.showModal();
          }}
        >
          Изменить обложку
        </button>
      )}
      <div className="owner-line">
        {[null, "aurora", "dawn"].map((x, i) => (
          <button
            key={i}
            onClick={() => {
              B(undefined);
              T(x);
              mark();
            }}
          >
            {["Стандарт", "Сияние", "Закат"][i]}
          </button>
        ))}
      </div>
      <h3>Мои фотографии · {pics.length} / 5</h3>
      <div className="owner-line">
        {Array.from({ length: 5 }, (_, i) => (
          <button
            className="owner-tile"
            key={i}
            aria-label={"Фото " + (i + 1)}
            onClick={() => {
              if (!pics[i]) return choose(pics.length);
              F(i);
              menu.current?.showModal();
            }}
          >
            {pics[i] ? <img src={"/api/photo/" + pics[i].pic} /> : "+"}
          </button>
        ))}
      </div>
      <small>
        {pics.length
          ? "Первая фотография — аватарка"
          : "Пока используется стандартная аватарка"}
      </small>
      <dialog className="visitor-dialog" ref={menu}>
        <article onClick={() => menu.current?.close()}>
          {target > 0 && (
            <button
              onClick={() => {
                P([pics[target], ...pics.filter((_, i) => i !== target)]);
                mark();
              }}
            >
              Сделать аватаркой
            </button>
          )}
          <button onClick={recrop}>Редактировать</button>
          <button onClick={() => choose(target)}>Заменить</button>
          <button
            onClick={() => {
              if (target < 0) B(undefined);
              else P(pics.filter((_, i) => i !== target));
              mark();
            }}
          >
            Удалить
          </button>
          <button>Отмена</button>
        </article>
      </dialog>
      {source && (
        <Cropper
          source={source}
          cancel={() => S(undefined)}
          done={(pic) => {
            mark();
            if (source.index < 0) B(pic);
            else {
              const next = [...pics];
              next[source.index] = pic;
              P(next);
            }
            S(undefined);
          }}
        />
      )}
      <label>
        Никнейм
        <input
          value={name}
          maxLength={24}
          onChange={(e) => N(e.target.value)}
        />
      </label>
      <h3>Дата рождения</h3>
      <div className="owner-line">
        {[days, 12, 121].map((n, i) => (
          <select
            key={i}
            aria-label={["День", "Месяц", "Год"][i]}
            value={birth[i] || 0}
            onChange={(e) => {
              const a = [d || 0, m || 0, y || 0];
              a[i] = +e.target.value;
              a[0] = Math.min(
                a[0],
                new Date(Date.UTC(a[2] || 2000, a[1] || 1, 0)).getUTCDate(),
              );
              D(a);
            }}
          >
            <option value={0}>{["День", "Месяц", "Год"][i]}</option>
            {Array.from({ length: n }, (_, j) => {
              const v = i === 2 ? new Date().getFullYear() - j : j + 1;
              return (
                <option key={v} value={v}>
                  {i === 1
                    ? new Date(2000, j, 1).toLocaleString("ru", {
                        month: "long",
                      })
                    : v}
                </option>
              );
            })}
          </select>
        ))}
      </div>
      <label>
        Город проживания
        <input
          value={city}
          onFocus={() => {
            if (!city) Q(true);
          }}
          onChange={(e) => {
            H(e.target.value);
            J(null);
            Q(true);
            O(0);
            R([]);
          }}
        />
      </label>
      {search && (
        <div className="owner-cities">
          {results.map((x) => (
            <button
              key={x.id}
              onClick={() => {
                H(x.name);
                J(x.id);
                Q(false);
                mark();
                E("");
              }}
            >
              {x.name}
              <small>
                {x.country} · {x.region}
              </small>
            </button>
          ))}
          {results.length === offset + 20 && (
            <button onClick={() => O(offset + 20)}>Ещё</button>
          )}
        </div>
      )}
      <h3>Цвет никнейма</h3>
      <h2 style={{ color: color || "#e3e2f2" }}>{name}</h2>
      {colors.map((row, i) => (
        <div key={row}>
          <small>
            {
              [
                "Светлые и розовые",
                "Тёплые оттенки",
                "Зелёные и голубые",
                "Синие и фиолетовые",
              ][i]
            }
          </small>
          <div className="owner-line">
            {row.split(" ").map((c) => (
              <button
                key={c}
                className="swatch"
                aria-label={c}
                aria-pressed={color === c}
                style={{ background: c }}
                onClick={() => {
                  C(c);
                  mark();
                }}
              >
                {color === c ? "✓" : ""}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button
        onClick={() => {
          C(null);
          mark();
        }}
      >
        Восстановить стандартный цвет
      </button>
      <h3>Стиль никнейма</h3>Стандартный стиль
      <small>Другие стили пока недоступны</small>
      <h3>Оформление аватарки</h3>Без оформления
      <small>Доступных рамок пока нет</small>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={save}>
        Сохранить изменения
      </button>
    </div>
  );
}
function Cropper({
  source: s,
  cancel,
  done,
}: {
  source: Source;
  cancel: () => void;
  done: (pic: Pic) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    drag = useRef<number[]>([]);
  const [c, C] = useState<Crop>(
      s.from ? JSON.parse(s.from.crop) : { x: 0.5, y: 0.5, z: 1 },
    ),
    [ratio, R] = useState(1),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const wide = s.index < 0,
    aspect = wide ? 16 / 9 : 1,
    w = Math.max(1, ratio / aspect) * c.z,
    h = Math.max(1, aspect / ratio) * c.z;
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  async function apply() {
    B(true);
    try {
      const res = await fetch(
        "/api/photo?wide=" +
          Number(wide) +
          "&x=" +
          c.x +
          "&y=" +
          c.y +
          "&z=" +
          c.z +
          "&from=" +
          (s.from?.pic || ""),
        { method: "POST", headers: auth(), body: s.file },
      );
      if (!res.ok) throw Error();
      done(await res.json());
    } catch {
      B(false);
      E(
        "Не удалось обработать изображение. Выберите JPEG, PNG или WebP до 8 МБ и 32 Мп.",
      );
    }
  }
  return (
    <dialog ref={ref} className="visitor-dialog" onCancel={cancel}>
      <article>
        <b>{wide ? "Настройка обложки" : "Настройка аватарки"}</b>
        <div
          className="crop-box"
          style={{ aspectRatio: aspect, borderRadius: wide ? 12 : "50%" }}
          onPointerDown={(e) => {
            drag.current = [e.clientX, e.clientY, c.x, c.y];
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const [a, b, x, y] = drag.current;
            C({
              ...c,
              x:
                w > 1
                  ? clamp(
                      x -
                        (e.clientX - a) /
                          ((w - 1) * e.currentTarget.clientWidth),
                    )
                  : 0.5,
              y:
                h > 1
                  ? clamp(
                      y -
                        (e.clientY - b) /
                          ((h - 1) * e.currentTarget.clientHeight),
                    )
                  : 0.5,
            });
          }}
        >
          <img
            draggable={false}
            src={s.url}
            onError={() => E("Неподдерживаемый формат")}
            onLoad={(e) =>
              R(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)
            }
            style={{
              position: "absolute",
              maxWidth: "none",
              width: w * 100 + "%",
              height: h * 100 + "%",
              top: (1 - h) * c.y * 100 + "%",
              left: (1 - w) * c.x * 100 + "%",
            }}
          />
        </div>
        <small>Перемещайте фото пальцем</small>
        <input
          type="range"
          aria-label="Масштаб"
          min={1}
          max={4}
          step=".01"
          value={c.z}
          onChange={(e) => C({ ...c, z: +e.target.value })}
        />
        <button onClick={() => C({ x: 0.5, y: 0.5, z: 1 })}>
          Сбросить положение
        </button>
        {error && <p>{error}</p>}
        <button disabled={busy} onClick={apply}>
          {busy ? "Обработка…" : "Применить"}
        </button>
        <button disabled={busy} onClick={cancel}>
          Отмена
        </button>
      </article>
    </dialog>
  );
}

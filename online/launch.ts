import { detectDevice } from "./device";
import { version } from "../package.json";

import bridge from "@vkontakte/vk-bridge";

const params = location.search;
const vk = new URLSearchParams(params).has("vk_app_id");
// Let VK reveal the splash while the main bundle and config load.
const initialized =
  vk && (window.parent !== window || bridge.isEmbedded() || bridge.isWebView())
    ? bridge.send("VKWebAppInit").then(() => true, () => false)
    : Promise.resolve(true);

// Preserve editing and the manual copy fallback in forms.
for (const type of ["contextmenu", "selectstart", "dragstart"]) {
  document.addEventListener(
    type,
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, [contenteditable="true"]')
      )
        return;
      event.preventDefault();
    },
    true,
  );
}

// iOS WebViews may ignore viewport scale limits during a pinch.
document.addEventListener("gesturestart", (event) => event.preventDefault(), {
  passive: false,
});
document.addEventListener(
  "touchmove",
  (event) => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault();
  },
  { passive: false },
);

const screen = document.querySelector<HTMLElement>("#launch")!;
const root = document.querySelector<HTMLElement>("#root")!;
const loader = document.querySelector<HTMLElement>("#loader")!;
const bar = document.querySelector<HTMLElement>("#track")!;
const failure = document.querySelector<HTMLElement>("#failure")!;
const retry = failure.querySelector("button")!;
const began = performance.now();
const stages = {
  10: "Подключаемся к серверу…",
  20: "Авторизация пользователя…",
  35: "Загружаем твой профиль…",
  50: "Синхронизируем данные…",
  60: "Проверяем сообщения…",
  70: "Подготавливаем игровую вселенную…",
  85: "Загружаем главный экран…",
  95: "Почти всё готово…",
  100: "Добро пожаловать в Орбиту!",
};
type Step = keyof typeof stages;
let closed = false,
  failed = false;
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));
const slow = setTimeout(
  () => (document.querySelector<HTMLElement>("#slow")!.hidden = false),
  5000,
);
const timeout = setTimeout(() => fail(), 22000);
const visibility = () => screen.classList.toggle("sleeping", document.hidden);
document.addEventListener("visibilitychange", visibility);
visibility();
screen.querySelector(".release")!.textContent = "v" + version;
// Network and preparation never wait on animation. Only paint confirmed steps.
let painting = Promise.resolve();
function progress(value: Step) {
  if (failed || closed) return;
  painting = painting.then(async () => {
    if (failed) return;
    if (
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      performance.now() - began < 1320
    ) {
      await sleep(Math.min(115, 1320 - (performance.now() - began)));
    }
    if (failed) return;
    bar.setAttribute("aria-valuenow", String(value));
    bar.querySelector("div")!.style.width = value + "%";
    screen.querySelector("#percent")!.textContent = value + "%";
    screen.querySelector("#stage")!.textContent = stages[value];
  });
}
function fail(reason = "") {
  if (closed || failed) return;
  failed = true;
  clearTimeout(slow);
  clearTimeout(timeout);
  const maintenance = reason === "maintenance";
  loader.hidden = true;
  failure.hidden = false;
  failure.querySelector("strong")!.textContent = maintenance
    ? "Технические работы"
    : reason
      ? "Не удалось войти"
      : "Нет подключения";
  failure.querySelector("p")!.textContent = maintenance
    ? "Мы улучшаем нашу вселенную. Возвращайся немного позже."
    : reason ||
      "Не удалось подключиться к Орбите. Проверь интернет-соединение.";
  retry.textContent = maintenance ? "Проверить снова" : "Повторить";
  retry.onclick = () => location.reload();
  retry.focus({ preventScroll: true });
}
async function ready() {
  if (closed || failed) return;
  progress(95);
  await document.fonts.ready;
  await Promise.all(
    [...root.querySelectorAll("img")].map((img) =>
      img.decode().catch(() => {}),
    ),
  );
  if (closed || failed) return;
  clearTimeout(timeout);
  clearTimeout(slow);
  document.querySelector<HTMLElement>("#slow")!.hidden = true;
  progress(100);
  closed = true;
  await painting;
  if (vk && localStorage.netToken)
    history.replaceState(null, "", location.pathname);
  await sleep(Math.max(350, 1500 - (performance.now() - began)));
  screen.classList.add("complete");
  await sleep(230);
  screen.classList.add("fade");
  await sleep(420);
  root.inert = false;
  screen.remove();
  document.removeEventListener("visibilitychange", visibility);
}
const device = detectDevice(
  new URLSearchParams(params).get("vk_platform"),
  navigator,
);
document.documentElement.dataset.device = device;
export const wide = matchMedia("(min-width: 760px)");
function layout() {
  document.documentElement.dataset.layout =
    device === "desktop" && wide.matches ? "desktop" : "mobile";
}
layout();
wide.addEventListener("change", layout);
async function run() {
  progress(10);
  const [app, config] = await Promise.all([
    import("./App"),
    fetch("/api/config", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    }),
  ]);
  if (config.status === 503) return fail("maintenance");
  if (!config.ok) return fail();
  const cfg = await config.json();
  progress(20);
  let token = localStorage.netToken || "";
  if (!vk && new URLSearchParams(params).has("vk_complete")) {
    const res = await fetch("/auth/vk/finish", {
      method: "POST",
      headers: { "X-Orbita-Login": "1" },
    });
    if (res.ok) {
      token = (await res.json()).token;
      localStorage.netToken = token;
      history.replaceState(null, "", "/");
    } else history.replaceState(null, "", "/?vk_error=1");
  }
  if (vk) {
    if (!cfg.vk) return fail("Вход через VK ещё не настроен.");
    if (!(await initialized)) return fail();
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "vk", launch: params, lookup: true }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 503) return fail("maintenance");
    if (response.status === 429)
      return fail("Слишком много попыток входа. Повторите через минуту.");
    let result = await response.json();
    if (result.token && window.parent !== window)
      void app
        .vkProfile()
        .then((profile) =>
          fetch("/api/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "vk",
              launch: params,
              profile,
              sync: true,
            }),
          }),
        )
        .catch(() => {});
    if (result.first) {
      try {
        const profile = await Promise.race([
          app.vkProfile(),
          sleep(10000).then(() => {
            throw Error();
          }),
        ]);
        result = await (
          await fetch("/api/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "vk", launch: params, profile }),
            signal: AbortSignal.timeout(10000),
          })
        ).json();
      } catch {
        return fail(
          "Не удалось получить данные VK. Откройте приложение заново.",
        );
      }
    }
    if (!result.token)
      return fail(result.error || "Откройте приложение заново из ВКонтакте.");
    token = result.token || "";
    if (token) localStorage.netToken = token;
    else localStorage.removeItem("netToken");
  }
  if (!failed) app.mount({ appId: cfg.appId, token, progress, ready, fail });
}
run().catch(() => fail());
export type Startup = {
  appId: string;
  token: string;
  progress: typeof progress;
  ready: typeof ready;
  fail: typeof fail;
};

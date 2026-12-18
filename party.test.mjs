import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date("2026-12-18T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-18T10:00:02Z"));
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto(new URL("./orbita.html", import.meta.url).href);
  const click = (t) => page.getByText(t, { exact: true }).first().click();
  const tick = async (n) => {
    await page.clock.fastForward(n);
    await page.waitForTimeout(60);
  };
  const expect = async (s) =>
    assert.match(await page.locator(".ticker").innerText(), s);
  const exit = () => page.getByLabel("Выйти из-за стола").click();
  await click("Игры");
  await click("Бутылочка");
  await click("Быстрая игра");
  await expect(/Ваш ход.*15 с/s);
  await tick(14875);
  await expect(/Ваш ход.*1 с/s);
  await click("Крутить бутылочку");
  await expect(/вращается.*6 с/s);
  await tick(5875);
  await expect(/вращается.*1 с/s);
  await tick(125);
  await expect(/Алина/);
  await tick(1000);
  await tick(1000);
  await expect(/20 с/);
  await click("Целоваться");
  await tick(2000);
  await expect(/Взаимный/);
  await tick(3000);
  await tick(1000);
  await tick(1000);
  await expect(/Ход · Алина/);
  await click("Подарки");
  await click("Всем девушкам");
  await click("Отправить подарок");
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.orbita).balance),
    12220,
  );
  await exit();
  await click("Быстрая игра");
  await tick(15000);
  await expect(/Ход · Алина/);
  await exit();
  await click("Быстрая игра");
  await click("Крутить бутылочку");
  await tick(6000);
  await tick(1000);
  await tick(1000);
  await tick(20000);
  await expect(/не состоялся/);
  await exit();
  await click("Создать приватный стол");
  await click("Арендовать стол");
  await click("Управление");
  await click("Продлить аренду");
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.orbita).balance),
    10240,
  );
  await tick(7201000);
  await page.getByText("Аренда завершена").waitFor();
  assert.deepEqual(errors, []);
  console.log("Party timers, consent, rental, gifts OK");
} finally {
  await browser.close();
}

import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(2500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install({ time: new Date("2026-12-18T10:00:00Z") });
  await p.clock.pauseAt(new Date("2026-12-18T10:00:02Z"));
  await p.addInitScript(() => {
    Math.random = () => 0.999;
  });
  await p.goto(new URL("./orbita.html", import.meta.url).href);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const tick = async (ms) => {
    await p.clock.fastForward(ms);
    await p.waitForTimeout(70);
  };
  const phase = async (v) =>
    assert.equal(
      await p.evaluate(() => JSON.parse(sessionStorage.arrowRound).phase),
      v,
    );
  await click("Игры");
  await click("Стрелы");
  await click("Отменить поиск");
  await tick(5000);
  await phase("paused");
  await p.locator(".ar-chat input").fill("Привет");
  await p.locator(".ar-chat input").press("Enter");
  await click("Возобновить поиск");
  await tick(4000);
  await phase("select");
  const top = p.locator(".ar-team").first().locator(".ar-face");
  assert.equal(await top.count(), 5);
  await top.nth(0).click();
  await top.nth(1).click();
  await tick(4000);
  await p.reload();
  await p.locator(".ar-team").first().waitFor();
  assert.equal(await p.locator(".ar-picked").count(), 2);
  await click("Подтвердить выбор");
  await tick(8750);
  await phase("reveal");
  assert.equal(await p.locator(".ar-both").count(), 2);
  await p.screenshot({ path: ".test-reveal.png" });
  await tick(4000);
  await phase("rate");
  await p.getByLabel("5 из 5").click();
  await click("Подтвердить оценку");
  await tick(2000);
  await phase("result");
  await tick(5000);
  await phase("rate");
  await p.screenshot({ path: ".test-rate.png" });
  await p.getByLabel("Подарить", { exact: true }).click();
  await click("🌹 Роза · 50");
  await tick(9875);
  await phase("rate");
  await tick(125);
  await phase("result");
  await tick(5000);
  await phase("paused");
  await click("Возобновить поиск");
  await tick(4000);
  await click("Никого не выбираю");
  await tick(13000);
  await tick(4000);
  await phase("search");
  await tick(4000);
  await tick(20000);
  await tick(4000);
  await phase("paused");
  await click("Возобновить поиск");
  await tick(4000);
  await top.first().click();
  await tick(20000);
  await tick(4000);
  await phase("rate");
  await p.getByLabel("3 из 5").click();
  await click("Подтвердить оценку");
  await tick(2000);
  await tick(5000);
  await phase("search");
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage.orbita).balance),
    12460,
  );
  assert.equal(await p.getByText("Привет", { exact: true }).count(), 1);
  await p.getByLabel("Выйти из Стрел").click();
  assert.equal(await p.evaluate(() => sessionStorage.arrowRound), undefined);
  assert.deepEqual(errors, []);
  console.log("Arrows OK");
} finally {
  await browser.close();
}

import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(3000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install({ time: new Date("2026-12-18T20:59:50Z") });
  await p.clock.pauseAt(new Date("2026-12-18T20:59:55Z"));
  await p.goto(new URL("./orbita.html", import.meta.url).href);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const tick = async (ms) => {
    await p.clock.fastForward(ms);
    await p.waitForTimeout(80);
  };
  const balance = () =>
    p.evaluate(() => JSON.parse(localStorage.orbita).balance);
  await p.locator(".oc-home").waitFor();
  assert.equal(await p.locator("nav button").count(), 4);
  await p.screenshot({ path: ".test-new.png", fullPage: true });
  await p.locator(".oc-reward").evaluate((b) => {
    b.click();
    b.click();
  });
  await p.locator(".oc-week").waitFor();
  assert.equal(await balance(), 12475);
  assert.equal(await p.locator(".oc-week span").count(), 7);
  await p.reload();
  await p.locator(".oc-calendar").waitFor();
  await tick(5000);
  assert.match(await p.locator(".oc-reward").innerText(), /50 OC/);
  await click("Забрать награду");
  assert.equal(await balance(), 12525);
  await p.screenshot({ path: ".test-cal.png", animations: "disabled" });
  for (const width of [320, 360, 390, 430, 768]) {
    await p.setViewportSize({ width, height: 800 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
    assert(
      await p.evaluate(
        () =>
          document.querySelector(".oc-stats").getBoundingClientRect().bottom <=
          document.querySelector("nav").getBoundingClientRect().top + 1,
      ),
    );
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByLabel("Уведомления").click();
  assert.equal(await p.getByLabel("Уведомления").textContent(), "3");
  await p.getByText("Новая заявка в друзья").click();
  assert.equal(await p.getByLabel("Уведомления").textContent(), "2");
  await p.getByLabel("Личные сообщения").click();
  assert.equal(await p.getByLabel("Личные сообщения").textContent(), "2");
  await p.locator(".oc-item").first().click();
  assert.equal(await p.getByLabel("Личные сообщения").textContent(), "1");
  await click("Главная");
  await p.getByLabel("Следующая новость").click();
  await p.locator(".oc-news .oc-copy").click();
  await p.locator(".oc-page").waitFor();
  await click("Главная");
  await p.getByText("Миссии").click();
  await click("Забрать награду");
  assert.equal(await balance(), 12545);
  await click("Главная");
  await tick(300900000);
  await p.getByText("Активное событие").waitFor();
  await tick(3 * 86400000);
  assert.equal(await p.locator(".oc-event").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Mobile home, Moscow midnight, counters and event OK");
} finally {
  await browser.close();
}

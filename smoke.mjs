import { chromium } from "playwright";
import { strict as assert } from "node:assert";
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const width of [1366, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 844 } });
    p.setDefaultTimeout(5000);
    p.on("pageerror", console.error);
    await p.goto(new URL("./orbita.html", import.meta.url).href);
    const click = (name) => p.getByText(name, { exact: true }).first().click();
    await p.screenshot({ path: ".test" + width + ".png" });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    if (width < 881) {
      await p.locator(".oc-reward").click();
      await click("Игры");
    } else {
      await p.locator(".promos button").first().click();
      await click("Забрать 25 OC");
      await p.keyboard.press("Escape");
    }
    await click("Знакомиться");
    await click("Нравится");
    await click("Написать · Алина");
    await p.locator("input").fill("Привет");
    await p.locator("input").press("Enter");
    await click("Профиль");
    await click("Инвентарь · 0");
    await click("Галактика · Купить за 500 OC");
    await p.reload();
    await p.locator("header").waitFor();
    const s = await p.evaluate(() => JSON.parse(localStorage.orbita));
    assert(
      s.matches.includes(0) &&
        s.chat[0][0] === "Привет" &&
        s.balance === 11975 &&
        s.items.length === 1,
    );
    if (width < 881) await click("Игры");
    await click("Бутылочка");
    await click("Быстрая игра");
    await p.locator(".mat").waitFor();
    await p.screenshot({ path: ".test-room" + width + ".png" });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await p.getByLabel("Выйти из-за стола").click();
    await click("Игры");
    await click("Стрелы");
    await p.locator(".ar-team").first().waitFor();
    await p
      .locator(".ar-team")
      .first()
      .locator("button.ar-face")
      .first()
      .click();
    await click("Подтвердить выбор");
    await p.screenshot({ path: ".test-ar" + width + ".png" });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await click("Игры");
    await click("Мафия");
    await click("Быстрая игра");
    await p.locator(".mf-table").waitFor();
    await p.screenshot({ path: ".test-mf" + width + ".png" });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await p.getByLabel("Назад", { exact: true }).click();
    await click("Игры");
    await click("Фортуна");
    await p.locator("main").getByText("3", { exact: true }).click();
    await click("Ещё раунд");
    console.log(width, "OK");
  }
} finally {
  await browser.close();
}

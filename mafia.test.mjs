import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  newGame,
  deal,
  evil,
  advance,
  targets,
  roles,
  attackTarget,
  actors,
  outcome,
  leaders,
} from "./mafiaEngine.ts";
for (const [size, counts] of [
  [6, [0, 1, 1, 1, 3]],
  [8, [1, 1, 1, 1, 4]],
  [10, [1, 2, 1, 1, 5]],
  [12, [1, 3, 1, 1, 6]],
]) {
  const deck = deal(size);
  assert.deepEqual(
    roles.map((r) => deck.filter((x) => x === r).length),
    counts,
  );
  for (let n = 0; n < 30; n++) {
    let g = newGame(
      [9, ...Array.from({ length: size - 1 }, (_, i) => 10 + i)],
      0,
    );
    for (let k = 0; k < 500 && g.phase !== "end"; k++) {
      if (actors(g).includes(0)) g.choice = targets(g, 0)[0] ?? -1;
      g = advance(g, g.until);
      assert.equal(g.dead.length, new Set(g.dead).size);
    }
    assert.equal(g.phase, "end");
    assert.equal(g.winner, outcome(g));
  }
}
let g = newGame([9, 0, 1, 2, 3, 4], 0);
g.deck = [
  "Доктор",
  "Мафия",
  "Комиссар",
  "Мирный житель",
  "Мирный житель",
  "Мирный житель",
];
g.phase = "heal";
g.attack = 0;
g.choice = 0;
g = advance(g, 0);
assert.equal(g.saves, 1);
assert.deepEqual(g.dead, []);
g.phase = "heal";
assert(!targets(g, 0).includes(0));
g.phase = "check";
g.me = 2;
g.choice = 1;
g = advance(g, 1);
assert.match(g.notes[0], /· мафия/);
g.phase = "vote";
g.choice = null;
g.miss = 1;
g = advance(g, 2);
assert(g.removed && g.dead.includes(2));
g.phase = "vote";
assert(!actors(g).includes(2));
assert(!targets(g, 0).includes(2));
g.phase = "again";
g.tied = [0, 3];
assert.deepEqual(targets(g, 0), [3]);
g.teamVotes = { 1: 4, 3: 5 };
assert.equal(attackTarget(g), -1);
g.deck[3] = "Дон";
assert.equal(attackTarget(g), 5);
assert.deepEqual(leaders({ 0: -1, 1: -1 }), []);
console.log("Mafia engine OK");
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(2500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install({ time: new Date("2026-12-18T10:00:00Z") });
  await p.clock.pauseAt(new Date("2026-12-18T10:00:02Z"));
  await p.addInitScript(() => (Math.random = () => 0.999));
  await p.goto(new URL("./orbita.html", import.meta.url).href);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const tick = async (ms) => {
    await p.clock.fastForward(ms);
    await p.waitForTimeout(70);
  };
  const stage = async (v) =>
    assert.equal(
      await p.evaluate(() => JSON.parse(sessionStorage.midnight).game.phase),
      v,
    );
  const back = () => p.getByLabel("Назад", { exact: true }).click();
  await click("Игры");
  await click("Мафия");
  await click("Комнаты");
  await click("Смотреть");
  assert.equal(await p.locator(".mf-seat small").count(), 0);
  assert.equal(await p.getByText("Моя роль").count(), 0);
  assert(await p.locator(".mf-chat input").isEnabled());
  await click("Комната");
  assert(await p.locator(".mf-chat input").isDisabled());
  await back();
  await click("Быстрая игра");
  await tick(200);
  await stage("count");
  await tick(5000);
  await p.locator(".mf-card").click();
  await tick(5000);
  await stage("attack");
  assert(await p.locator(".mf-chat input").isDisabled());
  await p.getByLabel("Место 2", { exact: true }).click();
  assert(await p.getByText("Подарок", { exact: true }).isDisabled());
  await p.keyboard.press("Escape");
  await tick(20000);
  await stage("don");
  await tick(10000);
  await stage("check");
  await p.reload();
  await p.locator(".mf-table").waitFor();
  await stage("check");
  await p.getByLabel("Место 2", { exact: true }).click();
  await click("Подтвердить");
  await tick(10000);
  await stage("heal");
  await tick(10000);
  await stage("dawn");
  await tick(5000);
  await stage("day");
  await p.screenshot({ path: ".test-mafia-day.png" });
  await p.getByLabel("Место 2", { exact: true }).click();
  assert(await p.getByText("Подарок", { exact: true }).isEnabled());
  await p.keyboard.press("Escape");
  await tick(60000);
  await stage("vote");
  assert.equal(await p.locator(".mf-seat.me.legal").count(), 0);
  assert.equal(await p.locator(".mf-seat strong").count(), 0);
  if (await p.getByText("Воздержаться").count()) {
    await click("Воздержаться");
    await tick(200);
  }
  await back();
  if (await p.getByText("Покинуть", { exact: true }).count())
    await click("Покинуть");
  await click("Создать комнату");
  await p.getByLabel("Вместимость").selectOption("6");
  await p.locator("input[type=checkbox]").last().check();
  await click("Арендовать");
  await click("Пригласить");
  await click("Заполнить ботами");
  await click("Начать игру");
  await stage("count");
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage.orbita).balance),
    12350,
  );
  assert.deepEqual(errors, []);
  console.log("Mafia browser OK");
} finally {
  await browser.close();
}

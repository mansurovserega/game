import assert from "node:assert/strict";
import {
  create,
  join,
  play,
  progress,
  view,
  channel,
  practiceGame,
  tickPractice,
} from "./games.mjs";
import { evil } from "../mafiaEngine.ts";
const ids = Array.from({ length: 10 }, (_, i) => i + 1);
const people = Object.fromEntries(
  ids.map((i) => [i, { gender: i % 2 ? "m" : "f" }]),
);
const room = (kind, n) => {
  const r = create(kind, 0);
  for (const i of ids.slice(0, n)) join(r, i, people, 0);
  return r;
};
const send = (r, id, value) =>
  play(r, id, { value, nonce: r.nonce }, r.until ? r.until - 1 : 0, people);
const tick = (r) => progress(r, r.until, people);
for (const order of [
  [1, 3, 5, 2, 4],
  [2, 4, 6, 1, 3],
  [1, 2, 3, 4],
]) {
  const waiting = create("bottle", 0);
  for (const id of order.slice(0, -1)) join(waiting, id, people, 0);
  assert.equal(waiting.phase, "wait");
  assert(!view(waiting, order[0], people).canStart);
  assert.throws(() => send(waiting, order[0], "start"));
  join(waiting, order.at(-1), people, 0);
  assert.equal(waiting.phase, "ready");
}
const b = room("bottle", 6);
assert.equal(b.players.length, 6);
assert.throws(() =>
  send(
    b,
    b.players.find((x) => x !== b.turn),
    "spin",
  ),
);
assert.equal(b.until, 15000);
send(b, b.turn, "spin");
assert.equal(b.until, 24999);
assert.notEqual(people[b.turn].gender, people[b.target].gender);
tick(b);
tick(b);
assert.equal(b.until, 40999);
send(b, b.turn, true);
assert.throws(() => send(b, b.turn, false));
assert(!("actions" in view(b, b.target, people)));
assert.equal(view(b, b.target, people).kiss, undefined);
send(b, b.target, false);
assert.equal(b.news, "Поцелуй не состоялся");
assert.deepEqual(view(b, b.target, people).kiss, [true, false]);
assert.equal(b.until, 44998);
const previous = b.turn;
tick(b);
assert.notEqual(b.turn, previous);
assert.equal(view(b, b.turn, people).kiss, undefined);
const a = room("arrows", 10);
for (const id of ids)
  send(a, id, id === 1 ? [2, 4] : [2, 4].includes(id) ? [1] : []);
assert.equal(a.phase, "reveal");
tick(a);
send(a, 1, 4);
assert(!view(a, 2, people).scores);
send(a, 2, 5);
assert(!view(a, 3, people).scores);
assert.equal(view(a, 1, people).scores[2], 5);
tick(a);
assert.deepEqual(a.pairs[0], [1, 4]);
tick(a);
assert(a.dead.includes(1));
for (const n of [6, 8, 10]) {
  const m = room("mafia", n);
  if (n < 10) send(m, 1, "start");
  tick(m);
  for (const id of m.players) {
    const visible = view(m, id, people);
    assert.equal(
      Object.keys(visible.roles).length,
      evil(m.roles[id]) ? n / 2 - 2 : 1,
    );
    assert(!("victim" in visible));
  }
  tick(m);
  for (const id of m.players)
    assert.equal(channel(m, id), evil(m.roles[id]) ? "team" : "");
  for (let k = 0; k < 150 && m.phase !== "end"; k++) {
    const nonce = m.nonce;
    for (const id of m.players) {
      if (m.nonce !== nonce) break;
      const v = view(m, id, people);
      if (v.acting && v.choices.length) send(m, id, v.choices[0]);
    }
    if (m.nonce === nonce) tick(m);
  }
  assert.equal(m.phase, "end");
  assert.equal(Object.keys(view(m, 1, people).roles).length, n);
}
console.log("Three multiplayer game engines OK");

for (const gender of ["f", "m"])
  for (const kind of ["bottle", "arrows", "mafia"]) {
    const r = practiceGame(kind, 42, gender, 0);
    const bots = Object.values(r.bots);
    assert.equal(bots.length, 9);
    assert.equal(bots.filter((b) => b.gender === "f").length, 5);
    assert(bots.every((b) => !("id" in b)));
    assert.equal(new Set(r.players).size, 10);
    let turns = 0;
    for (let i = 0; i < 500 && r.phase !== "end" && turns < 12; i++) {
      const nonce = r.nonce;
      const t = r.botAt;
      tickPractice(r, t);
      if (nonce !== r.nonce) continue;
      const v = view(r, 42, r.seats);
      let value;
      if (r.phase === "ready") value = "spin";
      if (r.phase === "choice" && [r.turn, r.target].includes(42)) value = true;
      if (r.phase === "select") {
        assert.equal(Object.keys(r.actions).length, 9);
        for (const [seat, targets] of Object.entries(r.actions)) {
          assert.equal(targets.length, 1);
          assert.notEqual(r.seats[seat].gender, r.seats[targets[0]].gender);
        }
        value = [r.players.find((x) => r.seats[x].gender !== gender)];
      }
      if (r.phase === "rate" && v.pair.length) value = 4;
      if (v.acting) value = v.choices[0];
      if (r.phase === "spin") {
        turns++;
        assert.notEqual(r.seats[r.turn].gender, r.seats[r.target].gender);
      }
      if (value !== undefined) play(r, 42, { nonce, value }, t, r.seats);
      if (nonce === r.nonce) tickPractice(r, r.until);
    }
    if (kind === "bottle") assert.equal(turns, 12);
    else assert.equal(r.phase, "end");
    assert(!r.metrics);
    assert(!Object.values(r.miss).some(Boolean));
  }
console.log("Practice tables OK");

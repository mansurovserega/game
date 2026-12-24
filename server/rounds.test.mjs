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
const volley = room("arrows", 10);
assert.throws(() => send(volley, 1, Array(11).fill(2)));
send(
  volley,
  1,
  [2, 4, 6, 8, 10].flatMap((x) => Array(10).fill(x)),
);
send(volley, 2, [1, 1]);
tick(volley);
assert.deepEqual(volley.pairs, [[1, 2]]);
for (const [x, k, n] of [
  [1, 7, 50],
  [2, 6, 10],
  [1, 6, 2],
  [1, 5, 1],
])
  assert.equal(volley.metrics.find((m) => m[1] === x && m[2] === k)[3], n);
tick(volley);
assert.deepEqual(view(volley, 1, people).matches, [2]);
const a = room("arrows", 10);
assert.equal(a.until, 15000);
assert.throws(() => send(a, 1, []));
assert.throws(() => send(a, 1, [3]));
play(a, 3, { nonce: a.nonce, value: [4], draft: true }, 100, people);
send(a, 1, [2, 4]);
assert.throws(() => send(a, 1, [2]));
assert.deepEqual(view(a, 2, people).selected, {});
for (const id of [2, 4]) send(a, id, [1]);
tick(a);
assert.equal(a.selected[3], undefined);
assert.equal(a.until, 18000);
tick(a);
function score(id, value) {
  const v = view(a, id, people);
  play(a, id, { nonce: v.nonce, value }, 18001, people);
}
score(2, 5);
assert.throws(() => score(2, 1));
assert.deepEqual(view(a, 1, people).ratings, {});
score(1, 1);
assert.equal(view(a, 1, people).partner, 4);
assert.deepEqual(view(a, 2, people).ratings[1], [5, 1]);
assert.equal(a.metrics.find((x) => x[1] === 1 && x[2] === 8)[3], 100);
progress(a, 28002, people);
assert.equal(a.tracks[1].given[4], null);
assert.equal(a.tracks[4].given[1], null);
assert.equal(view(a, 2, people).phase, "finished");
assert.equal(view(a, 1, people).phase, "summary");
assert.deepEqual(view(a, 1, people).ratings, { 2: [1, 5], 4: [null, null] });
const full = room("arrows", 10);
for (const id of ids)
  play(
    full,
    id,
    { nonce: full.nonce, value: ids.filter((x) => x % 2 !== id % 2) },
    100,
    people,
  );
assert.equal(full.until, 3100);
tick(full);
assert.equal(full.pairs.length, 25);
for (let i = 0; i < 5; i++) {
  for (const id of ids) {
    const v = view(full, id, people);
    assert.equal(v.index, i);
    assert.equal(v.matches.length, 5);
    if (id === 1 && i === 4) continue;
    play(full, id, { nonce: v.nonce, value: 5 }, 3200 + i, people);
    assert.throws(() =>
      play(full, id, { nonce: v.nonce, value: 1 }, 3200 + i, people),
    );
  }
}
assert.equal(full.tracks[1].phase, "rate");
progress(full, 13204, people);
assert.equal(full.tracks[1].given[10], null);
assert.equal(full.metrics.filter((x) => x[2] === 8).length, 49);
assert.equal(
  full.metrics
    .filter((x) => x[1] === 1 && x[2] === 8)
    .reduce((n, x) => n + x[3], 0),
  500,
);
assert.equal(view(full, 1, people).until, 16204);
assert.equal(view(full, 1, people).phase, "summary");
assert.equal(Object.keys(view(full, 1, people).ratings).length, 5);
progress(full, 16204, people);
assert.equal(view(full, 1, people).phase, "finished");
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
    assert.equal(
      bots.filter((b) => b.gender === "f").length,
      kind === "arrows" && gender === "f" ? 4 : 5,
    );
    assert(bots.every((b) => !("id" in b)));
    assert.equal(new Set(r.players).size, 10);
    let turns = 0;
    for (let i = 0; i < 500 && r.phase !== "end" && turns < 12; i++) {
      const nonce = r.nonce;
      const t = r.botAt || r.until;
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

{
  const club = room("mafia", 10);
  tick(club);
  tick(club);
  const citizen = ids.find((i) => club.roles[i] === "Мирный житель"),
    maf = ids.find((i) => channel(club, i) === "team");
  assert.ok(maf && citizen);
  club.teamChat = [{ body: "secret" }];
  club.deadChat = [{ body: "ghost" }];
  assert.deepEqual(view(club, maf, people).roomChat, club.teamChat);
  for (const i of [citizen, 999])
    assert.deepEqual(view(club, i, people).roomChat, []);
  const guess = { value: maf, extra: "guess", nonce: club.nonce };
  play(club, citizen, guess, club.until - 1, people);
  assert.throws(() => play(club, citizen, guess, club.until - 1, people));
  assert.equal(view(club, citizen, people).guesses[club.day], maf);
  assert.deepEqual(view(club, maf, people).guesses, {});
  tick(club);
  assert.deepEqual(view(club, citizen, people).history, []);
  club.dead.push(citizen);
  assert.deepEqual(view(club, citizen, people).roomChat, club.deadChat);
  assert.deepEqual(view(club, 999, people).roomChat, []);
}

import { randomInt, randomUUID } from "node:crypto";
import { deal, evil, leaders, durations, labels } from "../mafiaEngine.ts";
export const sizes = { bottle: 10, arrows: 10, mafia: 10 };
const required = (ok) => {
  if (!ok) throw Error("Это действие сейчас недоступно");
};
const rand = (a) => a[randomInt(a.length)];
const mob = (r, id) => evil(r.roles[id]);
const alive = (r) => r.players.filter((x) => !r.dead.includes(x));
function add(r, id, metric, n = 1) {
  if (n && !r.practice) (r.metrics ??= []).push([r.nonce, id, metric, n]);
}
const phase = (r, p, n, t) => {
  r.phase = p;
  r.until = n ? t + n * 1000 : 0;
  r.nonce = randomUUID();
  r.actions = {};
  if (r.practice) r.botAt = t + randomInt(1200, 2501);
};
export function create(kind, t) {
  required(Object.hasOwn(sizes, kind));
  const r = {
    id: randomUUID(),
    kind,
    players: [],
    dead: [],
    roles: {},
    votes: {},
    notes: {},
    miss: {},
    tied: [],
    pairs: [],
    selected: {},
    drafts: {},
    left: [],
    log: [],
    day: 1,
  };
  phase(r, "wait", 0, t);
  return r;
}
export function join(r, id, people, t) {
  required(
    (r.phase === "wait" || (r.kind === "bottle" && r.phase === "ready")) &&
      r.players.length < (r.meta?.capacity ?? 10) &&
      !r.players.includes(id),
  );
  if (r.kind !== "mafia")
    required(
      r.players.filter((x) => people[x].gender === people[id].gender).length <
        5,
    );
  r.players.push(id);
  if (
    r.phase === "wait" &&
    (r.kind === "bottle"
      ? canStart(r, people)
      : r.players.length === (r.meta?.capacity ?? 10) && !r.meta?.manual)
  )
    start(r, t, people);
}
export function canStart(r, people) {
  const n = r.players.length;
  if (r.kind === "mafia")
    return r.meta?.owner ? n === r.meta.capacity : [6, 8, 10].includes(n);
  if (r.kind === "bottle")
    return ["m", "f"].every(
      (gender) =>
        r.players.filter((x) => people[x].gender === gender).length >= 2,
    );
  return n === 10 && new Set(r.players.map((x) => people[x].gender)).size === 2;
}
function start(r, t, people) {
  if (r.kind === "bottle") {
    r.turn = rand(r.players);
    phase(r, "ready", 15, t);
  }
  if (r.kind === "arrows") {
    r.players.sort((a, b) => people[a].gender.localeCompare(people[b].gender));
    phase(r, "select", 20, t);
  }
  if (r.kind === "mafia") {
    const cards = deal(r.players.length);
    r.players.forEach((x, i) => (r.roles[x] = cards[i]));
    phase(r, "count", 5, t);
  }
}
function actors(r) {
  return alive(r).filter(
    (x) =>
      ({
        attack: mob(r, x),
        don: r.roles[x] === "Дон",
        check: r.roles[x] === "Комиссар",
        heal: r.roles[x] === "Доктор",
        vote: true,
        again: true,
      })[r.phase],
  );
}
function targets(r, id) {
  return alive(r).filter((x) =>
    r.phase === "heal"
      ? x !== r.healed
      : x !== id &&
        (r.phase !== "attack" || !mob(r, x)) &&
        (r.phase !== "again" || r.tied.includes(x)),
  );
}
function win(r, t) {
  const live = alive(r),
    red = live.filter((x) => mob(r, x)).length;
  if (!red || red * 2 >= live.length) {
    for (const x of r.players)
      if (!r.left.includes(x)) {
        add(r, x, 9);
        if (!!mob(r, x) === !!red) add(r, x, red ? 11 : 10);
      }
    r.news = red ? "Победа мафии" : "Победа города";
    phase(r, "end", 10, t);
    return true;
  }
  return false;
}
function mafia(r, t) {
  const p = r.phase,
    a = r.actions;
  const move = (k) => phase(r, k, durations[k], t);
  for (const x of actors(r)) {
    r.miss[x] = Object.hasOwn(a, x) ? 0 : (r.miss[x] || 0) + 1;
    if (r.miss[x] >= 2) r.dead.push(x);
  }
  if (win(r, t)) return;
  if (p === "count") return move("deal");
  if (p === "deal" || p === "verdict") {
    if (p === "verdict") r.day++;
    r.votes = {};
    r.news = "";
    return move("attack");
  }
  if (["attack", "don", "check", "heal"].includes(p)) {
    if (p === "attack") {
      const high = leaders(a),
        don = alive(r).find((x) => r.roles[x] === "Дон");
      r.victim =
        high.length === 1 ? high[0] : high.includes(a[don]) ? a[don] : null;
    }
    if (p === "don" || p === "check")
      for (const [x, y] of Object.entries(a)) {
        const yes = p === "don" ? r.roles[y] === "Комиссар" : mob(r, y);
        r.notes[x] =
          "№" +
          (r.players.indexOf(y) + 1) +
          " · " +
          (yes ? "" : "не ") +
          (p === "don" ? "комиссар" : "мафия");
      }
    const seq = ["attack", "don", "check", "heal"];
    for (const k of seq.slice(seq.indexOf(p) + 1))
      if (actors({ ...r, phase: k }).length) return move(k);
    r.healed = p === "heal" ? (Object.values(a)[0] ?? null) : null;
    r.news = "Ночью никто не выбыл";
    if (r.victim && r.victim !== r.healed && alive(r).includes(r.victim)) {
      r.dead.push(r.victim);
      r.news =
        "Выбыл №" +
        (r.players.indexOf(r.victim) + 1) +
        " · " +
        r.roles[r.victim];
    }
    return move("dawn");
  }
  if (p === "dawn") return move("day");
  if (p === "day" || p === "tie") {
    r.votes = {};
    r.news = "";
    return move(p === "day" ? "vote" : "again");
  }
  if (p === "vote" || p === "again") {
    r.votes = a;
    const top = leaders(
      Object.fromEntries(
        Object.entries(a).filter(([, x]) => alive(r).includes(x)),
      ),
    );
    if (top.length === 1) {
      r.nominee = top[0];
      r.news = "Последнее слово №" + (r.players.indexOf(top[0]) + 1);
      return move("word");
    }
    if (top.length && p === "vote") {
      r.tied = top;
      r.news =
        "Повторное обсуждение · " +
        top.map((x) => "№" + (r.players.indexOf(x) + 1)).join(", ");
      return move("tie");
    }
    r.news = "Никто не исключён";
    return move("verdict");
  }
  if (p === "word") {
    if (alive(r).includes(r.nominee)) r.dead.push(r.nominee);
    r.news =
      "Выбыл №" +
      (r.players.indexOf(r.nominee) + 1) +
      " · " +
      r.roles[r.nominee];
    return move("verdict");
  }
}
function nextPair(r, t) {
  if (!r.pairs.length) {
    for (const x of r.players) if (!r.left.includes(x)) add(r, x, 4);
    r.news = "Раунд завершён";
    phase(r, "end", 5, t);
    return;
  }
  phase(r, "rate", 10, t);
}
export function progress(r, t, people) {
  const p = r.phase;
  if (p === "wait" || p === "end") return;
  if (r.kind === "mafia") return mafia(r, t);
  if (r.kind === "arrows") {
    if (p === "select") {
      r.selected = { ...r.drafts, ...r.actions };
      for (const x of r.players) {
        if (!r.selected[x] && !r.dead.includes(x)) r.dead.push(x);
        for (const y of r.selected[x] || [])
          if (x < y && r.selected[y]?.includes(x)) r.pairs.push([x, y]);
      }
      for (const x of r.players) {
        const sent = r.selected[x] || [];
        add(r, x, 7, sent.length);
        add(
          r,
          x,
          6,
          r.players.filter((y) => r.selected[y]?.includes(x)).length,
        );
        add(r, x, 5, sent.filter((y) => r.selected[y]?.includes(x)).length);
      }
      phase(r, "reveal", 4, t);
    } else if (p === "reveal") nextPair(r, t);
    else if (p === "rate") {
      r.ratings = r.actions;
      const [a, b] = r.pairs[0];
      add(r, a, 8, r.actions[b] || 0);
      add(r, b, 8, r.actions[a] || 0);
      for (const x of r.pairs[0])
        if (!r.ratings[x] && !r.dead.includes(x)) r.dead.push(x);
      phase(r, "scores", 5, t);
    } else if (p === "scores") {
      r.pairs.shift();
      nextPair(r, t);
    }
    return;
  }
  if (p === "spin") phase(r, "center", 1, t);
  else if (p === "center") phase(r, "choice", 15, t);
  else if (p === "choice") {
    for (const x of [r.turn, r.target]) {
      const other = x === r.turn ? r.target : r.turn;
      add(r, x, 0);
      if (r.actions[x]) add(r, x, 1);
      if (r.actions[other]) add(r, x, 2);
      if (r.actions[x] && r.actions[other]) add(r, x, 3);
    }
    r.kiss = [r.turn, r.target].map((x) => r.actions[x] ?? null);
    r.news =
      r.actions[r.turn] && r.actions[r.target]
        ? "Взаимный поцелуй! 💞"
        : "Поцелуй не состоялся";
    phase(r, "result", 4, t);
  } else {
    if (p === "ready" && (r.miss[r.turn] = (r.miss[r.turn] || 0) + 1) >= 3)
      r.dead.push(r.turn);
    if (!canStart({ ...r, players: alive(r) }, people)) {
      r.news = "Недостаточно активных игроков";
      phase(r, "end", 5, t);
      return;
    }
    const i = r.players.indexOf(r.turn);
    r.turn = [...r.players.slice(i + 1), ...r.players.slice(0, i + 1)].find(
      (x) => !r.dead.includes(x),
    );
    r.news = "";
    r.target = null;
    delete r.kiss;
    phase(r, "ready", 15, t);
  }
}
export function play(r, id, input, t, people) {
  required(
    input.nonce === r.nonce &&
      alive(r).includes(id) &&
      (!r.until || t < r.until) &&
      !Object.hasOwn(r.actions, id),
  );
  const p = r.phase,
    v = input.value;
  if (p === "wait") {
    required(
      v === "start" &&
        canStart(r, people) &&
        (!r.meta?.manual || r.meta.owner === id),
    );
    start(r, t, people);
    return;
  }
  if (p === "ready") {
    required(id === r.turn && v === "spin");
    r.target = rand(
      alive(r).filter((x) => people[x].gender !== people[id].gender),
    );
    r.miss[id] = 0;
    phase(r, "spin", 10, t);
    return;
  }
  let who = [];
  if (p === "choice") {
    who = [r.turn, r.target];
    required(typeof v === "boolean");
  } else if (p === "select") {
    who = r.players;
    required(
      Array.isArray(v) &&
        v.length <= 5 &&
        new Set(v).size === v.length &&
        v.every(
          (x) =>
            r.players.includes(x) && people[x].gender !== people[id].gender,
        ),
    );
  } else if (p === "rate") {
    who = r.pairs[0];
    required(Number.isInteger(v) && v >= 1 && v <= 5);
  } else if (r.kind === "mafia") {
    who = actors(r);
    required(
      targets(r, id).includes(v) || (["vote", "again"].includes(p) && v === -1),
    );
  }
  required(who.includes(id));
  if (p === "select" && input.draft === true) {
    if (v.length) r.drafts[id] = v;
    else delete r.drafts[id];
    return;
  }
  r.actions[id] = v;
  if (who.every((x) => Object.hasOwn(r.actions, x))) progress(r, t, people);
}
export function leave(r, id, t, people) {
  if (r.phase === "wait") {
    r.players = r.players.filter((x) => x !== id);
    return;
  }
  if (!r.left.includes(id)) r.left.push(id);
  if (!r.dead.includes(id)) r.dead.push(id);
  if (r.phase === "end") return;
  if (r.kind === "mafia") {
    delete r.actions[id];
    if (r.phase === "count") {
      r.news = "Игрок вышел";
      phase(r, "end", 3, t);
    } else win(r, t);
  }
  if (r.kind === "bottle") {
    if (!canStart({ ...r, players: alive(r) }, people)) {
      r.news = "Недостаточно участников";
      phase(r, "end", 4, t);
    } else if (r.phase !== "result" && [r.turn, r.target].includes(id)) {
      phase(r, "result", 2, t);
      r.news = "Игрок вышел";
    }
  }
}
export function channel(r, id) {
  if (r.kind !== "mafia" || ["wait", "count", "end"].includes(r.phase))
    return "room";
  if (r.dead.includes(id)) return "dead";
  if (r.phase === "attack" && mob(r, id)) return "team";
  if (
    ["day", "tie"].includes(r.phase) ||
    (r.phase === "word" && r.nominee === id)
  )
    return "room";
  return "";
}
export function view(r, id, people) {
  const p = r.phase,
    team = channel(r, id),
    pair = r.pairs[0] || [],
    own = pair.includes(id);
  const visible = r.players.filter(
    (x) =>
      p === "end" ||
      r.dead.includes(x) ||
      (!["count", "wait"].includes(p) &&
        (x === id || (mob(r, id) && mob(r, x)))),
  );
  return {
    id: r.id,
    kind: r.kind,
    phase: p,
    nonce: r.nonce,
    label: r.kind === "mafia" ? labels[p] : undefined,
    until: r.until,
    players: r.players,
    dead: r.dead,
    day: r.day,
    turn: r.turn,
    target: r.target,
    kiss: p === "result" ? r.kiss : undefined,
    roomChat: r.kind === "bottle" ? (r.roomChat ?? []) : undefined,
    news: r.news,
    channel: team,
    log: r.log
      .filter((m) => m.channel === "room" || m.channel === team)
      .slice(-40),
    done: Object.hasOwn(r.actions, id),
    canStart: p === "wait" && canStart(r, people),
    choices: actors(r).includes(id) ? targets(r, id) : [],
    acting: actors(r).includes(id),
    roles: Object.fromEntries(visible.map((x) => [x, r.roles[x]])),
    note: r.notes[id],
    votes: r.votes,
    teamVotes: team === "team" ? r.actions : undefined,
    selected: r.selected,
    draft: r.drafts?.[id],
    pair: own ? pair : [],
    scores: own && p === "scores" ? r.ratings : undefined,
  };
}

// Negative seats belong only to this table. -1 is reserved for abstention.
export function practiceGame(kind, id, gender, t) {
  const r = create(kind, t);
  r.practice = true;
  r.spectators = [];
  r.meta = {
    capacity: 10,
    theme: 0,
    owner: 0,
    invited: [],
    number: 0,
    title: "Игра с ботами",
  };
  r.bots = {};
  r.players.push(id);
  [
    "Лера",
    "Марк",
    "Аня",
    "Лев",
    "Мира",
    "Макс",
    "Соня",
    "Илья",
    "Кира",
  ].forEach((name, i) => {
    const seat = -2 - i;
    r.players.push(seat);
    r.bots[seat] = {
      name,
      gender: i % 2 ? "m" : "f",
      color: i % 2 ? "#a1bcff" : "#f7a9dc",
    };
  });
  r.humanGender = gender === "f" ? "f" : "m";
  r.seats = { ...r.bots, [id]: { gender: r.humanGender } };
  start(r, t, r.seats);
  return r;
}
export function tickPractice(r, t) {
  if (r.phase === "end") return false;
  if (t >= r.until) {
    progress(r, t, r.seats);
    return true;
  }
  if (!r.botAt || t < r.botAt) return false;
  r.botAt = 0;
  const nonce = r.nonce;
  let changed = false;
  for (const seat of alive(r)) {
    if (seat >= 0 || Object.hasOwn(r.actions, seat)) continue;
    let value;
    if (r.phase === "ready" && r.turn === seat) value = "spin";
    else if (r.phase === "choice" && [r.turn, r.target].includes(seat))
      value = !!randomInt(2);
    else if (r.phase === "select")
      value = [
        rand(
          r.players.filter((x) => r.seats[x].gender !== r.seats[seat].gender),
        ),
      ];
    else if (r.phase === "rate" && r.pairs[0].includes(seat))
      value = randomInt(1, 6);
    else if (r.kind === "mafia" && actors(r).includes(seat)) {
      const options = targets(r, seat);
      if (!options.length) continue;
      value = rand(options);
    } else continue;
    play(r, seat, { nonce, value }, t, r.seats);
    changed = true;
    if (nonce !== r.nonce) break;
  }
  return changed;
}

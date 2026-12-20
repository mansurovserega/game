export const roles = [
  "Дон",
  "Мафия",
  "Комиссар",
  "Доктор",
  "Мирный житель",
] as const;
export type Role = (typeof roles)[number];
export const durations = {
  count: 5,
  deal: 5,
  attack: 20,
  don: 10,
  check: 10,
  heal: 10,
  dawn: 5,
  day: 60,
  vote: 20,
  tie: 15,
  again: 10,
  word: 15,
  verdict: 5,
  end: 10,
};
export type Phase = keyof typeof durations;
export const labels: Record<Phase, string> = {
  count: "До начала",
  deal: "Распределение ролей",
  attack: "Выбор мафии",
  don: "Проверка дона",
  check: "Проверка комиссара",
  heal: "Лечение",
  dawn: "Рассвет",
  day: "Обсуждение",
  vote: "Голосование",
  tie: "Повторное обсуждение",
  again: "Переголосование",
  word: "Последнее слово",
  verdict: "Итоги голосования",
  end: "Игра завершена",
};
export const evil = (r: Role) => r === "Мафия" || r === "Дон";
export function mix<T>(input: T[]) {
  const a = input.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function deal(n: number): Role[] {
  if (![6, 8, 10, 12].includes(n)) throw Error("Invalid size");
  const deck: Role[] = ["Комиссар", "Доктор", "Мафия"];
  if (n >= 8) deck.push("Дон");
  if (n >= 10) deck.push("Мафия");
  if (n === 12) deck.push("Мафия");
  while (deck.length < n) deck.push("Мирный житель");
  return mix(deck);
}
type Votes = Record<number, number>;
export function leaders(v: Votes) {
  const totals = new Map<number, number>();
  for (const id of Object.values(v))
    if (id !== -1) totals.set(id, (totals.get(id) || 0) + 1);
  const high = Math.max(...totals.values());
  return [...totals.keys()].filter((i) => totals.get(i) === high);
}
export function newGame(ids: number[], time: number, watch = false) {
  const deck = deal(ids.length);
  return {
    ids,
    deck,
    me: ids.indexOf(9),
    phase: (watch ? "day" : "count") as Phase,
    day: 1,
    started: time,
    until: time + (watch ? 60 : 5) * 1000,
    dead: [] as number[],
    miss: 0,
    choice: null as number | null,
    attack: -1,
    heal: -1,
    nominee: -1,
    tied: [] as number[],
    votes: {} as Votes,
    teamVotes: {} as Votes,
    notes: [] as string[],
    news: "",
    winner: "",
    checks: 0,
    saves: 0,
    removed: false,
    finished: 0,
  };
}
export type Game = ReturnType<typeof newGame>;
export const alive = (g: Game) =>
  g.ids.map((_, i) => i).filter((i) => !g.dead.includes(i));
export function outcome(g: Game) {
  const live = alive(g),
    red = live.filter((i) => evil(g.deck[i])).length;
  return !red ? "Город" : red * 2 >= live.length ? "Мафия" : "";
}
export function actors(g: Game) {
  return alive(g).filter((i) => {
    const role = g.deck[i];
    switch (g.phase) {
      case "attack":
        return evil(role);
      case "don":
        return role === "Дон";
      case "check":
        return role === "Комиссар";
      case "heal":
        return role === "Доктор";
      case "vote":
      case "again":
        return true;
      default:
        return false;
    }
  });
}
export function targets(g: Game, i: number) {
  return alive(g).filter((j) => {
    if (g.phase === "heal") return j !== g.heal;
    if (i === j) return false;
    if (g.phase === "attack") return !evil(g.deck[j]);
    if (g.phase === "again") return g.tied.includes(j);
    return true;
  });
}
export function attackTarget(g: Game) {
  const tops = leaders(g.teamVotes);
  const don = g.teamVotes[g.deck.indexOf("Дон")];
  return tops.length === 1 ? tops[0] : tops.includes(don) ? don : -1;
}
export function advance(prev: Game, time: number) {
  const g = structuredClone(prev),
    { me, phase, choice } = g;
  if (phase === "end") return g;
  const randomTarget = (i: number) => mix(targets(g, i))[0] ?? -1;
  const move = (p: Phase) => {
    g.phase = p;
    g.until = time + durations[p] * 1000;
    g.choice = null;
    if (p === "attack") {
      g.teamVotes = {};
      g.tied = [];
      g.votes = {};
      g.nominee = -1;
      for (const i of actors(g)) if (i !== me) g.teamVotes[i] = randomTarget(i);
    }
    return g;
  };
  const end = () => {
    g.winner = outcome(g);
    g.finished = time;
    return move("end");
  };
  const kill = (i: number) => {
    if (i >= 0 && !g.dead.includes(i)) g.dead.push(i);
  };
  const needed = actors(g).includes(me);
  if (needed) {
    g.miss = choice === null ? g.miss + 1 : 0;
    if (g.miss >= 2) {
      kill(me);
      g.removed = true;
      delete g.teamVotes[me];
      if (outcome(g)) return end();
    }
  }
  const night = (from: number) => {
    const order: Phase[] = ["don", "check", "heal"];
    for (const p of order.slice(from)) {
      if (actors({ ...g, phase: p }).length) return move(p);
    }
    const victim = g.attack;
    if (victim >= 0 && victim === g.heal) g.saves++;
    g.news = "Этой ночью никто не покинул город";
    if (victim >= 0 && victim !== g.heal && !g.dead.includes(victim)) {
      kill(victim);
      g.news = "Выбыл №" + (victim + 1) + " · " + g.deck[victim];
    }
    return move("dawn");
  };
  switch (phase) {
    case "count":
      return move("deal");
    case "deal":
      return move("attack");
    case "attack":
      if (needed && choice !== null) g.teamVotes[me] = choice;
      g.attack = attackTarget(g);
      return night(0);
    case "don":
    case "check":
      if (phase === "check" && (!needed || choice !== null)) g.checks++;
      if (needed && choice !== null) {
        const found =
          phase === "don"
            ? g.deck[choice] === "Комиссар"
            : evil(g.deck[choice]);
        g.notes.push(
          "Ночь " +
            g.day +
            " · №" +
            (choice + 1) +
            " · " +
            (found ? "" : "не ") +
            (phase === "don" ? "комиссар" : "мафия"),
        );
      }
      return night(phase === "don" ? 1 : 2);
    case "heal":
      g.heal = needed ? (choice ?? -1) : randomTarget(actors(g)[0]);
      return night(3);
    case "dawn":
      return outcome(g) ? end() : move("day");
    case "day":
      return move("vote");
    case "tie":
      return move("again");
    case "vote":
    case "again": {
      g.votes = {};
      for (const i of alive(g)) {
        if (i !== me) g.votes[i] = randomTarget(i);
        else if (choice !== null) g.votes[i] = choice;
      }
      const top = leaders(g.votes);
      if (top.length === 1) {
        g.nominee = top[0];
        g.news = "Последнее слово №" + (g.nominee + 1);
        return move("word");
      }
      if (top.length > 1 && phase === "vote") {
        g.tied = top;
        g.news = "Равенство · " + top.map((i) => "№" + (i + 1)).join(", ");
        return move("tie");
      }
      g.news = "Никто не исключён";
      return move("verdict");
    }
    case "word":
      kill(g.nominee);
      g.news = "Выбыл №" + (g.nominee + 1) + " · " + g.deck[g.nominee];
      return move("verdict");
    case "verdict":
      if (outcome(g)) return end();
      g.day++;
      return move("attack");
  }
}

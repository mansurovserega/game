import { randomUUID, randomInt } from "node:crypto";

// Each seat has a separate clock. Never wait for a reciprocal score
// before letting a player rate the next person.
function stage(a, phase, t, ms) {
  Object.assign(a, { phase, until: t + ms, nonce: randomUUID() });
}
export function startRatings(r, t) {
  r.tracks = {};
  for (const id of r.players) {
    const matches = r.players.filter(
      (x) => r.selected[id]?.includes(x) && r.selected[x]?.includes(id),
    );
    matches.sort(
      (a, b) =>
        r.selected[a].filter((y) => r.selected[y]?.includes(a)).length -
        r.selected[b].filter((y) => r.selected[y]?.includes(b)).length,
    );
    const a = (r.tracks[id] = { matches, index: 0, given: {}, exchanged: [] });
    if (!matches.length) stage(a, "finished", t, 0);
    else stage(a, "rate", t, 10000);
  }
  r.phase = "rating";
  advance(r, t);
}
function receive(r, id, x, value) {
  const a = r.tracks[id];
  a.given[x] = value;
  // Keep incoming points out of profile totals until both sides have finished.
  if (!r.practice && Object.hasOwn(r.tracks[x].given, id)) {
    for (const [from, to] of [
      [id, x],
      [x, id],
    ]) {
      const stars = r.tracks[from].given[to];
      if (stars !== null)
        (r.metrics ??= []).push([r.id + "-" + from, to, 8, (stars - 1) * 25]);
    }
  }
}
export function rate(r, id, b, t) {
  const a = r.tracks[id];
  if (
    !a ||
    a.phase !== "rate" ||
    a.nonce !== b.nonce ||
    t >= a.until ||
    !Number.isInteger(b.value) ||
    b.value < 1 ||
    b.value > 5 ||
    r.left.includes(id)
  )
    throw Error("Оценка недоступна");
  receive(r, id, a.matches[a.index], b.value);
  advance(r, t);
}
export function advance(r, t) {
  let next = Infinity;
  for (const id of r.players) {
    const a = r.tracks[id];
    if (a.phase !== "rate") continue;
    const x = a.matches[a.index];
    if (r.left.includes(id)) {
      while (a.index < a.matches.length)
        receive(r, id, a.matches[a.index++], null);
      stage(a, "pending", t, 0);
      continue;
    }
    if (id < 0) receive(r, id, x, randomInt(1, 6));
    else if (t >= a.until) receive(r, id, x, null);
    else if (!Object.hasOwn(a.given, x)) continue;
    a.index++;
    stage(a, a.index < a.matches.length ? "rate" : "pending", t, 10000);
  }
  for (const id of r.players) {
    const a = r.tracks[id];
    if (a.phase === "scores" && t >= a.until) {
      a.exchanged.push(a.partner);
      stage(a, "pending", t, 0);
    }
    if (a.phase === "pending") {
      const x = a.matches.find(
        (x) => !a.exchanged.includes(x) && Object.hasOwn(r.tracks[x].given, id),
      );
      if (x !== undefined) {
        a.partner = x;
        stage(a, "scores", t, 2000);
      } else if (a.exchanged.length === a.matches.length)
        stage(a, "summary", t, 3000);
    }
    if (a.phase === "summary" && t >= a.until) stage(a, "finished", t, 0);
    if (a.phase === "finished") {
      if (id > 0 && !r.left.includes(id) && !a.released)
        next = Math.min(next, t + 1);
    } else if (a.phase !== "pending")
      next = Math.min(next, id < 0 && a.phase === "rate" ? t + 200 : a.until);
  }
  r.until = Number.isFinite(next) ? next : 0;
  if (
    r.practice &&
    r.tracks[r.players.find((x) => x > 0)].phase === "finished"
  ) {
    r.phase = "end";
    r.until = t + 300;
  }
}
export function arrowView(r, id) {
  const a = r.tracks?.[id];
  const shown = a
    ? [...a.exchanged, ...(a.phase === "scores" ? [a.partner] : [])]
    : [];
  const ratings = Object.fromEntries(
    shown.map((x) => [x, [a.given[x], r.tracks[x].given[id]]]),
  );
  return {
    ready: Object.keys(r.phase === "select" ? r.actions : r.selected).map(
      Number,
    ),
    draft: r.actions[id] ?? r.drafts[id],
    previous: ["wait", "paused"].includes(r.phase)
      ? r.previous?.[id]
      : undefined,
    ...(a && {
      phase: a.phase,
      nonce: a.nonce,
      until: ["pending", "finished"].includes(a.phase) ? 0 : a.until,
      review: a.review,
      matches: a.matches,
      index: a.index,
      ratings,
      partner: a.phase === "scores" ? a.partner : a.matches[a.index],
    }),
  };
}

// The live snapshot, profile ledger and round archive share the caller's transaction.
export async function archiveArrows(r, run, closing = false) {
  if (r.kind !== "arrows" || r.practice || ["wait", "paused"].includes(r.phase))
    return;
  async function batch(table, values) {
    if (!values.length) return;
    const tuple = "(" + values[0].map(() => "?").join(",") + ")";
    await run(
      "INSERT INTO orbita." +
        table +
        " VALUES " +
        values.map(() => tuple).join(",") +
        " ON CONFLICT DO NOTHING",
      ...values.flat(),
    );
  }
  if (!r.archived) {
    await batch("arrows_games", [[r.id, r.started ?? Date.now(), "SELECTING"]]);
    await batch(
      "arrows_participants",
      r.players.map((x, i) => [r.id, x, i]),
    );
    r.archived = true;
  }
  if (!r.savedSelections && r.phase !== "select") {
    await batch(
      "arrows_selections",
      r.players.flatMap((x) => (r.selected[x] ?? []).map((y) => [r.id, x, y])),
    );
    await batch(
      "arrows_matches",
      r.pairs.map(([x, y]) => [r.id, x, y]),
    );
    r.savedSelections = true;
  }
  if (r.tracks) {
    const rows = [];
    for (const x of r.players) {
      const a = r.tracks[x];
      for (const [key, v] of Object.entries(a.given)) {
        if ((a.saved ??= []).includes(key)) continue;
        rows.push([r.id, x, Number(key), v]);
        a.saved.push(key);
      }
    }
    await batch("arrows_ratings", rows);
    await batch(
      "arrows_rewards",
      (r.metrics ?? [])
        .filter((m) => m[2] === 8)
        .map(([key, y, , points]) => [
          r.id,
          Number(key.slice(r.id.length + 1)),
          y,
          points,
        ]),
    );
  }
  const status = closing
    ? r.phase === "select"
      ? "CANCELLED"
      : "COMPLETED"
    : r.phase.toUpperCase();
  if (r.savedPhase !== status) {
    await run(
      "UPDATE orbita.arrows_games SET status=? WHERE id=?",
      status,
      r.id,
    );
    r.savedPhase = status;
  }
  if (r.metrics?.length) {
    const ids = [...new Set(r.metrics.map((x) => x[1]))];
    const vals = ids.map((id) => [
      id,
      ...[4, 7, 6, 5, 8].map((k) =>
        r.metrics
          .filter((m) => m[1] === id && m[2] === k)
          .reduce((n, m) => n + m[3], 0),
      ),
    ]);
    await run(
      "INSERT INTO orbita.arrows_statistics AS a VALUES " +
        vals.map(() => "(?,?,?,?,?,?)").join(",") +
        " ON CONFLICT(uid) DO UPDATE SET played=a.played+excluded.played,sent=a.sent+excluded.sent,received=a.received+excluded.received,mutual=a.mutual+excluded.mutual,sympathy=a.sympathy+excluded.sympathy",
      ...vals.flat(),
    );
  }
}

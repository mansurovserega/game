import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync, mkdirSync } from "node:fs";
import pg from "pg";
import { rootCertificates } from "node:tls";
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const url = process.env.DATABASE_URL?.trim();
export const database = url ? "postgresql" : "sqlite";
let pool, sqlite;
const context = new AsyncLocalStorage();
const report = (e) =>
  console.error(
    "ORBITA database error",
    /^[A-Z0-9_]+$/.test(e?.code) ? e.code : "connection failed",
  );
if (url) {
  try {
    const parsed = new URL(url);
    if (!["postgresql:", "postgres:"].includes(parsed.protocol)) throw Error();
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    const customCA = process.env.DATABASE_CA_CERT?.replaceAll("\\n", "\n");
    // https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
    const ca =
      customCA ||
      (/\.supabase\.(com|co)$/.test(parsed.hostname)
        ? [...rootCertificates, read("supabase-ca.crt")]
        : undefined);
    pg.types.setTypeParser(20, Number);
    pool = new pg.Pool({
      host: parsed.hostname,
      port: Number(parsed.port || 5432),
      database: decodeURIComponent(parsed.pathname.slice(1)) || "postgres",
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      ssl: local ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
      max: 5,
      connectionTimeoutMillis: 12000,
      idleTimeoutMillis: 20000,
      query_timeout: 15000,
    });
    pool.on("error", report);
    await tx(() => context.getStore().query(read("postgres.sql")));
  } catch (e) {
    report(e);
    throw Error(
      "PostgreSQL initialization failed. Check DATABASE_URL, TLS and schema permissions.",
    );
  }
} else {
  const { DatabaseSync } = await import("node:sqlite");
  const dir = process.env.DATA_DIR || "data";
  mkdirSync(dir, { recursive: true });
  sqlite = new DatabaseSync(dir + "/orbita.sqlite");
  sqlite.exec(read("sqlite.sql"));
  if (
    !sqlite
      .prepare("PRAGMA table_info(arrows_selections)")
      .all()
      .some((c) => c.name === "quantity")
  )
    sqlite.exec(
      "ALTER TABLE arrows_selections ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity BETWEEN 1 AND 10)",
    );
  if (
    !sqlite
      .prepare("PRAGMA table_info(chat_reports)")
      .all()
      .some((c) => c.name === "reason")
  )
    sqlite.exec("ALTER TABLE chat_reports ADD COLUMN reason TEXT");
  for (const table of ["messages", "topic_messages"]) {
    if (
      !sqlite
        .prepare("PRAGMA table_info(" + table + ")")
        .all()
        .some((c) => c.name === "reply_to")
    )
      sqlite.exec(
        "ALTER TABLE " +
          table +
          " ADD COLUMN reply_to INTEGER REFERENCES account(id)",
      );
  }
}
const localSQL = (q) => q.replaceAll("orbita.", "");
async function query(q, args) {
  let i = 0;
  return (context.getStore() || pool).query(
    q.replaceAll("?", () => "$" + ++i),
    args,
  );
}
export async function all(q, ...args) {
  return sqlite
    ? sqlite.prepare(localSQL(q)).all(...args)
    : (await query(q, args)).rows;
}
export async function one(q, ...args) {
  return (await all(q, ...args))[0];
}
export async function run(q, ...args) {
  if (sqlite) return sqlite.prepare(localSQL(q)).run(...args);
  return { changes: (await query(q, args)).rowCount };
}
export async function tx(f) {
  if (context.getStore()) return f();
  const client = pool ? await pool.connect() : sqlite;
  const exec = (sql) => (pool ? client.query(sql) : client.exec(sql));
  let broken = false;
  try {
    await exec(pool ? "BEGIN" : "BEGIN IMMEDIATE");
    const result = await context.run(client, f);
    await exec("COMMIT");
    return result;
  } catch (e) {
    try {
      await exec("ROLLBACK");
    } catch {
      broken = true;
    }
    throw e;
  } finally {
    if (pool) client.release(broken);
  }
}
// Keep socket actions and the game clock ordered across asynchronous writes.
// Preserve old game posts under archive-only IDs. Never remap game restriction masks.
await tx(async () => {
  if (
    !(
      await run(
        "INSERT INTO orbita.chat_migrations VALUES('space-eight') ON CONFLICT DO NOTHING",
      )
    ).changes
  )
    return;
  if (sqlite)
    sqlite.exec(
      "CREATE TABLE space_posts(id INTEGER PRIMARY KEY,topic INTEGER NOT NULL CHECK(topic BETWEEN 1 AND 7 OR topic BETWEEN 104 AND 106),sender INTEGER NOT NULL REFERENCES account(id),body TEXT NOT NULL,stamp BIGINT NOT NULL,reply_to INTEGER REFERENCES account(id)); INSERT INTO space_posts SELECT id,topic,sender,body,stamp,reply_to FROM topic_messages; DROP TABLE topic_messages; ALTER TABLE space_posts RENAME TO topic_messages; CREATE INDEX topic_history ON topic_messages(topic,id);",
    );
  else {
    await run(
      "ALTER TABLE orbita.topic_messages DROP CONSTRAINT IF EXISTS topic_messages_topic_check",
    );
    await run(
      "ALTER TABLE orbita.topic_messages ADD CONSTRAINT topic_messages_topic_check CHECK(topic BETWEEN 1 AND 7 OR topic BETWEEN 104 AND 106)",
    );
  }
  for (const [table, col, extra] of [
    ["topic_messages", "topic"],
    ["chat_reports", "topic"],
    ["hidden_posts", "topic"],
    ["staff_cases", "topic"],
    ["restrictions", "topic", " AND kind='mute'"],
    ["staff", "scope", " AND level=1"],
  ]) {
    await run(
      "UPDATE orbita." +
        table +
        " SET " +
        col +
        "=CASE " +
        col +
        " WHEN 1 THEN 2 WHEN 2 THEN 1 WHEN 3 THEN 2 ELSE " +
        col +
        "+100 END WHERE " +
        col +
        " BETWEEN 1 AND 6" +
        (extra || ""),
    );
  }
});
await tx(async () => {
  if (
    !(
      await run(
        "INSERT INTO orbita.chat_migrations VALUES('mute-notices-v1') ON CONFLICT DO NOTHING",
      )
    ).changes
  )
    return;
  await run(
    "ALTER TABLE orbita.messages ADD COLUMN is_notice INTEGER NOT NULL DEFAULT 0",
  );
  await run(
    "ALTER TABLE orbita.topic_messages ADD COLUMN is_notice INTEGER NOT NULL DEFAULT 0",
  );
  await run(
    "ALTER TABLE orbita.restrictions ADD COLUMN notice_seen INTEGER NOT NULL DEFAULT 0",
  );
});
// The original game channels remain archived under 104–106.
await tx(async () => {
  if (
    !(
      await run(
        "INSERT INTO orbita.chat_migrations VALUES('eclipse-8') ON CONFLICT DO NOTHING",
      )
    ).changes
  )
    return;
  if (sqlite)
    sqlite.exec(`
 CREATE TABLE eclipse_posts(id INTEGER PRIMARY KEY,topic INTEGER NOT NULL CHECK(topic BETWEEN 1 AND 8 OR topic BETWEEN 104 AND 106),sender INTEGER NOT NULL REFERENCES account(id),body TEXT NOT NULL,stamp BIGINT NOT NULL,reply_to INTEGER REFERENCES account(id),is_notice INTEGER NOT NULL DEFAULT 0);
 INSERT INTO eclipse_posts SELECT id,topic,sender,body,stamp,reply_to,is_notice FROM topic_messages;
 DROP TABLE topic_messages;
 ALTER TABLE eclipse_posts RENAME TO topic_messages;
 CREATE INDEX topic_history ON topic_messages(topic,id);`);
  else {
    await run(
      "ALTER TABLE orbita.topic_messages DROP CONSTRAINT IF EXISTS topic_messages_topic_check",
    );
    await run(
      "ALTER TABLE orbita.topic_messages ADD CONSTRAINT topic_messages_topic_check CHECK(topic BETWEEN 1 AND 8 OR topic BETWEEN 104 AND 106)",
    );
  }
});
let tail = Promise.resolve();
export function serial(f) {
  const result = tail.then(() => context.exit(f));
  tail = result.catch(() => {});
  return result;
}

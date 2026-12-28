const { Pool } = require("pg");
let pool;
function databaseConnection(env = process.env) {
  if (env.VERCEL === "1" && env.VERCEL_ENV !== "production") {
    // Review branches must never fall back to the live connection.
    const preview = env.EDUTEND_PREVIEW_DATABASE_URL;
    if (
      env.EDUTEND_PREVIEW_DB_APPROVAL !== "approved" ||
      !preview ||
      preview === env.EDUTEND_DATABASE_URL ||
      preview === env.DATABASE_URL
    )
      return null;
    return preview;
  }
  return env.EDUTEND_DATABASE_URL || env.DATABASE_URL || null;
}
function db() {
  const connectionString = databaseConnection();
  if (!connectionString)
    throw Object.assign(Error("Database setup required"), { status: 503 });
  if (pool) return pool;
  pool = new Pool({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    statement_timeout: 8000,
  });
  pool.on("error", (e) =>
    console.error("Idle database connection closed", e.code || e.name),
  );
  return pool;
}
async function tx(fn, { readOnly = false, snapshot = false } = {}) {
  const c = await db().connect();
  try {
    await c.query(
      snapshot
        ? "BEGIN ISOLATION LEVEL REPEATABLE READ" +
            (readOnly ? " READ ONLY" : "")
        : readOnly
          ? "BEGIN READ ONLY"
          : "BEGIN",
    );
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
async function close() {
  if (pool) {
    const current = pool;
    pool = undefined;
    await current.end();
  }
}
module.exports = { db, tx, databaseConnection, close };

const test = require("node:test"),
  assert = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");
const { release } = require("../scripts/verify-db");
test("production upgrade, rollback on failure, authenticated workflows and safe reruns", async (t) => {
  const c = new PGlite();
  t.after(() => c.close());
  const sql = require("node:fs").readFileSync("db/schema.sql", "utf8");
  await c.exec(
    sql.split("ALTER TABLE institutions")[0] +
      "INSERT INTO institutions(name) VALUES('Existing campus'); COMMIT;",
  );
  await assert.rejects(
    release(c, async (sql) => {
      await c.exec(sql);
      if (sql.includes("class_results"))
        throw Error("intentional interruption");
    }),
    /intentional interruption/,
  );
  assert.equal(
    (await c.query("SELECT to_regclass('public.revisions') AS name")).rows[0]
      .name,
    null,
  );
  assert.deepEqual(await release(c, (sql) => c.exec(sql)), {
    installed: false,
    legacy: false,
  });
  assert.deepEqual(await release(c, (sql) => c.exec(sql)), {
    installed: true,
    legacy: false,
  });
  assert.equal(
    (await c.query("SELECT name FROM public.edutend_before_v3_institutions"))
      .rows[0].name,
    "Existing campus",
  );
  assert.equal((await c.query("SELECT * FROM users")).rows.length, 0);
});
test("owner connection must use the configured EdUTEND Neon endpoint and database", () => {
  const { migrationURL } = require("../scripts/verify-db");
  const app = "postgres://ep-unit-pooler.region.neon.tech:5432/attendance";
  const direct = "postgres://ep-unit.region.neon.tech/default";
  assert.equal(new URL(migrationURL(app, direct)).pathname, "/attendance");
  assert.throws(() =>
    migrationURL(app, "postgres://ep-other.region.neon.tech/default"),
  );
});
test("production readiness is read-only and checks the existing revision and capabilities", async (t) => {
  const c = new PGlite();
  t.after(() => c.close());
  await c.exec(require("fs").readFileSync("db/schema.sql", "utf8"));
  const check = require("../scripts/check-db-readiness").check;
  const before = (await c.query("SELECT count(*)::int n FROM institutions"))
    .rows[0].n;
  const result = await c.transaction(async (tx) => {
    await tx.query("SET TRANSACTION READ ONLY");
    return check(tx);
  });
  assert.equal(result.revision, 6);
  assert(result.tables >= 19);
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM institutions")).rows[0].n,
    before,
  );
  await c.query("DELETE FROM revisions WHERE version=6");
  await assert.rejects(check(c), /schema revision 6/);
});

test("Vercel review preview never inherits the production database connection", () => {
  const { databaseConnection } = require("../lib/db");
  const live = "postgresql://example.invalid/live",
    preview = "postgresql://example.invalid/isolated";
  const env = {
    VERCEL: "1",
    VERCEL_ENV: "preview",
    EDUTEND_DATABASE_URL: live,
    DATABASE_URL: live,
  };
  assert.equal(databaseConnection(env), null);
  assert.equal(
    databaseConnection({ ...env, EDUTEND_PREVIEW_DB_APPROVAL: "approved" }),
    null,
  );
  assert.equal(
    databaseConnection({
      ...env,
      EDUTEND_PREVIEW_DB_APPROVAL: "approved",
      EDUTEND_PREVIEW_DATABASE_URL: live,
    }),
    null,
  );
  assert.equal(
    databaseConnection({
      ...env,
      EDUTEND_PREVIEW_DB_APPROVAL: "approved",
      EDUTEND_PREVIEW_DATABASE_URL: preview,
    }),
    preview,
  );
  assert.equal(databaseConnection({ ...env, VERCEL_ENV: "production" }), live);
});

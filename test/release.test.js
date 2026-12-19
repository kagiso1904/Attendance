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

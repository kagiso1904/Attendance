// Only run this entry point as a separate Node process. No credentials leave the database connection.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const database = require("../lib/db");
const security = require("../lib/security");
const tables = [
  "institutions",
  "users",
  "modules",
  "enrolments",
  "class_sessions",
  "attendance",
  "absence_requests",
  "audit_logs",
];
const schema = fs
  .readFileSync("db/schema.sql", "utf8")
  .replace(/^BEGIN;/, "")
  .replace(/COMMIT;\s*$/, "");
async function rehearsal(c) {
  const pool = database.db,
    tx = database.tx;
  const path = require.resolve("../api");
  const previous = require.cache[path];
  delete require.cache[path];
  database.db = () => c;
  database.tx = async (fn) => {
    await c.query("SAVEPOINT role_action");
    try {
      const result = await fn(c);
      await c.query("RELEASE SAVEPOINT role_action");
      return result;
    } catch (error) {
      await c.query("ROLLBACK TO SAVEPOINT role_action");
      throw error;
    }
  };
  try {
    const handler = require("../api");
    const institution = (
      await c.query(
        "INSERT INTO institutions(name) VALUES('Temporary verification') RETURNING id",
      )
    ).rows[0].id;
    async function client(role) {
      const email = security.random() + "@example.invalid",
        password = security.random();
      const user = (
        await c.query(
          "INSERT INTO users(institution_id,email,name,role,password_hash,must_change) VALUES($1,$2,$3,$3,$4,false) RETURNING id",
          [institution, email, role, await security.hashPassword(password)],
        )
      ).rows[0];
      let cookie = "";
      const call = async (action, fields = {}, expected = 200) => {
        let status, body;
        await handler(
          {
            method: "POST",
            headers: {
              cookie,
              host: "test.invalid",
              origin: "https://test.invalid",
              "content-type": "application/json",
            },
            body: { action, ...fields },
          },
          {
            setHeader(k, v) {
              if (k === "Set-Cookie") cookie = v.split(";")[0];
            },
            status(n) {
              status = n;
              return this;
            },
            json(v) {
              body = v;
            },
          },
        );
        assert.equal(status, expected, action + " verification failed");
        return body;
      };
      await call("login", { email, password });
      assert.equal((await call("me")).role, role);
      return Object.assign(call, { id: user.id });
    }
    const admin = await client("admin"),
      staff = await client("lecturer"),
      student = await client("student");
    const { id: module } = await admin("module.create", {
      lecturer: staff.id,
      code: "QA",
      title: "Check",
      department: "QA",
      term: "QA",
    });
    await admin("enrol", { module, student: student.id });
    const { id: session } = await staff("session.create", {
      module,
      label: "Verification",
      minutes: 30,
      late: 10,
    });
    await student("qr", { session }, 403);
    const { token } = await staff("qr", { session });
    await student("checkin", { token });
    await student("checkin", { token }, 409);
    await staff("session.close", { session });
    await student("absence", { session, reason: "check" }, 409);
    assert.equal((await staff("roster", { session })).roster.length, 1);
    for (const call of [admin, staff, student]) {
      const result = await call("dashboard");
      assert.equal(result.report.length, 1);
      assert.equal(result.report[0].hits, 1);
      await call("logout");
    }
    return institution;
  } finally {
    database.db = pool;
    database.tx = tx;
    delete require.cache[path];
    if (previous) require.cache[path] = previous;
  }
}
async function release(c, exec = (sql) => c.query(sql), appRole) {
  let step = "begin";
  await c.query("BEGIN");
  try {
    await exec(
      "SET LOCAL lock_timeout = '4s'; SET LOCAL statement_timeout = '30s'; SET LOCAL search_path=public",
    );
    await c.query("SELECT pg_advisory_xact_lock(318093)");
    const found = (
      await c.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
      )
    ).rows.map((x) => x.table_name);
    const installed =
      found.includes("revisions") &&
      (await c.query("SELECT 1 FROM revisions WHERE version=3")).rows.length >
        0;
    if (!installed) {
      assert.ok(
        tables.every((t) => found.includes(t)) &&
          found.every((t) =>
            [...tables, "login_limits", "auth_sessions"].includes(t),
          ),
        "Expected a dedicated EdUTEND v2 database",
      );
      step = "lock";
      await c.query(
        "LOCK TABLE " + tables.join(",") + " IN SHARE ROW EXCLUSIVE MODE",
      );
      step = "snapshot";
      for (const t of tables) {
        await c.query(
          "CREATE TABLE public.edutend_before_v3_" +
            t +
            " AS TABLE public." +
            t,
        );
        await c.query(
          "REVOKE ALL ON public.edutend_before_v3_" + t + " FROM PUBLIC",
        );
        await c.query(
          "ALTER TABLE public.edutend_before_v3_" +
            t +
            " ENABLE ROW LEVEL SECURITY",
        );
      }
      step = "upgrade";
      await exec(schema);
      if (appRole) {
        step = "runtime-tables";
        const role = (
          await c.query("SELECT quote_ident($1::text) AS name", [appRole])
        ).rows[0].name;
        await c.query(
          "GRANT SELECT,INSERT,UPDATE ON teaching_rules,student_cases TO " +
            role,
        );
        await c.query(
          "GRANT SELECT,INSERT,UPDATE,DELETE ON duties,notices TO " + role,
        );
        await c.query("GRANT SELECT ON revisions,class_results TO " + role);
        await c.query(
          "GRANT SELECT,INSERT ON roster_members,followups TO " + role,
        );
        await c.query("GRANT SELECT,INSERT,UPDATE ON timetable TO " + role);
      }
      step = "compare";
      for (const t of tables) {
        const key = ["enrolments", "attendance"].includes(t)
          ? t === "enrolments"
            ? "module_id,student_id"
            : "session_id,student_id"
          : "id";
        const different = await c.query(
          "SELECT 1 FROM public.edutend_before_v3_" +
            t +
            " old FULL JOIN public." +
            t +
            " fresh USING (" +
            key +
            ") WHERE old IS NULL OR fresh IS NULL OR NOT (to_jsonb(fresh) @> to_jsonb(old)) LIMIT 1",
        );
        assert.equal(different.rows.length, 0, "Legacy data mismatch in " + t);
      }
      const missing = await c.query(
        "SELECT session_id,student_id FROM attendance EXCEPT SELECT session_id,student_id FROM roster_members LIMIT 1",
      );
      assert.equal(missing.rows.length, 0);
    }
    assert.equal(
      (await c.query("SELECT version FROM revisions WHERE version=4")).rows
        .length,
      1,
      "Apply the reviewed v4 migration before deployment",
    );
    assert.equal(
      (await c.query("SELECT version FROM revisions WHERE version=6")).rowCount,
      1,
      "Apply the reviewed v6 additions before deployment",
    );
    const history = await c.query(
      "SELECT EXISTS(SELECT FROM class_sessions WHERE reconstructed) AS legacy",
    );
    await c.query("SAVEPOINT smoke");
    step = "roles";
    const tenant = await rehearsal(c);
    await c.query("ROLLBACK TO SAVEPOINT smoke");
    assert.equal(
      (await c.query("SELECT 1 FROM institutions WHERE id=$1", [tenant])).rows
        .length,
      0,
    );
    await c.query("COMMIT");
    return { installed, legacy: history.rows[0].legacy };
  } catch (error) {
    error.phase = step;
    await c.query("ROLLBACK");
    throw error;
  }
}
function migrationURL(runtime, direct) {
  const url = new URL(runtime),
    admin = new URL(direct);
  const normal = (host) => host.replace(/-pooler\./, ".");
  if (
    !url.hostname.endsWith(".neon.tech") ||
    normal(url.hostname) !== normal(admin.hostname) ||
    (url.port || "5432") !== (admin.port || "5432") ||
    !url.pathname.slice(1)
  )
    throw Object.assign(Error("Neon endpoint mismatch"), {
      phase:
        normal(url.hostname) !== normal(admin.hostname)
          ? "different-endpoints"
          : "invalid-target",
    });
  admin.pathname = url.pathname;
  return admin.href;
}
async function main() {
  const pool = database.db();
  let owner;
  try {
    // Retry initial acquisition only. Never replay a migration or transaction.
    let client;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        client = await pool.connect();
        break;
      } catch (error) {
        error.phase = "runtime-connect";
        if (
          attempt === 3 ||
          !(
            /timeout|connection terminated/i.test(error.message) ||
            ["ETIMEDOUT", "ECONNRESET", "57P03"].includes(error.code)
          )
        )
          throw error;
        console.log("Retrying database connection before release checks");
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }
    try {
      const runtime = (
        await client.query(
          "SELECT current_database() AS name,current_user AS role,'public.institutions'::regclass::oid AS marker,has_schema_privilege(current_user,'public','CREATE') AS ddl,to_regclass('public.revisions') IS NOT NULL AS upgraded",
        )
      ).rows[0];
      let result;
      if (runtime.ddl || runtime.upgraded) result = await release(client);
      else {
        const connectionString = migrationURL(
          process.env.EDUTEND_DATABASE_URL || process.env.DATABASE_URL,
          process.env.EDUTEND_MIGRATION_URL ||
            process.env.DATABASE_URL_UNPOOLED,
        );
        owner = new (require("pg").Client)({
          connectionString,
          connectionTimeoutMillis: 8000,
        });
        await owner.connect();
        const target = (
          await owner.query(
            "SELECT current_database() AS name,'public.institutions'::regclass::oid AS marker",
          )
        ).rows[0];
        assert.equal(target.name, runtime.name);
        assert.equal(target.marker, runtime.marker);
        console.log(
          "EdUTEND migration endpoint and database identity verified",
        );
        result = await release(owner, undefined, runtime.role);
        // Recheck the committed schema through the normal application connection.
        await release(client);
      }
      console.log(
        result.installed
          ? "EdUTEND 6.0 schema verified"
          : "EdUTEND snapshot and migration verified",
      );
      console.log(
        "EdUTEND authenticated admin, lecturer and student checks passed; test changes rolled back",
      );
      console.log(
        result.legacy
          ? "EdUTEND historical roster review needed"
          : "EdUTEND no reconstructed rosters",
      );
    } finally {
      client.release();
    }
  } finally {
    if (owner) await owner.end();
    await pool.end();
  }
}
module.exports = { release, migrationURL };
if (require.main === module)
  (process.env.EDUTEND_REVIEWED_DB_MIGRATION === "approved"
    ? main()
    : Promise.reject(
        Object.assign(
          Error("Explicit reviewed database migration approval required"),
          { phase: "approval" },
        ),
      )
  ).catch((error) => {
    console.error(
      "EdUTEND release stopped",
      error.phase,
      error.code || error.name,
      error.routine,
    );
    process.exitCode = 1;
  });

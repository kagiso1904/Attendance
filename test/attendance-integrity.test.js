const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite"),
  s = require("../lib/security");
test("isolated PostgreSQL: simultaneous scans, stale correction, cancellation, repeat closure and tenant boundary", async (t) => {
  const c = new PGlite();
  t.after(() => c.close());
  await c.exec(fs.readFileSync("db/schema.sql", "utf8"));
  const db = require("../lib/db");
  db.db = () => c;
  db.tx = (fn) => c.transaction(fn);
  const handler = require("../api");
  const org = (
    await c.query(
      "INSERT INTO institutions(name) VALUES('Synthetic campus') RETURNING id",
    )
  ).rows[0].id;
  const otherOrg = (
    await c.query(
      "INSERT INTO institutions(name) VALUES('Isolated separate campus') RETURNING id",
    )
  ).rows[0].id;
  async function client(role, tenant = org) {
    const token = s.random(),
      name = role + "-" + token.slice(0, 8),
      uid = (
        await c.query(
          "INSERT INTO users(institution_id,name,email,role,password_hash,must_change) VALUES($1,$2,$3,$4,'unusable-fixture',false) RETURNING id",
          [tenant, name, name + "@example.invalid", role],
        )
      ).rows[0].id;
    await c.query(
      "INSERT INTO auth_sessions VALUES($1,$2,now()+interval '1 hour')",
      [s.digest(token), uid],
    );
    async function call(action, fields = {}, expected = 200) {
      let status, body;
      await handler(
        {
          method: "POST",
          headers: {
            host: "isolated",
            origin: "https://isolated",
            "content-type": "application/json",
            cookie: "edutend_session=" + token,
          },
          body: { action, ...fields },
        },
        {
          setHeader() {},
          status(v) {
            status = v;
            return this;
          },
          json(v) {
            body = v;
          },
        },
      );
      if (expected !== null)
        assert.equal(status, expected, action + " " + body?.error);
      return { status, body };
    }
    return Object.assign(call, { id: uid });
  }
  const admin = await client("admin"),
    staff = await client("lecturer"),
    student = await client("student"),
    manual = await client("student"),
    foreign = await client("lecturer", otherOrg);
  const module = (
    await admin("module.create", {
      lecturer: staff.id,
      code: "QA",
      title: "Local verification",
      department: "Test",
      term: "2027",
    })
  ).body.id;
  await admin("enrol", { module, student: student.id });
  await admin("enrol", { module, student: manual.id });
  const schedule = {
    module,
    label: "Lab",
    room: "Test",
    start: "2027-02-01T10:00",
    kind: "Practical",
  };
  await staff("schedule", schedule);
  await staff("schedule", schedule, 409);
  const session = (
    await staff("session.create", {
      module,
      label: "Class",
      minutes: 20,
      late: 4,
      kind: "Practical",
    })
  ).body.id;
  await staff(
    "session.create",
    {
      module,
      label: "Class duplicate",
      minutes: 20,
      late: 4,
      kind: "Practical",
    },
    409,
  );
  const roster = (await staff("roster", { session })).body.roster,
    stale = roster.find((r) => r.id === student.id);
  assert.equal(stale.status, "pending");
  await foreign("roster", { session }, 404);
  await student("roster", { session }, 403);
  const token = (await staff("qr", { session })).body.token;
  const attempts = await Promise.all([
    student("checkin", { token }, null),
    student("checkin", { token }, null),
  ]);
  assert.deepEqual(attempts.map((a) => a.status).sort(), [200, 409]);
  assert.equal(
    (
      await c.query(
        "SELECT count(*)::int n FROM attendance WHERE session_id=$1 AND student_id=$2",
        [session, student.id],
      )
    ).rows[0].n,
    1,
  );
  assert.equal(
    (
      await c.query(
        "SELECT count(*)::int n FROM audit_logs WHERE action='checkin' AND actor_id=$1",
        [student.id],
      )
    ).rows[0].n,
    1,
  );
  // A previously visible pending mark cannot overwrite a just-confirmed code.
  await staff(
    "correct.batch",
    {
      session,
      marks: [stale],
      status: "absent",
      reason: "Synthetic stale row",
    },
    409,
  );
  assert.equal(
    (await student("receipt", { session })).body.item.status,
    "present",
  );
  await staff("register", {
    session,
    ids: [manual.id],
    reason: "Approved manual alternative",
  });
  await staff(
    "register",
    { session, ids: [manual.id], reason: "Repeated submission" },
    409,
  );
  await staff("session.close", { session });
  await staff("session.close", { session });
  assert.equal(
    (
      await c.query(
        "SELECT count(*)::int n FROM audit_logs WHERE action='session.close' AND details->>'session'=$1",
        [session],
      )
    ).rows[0].n,
    1,
  );
  const second = (
      await staff("session.create", {
        module,
        label: "Cancelled class",
        minutes: 20,
        late: 4,
        kind: "Practical",
      })
    ).body.id,
    old = (await staff("qr", { session: second })).body.token;
  await staff("session.cancel", {
    session: second,
    reason: "Synthetic cancellation",
  });
  await student("checkin", { token: old }, 409);
  await staff("qr", { session: second }, 409);
  const cancelled = (await staff("roster", { session: second })).body.roster;
  assert(cancelled.every((row) => row.status === "cancelled"));
  await staff(
    "correct",
    {
      session: second,
      student: student.id,
      status: "present",
      reason: "Should fail",
    },
    409,
  );
  await staff(
    "correct.batch",
    {
      session: second,
      marks: [cancelled[0]],
      status: "present",
      reason: "Should fail",
    },
    409,
  );
  await staff(
    "register",
    { session: second, ids: [manual.id], reason: "Should fail" },
    409,
  );
  await student("absence", { session: second, reason: "Should fail" }, 409);
  assert.equal(
    (
      await c.query(
        "SELECT count(*)::int n FROM attendance WHERE session_id=$1",
        [second],
      )
    ).rows[0].n,
    0,
  );
  const report = (await staff("dashboard")).body.report;
  assert(report.every((r) => r.total === 1));
  assert.equal(
    report.reduce((n, r) => n + r.hits, 0),
    2,
  );
  const version = (await staff("report.version")).body;
  assert.match(version.revision, /^[a-f0-9]{64}$/);
  const all = (
    await staff("report.page", {
      view: "Individual",
      bulk: true,
      asOf: version.as_of,
    })
  ).body.report;
  assert.equal(
    all.reduce((n, r) => n + r.total, 0),
    2,
  );
  assert.equal(
    (
      await foreign("report.page", {
        view: "Individual",
        bulk: true,
        asOf: version.as_of,
      })
    ).body.report.length,
    0,
  );
});

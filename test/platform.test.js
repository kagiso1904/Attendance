const test = require("node:test"),
  assert = require("node:assert/strict");
const { recovery } = require("../lib/dashboard");
test("recovery uses future classes in denominator", () => {
  assert.deepEqual(
    [6, 7, 9].map((h) => recovery(h, 10, 75)),
    [6, 2, 0],
  );
  assert.equal(recovery(8, 10, 100), null);
});
test("isolated Postgres • enrolment history, QR, reports, approvals and access", async (t) => {
  const { PGlite } = require("@electric-sql/pglite");
  const c = new PGlite();
  t.after(() => c.close());
  const schema = require("fs").readFileSync("db/schema.sql", "utf8");
  await c.exec(schema);
  const db = require("../lib/db"),
    s = require("../lib/security");
  db.db = () => c;
  db.tx = (fn) => c.transaction(fn);
  const api = require("../api");
  const fixturePassword = "Synthetic review password only 2026";
  const fixtureHash = await s.hashPassword(fixturePassword);
  async function client(role) {
    const key = s.random();
    const { id } = (
      await c.query(
        "INSERT INTO users(institution_id,email,name,role,password_hash,must_change) SELECT id,$1,$1,$2,$3,false FROM institutions WHERE name='Test' RETURNING id",
        [key, role, fixtureHash],
      )
    ).rows[0];
    await c.query(
      "INSERT INTO auth_sessions VALUES($1,$2,now()+interval '1 hour')",
      [s.digest(key), id],
    );
    const call = async (action, b = {}, status = 200) => {
      let code, body;
      await api(
        {
          method: "POST",
          headers: {
            cookie: "edutend_session=" + key,
            origin: "https://test",
            host: "test",
            "content-type": "application/json",
          },
          body: { action, ...b },
        },
        {
          setHeader() {},
          status(n) {
            code = n;
            return this;
          },
          json(v) {
            body = v;
          },
        },
      );
      assert.equal(
        code,
        status,
        action + ": " + body?.error + " (" + code + ")",
      );
      return body;
    };
    return Object.assign(call, { id });
  }
  await c.exec("INSERT INTO institutions(name) VALUES('Test')");
  const admin = await client("admin"),
    lec = await client("lecturer"),
    student = await client("student"),
    other = await client("student");
  await admin("integration.moodle", {}, 403);
  await admin("integration.review", { provider: "ITS" }, 403);
  await student("integration.review", { provider: "ITS" }, 403);
  await admin("notices.recent", { queuedBy: student.id }, 403);
  assert.deepEqual((await admin("notices.recent")).items, []);
  const { id: module } = await admin("module.create", {
    lecturer: lec.id,
    code: "CSC",
    title: "Science",
    department: "Science",
    term: "2026",
  });
  await admin("enrol", { student: student.id, module });
  await lec("schedule", {
    module,
    label: "Lab",
    room: "101",
    start: "2030-05-01T10:00",
  });
  const slot = (await student("dashboard")).schedule[0].id;
  const open = async (slot) =>
    (
      await lec("session.create", {
        slot,
        module,
        label: "Lab",
        minutes: 30,
        late: 5,
      })
    ).id;
  const session = await open(slot);
  await admin("enrol", { student: other.id, module });
  await c.exec(schema);
  assert.equal((await other("dashboard")).sessions.length, 0);
  const { token, enrolled } = await lec("qr", { session });
  assert.equal(enrolled, 1);
  await student("checkin", { token });
  await student("checkin", { token }, 409);
  await student("qr", { session }, 403);
  await lec("session.close", { session });
  await student("absence", { session, reason: "test" }, 409);
  const next = await open();
  await lec("session.close", { session: next });
  await student("absence", { session: next, reason: "test" });
  await other("absence", { session: next, reason: "test" });
  for (const r of (await lec("dashboard")).requests) {
    if (r.student_id === student.id)
      await lec("correct", {
        session: next,
        student: student.id,
        status: "present",
        reason: "verified",
      });
    await lec(
      "absence.review",
      { request: r.id, status: "approved" },
      r.student_id === student.id ? 409 : 200,
    );
  }
  await admin("withdraw", { student: student.id, module });
  assert.equal((await student("dashboard")).report[0].hits, 2);
  assert.equal((await other("dashboard")).report[0].total, 0);
  assert.equal((await admin("dashboard", { term: "2026" })).report.length, 2);
  await lec("followup", {
    student: other.id,
    module,
    state: "Open",
    note: "Discuss",
  });
  assert.equal((await student("dashboard")).notes.length, 0);
  assert.equal((await lec("dashboard")).notes.length, 1);
  await admin("identity", { title: "Campus portal" });
  assert.equal(
    (await student("dashboard")).brand.portal_title,
    "Campus portal",
  );
  await student("identity", { title: "Wrong" }, 403);
  const advisor = await client("lecturer"),
    tutor = await client("lecturer");
  await admin("structure", {
    module,
    campus: "East",
    faculty: "Science",
    programme: "BSc",
    cohort: "A",
  });
  await admin("brand", { palette: "Atlantic", contact: "Help desk", days: 60 });
  await lec("rule", { module, kind: "Lecture", target: 90, grace: 5 }, 403);
  await admin("rule", { module, kind: "Practical", target: 100, grace: 10 });
  await admin("duty", { module, staff: advisor.id, duty: "Advisor" });
  await admin("duty", { module, staff: tutor.id, duty: "Tutor" });
  const lab = (
    await tutor("session.create", {
      module,
      kind: "Practical",
      minutes: 30,
      label: "Practical",
    })
  ).id;
  await advisor("qr", { session: lab }, 404);
  await tutor("roster", { session: lab }, 404);
  await tutor("qr", { session: lab });
  await tutor("session.close", { session: lab });
  await admin("rule", { module, kind: "Practical", target: 90, grace: 10 });
  const result = await other("dashboard");
  assert.equal(result.brand.palette, "Atlantic");
  assert.equal(
    result.report.find((x) => x.kind === "Practical").policy_target,
    100,
  );
  await lec("register", {
    session: lab,
    ids: [other.id],
    reason: "Network down",
  });
  await lec(
    "register",
    { session: lab, ids: [other.id], reason: "Duplicate" },
    409,
  );
  await other("request", {
    category: "Attendance dispute",
    session: lab,
    detail: "Check register",
  });
  assert.equal((await lec("dashboard")).cases.length, 1);
  await other("request", { category: "Transport", module, detail: "Bus" });
  const ticket = (await admin("dashboard")).cases.find(
    (x) => x.category === "Transport",
  ).id;
  assert.equal((await advisor("dashboard")).cases.length, 0);
  await admin("resolve", {
    ticket,
    owner: advisor.id,
    stage: "Reviewing",
    reply: "Assigned",
  });
  assert.equal((await advisor("dashboard")).cases.length, 1);
  await tutor("resolve", { ticket, stage: "Closed", reply: "X" }, 404);
  await advisor("resolve", {
    ticket,
    stage: "Support plan",
    reply: "Meeting scheduled",
    due: "2030-02-01",
  });
  await admin("duty", { module, staff: advisor.id, duty: "Remove" });
  assert.equal((await advisor("dashboard")).cases.length, 0);
  await lec("announce", { module, body: "New room", priority: "Important" });
  const entry = (await other("dashboard")).inbox.find(
    (n) => n.priority === "Important",
  );
  assert.ok(entry);
  await other("read", { notice: entry.id });
  assert.ok(
    (await other("dashboard")).inbox.find((x) => x.id === entry.id).seen,
  );
  assert.ok(
    !(await student("dashboard")).inbox.some((n) => n.priority === "Important"),
  );
  await lec("session.cancel", { session: lab, reason: "Postponed" });
  assert.ok(
    !(await other("dashboard")).report.some((x) => x.kind === "Practical"),
  );
  const detailed = await lec("report.page", {
    view: "Individual",
    term: "2026",
  });
  assert.equal(detailed.report.length, 2);
  assert.deepEqual(
    (await lec("report.page", { view: "Student", term: "other" })).report,
    [],
  );
  assert.ok(
    (await student("report.page", { view: "Student" })).report.every(
      (r) => r.student_id === student.id,
    ),
  );
  await other("request", {
    category: "Personal support",
    module,
    detail: "Private",
  });
  const confidential = (await admin("dashboard")).cases.find(
    (x) => x.category === "Personal support",
  );
  assert.equal(confidential.detail, "");
  assert.equal(confidential.student_id, null);
  await admin(
    "resolve",
    { ticket: confidential.id, stage: "Closed", reply: "Test" },
    403,
  );
  await c.query(
    "INSERT INTO student_cases(institution_id,student_id,module_id,category,detail,due) SELECT institution_id,id,$2,'Transport','Test',current_date-1 FROM users,generate_series(1,105) WHERE id=$1",
    [other.id, module],
  );
  await c.query(
    "INSERT INTO notices(recipient,body) SELECT $1,'Test' FROM generate_series(1,80)",
    [other.id],
  );
  const later = await other("dashboard", { inbox: 2, cases: 2 });
  assert.ok(later.inbox[0].unread >= 80);
  assert.ok(later.cases[0].overdue_count >= 105);
  assert.equal(later.cases.length, 26);
  const email = (
    await c.query("SELECT email FROM users WHERE id=$1", [other.id])
  ).rows[0].email;
  const review = await admin("sync.review", { module, emails: email });
  assert.equal(review.unchanged, 1);
  await admin("sync", { module, emails: email, stamp: "stale" }, 409);
  await admin("sync", { module, emails: email, stamp: review.stamp });
  await lec("account.manage", { operation: "Suspend", user: other.id }, 403);
  await admin("account.manage", { operation: "Suspend", user: admin.id }, 403);
  await admin(
    "account.manage",
    {
      operation: "Suspend",
      user: admin.id,
      current_admin_password: fixturePassword,
      reason: "Isolated boundary test",
    },
    404,
  );
  await admin("account.manage", {
    operation: "University ID",
    user: other.id,
    identifier: "S001",
  });
  assert.equal(
    (await admin("dashboard", { search: "S001" })).users[0].id,
    other.id,
  );
  await other("me", {}, 401);
  await admin("account.manage", {
    operation: "Suspend",
    user: other.id,
    current_admin_password: fixturePassword,
    reason: "Isolated suspend test",
  });
  assert.equal(
    (await admin("dashboard", { search: "S001" })).users[0].active,
    false,
  );
  await admin("account.manage", {
    operation: "Reactivate",
    user: other.id,
    current_admin_password: fixturePassword,
    reason: "Isolated reactivate test",
  });
  const recipient = await client("student");
  const address = (
    await c.query("SELECT email FROM users WHERE id=$1", [recipient.id])
  ).rows[0].email;
  const plan = await admin("sync.review", { module, emails: address });
  await admin("sync", { module, emails: address }, 409);
  await admin("sync", { module, emails: address, stamp: plan.stamp });
  const batch = (await admin("dashboard")).logs.find((l) => l.reversible);
  assert.ok(batch && !batch.details.changed);
  await lec("sync.undo", { batch: String(batch.id) }, 403);
  await admin("sync.undo", { batch: String(batch.id) });
  await admin("sync.undo", { batch: String(batch.id) }, 409);
  const reinstate = await admin("sync.review", { module, emails: address });
  assert.equal(reinstate.restored, 1);
  await admin("sync", { module, emails: address, stamp: reinstate.stamp });
  const placed = (
    await lec("session.create", {
      module,
      kind: "Placement",
      minutes: 60,
      late: 5,
      label: "Fieldwork",
    })
  ).id;
  await lec("session.close", { session: placed });
  await admin(
    "sync.undo",
    {
      batch: String(
        (await admin("dashboard")).logs.find((l) => l.reversible).id,
      ),
    },
    409,
  );
  const marks = (await lec("roster", { session: placed })).roster;
  assert.equal(marks.length, 2);
  const payload = {
    session: placed,
    marks,
    status: "present",
    reason: "Private staff note",
  };
  await student("correct.batch", payload, 403);
  await lec("correct.batch", { ...payload, marks: [marks[0], marks[0]] }, 409);
  await lec("correct.batch", payload);
  await lec("correct.batch", payload, 409);
  await student("receipt", { session: placed }, 404);
  const receipt = await recipient("receipt", { session: placed });
  assert.equal(receipt.history[0].action, "correct.batch");
  assert.equal(receipt.item.status, "present");
  assert.ok(
    !JSON.stringify(receipt).includes(other.id) &&
      !JSON.stringify(receipt).includes(payload.reason),
  );
  assert.equal((await recipient("dashboard")).placements[0].classes, 1);
  assert.equal((await student("dashboard")).placements.length, 0);
  const revision = await lec("report.version");
  assert.ok(
    (
      await lec("report.page", {
        view: "Individual",
        bulk: true,
        asOf: revision.as_of,
      })
    ).report.length,
  );
  await lec("followup", {
    module,
    student: other.id,
    state: "Resolved",
    note: "Done",
  });
  assert.notEqual((await lec("report.version")).revision, revision.revision);
  assert.equal((await lec("dashboard")).outcomes[0].resolved, 1);
  assert.equal((await admin("dashboard")).policies[0].target, "90");
  assert.equal((await lec("dashboard")).overlaps, undefined);
  const f = await open();
  await lec(
    "session.create",
    { module, label: "Lab", minutes: 30, late: 5 },
    409,
  );
  const approvedOrg = (
    await c.query("SELECT institution_id FROM users WHERE id=$1", [
      recipient.id,
    ])
  ).rows[0].institution_id;
  process.env.EDUTEND_PARALLEL_SESSION_APPROVAL = "approved";
  process.env.EDUTEND_PARALLEL_SESSION_ORG = approvedOrg;
  let g;
  try {
    assert.equal((await lec("dashboard")).parallelSessions, true);
    await lec(
      "session.create",
      { module, label: "Lab", minutes: 30, late: 5 },
      409,
    );
    g = (
      await lec("session.create", {
        module,
        label: "Parallel lab",
        minutes: 30,
        late: 5,
        confirm_parallel: "yes",
        parallel_reason: "Isolated approved test",
      })
    ).id;
  } finally {
    delete process.env.EDUTEND_PARALLEL_SESSION_APPROVAL;
    delete process.env.EDUTEND_PARALLEL_SESSION_ORG;
  }
  for (const session of [f, g]) {
    await lec("register", { session, ids: [recipient.id], reason: "Manual" });
    await lec("session.close", { session });
  }
  const org = (
    await c.query("SELECT institution_id FROM users WHERE id=$1", [
      recipient.id,
    ])
  ).rows[0].institution_id;
  process.env.EDUTEND_OVERLAP_REVIEW = "approved";
  process.env.EDUTEND_OVERLAP_REVIEW_ORG = org;
  try {
    assert.ok((await lec("dashboard")).overlaps.length);
    assert.equal((await recipient("dashboard")).overlaps, undefined);
    assert.equal((await tutor("dashboard")).overlaps.length, 0);
  } finally {
    delete process.env.EDUTEND_OVERLAP_REVIEW;
    delete process.env.EDUTEND_OVERLAP_REVIEW_ORG;
  }
  await admin("purge");
  await admin("export", { report: "Module", format: "xlsx" });
});
test("v2 records survive migration, legacy rosters stay fixed on rerun", async (t) => {
  const { PGlite } = require("@electric-sql/pglite");
  const c = new PGlite();
  t.after(() => c.close());
  const schema = require("fs").readFileSync("db/schema.sql", "utf8");
  await c.exec(schema.split("ALTER TABLE institutions")[0] + "COMMIT;");
  await c.exec(`
 INSERT INTO institutions(name) VALUES('Campus');
 INSERT INTO users(institution_id,name,email,role,password_hash) SELECT id,'Tutor','a','lecturer','x' FROM institutions;
 INSERT INTO users(institution_id,name,email,role,password_hash) SELECT id,'Student','b','student','x' FROM institutions;
 INSERT INTO modules(institution_id,lecturer_id,code,title,term,department) SELECT institution_id,id,'ABC','Test','1','Arts' FROM users WHERE role='lecturer';
 INSERT INTO enrolments SELECT m.id,u.id FROM modules m,users u WHERE u.role='student';
 INSERT INTO class_sessions(module_id,label,ends_at,late_after,secret) SELECT id,'Day 1',now(),now(),'x' FROM modules;
 INSERT INTO attendance SELECT s.id,e.student_id,'late' FROM class_sessions s,enrolments e;
 `);
  await c.exec(schema);
  await c.exec(
    "INSERT INTO users(institution_id,name,email,role,password_hash) SELECT id,'New','c','student','x' FROM institutions; INSERT INTO enrolments(module_id,student_id) SELECT m.id,u.id FROM modules m,users u WHERE u.email='c';",
  );
  await c.exec(schema);
  assert.deepEqual(
    (
      await c.query(
        "SELECT status,reconstructed FROM class_results r JOIN class_sessions s ON s.id=r.session_id",
      )
    ).rows,
    [{ status: "late", reconstructed: true }],
  );
});
test("institutional SSO stays disabled until configured", async () => {
  const { enabled } = require("../lib/sso");
  if (!process.env.OIDC_ISSUER) assert.equal(enabled, false);
});
test("recovery respects individual thresholds and excused-only histories", () => {
  assert.equal(recovery(8, 10, 90), 10);
  assert.equal(recovery(0, 0, 90), 0);
  assert.equal(recovery(5, 5, 100), 0);
});

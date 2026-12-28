const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite"),
  s = require("../lib/security"),
  p = require("../lib/provisioning");
const testCode = "Z".repeat(64),
  firstPassword = "Isolated-setup-password-2026!",
  secondPassword = "Isolated-rotated-password-2026!",
  tempPassword = "Isolated-temporary-password-2026!",
  studentPassword = "Isolated-student-password-2026!";
function config(now = Date.now()) {
  return {
    EDUTEND_SETUP_HASH: s.digest(testCode),
    EDUTEND_SETUP_EXPIRES_AT: new Date(now + 3600000).toISOString(),
  };
}
test("bootstrap configuration requires explicit bounded UTC expiry and sufficiently long code", () => {
  const now = Date.now(),
    valid = config(now);
  assert.equal(p.setupConfig({}, now), null);
  assert.equal(
    p.setupConfig({ EDUTEND_SETUP_HASH: valid.EDUTEND_SETUP_HASH }, now),
    null,
  );
  assert.equal(
    p.setupConfig(
      { ...valid, EDUTEND_SETUP_EXPIRES_AT: new Date(now - 1).toISOString() },
      now,
    ),
    null,
  );
  assert.equal(
    p.setupConfig(
      {
        ...valid,
        EDUTEND_SETUP_EXPIRES_AT: new Date(now + 86400001).toISOString(),
      },
      now,
    ),
    null,
  );
  assert.equal(
    p.setupConfig({ ...valid, EDUTEND_SETUP_EXPIRES_AT: "2030-01-01" }, now),
    null,
  );
  assert.equal(
    p.setupConfig({ ...valid, EDUTEND_SETUP_HASH: "invalid" }, now),
    null,
  );
  assert(p.verifySetupCode(testCode, p.setupConfig(valid, now)));
  assert(!p.verifySetupCode("short", p.setupConfig(valid, now)));
  assert(!p.verifySetupCode("A".repeat(64), p.setupConfig(valid, now)));
  assert.equal(
    p.clientNetwork(
      {
        headers: { "x-vercel-forwarded-for": "198.51.100.7" },
        socket: { remoteAddress: "127.0.0.1" },
      },
      {},
    ),
    "127.0.0.1",
  );
  assert.equal(
    p.clientNetwork(
      { headers: { "x-vercel-forwarded-for": "198.51.100.7, 127.0.0.1" } },
      { VERCEL: "1" },
    ),
    "198.51.100.7",
  );
});
test("isolated API: bounded setup, real passwords, one-time bootstrap, guarded sessions and role boundaries", async (t) => {
  const c = new PGlite();
  t.after(() => c.close());
  await c.exec(fs.readFileSync("db/schema.sql", "utf8"));
  const db = require("../lib/db");
  let beforeWrite = null;
  db.db = () => c;
  db.tx = async (fn) => {
    if (beforeWrite) {
      const run = beforeWrite;
      beforeWrite = null;
      await run();
    }
    return c.transaction(fn);
  };
  const api = require("../api");
  const previous = { ...process.env };
  delete process.env.EDUTEND_SETUP_HASH;
  delete process.env.EDUTEND_SETUP_EXPIRES_AT;
  delete process.env.VERCEL;
  t.after(() => {
    for (const k of [
      "EDUTEND_SETUP_HASH",
      "EDUTEND_SETUP_EXPIRES_AT",
      "VERCEL",
    ]) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  });
  async function call(
    action,
    body = {},
    token = null,
    status = 200,
    network = "192.0.2.1",
    method = "POST",
  ) {
    let code, result;
    const headers = {};
    await api(
      {
        method,
        headers: {
          host: "local.test",
          origin: "https://local.test",
          "content-type": "application/json",
          ...(token ? { cookie: "edutend_session=" + token } : {}),
        },
        socket: { remoteAddress: network },
        body: method === "POST" ? { action, ...body } : undefined,
      },
      {
        setHeader(k, v) {
          headers[k] = v;
        },
        getHeader(k) {
          return headers[k];
        },
        status(v) {
          code = v;
          return this;
        },
        json(v) {
          result = v;
        },
      },
    );
    if (status !== null)
      assert.equal(code, status, `${action}: ${code} ${result?.error || ""}`);
    const cookie = Array.isArray(headers["Set-Cookie"])
      ? headers["Set-Cookie"].at(-1)
      : headers["Set-Cookie"];
    const issued =
      typeof cookie === "string"
        ? cookie.match(/edutend_session=([a-f0-9]{64})/)?.[1]
        : undefined;
    return { body: result, code, issued, cookie };
  }
  const setup = {
    setup_code: testCode,
    email: "admin@example.invalid",
    password: firstPassword,
    name: "Synthetic administrator",
    institution: "Isolated University",
  };
  assert.equal(
    (await call(null, {}, null, 200, "192.0.2.1", "GET")).body.setupAvailable,
    false,
  );
  await call("setup", setup, null, 403);
  Object.assign(process.env, config());
  assert.equal(
    (await call(null, {}, null, 200, "192.0.2.1", "GET")).body.setupAvailable,
    true,
  );
  for (let i = 0; i < 5; i++)
    await call("setup", { ...setup, setup_code: "A".repeat(64) }, null, 403);
  await call("setup", setup, null, 429);
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM institutions")).rows[0].n,
    0,
  );
  // A distinct synthetic network may try, but simultaneous valid requests
  // must serialize at the DB bootstrap lock and never create two institutions.
  const attempts = await Promise.all([
    call("setup", setup, null, null, "192.0.2.2"),
    call("setup", setup, null, null, "192.0.2.3"),
  ]);
  assert.deepEqual(attempts.map((r) => r.code).sort(), [200, 409]);
  const ownerToken = attempts.find((r) => r.code === 200).issued;
  assert(ownerToken);
  assert.match(
    attempts.find((r) => r.code === 200).cookie,
    /HttpOnly; Secure; SameSite=Strict/,
  );
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM institutions")).rows[0].n,
    1,
  );
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM users")).rows[0].n,
    1,
  );
  assert.equal(
    (await call(null, {}, null, 200, "192.0.2.1", "GET")).body.setupAvailable,
    false,
  );
  const owner = (await call("me", {}, ownerToken)).body;
  assert.equal(owner.role, "admin");
  assert.deepEqual(
    (await c.query("SELECT token_hash FROM auth_sessions")).rows.map(
      (r) => r.token_hash,
    ),
    [s.digest(ownerToken)],
  );
  const second = (
    await call(
      "login",
      { email: setup.email, password: firstPassword },
      null,
      200,
      "192.0.2.5",
    )
  ).issued;
  await call(
    "password",
    { current: "incorrect", password: secondPassword },
    ownerToken,
    400,
  );
  const changed = await call(
    "password",
    { current: firstPassword, password: secondPassword },
    ownerToken,
  );
  assert(changed.issued && changed.issued !== ownerToken);
  assert(changed.body.session_expiry);
  await call("me", {}, ownerToken, 401);
  await call("me", {}, second, 401);
  const active = changed.issued;
  assert.equal((await call("me", {}, active)).body.must_change, false);
  await call(
    "password",
    { current: secondPassword, password: secondPassword },
    active,
    400,
  );
  await call(
    "login",
    { email: setup.email, password: firstPassword },
    null,
    401,
    "192.0.2.6",
  );
  const adminDraft = {
    name: "Second synthetic administrator",
    email: "second@example.invalid",
    password: tempPassword,
    role: "admin",
  };
  await call("user.create", adminDraft, active, 403);
  await call(
    "user.create",
    {
      ...adminDraft,
      admin_confirmation: "yes",
      current_admin_password: "wrong",
      reason: "Synthetic test",
    },
    active,
    403,
  );
  const extra = (
    await call(
      "user.create",
      {
        ...adminDraft,
        admin_confirmation: "yes",
        current_admin_password: secondPassword,
        reason: "Isolated authorisation test",
      },
      active,
    )
  ).body.id;
  const extraToken = (
    await call(
      "login",
      { email: adminDraft.email, password: tempPassword },
      null,
      200,
      "192.0.2.7",
    )
  ).issued;
  assert.equal((await call("me", {}, extraToken)).body.must_change, true);
  await call("dashboard", {}, extraToken, 403);
  await call(
    "account.manage",
    {
      operation: "Suspend",
      user: extra,
      current_admin_password: secondPassword,
      reason: "Test boundary",
    },
    active,
    404,
  );
  // Normal users and privilege checks, mandatory first password change.
  const studentDraft = {
    name: "Synthetic student",
    email: "student@example.invalid",
    password: tempPassword,
    role: "student",
  };
  const student = (await call("user.create", studentDraft, active)).body.id;
  let st = (
    await call(
      "login",
      { email: studentDraft.email, password: tempPassword },
      null,
      200,
      "192.0.2.8",
    )
  ).issued;
  await call("dashboard", {}, st, 403);
  const stChange = await call(
    "password",
    { current: tempPassword, password: studentPassword },
    st,
  );
  await call("me", {}, st, 401);
  st = stChange.issued;
  await call("user.create", adminDraft, st, 403);
  await call(
    "account.manage",
    { operation: "Reset password", user: student, password: tempPassword },
    active,
    403,
  );
  await call(
    "account.manage",
    {
      operation: "Reset password",
      user: student,
      password: tempPassword,
      current_admin_password: secondPassword,
      reason: "Synthetic reset",
    },
    active,
  );
  await call("me", {}, st, 401);
  st = (
    await call(
      "login",
      { email: studentDraft.email, password: tempPassword },
      null,
      200,
      "192.0.2.8",
    )
  ).issued;
  assert.equal((await call("me", {}, st)).body.must_change, true);
  const st2 = (
    await call(
      "password",
      { current: tempPassword, password: studentPassword },
      st,
    )
  ).issued;
  await call(
    "account.manage",
    {
      operation: "Revoke sessions",
      user: student,
      current_admin_password: secondPassword,
      reason: "Synthetic revoke",
    },
    active,
  );
  await call("me", {}, st2, 401);
  const last = (
    await call(
      "login",
      { email: studentDraft.email, password: studentPassword },
      null,
      200,
      "192.0.2.8",
    )
  ).issued;
  // A request which read a valid session immediately before revocation is
  // deterministically interrupted before its write transaction starts.
  beforeWrite = async () => {
    await c.query("DELETE FROM auth_sessions WHERE user_id=$1", [student]);
  };
  await call(
    "request",
    { category: "Data access", detail: "Isolated race fixture" },
    last,
    401,
  );
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM student_cases")).rows[0].n,
    0,
  );
  const log = (
    await c.query(
      "SELECT action,details FROM audit_logs WHERE action IN ('institution.setup','user.create','account.manage','password.changed') ORDER BY id",
    )
  ).rows;
  assert(
    log.some(
      (x) =>
        x.action === "user.create" &&
        x.details.role === "admin" &&
        x.details.reason === "Isolated authorisation test",
    ),
  );
  assert(
    !JSON.stringify(log).includes(firstPassword) &&
      !JSON.stringify(log).includes(secondPassword) &&
      !JSON.stringify(log).includes(testCode),
  );
  // A network cannot bypass the per-account limiter by changing source address.
  for (let i = 0; i < 8; i++)
    await call(
      "login",
      { email: "missing@example.invalid", password: "not-valid" },
      null,
      401,
      "192.0.2.20",
    );
  await call(
    "login",
    { email: "missing@example.invalid", password: "not-valid" },
    null,
    429,
    "192.0.2.20",
  );
});
test("operator-only bootstrap and recovery are bounded, audited and do not add a second institution", async (t) => {
  const c = new PGlite();
  t.after(() => c.close());
  await c.exec(fs.readFileSync("db/schema.sql", "utf8"));
  const { bootstrapAdmin, recoverAdmin } = require("../lib/admin-provisioning");
  const env = {
    ADMIN_EMAIL: "operator@example.invalid",
    ADMIN_PASSWORD: firstPassword,
    ADMIN_NAME: "Synthetic owner",
    INSTITUTION_NAME: "Isolated campus",
  };
  const owner = await c.transaction((tx) => bootstrapAdmin(tx, env));
  await assert.rejects(
    c.transaction((tx) => bootstrapAdmin(tx, env)),
    /already complete/,
  );
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM institutions")).rows[0].n,
    1,
  );
  const old = s.random();
  await c.query(
    "INSERT INTO auth_sessions VALUES($1,$2,now()+interval '1 hour')",
    [s.digest(old), owner.id],
  );
  await assert.rejects(
    c.transaction((tx) =>
      recoverAdmin(tx, { ...env, ADMIN_RECOVERY_ID: owner.id }),
    ),
    /approval/,
  );
  const approved = {
    ...env,
    ADMIN_PASSWORD: secondPassword,
    ADMIN_RECOVERY_ID: owner.id,
    ADMIN_RECOVERY_REASON: "Isolated verified ownership",
    EDUTEND_ADMIN_RECOVERY: "approved",
  };
  await assert.rejects(
    c.transaction((tx) =>
      recoverAdmin(tx, { ...approved, ADMIN_EMAIL: "other@example.invalid" }),
    ),
    /not found/,
  );
  await c.transaction((tx) => recoverAdmin(tx, approved));
  const u = (
    await c.query("SELECT password_hash,must_change FROM users WHERE id=$1", [
      owner.id,
    ])
  ).rows[0];
  assert(u.must_change);
  assert(await s.checkPassword(secondPassword, u.password_hash));
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM auth_sessions")).rows[0].n,
    0,
  );
  assert.equal(
    (await c.query("SELECT count(*)::int n FROM users")).rows[0].n,
    1,
  );
  assert.equal(
    (
      await c.query(
        "SELECT count(*)::int n FROM audit_logs WHERE action='admin.recovered'",
      )
    ).rows[0].n,
    1,
  );
});
test("setup counters enforce both network and deployment limits; expired buckets reset", async (t) => {
  const c = new PGlite();
  t.after(() => c.close());
  await c.exec(fs.readFileSync("db/schema.sql", "utf8"));
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 5; j++)
      assert(
        await p.setupAttempt(
          c,
          { headers: {}, socket: { remoteAddress: "192.0.2." + (i + 1) } },
          {},
        ),
      );
  assert.equal(
    await p.setupAttempt(
      c,
      { headers: {}, socket: { remoteAddress: "192.0.2.7" } },
      {},
    ),
    false,
  );
  await c.exec("UPDATE login_limits SET until_at=now()-interval '1 second'");
  assert(
    await p.setupAttempt(
      c,
      { headers: {}, socket: { remoteAddress: "192.0.2.1" } },
      {},
    ),
  );
});

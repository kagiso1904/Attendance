const { db, tx } = require("../lib/db");
const s = require("../lib/security");
const QR = require("qrcode");
const provisioning = require("../lib/provisioning");
const RELEASE = "6.1.0";
async function lockMark(c, session, student, finished = false) {
  await one(c, "SELECT 1 FROM class_sessions WHERE id=$1 FOR UPDATE", [
    session,
  ]);
  const row = await one(
    c,
    "SELECT status,finished FROM class_results WHERE session_id=$1 AND student_id=$2",
    [session, student],
  );
  if (row.status === "cancelled") fail(409, "Cancelled class");
  if (finished && !row.finished) fail(409, "Wait until class closes");
  return row.status;
}
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
const text = (v, max = 150) => {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max)
    fail(400, "Invalid field");
  return v.trim();
};
const id = (v) => {
  if (!s.uuid(v)) fail(400, "Invalid identifier");
  return v;
};
const integer = (v, min, max) => {
  if (
    (typeof v !== "number" && (typeof v !== "string" || !/^\d+$/.test(v))) ||
    !Number.isInteger(+v) ||
    +v < min ||
    +v > max
  )
    fail(400, "Invalid duration");
  return +v;
};
const one = async (c, q, p) => {
  const r = (await c.query(q, p)).rows[0];
  if (!r) fail(404, "Record not available");
  return r;
};
const rows = async (c, q, p) => (await c.query(q, p)).rows;
const roles = (u, ...r) => {
  if (!r.includes(u.role)) fail(403, "Access denied");
};
const audit = (c, u, a, d) =>
  c.query(
    "INSERT INTO audit_logs(institution_id,actor_id,action,details) VALUES($1,$2,$3,$4)",
    [u.institution_id, u.id, a, JSON.stringify(d)],
  );
const moduleAccess = (c, u, m) =>
  one(
    c,
    "SELECT * FROM modules WHERE id=$1 AND institution_id=$2 AND ($3='admin' OR lecturer_id=$4)",
    [id(m), u.institution_id, u.role, u.id],
  );
const classAccess = (c, u, v) =>
  one(
    c,
    "SELECT s.* FROM class_sessions s JOIN modules m ON m.id=s.module_id WHERE s.id=$1 AND m.institution_id=$2 AND ($3='admin' OR m.lecturer_id=$4)",
    [id(v), u.institution_id, u.role, u.id],
  );
const teachingAccess = (c, u, m) =>
  one(
    c,
    "SELECT id FROM modules WHERE id=$1 AND institution_id=$2 AND ($3='admin' OR lecturer_id=$4 OR EXISTS(SELECT 1 FROM duties d WHERE d.module_id=$1 AND d.staff_id=$4 AND d.duty='Tutor'))",
    [id(m), u.institution_id, u.role, u.id],
  );
const cookie = (res, t, max) => {
  const current = res.getHeader?.("Set-Cookie");
  const next =
    "edutend_session=" +
    t +
    "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" +
    max;
  res.setHeader(
    "Set-Cookie",
    current ? [...(Array.isArray(current) ? current : [current]), next] : next,
  );
};
const sessionKey = (req) => {
  const m = (req.headers.cookie || "").match(
    /(?:^|;\s*)edutend_session=([0-9a-f]{64})(?:;|$)/,
  );
  return m ? s.digest(m[1]) : null;
};
async function lockedUser(c, u, key) {
  const fresh = (
    await c.query("SELECT * FROM users WHERE id=$1 FOR NO KEY UPDATE", [u.id])
  ).rows[0];
  if (
    !fresh ||
    !fresh.active ||
    fresh.institution_id !== u.institution_id ||
    fresh.role !== u.role ||
    fresh.password_hash !== u.password_hash ||
    fresh.must_change !== u.must_change
  )
    fail(401, "Session expired");
  if (
    key &&
    !(
      await c.query(
        "SELECT 1 FROM auth_sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>now()",
        [u.id, key],
      )
    ).rowCount
  )
    fail(401, "Session expired");
  return fresh;
}
async function insertSession(c, u, token) {
  const result = await c.query(
    "INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours') RETURNING expires_at",
    [s.digest(token), u.id],
  );
  return result.rows[0].expires_at;
}
async function verifyCurrent(req, u, password, status, message) {
  const key = provisioning.limitKey("stepup.account", u.id);
  if (!(await provisioning.reserve(db(), key, 5)))
    fail(429, "Too many attempts; retry in 15 minutes");
  if (!(await s.checkPassword(password, u.password_hash)))
    fail(status, message);
  await db().query("DELETE FROM login_limits WHERE key=$1", [key]);
}
async function login(req, res, b) {
  const email = text(b.email, 254).toLowerCase();
  const c = db();
  const keys = await provisioning.loginAttempt(c, req, email);
  if (!keys) fail(429, "Too many attempts; retry in 15 minutes");
  const u = (
    await c.query("SELECT * FROM users WHERE email=$1 AND active", [email])
  ).rows[0];
  if (!(await s.checkPassword(b.password, u?.password_hash)) || !u)
    fail(401, "Incorrect email or password");
  return issueSession(res, u, keys);
}
async function issueSession(res, u, keys) {
  const token = s.random();
  await tx(async (c) => {
    await lockedUser(c, u);
    await provisioning.clearLoginAttempts(c, keys);
    await c.query("DELETE FROM auth_sessions WHERE expires_at<now()");
    await insertSession(c, u, token);
    await audit(c, u, "login", {});
  });
  cookie(res, token, 28800);
  return { ok: true };
}
async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    if (
      req.method === "GET" &&
      req.query?.sso &&
      !require("../lib/sso").enabled
    )
      return res.status(403).json({ error: "University sign-in is disabled" });
    if (req.method === "GET" && req.query?.sso)
      return await require("../lib/sso").sso(req, res, db(), (u) =>
        issueSession(res, u),
      );
    if (req.method !== "POST") {
      if (req.method === "GET") {
        const start = Date.now();
        try {
          if (
            !(await db().query("SELECT version FROM revisions WHERE version=6"))
              .rowCount
          )
            throw Error("Service unavailable");
          const exists = (
            await db().query(
              "SELECT EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM institutions) AS present",
            )
          ).rows[0].present;
          return res.status(200).json({
            service: "EdUTEND",
            version: "6.0",
            release: RELEASE,
            overlapReview:
              process.env.EDUTEND_OVERLAP_REVIEW === "approved" &&
              Boolean(process.env.EDUTEND_OVERLAP_REVIEW_ORG),
            integrations:
              process.env.EDUTEND_CONNECT_APPROVAL === "approved" &&
              Boolean(process.env.EDUTEND_CONNECT_ORG),
            sso: require("../lib/sso").enabled,
            database: "ready",
            setupAvailable: !exists && !!provisioning.setupConfig(),
          });
        } catch (err) {
          console.warn("EdUTEND health", {
            code: err.code || err.name,
            durationMs: Date.now() - start,
          });
          return res.status(503).json({
            service: "EdUTEND",
            database: "not configured or unavailable",
          });
        }
      }
      fail(405, "Method not allowed");
    }
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (!origin || origin !== "https://" + host)
      fail(403, "Invalid request origin");
    if (
      (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase() !==
      "application/json"
    )
      fail(415, "JSON required");
    let b;
    try {
      b = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    } catch {
      fail(400, "Invalid request");
    }
    if (
      !b ||
      typeof b !== "object" ||
      Array.isArray(b) ||
      JSON.stringify(b).length > 30000
    )
      fail(400, "Invalid request");
    if (b.action === "setup") {
      const config = provisioning.setupConfig();
      if (!config) fail(403, "Initial setup is unavailable");
      const c = db();
      if (!(await provisioning.setupAttempt(c, req)))
        fail(429, "Too many attempts; retry in 15 minutes");
      if (!provisioning.verifySetupCode(b.setup_code, config))
        fail(403, "Invalid setup code");
      const email = text(b.email, 254).toLowerCase(),
        institution = text(b.institution),
        name = text(b.name, 120);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Invalid email");
      if (institution.length < 2) fail(400, "Invalid field");
      if (!s.passwordValid(b.password))
        fail(400, "Password must contain 12–128 characters");
      const password = await s.hashPassword(b.password),
        token = s.random();
      await tx(async (c) => {
        await c.query("SELECT pg_advisory_xact_lock(61402965)");
        if (
          !provisioning.verifySetupCode(
            b.setup_code,
            provisioning.setupConfig(),
          )
        )
          fail(403, "Initial setup is unavailable");
        if (
          (
            await c.query(
              "SELECT EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM institutions) AS present",
            )
          ).rows[0].present
        )
          fail(409, "Initial setup is already complete");
        const i = await one(
          c,
          "INSERT INTO institutions(name) VALUES($1) RETURNING id",
          [institution],
        );
        const u = await one(
          c,
          "INSERT INTO users(institution_id,email,name,role,password_hash,must_change) VALUES($1,$2,$3,'admin',$4,false) RETURNING id,institution_id",
          [i.id, email, name, password],
        );
        await audit(c, u, "institution.setup", {});
        await insertSession(c, u, token);
        await audit(c, u, "login", {});
      });
      cookie(res, token, 28800);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "login")
      return res.status(200).json(await login(req, res, b));
    const key = sessionKey(req);
    if (!key) fail(401, "Sign in required");
    const c = db();
    const u = (
      await c.query(
        "SELECT u.*,a.expires_at session_expiry,i.name institution,i.target FROM users u JOIN auth_sessions a ON a.user_id=u.id JOIN institutions i ON i.id=u.institution_id WHERE a.token_hash=$1 AND a.expires_at>now() AND u.active",
        [key],
      )
    ).rows[0];
    if (!u) fail(401, "Session expired");
    // Re-check session and current account inside every write transaction.
    // Account suspension/password reset/session revocation must not race a
    // stale request already waiting to mutate records.
    const authTx = (fn) =>
      tx(async (c) => {
        await lockedUser(c, u, key);
        return fn(c);
      });
    const action = b.action;
    let out;
    if (action === "logout") {
      await authTx((c) =>
        c.query("DELETE FROM auth_sessions WHERE token_hash=$1", [key]),
      );
      cookie(res, "", 0);
      return res.status(200).json({ ok: true });
    }
    if (action === "me")
      return res.status(200).json({
        id: u.id,
        name: u.name,
        session_expiry: u.session_expiry,
        role: u.role,
        institution: u.institution,
        must_change: u.must_change,
      });
    if (action === "password") {
      await verifyCurrent(req, u, b.current, 400, "Current password incorrect");
      if (!s.passwordValid(b.password))
        fail(400, "New password must contain 12–128 characters");
      if (b.current === b.password) fail(400, "Choose a different password");
      const hash = await s.hashPassword(b.password),
        token = s.random();
      const expiry = await authTx(async (c) => {
        await c.query(
          "UPDATE users SET password_hash=$1,must_change=false WHERE id=$2",
          [hash, u.id],
        );
        await c.query("DELETE FROM auth_sessions WHERE user_id=$1", [u.id]);
        const expiry = await insertSession(c, u, token);
        await audit(c, u, "password.changed", {});
        return expiry;
      });
      cookie(res, token, 28800);
      return res.status(200).json({ ok: true, session_expiry: expiry });
    }
    if (b.queuedBy !== undefined && b.queuedBy !== u.id)
      fail(403, "Account changed. Submission cancelled.");
    if (u.must_change) fail(403, "Change your initial password first");
    if (action === "integration.review") {
      roles(u, "admin");
      const result = await require("../lib/connections").read(u, b.provider);
      await authTx((c) =>
        audit(c, u, action, {
          provider: b.provider,
          count: result.rows.length,
        }),
      );
      return res.status(200).json(result);
    }
    if (typeof action === "string" && action.startsWith("integration."))
      fail(403, "Live university integrations are disabled");
    switch (action) {
      case "notices.recent":
        out = {
          items: await rows(
            c,
            "SELECT id,priority,created_at FROM notices WHERE recipient=$1 AND NOT seen ORDER BY created_at DESC LIMIT 5",
            [u.id],
          ),
        };
        break;

      case "receipt": {
        roles(u, "student");
        const session = id(b.session);
        out = await tx(
          async (snapshot) => {
            const item = await one(
              snapshot,
              `SELECT s.id,m.code,m.term,s.label,s.kind,s.starts_at,r.status,a.recorded_at
          FROM class_results r JOIN class_sessions s ON s.id=r.session_id JOIN modules m ON m.id=s.module_id
          LEFT JOIN attendance a ON a.session_id=s.id AND a.student_id=r.student_id
          WHERE r.student_id=$1 AND s.id=$2 AND m.institution_id=$3`,
              [u.id, session, u.institution_id],
            );
            // Only return this student's events. Staff reasons and other marks are private.
            const history = await rows(
              snapshot,
              `SELECT action,created_at,CASE WHEN action='register' THEN 'present' ELSE details->>'status' END status
          FROM audit_logs WHERE institution_id=$1 AND details->>'session'=$2 AND (
            (action='checkin' AND actor_id=$3::uuid) OR
            (action IN ('correct','absence.review') AND details->>'student'=$3::text) OR
            (action='register' AND details->'students' ? $3::text) OR
            (action='correct.batch' AND details->'previous' @> jsonb_build_array(jsonb_build_object('id',$3::text))))
          ORDER BY id`,
              [u.institution_id, session, u.id],
            );
            return { item, history };
          },
          { readOnly: true, snapshot: true },
        );
        break;
      }
      case "report.version": {
        const version = await one(
          c,
          `SELECT count(*)::text || ':' || coalesce(max(id),0)::text revision,now()::text as_of FROM audit_logs
          WHERE institution_id=$1 AND action NOT IN ('export','read','login','password.changed')`,
          [u.institution_id],
        );
        // A revision detects out-of-order committed log IDs without exposing
        // an institution-wide count/sequence number to the student interface.
        out = {
          revision: s.digest(
            u.institution_id + "|" + u.id + "|" + version.revision,
          ),
          as_of: version.as_of,
        };
        break;
      }
      case "report.page":
      case "dashboard":
        // Dashboard totals, lists and policy summaries reflect one
        // consistent read-only database snapshot in the runtime.
        out = await tx(
          (snapshot) => require("../lib/dashboard").dashboard(snapshot, u, b),
          { readOnly: true, snapshot: true },
        );
        if (action === "dashboard" && u.role === "admin")
          out.connections = require("../lib/connections").available(u);
        break;
      case "policy":
        roles(u, "admin");
        out = await authTx(async (c) => {
          const target = integer(b.target, 1, 100);
          await c.query(
            "UPDATE institutions SET target=$1,name=$2 WHERE id=$3",
            [target, text(b.institution), u.institution_id],
          );
          await audit(c, u, action, { target });
          return { ok: true };
        });
        break;
      case "schedule":
      case "followup":
      case "withdraw":
      case "enrol":
        roles(u, "admin", "lecturer");
        out = await authTx(async (c) => {
          await moduleAccess(c, u, b.module);
          if (action === "schedule") {
            const start = new Date(b.start + "+02:00");
            if (!Number.isFinite(+start)) fail(400, "Check scheduled date");
            if (b.kind && !require("../lib/campus").types.includes(b.kind))
              fail(400, "Unknown activity");
            await one(c, "SELECT id FROM modules WHERE id=$1 FOR UPDATE", [
              b.module,
            ]);
            if (
              (
                await c.query(
                  "SELECT 1 FROM timetable WHERE module_id=$1 AND starts_at=$2 AND coalesce(kind,'Lecture')=$3 LIMIT 1",
                  [b.module, start, b.kind || "Lecture"],
                )
              ).rowCount
            )
              fail(409, "This activity is already scheduled at that time");
            await c.query(
              "INSERT INTO timetable(module_id,label,room,starts_at,kind) VALUES($1,$2,$3,$4,$5)",
              [
                b.module,
                text(b.label),
                text(b.room),
                start,
                b.kind || "Lecture",
              ],
            );
          } else {
            await one(
              c,
              "SELECT id FROM users WHERE id=$1 AND institution_id=$2 AND role='student' AND active",
              [id(b.student), u.institution_id],
            );
            if (action === "followup") {
              await one(
                c,
                "SELECT 1 FROM enrolments WHERE module_id=$1 AND student_id=$2",
                [b.module, b.student],
              );
              if (!["Open", "Resolved"].includes(b.state))
                fail(400, "Choose state");
              await c.query(
                "INSERT INTO followups(module_id,student_id,author,note,state,due) VALUES($1,$2,$3,$4,$5,$6)",
                [
                  b.module,
                  b.student,
                  u.id,
                  text(b.note, 500),
                  b.state,
                  (b.state === "Open" && b.due) || null,
                ],
              );
            } else {
              roles(u, "admin");
              await one(c, "SELECT id FROM modules WHERE id=$1 FOR UPDATE", [
                b.module,
              ]);
              if (action === "withdraw")
                await one(
                  c,
                  "UPDATE enrolments SET withdrawn_at=now() WHERE module_id=$1 AND student_id=$2 AND withdrawn_at IS NULL RETURNING student_id",
                  [b.module, b.student],
                );
              else
                await c.query(
                  "INSERT INTO enrolments(module_id,student_id) VALUES($1,$2) ON CONFLICT(module_id,student_id) DO UPDATE SET joined_at=now(),withdrawn_at=NULL WHERE enrolments.withdrawn_at IS NOT NULL",
                  [b.module, b.student],
                );
            }
          }
          await audit(c, u, action, {
            module: b.module,
            student: b.student,
            state: b.state,
          });
          return { ok: true };
        });
        break;
      case "import":
        roles(u, "admin");
        if (
          !Array.isArray(b.records) ||
          !b.records.length ||
          b.records.length > 25
        )
          fail(400, "Import 1–25 students");
        out = await authTx(async (c) => {
          await moduleAccess(c, u, b.module);
          for (const row of b.records) {
            const email = text(row.email, 254).toLowerCase();
            if (
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
              !s.passwordValid(row.password)
            )
              fail(400, "Invalid email or temporary password");
            const st = await one(
              c,
              "INSERT INTO users(institution_id,name,email,role,password_hash) VALUES($1,$2,$3,'student',$4) RETURNING id",
              [
                u.institution_id,
                text(row.name),
                email,
                await s.hashPassword(row.password),
              ],
            );
            await c.query(
              "INSERT INTO enrolments(module_id,student_id) VALUES($1,$2)",
              [b.module, st.id],
            );
          }
          await audit(c, u, action, {
            count: b.records.length,
            module: b.module,
          });
          return { ok: true };
        });
        break;

      case "account.manage": {
        roles(u, "admin");
        const sensitive = [
          "Suspend",
          "Reactivate",
          "Reset password",
          "Revoke sessions",
        ].includes(b.operation);
        if (sensitive)
          await verifyCurrent(
            req,
            u,
            b.current_admin_password,
            403,
            "Administrator confirmation required",
          );
        const review = sensitive ? text(b.reason, 300) : null;
        out = await authTx(async (c) => {
          const target = await one(
            c,
            "SELECT id FROM users WHERE institution_id=$1 AND id=$2 AND role IN ('student','lecturer') FOR UPDATE",
            [u.institution_id, id(b.user)],
          );
          if (b.operation === "Suspend" || b.operation === "Reactivate") {
            await c.query("UPDATE users SET active=$2 WHERE id=$1", [
              target.id,
              b.operation === "Reactivate",
            ]);
          } else if (b.operation === "Revoke sessions") {
            // Explicitly revoke sessions without changing the account.
          } else if (b.operation === "University ID") {
            await c.query("UPDATE users SET campus_id=$2 WHERE id=$1", [
              target.id,
              text(b.identifier, 48),
            ]);
          } else if (b.operation === "Reset password") {
            if (!s.passwordValid(b.password))
              fail(400, "Initial password must contain 12–128 characters");
            await c.query(
              "UPDATE users SET password_hash=$2,must_change=true WHERE id=$1",
              [target.id, await s.hashPassword(b.password)],
            );
          } else fail(400, "Invalid field");
          await c.query("DELETE FROM auth_sessions WHERE user_id=$1", [
            target.id,
          ]);
          await audit(c, u, action, {
            user: target.id,
            operation: b.operation,
            ...(review ? { reason: review } : {}),
          });
          return { ok: true };
        });
        break;
      }
      case "user.create": {
        roles(u, "admin");
        const email = text(b.email, 254).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          fail(400, "Invalid email");
        if (!["admin", "lecturer", "student"].includes(b.role))
          fail(400, "Invalid role");
        let review = null;
        if (b.role === "admin") {
          if (b.admin_confirmation !== "yes")
            fail(403, "Administrator confirmation required");
          await verifyCurrent(
            req,
            u,
            b.current_admin_password,
            403,
            "Administrator confirmation required",
          );
          review = text(b.reason, 300);
        }
        if (!s.passwordValid(b.password))
          fail(400, "Initial password must contain 12–128 characters");
        const hash = await s.hashPassword(b.password);
        out = await authTx(async (c) => {
          const r = await one(
            c,
            "INSERT INTO users(institution_id,name,email,role,password_hash,campus_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
            [
              u.institution_id,
              text(b.name, 120),
              email,
              b.role,
              hash,
              b.identifier ? text(b.identifier, 48) : null,
            ],
          );
          await audit(c, u, action, {
            user: r.id,
            role: b.role,
            ...(review ? { reason: review } : {}),
          });
          return r;
        });
        break;
      }
      case "module.create": {
        roles(u, "admin");
        out = await authTx(async (c) => {
          await one(
            c,
            "SELECT id FROM users WHERE id=$1 AND institution_id=$2 AND role='lecturer' AND active",
            [id(b.lecturer), u.institution_id],
          );
          const r = await one(
            c,
            "INSERT INTO modules(institution_id,code,title,department,term,lecturer_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
            [
              u.institution_id,
              text(b.code, 30).toUpperCase(),
              text(b.title),
              text(b.department),
              text(b.term, 60),
              b.lecturer,
            ],
          );
          await audit(c, u, action, r);
          return r;
        });
        break;
      }

      case "session.create": {
        roles(u, "admin", "lecturer");
        out = await authTx(async (c) => {
          await teachingAccess(c, u, b.module);
          await one(c, "SELECT id FROM modules WHERE id=$1 FOR UPDATE", [
            b.module,
          ]);
          const kind = b.kind || "Lecture";
          if (!require("../lib/campus").types.includes(kind))
            fail(400, "Unknown activity");
          const overlapping =
            (
              await c.query(
                "SELECT 1 FROM class_sessions WHERE module_id=$1 AND kind=$2 AND NOT cancelled AND closed_at IS NULL AND ends_at>now() LIMIT 1",
                [b.module, kind],
              )
            ).rowCount > 0;
          let parallelReason = null;
          if (overlapping) {
            if (
              !require("../lib/provisioning").parallelSessionsApproved(u) ||
              b.confirm_parallel !== "yes"
            )
              fail(409, "An active class already exists for this activity");
            parallelReason = text(b.parallel_reason, 300);
          }
          const rule = (
            await c.query(
              "SELECT * FROM teaching_rules WHERE module_id=$1 AND kind=$2",
              [b.module, kind],
            )
          ).rows[0];
          const minutes = integer(b.minutes, 1, 240),
            late = rule
              ? Math.min(rule.grace, minutes)
              : integer(b.late, 0, minutes);
          const r = await one(
            c,
            "INSERT INTO class_sessions(module_id,label,ends_at,late_after,secret,kind,required_rate) VALUES($1,$2,now()+$3*interval '1 minute',now()+$4*interval '1 minute',$5,$6,$7) RETURNING id",
            [
              b.module,
              text(b.label),
              minutes,
              late,
              s.random(),
              kind,
              rule?.target || u.target,
            ],
          );
          if (b.slot)
            await one(
              c,
              "UPDATE timetable SET session_id=$1 WHERE id=$2 AND module_id=$3 AND session_id IS NULL AND (kind IS NULL OR kind=$4) RETURNING id",
              [r.id, id(b.slot), b.module, kind],
            );
          await audit(c, u, action, {
            ...r,
            ...(parallelReason ? { parallelReason } : {}),
          });
          return r;
        });
        break;
      }
      case "session.close": {
        roles(u, "admin", "lecturer");
        out = await authTx(async (c) => {
          await one(
            c,
            "SELECT s.* FROM class_sessions s JOIN modules m ON m.id=s.module_id WHERE s.id=$1 AND m.institution_id=$2 AND ($3='admin' OR m.lecturer_id=$4 OR EXISTS(SELECT 1 FROM duties d WHERE d.module_id=m.id AND d.staff_id=$4 AND d.duty='Tutor')) FOR UPDATE OF s",
            [id(b.session), u.institution_id, u.role, u.id],
          );
          const closed = await c.query(
            "UPDATE class_sessions SET closed_at=now() WHERE id=$1 AND closed_at IS NULL AND NOT cancelled RETURNING id",
            [b.session],
          );
          if (closed.rowCount)
            await audit(c, u, action, { session: b.session });
          return { ok: true };
        });
        break;
      }
      case "qr": {
        roles(u, "admin", "lecturer");
        const a = await one(
          c,
          "SELECT s.* FROM class_sessions s JOIN modules m ON m.id=s.module_id WHERE s.id=$1 AND m.institution_id=$2 AND ($3='admin' OR m.lecturer_id=$4 OR EXISTS(SELECT 1 FROM duties d WHERE d.module_id=m.id AND d.staff_id=$4 AND d.duty='Tutor'))",
          [id(b.session), u.institution_id, u.role, u.id],
        );
        if (a.cancelled || a.closed_at || new Date(a.ends_at) <= new Date())
          fail(409, "Session is closed");
        const now = Date.now();
        const token = s.qrToken(a.id, a.secret, now);
        const stat = await one(
          c,
          "SELECT count(*)::int enrolled,count(*) FILTER(WHERE status IN ('present','late'))::int attended FROM class_results WHERE session_id=$1",
          [a.id],
        );
        out = {
          ...stat,
          token,
          image: await QR.toDataURL(token, { width: 340, margin: 2 }),
          expires_in: Math.max(
            1,
            Math.min(
              30 - (Math.floor(now / 1000) % 30),
              Math.ceil((new Date(a.ends_at).getTime() - now) / 1000),
            ),
          ),
        };
        break;
      }
      case "checkin": {
        roles(u, "student");
        const token = text(b.token, 220);
        const sid = token.split(".")[0];
        if (!s.uuid(sid))
          fail(400, "QR expired or invalid; scan the current code");
        out = await authTx(async (c) => {
          const a = await one(
            c,
            "SELECT s.* FROM class_sessions s JOIN modules m ON m.id=s.module_id JOIN roster_members e ON e.session_id=s.id WHERE s.id=$1 AND e.student_id=$2 AND m.institution_id=$3 FOR SHARE OF s",
            [sid, u.id, u.institution_id],
          );
          if (a.cancelled || a.closed_at || new Date(a.ends_at) <= new Date())
            fail(409, "Session is closed");
          if (!s.verifyQR(token, a.id, a.secret))
            fail(400, "QR expired or invalid; scan the current code");
          const r = (
            await c.query(
              `WITH mark AS (
 INSERT INTO attendance(session_id,student_id,status)
 VALUES ($1,$2,CASE WHEN now()>$3::timestamptz THEN 'late' ELSE 'present' END)
 ON CONFLICT DO NOTHING RETURNING session_id,student_id,status,recorded_at),
 acknowledgement AS (INSERT INTO notices(recipient,body) SELECT student_id,$4::text || ' · ' || status || ' recorded' FROM mark RETURNING id,body,created_at),
 logged AS (INSERT INTO audit_logs(institution_id,actor_id,action,details)
 SELECT $5,student_id,'checkin',jsonb_build_object('session',session_id,'status',status) FROM mark)
 SELECT mark.session_id,mark.status,mark.recorded_at,acknowledgement.id,acknowledgement.body,acknowledgement.created_at FROM mark CROSS JOIN acknowledgement`,
              [sid, u.id, a.late_after, a.label, u.institution_id],
            )
          ).rows[0];
          if (!r) fail(409, "Attendance already recorded");
          return r;
        });
        break;
      }
      case "roster": {
        roles(u, "admin", "lecturer");
        const a = await classAccess(c, u, b.session);
        out = {
          roster: await rows(
            c,
            "SELECT u.id,u.name,u.email,u.campus_id,a.recorded_at::text stamp,a.status IS NOT NULL AS recorded,CASE WHEN s.cancelled THEN 'cancelled' ELSE COALESCE(a.status,CASE WHEN s.closed_at IS NOT NULL OR s.ends_at<=now() THEN 'absent' ELSE 'pending' END) END status FROM roster_members e JOIN users u ON u.id=e.student_id JOIN class_sessions s ON s.id=e.session_id LEFT JOIN attendance a ON a.student_id=u.id AND a.session_id=s.id WHERE s.id=$1 ORDER BY u.name",
            [a.id],
          ),
        };
        break;
      }
      case "correct.batch": {
        roles(u, "admin", "lecturer");
        const session = id(b.session),
          reason = text(b.reason, 500);
        if (!Array.isArray(b.marks) || !b.marks.length || b.marks.length > 100)
          fail(400, "Invalid field");
        if (!["present", "late", "absent", "excused"].includes(b.status))
          fail(400, "Invalid status");
        const ids = b.marks.map((mark) => id(mark?.id));
        out = await authTx(async (c) => {
          await classAccess(c, u, session);
          const locked = await one(
            c,
            "SELECT id,cancelled FROM class_sessions WHERE id=$1 FOR UPDATE",
            [session],
          );
          if (locked.cancelled) fail(409, "Cancelled class");
          const before = await rows(
            c,
            `SELECT r.student_id id,r.status,a.recorded_at::text stamp
            FROM class_results r LEFT JOIN attendance a USING(session_id,student_id)
            WHERE r.session_id=$1 AND r.student_id=ANY($2::uuid[])`,
            [session, ids],
          );
          if (
            before.length !== ids.length ||
            before.some(
              (r) =>
                !b.marks.some(
                  (m) =>
                    m.id === r.id &&
                    m.stamp === r.stamp &&
                    (m.status === "pending" ? "open" : m.status) === r.status,
                ),
            )
          )
            fail(
              409,
              "Roster or marks changed. Review the register before retrying. No changes made.",
            );
          await c.query(
            `INSERT INTO attendance(session_id,student_id,status)
            SELECT $1,unnest($2::uuid[]),$3 ON CONFLICT(session_id,student_id)
            DO UPDATE SET status=excluded.status,recorded_at=now()`,
            [session, ids, b.status],
          );
          await audit(c, u, action, {
            session,
            reason,
            previous: before,
            status: b.status,
            count: ids.length,
          });
          return { ok: true };
        });
        break;
      }
      case "correct": {
        roles(u, "admin", "lecturer");
        if (!["present", "late", "absent", "excused"].includes(b.status))
          fail(400, "Invalid status");
        out = await authTx(async (c) => {
          const a = await classAccess(c, u, b.session);
          if (a.cancelled) fail(409, "Cancelled class");
          const old = await lockMark(c, a.id, id(b.student));
          const reason = text(b.reason, 500);
          await c.query(
            "INSERT INTO attendance(session_id,student_id,status) VALUES($1,$2,$3) ON CONFLICT(session_id,student_id) DO UPDATE SET status=excluded.status,recorded_at=now()",
            [a.id, b.student, b.status],
          );
          await audit(c, u, action, {
            session: a.id,
            student: b.student,
            previous: old,
            status: b.status,
            reason,
          });
          return { ok: true };
        });
        break;
      }
      case "absence": {
        roles(u, "student");
        out = await authTx(async (c) => {
          const a = await one(
            c,
            "SELECT s.id FROM class_sessions s JOIN roster_members e ON e.session_id=s.id JOIN modules m ON m.id=s.module_id WHERE s.id=$1 AND e.student_id=$2 AND m.institution_id=$3",
            [id(b.session), u.id, u.institution_id],
          );
          if ((await lockMark(c, a.id, u.id, true)) !== "absent")
            fail(409, "Only missed classes qualify");
          const r = await one(
            c,
            "INSERT INTO absence_requests(session_id,student_id,reason) VALUES($1,$2,$3) RETURNING id",
            [a.id, u.id, text(b.reason, 500)],
          );
          await audit(c, u, action, r);
          return r;
        });
        break;
      }
      case "absence.review": {
        roles(u, "admin", "lecturer");
        if (!["approved", "rejected"].includes(b.status))
          fail(400, "Invalid decision");
        out = await authTx(async (c) => {
          const r = await one(
            c,
            "SELECT r.* FROM absence_requests r JOIN class_sessions s ON s.id=r.session_id JOIN modules m ON m.id=s.module_id WHERE r.id=$1 AND m.institution_id=$2 AND ($3='admin' OR m.lecturer_id=$4) AND r.status='pending' FOR UPDATE OF r",
            [id(b.request), u.institution_id, u.role, u.id],
          );
          if (
            b.status === "approved" &&
            (await lockMark(c, r.session_id, r.student_id, true)) !== "absent"
          )
            fail(409, "Attendance has changed. Review the roster.");
          await c.query("UPDATE absence_requests SET status=$1 WHERE id=$2", [
            b.status,
            r.id,
          ]);
          if (b.status === "approved")
            await c.query(
              "INSERT INTO attendance(session_id,student_id,status) VALUES($1,$2,'excused') ON CONFLICT(session_id,student_id) DO UPDATE SET status='excused',recorded_at=now()",
              [r.session_id, r.student_id],
            );
          await c.query("INSERT INTO notices(recipient,body) VALUES($1,$2)", [
            r.student_id,
            "Absence request " + b.status + ". See Requests for details.",
          ]);
          await audit(c, u, action, {
            request: r.id,
            session: r.session_id,
            student: r.student_id,
            status: b.status,
          });
          return { ok: true };
        });
        break;
      }
      default:
        out = await authTx((c) =>
          require("../lib/campus").campus(c, u, b, {
            text,
            id,
            integer,
            roles,
            fail,
            one,
            audit,
            moduleAccess,
            key,
          }),
        );
    }
    return res.status(200).json(out);
  } catch (e) {
    if (!e.status) console.error("EdUTEND API error", e.code || e.name);
    return res.status(e.status || (e.code === "23505" ? 409 : 500)).json({
      error: e.status
        ? e.message
        : e.code === "23505"
          ? "Record already exists"
          : "Service unavailable or database not initialised",
    });
  }
}
module.exports = handler;

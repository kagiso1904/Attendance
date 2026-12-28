// Operator-only helpers. Call inside the dedicated EdUTEND transaction; never
// invoke from the public app or automatically enable a deployment.
const s = require("./security");
const fail = (message) => {
  throw Error(message);
};
const field = (v, max) =>
  typeof v === "string" && v.trim() && v.trim().length <= max
    ? v.trim()
    : fail("Invalid bootstrap field");
function credentials(env) {
  const email = field(env.ADMIN_EMAIL, 254).toLowerCase();
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !s.passwordValid(env.ADMIN_PASSWORD)
  )
    fail("Invalid email or temporary password");
  return { email, password: env.ADMIN_PASSWORD };
}
async function bootstrapAdmin(c, env) {
  const { email, password } = credentials(env),
    name = field(env.ADMIN_NAME, 120),
    institution = field(env.INSTITUTION_NAME, 150);
  if (institution.length < 2) fail("Invalid institution name");
  const hash = await s.hashPassword(password);
  await c.query("SELECT pg_advisory_xact_lock(61402965)");
  if (
    (
      await c.query(
        "SELECT EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM institutions) AS present",
      )
    ).rows[0].present
  )
    fail("Initial setup is already complete");
  const { id: org } = (
    await c.query("INSERT INTO institutions(name) VALUES($1) RETURNING id", [
      institution,
    ])
  ).rows[0];
  const { id } = (
    await c.query(
      "INSERT INTO users(institution_id,email,name,role,password_hash,must_change) VALUES($1,$2,$3,'admin',$4,true) RETURNING id",
      [org, email, name, hash],
    )
  ).rows[0];
  await c.query(
    "INSERT INTO audit_logs(institution_id,actor_id,action,details) VALUES($1,$2,'institution.setup','{}'::jsonb)",
    [org, id],
  );
  return { id };
}
async function recoverAdmin(c, env) {
  if (
    env.EDUTEND_ADMIN_RECOVERY !== "approved" ||
    !s.uuid(env.ADMIN_RECOVERY_ID)
  )
    fail(
      "Explicit operator approval and the exact administrator UUID are required",
    );
  const { email, password } = credentials(env),
    reason = field(env.ADMIN_RECOVERY_REASON, 300);
  const hash = await s.hashPassword(password);
  const u = (
    await c.query(
      "SELECT id,institution_id,email,password_hash FROM users WHERE id=$1 AND email=$2 AND active AND role='admin' FOR UPDATE",
      [env.ADMIN_RECOVERY_ID, email],
    )
  ).rows[0];
  if (!u)
    fail("Active administrator with the specified ID and email not found");
  if (await s.checkPassword(password, u.password_hash))
    fail("Choose a different password");
  await c.query(
    "UPDATE users SET password_hash=$1,must_change=true WHERE id=$2",
    [hash, u.id],
  );
  await c.query("DELETE FROM auth_sessions WHERE user_id=$1", [u.id]);
  await c.query(
    "INSERT INTO audit_logs(institution_id,actor_id,action,details) VALUES($1,$2,'admin.recovered',$3)",
    [
      u.institution_id,
      u.id,
      JSON.stringify({ reason, operatorRecovery: true }),
    ],
  );
  return { id: u.id };
}
module.exports = { bootstrapAdmin, recoverAdmin };

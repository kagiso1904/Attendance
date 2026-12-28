// One-time bootstrap policy, independent of Vercel/HTTP. A configured hash
// without a short explicit expiry is NOT an enabled setup endpoint.
const { digest, equal } = require("./security");
const { isIP } = require("node:net");
const MAX_WINDOW = 24 * 60 * 60 * 1000;
function setupConfig(env = process.env, now = Date.now()) {
  const hash = env.EDUTEND_SETUP_HASH,
    raw = env.EDUTEND_SETUP_EXPIRES_AT;
  if (
    typeof hash !== "string" ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    typeof raw !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(raw)
  )
    return null;
  const expires = Date.parse(raw);
  if (!Number.isFinite(expires) || expires <= now || expires - now > MAX_WINDOW)
    return null;
  return { hash, expires };
}
function verifySetupCode(code, config) {
  return (
    !!config &&
    typeof code === "string" &&
    /^[A-Za-z0-9_-]{32,128}$/.test(code) &&
    equal(digest(code), config.hash)
  );
}
function clientNetwork(req, env = process.env) {
  // Vercel's connection metadata is used only in its hosted runtime; direct
  // local callers cannot set that header to bypass a database-backed counter.
  const value =
    env.VERCEL === "1"
      ? req.headers?.["x-vercel-forwarded-for"]
      : req.socket?.remoteAddress;
  const ip = typeof value === "string" ? value.split(",")[0].trim() : "";
  return isIP(ip) ? ip : "unknown";
}
const limitKey = (scope, identity) =>
  digest("edutend.limit.v2|" + scope + "|" + identity);
async function reserve(c, key, max) {
  const r = (
    await c.query(
      `INSERT INTO login_limits(key,attempts,until_at) VALUES($1,1,now()+interval '15 minutes')
 ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_limits.until_at<=now() THEN 1 ELSE LEAST(login_limits.attempts+1,$2::int+1) END,
 until_at=CASE WHEN login_limits.until_at<=now() THEN now()+interval '15 minutes' ELSE login_limits.until_at END RETURNING attempts`,
      [key, max],
    )
  ).rows[0];
  return r.attempts <= max;
}
async function setupAttempt(c, req, env = process.env) {
  const network = limitKey("setup.network", clientNetwork(req, env)),
    global = limitKey("setup.global", "first-institution");
  // Do not charge the global bucket for requests already blocked locally.
  return (await reserve(c, network, 5)) && (await reserve(c, global, 30));
}
async function loginAttempt(c, req, email, env = process.env) {
  const network = limitKey("login.network", clientNetwork(req, env)),
    pair = limitKey("login.pair", email + "|" + clientNetwork(req, env)),
    account = limitKey("login.account", email);
  if (
    !(await reserve(c, network, 80)) ||
    !(await reserve(c, pair, 8)) ||
    !(await reserve(c, account, 24))
  )
    return null;
  return { pair, account };
}
async function clearLoginAttempts(c, keys) {
  if (keys)
    await c.query("DELETE FROM login_limits WHERE key=ANY($1::text[])", [
      [keys.pair, keys.account],
    ]);
}
const parallelSessionsApproved = (u, env = process.env) =>
  !!u?.institution_id &&
  u.role !== "student" &&
  env.EDUTEND_PARALLEL_SESSION_APPROVAL === "approved" &&
  env.EDUTEND_PARALLEL_SESSION_ORG === u?.institution_id;
module.exports = {
  parallelSessionsApproved,
  setupConfig,
  verifySetupCode,
  clientNetwork,
  limitKey,
  reserve,
  setupAttempt,
  loginAttempt,
  clearLoginAttempts,
};

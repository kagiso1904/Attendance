// One preconfigured issuer per deployment. Map only pre-provisioned university accounts.
const { random } = require("./security");
const {
  OIDC_ISSUER: issuer,
  OIDC_CLIENT_ID: client,
  OIDC_SECRET: secret,
  OIDC_ORIGIN: origin,
  OIDC_INSTITUTION: institution,
} = process.env;
const enabled = Boolean(
  process.env.EDUTEND_INSTITUTIONAL_SSO === "approved" &&
  issuer &&
  client &&
  secret &&
  institution &&
  origin?.startsWith("https://") &&
  issuer.startsWith("https://"),
);
async function sso(req, res, c, issue) {
  if (!enabled || origin !== "https://" + req.headers.host)
    return res.status(404).json({ error: "University sign-in is unavailable" });
  const target = new URL("/api?sso=callback", origin);
  const redirect = (to) => {
    res.statusCode = 303;
    res.setHeader("Location", to);
    res.end();
  };
  const set = (v, age) =>
    res.setHeader(
      "Set-Cookie",
      "__Host-edtflow=" +
        v +
        "; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=" +
        age,
    );
  try {
    const oidc = await import("openid-client");
    const config = await oidc.discovery(new URL(issuer), client, secret);
    if (req.query.sso === "start") {
      const state = random(),
        nonce = random(),
        verifier = oidc.randomPKCECodeVerifier();
      set([state, nonce, verifier].join("|"), 300);
      return redirect(
        oidc.buildAuthorizationUrl(config, {
          redirect_uri: target.href,
          scope: "openid email",
          state,
          nonce,
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
          code_challenge_method: "S256",
        }).href,
      );
    }
    const flow = (req.headers.cookie || "").match(
      /(?:^|;\s*)__Host-edtflow=([^;]+)/,
    )?.[1];
    set("", 0);
    if (!flow) throw Error();
    const [expectedState, expectedNonce, pkceCodeVerifier] = flow.split("|");
    const grant = await oidc.authorizationCodeGrant(
      config,
      new URL(req.url, origin),
      { expectedState, expectedNonce, pkceCodeVerifier, idTokenExpected: true },
    );
    const claims = grant.claims();
    if (claims.email_verified !== true || typeof claims.email !== "string")
      throw Error();
    const user = (
      await c.query(
        "SELECT * FROM users WHERE active AND email=$1 AND institution_id=$2 AND NOT must_change",
        [claims.email.toLowerCase(), institution],
      )
    ).rows[0];
    if (!user) throw Error();
    await issue(user);
    return redirect("/portal.html");
  } catch {
    return redirect("/portal.html?signin=failed");
  }
}
module.exports = { sso, enabled };

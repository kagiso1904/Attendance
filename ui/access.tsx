import React, { useEffect, useState } from "react";
import { api, Account, Field, date, t, reason, Language } from "./core";
import { readOfflineTimetable, clearOfflineTimetable } from "./offline";
export function Brand({ name, icon }: { name?: string; icon?: string }) {
  return (
    <a className="brand" href="/" title={t("Home")}>
      <img src={icon || "/icon.svg"} width="42" height="48" alt="" />
      {name || "EdUTEND"}
    </a>
  );
}
type AccessProps = {
  me?: Account;
  refresh: () => Promise<void>;
  logout: () => void;
};
export function Access({ me, refresh, logout }: AccessProps) {
  const [service, status] = useState<{
    setupAvailable?: boolean;
    sso?: boolean;
    ok: boolean;
  }>();
  const [visible, toggle] = useState(false),
    [saved, show] = useState(location.hash === "#saved"),
    [busy, start] = useState(false);
  const [error, fail] = useState(
    location.search.includes("signin=failed")
      ? "University sign-in could not be completed. Check your account with your administrator."
      : "",
  );
  useEffect(() => {
    let active = true;
    fetch("/api")
      .then(async (r) => {
        const info = await r.json();
        if (active) status({ ...info, ok: r.ok });
      })
      .catch(() => {
        if (active) status({ ok: false });
      });
    const hash = () => show(location.hash === "#saved");
    window.addEventListener("hashchange", hash);
    return () => {
      active = false;
      window.removeEventListener("hashchange", hash);
    };
  }, []);
  const [entries, setEntries] = useState(() => readOfflineTimetable());
  useEffect(() => {
    if (!saved) return;
    const update = () => setEntries(readOfflineTimetable());
    update();
    const timer = window.setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [saved]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    start(true);
    fail("");
    const f = e.currentTarget;
    try {
      await api(f.id, Object.fromEntries(new FormData(f)));
      f.reset();
      await refresh();
    } catch (e) {
      fail(reason(e));
    } finally {
      start(false);
    }
  }
  return (
    <>
      <a className="skip" href="#app">
        {t("Skip to main content")}
      </a>
      <header>
        <Brand />
        <div className="accessActions">
          <Language />
          {me && <button onClick={logout}>{t("Sign out")}</button>}
        </div>
      </header>
      <main id="app" tabIndex={-1}>
        <section className="hero">
          <p className="eyebrow">{t("University services")}</p>
          <h1>{t("Academic attendance portal")}</h1>
          <p>
            {t(
              "Access your class timetable, attendance records and absence requests in one place.",
            )}
          </p>
        </section>
        <section className="panel login">
          <p className="eyebrow">{t("Institutional access")}</p>
          <h2>{t(me ? "Set a new password" : "Sign in")}</h2>
          {me ? (
            <form id="password" data-action="password" onSubmit={submit}>
              <Field
                label="Initial password"
                name="current"
                type="password"
                autoComplete="current-password"
              />
              <Field
                label="New password (12+ characters)"
                name="password"
                type="password"
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
              />
              <button disabled={busy}>{t("Update password")}</button>
            </form>
          ) : (
            <>
              <p>{t("Use the account issued by your university.")}</p>
              {service?.sso && (
                <a href="/api?sso=start" className="sso">
                  {t("University single sign-on")}
                </a>
              )}
              <form id="login" onSubmit={submit}>
                <Field
                  label="University email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="name@university.ac.za"
                />
                <div className="passwordActions">
                  <label htmlFor="password">{t("Password")}</label>
                  <button
                    type="button"
                    id="reveal"
                    aria-controls="password"
                    aria-pressed={visible}
                    onClick={() => toggle(!visible)}
                  >
                    {t(visible ? "Hide password" : "Show password")}
                  </button>
                </div>
                <input
                  type={visible ? "text" : "password"}
                  id="password"
                  name="password"
                  autoComplete="current-password"
                  required
                />

                <button type="submit" disabled={busy}>
                  {t(busy ? "Please wait…" : "Sign in")}{" "}
                  <span aria-hidden="true">→</span>
                </button>
              </form>
              <details>
                <summary>{t("Need help signing in?")}</summary>
                <p>
                  {t(
                    "For a new account or a password reset, contact your university’s EdUTEND administrator. Use your full university email address.",
                  )}
                </p>
              </details>
              <button
                className="secondary"
                id="saved"
                aria-expanded={saved}
                aria-controls="cached"
                onClick={() => show(!saved)}
              >
                {t("View offline timetable")}
              </button>
              <div id="cached" hidden={!saved}>
                <p>
                  {t(
                    "Saved timetable details expire after 24 hours. Clear them before sharing this device.",
                  )}
                </p>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    clearOfflineTimetable();
                    setEntries([]);
                  }}
                >
                  {t("Clear saved timetable")}
                </button>
                {Array.isArray(entries) && entries.length ? (
                  <div className="scroll" tabIndex={0}>
                    <table>
                      <thead>
                        <tr>
                          {["Module", "Date", "Venue"].map((h) => (
                            <th key={h}>{t(h)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {entries.filter(Array.isArray).map((row, i) => (
                          <tr key={i}>
                            {row.map((x, j) => (
                              <td key={j}>
                                {j === 1 && typeof x === "number"
                                  ? date(x)
                                  : String(x)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p role="status">{t("No timetable saved on this device.")}</p>
                )}
              </div>
              {location.pathname === "/setup.html" &&
                service?.ok &&
                !service.setupAvailable && (
                  <p role="status">
                    {t("Initial setup is unavailable")}.{" "}
                    {t("Contact your university administrator for assistance.")}
                  </p>
                )}
              {location.pathname === "/setup.html" &&
                service?.setupAvailable && (
                  <details>
                    <summary>{t("First administrator setup")}</summary>
                    <p>
                      {t(
                        "Use your one-time setup code to register the first institution and administrator. No public registration is available.",
                      )}
                    </p>
                    <p>
                      {t(
                        "The setup code expires and repeated incorrect attempts are limited.",
                      )}
                    </p>
                    <form id="setup" onSubmit={submit}>
                      <Field
                        label="Setup code"
                        name="setup_code"
                        type="password"
                        minLength={32}
                        maxLength={128}
                        autoComplete="off"
                      />
                      <Field label="Institution name" name="institution" />
                      <Field label="Administrator name" name="name" />
                      <Field label="Email" name="email" type="email" />
                      <Field
                        label="Choose password (12+ characters)"
                        name="password"
                        type="password"
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={128}
                      />
                      <button disabled={busy}>
                        {t("Activate institution")}
                      </button>
                    </form>
                  </details>
                )}
            </>
          )}
          <p id="login-error" role="alert">
            {t(error)}
          </p>
        </section>
      </main>
      <footer>
        <span>EdUTEND 6.1</span>
        <span role="status" id="health" className={service?.ok ? "online" : ""}>
          {t(
            !service
              ? "Checking service…"
              : service.ok
                ? "Attendance service online"
                : "Service unavailable",
          )}
        </span>
        <span>{t("South African Standard Time")}</span>
      </footer>
    </>
  );
}

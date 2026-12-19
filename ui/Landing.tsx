import { Language, t, lang } from "./core";
export function Landing() {
  if (location.pathname.startsWith("/universities"))
    return (
      <main id="app" className="bound uniGuide">
        <header>
          <a className="brand" href="/">
            <img width="39" height="46" src="/icon.svg" alt="" />
            EdUTEND
          </a>
          <Language />
        </header>
        <section className="intro">
          <div className="copy">
            <p className="kicker">{t("For universities")}</p>
            <h1>{t("Start with one faculty.")}</h1>
            <p className="lead">
              {t(
                "Compare registers, review attendance disputes and agree on support procedures before a wider rollout.",
              )}
            </p>
            <div className="links">
              <a className="cta" href="/EdUTEND-6.0.html" download>
                {t("Download the guide in English")} ↓
              </a>
            </div>
          </div>
          <div className="guideSteps">
            <h2>{t("University guide")}</h2>
            <h3>01 · {t("Attendance")}</h3>
            <p>
              {t(
                "Only completed classes count. Late arrivals count as present. Approved absences are excluded.",
              )}
            </p>
            <h3>02 · {t("Student services")}</h3>
            <p>
              {t(
                "EdUTEND records enrolments, class attendance and support requests. Teaching staff can review their classes. Advisors can see cases assigned to them. Your university manages record retention.",
              )}
            </p>
            <h3>03 · {t("Connections")}</h3>
            <p>{t("University systems stay disconnected until approval.")}</p>
            <a href="/EdUTEND-6.0.html">{t("Read the guide in English")} →</a>
          </div>
        </section>
        <section className="pilotBrief">
          <div>
            <p className="kicker">EdUTEND 6.0</p>
            <h2>{t("Prepare a pilot proposal")}</h2>
            <p>
              {t(
                "Download a draft for your university. Nothing is submitted or stored online.",
              )}
            </p>
          </div>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const details = Array.from(
                new FormData(e.currentTarget).entries(),
              ).map(([key, value]) => t(key) + " — " + String(value).trim());
              const body = [
                "EdUTEND 6.0 · " + t("For universities"),
                "",
                ...details,
                "",
                t(
                  "Compare registers, review attendance disputes and agree on support procedures before a wider rollout.",
                ),
                t("University systems stay disconnected until approval."),
                "",
                location.origin + "/EdUTEND-6.0.html",
              ];
              const a = document.createElement("a");
              a.download = "EdUTEND-6.0-" + lang() + ".txt";
              a.href = URL.createObjectURL(
                new Blob([body.join("\r\n")], {
                  type: "text/plain;charset=utf-8",
                }),
              );
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 3000);
            }}
          >
            {["Institution name", "Faculty", "Term", "Module code"].map(
              (key) => (
                <label key={key}>
                  {t(key)}
                  <input name={key} required maxLength={120} pattern=".*\S.*" />
                </label>
              ),
            )}
            <button className="cta" type="submit">
              {t("Download proposal")} ↓
            </button>
          </form>
        </section>
      </main>
    );
  return (
    <>
      <a className="skip" href="#app">
        {t("Skip to main content")}{" "}
      </a>
      <header>
        <a className="brand" href="/">
          <img src="/icon.svg" width="39" height="46" alt="" />
          EdUTEND
        </a>
        <div className="anchors">
          <a href="/universities.html">{t("For universities")} </a>
          <a href="#access">{t("Getting started")} </a>
          <a href="#help">{t("Help")} </a>
        </div>
        <Language />
        <div id="identity">
          <a className="cta" href="/portal.html">
            <b className="longAccess">{t("Sign in")}</b>
            <b className="shortAccess">
              {t(["en", "af"].includes(lang()) ? "Sign in" : "Portal")}
            </b>{" "}
            <span aria-hidden="true">→</span>
          </a>
        </div>
      </header>
      <main id="app" tabIndex={-1}>
        <section className="intro">
          <div className="copy">
            <p className="kicker">{t("South African higher education")} </p>
            <h1>
              {t("Every lecture")} <em>{t("counts.")} </em>
            </h1>
            <p className="lead">
              {t(
                "Record your attendance, track your progress and get support from your university.",
              )}{" "}
            </p>
            <div className="links">
              <a className="cta" href="/portal.html">
                {t("Open my portal")} <span aria-hidden="true">→</span>
              </a>
              <a href="#access">
                {t("How it works")} <span aria-hidden="true">↓</span>
              </a>
            </div>
          </div>
          <div className="print">
            <img
              width="800"
              height="720"
              src="/vendor/quad.svg"
              alt={t("Students walking to campus under jacaranda trees")}
            />
          </div>
        </section>
        <section id="campus" className="audience">
          <div className="bound">
            <div className="role">
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="m1 9 11-5 11 5-11 5zM6 12v5q6 5 12 0v-5M22 10v7" />
              </svg>
              <div>
                <h2>{t("Students")} </h2>
                <p>
                  {t(
                    "Find your next class, scan the attendance code and track your progress.",
                  )}{" "}
                </p>
              </div>
            </div>
            <div className="role">
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M2 3h20M4 3v13h16V3M12 16v5m-5 0 5-5 5 5M8 8h8m-8 4h4" />
              </svg>
              <div>
                <h2>{t("Lecturers")} </h2>
                <p>
                  {t(
                    "Open a register, see who has checked in and review absence requests.",
                  )}{" "}
                </p>
              </div>
            </div>
            <div className="role">
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="m2 8 10-6 10 6H2Zm1 11h18M1 22h22M5 11v5m5-5v5m4-5v5m5-5v5" />
              </svg>
              <div>
                <h2>{t("Universities")} </h2>
                <p>
                  {t(
                    "Set attendance rules and compare attendance across faculties.",
                  )}{" "}
                </p>
              </div>
            </div>
          </div>
        </section>
        <section className="guide bound" id="access">
          <div>
            <p className="kicker">{t("Getting started")} </p>
            <h2>{t("From sign-in to class")} </h2>
            <a href="/portal.html">
              {t("Sign in")} <span aria-hidden="true">→</span>
            </a>
          </div>
          <ol>
            <li>
              <b>{t("Use your university account.")} </b>
              <p>
                {t(
                  "Enter the email address and password issued by your university.",
                )}{" "}
              </p>
            </li>
            <li>
              <b>{t("Open your timetable.")} </b>
              <p>
                {t(
                  "Check the venue and start time for your next lecture.",
                )}{" "}
              </p>
            </li>
            <li>
              <b>{t("Record your attendance.")} </b>
              <p>
                {t(
                  "Scan the QR code or enter the attendance code. Wait for confirmation that your attendance has been recorded.",
                )}{" "}
              </p>
            </li>
          </ol>
        </section>
        <section className="guide bound" id="help">
          <div>
            <p className="kicker">{t("Student services")} </p>
            <h2>{t("Need help?")} </h2>
          </div>
          <div>
            <details>
              <summary>{t("How do I get an account?")} </summary>
              <p>
                {t(
                  "For a new account or a password reset, contact your university’s EdUTEND administrator. Use your full university email address.",
                )}{" "}
              </p>
            </details>
            <details>
              <summary>{t("What if I lose my connection?")} </summary>
              <p>
                {t(
                  "Ask your lecturer to use the manual register. You can also request an attendance review when you reconnect.",
                )}{" "}
              </p>
              <a href="/portal.html#saved">{t("View offline timetable")} </a>
            </details>
            <details>
              <summary>{t("Who can see my records?")} </summary>
              <p>
                {t(
                  "EdUTEND records enrolments, class attendance and support requests. Teaching staff can review their classes. Advisors can see cases assigned to them. Your university manages record retention.",
                )}{" "}
              </p>
            </details>
          </div>
        </section>
      </main>
      <footer>
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" width="32" height="38" />
          EdUTEND
        </a>
        <a href="/universities.html">{t("For universities")}</a>
        <span>{t("South African Standard Time")} </span>
        <a href="/portal.html">{t("Sign in")} </a>
      </footer>
    </>
  );
}

import React, { useRef, useState } from "react";
import { t, lang } from "./core";

const scopeFields = [
  ["institution", "Institution name", 80],
  ["faculty", "Faculty", 80],
  ["term", "Term", 40],
  ["module", "Module code", 30],
] as const;
const manualOptions = [
  "Approved paper register",
  "Accessible staff-assisted register",
  "Existing institution-managed register",
] as const;
const roles = [
  "Faculty sponsor",
  "Module coordinator",
  "Student representative",
  "Teaching support lead",
  "IT services lead",
  "Information officer",
] as const;
type Draft = {
  institution: string;
  faculty: string;
  term: string;
  module: string;
  activity: string;
  duration: string;
  manual: string;
};
const stages = [
  "Confirm scope, reconcile the roster and train responsible staff.",
  "Run EdUTEND alongside the approved manual register and reconcile every class.",
  "Test connectivity loss, accessible alternatives, corrections and disputes.",
  "Compare exports and register totals, review feedback and record the decision.",
];
const criteria = [
  "Zero lost confirmations, duplicate marks or unexplained export differences.",
  "At least 98% first-attempt success for valid check-ins and register opening under 15 seconds.",
  "No unresolved accessibility barrier or unauthorised disclosure.",
];
const decisionOptions = [
  "Defer",
  "Repeat pilot",
  "Approve defined scope",
] as const;
function scopeRows(d: Draft): [string, string][] {
  return [
    ...scopeFields.map(([k, label]) => [t(label), d[k]] as [string, string]),
    [t("Activity"), t(d.activity)],
    [t("Pilot duration"), d.duration + " " + t("weeks")],
    [t("Manual attendance alternative"), t(d.manual)],
  ];
}
function plainDraft(d: Draft) {
  const lines = [
    "EdUTEND · " + t("University pilot decision brief"),
    t("Draft for internal review; nothing sent."),
    "",
    ...scopeRows(d).map(([label, value]) => label + ": " + value),
    "",
    t("Responsible roles"),
    ...roles.map((role) => t(role) + ": _________________________"),
    "",
    t("Suggested evaluation stages"),
    ...stages.map((s, i) => i + 1 + ". " + t(s)),
    "",
    t("Suggested acceptance criteria"),
    ...criteria.map((s) => "• " + t(s)),
    "",
    t("Stop and approval conditions"),
    t(
      "Stop for unauthorised disclosure, unexplained discrepancies or unresolved accessibility barriers. No real student data or integrations before written institutional approval.",
    ),
    t(
      "Confirm privacy, hosting, accessibility, procurement and support responsibilities before rollout.",
    ),
    "",
    t("Decision record"),
    ...decisionOptions.map((s) => "[ ] " + t(s)),
    t("Evidence and outstanding risks") + ": _________________________",
    t("Authorised signatory and date") + ": _________________________",
    "",
    t("Read the guide in English") +
      ": " +
      location.origin +
      "/EdUTEND-6.0.html",
  ];
  return lines.join("\r\n");
}
export function PilotProposal() {
  const [draft, setDraft] = useState<Draft>();
  const title = useRef<HTMLHeadingElement>(null);
  function preview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget),
      next = Object.fromEntries(
        [...fd].map(([k, v]) => [
          k,
          String(v)
            .replace(/[\r\n\t]/g, " ")
            .trim(),
        ]),
      ) as Draft;
    if (
      scopeFields.some(([k]) => !next[k]) ||
      !manualOptions.includes(next.manual as (typeof manualOptions)[number])
    )
      return;
    setDraft(next);
    requestAnimationFrame(() => title.current?.focus());
  }
  function download() {
    if (!draft) return;
    const a = document.createElement("a"),
      url = URL.createObjectURL(
        new Blob([plainDraft(draft)], { type: "text/plain;charset=utf-8" }),
      );
    a.href = url;
    a.download = "EdUTEND-pilot-decision-" + lang() + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  function print() {
    if (!draft) return;
    document.body.classList.add("printingPilot");
    try {
      window.print();
    } finally {
      document.body.classList.remove("printingPilot");
    }
  }
  return (
    <section className="pilotBrief" aria-labelledby="pilotHeading">
      <div className="pilotComposer">
        <div className="pilotIntro">
          <p className="kicker">{t("For universities")} · EdUTEND 6.1</p>
          <h2 id="pilotHeading">{t("Prepare a pilot proposal")}</h2>
          <p>
            {t(
              "Download a draft for your university. Nothing is submitted or stored online.",
            )}
          </p>
          <p className="pilotNote">
            {t(
              "Use institutional scope details only. Do not enter student records, personal names, identifiers or contact details.",
            )}
          </p>
        </div>
        <form
          autoComplete="off"
          onSubmit={preview}
          onChange={() => {
            if (draft) setDraft(undefined);
          }}
        >
          {scopeFields.map(([name, label, max]) => (
            <label key={name}>
              {t(label)}
              <input name={name} required maxLength={max} pattern=".*\S.*" />
            </label>
          ))}
          <label>
            {t("Activity")}
            <select name="activity" defaultValue="Lecture">
              {["Lecture", "Tutorial", "Practical", "Placement"].map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Pilot duration")}
            <select name="duration" defaultValue="4">
              {["2", "4", "6", "8"].map((x) => (
                <option key={x} value={x}>
                  {x} {t("weeks")}
                </option>
              ))}
            </select>
          </label>
          <label className="pilotWide">
            {t("Manual attendance alternative")}
            <select name="manual" defaultValue={manualOptions[0]}>
              {manualOptions.map((x) => (
                <option value={x} key={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
          <button className="cta" type="submit">
            {t("Preview decision brief")} →
          </button>
        </form>
      </div>
      {draft && (
        <>
          <article
            id="pilotDecisionBrief"
            className="pilotPaper"
            aria-labelledby="pilotPreviewTitle"
          >
            <header className="pilotPaperHeader">
              <div>
                <span className="pilotWordmark">EdUTEND</span>
                <p>{t("Draft for internal review; nothing sent.")}</p>
              </div>
              <span className="pilotTag">{t("University evaluation")}</span>
            </header>
            <h2 id="pilotPreviewTitle" tabIndex={-1} ref={title}>
              {t("University pilot decision brief")}
            </h2>
            <dl className="pilotScope">
              {scopeRows(draft).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <section className="pilotPaperSection">
              <h3>{t("Responsible roles")}</h3>
              <ul className="pilotRoles">
                {roles.map((x) => (
                  <li key={x}>
                    {t(x)} <span>____________</span>
                  </li>
                ))}
              </ul>
            </section>
            <div className="pilotEvaluationGrid">
              <section className="pilotPaperSection">
                <h3>{t("Suggested evaluation stages")}</h3>
                <ol>
                  {stages.map((x) => (
                    <li key={x}>{t(x)}</li>
                  ))}
                </ol>
              </section>
              <section className="pilotPaperSection">
                <h3>{t("Suggested acceptance criteria")}</h3>
                <ul>
                  {criteria.map((x) => (
                    <li key={x}>{t(x)}</li>
                  ))}
                </ul>
              </section>
            </div>
            <section className="pilotStop">
              <h3>{t("Stop and approval conditions")}</h3>
              <p>
                {t(
                  "Stop for unauthorised disclosure, unexplained discrepancies or unresolved accessibility barriers. No real student data or integrations before written institutional approval.",
                )}
              </p>
              <p>
                {t(
                  "Confirm privacy, hosting, accessibility, procurement and support responsibilities before rollout.",
                )}
              </p>
            </section>
            <section className="pilotDecision">
              <h3>{t("Decision record")}</h3>
              <p>
                {decisionOptions.map((x) => (
                  <span key={x}>☐ {t(x)}</span>
                ))}
              </p>
              <p>
                {t("Evidence and outstanding risks")}:
                __________________________
              </p>
              <p>
                {t("Authorised signatory and date")}: _________________________
              </p>
            </section>
            <p className="pilotGuideLink">
              <a href="/EdUTEND-6.0.html">{t("Read the guide in English")} →</a>
            </p>
          </article>
          <div className="pilotControls">
            <button type="button" onClick={print} className="cta">
              {t("Print or save PDF")}
            </button>
            <button type="button" onClick={download} className="secondary">
              {t("Download proposal")} (.txt) ↓
            </button>
          </div>
        </>
      )}
    </section>
  );
}

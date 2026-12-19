// Local data contracts only. No provider credentials or network transport.
const campusContracts = [
  [
    "Moodle",
    "Course enrolments",
    "Course ID and enrolment consent",
    { idnumber: "S001", course: "BIO101" },
  ],
  [
    "Blackboard",
    "Class membership",
    "Learn deployment and course permissions",
    { userId: "S001", courseId: "BIO101" },
  ],
  [
    "Sakai",
    "Site membership",
    "Site roster permission",
    { userEid: "S001", siteId: "BIO101" },
  ],
  [
    "ITS",
    "Registration",
    "Registrar-approved extract and term mapping",
    { student_number: "S001", module_code: "BIO101", year: 2026 },
  ],
  [
    "Microsoft Teams",
    "Meeting attendance review",
    "Tenant consent and meeting match",
    { identity: "S001", meetingId: "M01", totalAttendanceInSeconds: 1200 },
  ],
  [
    "SAFIRE / SAML",
    "Federated identity",
    "Registered service provider and signed metadata",
    { subject: "fixture", entityID: "example.invalid" },
  ],
  [
    "Microsoft Entra / Google",
    "OpenID Connect",
    "Approved issuer, verified accounts and campus MFA policy",
    { sub: "fixture", email: "demo@example.invalid" },
  ],
  [
    "Campus Wi-Fi",
    "Venue verification",
    "Approved network identifiers and privacy review",
    { venue: "Hall A", network: "demo" },
  ],
  [
    "NFC",
    "Card reader",
    "Reader attestation and alternative check-in method",
    { reader: "R01", cardAlias: "fixture" },
  ],
  [
    "Examination eligibility",
    "Provisional review",
    "Senate rules and appeals sign-off",
    { module: "BIO101", attended: 8, required: 10 },
  ],
  [
    "DHET",
    "Aggregate reporting",
    "Approved format and institutional sign-off",
    { term: "2026", sessions: 10, attended: 8 },
  ],
];
function mapCampus(name, row) {
  const spec = campusContracts.find((c) => c[0] === name);
  if (!spec) throw Error("Unknown provider");
  const fields = Object.keys(spec[3]);
  const values = fields.map((k) => {
    const v = row[k];
    if (
      typeof spec[3][k] === "number"
        ? !Number.isSafeInteger(v) || v < 0
        : typeof v !== "string" || !v.trim()
    )
      throw Error("Invalid " + k);
    return typeof v === "string" ? v.trim() : v;
  });
  if (["Moodle", "Blackboard", "Sakai", "ITS"].includes(name))
    return {
      studentRef: values[0],
      moduleRef: values[1],
      ...(values.length === 3 ? { year: values[2] } : {}),
    };
  return {
    reviewOnly: true,
    ...Object.fromEntries(fields.map((k, i) => [k, values[i]])),
  };
}
if (typeof module !== "undefined")
  module.exports = { campusContracts, mapCampus };
let pendingSync = null;
function extras(admin) {
  let html = "";
  if (admin && tab === "Connections") {
    html += panel(
      "University connections",
      '<p>Preview the handover requirements below. Examples use fictional records. Live transfers, identity checks and official decisions are disabled.</p><button id="contracts">Download sample mappings</button>',
      true,
    );
    for (const [name, kind, gate, row] of campusContracts)
      html += panel(
        name,
        tag(data.connections?.includes(name) ? "Approved" : "Disabled") +
          "<h3>" +
          e(kind) +
          "</h3><p>" +
          e(gate) +
          '</p><details><summary>Preview sample mapping</summary><pre class="mapping">' +
          e(
            JSON.stringify(
              { source: row, preview: mapCampus(name, row) },
              null,
              2,
            ),
          ) +
          "</pre></details>" +
          (data.connections?.includes(name)
            ? '<button data-provider="' + e(name) + '">Review records</button>'
            : "<button disabled>Activate</button>"),
      );
  }
  if (tab === "Inbox" && !demo)
    html += panel(
      "Inbox alerts",
      '<p>Check once a minute while this tab is visible. Low data mode pauses checks. Messages stay inside your inbox.</p><button id="alerts">' +
        (alertsOn() ? "Stop" : "Start") +
        " checking for new notices</button>",
    );
  return html;
}
function alertsOn() {
  return sessionStorage.getItem("edtWatch:" + me.id) === "on";
}
function setupExtras() {
  for (const btn of document.querySelectorAll("[data-provider]"))
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const { rows } = await api("integration.review", {
          provider: btn.dataset.provider,
        });
        const columns = Object.keys(rows[0] || {});
        detail(
          "<h2>" +
            e(btn.dataset.provider) +
            "</h2>" +
            listTable(
              columns,
              rows.map((row) => columns.map((key) => row[key])),
            ) +
            (columns.includes("email")
              ? form(
                  "sync",
                  select(
                    "Module",
                    "module",
                    opt(data.modules, (m) => m.code + " · " + m.term),
                  ) +
                    '<label>University email addresses<textarea name="emails" required readonly rows="6">' +
                    e(rows.map((r) => r.email).join("\n")) +
                    "</textarea></label>",
                  "Add enrolments",
                )
              : ""),
        );
      } catch (err) {
        msg(err.message);
      } finally {
        btn.disabled = false;
      }
    };

  const download = document.querySelector("#contracts");
  if (download)
    download.onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify(
              campusContracts.map(([provider, scope, approval, sample]) => ({
                provider,
                scope,
                approval,
                enabled: false,
                sample,
                preview: mapCampus(provider, sample),
              })),
              null,
              2,
            ),
          ],
          { type: "application/json" },
        ),
      );
      a.download = "EdUTEND-sample-mappings.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  const alerts = document.querySelector("#alerts");
  if (alerts)
    alerts.onclick = () => {
      sessionStorage.setItem("edtWatch:" + me.id, alertsOn() ? "off" : "on");
      render();
    };
  showSync();
}
async function receiveMark(r) {
  if (!r.session_id) return load();
  const s = data.sessions.find((x) => x.id === r.session_id);
  if (s) {
    s.my_status = r.status;
    s.receipt = r.recorded_at;
  }
  data.inbox.unshift({ ...r, priority: "Normal", seen: false });
  render();
  msg("Attendance recorded: " + r.status + " · Refresh for updated totals");
}
function queueSync(action, b) {
  if (pendingSync)
    return msg("Finish or discard your pending submission first.");
  if (
    confirm(
      "Send this once when connected? Keep this tab open. Closing or reloading clears the pending submission.",
    )
  ) {
    pendingSync = {
      action,
      body: { ...b, queuedBy: me.id },
      state: "Waiting for connection",
    };
    showSync();
    if (navigator.onLine) sendPending();
  }
}
function showSync() {
  document.querySelector("#pendingSync")?.remove();
  if (!pendingSync || pendingSync.body.queuedBy !== me.id) return;
  const p = document.createElement("div");
  p.className = "panel";
  p.id = "pendingSync";
  p.setAttribute("role", "status");
  p.textContent =
    (pendingSync.action === "register" ? "Register" : "Attendance review") +
    " · " +
    pendingSync.state +
    " ";
  if (!pendingSync.busy) {
    const cancel = document.createElement("button");
    cancel.textContent = "Discard pending submission";
    cancel.onclick = () => {
      pendingSync = null;
      p.remove();
    };
    p.append(cancel);
  }
  app.querySelector("article")?.prepend(p);
}
async function sendPending() {
  const item = pendingSync;
  if (
    !item ||
    item.busy ||
    item.attempted ||
    !navigator.onLine ||
    item.body.queuedBy !== me?.id
  )
    return;
  item.busy = item.attempted = true;
  item.state = "Submitting";
  showSync();
  try {
    await api(item.action, item.body);
    if (item !== pendingSync) return;
    pendingSync = null;
    sessionStorage.removeItem(
      (item.action === "register" ? "edtDraft:" : "edtClaim:") + me.id,
    );
    showSync();
    try {
      await load();
      msg("Submission received");
    } catch {
      msg("Submission received. Refresh to update totals.");
    }
  } catch (err) {
    item.busy = false;
    item.state = "Check records before resubmitting. " + err.message;
    showSync();
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("online", sendPending);
  window.addEventListener("beforeunload", (ev) => {
    if (pendingSync) {
      ev.preventDefault();
      ev.returnValue = true;
    }
  });
  let announced = "";
  setInterval(async () => {
    if (
      !me ||
      !data ||
      demo ||
      document.hidden ||
      !navigator.onLine ||
      lowData() ||
      !alertsOn()
    )
      return;
    try {
      const { items } = await api("notices.recent", { queuedBy: me.id });
      const fresh = items.find((x) => !data.inbox.some((n) => n.id === x.id));
      if (fresh && fresh.id !== announced) {
        announced = fresh.id;
        msg("New inbox notice. Refresh to read it.");
      }
    } catch {}
  }, 60000);
}

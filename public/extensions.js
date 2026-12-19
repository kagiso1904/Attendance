const campusContracts = [
  ["Moodle", "Course enrolments", "Course ID and enrolment consent"],
  ["Blackboard", "Class membership", "Learn deployment and course permissions"],
  ["Sakai", "Site membership", "Site roster permission"],
  ["ITS", "Registration", "Registrar-approved extract and term mapping"],
  [
    "Microsoft Teams",
    "Meeting attendance review",
    "Tenant consent and meeting match",
  ],
  [
    "SAFIRE / SAML",
    "Federated identity",
    "Registered service provider and signed metadata",
  ],
  [
    "Microsoft Entra / Google",
    "OpenID Connect",
    "Approved issuer, verified accounts and campus MFA policy",
  ],
  [
    "Campus Wi-Fi",
    "Venue verification",
    "Approved network identifiers and privacy review",
  ],
  ["NFC", "Card reader", "Reader attestation and alternative check-in method"],
  [
    "Examination eligibility",
    "Provisional review",
    "Senate rules and appeals sign-off",
  ],
  ["DHET", "Aggregate reporting", "Approved format and institutional sign-off"],
];
let pendingSync = null;
function extras(admin) {
  let html = "";
  if (admin && tab === "Connections") {
    for (const [name, kind, gate] of campusContracts)
      html += panel(
        name,
        tag(data.connections?.includes(name) ? "Approved" : "Disabled") +
          "<h3>" +
          e(kind) +
          "</h3><p>" +
          e(gate) +
          "</p>" +
          (data.connections?.includes(name)
            ? '<button data-provider="' + e(name) + '">Review records</button>'
            : "<button disabled>Activate</button>"),
      );
  }
  if (tab === "Inbox")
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
  const receipt = document.createElement("section");
  receipt.className = "receipt wide";
  receipt.setAttribute("role", "status");
  receipt.innerHTML =
    "<strong>" +
    e(window.edtText("Attendance recorded")) +
    " · " +
    e(window.edtText(r.status)) +
    "</strong><span>" +
    e(s?.code || "") +
    " · " +
    e(s?.label || "") +
    " · " +
    e(date(r.recorded_at)) +
    "</span><small>" +
    e(window.edtText("Refresh for updated totals")) +
    "</small>";
  app.querySelector(".grid")?.prepend(receipt);
  receipt.scrollIntoView({ block: "nearest" });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    navigator.vibrate?.(50);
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

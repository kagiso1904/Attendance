function navIcon(tab) {
  const paths = {
    Connections: "M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3",
    Overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    Attendance: "M8 4H4v17h16V4h-4M8 2h8v5H8zM8 14l3 3 5-6",
    Timetable: "M3 5h18v16H3zM3 10h18M8 2v6M16 2v6M7 14h3M14 14h3M7 17h3",
    Requests: "M5 3h10l4 4v14H5zM14 3v6h5M8 13h8M8 17h5",
    Support: "M12 21L3 12C-2 4 8 1 12 7C16 1 26 4 21 12Z",
    Reports: "M3 3v18h18M8 17v-6M13 17V5M18 17V8",
    Directory:
      "M3 20v-2a6 6 0 0 1 12 0v2M9 10a4 4 0 1 1 0-8a4 4 0 1 1 0 8M16 3q7 3 0 7M17 13q5 1 4 7",
    Audit: "M4 8a9 9 0 1 1-1 7M3 3v6h6M12 7v6l4 2",
    Settings: "M3 6h8M15 6h6M3 17h3M10 17h11M11 4h4v4h-4zM6 15h4v4H6z",
  };
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" fill="none"><path d="' +
    (paths[tab] ||
      {
        Inbox: "M3 5h18v14H3zM3 6l9 7 9-7",
        Privacy: "M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM8 12l3 3 5-6",
        University: "M2 8l10-6 10 6zM5 11v8M12 11v8M19 11v8M2 22h20",
        Insights: paths.Reports,
        "Student services": paths.Support,
      }[tab]) +
    '"/></svg>'
  );
}
document.querySelector("#reveal").onclick = (ev) => {
  const field = document.querySelector("#password");
  field.type = field.type === "password" ? "text" : "password";
  ev.currentTarget.textContent = field.type === "password" ? "Show" : "Hide";
};
const app = document.querySelector("#app"),
  notice = document.querySelector("#notice"),
  identity = document.querySelector("#identity");
let expiryTimer,
  metrics = [],
  dirty = false,
  activePage = {},
  accessSeq = 0;
let me,
  data,
  qrTimer,
  refreshTimer,
  stream,
  scanFrame,
  activeSession,
  qrBusy = false,
  noticeTimer;
const e = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const date = (x) =>
  new Date(x).toLocaleString(window.edtLocale(), {
    timeZone: "Africa/Johannesburg",
    dateStyle: "medium",
    timeStyle: "short",
  });
const msg = (t) => {
  notice.textContent = t;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.textContent = ""), 6000);
};
async function api(action, body = {}) {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...body }),
  });
  const j = await r.json().catch(() => {
    throw Error("Service unavailable");
  });
  if (!r.ok) throw Error(j.error || "Request failed");
  return j;
}
const opt = (list, fn) =>
  list
    .map((x) => '<option value="' + e(x.id) + '">' + e(fn(x)) + "</option>")
    .join("");
const field = (label, name, type = "text", extra = "") =>
  "<label>" +
  e(label) +
  '<input name="' +
  name +
  '" type="' +
  type +
  '" required ' +
  extra +
  "></label>";
const select = (label, name, options) =>
  "<label>" +
  e(label) +
  '<select name="' +
  name +
  '" required><option value="">Choose…</option>' +
  options +
  "</select></label>";
const form = (id, html, label) =>
  '<form data-action="' +
  id +
  '">' +
  html +
  "<button>" +
  label +
  "</button></form>";
const table = (head, body) =>
  '<div class="scroll" tabindex="0"><table><thead><tr>' +
  head.map((x) => '<th scope="col">' + e(x) + "</th>").join("") +
  "</tr></thead><tbody>" +
  body.join("") +
  "</tbody></table></div>";
const cell = (x) => "<td>" + e(x) + "</td>";
const panel = (title, body, wide = false) =>
  '<section class="panel ' +
  (wide ? "wide" : "") +
  '"><h2>' +
  e(title) +
  "</h2>" +
  body +
  "</section>";
const button = (action, id, label) =>
  '<button class="secondary" data-click="' +
  action +
  '" data-id="' +
  e(id) +
  '">' +
  e(label) +
  "</button>";
const blank = '<p class="empty">No records for this selection.</p>';
function stopCamera() {
  cancelAnimationFrame(scanFrame);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  document.querySelector("#camera")?.replaceChildren();
}
function stopQr() {
  clearTimeout(qrTimer);
  clearInterval(hallTick);
  activeSession = null;
}
async function load() {
  const seq = ++accessSeq;
  const account = await api("me");
  if (seq !== accessSeq) return;
  if (me && account.id !== me.id) {
    location.reload();
    return;
  }
  me = account;
  clearTimeout(expiryTimer);
  if (me.session_expiry) {
    const left = Date.parse(me.session_expiry) - Date.now();
    expiryTimer = setTimeout(
      () => {
        msg("Your session expires in five minutes. Save your work.");
        expiryTimer = setTimeout(
          () => {
            dirty = false;
            location.replace("/portal.html");
          },
          Math.max(0, Date.parse(me.session_expiry) - Date.now()),
        );
      },
      Math.max(0, left - 300000),
    );
  }
  document.querySelector("#health")?.remove();
  identity.innerHTML =
    "<span>" +
    e(me.name) +
    " · " +
    e(me.role === "admin" ? "Administrator" : me.role) +
    '</span><button class="secondary" data-click="logout">Sign out</button>';
  if (me.must_change) {
    app.className = "dashboard";
    app.innerHTML = panel(
      "Set a new password",
      form(
        "password",
        field("Initial password", "current", "password") +
          field(
            "New password (12+ characters)",
            "password",
            "password",
            'minlength="12" maxlength="128" autocomplete="new-password"',
          ),
        "Update password",
      ),
    );
    return;
  }
  const loading = setTimeout(() => {
    app.setAttribute("aria-busy", "true");
    if (!data) app.classList.add("loading");
  }, 180);
  let snapshot;
  try {
    snapshot = await api("dashboard", filters);
  } finally {
    clearTimeout(loading);
    app.classList.remove("loading");
    app.removeAttribute("aria-busy");
  }
  if (seq !== accessSeq) return;
  data = snapshot;
  if (!filters.term && !tabRestored) {
    tabRestored = true;
    const saved = localStorage.getItem("edtTerm:" + me.id);
    if (saved && data.terms.some((t) => t.term === saved)) {
      filters.term = saved;
      data = await api("dashboard", filters);
    }
  }
  render();
}
let tabRestored = false,
  tab = "Overview",
  filters = {},
  reportType = "Module",
  hallTick;

const percent = (h, t) => (t ? Math.round((h * 100) / t) + "%" : "—");
const hidden = (n, v) =>
  '<input type="hidden" name="' + n + '" value="' + e(v) + '">';
const rollup = (list, key) =>
  Array.from(
    list
      .reduce((map, r) => {
        const k = r[key],
          v = map.get(k) || { name: k, hits: 0, total: 0, excused: 0 };
        for (const n of ["hits", "total", "excused"]) v[n] += r[n];
        return map.set(k, v);
      }, new Map())
      .values(),
  );
const pager = (k) =>
  '<div class="actions pages">' +
  (filters[k] ? button("prev", k, "Previous") : "") +
  " Page " +
  ((filters[k] || 0) + 1) +
  (data[k].length > 25 ? button("next", k, "Next") : "") +
  "</div>";
const choices = (arr, value) =>
  arr
    .map(
      (x) =>
        '<option value="' +
        e(x) +
        '" ' +
        (x === value ? "selected" : "") +
        ">" +
        e(x) +
        "</option>",
    )
    .join("");
function render() {
  Five.clear();
  dirty = false;
  document.body.classList.add("signed");
  document.body.classList.toggle("fold", localStorage.edtFold === "1");
  document.body.dataset.page = tab;
  document.querySelector("#tray")?.remove();
  identity.innerHTML = '<div id="tray"></div>';
  metrics = [];
  stopCamera();
  stopQr();
  app.className = "dashboard";
  const admin = me.role === "admin",
    staff = me.role !== "student",
    sessions = data.sessions.slice(0, 25),
    modules = data.modules;
  const tabs = [
    "Overview",
    "Attendance",
    "Timetable",
    "Inbox",
    "Requests",
    "Student services",
    ...(admin ||
    data.duties.some((d) =>
      ["Dean", "Auditor", "Head of department", "Coordinator"].includes(d.duty),
    )
      ? ["Insights"]
      : []),
    ...(staff ? ["Support"] : []),
    "Reports",
    ...(admin ? ["University", "Directory", "Connections", "Audit"] : []),
    "Privacy",
    "Settings",
  ];
  const rows = data.report,
    tot = rollup(rows, "all")[0] || {},
    risk = rows.filter(
      (r) => r.needed !== 0 || r.missed >= 3 || r.late >= 3 || r.declining,
    );
  const pick = select(
    "Module",
    "module",
    opt(modules, (m) => m.code + " · " + m.term),
  );
  let html =
    '<aside><div class="asideTitle"><span>' +
    e(me.role === "admin" ? "Administrator" : me.role) +
    '</span><button type="button" class="iconButton" id="fold" aria-label="Workspace" aria-expanded="' +
    !document.body.classList.contains("fold") +
    '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16"/></svg></button></div><nav aria-label="Workspace">' +
    tabs
      .map(
        (t) =>
          (["Requests", "Reports", "University", "Privacy"].includes(t)
            ? "<small>" +
              {
                Requests: "Student services",
                Reports: "Reports",
                University: "Administration",
                Privacy: "Account",
              }[t] +
              "</small>"
            : "") +
          '<button aria-label="' +
          e(t) +
          '" title="' +
          e(t) +
          '" data-click="tab" data-id="' +
          t +
          '" aria-current="' +
          (tab === t ? "page" : "false") +
          '">' +
          navIcon(t) +
          "<span>" +
          t +
          "</span>" +
          "</button>",
      )
      .join("") +
    '</nav></aside><article><div class="toolbar"><div class="jump"><input id="jump" type="search" placeholder="Search modules and pages · Ctrl K" aria-label="Search modules and pages"><div id="results"></div></div><span id="network" role="status"></span>' +
    '<small class="crumb">' +
    e(me.institution) +
    " / " +
    e(tab) +
    "</small></div>" +
    '<div class="topline"><div><p class="eyebrow">' +
    e(me.institution) +
    '</p><h1 tabindex="-1">' +
    tab +
    '</h1></div><div class="actions"><label>Academic term<select id="term"><option value="">All terms</option>' +
    choices(
      data.terms.map((t) => t.term),
      filters.term,
    ) +
    "</select></label>" +
    button("refresh", "", "Refresh") +
    '</div></div><div class="grid">';
  if (tab === "Overview") {
    if (data.activity.legacy)
      html +=
        '<p class="wide legacyAlert">' +
        data.activity.legacy +
        " historical rosters reconstructed from enrolment data. Check records before using percentages.</p>";

    metrics = [
      [
        "Attendance",
        percent(tot.hits, tot.total),
        "Default target " + data.target + "%",
        "Reports",
      ],
      [
        "Active classes",
        data.activity.active,
        staff ? "Manage sessions" : "Check in",
        "Attendance",
      ],
      ["Requests", data.pending, "Awaiting review", "Requests"],
      [
        staff ? "Review flags" : "Modules to review",
        risk.length,
        staff ? "Activity rules" : "View progress",
        staff ? "Support" : "Reports",
      ],
    ];
    html +=
      '<div id="overview" class="wide"></div><section class="panel" id="chart"></section>';
    if (admin && data.workload.length)
      html += panel(
        "Lecturer workload",
        table(
          ["Lecturer", "Sessions opened"],
          data.workload.map(
            (r) => "<tr>" + cell(r.lecturer) + cell(r.classes) + "</tr>",
          ),
        ),
        true,
      );
    const summary = staff ? rollup(rows, "department") : rows;
    html += panel(
      staff ? "Departments" : "Attendance recovery",
      summary.length
        ? table(
            [
              staff ? "Department" : "Module",
              "Attended",
              "Rate",
              staff ? "Excused" : "Consecutive classes needed",
            ],
            summary.map(
              (r) =>
                "<tr>" +
                [
                  r.name ||
                    r.code + " · " + r.kind + " · " + r.policy_target + "%",
                  r.hits + " / " + r.total,
                  percent(r.hits, r.total),
                  staff ? r.excused : (r.needed ?? "Cannot reach 100%"),
                ]
                  .map(cell)
                  .join("") +
                "</tr>",
            ),
          ) +
            '<p class="muted">Closed classes only. Late counts as attended. Excused classes are excluded. ' +
            (staff ? "" : "Recovery assumes you attend each future class.") +
            "</p>"
        : blank,
      true,
    );
    if (rows.length)
      html += panel(
        "Last 12 classes · oldest first",
        rows
          .slice(0, 12)
          .map(
            (r) =>
              '<div class="heat">' +
              e(r.code + " · " + r.student) +
              "<span>" +
              r.recent
                .split(",")
                .map(
                  (s) =>
                    '<b class="' +
                    e(s) +
                    '" title="' +
                    e(s) +
                    '">' +
                    e(s[0].toUpperCase()) +
                    "</b>",
                )
                .join("") +
              "</span></div>",
          )
          .join("") +
          "<small>P Present · L Late · A Absent · E Excused</small>",
        true,
      );
  }
  if (tab === "Timetable") {
    if (!staff) {
      const days = Object.groupBy(sessions, (s) =>
        new Date(s.starts_at).toLocaleDateString(window.edtLocale(), {
          timeZone: "Africa/Johannesburg",
          dateStyle: "medium",
        }),
      );
      html +=
        panel(
          "Class attendance history",
          Object.entries(days)
            .map(
              ([day, list]) =>
                "<p><strong>" +
                e(day) +
                "</strong> · " +
                list.map((s) => e(s.code + " / " + s.my_status)).join(" · ") +
                "</p>",
            )
            .join("") || blank,
          true,
        ) + pager("sessions");
    }

    html += panel(
      "Academic calendar",
      data.schedule.length
        ? table(
            [
              "Module",
              "Scheduled",
              "Class",
              "Room",
              ...(staff ? ["Action"] : []),
            ],
            data.schedule.map(
              (t) =>
                "<tr>" +
                [t.code, date(t.starts_at), t.label, t.room]
                  .map(cell)
                  .join("") +
                (staff
                  ? "<td>" + button("start", t.id, "Start class") + "</td>"
                  : "") +
                "</tr>",
            ),
          )
        : blank,
      true,
    );
    if (staff)
      html += panel(
        "Schedule class",
        form(
          "schedule",
          pick +
            field("Title", "label") +
            field("Venue", "room") +
            field("Start · South African time", "start", "datetime-local"),
          "Schedule",
        ),
      );
    else
      html += panel(
        "Offline timetable",
        "<p>Keep this timetable on this device until sign out. Only use a private device.</p>" +
          button("offline", "", "Save timetable"),
      );
  }
  if (tab === "Support") {
    html += panel(
      "Students to review",
      "<p>Below target, three consecutive absences, three late arrivals in five classes or a drop of at least two attendances across two five-class periods without excusals. Review context before contacting a student.</p>" +
        table(
          [
            "Student",
            "Module",
            "Rate",
            "Missed of 3",
            "Late of 5",
            "Decline",
            "Action",
          ],
          risk.map(
            (r) =>
              "<tr>" +
              [
                r.student,
                r.code,
                percent(r.hits, r.total),
                r.missed,
                r.late,
                r.declining ? "Yes" : "No",
              ]
                .map(cell)
                .join("") +
              "<td>" +
              button("note", rows.indexOf(r), "Follow up") +
              "</td></tr>",
          ),
        ),
      true,
    );
    html += panel(
      "Intervention history",
      table(
        ["Student", "Module", "Date", "Note", "State", "Action"],
        data.notes.map(
          (n) =>
            "<tr>" +
            [n.student, n.code, date(n.created_at), n.note, n.state]
              .map(cell)
              .join("") +
            "<td>" +
            button(
              "note",
              rows.findIndex(
                (r) =>
                  r.module_id === n.module_id && r.student_id === n.student_id,
              ),
              "Update",
            ) +
            "</td></tr>",
        ),
      ),
      true,
    );
  }
  if (tab === "Reports") html += reports();
  if (tab === "Directory") {
    html += panel(
      "Find accounts",
      "<p>Search by name or email to populate the choices below.</p>" +
        form(
          "search",
          field(
            "Student or lecturer",
            "search",
            "search",
            'value="' + e(filters.search) + '"',
          ).replace("required", ""),
          "Find",
        ) +
        pager("users"),
    );
    html += panel(
      "Import new students",
      form(
        "import",
        pick +
          '<label>Paste up to 25 tab-separated rows from a spreadsheet. Use name, email and a unique temporary password (12–128 characters), without headers.<textarea name="records" rows="4" required></textarea></label>',
        "Create and enrol",
      ),
    );
    html += panel(
      "Withdraw student",
      form(
        "withdraw",
        pick +
          select(
            "Student",
            "student",
            opt(
              data.users.filter((p) => p.role === "student"),
              (p) => p.name + " · " + p.email,
            ),
          ),
        "End enrolment",
      ),
    );
  }
  if (tab === "Directory")
    if (admin) {
      const people = data.users.slice(0, 25);
      html += panel(
        "Register a user",
        form(
          "user.create",
          field("Full name", "name") +
            field("Email", "email", "email") +
            select(
              "Role",
              "role",
              "<option>student</option><option>lecturer</option><option>admin</option>",
            ) +
            field(
              "Initial password (12+ characters)",
              "password",
              "password",
              'minlength="12" maxlength="128"',
            ),
          "Create account",
        ),
      );
      html += panel(
        "Create academic module",
        form(
          "module.create",
          field("Module code", "code") +
            field("Module title", "title") +
            field("Department", "department") +
            field("Academic term", "term") +
            select(
              "Lecturer",
              "lecturer",
              opt(
                people.filter((p) => p.role === "lecturer"),
                (p) => p.name + " · " + p.email,
              ),
            ),
          "Create module",
        ),
      );
      html += panel(
        "Enrol student",
        form(
          "enrol",
          select(
            "Module",
            "module",
            opt(modules, (m) => m.code + " · " + m.title),
          ) +
            select(
              "Student",
              "student",
              opt(
                people.filter((p) => p.role === "student"),
                (p) => p.name + " · " + p.email,
              ),
            ),
          "Enrol student",
        ),
      );
      html += panel(
        "Registered users",
        people.length
          ? table(
              ["Name", "Email", "Role"],
              people.map(
                (p) =>
                  "<tr>" +
                  cell(p.name) +
                  cell(p.email) +
                  cell(p.role) +
                  "</tr>",
              ),
            )
          : blank,
      );
    }
  if (tab === "Attendance") {
    if (staff)
      html += panel(
        "Open attendance session",
        form(
          "session.create",
          select(
            "Module",
            "module",
            opt(modules, (m) => m.code + " · " + m.title),
          ) +
            field("Session title", "label") +
            kindField() +
            field(
              "Duration in minutes",
              "minutes",
              "number",
              'min="1" max="240" value="15"',
            ) +
            field(
              "Late after (minutes)",
              "late",
              "number",
              'min="0" max="240" value="5"',
            ),
          "Open session",
        ),
      );
    else
      html += panel(
        "Check in to class",
        '<p>Scan the rotating QR displayed by your lecturer or paste its current code.</p><div class="actions"><button data-click="camera">Scan QR using camera</button></div><div id="camera"></div>' +
          form(
            "checkin",
            field("Attendance code", "token"),
            "Submit attendance",
          ),
      );
    html += panel(
      "Attendance sessions",
      sessions.length
        ? table(
            ["Module", "Session", "Date", "Status", "Actions"],
            sessions.map((s) => {
              const open = !s.closed_at && new Date(s.ends_at) > new Date();
              return (
                "<tr>" +
                cell(s.code) +
                cell(
                  (s.kind ? s.kind + " · " : "") +
                    s.label +
                    (s.receipt ? " · Recorded " + date(s.receipt) : "") +
                    (s.reconstructed ? " · reconstructed roster" : ""),
                ) +
                cell(date(s.starts_at)) +
                cell(
                  staff
                    ? (s.cancelled ? "Cancelled" : open ? "Open" : "Closed") +
                        " · " +
                        s.attended +
                        "/" +
                        s.enrolled
                    : s.my_status,
                ) +
                "<td>" +
                (s.cancelled
                  ? "Cancelled"
                  : staff
                    ? (open
                        ? button("qr", s.id, "QR") +
                          button("session.close", s.id, "Close")
                        : "") +
                      button("roster", s.id, "Roster") +
                      button("registerOpen", s.id, "Manual register") +
                      button("cancelClass", s.id, "Cancel class")
                    : (s.my_status === "absent" && !s.requested
                        ? button("absence", s.id, "Request absence")
                        : "") +
                      (!open
                        ? button("dispute", s.id, "Dispute")
                        : button("saveClaim", s.id, "Save review draft"))) +
                "</td></tr>"
              );
            }),
          )
        : blank,
      true,
    );
    html += pager("sessions");
    html += panel(
      "Academic modules",
      modules.length
        ? table(
            ["Code", "Module", "Term", "Lecturer"],
            modules.map(
              (m) =>
                "<tr>" +
                cell(m.code) +
                cell(m.title) +
                cell(m.term) +
                cell(m.lecturer) +
                "</tr>",
            ),
          )
        : blank,
    );
  }
  if (tab === "Requests") {
    html += panel(
      "Absence requests",
      data.requests.length
        ? table(
            ["Student", "Module", "Reason", "Status", "Action"],
            data.requests
              .slice(0, 25)
              .map(
                (r) =>
                  "<tr>" +
                  cell(r.student) +
                  cell(r.code + " · " + r.label) +
                  cell(r.reason) +
                  cell(r.status) +
                  "<td>" +
                  (staff && r.status === "pending"
                    ? button("approve", r.id, "Approve") +
                      button("reject", r.id, "Reject")
                    : "") +
                  "</td></tr>",
              ),
          )
        : blank,
      true,
    );
    html += pager("requests");
  }
  if (tab === "Audit")
    html += panel(
      "Change history",
      table(
        ["Actor", "Action", "Time", "Details"],
        data.logs
          .slice(0, 25)
          .map(
            (l) =>
              "<tr>" +
              [l.actor, l.action, date(l.created_at), JSON.stringify(l.details)]
                .map(cell)
                .join("") +
              "</tr>",
          ),
      ) + pager("logs"),
      true,
    );
  if (tab === "Settings") {
    if (admin)
      html += panel(
        "Institution",
        form(
          "policy",
          field(
            "Institution name",
            "institution",
            "text",
            'minlength="2" value="' + e(me.institution) + '"',
          ) +
            field(
              "Attendance target (%)",
              "target",
              "number",
              'min="1" max="100" value="' + data.target + '"',
            ),
          "Save policy",
        ),
      );
    html += panel("Appearance", button("theme", "", "Switch light / dark"));

    html += panel(
      "Account settings",
      form(
        "password",
        field("Current password", "current", "password") +
          field(
            "New password",
            "password",
            "password",
            'minlength="12" maxlength="128"',
          ),
        "Change password",
      ),
    );
  }
  app.innerHTML =
    html +
    campusPanels(admin, staff, pick) +
    extras(admin) +
    '<section class="panel wide" id="detail" hidden></section></div></article>';
  campusReady();
  setupExtras();
  connection();
  document.querySelector("#fold").onclick = (ev) => {
    const folded = document.body.classList.toggle("fold");
    localStorage.edtFold = folded ? "1" : "0";
    ev.currentTarget.setAttribute("aria-expanded", String(!folded));
  };
  const grid = app.querySelector(".grid");
  const cards = Array.from(
    grid.querySelectorAll(":scope > .panel:not(#detail)"),
  );
  if (tab === "Overview") {
    const next = cards.at(-1);
    if (next) grid.querySelector("#chart").after(next);
    if (cards.length > 2)
      for (const card of cards.slice(1, -1)) card.classList.add("wide");
  }
  if (
    ["University", "Directory", "Settings", "Privacy"].includes(tab) &&
    cards.length > 1
  ) {
    const rail = document.createElement("div");
    rail.className = "sectionRail wide";
    grid.prepend(rail);
    const choose = (i) => {
      activePage[tab] = i;
      cards.forEach((el, j) => {
        el.hidden = i !== j;
        rail.children[j].setAttribute("aria-pressed", String(i === j));
      });
    };
    cards.forEach((card, i) => {
      card.classList.add("wide", "focused");
      const item = document.createElement("button");
      item.textContent = card.querySelector("h2").textContent;
      item.onclick = () => {
        if (!dirty || confirm("Discard unsaved changes?")) {
          dirty = false;
          choose(i);
        }
      };
      rail.append(item);
    });
    choose(activePage[tab] || 0);
  }
  Five.mount({ me, data, tab, metrics, tabs, date });
  if (!staff)
    app.insertAdjacentHTML(
      "beforeend",
      '<div class="studentDock" aria-label="Student shortcuts">' +
        ["Overview", "Timetable", "Attendance", "Inbox", "Student services"]
          .map(
            (t, i) =>
              '<button data-click="tab" data-id="' +
              t +
              '" aria-current="' +
              (t === tab ? "page" : "false") +
              '">' +
              navIcon(t) +
              "<span>" +
              ["Home", "Schedule", "Check in", "Messages", "Help"][i] +
              "</span></button>",
          )
          .join("") +
        "</div>",
    );
  app.querySelectorAll("form[data-action]").forEach((f) => {
    f.addEventListener(
      "invalid",
      (ev) => ev.target.setAttribute("aria-invalid", "true"),
      true,
    );
    f.addEventListener("input", (ev) =>
      ev.target.removeAttribute("aria-invalid"),
    );
  });
  const nav = app.querySelector("nav");
  const current = nav.querySelector('[aria-current="page"]');
  nav.scrollLeft =
    current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
  document.title = tab + " | EdUTEND";
}
async function showQR(id) {
  stopQr();
  activeSession = id;
  const item = data.sessions.find((s) => s.id === id);
  const d = detail(
    "<h2>" +
      e(item?.code) +
      " · " +
      e(item?.label) +
      '</h2><img id="qrimage" alt="Attendance QR code"><p id="countdown"></p><strong id="live"></strong><details><summary>Manual code</summary><code id="qrcode"></code></details>' +
      button("full", "", "Full screen") +
      button("leave", "", "Leave display") +
      button("session.close", id, "Close session"),
  );
  d.classList.add("hall");
  const label = document.createElement("p");
  label.className = "eyebrow";
  label.textContent = me.institution;
  d.prepend(label);
  d.querySelector(".closeDetail").hidden = true;
  d.scrollIntoView({ block: "start" });
  let until;
  const update = async () => {
    try {
      const q = await api("qr", { session: id });
      if (activeSession !== id) return;
      d.querySelector("img").src = q.image;
      d.querySelector("code").textContent = q.token;
      d.querySelector("#live").textContent =
        q.attended +
        " of " +
        q.enrolled +
        " checked in · updated each rotation";
      until = Date.now() + 1000 * q.expires_in;
      qrTimer = setTimeout(update, 1000 * q.expires_in + 100);
    } catch (err) {
      if (activeSession === id) {
        d.querySelector("img").removeAttribute("src");
        d.querySelector("code").textContent = "";
        msg(err.message);
        if (/closed/i.test(err.message)) stopQr();
        else qrTimer = setTimeout(update, 5000);
      }
    }
  };
  hallTick = setInterval(() => {
    d.querySelector("#countdown").textContent =
      until > Date.now()
        ? "New code in " + Math.ceil((until - Date.now()) / 1000) + "s"
        : "Updating…";
  }, 250);
  await update();
}

function detail(html) {
  const d = document.querySelector("#detail");
  d.onchange = null;
  d.classList.remove("hall");
  d.hidden = false;
  d.innerHTML =
    '<button class="secondary closeDetail" type="button">' +
    e(window.edtText("Close")) +
    "</button>" +
    html;
  d.querySelector(".closeDetail").onclick = () => {
    if (!dirty || confirm("Discard unsaved changes?")) {
      dirty = false;
      stopQr();
      if (document.fullscreenElement) document.exitFullscreen();
      d.hidden = true;
      d.replaceChildren();
    }
  };
  d.tabIndex = -1;
  d.focus({ preventScroll: true });
  d.scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
    block: "start",
  });
  return d;
}
async function roster(id) {
  stopQr();
  const { roster: r } = await api("roster", { session: id });
  detail(
    "<p>" +
      r.filter((x) => ["present", "late"].includes(x.status)).length +
      " attended · " +
      r.filter((x) => x.status === "absent").length +
      " absent · " +
      r.filter((x) => x.status === "excused").length +
      ' excused</p><div class="topline"><h2>Session roster</h2><div class="actions">' +
      button("roster", id, "Refresh") +
      button("csv", id, "Export CSV") +
      "</div></div>" +
      table(
        ["Student", "Email", "Status"],
        r.map(
          (p) =>
            "<tr>" + cell(p.name) + cell(p.email) + cell(p.status) + "</tr>",
        ),
      ) +
      form(
        "correct",
        '<input type="hidden" name="session" value="' +
          e(id) +
          '">' +
          select(
            "Student",
            "student",
            opt(r, (p) => p.name + " · " + p.email),
          ) +
          select(
            "Status",
            "status",
            ["present", "late", "absent", "excused"]
              .map((x) => "<option>" + x + "</option>")
              .join(""),
          ) +
          field("Reason", "reason", "text", 'maxlength="500"'),
        "Save audited correction",
      ),
  );
}
async function camera() {
  if (lowData())
    throw Error(
      "Use the attendance code or turn off low-data mode in Privacy.",
    );
  await vendor("jsqr");
  stopCamera();
  const area = document.querySelector("#camera");
  if (!navigator.mediaDevices?.getUserMedia || !window.jsQR)
    throw Error("Camera scanning unavailable; paste the current code instead");
  area.innerHTML =
    '<div class="finder"><video autoplay muted playsinline></video><button type="button" class="secondary">Close</button></div>';
  area.querySelector("button").onclick = stopCamera;
  const video = area.querySelector("video");
  let feed;
  try {
    feed = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    if (!video.isConnected) {
      feed.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = feed;
    video.srcObject = stream;
    await video.play();
  } catch {
    stopCamera();
    throw Error("Camera scanning unavailable; paste the current code instead");
  }
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  let previous = 0;
  const tick = async (t) => {
    if (!stream) return;
    if (video.readyState >= 2 && t - previous > 200) {
      previous = t;
      canvas.width = Math.min(video.videoWidth, 640);
      canvas.height = Math.round(
        (video.videoHeight * canvas.width) / video.videoWidth,
      );
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const q = window.jsQR(image.data, image.width, image.height);
      if (q) {
        stopCamera();
        area.textContent = "QR detected";
        try {
          const r = await api("checkin", { token: q.data });
          msg("Attendance recorded: " + r.status);
          await receiveMark(r);
        } catch (err) {
          msg(err.message);
        }
        return;
      }
    }
    scanFrame = requestAnimationFrame(tick);
  };
  scanFrame = requestAnimationFrame(tick);
}
function csvValue(v) {
  let t = String(v ?? "");
  if (/^[\s]*[=+\-@]/.test(t) || /^[\t\r\n]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}
document.addEventListener("submit", async (ev) => {
  const target = ev.target;
  if (target.id !== "login" && !target.dataset.action) return;
  ev.preventDefault();
  const btn = target.querySelector("button:not([type=button])");
  const errorBox = target.querySelector("#login-error");
  if (errorBox) errorBox.textContent = "";
  const original = [...btn.childNodes];
  btn.textContent = "Please wait…";
  btn.disabled = true;
  try {
    const b = Object.fromEntries(new FormData(target));
    const action = target.id === "login" ? "login" : target.dataset.action;
    if (action === "identity") {
      if (b.logo?.size > 18000 || (b.logo?.size && b.logo.type !== "image/png"))
        throw Error("Choose a PNG up to 18 KB.");
      b.logo =
        b.logo?.size && b.remove !== "yes"
          ? await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(b.logo);
            })
          : "";
    }
    if (action === "search") {
      dirty = false;
      filters.search = b.search;
      filters.users = 0;
      return await load();
    }
    if (action === "import")
      b.records = b.records
        .trim()
        .split(/\r?\n/)
        .map((l) => {
          const [name, email, password] = l.split("\t");
          return { name, email, password };
        });
    if (
      ["withdraw", "correct", "import"].includes(action) &&
      !confirm("Confirm " + action + "? This action will be recorded.")
    )
      return;
    if (!navigator.onLine && action === "checkin") {
      msg(
        "Offline. No attendance recorded. Ask your lecturer to use the manual register, or send a review request when online.",
      );
      return;
    }
    if (action === "register") {
      b.ids = new FormData(target).getAll("present");
      if (!b.ids.length || b.ids.length > 500)
        throw Error("Select 1–500 students");
    }
    if (
      action === "register" ||
      (action === "request" && b.category === "Attendance dispute")
    ) {
      if (pendingSync)
        return msg("Finish or discard the pending submission first.");
      if (!navigator.onLine) {
        queueSync(action, b);
        if (pendingSync) render();
        return;
      }
    }
    if (
      ["announce", "session.cancel", "register", "sync", "resolve"].includes(
        action,
      ) &&
      !confirm("Confirm this update for your institution?")
    )
      return;
    const r = await api(action, b);
    dirty = false;
    if (action === "checkin") {
      msg("Attendance recorded: " + r.status);
      return await receiveMark(r);
    }
    if (action === "register") sessionStorage.removeItem("edtDraft:" + me.id);
    if (
      action === "request" &&
      b.session &&
      JSON.parse(sessionStorage.getItem("edtClaim:" + me.id) || "null") ===
        b.session
    )
      sessionStorage.removeItem("edtClaim:" + me.id);
    if (action === "session.create") {
      tab = "Attendance";
      filters.sessions = 0;
    }
    msg(
      action === "checkin"
        ? "Attendance recorded: " + r.status
        : "Saved successfully",
    );
    await load();
    if (action === "session.create") await showQR(r.id);
    if (action === "correct") await roster(b.session);
  } catch (err) {
    if (errorBox) errorBox.textContent = err.message;
    else msg(err.message);
  } finally {
    btn.replaceChildren(...original);
    btn.disabled = false;
  }
});
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-click]");
  if (!b) return;
  if (
    dirty &&
    ["tab", "logout", "refresh", "next", "prev", "leave"].includes(
      b.dataset.click,
    ) &&
    !confirm("Discard unsaved changes?")
  )
    return;
  const action = b.dataset.click,
    id = b.dataset.id;
  b.disabled = true;
  try {
    if (action === "read") {
      await api("read", { notice: id });
      await load();
    } else if (action === "registerOpen") {
      await registerSession(id);
    } else if (action === "reviewDraft") {
      const session = JSON.parse(
        sessionStorage.getItem("edtClaim:" + me.id) || "null",
      );
      if (!session) return;
      detail(
        "<h2>Confirm attendance review</h2>" +
          form(
            "request",
            hidden("category", "Attendance dispute") +
              hidden("session", session) +
              field(
                "Explain the connection issue",
                "detail",
                "text",
                'maxlength="500"',
              ),
            "Send for review",
          ),
      );
    } else if (action === "saveClaim") {
      sessionStorage.setItem("edtClaim:" + me.id, JSON.stringify(id));
      msg(
        "Saved in this tab. Reconnect, then open Student services to submit. No attendance recorded.",
      );
    } else if (action === "cancelClass")
      detail(
        "<h2>Cancel class and exclude it from reports</h2>" +
          form(
            "session.cancel",
            hidden("session", id) + field("Reason", "reason"),
            "Cancel this class",
          ),
      );
    else if (action === "dispute")
      detail(
        "<h2>Dispute attendance</h2>" +
          form(
            "request",
            hidden("category", "Attendance dispute") +
              hidden("session", id) +
              field("What needs correcting?", "detail"),
            "Send for review",
          ),
      );
    else if (action === "others") {
      await api("signoutOthers");
      await load();
      msg("Other sessions closed");
    } else if (action === "low") {
      localStorage.setItem("edtLow", lowData() ? "0" : "1");
      render();
    } else if (action === "clearLocal") {
      pendingSync = null;
      showSync();
      localStorage.removeItem("edtSchedule");
      sessionStorage.removeItem("edtDraft:" + me.id);
      sessionStorage.removeItem("edtClaim:" + me.id);
      render();
      msg("Saved schedule and draft removed");
    } else if (action === "purge") {
      if (confirm("Permanently remove expired read notices?")) {
        await api("purge");
        await load();
        msg("Retention rule applied");
      }
    } else if (action === "printInsights") {
      await api("export", { report: "Insights", format: "pdf" });
      window.print();
    } else if (action === "ical") {
      await api("export", { report: "Timetable", format: "calendar" });
      calendar();
    } else if (action === "tab") {
      tab = id;
      render();
      app.querySelector("h1").focus();
      window.scrollTo(0, 0);
    } else if (action === "next" || action === "prev") {
      filters[id] = (filters[id] || 0) + (action === "next" ? 1 : -1);
      await load();
    } else if (action === "offline") {
      localStorage.setItem(
        "edtSchedule",
        JSON.stringify(
          data.schedule
            .filter((s) => new Date(s.starts_at) > new Date())
            .map((s) => [s.code, date(s.starts_at), s.room]),
        ),
      );
      msg("Timetable saved. Open Offline timetable from the sign-in page.");
    } else if (action === "theme") {
      document.body.classList.toggle("dark");
      localStorage.setItem(
        "edtDark",
        document.body.classList.contains("dark") ? "1" : "0",
      );
    } else if (action === "note") {
      const r = data.report[id];
      detail(
        "<h2>" +
          e(r.student) +
          " · " +
          e(r.code) +
          "</h2>" +
          form(
            "followup",
            hidden("module", r.module_id) +
              hidden("student", r.student_id) +
              field("Private staff note", "note", "text", 'maxlength="500"') +
              select("State", "state", choices(["Open", "Resolved"])),
            "Save note",
          ),
      );
    } else if (action === "start") {
      const t = data.schedule.find((x) => x.id === id);
      detail(
        form(
          "session.create",
          hidden("slot", id) +
            hidden("module", t.module_id) +
            hidden("label", t.label) +
            kindField() +
            field(
              "Duration (minutes)",
              "minutes",
              "number",
              'value="50" min="1" max="240"',
            ) +
            field(
              "Late after (minutes)",
              "late",
              "number",
              'value="10" min="0"',
            ),
          "Open " + e(t.code),
        ),
      );
    } else if (action === "full")
      await document.querySelector("#detail").requestFullscreen();
    else if (action === "leave") {
      if (document.fullscreenElement) await document.exitFullscreen();
      render();
    } else if (action === "export") {
      await api("export", { report: reportType, format: id });
      await exportReport(id);
    } else if (action === "logout") {
      pendingSync = null;
      sessionStorage.removeItem("edtWatch:" + me.id);
      sessionStorage.removeItem("edtClaim:" + me.id);
      sessionStorage.removeItem("edtDraft:" + me.id);
      localStorage.removeItem("edtSchedule");
      await api("logout");
      location.reload();
    } else if (action === "refresh") await load();
    else if (action === "qr") await showQR(id);
    else if (action === "roster") await roster(id);
    else if (action === "camera") await camera();
    else if (action === "session.close") {
      if (confirm("Close this attendance session?")) {
        await api(action, { session: id });
        await load();
        await roster(id);
        msg("Session closed");
      }
    } else if (action === "absence") {
      detail(
        "<h2>Request an excused absence</h2>" +
          form(
            "absence",
            '<input type="hidden" name="session" value="' +
              e(id) +
              '">' +
              field("Reason", "reason", "text", 'maxlength="500"'),
            "Submit request",
          ),
      );
    } else if (action === "approve" || action === "reject") {
      await api("absence.review", {
        request: id,
        status: action === "approve" ? "approved" : "rejected",
      });
      await load();
      msg("Decision saved");
    } else if (action === "csv") {
      await api("export", { report: "Roster", format: "roster" });
      const { roster: r } = await api("roster", { session: id });
      const blob = new Blob(
        [
          [
            "Name,Email,Status",
            ...r.map((x) =>
              [x.name, x.email, x.status].map(csvValue).join(","),
            ),
          ].join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      );
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = "attendance-" + id + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (err) {
    msg(err.message);
  } finally {
    b.disabled = false;
  }
});
window.addEventListener("pagehide", () => {
  stopCamera();
  stopQr();
});

fetch("/api")
  .then(async (r) => {
    const h = document.querySelector("#health");
    if (h) h.classList.toggle("online", r.ok);
    if (h)
      h.textContent = r.ok
        ? "Attendance service online"
        : "Service setup pending — contact administrator";
    if (!r.ok) return;
    const info = await r.json();

    if (info.sso)
      document
        .querySelector("#login")
        ?.insertAdjacentHTML(
          "beforebegin",
          '<a class="sso" href="/api?sso=start">University single sign-on</a>',
        );
    const login = document.querySelector(".login");
    if (
      info.setupAvailable &&
      login &&
      location.pathname.endsWith("setup.html")
    ) {
      login.insertAdjacentHTML(
        "beforeend",
        '<details><summary>First administrator setup</summary><p class="muted">Use your one-time setup code to register the first institution and administrator. No public registration is available.</p>' +
          form(
            "setup",
            field("Setup code", "setup_code", "password") +
              field("Institution name", "institution") +
              field("Administrator name", "name") +
              field("Email", "email", "email") +
              field(
                "Choose password (12+ characters)",
                "password",
                "password",
                'minlength="12" maxlength="128" autocomplete="new-password"',
              ),
            "Activate institution",
          ) +
          "</details>",
      );
    }
  })
  .catch(() => {
    const h = document.querySelector("#health");
    if (h) h.textContent = "Service unavailable";
  });
if (location.search.includes("signin=failed"))
  msg(
    "University sign-in could not be completed. Check your account with your administrator.",
  );
load().catch((err) => {
  if (!/Sign in required|Session expired/.test(err.message)) msg(err.message);
});
document.addEventListener("change", async (ev) => {
  try {
    if (ev.target.id === "term") {
      if (dirty && !confirm("Discard unsaved changes?")) {
        ev.target.value = filters.term || "";
        return;
      }
      filters = { term: ev.target.value };
      localStorage.setItem("edtTerm:" + me.id, ev.target.value);
      await load();
    }
    if (ev.target.id === "reportType") {
      reportType = ev.target.value;
      render();
    }
  } catch (err) {
    msg(err.message);
  }
});
if (localStorage.getItem("edtDark") === "1")
  document.body.classList.add("dark");
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
document.querySelector("#saved")?.addEventListener("click", () => {
  const entries = JSON.parse(localStorage.getItem("edtSchedule") || "[]");
  document.querySelector("#cached").innerHTML = entries.length
    ? table(
        ["Module", "Date", "Venue"],
        entries.map((row) => "<tr>" + row.map(cell).join("") + "</tr>"),
      )
    : "No timetable saved on this device.";
});
async function vendor(name) {
  if (name === "zip" ? window.fflate : window.jsQR) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/" + name + ".js";
    script.onload = resolve;
    script.onerror = () =>
      reject(Error("Connect to the internet to load this feature."));
    document.head.append(script);
  });
}

app.addEventListener("input", (ev) => {
  if (ev.target.closest("form[data-action]:not([data-action=search])"))
    dirty = true;
});
window.addEventListener("beforeunload", (ev) => {
  if (dirty) {
    ev.preventDefault();
    ev.returnValue = true;
  }
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && stream) stopCamera();
  if (ev.key === "Escape" && activeSession && !document.fullscreenElement)
    render();
});
if (location.hash === "#saved") document.querySelector("#saved")?.click();

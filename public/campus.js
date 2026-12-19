const activities = ["Lecture", "Tutorial", "Practical", "Placement"];
const kindField = () =>
  '<label>Activity<select name="kind">' +
  choices(activities) +
  "</select></label>";
const valueField = (label, name, value, extra = "", type = "text") =>
  field(label, name, type, 'value="' + e(value) + '" ' + extra);
const listTable = (headers, rows) =>
  rows.length
    ? table(
        headers,
        rows.map((r) => "<tr>" + r.map(cell).join("") + "</tr>"),
      )
    : blank;
const summaryLine = (a, b) =>
  '<div class="line"><strong>' +
  e(a) +
  "</strong><span>" +
  e(b) +
  "</span></div>";
const tag = (s) => '<span class="tag">' + e(s) + "</span>";
const byRole = {
  admin: "Institution administration",
  lecturer: "Teaching workspace",
  student: "Student portal",
};
const languageHelp = {
  English:
    "View your timetable, check in to class and request help from Student services.",
  isiXhosa:
    "Jonga ithayimthebhile yakho, phawula ubukho bakho eklasini uze ucele uncedo kwiiNkonzo zaBafundi.",
  isiZulu:
    "Bheka uhlelo lwakho lwezifundo, uqinisekise ukuba khona kwakho ekilasini bese ucela usizo kuZinsizakalo Zabafundi.",
  Sesotho:
    "Sheba lenane la dithuto, netefatsa boteng ba hao ka phaposing mme o kope thuso ditshebeletsong tsa baithuti.",
  Afrikaans:
    "Bekyk jou rooster, teken jou klasbywoning aan en vra hulp by Studentedienste.",
};
function campusPanels(admin, staff, pick) {
  const { brand, cases, inbox, rules, duties, executive } = data;
  const students = data.users.filter((x) => x.role === "lecturer");
  const service =
    brand.contact || "Contact your university administrator for assistance.";
  let html = "";
  if (tab === "Overview") {
    const upcoming = data.schedule
      .filter((s) => new Date(s.starts_at) > new Date())
      .slice(0, 3);
    html +=
      '<section class="wide agenda"><div><p class="eyebrow">Academic diary · SAST</p><h2>' +
      e(
        new Date().toLocaleDateString(window.edtLocale(), {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Africa/Johannesburg",
        }),
      ) +
      '</h2></div><div class="actions">' +
      button("tab", "Inbox", inbox.filter((x) => !x.seen).length + " unread") +
      button(
        "tab",
        staff ? "Student services" : "Attendance",
        staff ? "Review cases" : "Class check-in",
      ) +
      "</div></section>";
    if (!staff)
      html += panel(
        "My academic plan",
        data.report
          .map((r) =>
            summaryLine(
              r.code + " · " + (r.kind || "Lecture"),
              percent(r.hits, r.total) +
                " / " +
                (r.policy_target || data.target) +
                "% target",
            ),
          )
          .join("") || blank,
      );
    else
      html += panel(
        "Student services",
        summaryLine(
          "Open cases",
          cases.filter((r) => r.stage !== "Closed").length,
        ) +
          summaryLine(
            "Next steps overdue",
            cases.filter(
              (r) =>
                r.due &&
                r.stage !== "Closed" &&
                Date.parse(r.due + "T23:59:59+02:00") < Date.now(),
            ).length,
          ),
      );
    html += panel(
      "Coming up",
      upcoming
        .map((t) => summaryLine(t.code + " · " + t.room, date(t.starts_at)))
        .join("") || "<p>No classes scheduled.</p>",
    );
  }
  if (tab === "University" && admin) {
    html += panel(
      "Portal branding",
      form(
        "identity",
        valueField(
          "Portal name",
          "title",
          brand.portal_title || "EdUTEND",
          'maxlength="30"',
        ) +
          '<label>Official crest · optional PNG, up to 18 KB<input type="file" accept="image/png" name="logo"></label><label class="check"><input type="checkbox" name="remove" value="yes">Restore EdUTEND crest</label>',
        "Update header",
      ),
    );
    html += panel(
      "Institutional identity",
      form(
        "brand",
        select(
          "Colour family",
          "palette",
          choices(["Forest", "Atlantic", "Merlot"], brand.palette),
        ) +
          valueField(
            "Help desk or privacy contact",
            "contact",
            brand.contact,
            'maxlength="180"',
          ) +
          valueField(
            "Keep read notifications for at least (days)",
            "days",
            brand.retention_days,
            'min="7" max="730"',
            "number",
          ),
        "Save preferences",
      ),
    );
    html += panel(
      "Academic structure",
      form(
        "structure",
        pick +
          field("Campus", "campus") +
          field("Faculty", "faculty") +
          field("Qualification", "programme") +
          field("Teaching group", "cohort"),
        "Update module",
      ),
    );
    html += panel(
      "Module directory",
      listTable(
        ["Module", "Campus", "Faculty", "Department", "Programme", "Group"],
        data.modules.map((m) => [
          m.code,
          m.campus,
          m.faculty,
          m.department,
          m.programme,
          m.cohort,
        ]),
      ),
      true,
    );
    html += panel(
      "Attendance rules",
      "<p>Changes apply to future sessions. A rule overrides the default grace period for that activity.</p>" +
        form(
          "rule",
          pick +
            kindField() +
            valueField(
              "Required attendance (%)",
              "target",
              data.target,
              'min="1" max="100"',
              "number",
            ) +
            valueField(
              "Grace period (minutes)",
              "grace",
              5,
              'min="0" max="240"',
              "number",
            ),
          "Save rule",
        ),
    );
    html += panel(
      "Current policies",
      listTable(
        ["Module", "Activity", "Target", "Grace"],
        rules.map((r) => [r.code, r.kind, r.target + "%", r.grace + " min"]),
      ),
    );
    html += panel(
      "Delegate a module",
      "<p>Use Directory search to select staff. Tutors manage sessions. Advisors receive assigned cases. Leadership and auditors see grouped results.</p>" +
        form(
          "duty",
          pick +
            select(
              "Staff account",
              "staff",
              opt(students, (x) => x.name + " · " + x.email),
            ) +
            select(
              "Responsibility",
              "duty",
              choices([
                "Tutor",
                "Advisor",
                "Dean",
                "Head of department",
                "Coordinator",
                "Auditor",
                "Remove",
              ]),
            ),
          "Update access",
        ),
    );
    html += panel(
      "Delegated access",
      listTable(
        ["Module", "Staff", "Responsibility"],
        duties.map((d) => [d.code, d.name, d.duty]),
      ),
    );
    html += panel(
      "Enrolment synchronisation",
      "<p>Paste the email column from a student system or LMS export. Existing accounts only. Up to 500 addresses. Missing students are never withdrawn automatically.</p>" +
        form(
          "sync",
          pick +
            '<label>University email addresses<textarea name="emails" required rows="4" maxlength="20000"></textarea></label>',
          "Add enrolments",
        ),
      true,
    );
  }
  if (tab === "Inbox") {
    html += panel(
      "Notifications",
      inbox
        .map(
          (n) =>
            '<section class="letter"><div>' +
            tag(
              n.seen
                ? "Read"
                : n.priority === "Important"
                  ? "Important"
                  : "Unread",
            ) +
            " <small>" +
            e(date(n.created_at)) +
            "</small></div><p>" +
            e(n.body) +
            "</p>" +
            (!n.seen ? button("read", n.id, "Mark as read") : "") +
            "</section>",
        )
        .join("") || "<p>You are up to date.</p>",
      !staff,
    );
    if (staff)
      html += panel(
        "Module announcement",
        form(
          "announce",
          pick +
            select("Priority", "priority", choices(["Normal", "Important"])) +
            '<label>Message to enrolled students<textarea name="body" rows="5" maxlength="400" required></textarea></label>',
          "Publish to inboxes",
        ),
      );
  }
  if (tab === "Student services") {
    if (!staff && sessionStorage.getItem("edtClaim:" + me.id))
      html += panel(
        "Unsubmitted attendance draft",
        "<p>Confirm your connection issue for lecturer review. A draft is not a verified attendance mark.</p>" +
          button("reviewDraft", "", "Review and submit"),
        true,
      );
    if (!staff)
      html += panel(
        "Ask for support",
        "<p>Your administrator and assigned advisor can read this request. Leave out medical details and identity numbers.</p>" +
          form(
            "request",
            pick +
              select(
                "Area",
                "category",
                choices([
                  "Academic advice",
                  "Transport",
                  "Connectivity",
                  "Accessibility",
                  "Personal support",
                ]),
              ) +
              field("How can we help?", "detail", "text", 'maxlength="500"'),
            "Request support",
          ),
      );
    html += panel(
      staff ? "Case management" : "My requests",
      cases
        .map(
          (k) =>
            '<details class="case"><summary>' +
            tag(k.stage) +
            " " +
            e(
              [k.code, k.category, staff ? k.student : ""]
                .filter(Boolean)
                .join(" · "),
            ) +
            '</summary><p translate="no">' +
            e(k.label || "") +
            " " +
            e(k.detail) +
            "</p>" +
            summaryLine("Assigned to", k.owner || "Awaiting assignment") +
            summaryLine("Follow-up", k.due || "Not scheduled") +
            (k.reply ? '<p translate="no">' : "<p>") +
            e(k.reply || "Awaiting response") +
            "</p>" +
            (staff
              ? form(
                  "resolve",
                  hidden("ticket", k.id) +
                    (admin && k.module_id
                      ? '<label>Assign advisor<select name="owner"><option value="">Keep current assignment</option>' +
                        opt(
                          duties
                            .filter(
                              (d) =>
                                d.module_id === k.module_id &&
                                d.duty === "Advisor",
                            )
                            .map((d) => ({ ...d, id: d.staff_id })),
                          (d) => d.name,
                        ) +
                        "</select></label>"
                      : "") +
                    select(
                      "Next stage",
                      "stage",
                      choices([
                        "Reviewing",
                        "Contacted",
                        "Support plan",
                        "Closed",
                      ]),
                    ) +
                    field(
                      "Response visible to student",
                      "reply",
                      "text",
                      'maxlength="500"',
                    ) +
                    '<label>Next review<input name="due" type="date"></label>',
                  "Send update",
                )
              : "") +
            "</details>",
        )
        .join("") || "<p>No cases awaiting review.</p>",
      staff,
    );
  }
  if (tab === "Privacy") {
    html += panel(
      "Your information",
      "<p>EdUTEND records enrolments, class attendance and support requests. Teaching staff can review their classes. Advisors can see cases assigned to them. Your university manages record retention.</p><p>" +
        e(service) +
        "</p>" +
        summaryLine("Active sessions", data.devices) +
        button("others", "", "Sign out other sessions"),
    );
    html += panel(
      "Device preferences",
      "<p>Low-data mode skips camera decoding and uses the text attendance code. Clear saved information before sharing this device.</p>" +
        button("low", "", "Low data · " + (lowData() ? "On" : "Off")) +
        " " +
        button("clearLocal", "", "Clear offline data") +
        '<label>Student quick guide<select id="guide">' +
        choices(Object.keys(languageHelp)) +
        '</select></label><p id="translation">' +
        e(languageHelp.English) +
        "</p>",
    );
    if (!staff)
      html += panel(
        "Request a data review",
        form(
          "request",
          select(
            "Request",
            "category",
            choices(["Data access", "Data correction", "Deletion request"]),
          ) + field("Details", "detail", "text", 'maxlength="500"'),
          "Submit to administration",
        ),
      );
    if (admin)
      html += panel(
        "Retention controls",
        "<p>Remove read notifications older than " +
          e(brand.retention_days) +
          " days. Attendance and case records are retained.</p>" +
          button("purge", "", "Remove expired notices"),
      );
  }
  if (tab === "Insights") {
    const safe = executive.filter((r) => r.students >= 5);
    const groups = ["campus", "faculty", "department", "programme", "term"];
    html +=
      '<section class="panel wide"><div class="topline"><h2>Participation by academic unit</h2>' +
      button("printInsights", "", "Print summary") +
      "</div><p>Only modules with five or more participating students are included. Rates use eligible attendance opportunities for the selected term.</p></section>";
    for (const key of groups)
      html += panel(
        {
          campus: "Campus",
          faculty: "Faculty",
          department: "Department",
          programme: "Qualification",
          term: "Academic term",
        }[key],
        rollup(safe, key)
          .map(
            (r) =>
              '<div class="statline">' +
              summaryLine(r.name || "Unassigned", percent(r.hits, r.total)) +
              '<progress aria-label="' +
              e(r.name || key) +
              '" value="' +
              r.hits +
              '" max="' +
              (r.total || 1) +
              '"></progress><small>' +
              r.hits +
              " of " +
              r.total +
              " eligible</small></div>",
          )
          .join("") || "<p>Insufficient cohort size for this view.</p>",
      );
  }
  if (tab === "Timetable")
    html += panel(
      "Calendar subscription file",
      "<p>Download the current timetable for Outlook, Google Calendar or Apple Calendar. Download again after changes.</p>" +
        button("ical", "", "Download calendar"),
    );
  if (tab === "Attendance" && staff && data.tutorModules?.length)
    html += panel(
      "Tutor sessions",
      form(
        "session.create",
        select(
          "Assigned group",
          "module",
          opt(data.tutorModules, (m) => m.code + " · " + m.title),
        ) +
          field("Class name", "label") +
          kindField() +
          hidden("minutes", "50") +
          hidden("late", "5"),
        "Start tutorial",
      ) +
        data.tutorSessions
          .map(
            (s) =>
              "<p>" +
              e(s.label) +
              "</p>" +
              button("qr", s.id, "Display code") +
              button("session.close", s.id, "Close class"),
          )
          .join(""),
    );
  if (tab === "Attendance" && staff && registerDraft())
    html += panel(
      "Unsubmitted register",
      "<p>Review your saved attendance marks before submitting.</p>" +
        button("registerOpen", registerDraft().session, "Review register"),
    );
  return html;
}
function lowData() {
  return localStorage.getItem("edtLow") === "1";
}
function registerDraft() {
  return JSON.parse(sessionStorage.getItem("edtDraft:" + me.id) || "null");
}
function calendar() {
  const stamp = (t) =>
    new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const safe = (v) =>
    String(v)
      .replace(/\\/g, "\\\\")
      .replace(/[\r\n]+/g, " ")
      .replace(/([;,])/g, "\\$1");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//EdUTEND//Timetable//EN",
  ];
  for (const t of data.schedule)
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + safe(t.id) + "@edutend",
      "DTSTAMP:" + stamp(Date.now()),
      "DTSTART:" + stamp(t.starts_at),
      "SUMMARY:" + safe(t.code + " " + t.label),
      "LOCATION:" + safe(t.room),
      "END:VEVENT",
    );
  lines.push("END:VCALENDAR", "");
  const a = document.createElement("a");
  a.download = "EdUTEND.ics";
  a.href = URL.createObjectURL(
    new Blob([lines.join("\r\n")], { type: "text/calendar" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function campusReady() {
  document.body.dataset.palette = data.brand.palette;
  const wordmark = document.querySelector(".brand");
  const img = wordmark.querySelector("img");
  img.src = data.brand.emblem || "/icon.svg";
  wordmark.replaceChildren(
    img,
    document.createTextNode(data.brand.portal_title || "EdUTEND"),
  );
  document
    .querySelector("#guide")
    ?.addEventListener(
      "change",
      (ev) =>
        (document.querySelector("#translation").textContent =
          languageHelp[ev.target.value]),
    );
  if (!demo) {
    const fresh = data.inbox.find((x) => !x.seen && x.priority === "Important");
    if (fresh && sessionStorage.getItem("edtAlert:" + me.id) !== fresh.id) {
      msg("Important announcement in your inbox.");
      sessionStorage.setItem("edtAlert:" + me.id, fresh.id);
    }
  }
  const search = document.querySelector("#jump");
  search.oninput = () => {
    const q = search.value.toLowerCase().trim();
    const results = document.querySelector("#results");
    results.innerHTML = q
      ? [
          ...Array.from(app.querySelectorAll("nav button"), (x) => [
            x.dataset.id,
            x.dataset.id,
          ]),
          ...data.modules.map((m) => [m.code + " · " + m.title, "Attendance"]),
        ]
          .filter(([n]) => n.toLowerCase().includes(q))
          .slice(0, 7)
          .map(([n, t]) => button("tab", t, n))
          .join("") || "<p>No matches</p>"
      : "";
  };
}
document.addEventListener("keydown", (ev) => {
  if (
    (ev.ctrlKey || ev.metaKey) &&
    ev.key.toLowerCase() === "k" &&
    document.querySelector("#jump")
  ) {
    ev.preventDefault();
    document.querySelector("#jump").focus();
  }
  if (ev.key === "Escape" && document.querySelector("#jump")) {
    document.querySelector("#jump").value = "";
    document.querySelector("#results").replaceChildren();
  }
});
function connection() {
  const badge = document.querySelector("#network");
  if (badge)
    badge.textContent = navigator.onLine
      ? ""
      : "Offline · Changes are not submitted";
}
window.addEventListener("offline", connection);
window.addEventListener("online", connection);
async function registerSession(session) {
  stopQr();
  const { roster } = await api("roster", { session });
  const draft = registerDraft();
  if (draft && draft.session !== session)
    throw Error("Submit or clear the saved class register first.");
  const html = roster
    .filter((r) => ["pending", "absent"].includes(r.status) && !r.recorded)
    .map(
      (r) =>
        '<label class="check"><input type="checkbox" name="present" value="' +
        e(r.id) +
        '" ' +
        (draft?.ids.includes(r.id) ? "checked" : "") +
        ">" +
        e(r.name) +
        "</label>",
    )
    .join("");
  const d = detail(
    "<h2>Lecturer register</h2><p>Load before going offline. Mark students present in this tab. Only identifiers are kept until you submit online or close this tab. Existing marks are protected.</p>" +
      (html
        ? form(
            "register",
            hidden("session", session) +
              html +
              field(
                "Reason for manual register",
                "reason",
                "text",
                'maxlength="200"',
              ),
            "Confirm and submit",
          )
        : "<p>All marks recorded.</p>"),
  );
  d.onchange = () =>
    sessionStorage.setItem(
      "edtDraft:" + me.id,
      JSON.stringify({
        session,
        ids: Array.from(d.querySelectorAll("input:checked"), (x) => x.value),
      }),
    );
}

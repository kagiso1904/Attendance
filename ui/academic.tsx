import React, { useState } from "react";
import {
  useSession,
  noticeText,
  calendarText,
  t,
  api,
  risk,
  date,
  rollup,
  percent,
  Line,
  Panel,
  Button,
  Form,
  Module,
  Field,
  Select,
  Pager,
} from "./core";
import { Overview, Trend } from "./workspace";
import { Table } from "./tables";
import { sheet, exportReport, calendar } from "./downloads";
export function Home() {
  const m = useSession(),
    { data: d, me } = m,
    staff = me.role !== "student";
  const next = d.schedule
    .filter((x) => Date.parse(x.starts_at) > Date.now())
    .slice(0, 3);
  return (
    <>
      {!!d.activity.legacy && (
        <p className="wide legacyAlert">
          {t("Reconstructed registers")} · {d.activity.legacy}.{" "}
          {t(
            "Check reconstructed registers against enrolment records before using attendance percentages.",
          )}
        </p>
      )}
      <div id="overview" className="wide">
        <Overview m={m} />
      </div>
      <section className="panel" id="chart">
        <Trend m={m} />
      </section>
      <Panel title="Coming up">
        {next.length ? (
          next.map((s) => (
            <Line
              key={s.id}
              literal
              label={s.code + " · " + s.room}
              value={date(s.starts_at)}
            />
          ))
        ) : (
          <p>
            {t("No upcoming classes are scheduled for the selected period.")}
          </p>
        )}
      </Panel>
      {me.role === "admin" && !!d.workload.length && (
        <Panel wide title="Classes by lecturer">
          <Table
            head={["Lecturer", "Sessions opened"]}
            rows={d.workload.map((x) => [x.lecturer, x.classes])}
          />
        </Panel>
      )}
      <Panel
        wide
        title={staff ? "Departments" : "Reaching your attendance target"}
      >
        {staff ? (
          <Table
            head={["Department", "Attended", "Attendance rate", "Excused"]}
            rows={rollup(d.report, "department").map((x) => [
              x.name,
              x.hits + " / " + x.total,
              percent(x.hits, x.total),
              x.excused,
            ])}
          />
        ) : (
          <Table
            head={[
              "Module",
              "Activity",
              "Attended",
              "Attendance rate",
              "Target",
              "Consecutive classes needed",
            ]}
            rows={d.report.map((r) => [
              r.code,
              r.kind,
              r.hits + " / " + r.total,
              percent(r.hits, r.total),
              r.policy_target + "%",
              r.needed ?? t("Unreachable"),
            ])}
          />
        )}
        <p className="muted">
          {t(
            "Only completed classes count. Late arrivals count as present. Approved absences are excluded.",
          )}{" "}
          {!staff &&
            t("This estimate assumes you attend every class from now on.")}
        </p>
      </Panel>
      {!!d.report.length && (
        <Panel wide title="Last 12 classes · oldest first">
          {d.report.slice(0, 12).map((r, i) => (
            <div className="heat" key={i}>
              {r.code} · {t(r.kind || "Lecture")} · {r.student}
              <span>
                {String(r.recent || "")
                  .split(",")
                  .filter(Boolean)
                  .map((s, j) => (
                    <b key={j} className={s} title={t(s)} aria-label={t(s)}>
                      {s[0].toUpperCase()}
                    </b>
                  ))}
              </span>
            </div>
          ))}
          <small>{t("P Present · L Late · A Absent · E Excused")}</small>
        </Panel>
      )}
      {staff ? (
        <Panel wide title="Student services">
          <Line
            label="Open cases"
            value={d.cases.filter((x) => x.stage !== "Closed").length}
          />
          <Line
            label="Overdue follow-ups"
            value={
              d.cases.filter(
                (x) =>
                  x.stage !== "Closed" &&
                  x.due &&
                  Date.parse(x.due + "T23:59:59+02:00") < Date.now(),
              ).length
            }
          />
        </Panel>
      ) : (
        <Panel wide title="My academic plan">
          {d.report.map((r, i) => (
            <Line
              key={i}
              literal
              label={r.code + " · " + t(r.kind || "Lecture")}
              value={
                percent(r.hits, r.total) +
                " / " +
                (r.policy_target || d.target) +
                "%"
              }
            />
          ))}
        </Panel>
      )}
    </>
  );
}
export function Timetable() {
  const { data: d, me, open, execute } = useSession(),
    staff = me.role !== "student";
  return (
    <>
      <Panel title="Academic calendar" wide>
        <Table
          head={[
            "Module",
            "Scheduled",
            "Class",
            "Room",
            ...(staff ? ["Action"] : []),
          ]}
          rows={d.schedule.map((r) => [
            r.code,
            date(r.starts_at),
            r.label,
            r.room,
            ...(staff
              ? [<Button label="Start class" click={() => open("start", r)} />]
              : []),
          ])}
        />
      </Panel>
      {staff ? (
        <Panel title="Schedule class">
          <Form action="schedule" submit="Schedule">
            <Module />
            <Field name="label" label="Title" />
            <Field name="room" label="Venue" />
            <Field
              name="start"
              type="datetime-local"
              label="Start date and time (SAST)"
            />
          </Form>
        </Panel>
      ) : (
        <Panel title="Offline timetable">
          <p>
            {t(
              "Save your timetable on a private device. Signing out removes the saved copy.",
            )}
          </p>
          <Button label="Save timetable" click={() => execute("offline")} />
        </Panel>
      )}
      <Panel title="Calendar download">
        <p>
          {t(
            "Import this file into Outlook, Google Calendar or Apple Calendar. Download a new copy if your timetable changes.",
          )}
        </p>
        <Button
          label="Download calendar"
          click={async () => {
            await api("export", { report: "Timetable", format: "calendar" });
            calendar(d);
          }}
        />
      </Panel>
      {!staff && (
        <Panel wide title="Class attendance history">
          <Table
            head={["Date", "Module", "Status"]}
            rows={d.sessions
              .slice(0, 25)
              .map((s) => [date(s.starts_at), s.code, s.my_status])}
          />
          <Pager name="sessions" />
        </Panel>
      )}
    </>
  );
}
export function Reports() {
  const { data, me, filters } = useSession();
  const options = [
    "Module",
    "Individual",
    "Semester",
    "Absences",
    ...(me.role === "student"
      ? []
      : ["Student", "Department", "Lecturer", "Interventions"]),
  ];
  const [type, set] = useState("Module");
  const [head, ...rows] = sheet(data, type);
  return (
    <Panel
      literal
      title={me.institution + " · " + (filters.term || t("All terms"))}
      wide
    >
      <div className="actions">
        <label>
          {t("Report")}
          <select
            id="reportType"
            value={type}
            onChange={(e) => set(e.target.value)}
          >
            {options.map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </label>
        {["csv", "xlsx", "pdf"].map((format, i) => (
          <Button
            key={format}
            label={["CSV", "Excel", "Print / PDF"][i]}
            click={async () => {
              await api("export", { report: type, format });
              await exportReport(format, type, data, me, filters);
            }}
          />
        ))}
      </div>
      <p>
        {t(type)} · {t("Row count")} {rows.length}
      </p>
      <Table key={type} tools head={head.map(String)} rows={rows} />
    </Panel>
  );
}
export function Insights() {
  const { data } = useSession(),
    safe = data.executive.filter((r) => r.students >= 5);
  return (
    <>
      <Panel wide title="Attendance by academic unit">
        <Button
          label="Print summary"
          click={async () => {
            await api("export", { report: "Insights", format: "pdf" });
            window.print();
          }}
        />
        <p>
          {t(
            "Only modules with five or more participating students are included. Rates use eligible attendance opportunities for the selected term.",
          )}
        </p>
      </Panel>
      {Object.entries({
        campus: "Campus",
        faculty: "Faculty",
        department: "Department",
        programme: "Qualification",
        term: "Academic term",
      }).map(([key, label]) => (
        <Panel key={key} title={label}>
          {safe.length ? (
            rollup(safe, key).map((r, i) => (
              <div key={i} className="statline">
                <Line
                  literal
                  label={r.name || t("Unassigned")}
                  value={percent(r.hits, r.total)}
                />
                <progress
                  aria-label={r.name || t(label)}
                  value={r.hits}
                  max={r.total || 1}
                />
                <small>
                  {t("Attended")} {r.hits} / {r.total}
                </small>
              </div>
            ))
          ) : (
            <p>{t("Too few students to show results for this group.")}</p>
          )}
        </Panel>
      ))}
    </>
  );
}
export function Support() {
  const { data: d, open } = useSession();
  return (
    <>
      <Panel wide title="Students who may need support">
        <p>
          {t(
            "A student appears here if their attendance is below target, they missed the last three classes, or they arrived late at least three times in the last five classes. A drop of two or more classes attended between the previous five and the latest five also triggers a review if neither period includes an approved absence. Check the records before contacting the student.",
          )}
        </p>
        <Table
          head={[
            "Student",
            "Module",
            "Attendance rate",
            "Absences in last 3 classes",
            "Late arrivals in last 5 classes",
            "Attendance declined",
            "Action",
          ]}
          rows={d.report
            .filter(risk)
            .map((r) => [
              r.student,
              r.code,
              percent(r.hits, r.total),
              r.missed,
              r.late,
              t(r.declining ? "Yes" : "No"),
              <Button label="Follow up" click={() => open("note", r)} />,
            ])}
        />
      </Panel>
      <Panel wide title="Intervention history">
        <Table
          head={["Student", "Module", "Date", "Note", "State", "Action"]}
          rows={d.notes.map((r) => [
            r.student,
            r.code,
            date(r.created_at),
            r.note,
            r.state,
            <Button label="Update" click={() => open("note", r)} />,
          ])}
        />
      </Panel>
    </>
  );
}
export function Inbox() {
  const { me, data: d, watch, execute } = useSession();
  const staff = me.role !== "student";
  return (
    <>
      <Panel title="Notifications" wide={!staff}>
        {!d.inbox.length && <p>{t("You are up to date.")}</p>}
        {d.inbox.map((n) => (
          <section className="letter" data-notice={n.id} key={n.id}>
            <div>
              <span className="tag">
                {t(
                  n.seen
                    ? "Read"
                    : n.priority === "Important"
                      ? "Important"
                      : "Unread",
                )}
              </span>{" "}
              <small>{date(n.created_at)}</small>
            </div>
            <p>{noticeText(n.body)}</p>
            {!n.seen && (
              <Button
                label="Mark as read"
                click={() => execute("read", { notice: n.id })}
              />
            )}
          </section>
        ))}
      </Panel>
      {staff && (
        <Panel title="Module announcement">
          <Form action="announce" submit="Send announcement">
            <Module />
            <Select
              label="Priority"
              name="priority"
              list={["Normal", "Important"]}
              initial="Normal"
            />
            <label>
              {t("Message to enrolled students")}
              <textarea name="body" rows={5} maxLength={400} required />
            </label>
          </Form>
        </Panel>
      )}
      <Panel title="Inbox alerts">
        <p>
          {t(
            "EdUTEND checks for new messages every minute while this tab is visible. Data saver pauses these checks.",
          )}
        </p>
        <Button
          label={
            watch
              ? "Stop checking for new notices"
              : "Start checking for new notices"
          }
          click={() => execute("watch")}
        />
      </Panel>
    </>
  );
}
export function Services() {
  const { me, data: d, open, claim } = useSession(),
    staff = me.role !== "student";
  return (
    <>
      {!staff && claim && (
        <Panel title="Request an attendance review" wide>
          <p>
            {t(
              "Confirm your connection issue for lecturer review. A draft is not a verified attendance mark.",
            )}
          </p>
          <Button
            label="Review and submit"
            click={() => open("review", { id: claim })}
          />
        </Panel>
      )}
      {!staff && (
        <Panel title="Ask for support">
          <p>
            {t(
              "Your administrator and assigned advisor can read this request. Leave out medical details and identity numbers.",
            )}
          </p>
          <Form action="request" submit="Request support">
            <Module />
            <Select
              label="Area"
              name="category"
              list={[
                "Academic advice",
                "Transport",
                "Connectivity",
                "Accessibility",
                "Personal support",
              ]}
            />
            <Field label="How can we help?" name="detail" maxLength={500} />
          </Form>
        </Panel>
      )}
      <Panel wide={staff} title={staff ? "Case management" : "My requests"}>
        {!d.cases.length && <p>{t("No requests to display.")}</p>}
        {d.cases.map((k) => (
          <details key={k.id} className="case">
            <summary>
              <span className="tag">{t(k.stage)}</span>{" "}
              {[k.code, t(k.category), staff ? k.student : ""]
                .filter(Boolean)
                .join(" · ")}
            </summary>
            <p>
              {k.label} {k.detail}
            </p>
            <Line
              label="Assigned to"
              value={k.owner || t("Awaiting assignment")}
            />
            <Line
              label="Follow-up"
              value={k.due ? calendarText(k.due, "date") : t("Not scheduled")}
            />
            <p>{k.reply || t("Awaiting response")}</p>
            {staff && (
              <Form
                action="resolve"
                submit="Send update"
                extra={{ ticket: k.id }}
              >
                {me.role === "admin" && k.module_id && (
                  <Select
                    optional
                    label="Assign advisor"
                    name="owner"
                    list={d.duties
                      .filter(
                        (x) =>
                          x.module_id === k.module_id && x.duty === "Advisor",
                      )
                      .map((x) => [x.staff_id, x.name])}
                  />
                )}
                <Select
                  name="stage"
                  label="Next stage"
                  list={["Reviewing", "Contacted", "Support plan", "Closed"]}
                />
                <Field
                  label="Response visible to student"
                  name="reply"
                  maxLength={500}
                />
                <Field
                  label="Next review"
                  name="due"
                  type="date"
                  required={false}
                />
              </Form>
            )}
          </details>
        ))}
      </Panel>
    </>
  );
}
export function Requests() {
  const { data: d, me, execute } = useSession();
  return (
    <Panel title="Absence requests" wide>
      <Table
        head={["Student", "Module", "Reason", "Status", "Action"]}
        rows={d.requests.slice(0, 25).map((r) => [
          r.student,
          r.code + " · " + r.label,
          r.reason,
          r.status,
          me.role !== "student" && r.status === "pending" ? (
            <div className="actions">
              {["approved", "rejected"].map((status, i) => (
                <Button
                  key={status}
                  label={i ? "Reject" : "Approve"}
                  click={() =>
                    execute("absence.review", { request: r.id, status })
                  }
                />
              ))}
            </div>
          ) : null,
        ])}
      />
      <Pager name="requests" />
    </Panel>
  );
}

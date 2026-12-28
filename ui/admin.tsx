import React, { useState } from "react";
import {
  t,
  api,
  useSession,
  Button,
  Form,
  Field,
  Module,
  Select,
  Pager,
  Panel,
  Line,
  date,
  Row,
  readStore,
} from "./core";
import { Table } from "./tables";
import { campusContracts } from "./providers";
export const kinds = ["Lecture", "Tutorial", "Practical", "Placement"];
export function Kind({ initial = "Lecture" }: { initial?: string }) {
  return <Select label="Activity" name="kind" list={kinds} initial={initial} />;
}
export function People({
  role,
  name,
  label,
}: {
  role: string;
  name: string;
  label: string;
}) {
  const { data } = useSession();
  return (
    <Select
      label={label}
      name={name}
      list={data.users
        .filter((p) => p.role === role && p.active !== false)
        .map((p) => [p.id, p.name + " · " + p.email])}
    />
  );
}
function Sections({ items }: { items: Record<string, React.ReactNode> }) {
  const [section, set] = useState(Object.keys(items)[0]);
  return (
    <>
      <div className="sectionRail wide">
        {Object.keys(items).map((k) => (
          <button key={k} aria-pressed={k === section} onClick={() => set(k)}>
            {t(k)}
          </button>
        ))}
      </div>
      {Object.entries(items).map(([k, body]) => (
        <section key={k} hidden={k !== section} className="panel wide focused">
          <h2>{t(k)}</h2>
          {body}
        </section>
      ))}
    </>
  );
}
function Emails({ addresses }: { addresses?: string[] }) {
  return (
    <Form action="sync" submit="Add enrolments">
      <Module />
      <label>
        {t("University email addresses")}
        <textarea
          name="emails"
          rows={5}
          maxLength={20000}
          defaultValue={addresses?.join("\n")}
          readOnly={!!addresses}
          required
        />
      </label>
    </Form>
  );
}
function Provider({ entry }: { entry: string[] }) {
  const [name, scope, gate] = entry;
  const { data } = useSession(),
    approved = data.connections?.includes(name);
  const [rows, set] = useState<Row[]>();
  const cols = Object.keys(rows?.[0] || {});
  return (
    <Panel title={name} wide={!!rows}>
      <span className="tag">{t(approved ? "Approved" : "Disabled")}</span>
      <h3>{t(scope)}</h3>
      <p>{t(gate)}</p>
      {approved ? (
        <Button
          label={rows ? "Close" : "Review records"}
          click={async () =>
            set(
              rows
                ? undefined
                : (await api("integration.review", { provider: name })).rows,
            )
          }
        />
      ) : (
        <button disabled>{t("Activate")}</button>
      )}
      {rows && (
        <>
          <Table
            head={cols}
            rows={rows.map((r) =>
              cols.map((c) => (c === "Scheduled" ? date(r[c]) : String(r[c]))),
            )}
          />
          {cols.includes("email") && (
            <Emails addresses={rows.map((r) => r.email)} />
          )}
        </>
      )}
    </Panel>
  );
}
export function Admin() {
  const { me, data: d, tab, filters, execute, watch, low } = useSession(),
    admin = me.role === "admin",
    brand = d.brand;
  if (tab === "Audit")
    return (
      <Panel title="Change history" wide>
        <Table
          head={["Changed by", "Action", "Time", "Details"]}
          rows={d.logs.slice(0, 25).map((l) => [
            l.actor,
            auditAction(l.action),
            date(l.created_at),
            <>
              <AuditDetails details={l.details} />
              {l.reversible && (
                <Button
                  label="Undo enrolment batch"
                  click={() => execute("sync.undo", { batch: String(l.id) })}
                />
              )}
            </>,
          ])}
        />
        <Pager name="logs" />
      </Panel>
    );
  if (tab === "Connections")
    return (
      <>
        {campusContracts.map((c) => (
          <Provider entry={c} key={c[0]} />
        ))}
      </>
    );
  const items: Record<string, React.ReactNode> = {};
  if (tab === "University") {
    items["Portal branding"] = (
      <Form action="identity" submit="Update header">
        <Field
          label="Portal name"
          name="title"
          defaultValue={brand.portal_title || "EdUTEND"}
          maxLength={30}
        />
        <Field
          type="file"
          name="logo"
          label="Official crest · optional PNG, up to 18 KB"
          required={false}
          accept="image/png"
        />
        <label className="check">
          <input type="checkbox" name="remove" value="yes" />
          {t("Restore EdUTEND crest")}
        </label>
      </Form>
    );
    items["Institutional identity"] = (
      <Form action="brand" submit="Save preferences">
        <Select
          label="Colour scheme"
          name="palette"
          list={["Forest", "Atlantic", "Merlot"]}
          initial={brand.palette}
        />
        <Field
          label="Help desk or privacy contact"
          name="contact"
          defaultValue={brand.contact}
          maxLength={180}
        />
        <Field
          label="Days to keep read notifications"
          name="days"
          type="number"
          min={7}
          max={730}
          defaultValue={brand.retention_days}
        />
      </Form>
    );
    items["Academic structure"] = (
      <Form action="structure" submit="Update module">
        <Module />
        <Field label="Campus" name="campus" />
        <Field label="Faculty" name="faculty" />
        <Field label="Qualification" name="programme" />
        <Field label="Teaching group" name="cohort" />
      </Form>
    );
    items["Module directory"] = (
      <Table
        head={[
          "Module",
          "Campus",
          "Faculty",
          "Department",
          "Programme",
          "Group",
        ]}
        rows={d.modules.map((m) => [
          m.code,
          m.campus,
          m.faculty,
          m.department,
          m.programme,
          m.cohort,
        ])}
      />
    );
    items["Attendance rules"] = (
      <Form action="rule" submit="Save rule">
        <p>
          {t(
            "Changes apply to future sessions. A rule overrides the default grace period for that activity.",
          )}
        </p>
        <Module />
        <Kind />
        <Field
          name="target"
          label="Required attendance (%)"
          type="number"
          min={1}
          max={100}
          defaultValue={d.target}
        />
        <Field
          name="grace"
          label="Late arrival threshold (minutes)"
          type="number"
          min={0}
          max={240}
          defaultValue={5}
        />
      </Form>
    );
    items["Current policies"] = (
      <>
        {" "}
        <Table
          head={["Module", "Activity", "Target", "Late after"]}
          rows={d.rules.map((r) => [
            r.code,
            r.kind,
            r.target + "%",
            r.grace + " min",
          ])}
        />
        <h3>{t("Change history")}</h3>
        <Table
          head={["Time", "Term", "Module", "Activity", "Target", "Late after"]}
          rows={(d.policies || [])
            .slice(0, 25)
            .map((r) => [
              date(r.created_at),
              r.term || "—",
              r.code || t("All"),
              r.kind || "—",
              r.target + "%",
              r.grace ? r.grace + " min" : "—",
            ])}
        />
        <Pager name="policies" />
      </>
    );
    items["Assign module responsibilities"] = (
      <Form action="duty" submit="Update access">
        <p>
          {t(
            "Use Directory search to select staff. Tutors manage sessions. Advisors receive assigned cases. Leadership and auditors see grouped results.",
          )}
        </p>
        <Module />
        <People name="staff" role="lecturer" label="Staff account" />
        <Select
          name="duty"
          label="Responsibility"
          list={[
            "Tutor",
            "Advisor",
            "Dean",
            "Head of department",
            "Coordinator",
            "Auditor",
            "Remove",
          ]}
        />
      </Form>
    );
    items["Delegated access"] = (
      <Table
        head={["Module", "Staff", "Responsibility"]}
        rows={d.duties.map((r) => [r.code, r.name, t(r.duty)])}
      />
    );
    items["Bulk enrolment"] = (
      <>
        <p>
          {t(
            "Paste the email column from a student system or LMS export. Existing accounts only. Up to 500 addresses. Missing students are never withdrawn automatically.",
          )}
        </p>
        <Emails />
      </>
    );
  }
  if (tab === "Directory") {
    items["Find accounts"] = (
      <>
        <Form action="search" submit="Find">
          <Field
            name="search"
            label="Student or lecturer"
            type="search"
            required={false}
            defaultValue={filters.search}
          />
        </Form>
        <Pager name="users" />
        <details>
          <summary>{t("Manage account")}</summary>
          <AccountForm
            rows={d.users.slice(0, 25).filter((r) => r.role !== "admin")}
          />
        </details>
        <h3>{t("Registered users")}</h3>
        <Table
          head={["Name", "Email", "Role", "University ID", "Status"]}
          rows={d.users
            .slice(0, 25)
            .map((p) => [
              p.name,
              p.email,
              p.role,
              p.campus_id || "—",
              t(p.active === false ? "Suspended" : "Active"),
            ])}
        />
      </>
    );
    items["Register a user"] = <RegisterAccountForm />;
    items["Create academic module"] = (
      <Form action="module.create" submit="Create module">
        <Field label="Module code" name="code" />
        <Field label="Module title" name="title" />
        <Field label="Department" name="department" />
        <Field label="Academic term" name="term" />
        <People role="lecturer" name="lecturer" label="Lecturer" />
      </Form>
    );
    items["Enrol student"] = (
      <Form action="enrol" submit="Enrol student">
        <Module />
        <People role="student" name="student" label="Student" />
      </Form>
    );
    items["Import new students"] = (
      <Form action="import" submit="Create and enrol">
        <Module />
        <label>
          {t(
            "Paste up to 25 tab-separated rows from a spreadsheet. Use name, email and a unique temporary password (12–128 characters), without headers.",
          )}
          <textarea name="records" rows={6} autoComplete="off" required />
        </label>
      </Form>
    );
    items["Withdraw student"] = (
      <Form action="withdraw" submit="End enrolment">
        <Module />
        <People role="student" name="student" label="Student" />
      </Form>
    );
  }
  if (tab === "Settings") {
    if (admin)
      items.Institution = (
        <Form action="policy" submit="Save policy">
          <Field
            name="institution"
            label="Institution name"
            defaultValue={me.institution}
            minLength={2}
          />
          <Field
            name="target"
            label="Attendance target (%)"
            type="number"
            defaultValue={d.target}
            min={1}
            max={100}
          />
        </Form>
      );
    items.Appearance = (
      <Button
        label="Switch between light and dark mode"
        click={() => execute("theme")}
      />
    );
    items["Account settings"] = (
      <Form action="password" submit="Change password">
        <Field
          label="Current password"
          name="current"
          type="password"
          autoComplete="current-password"
        />
        <Field
          label="New password (12+ characters)"
          type="password"
          name="password"
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
        />
      </Form>
    );
  }
  if (tab === "Privacy") {
    items["Your information"] = (
      <>
        <p>
          {t(
            "EdUTEND records enrolments, class attendance and support requests. Teaching staff can review their classes. Advisors can see cases assigned to them. Your university manages record retention.",
          )}
        </p>
        <p>
          {brand.contact ||
            t("Contact your university administrator for assistance.")}
        </p>
        <Line label="Active sign-ins" value={d.devices} />
        <Button
          label="Sign out everywhere else"
          click={() => execute("signoutOthers")}
        />
      </>
    );
    items["Device preferences"] = (
      <>
        <p>
          {t(
            "Low-data mode skips camera decoding and uses the text attendance code. Clear saved information before sharing this device.",
          )}
        </p>
        <div className="actions">
          <Button
            label={"Data saver · " + (low ? "On" : "Off")}
            click={() => execute("low")}
          />
          <Button label="Clear offline data" click={() => execute("clear")} />
        </div>
        {me.role === "student" && <Guide />}
      </>
    );
    if (me.role === "student")
      items["Request a data review"] = (
        <Form action="request" submit="Submit to administration">
          <Select
            label="Request"
            name="category"
            list={["Data access", "Data correction", "Deletion request"]}
          />
          <Field label="Details" name="detail" maxLength={500} />
        </Form>
      );
    if (admin)
      items["Retention controls"] = (
        <>
          <p>
            {t(
              "Remove read notifications older than # days. Attendance and case records are retained.",
            ).replace("#", String(brand.retention_days))}
          </p>
          {d.retention && (
            <>
              <Line label="Notifications" value={d.retention.total} />
              <Line label="Expired notices" value={d.retention.expired} />
            </>
          )}
          <Button
            label="Remove expired notices"
            click={() => execute("purge")}
          />
        </>
      );
  }
  return <Sections key={tab} items={items} />;
}
function Guide() {
  return (
    <>
      <h3>{t("Student quick guide")}</h3>
      <p>
        {t(
          "View your timetable, check in to class and request help from Student services.",
        )}
      </p>
    </>
  );
}

const actions: Record<string, string> = {
  login: "Sign-in",
  "password.changed": "Password change",
  "admin.recovered": "Administrator recovery",
  "institution.setup": "First administrator setup",
  policy: "Save policy",
  schedule: "Schedule class",
  followup: "Follow up",
  withdraw: "End enrolment",
  enrol: "Enrol student",
  import: "Import new students",
  "account.manage": "Manage account",
  "user.create": "Create account",
  "module.create": "Create module",
  "session.create": "Open session",
  "session.close": "Close session",
  "session.cancel": "Cancel class",
  checkin: "Class check-in",
  correct: "Attendance correction",
  absence: "Request an excused absence",
  "absence.review": "Review absence requests",
  identity: "Portal branding",
  brand: "Institutional identity",
  structure: "Academic structure",
  duty: "Delegated access",
  rule: "Attendance rules",
  sync: "Bulk enrolment",
  "sync.undo": "Undo enrolment batch",
  "correct.batch": "Bulk corrections",
  announce: "Module announcement",
  read: "Mark as read",
  request: "Student services",
  resolve: "Send update",
  register: "Manual register",
  purge: "Remove expired notices",
  signoutOthers: "Sign out everywhere else",
  export: "Export report",
  "integration.review": "Review records",
};
function auditAction(code: string) {
  return Object.hasOwn(actions, code) ? t(actions[code]) : code;
}
const fields: Record<string, string> = {
  previous: "Previous",
  batch: "Record ID",
  operation: "Action",
  scope: "Report",
  term: "Academic term",
  id: "Record ID",
  module: "Module",
  session: "Session",
  user: "User",
  student: "Student",
  students: "Students",
  staff: "Staff",
  target: "Target",
  reason: "Reason",
  parallelReason: "Reason for parallel class",
  role: "Role",
  operatorRecovery: "Operator recovery",
  status: "Status",
  kind: "Activity",
  duty: "Responsibility",
  stage: "Case status",
  case: "Case",
  grace: "Late after",
  count: "Number of records",
  removed: "Records removed",
  report: "Report",
  format: "File format",
  request: "Request",
  state: "State",
  provider: "Connections",
  rows: "Row count",
};
function AuditDetails({ details }: { details: Row }) {
  const entries = Object.entries(details || {});
  if (!entries.length) return <>—</>;
  return (
    <details>
      <summary>{t("Audit details")}</summary>
      {entries.map(([key, value]) => {
        const label = Object.hasOwn(fields, key) ? t(fields[key]) : key;
        if (
          key === "previous" &&
          Array.isArray(value) &&
          value.length &&
          value.every((v) => v && typeof v === "object" && "id" in v)
        ) {
          return (
            <div key={key}>
              <strong>{label}</strong>
              <ul>
                {value.map((v, i) => (
                  <li key={i}>
                    {String(v.id)} · {t(String(v.status || ""))}
                    {v.stamp ? " · " + date(v.stamp) : ""}
                  </li>
                ))}
              </ul>
            </div>
          );
        }
        const raw = Array.isArray(value)
          ? value.join(", ")
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value);
        const display = [
          "scope",
          "operation",
          "state",
          "status",
          "duty",
          "stage",
          "kind",
          "report",
          "role",
        ].includes(key)
          ? t(raw)
          : typeof value === "boolean"
            ? t(value ? "Yes" : "No")
            : key === "format"
              ? raw === "roster"
                ? t("Class register")
                : raw.toUpperCase()
              : raw;
        return (
          <div key={key}>
            <strong>{label}</strong> · {display}
          </div>
        );
      })}
    </details>
  );
}

function RegisterAccountForm() {
  const [role, setRole] = useState("student");
  return (
    <Form action="user.create" submit="Create account">
      <Field label="Full name" name="name" />
      <Field
        label="University ID"
        name="identifier"
        maxLength={48}
        required={false}
      />
      <Field label="Email" type="email" name="email" />
      <label>
        {t("Role")}
        <select
          name="role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          required
        >
          {["student", "lecturer", "admin"].map((r) => (
            <option value={r} key={r}>
              {t(r)}
            </option>
          ))}
        </select>
      </label>
      <Field
        label="Initial password (12+ characters)"
        name="password"
        type="password"
        minLength={12}
        maxLength={128}
        autoComplete="new-password"
      />
      {role === "admin" && (
        <fieldset className="securityReview">
          <legend>{t("Administrator access review")}</legend>
          <p>
            {t(
              "Administrators can manage the institution and its accounts. Only grant access to an authorised administrator.",
            )}
          </p>
          <Field
            label="Current administrator password"
            name="current_admin_password"
            type="password"
            autoComplete="current-password"
          />
          <Field
            label="Reason for administrator access"
            name="reason"
            maxLength={300}
          />
          <label className="check">
            <input
              type="checkbox"
              name="admin_confirmation"
              value="yes"
              required
            />
            {t("I confirm this administrator is authorised.")}
          </label>
        </fieldset>
      )}
    </Form>
  );
}
function AccountForm({ rows }: { rows: Row[] }) {
  const [operation, set] = useState("University ID");
  return (
    <Form action="account.manage" submit="Confirm and submit">
      <Select
        name="user"
        label="Account"
        list={rows.map((r) => [r.id, r.name + " · " + r.email])}
      />
      <label>
        {t("Action")}
        <select
          name="operation"
          value={operation}
          onChange={(e) => set(e.target.value)}
        >
          {[
            "University ID",
            "Suspend",
            "Reactivate",
            "Reset password",
            "Revoke sessions",
          ].map((x) => (
            <option value={x} key={x}>
              {t(x)}
            </option>
          ))}
        </select>
      </label>
      {operation === "University ID" && (
        <Field label="University ID" name="identifier" maxLength={48} />
      )}
      {operation === "Reset password" && (
        <Field
          label="Password"
          name="password"
          type="password"
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
        />
      )}
      {operation !== "University ID" && (
        <fieldset className="securityReview">
          <legend>{t("Administrator access review")}</legend>
          <Field
            label="Current administrator password"
            name="current_admin_password"
            type="password"
            autoComplete="current-password"
          />
          <Field label="Reason" name="reason" maxLength={300} />
        </fieldset>
      )}
      <p>{t("This ends all sessions for the selected account.")}</p>
    </Form>
  );
}

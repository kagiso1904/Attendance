const types = ["Lecture", "Tutorial", "Practical", "Placement"];
async function campus(
  c,
  u,
  b,
  { text, id, integer, roles, fail, one, audit, moduleAccess, key },
) {
  const org = u.institution_id,
    action = b.action;
  const choose = (value, list) => {
    if (!list.includes(value)) fail(400, "Choose a valid option");
    return value;
  };
  const log = {};
  const notify = (recipient, body) =>
    c.query("INSERT INTO notices(recipient,body) VALUES($1,$2)", [
      recipient,
      body,
    ]);
  switch (action) {
    case "identity": {
      roles(u, "admin");
      const logo = b.logo || "";
      if (
        logo &&
        (!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(logo) ||
          logo.length > 24576)
      )
        fail(400, "Use a smaller PNG crest.");
      await c.query(
        "UPDATE institutions SET emblem=CASE WHEN $1='' AND $2=false THEN emblem ELSE $1 END, portal_title=$3 WHERE id=$4",
        [logo, b.remove === "yes", text(b.title, 30), org],
      );
      break;
    }
    case "brand":
      roles(u, "admin");
      await c.query(
        "UPDATE institutions SET palette=$1,contact=$2,retention_days=$3 WHERE id=$4",
        [
          choose(b.palette, ["Forest", "Atlantic", "Merlot"]),
          text(b.contact, 180),
          integer(b.days, 7, 730),
          org,
        ],
      );
      break;
    case "structure":
    case "duty":
    case "rule":
    case "sync.review":
    case "sync":
      roles(u, "admin");
      await moduleAccess(c, u, b.module);
      log.module = b.module;
      if (action === "structure")
        await c.query(
          "UPDATE modules SET campus=$1,faculty=$2,programme=$3,cohort=$4 WHERE id=$5",
          [
            text(b.campus),
            text(b.faculty),
            text(b.programme),
            text(b.cohort),
            b.module,
          ],
        );
      if (action === "rule") {
        Object.assign(log, {
          kind: choose(b.kind, types),
          target: integer(b.target, 1, 100),
          grace: integer(b.grace, 0, 240),
        });
        await c.query(
          "INSERT INTO teaching_rules VALUES($1,$2,$3,$4) ON CONFLICT(module_id,kind) DO UPDATE SET target=excluded.target,grace=excluded.grace",
          [b.module, log.kind, log.target, log.grace],
        );
      }
      if (action === "duty") {
        await one(
          c,
          "SELECT id FROM users WHERE institution_id=$1 AND id=$2 AND role='lecturer' AND active",
          [org, id(b.staff)],
        );
        log.staff = b.staff;
        log.duty = choose(b.duty, [
          "Tutor",
          "Advisor",
          "Dean",
          "Head of department",
          "Coordinator",
          "Auditor",
          "Remove",
        ]);
        if (b.duty === "Remove")
          await c.query(
            "DELETE FROM duties WHERE module_id=$1 AND staff_id=$2",
            [b.module, b.staff],
          );
        else
          await c.query(
            "INSERT INTO duties VALUES($1,$2,$3) ON CONFLICT(module_id,staff_id) DO UPDATE SET duty=excluded.duty",
            [b.module, b.staff, b.duty],
          );
      }
      if (action === "sync" || action === "sync.review") {
        const emails = [
          ...new Set(
            text(b.emails, 20000)
              .toLowerCase()
              .split(/[\s,;]+/)
              .filter(Boolean),
          ),
        ];
        if (emails.length > 500) fail(400, "Maximum 500 accounts per sync");
        await c.query("SELECT id FROM modules WHERE id=$1 FOR UPDATE", [
          b.module,
        ]);
        const students = (
          await c.query(
            "SELECT u.id,e.joined_at::text joined,e.withdrawn_at::text withdrawn_at,e.student_id FROM users u LEFT JOIN enrolments e ON e.student_id=u.id AND e.module_id=$3 WHERE u.institution_id=$1 AND u.email=ANY($2::text[]) AND u.role='student' AND u.active ORDER BY u.id FOR SHARE OF u",
            [org, emails, b.module],
          )
        ).rows;
        const added = students.filter((r) => !r.student_id).length;
        const restored = students.filter((r) => r.withdrawn_at).length;
        const stamp = require("./security").digest(
          JSON.stringify([b.module, students]),
        );
        if (action === "sync.review")
          return {
            added,
            restored,
            unchanged: students.length - added - restored,
            missing: emails.length - students.length,
            stamp,
          };
        if (stamp !== b.stamp) fail(409, "Review the changes again.");
        if (students.length !== emails.length)
          fail(
            400,
            "All addresses must belong to active students. No changes saved.",
          );
        await c.query(
          "INSERT INTO enrolments(module_id,student_id) SELECT $1,unnest($2::uuid[]) ON CONFLICT(module_id,student_id) DO UPDATE SET joined_at=now(),withdrawn_at=NULL WHERE enrolments.withdrawn_at IS NOT NULL",
          [b.module, students.map((x) => x.id)],
        );
        log.count = emails.length;
        log.changed = students
          .filter((r) => !r.student_id || r.withdrawn_at)
          .map((r) => ({
            id: r.id,
            joined: r.joined,
            withdrawn: r.withdrawn_at,
          }));
        log.at = (await c.query("SELECT now()::text AS stamp")).rows[0].stamp;
      }
      break;
    case "announce": {
      roles(u, "admin", "lecturer");
      const m = await moduleAccess(c, u, b.module);
      await c.query(
        "INSERT INTO notices(recipient,body,priority) SELECT student_id,$1,$2 FROM enrolments WHERE module_id=$3 AND withdrawn_at IS NULL",
        [
          m.code + " · " + text(b.body, 400),
          choose(b.priority, ["Normal", "Important"]),
          m.id,
        ],
      );
      log.module = m.id;
      break;
    }
    case "read":
      await c.query(
        "UPDATE notices SET seen=true WHERE recipient=$1 AND id=$2",
        [u.id, id(b.notice)],
      );
      return { ok: true };
    case "request": {
      roles(u, "student");
      const kind = choose(b.category, [
        "Attendance dispute",
        "Academic advice",
        "Transport",
        "Connectivity",
        "Accessibility",
        "Personal support",
        "Data access",
        "Data correction",
        "Deletion request",
      ]);
      let module = null,
        session = null;
      if (kind === "Attendance dispute") {
        session = id(b.session);
        module = (
          await one(
            c,
            "SELECT s.module_id FROM roster_members r JOIN class_sessions s ON s.id=r.session_id JOIN modules m ON m.id=s.module_id WHERE r.student_id=$1 AND s.id=$2 AND m.institution_id=$3",
            [u.id, session, org],
          )
        ).module_id;
      } else if (
        !["Data access", "Data correction", "Deletion request"].includes(kind)
      ) {
        module = id(b.module);
        await one(
          c,
          "SELECT 1 FROM enrolments e JOIN modules m ON m.id=e.module_id WHERE e.student_id=$1 AND e.module_id=$2 AND m.institution_id=$3 AND e.withdrawn_at IS NULL",
          [u.id, module, org],
        );
      }
      log.case = (
        await one(
          c,
          "INSERT INTO student_cases(institution_id,student_id,module_id,session_id,category,detail) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
          [org, u.id, module, session, kind, text(b.detail, 500)],
        )
      ).id;
      await c.query(
        "INSERT INTO notices(recipient,body) SELECT id,'A new student request needs review.' FROM users WHERE institution_id=$1 AND role='admin' AND active",
        [org],
      );
      break;
    }
    case "resolve": {
      roles(u, "admin", "lecturer");
      const ticket = await one(
        c,
        `SELECT k.* FROM student_cases k WHERE k.id=$1 AND k.institution_id=$2 AND ($3='admin' OR EXISTS(SELECT 1 FROM modules m WHERE m.id=k.module_id AND m.lecturer_id=$4 AND k.category='Attendance dispute') OR EXISTS(SELECT 1 FROM duties d WHERE d.staff_id=$4 AND d.module_id=k.module_id AND d.duty='Advisor' AND k.owner_id=$4)) FOR UPDATE`,
        [id(b.ticket), org, u.role, u.id],
      );
      let owner = ticket.owner_id || u.id;
      if (b.owner) {
        roles(u, "admin");
        await one(
          c,
          "SELECT 1 FROM duties d JOIN users s ON s.id=d.staff_id WHERE d.module_id=$1 AND d.staff_id=$2 AND d.duty='Advisor' AND s.institution_id=$3 AND s.active",
          [ticket.module_id, id(b.owner), org],
        );
        owner = b.owner;
      }
      if (
        ticket.category === "Personal support" &&
        u.role === "admin" &&
        (!b.owner || b.stage !== "Reviewing")
      )
        fail(403, "Assign an adviser first.");
      log.case = ticket.id;
      log.stage = choose(b.stage, [
        "Reviewing",
        "Contacted",
        "Support plan",
        "Closed",
      ]);
      await c.query(
        "UPDATE student_cases SET owner_id=$1,stage=$2,reply=$3,due=$4,updated_at=now() WHERE id=$5",
        [owner, log.stage, text(b.reply, 500), b.due || null, ticket.id],
      );
      await notify(
        ticket.student_id,
        "Your request is now " +
          log.stage.toLowerCase() +
          ". View the response in Student services.",
      );
      if (owner !== u.id)
        await notify(
          owner,
          "A case has been assigned to you in Student services.",
        );
      break;
    }
    case "session.cancel": {
      roles(u, "admin", "lecturer");
      const s = await one(
        c,
        `UPDATE class_sessions s SET cancelled=true,closed_at=coalesce(closed_at,now()) FROM modules m WHERE s.id=$1 AND s.module_id=m.id AND m.institution_id=$2 AND ($3='admin' OR m.lecturer_id=$4) AND NOT s.cancelled RETURNING s.id,m.code,s.label`,
        [id(b.session), org, u.role, u.id],
      );
      log.session = s.id;
      log.reason = text(b.reason, 300);
      await c.query(
        "INSERT INTO notices(recipient,body) SELECT student_id,$1 FROM roster_members WHERE session_id=$2",
        [
          s.code +
            " · " +
            s.label +
            " was cancelled. It is excluded from attendance.",
          s.id,
        ],
      );
      break;
    }
    case "sync.undo": {
      roles(u, "admin");
      const batch = await one(
        c,
        `SELECT id,details FROM audit_logs WHERE institution_id=$1 AND action='sync'
        AND id=$2 AND created_at>now()-interval '24 hours'`,
        [org, text(b.batch, 20)],
      );
      const module = batch.details.module;
      const changed = batch.details.changed;
      if (!changed?.length) fail(409, "Review the changes again.");
      await one(
        c,
        "SELECT id FROM modules WHERE id=$1 AND institution_id=$2 FOR UPDATE",
        [module, org],
      );
      // Restore prior withdrawals exactly. New members are withdrawn, never deleted.
      const result = await c.query(
        `WITH prior AS (
        SELECT * FROM jsonb_to_recordset($1::jsonb) AS p(id uuid,joined timestamptz,withdrawn timestamptz))
        UPDATE enrolments e SET withdrawn_at=coalesce(p.withdrawn,now()),
        joined_at=CASE WHEN p.withdrawn IS NULL THEN e.joined_at ELSE p.joined END
        FROM prior p WHERE e.module_id=$2 AND e.student_id=p.id AND e.withdrawn_at IS NULL
        AND e.joined_at=$3::timestamptz
        AND NOT EXISTS(SELECT 1 FROM class_sessions s WHERE s.module_id=e.module_id AND s.starts_at>=e.joined_at)`,
        [JSON.stringify(changed), module, batch.details.at],
      );
      if (result.rowCount !== changed.length)
        fail(409, "Review the changes again.");
      Object.assign(log, { module, count: result.rowCount, batch: batch.id });
      break;
    }
    case "register": {
      roles(u, "admin", "lecturer");
      const session = id(b.session);
      const a = await one(
        c,
        "SELECT s.* FROM class_sessions s JOIN modules m ON m.id=s.module_id WHERE s.id=$1 AND m.institution_id=$2 AND ($3='admin' OR m.lecturer_id=$4) FOR SHARE OF s",
        [session, org, u.role, u.id],
      );
      if (a.cancelled) fail(409, "Cancelled class");
      if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 500)
        fail(400, "Select 1–500 students");
      const ids = b.ids.map(id);
      const saved = await c.query(
        "INSERT INTO attendance(session_id,student_id,status) SELECT session_id,student_id,'present' FROM roster_members WHERE session_id=$1 AND student_id=ANY($2::uuid[]) ON CONFLICT DO NOTHING RETURNING student_id",
        [session, ids],
      );
      if (saved.rows.length !== ids.length)
        fail(
          409,
          "Roster or marks changed. Review the register before retrying. No changes made.",
        );
      log.session = session;
      log.students = ids;
      log.reason = text(b.reason, 200);
      break;
    }
    case "purge":
      roles(u, "admin");
      log.removed = (
        await c.query(
          "DELETE FROM notices n USING users u,institutions i WHERE n.recipient=u.id AND u.institution_id=i.id AND i.id=$1 AND n.seen AND n.created_at<now()-i.retention_days*interval '1 day'",
          [org],
        )
      ).rowCount;
      break;
    case "signoutOthers":
      await c.query(
        "DELETE FROM auth_sessions WHERE user_id=$1 AND token_hash<>$2",
        [u.id, key],
      );
      break;
    case "export":
      log.format = choose(b.format, [
        "csv",
        "pdf",
        "xlsx",
        "roster",
        "calendar",
      ]);
      log.report = text(b.report, 80);
      if (b.scope) {
        log.scope = choose(b.scope, [
          "All",
          "Selected",
          "Filtered rows",
          "Current batch",
          "Full report",
        ]);
        log.count = integer(b.count, 1, 10000000);
        log.term = String(b.term || "").slice(0, 60);
      }
      break;
    default:
      fail(400, "Unknown operation");
  }
  await audit(c, u, action, log);
  return { ok: true };
}
module.exports = { campus, types };

async function insights(c, u, b) {
  const query = async (sql, ...args) => (await c.query(sql, args)).rows;
  const org = u.institution_id,
    term = String(b.term || "").slice(0, 60);
  const [brand] = await query(
    "SELECT palette,contact,retention_days,portal_title,emblem FROM institutions WHERE id=$1",
    org,
  );
  const offset = (n) => Math.min(100000, Math.max(0, parseInt(n) || 0)) * 25;
  const inbox = await query(
    "SELECT *,count(*) FILTER(WHERE NOT seen) OVER()::int unread FROM notices WHERE recipient=$1 ORDER BY seen,created_at DESC,id LIMIT 26 OFFSET $2",
    u.id,
    offset(b.inbox),
  );
  const cases = await query(
    `SELECT count(*) FILTER(WHERE k.stage!='Closed') OVER()::int open_count,
      count(*) FILTER(WHERE k.stage!='Closed' AND k.due<(now() AT TIME ZONE 'Africa/Johannesburg')::date) OVER()::int overdue_count,
      k.*,s.name student,m.code,o.name owner,a.label FROM student_cases k JOIN users s ON s.id=k.student_id LEFT JOIN modules m ON m.id=k.module_id LEFT JOIN users o ON o.id=k.owner_id LEFT JOIN class_sessions a ON a.id=k.session_id WHERE k.institution_id=$1 AND ($2='admin' OR k.student_id=$3 OR (k.category='Attendance dispute' AND m.lecturer_id=$3) OR (k.owner_id=$3 AND EXISTS(SELECT 1 FROM duties d WHERE d.module_id=k.module_id AND d.staff_id=$3 AND d.duty='Advisor'))) AND ($4='' OR m.term=$4 OR k.module_id IS NULL) ORDER BY k.stage='Closed',k.due NULLS LAST,k.updated_at DESC,k.id LIMIT 26 OFFSET $5`,
    org,
    u.role,
    u.id,
    term,
    offset(b.cases),
  );
  // Administrative triage receives routing metadata only for personal support.
  if (u.role === "admin")
    for (const item of cases) {
      if (item.category === "Personal support") {
        item.detail = "";
        item.reply = "";
        item.student = "";
        item.student_id = null;
      }
    }
  const duties =
    u.role === "student"
      ? []
      : await query(
          "SELECT d.*,m.code,s.name FROM duties d JOIN modules m ON m.id=d.module_id JOIN users s ON s.id=d.staff_id WHERE m.institution_id=$1 AND ($2='admin' OR d.staff_id=$3)",
          org,
          u.role,
          u.id,
        );
  const rules = await query(
    `SELECT r.*,m.code FROM teaching_rules r JOIN modules m ON m.id=r.module_id WHERE m.institution_id=$1 AND ($2='admin' OR m.lecturer_id=$3 OR EXISTS(SELECT 1 FROM enrolments e WHERE e.module_id=m.id AND e.student_id=$3) OR EXISTS(SELECT 1 FROM duties d WHERE d.module_id=m.id AND d.staff_id=$3 AND d.duty='Tutor')) ORDER BY m.code,r.kind`,
    org,
    u.role,
    u.id,
  );
  const executive =
    u.role === "student"
      ? []
      : await query(
          `SELECT m.campus,m.faculty,m.department,m.programme,m.cohort,m.term,m.code,count(distinct r.student_id)::int students,count(*) FILTER(WHERE r.status IN ('present','late'))::int hits,count(*) FILTER(WHERE r.status!='excused')::int total FROM class_results r JOIN modules m ON m.id=r.module_id WHERE r.finished AND m.institution_id=$1 AND ($2='admin' OR EXISTS(SELECT 1 FROM duties d WHERE d.module_id=m.id AND d.staff_id=$3 AND d.duty IN ('Dean','Head of department','Coordinator','Auditor'))) AND ($4='' OR m.term=$4) GROUP BY m.id HAVING count(distinct r.student_id)>=5 ORDER BY m.campus,m.code`,
          org,
          u.role,
          u.id,
          term,
        );
  const policies =
    u.role === "admin"
      ? await query(
          `SELECT a.created_at,a.details->>'kind' kind,a.details->>'target' target,
    a.details->>'grace' grace,m.code,m.term FROM audit_logs a LEFT JOIN modules m ON m.id::text=a.details->>'module'
    AND m.institution_id=a.institution_id WHERE a.action IN ('policy','rule') AND a.institution_id=$1
    AND ($2='' OR m.term=$2 OR a.action='policy') ORDER BY a.id DESC LIMIT 26 OFFSET $3`,
          org,
          term,
          offset(b.policies),
        )
      : [];
  const retention =
    u.role === "admin"
      ? (
          await query(
            `SELECT count(*)::int total,
    count(*) FILTER(WHERE n.seen AND n.created_at<now()-$2*interval '1 day')::int expired
    FROM notices n JOIN users u ON u.id=n.recipient WHERE u.institution_id=$1`,
            org,
            brand.retention_days,
          )
        )[0]
      : null;
  const [sessions] = await query(
    "SELECT count(*)::int active FROM auth_sessions WHERE user_id=$1 AND expires_at>now()",
    u.id,
  );
  const tutorModules = duties
    .filter((x) => x.duty === "Tutor" && x.staff_id === u.id)
    .map((x) => ({ ...x, id: x.module_id, title: "Tutor group" }));
  const tutorSessions = tutorModules.length
    ? await query(
        "SELECT id,label FROM class_sessions WHERE module_id=ANY($1::uuid[]) AND closed_at IS NULL AND ends_at>now()",
        tutorModules.map((m) => m.id),
      )
    : [];
  return {
    policies,
    retention,
    tutorModules,
    tutorSessions,
    brand,
    inbox,
    cases,
    duties,
    rules,
    executive,
    devices: sessions.active,
  };
}
module.exports = { insights };

const page = (v) => Math.min(100000, Math.max(0, parseInt(v) || 0)) * 25;
function recovery(hits, total, target) {
  if (!total || 100 * hits >= target * total) return 0;
  return target === 100
    ? null
    : Math.ceil((target * total - 100 * hits) / (100 - target));
}
async function dashboard(c, u, b) {
  const values = [
    u.institution_id,
    u.role,
    u.id,
    String(b.term || "").slice(0, 60),
  ];
  const query = async (sql, ...extra) =>
    (await c.query(sql, [...values, ...extra])).rows;
  const scope = `WITH visible AS (SELECT m.*,l.name lecturer FROM modules m JOIN users l ON l.id=m.lecturer_id
 WHERE m.institution_id=$1 AND ($2='admin' OR m.lecturer_id=$3 OR EXISTS(SELECT 1 FROM enrolments e WHERE e.module_id=m.id AND e.student_id=$3))
 AND ($4='' OR m.term=$4)) `;
  const terms = await query(
    scope.replace("AND ($4='' OR m.term=$4)", "AND $4::text IS NOT NULL") +
      "SELECT DISTINCT term FROM visible ORDER BY term DESC",
  );
  const modules = await query(scope + "SELECT * FROM visible ORDER BY code");
  const sessions = await query(
    scope +
      `SELECT s.id,s.label,s.module_id,s.starts_at,s.ends_at,s.closed_at,s.reconstructed,s.kind,s.cancelled,m.code,(SELECT recorded_at FROM attendance WHERE session_id=s.id AND student_id=$3) receipt,
 count(r.student_id)::int enrolled,count(*) FILTER(WHERE r.status IN ('present','late'))::int attended,
 max(r.status) FILTER(WHERE r.student_id=$3) my_status,
 EXISTS(SELECT 1 FROM absence_requests a WHERE a.session_id=s.id AND a.student_id=$3) requested
 FROM visible m JOIN class_sessions s ON m.id=s.module_id LEFT JOIN class_results r ON r.session_id=s.id
 WHERE $2!='student' OR r.student_id=$3 GROUP BY s.id,m.code ORDER BY s.starts_at DESC,s.id LIMIT 26 OFFSET $5`,
    page(b.sessions),
  );
  const activity = (
    await query(
      scope +
        `SELECT count(*) FILTER(WHERE s.closed_at IS NULL AND s.ends_at>now())::int active,
 count(*) FILTER(WHERE s.reconstructed)::int legacy FROM visible m JOIN class_sessions s ON s.module_id=m.id
 WHERE $2!='student' OR EXISTS(SELECT 1 FROM roster_members r WHERE r.session_id=s.id AND r.student_id=$3)`,
    )
  )[0];
  const workload = await query(
    scope +
      `SELECT m.lecturer,count(*)::int classes FROM visible m JOIN class_sessions s ON s.module_id=m.id WHERE $2!='student' GROUP BY m.lecturer_id,m.lecturer ORDER BY classes DESC`,
  );
  const requests = await query(
    scope +
      `SELECT a.*,st.name student,m.code,s.label FROM absence_requests a JOIN class_sessions s ON s.id=a.session_id JOIN visible m ON m.id=s.module_id JOIN users st ON st.id=a.student_id WHERE $2!='student' OR a.student_id=$3 ORDER BY a.created_at DESC,a.id LIMIT 26 OFFSET $5`,
    page(b.requests),
  );
  const absenceReport = await query(
    scope +
      `SELECT st.name student,m.code,s.label,a.status,a.created_at FROM absence_requests a JOIN class_sessions s ON s.id=a.session_id JOIN visible m ON m.id=s.module_id JOIN users st ON st.id=a.student_id WHERE $2!='student' OR a.student_id=$3 ORDER BY a.created_at DESC,a.id`,
  );
  const pending = (
    await query(
      scope +
        `SELECT count(*)::int n FROM absence_requests a JOIN class_sessions s ON s.id=a.session_id JOIN visible m ON m.id=s.module_id WHERE a.status='pending' AND ($2!='student' OR a.student_id=$3)`,
    )
  )[0].n;
  const schedule = await query(
    scope +
      `SELECT t.*,m.code FROM visible m JOIN timetable t ON t.module_id=m.id WHERE t.starts_at>=now()-interval '1 day' AND t.session_id IS NULL AND ($2!='student' OR EXISTS(SELECT 1 FROM enrolments e WHERE e.module_id=m.id AND e.student_id=$3 AND withdrawn_at IS NULL)) ORDER BY t.starts_at`,
  );
  const report = await query(
    scope +
      `, history AS (SELECT r.*,s.kind,coalesce(s.required_rate,i.target) policy_target,row_number() OVER(PARTITION BY r.module_id,r.student_id,s.kind,coalesce(s.required_rate,i.target) ORDER BY r.starts_at DESC,r.session_id) seq FROM class_results r JOIN visible m ON r.module_id=m.id JOIN class_sessions s ON s.id=r.session_id JOIN institutions i ON i.id=m.institution_id WHERE r.finished AND ($2!='student' OR r.student_id=$3))
 SELECT h.module_id,h.kind,h.policy_target,h.student_id,st.name student,m.code,m.term,m.department,m.lecturer,
 count(*) FILTER(WHERE h.status IN ('present','late'))::int hits,count(*) FILTER(WHERE h.status!='excused')::int total,
 count(*) FILTER(WHERE h.status='excused')::int excused,
 string_agg(h.status,',' ORDER BY h.seq DESC) FILTER(WHERE h.seq<=12) recent,
 count(*) FILTER(WHERE h.seq<=3 AND h.status='absent')::int missed,
 count(*) FILTER(WHERE h.seq<=5 AND h.status='late')::int late,
 (count(*) FILTER(WHERE h.seq<=10 AND h.status!='excused')=10 AND
 count(*) FILTER(WHERE h.seq BETWEEN 6 AND 10 AND h.status IN ('present','late'))-count(*) FILTER(WHERE h.seq<=5 AND h.status IN ('present','late'))>=2) declining
 FROM history h JOIN users st ON st.id=h.student_id JOIN visible m ON m.id=h.module_id GROUP BY h.module_id,h.kind,h.policy_target,h.student_id,st.name,m.code,m.term,m.department,m.lecturer ORDER BY m.code,st.name`,
  );
  for (const r of report) r.needed = recovery(r.hits, r.total, r.policy_target);
  const notes =
    u.role === "student"
      ? []
      : await query(
          scope +
            `SELECT f.*,m.code,st.name student FROM followups f JOIN visible m ON m.id=f.module_id JOIN users st ON st.id=f.student_id ORDER BY f.created_at DESC`,
        );
  let users = [],
    logs = [];
  if (u.role === "admin") {
    users = (
      await c.query(
        "SELECT id,name,email,role FROM users WHERE institution_id=$1 AND (name ILIKE $2 OR email ILIKE $2) ORDER BY name,id LIMIT 26 OFFSET $3",
        [
          u.institution_id,
          "%" + String(b.search || "").slice(0, 100) + "%",
          page(b.users),
        ],
      )
    ).rows;
    logs = (
      await c.query(
        "SELECT a.action,a.created_at,a.details,u.name actor FROM audit_logs a JOIN users u ON u.id=a.actor_id WHERE a.institution_id=$1 ORDER BY a.id DESC LIMIT 26 OFFSET $2",
        [u.institution_id, page(b.logs)],
      )
    ).rows;
  }
  const trends = await query(
    scope +
      `SELECT to_char(r.starts_at AT TIME ZONE 'Africa/Johannesburg','YYYY-MM') AS month,count(*) FILTER(WHERE status IN ('present','late'))::int hits,count(*) FILTER(WHERE status!='excused')::int total FROM class_results r JOIN visible m ON r.module_id=m.id WHERE finished AND ($2!='student' OR student_id=$3) GROUP BY 1 ORDER BY 1`,
  );
  const extra = await require("./insights").insights(c, u, b);
  return {
    ...extra,
    pending,
    absenceReport,
    activity,
    workload,
    terms,
    modules,
    sessions,
    requests,
    report,
    users,
    logs,
    schedule,
    notes,
    trends,
    target: u.target,
  };
}
module.exports = { dashboard, recovery };

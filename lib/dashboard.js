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
  // The same tenant, module, term and student constraints apply to every page.
  async function results(view) {
    const sql =
      scope +
      `, history AS (SELECT r.*,s.kind,coalesce(s.required_rate,i.target) policy_target,row_number() OVER(PARTITION BY r.module_id,r.student_id,s.kind,coalesce(s.required_rate,i.target) ORDER BY r.starts_at DESC,r.session_id) seq FROM class_results r JOIN visible m ON r.module_id=m.id JOIN class_sessions s ON s.id=r.session_id JOIN institutions i ON i.id=m.institution_id WHERE r.finished AND ($2!='student' OR r.student_id=$3))
 , details AS (SELECT h.module_id,h.kind,h.policy_target,h.student_id,st.name student,st.campus_id,m.code,m.term,m.department,m.lecturer,
 count(*) FILTER(WHERE h.status IN ('present','late'))::int hits,count(*) FILTER(WHERE h.status!='excused')::int total,
 count(*) FILTER(WHERE h.status='excused')::int excused,
 string_agg(h.status,',' ORDER BY h.seq DESC) FILTER(WHERE h.seq<=12) recent,
 count(*) FILTER(WHERE h.seq<=3 AND h.status='absent')::int missed,
 count(*) FILTER(WHERE h.seq<=5 AND h.status='late')::int late,
 (count(*) FILTER(WHERE h.seq<=10 AND h.status!='excused')=10 AND
 count(*) FILTER(WHERE h.seq BETWEEN 6 AND 10 AND h.status IN ('present','late'))-count(*) FILTER(WHERE h.seq<=5 AND h.status IN ('present','late'))>=2) declining
 FROM history h JOIN users st ON st.id=h.student_id JOIN visible m ON m.id=h.module_id GROUP BY h.module_id,h.kind,h.policy_target,h.student_id,st.name,st.campus_id,m.code,m.term,m.department,m.lecturer), scored AS (
      SELECT *, (hits*100 < total*policy_target OR missed>=3 OR late>=3 OR declining) AS alert FROM details
    ) `;
    const position = page(b.position);
    if (b.bulk && position >= 2500000)
      throw Object.assign(Error("Invalid field"), { status: 400 });
    if (view === "Student" || view === "Individual" || view === "Support") {
      const grouped = view === "Student";
      const at = new Date(b.asOf || Date.now());
      if (!Number.isFinite(at.valueOf()))
        throw Object.assign(Error("Invalid field"), { status: 400 });
      const asOf = at.toISOString();
      const rows = await query(
        sql.replace(
          "WHERE r.finished",
          "WHERE NOT s.cancelled AND least(s.closed_at,s.ends_at)<=$6::timestamptz",
        ) +
          (grouped
            ? "SELECT student_id,student,campus_id,sum(hits)::int hits,sum(total)::int total,sum(excused)::int excused FROM scored GROUP BY student_id,student,campus_id ORDER BY student,student_id"
            : "SELECT * FROM scored " +
              (view === "Support" ? "WHERE alert " : "") +
              "ORDER BY student,student_id,code,module_id,kind,policy_target") +
          " LIMIT " +
          limit +
          " OFFSET $5",
        position,
        asOf,
      );
      for (const r of rows)
        if (!grouped) r.needed = recovery(r.hits, r.total, r.policy_target);
      return { report: rows };
    }
    if (u.role === "student")
      return {
        report: await query(
          sql + "SELECT * FROM scored ORDER BY code,kind,policy_target",
        ),
      };
    const summary = await query(
      sql +
        `SELECT module_id,code,term,department,lecturer,
      sum(hits)::int hits,sum(total)::int total,sum(excused)::int excused,
      count(*) FILTER(WHERE alert)::int alerts, count(*)::int records,
      json_agg(sc ORDER BY student,student_id,kind,policy_target) FILTER(WHERE n<=12) sample
      FROM (SELECT *,row_number() OVER(ORDER BY code,module_id,student,student_id,kind,policy_target) n FROM scored) sc
      GROUP BY module_id,code,term,department,lecturer ORDER BY code,module_id`,
    );
    const report = summary.flatMap((r) => r.sample || []);
    for (const row of summary) delete row.sample;
    return { report, summary };
  }
  const limit = b.action === "report.page" && b.bulk === true ? 251 : 26;
  const noteSql =
    scope +
    "SELECT f.*,m.code,st.name student FROM followups f JOIN visible m ON m.id=f.module_id JOIN users st ON st.id=f.student_id ORDER BY f.created_at DESC,f.id LIMIT " +
    limit +
    " OFFSET $5";
  const absenceSql =
    scope +
    "SELECT st.name student,m.code,s.label,a.status,a.created_at FROM absence_requests a JOIN class_sessions s ON s.id=a.session_id JOIN visible m ON m.id=s.module_id JOIN users st ON st.id=a.student_id WHERE $2!='student' OR a.student_id=$3 ORDER BY a.created_at DESC,a.id LIMIT " +
    limit +
    " OFFSET $5";
  if (b.action === "report.page") {
    if (b.view === "Absences")
      return { absenceReport: await query(absenceSql, page(b.position)) };
    if (b.view === "Interventions" && u.role !== "student")
      return { notes: await query(noteSql, page(b.position)) };
    if (["Individual", "Student", "Support"].includes(b.view))
      return results(b.view);
    return { report: [] };
  }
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
        `SELECT count(*) FILTER(WHERE s.closed_at IS NULL AND s.ends_at>now() AND NOT s.cancelled)::int active,
 count(*) FILTER(WHERE s.reconstructed)::int legacy FROM visible m JOIN class_sessions s ON s.module_id=m.id
 WHERE $2!='student' OR EXISTS(SELECT 1 FROM roster_members r WHERE r.session_id=s.id AND r.student_id=$3)`,
    )
  )[0];
  const workload = await query(
    scope +
      `SELECT m.lecturer,count(*)::int classes FROM visible m JOIN class_sessions s ON s.module_id=m.id WHERE $2!='student' AND NOT s.cancelled GROUP BY m.lecturer_id,m.lecturer ORDER BY classes DESC`,
  );
  const requests = await query(
    scope +
      `SELECT a.*,st.name student,m.code,s.label FROM absence_requests a JOIN class_sessions s ON s.id=a.session_id JOIN visible m ON m.id=s.module_id JOIN users st ON st.id=a.student_id WHERE $2!='student' OR a.student_id=$3 ORDER BY a.created_at DESC,a.id LIMIT 26 OFFSET $5`,
    page(b.requests),
  );
  const absenceReport = await query(absenceSql, 0);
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
  const { report, summary } = await results("Overview");
  for (const r of report) r.needed = recovery(r.hits, r.total, r.policy_target);
  const notes = u.role === "student" ? [] : await query(noteSql, 0);
  let users = [],
    logs = [];
  if (u.role === "admin") {
    users = (
      await c.query(
        "SELECT id,name,email,role,campus_id,active FROM users WHERE institution_id=$1 AND (name ILIKE $2 OR email ILIKE $2 OR campus_id ILIKE $2) ORDER BY name,id LIMIT 26 OFFSET $3",
        [
          u.institution_id,
          "%" + String(b.search || "").slice(0, 100) + "%",
          page(b.users),
        ],
      )
    ).rows;
    logs = (
      await c.query(
        "SELECT a.id,a.action,a.created_at,a.details-'changed'-'at' AS details,u.name actor,           a.action='sync' AND a.created_at>now()-interval '24 hours' AND jsonb_array_length(a.details->'changed')>0           AND NOT EXISTS(SELECT 1 FROM audit_logs undo WHERE undo.institution_id=a.institution_id AND undo.action='sync.undo' AND undo.details->>'batch'=a.id::text) AS reversible FROM audit_logs a JOIN users u ON u.id=a.actor_id WHERE a.institution_id=$1 ORDER BY a.id DESC LIMIT 26 OFFSET $2",
        [u.institution_id, page(b.logs)],
      )
    ).rows;
  }
  const trends = await query(
    scope +
      `SELECT to_char(r.starts_at AT TIME ZONE 'Africa/Johannesburg','YYYY-MM') AS month,count(*) FILTER(WHERE status IN ('present','late'))::int hits,count(*) FILTER(WHERE status!='excused')::int total FROM class_results r JOIN visible m ON r.module_id=m.id WHERE finished AND ($2!='student' OR student_id=$3) GROUP BY 1 ORDER BY 1`,
  );
  const outcomes =
    u.role === "student"
      ? []
      : await query(
          scope +
            `,
    latest AS (SELECT DISTINCT ON(f.module_id,f.student_id) f.module_id,f.student_id,f.state,f.due FROM followups f JOIN visible m ON m.id=f.module_id
      ORDER BY f.module_id,f.student_id,f.created_at DESC,f.id DESC)
    SELECT m.code,m.term,count(*) FILTER(WHERE state='Open')::int ongoing,
      count(*) FILTER(WHERE state='Resolved')::int resolved,
      count(*) FILTER(WHERE state='Open' AND due<(now() AT TIME ZONE 'Africa/Johannesburg')::date)::int overdue
      FROM latest l JOIN visible m ON m.id=l.module_id GROUP BY m.id,m.code,m.term ORDER BY m.code,m.term`,
        );
  const placements = await query(
    scope +
      `SELECT m.code,m.term,
    count(*)::int classes,round(sum(extract(epoch FROM (least(s.closed_at,s.ends_at)-s.starts_at)))/3600,2) hours
    FROM visible m JOIN class_sessions s ON s.module_id=m.id WHERE s.kind='Placement' AND NOT s.cancelled
    AND least(s.closed_at,s.ends_at)<=now() AND ($2!='student' OR EXISTS(
      SELECT 1 FROM attendance a WHERE a.session_id=s.id AND a.student_id=$3 AND a.status IN ('present','late')))
    GROUP BY m.id,m.code,m.term ORDER BY m.code,m.term`,
  );
  // Off unless this institution has authorised human review of timetable conflicts.
  // Both sessions must be within the caller's normal scope. Never change a mark.
  const overlaps =
    u.role !== "student" &&
    process.env.EDUTEND_OVERLAP_REVIEW_ORG === u.institution_id &&
    process.env.EDUTEND_OVERLAP_REVIEW === "approved"
      ? await query(
          scope +
            `, marked AS (
        SELECT s.id,a.student_id,s.starts_at,least(s.closed_at,s.ends_at) ends_at,m.code
        FROM attendance a JOIN class_sessions s ON s.id=a.session_id JOIN visible m ON m.id=s.module_id
        WHERE a.status IN ('present','late') AND NOT s.cancelled AND least(s.closed_at,s.ends_at)<=now()
      ) SELECT st.name student,st.campus_id,a.code first_code,b.code second_code,a.starts_at,b.starts_at second_start
        FROM marked a JOIN marked b ON a.student_id=b.student_id AND (a.starts_at,a.id)<(b.starts_at,b.id)
        AND b.starts_at<a.ends_at JOIN users st ON st.id=a.student_id
        ORDER BY a.starts_at DESC,a.id,b.id,st.id LIMIT 26 OFFSET $5`,
          page(b.overlaps),
        )
      : undefined;
  const extra = await require("./insights").insights(c, u, b);
  return {
    ...extra,
    outcomes,
    placements,
    overlaps,
    parallelSessions: require("./provisioning").parallelSessionsApproved(u),
    pending,
    absenceReport,
    activity,
    workload,
    terms,
    modules,
    sessions,
    requests,
    report,
    summary,
    users,
    logs,
    schedule,
    notes,
    trends,
    target: u.target,
  };
}
module.exports = { dashboard, recovery };

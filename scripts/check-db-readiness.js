// Production builds only inspect schema/capabilities. They never create test
// accounts, migrate, purge, or write attendance. Institution-approved migration
// and verification remain separate operator actions.
const { db } = require("../lib/db");
const required = {
  institutions: ["SELECT", "INSERT", "UPDATE"],
  users: ["SELECT", "INSERT", "UPDATE"],
  modules: ["SELECT", "INSERT", "UPDATE"],
  enrolments: ["SELECT", "INSERT", "UPDATE"],
  class_sessions: ["SELECT", "INSERT", "UPDATE"],
  attendance: ["SELECT", "INSERT", "UPDATE"],
  absence_requests: ["SELECT", "INSERT", "UPDATE"],
  audit_logs: ["SELECT", "INSERT"],
  auth_sessions: ["SELECT", "INSERT", "DELETE"],
  login_limits: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  roster_members: ["SELECT"],
  timetable: ["SELECT", "INSERT", "UPDATE"],
  followups: ["SELECT", "INSERT"],
  teaching_rules: ["SELECT", "INSERT", "UPDATE"],
  duties: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  notices: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  student_cases: ["SELECT", "INSERT", "UPDATE"],
  revisions: ["SELECT"],
  class_results: ["SELECT"],
};
async function check(c) {
  const revision = await c.query(
    "SELECT version FROM public.revisions WHERE version=6",
  );
  if (!revision.rowCount) throw Error("EdUTEND schema revision 6 required");
  for (const [table, permissions] of Object.entries(required)) {
    for (const permission of permissions) {
      const r = (
        await c.query(
          "SELECT has_table_privilege(current_user,$1,$2) AS allowed",
          ["public." + table, permission],
        )
      ).rows[0];
      if (!r?.allowed)
        throw Error(
          "Required EdUTEND table capability is unavailable: " +
            table +
            " " +
            permission,
        );
    }
  }
  return { revision: 6, tables: Object.keys(required).length };
}
async function main() {
  const pool = db();
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN READ ONLY");
    const result = await check(client);
    await client.query("ROLLBACK");
    console.log(
      "EdUTEND read-only database readiness verified, schema revision " +
        result.revision,
    );
  } catch (e) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("EdUTEND database readiness failed:", e.code || e.message);
    process.exitCode = 1;
  } finally {
    client?.release();
    await pool.end();
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error("EdUTEND readiness unavailable", e.code || e.name);
    process.exitCode = 1;
  });
module.exports = { check };

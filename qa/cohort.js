// Isolated SQL throughput fixture. This does not simulate concurrent HTTP clients.
const { PGlite } = require("@electric-sql/pglite");
const assert = require("node:assert/strict");
(async () => {
  const c = new PGlite();
  try {
    await c.exec(require("node:fs").readFileSync("db/schema.sql", "utf8"));
    await c.exec(`
INSERT INTO institutions(name) VALUES('Benchmark');
INSERT INTO users(institution_id,name,email,role,password_hash) SELECT id,'Tutor','tutor@example.invalid','lecturer','disabled' FROM institutions;
INSERT INTO modules(institution_id,code,title,department,term,lecturer_id) SELECT institution_id,'BENCH','Test','Test','Term',id FROM users;
INSERT INTO users(institution_id,name,email,role,password_hash) SELECT id,'Student '||n,n||'@example.invalid','student','disabled' FROM institutions,generate_series(1,5000) n;
INSERT INTO enrolments(module_id,student_id) SELECT m.id,u.id FROM modules m, users u WHERE u.role='student';
`);
    const start = performance.now();
    await c.exec(`INSERT INTO class_sessions(module_id,label,ends_at,late_after,secret) SELECT id,'Bench',now(),now(),'unused' FROM modules;
INSERT INTO attendance(session_id,student_id,status) SELECT session_id,student_id,'present' FROM roster_members`);
    const finish = performance.now();
    const { rows } = await c.query(
      "SELECT count(*)::int n FROM class_results WHERE finished AND status='present'",
    );
    assert.equal(rows[0].n, 5000);
    console.log(
      "5000 roster members and marks in " +
        Math.round(finish - start) +
        " ms. Aggregate in " +
        Math.round(performance.now() - finish) +
        " ms.",
    );
  } finally {
    await c.close();
  }
})().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});

// Exercise recovery with a synthetic database only. No production connection.
const { PGlite } = require("@electric-sql/pglite");
const assert = require("node:assert/strict");
const fs = require("node:fs");
async function drill() {
  const source = new PGlite();
  let snapshot;
  try {
    await source.exec(fs.readFileSync("db/schema.sql", "utf8"));
    await source.exec(`
    INSERT INTO institutions(name) VALUES('Recovery check');
    INSERT INTO users(institution_id,name,email,role,password_hash)
      SELECT id,'Instructor','staff@example.invalid','lecturer','disabled' FROM institutions;
    INSERT INTO modules(institution_id,code,title,department,term,lecturer_id)
      SELECT institution_id,'Q1','Course','Unit','T1',id FROM users;
    INSERT INTO users(institution_id,name,email,role,password_hash)
      SELECT id,'Learner','student@example.invalid','student','disabled' FROM institutions;
    INSERT INTO enrolments SELECT m.id,u.id,now(),NULL FROM modules m,users u WHERE role='student';
    INSERT INTO class_sessions(module_id,label,ends_at,late_after,secret,kind)
      SELECT id,'Class',now(),now(),'unused','Lecture' FROM modules;
    INSERT INTO attendance(session_id,student_id,status) SELECT session_id,student_id,'present' FROM roster_members;
   `);
    snapshot = await source.dumpDataDir();
  } finally {
    await source.close();
  }
  const restored = new PGlite({ loadDataDir: snapshot });
  try {
    const {
      rows: [student],
    } = await restored.query("SELECT * FROM users WHERE role='student'");
    const state = await require("../lib/dashboard").dashboard(
      restored,
      student,
      {},
    );
    assert.equal(state.report[0].hits, 1);
    assert.equal(state.sessions[0].my_status, "present");
    assert.equal(state.users.length, 0);
    assert.equal(state.logs.length, 0);
    assert.equal(
      (await restored.query("SELECT count(*) AS total FROM enrolments")).rows[0]
        .total,
      1,
    );
    console.log(
      "Isolated restore passed for roster, enrolment, marks and student access",
    );
  } finally {
    await restored.close();
  }
}
drill().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

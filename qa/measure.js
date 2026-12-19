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

const user=(await c.query("select * from users where role='lecturer'")).rows[0]
for (const kind of ["Lecture","Tutorial","Practical"]){
await c.query("INSERT INTO class_sessions(module_id,label,ends_at,late_after,secret,kind) SELECT id,$1,now(),now(),'unused',$1 FROM modules",[kind])
const t=Date.now(),result=await require("../lib/dashboard").dashboard(c,user,{})
const size=Buffer.byteLength(JSON.stringify(result));
const records=5000*(1+["Lecture","Tutorial","Practical"].indexOf(kind));
assert.equal(result.summary[0].records,records);
assert.equal(result.summary[0].alerts,records);
assert.ok(size<200000);
console.log({records,size,ms:Date.now()-t});
const page=(view,position,bulk=false)=>require("../lib/dashboard").dashboard(c,user,{action:"report.page",view,position,bulk});
assert.equal((await page("Individual",records/25-1)).report.length,25);
assert.equal((await page("Support",0,true)).report.length,251);
assert.equal((await page("Student",200)).report.length,0);
}
}finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

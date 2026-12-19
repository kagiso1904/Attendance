// Local-only. Spins up and removes an isolated PostgreSQL cluster and loopback HTTP server.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { Pool } = require("pg");
const sec = require("../lib/security");
const dir = fs.mkdtempSync("/tmp/edutend-burst-");
const pg = (bin, ...args) =>
  execFileSync(path.join(process.env.PG_BIN, bin), args, { stdio: "inherit" });
const n = 5000;
async function main() {
  const dbdir = dir + "/db";
  let started = false,
    server,
    pool;
  try {
    const password = sec.random();
    fs.writeFileSync(dir + "/pw", password + "\n", { mode: 0o600 });
    pg(
      "initdb",
      "-D",
      dbdir,
      "-U",
      "qa",
      "--no-locale",
      "-E",
      "UTF8",
      "-A",
      "scram-sha-256",
      "--pwfile=" + dir + "/pw",
    );
    pg(
      "pg_ctl",
      "-D",
      dbdir,
      "-o",
      "-h 127.0.0.1 -k '' -p 5497",
      "-l",
      dir + "/log",
      "-w",
      "start",
    );
    started = true;
    pool = new Pool({
      host: "127.0.0.1",
      password,
      port: 5497,
      user: "qa",
      database: "postgres",
      max: 3,
      connectionTimeoutMillis: 5000,
      statement_timeout: 8000,
    });
    const db = require("../lib/db");
    db.db = () => pool;
    db.tx = async (fn) => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const r = await fn(c);
        await c.query("COMMIT");
        return r;
      } catch (err) {
        await c.query("ROLLBACK");
        throw err;
      } finally {
        c.release();
      }
    };
    const api = require("../api");
    await pool.query(fs.readFileSync("db/schema.sql", "utf8"));
    await pool.query(`INSERT INTO institutions(name) VALUES('Test');
 INSERT INTO users(institution_id,email,name,role,password_hash) SELECT id,'qa@example.invalid','Teacher','lecturer','unused' FROM institutions;
 INSERT INTO modules(institution_id,code,title,term,department,lecturer_id) SELECT institution_id,'QA','Lab','1','QA',id FROM users;
 INSERT INTO users(institution_id,email,name,role,password_hash) SELECT id, n||'@example.invalid','Test','student','unused' FROM institutions,generate_series(1,${n}) n;
 UPDATE users SET must_change=false; INSERT INTO enrolments(module_id,student_id) SELECT m.id,u.id FROM users u,modules m WHERE u.role='student';
 INSERT INTO class_sessions(module_id,label,ends_at,late_after,secret) SELECT id,'Test',now()+interval '10 minutes',now()+interval '5 minutes','local' FROM modules;`);
    const keys = Array.from({ length: n }, () => sec.random());
    await pool.query(
      "INSERT INTO auth_sessions SELECT ($1::text[])[row_number() over ()],student_id,now()+interval '1 hour' FROM roster_members",
      [keys.map(sec.digest)],
    );
    const id = (await pool.query("SELECT id FROM class_sessions")).rows[0].id;
    let releaseAll;
    const ready = new Promise((resolve) => {
      releaseAll = resolve;
    });
    let active = 0,
      peak = 0;
    server = http.createServer(async (req, res) => {
      active++;
      peak = Math.max(peak, active);
      res.on("finish", () => active--);
      let raw = "";
      for await (const part of req) raw += part;
      req.body = JSON.parse(raw);
      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = (data) => res.end(JSON.stringify(data));
      if (active === n) releaseAll();
      await ready;
      await api(req, res);
    });
    await new Promise((resolve) =>
      server.listen(0, "127.0.0.1", 8192, resolve),
    );
    const port = server.address().port;
    const start = performance.now(),
      token = sec.qrToken(id, "local");
    const times = [],
      counts = {};
    const timeout = setTimeout(releaseAll, 15000);
    await Promise.all(
      keys.map(
        (k) =>
          new Promise((resolve) => {
            const t = performance.now();
            function end(code) {
              counts[code] = (counts[code] || 0) + 1;
              times.push(performance.now() - t);
              resolve();
            }
            const r = http.request(
              {
                host: "127.0.0.1",
                port,
                method: "POST",
                path: "/api",
                agent: false,
                headers: {
                  origin: "https://127.0.0.1:" + port,
                  cookie: "edutend_session=" + k,
                  "content-type": "application/json",
                },
              },
              (res) => {
                res.resume();
                res.on("end", () => end(res.statusCode));
              },
            );
            r.on("error", (e) => end(e.code));
            r.end(JSON.stringify({ action: "checkin", token }));
          }),
      ),
    );
    clearTimeout(timeout);
    times.sort((a, b) => a - b);
    const saved = Number(
      (await pool.query("SELECT count(*) AS n FROM attendance")).rows[0].n,
    );
    console.log(
      JSON.stringify({
        n,
        peak,
        counts,
        saved,
        ms: Math.round(performance.now() - start),
        p50: Math.round(times[n / 2]),
        p95: Math.round(times[n * 0.95]),
      }),
    );
    assert.equal(peak, n);
    assert.equal(saved, n);
    assert.equal(counts[200], n);
  } finally {
    server?.close();
    await pool?.end();
    if (started) pg("pg_ctl", "-D", dbdir, "-m", "fast", "-w", "stop");
    if (!started && fs.existsSync(dir + "/log"))
      console.log(fs.readFileSync(dir + "/log", "utf8"));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

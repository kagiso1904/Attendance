// Isolated QA only: production handler + in-memory PostgreSQL + loopback TLS.
// Never deployed; requires explicit loopback port, local cert, and fixture code.
const https = require("node:https"),
  fs = require("node:fs"),
  path = require("node:path"),
  { PGlite } = require("@electric-sql/pglite"),
  s = require("../lib/security");
if (
  process.env.EDUTEND_DATABASE_URL ||
  process.env.DATABASE_URL ||
  process.env.VERCEL
)
  throw Error(
    "Live database or deployment environment is forbidden in review server",
  );
const port = Number(process.env.EDUTEND_QA_PORT || 8053),
  code = process.env.EDUTEND_QA_SETUP_CODE;
if (
  !/^[A-Za-z0-9_-]{32,128}$/.test(code || "") ||
  !process.env.EDUTEND_QA_CERT ||
  !process.env.EDUTEND_QA_KEY
)
  throw Error("Explicit local review settings required");
delete process.env.EDUTEND_INSTITUTIONAL_SSO;
delete process.env.EDUTEND_CONNECT_APPROVAL;
delete process.env.EDUTEND_OVERLAP_REVIEW;
delete process.env.EDUTEND_PARALLEL_SESSION_APPROVAL;
process.env.EDUTEND_SETUP_HASH = s.digest(code);
process.env.EDUTEND_SETUP_EXPIRES_AT = new Date(
  Date.now() + 3600000,
).toISOString();
const root = path.resolve("dist"),
  mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".webmanifest": "application/manifest+json",
    ".txt": "text/plain; charset=utf-8",
  };
(async () => {
  const c = new PGlite();
  await c.exec(fs.readFileSync("db/schema.sql", "utf8"));
  const db = require("../lib/db");
  db.db = () => c;
  db.tx = (fn, opts = {}) =>
    c.transaction(async (tx) => {
      if (opts.snapshot)
        await tx.query(
          "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ" +
            (opts.readOnly ? " READ ONLY" : ""),
        );
      return fn(tx);
    });
  const api = require("../api"),
    headers = require("../vercel.json").headers[0].headers;
  const server = https.createServer(
    {
      key: fs.readFileSync(process.env.EDUTEND_QA_KEY),
      cert: fs.readFileSync(process.env.EDUTEND_QA_CERT),
    },
    async (req, res) => {
      for (const { key, value } of headers) res.setHeader(key, value);
      try {
        const url = new URL(req.url, "https://localhost:" + port);
        if (url.pathname === "/api") {
          req.query = Object.fromEntries(url.searchParams);
          if (req.method === "POST") {
            let b = "",
              bytes = 0;
            for await (const chunk of req) {
              bytes += chunk.length;
              if (bytes > 40000) {
                res.statusCode = 413;
                return res.end();
              }
              b += chunk;
            }
            req.body = b;
          }
          res.status = (n) => {
            res.statusCode = n;
            return res;
          };
          res.json = (v) => res.end(JSON.stringify(v));
          return await api(req, res);
        }
        if (req.method !== "GET" && req.method !== "HEAD") {
          res.statusCode = 405;
          return res.end();
        }
        const file = path.resolve(
          root,
          "." +
            (url.pathname === "/"
              ? "/index.html"
              : decodeURIComponent(url.pathname)),
        );
        if (
          !file.startsWith(root + path.sep) ||
          !fs.existsSync(file) ||
          !fs.statSync(file).isFile()
        ) {
          res.statusCode = 404;
          return res.end("Not found");
        }
        res.setHeader(
          "Content-Type",
          mime[path.extname(file)] || "application/octet-stream",
        );
        res.setHeader("Cache-Control", "no-cache");
        if (req.method === "HEAD") return res.end();
        fs.createReadStream(file).pipe(res);
      } catch (e) {
        console.error("Isolated QA handler", e.name, e.code);
        res.statusCode = 500;
        res.end("Review server error");
      }
    },
  );
  server.listen(port, "127.0.0.1", () =>
    console.log("Isolated EdUTEND review ready at https://127.0.0.1:" + port),
  );
  for (const sig of ["SIGINT", "SIGTERM"])
    process.on(sig, () =>
      server.close(() => c.close().then(() => process.exit(0))),
    );
})().catch((e) => {
  console.error(e.name, e.code || e.message);
  process.exitCode = 1;
});

require("fs").mkdirSync("public/vendor", { recursive: true });
require("fs").copyFileSync(
  "node_modules/fflate/umd/index.js",
  "public/vendor/zip.js",
);
const fs = require("node:fs"),
  path = require("node:path"),
  cp = require("node:child_process");
fs.mkdirSync("public/vendor", { recursive: true });
for (const family of ["public-sans", "source-serif-4"]) {
  const dir = "node_modules/@fontsource-variable/" + family;
  fs.copyFileSync(
    dir + "/files/" + family + "-latin-wght-normal.woff2",
    "public/vendor/" + family + ".woff2",
  );
  fs.copyFileSync(dir + "/LICENSE", "public/vendor/" + family + "-LICENSE.txt");
}
fs.copyFileSync(require.resolve("jsqr/dist/jsQR.js"), "public/vendor/jsqr.js");
for (const d of ["api", "lib", "scripts", "public"])
  for (const name of fs.readdirSync(d)) {
    if (name.endsWith(".js"))
      cp.execFileSync(process.execPath, ["--check", path.join(d, name)], {
        stdio: "inherit",
      });
  }
require("./illustration");
for (const task of [
  "node_modules/typescript/bin/tsc",
  "scripts/bundle.mjs",
  "scripts/publish.js",
])
  cp.execFileSync(process.execPath, [task], { stdio: "inherit" });
cp.execFileSync(process.execPath, ["--test"], { stdio: "inherit" });
console.log("EdUTEND build verified");
// Preview builds never use institutional credentials.
if (process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production") {
  cp.execFileSync(process.execPath, ["scripts/verify-db.js"], {
    stdio: "inherit",
  });
}

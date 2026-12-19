// Package the production site using an explicit list. Local fixtures stay outside dist.
const fs = require("node:fs");
const files = [
  "index.html",
  "EdUTEND-6.0.html",
  "portal.html",
  "icon.svg",
  "campus.svg",
  "style.css",
  "five.css",
  "manifest.webmanifest",
  "sw.js",
];
fs.rmSync("dist", { recursive: true, force: true });
fs.mkdirSync("dist/vendor", { recursive: true });
if (
  /practice\.(js|svg)|[?]demo=|sample campus|fictional records|kwezi university/i.test(
    fs.readFileSync("public/vendor/workspace.js", "utf8"),
  )
)
  throw Error("Test content in application bundle");
for (const name of files) {
  const code = fs.readFileSync("public/" + name, "utf8");
  if (
    /practice\.(js|svg)|[?]demo=|sample campus|fictional records|download sample mappings|kwezi university/i.test(
      code,
    )
  )
    throw Error("Test content in " + name);
  fs.writeFileSync("dist/" + name, code);
}
for (const name of [
  "quad.svg",
  "workspace.js",
  "jsqr.js",
  "public-sans.woff2",
  "source-serif-4.woff2",
  "public-sans-LICENSE.txt",
  "source-serif-4-LICENSE.txt",
])
  fs.copyFileSync("public/vendor/" + name, "dist/vendor/" + name);
fs.copyFileSync("dist/portal.html", "dist/setup.html");
fs.copyFileSync("dist/index.html","dist/universities.html");

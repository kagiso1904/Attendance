const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const rows = fs
  .readFileSync("ui/strings.ts", "utf8")
  .split("`")[1]
  .split("\n")
  .map((x) => x.split("|"));
const keys = new Set(rows.map((r) => r[0].toLowerCase()));
test("All five languages have distinct password actions and account labels", () => {
  assert.equal(rows.length, keys.size);
  for (const [key, ...values] of rows)
    assert.ok(
      key.trim() && values.length === 4 && values.every((v) => v.trim()),
      key,
    );
  const entries = Object.fromEntries(rows.map((r) => [r[0], r]));
  for (let i = 0; i < 5; i++)
    assert.equal(
      new Set(
        ["Sign in", "Sign out", "Show password", "Hide password"].map(
          (k) => entries[k][i],
        ),
      ).size,
      4,
    );
});
test("Static interface labels and server validation messages have translations", () => {
  const missing = new Set();
  function check(n) {
    if (!n) return;
    if (ts.isConditionalExpression(n)) {
      check(n.whenTrue);
      check(n.whenFalse);
    }
    if (ts.isJsxExpression(n)) check(n.expression);
    if (
      ts.isStringLiteral(n) &&
      !keys.has(n.text.toLowerCase()) &&
      !["CSV", "Excel", "QR", ""].includes(n.text)
    )
      missing.add(n.text);
  }
  function visit(n) {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      if (["t", "Error"].includes(n.expression.text)) check(n.arguments[0]);
      if (n.expression.text === "fail") check(n.arguments[1]);
    }
    if (
      ts.isJsxAttribute(n) &&
      ["label", "title", "submit"].includes(n.name.text)
    )
      check(n.initializer);
    ts.forEachChild(n, visit);
  }
  for (const path of [
    ...fs
      .readdirSync("ui")
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => "ui/" + f),
    "api/index.js",
    "lib/campus.js",
    "lib/sso.js",
  ]) {
    visit(
      ts.createSourceFile(
        path,
        fs.readFileSync(path, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      ),
    );
  }
  assert.deepEqual([...missing], []);
});
test("Translation placeholders and role navigation stay complete", () => {
  const entries = Object.fromEntries(rows.map((row) => [row[0], row]));
  for (const [key, ...values] of rows) {
    for (const value of values)
      assert.equal(
        value.match(/[#%]/g)?.join("") || "",
        key.match(/[#%]/g)?.join("") || "",
        key,
      );
  }
  for (const name of [
    "Overview",
    "Attendance",
    "Timetable",
    "Inbox",
    "Requests",
    "Student services",
    "Insights",
    "Support",
    "Reports",
    "University",
    "Directory",
    "Connections",
    "Audit",
    "Privacy",
    "Settings",
    "Review absence requests",
    "Class times",
    "Show password",
    "Hide password",
  ]) {
    assert.equal(entries[name]?.length, 5, name);
  }
});
test("decision brief and governance workflow strings are present in all five language catalogs", () => {
  const entries = Object.fromEntries(rows.map((row) => [row[0], row]));
  for (const label of [
    "University pilot decision brief",
    "Draft for internal review; nothing sent.",
    "Manual attendance alternative",
    "Approved paper register",
    "Accessible staff-assisted register",
    "Existing institution-managed register",
    "Responsible roles",
    "Faculty sponsor",
    "Module coordinator",
    "Student representative",
    "Teaching support lead",
    "IT services lead",
    "Information officer",
    "Suggested evaluation stages",
    "Suggested acceptance criteria",
    "Decision record",
    "Stop and approval conditions",
    "Preview decision brief",
    "Print or save PDF",
    "Revoke sessions",
    "Current administrator password",
    "Administrator access review",
    "Parallel class authorisation",
    "Saved timetable details expire after 24 hours. Clear them before sharing this device.",
  ]) {
    assert.equal(entries[label]?.length, 5, label);
  }
});

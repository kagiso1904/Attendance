const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { read, available } = require("../lib/connections");
const user = { role: "admin", institution_id: "campus" };
const envFor = (name, extra = {}) => ({
  EDUTEND_CONNECT_ORG: "campus",
  EDUTEND_CONNECT_APPROVAL: "approved",
  EDUTEND_PROVIDERS: JSON.stringify({
    [name]: {
      approved: true,
      url: "https://campus.invalid",
      course: "101",
      token: "example",
      term: "2026",
      venue: "Hall",
      ...extra,
    },
  }),
});
test("approval and campus checks precede all requests", async () => {
  let called = false;
  const env = envFor("Moodle");
  for (const [u, v] of [
    [user, {}],
    [user, { ...env, EDUTEND_CONNECT_APPROVAL: "" }],
    [user, envFor("Moodle", { approved: false })],
    [{ ...user, role: "student" }, env],
    [{ ...user, institution_id: "other" }, env],
  ]) {
    assert.deepEqual(available(u, v), []);
    await assert.rejects(
      read(u, "Moodle", v, () => {
        called = true;
      }),
      { status: 403 },
    );
  }
  assert.equal(called, false);
});
const email = "student@example.invalid";
for (const [name, body, extra, field, value] of [
  [
    "Moodle",
    [
      { roles: [{ shortname: "student" }], email },
      { roles: [{ shortname: "teacher" }] },
    ],
    {},
    "email",
    email,
  ],
  [
    "Blackboard",
    {
      results: [
        {
          courseRoleId: "Student",
          availability: { available: "Yes" },
          user: { contact: { email } },
        },
      ],
    },
    {},
    "email",
    email,
  ],
  [
    "Sakai",
    { members: [{ roles: ["urn:test#Learner"], status: "Active", email }] },
    {},
    "email",
    email,
  ],
  [
    "ITS",
    {
      registrations: [
        { module_code: "101", term: "2026", status: "active", email },
      ],
    },
    {},
    "email",
    email,
  ],
  [
    "Microsoft Teams",
    { value: [{ emailAddress: email, totalAttendanceInSeconds: 700 }] },
    {
      url: "https://graph.microsoft.com",
      organiser: "user",
      meeting: "meeting",
      report: "report",
    },
    "seconds",
    700,
  ],
  ...["NFC", "Campus Wi-Fi"].map((n) => [
    n,
    {
      events: [
        {
          venue: "Hall",
          student_number: "123",
          timestamp: "2026-12-10T13:00:00Z",
          verified: true,
        },
      ],
    },
    {},
    "student",
    "123",
  ]),
  [
    "Examination eligibility",
    {
      records: [
        { student_number: "123", module_code: "101", attended: 5, required: 6 },
      ],
    },
    {},
    "meetsThreshold",
    false,
  ],
  [
    "DHET",
    {
      records: [{ module_code: "101", term: "2026", sessions: 5, attended: 3 }],
    },
    {},
    "attended",
    3,
  ],
])
  test(name + " uses scoped transport and returns review data", async () => {
    const r = await read(user, name, envFor(name, extra), async (url, o) => {
      assert.equal(o.redirect, "error");
      if (name === "Moodle")
        assert.equal(o.body.get("wsfunction"), "core_enrol_get_enrolled_users");
      else assert.equal(o.headers.Authorization, "Bearer example");
      return Response.json(body);
    });
    assert.equal(r.reviewOnly, true);
    assert.equal(r.rows.length, 1);
    assert.equal(r.rows[0][field], value);
  });
test("reject incomplete data and foreign pagination", async () => {
  for (const response of [
    {
      results: [
        { courseRoleId: "Student", availability: { available: "Yes" } },
      ],
    },
    { results: [], paging: { nextPage: "https://other.invalid/" } },
  ]) {
    let n = 0;
    await assert.rejects(
      read(user, "Blackboard", envFor("Blackboard"), async () => {
        n++;
        return Response.json(response);
      }),
      { status: 502 },
    );
    assert.equal(n, 1);
  }
});
test("Teams obtains a short-lived app token and follows only Graph pages", async () => {
  const name = "Microsoft Teams";
  const config = envFor(name, {
    token: null,
    clientId: "id",
    clientSecret: "secret",
    tenant: "tenant",
    url: "https://graph.microsoft.com",
    organiser: "org",
    meeting: "m",
    report: "r",
  });
  let calls = 0;
  await read(user, name, config, async (url, o) => {
    calls++;
    if (calls === 1) {
      assert.equal(url.hostname, "login.microsoftonline.com");
      assert.equal(o.body.get("grant_type"), "client_credentials");
      return Response.json({ access_token: "x".repeat(2000) });
    }
    assert.equal(url.hostname, "graph.microsoft.com");
    assert.equal(o.headers.Authorization.length, 2007);
    return Response.json({
      value: [],
      ...(calls === 2 ? { "@odata.nextLink": "/next" } : {}),
    });
  });
  assert.equal(calls, 3);
});
test("each translation row contains all five languages", () => {
  const source = require("node:fs").readFileSync("ui/strings.ts", "utf8");
  const catalogue = source.split(String.fromCharCode(96))[1].split("\n");
  assert.ok(catalogue.length > 440);
  for (const row of catalogue)
    assert.equal(row.split("|").filter((s) => s.trim()).length, 5, row);
});
test("timetable review requires approval, term, known activity and timezone", async () => {
  const sample = {
    module_code: "101",
    term: "2026",
    kind: "Tutorial",
    starts_at: "2026-03-12T10:00:00+02:00",
    room: "A1",
    private: "ignored",
  };
  const response = async () =>
    Response.json({ classes: [sample, { ...sample, term: "2025" }] });
  await assert.rejects(read(user, "Timetable", {}, response));
  const plan = await read(user, "Timetable", envFor("Timetable"), response);
  assert.equal(plan.reviewOnly, true);
  assert.deepEqual(plan.rows, [
    {
      Module: "101",
      Term: "2026",
      Activity: "Tutorial",
      Scheduled: "2026-03-12T08:00:00.000Z",
      Venue: "A1",
    },
  ]);
  sample.starts_at = "2026-03-12T10:00:00";
  await assert.rejects(read(user, "Timetable", envFor("Timetable"), response));
});

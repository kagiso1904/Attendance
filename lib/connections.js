// All URLs, scopes and secrets come from deployment settings, never the browser.
const names = [
  "Moodle",
  "Blackboard",
  "Sakai",
  "ITS",
  "Timetable",
  "Microsoft Teams",
  "Campus Wi-Fi",
  "NFC",
  "Examination eligibility",
  "DHET",
];
const deny = (status = 403) => {
  throw Object.assign(
    Error(
      status === 403
        ? "Live university integrations are disabled"
        : "University returned incomplete or invalid data",
    ),
    { status },
  );
};
function config(u, env) {
  if (
    u.role !== "admin" ||
    !u.institution_id ||
    env.EDUTEND_CONNECT_ORG !== u.institution_id ||
    env.EDUTEND_CONNECT_APPROVAL !== "approved"
  )
    return {};
  const settings = JSON.parse(env.EDUTEND_PROVIDERS || "{}");
  return Object.fromEntries(
    names
      .filter(
        (n) =>
          settings[n]?.approved === true &&
          settings[n].url &&
          (settings[n].token ||
            (["Microsoft Teams", "Blackboard"].includes(n) &&
              settings[n].clientId &&
              settings[n].clientSecret)),
      )
      .map((n) => [n, settings[n]]),
  );
}
const available = (u, env = process.env) => Object.keys(config(u, env));
const ref = (x) => {
  if (
    !["string", "number"].includes(typeof x) ||
    !String(x).trim() ||
    String(x).length > 254 ||
    [".", ".."].includes(String(x))
  )
    deny(502);
  return String(x).trim();
};
const number = (x) => {
  if (!Number.isSafeInteger(x) || x < 0) deny(502);
  return x;
};
const enc = (x) => encodeURIComponent(ref(x));
function roster(r) {
  const email = ref(r).toLowerCase();
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) deny(502);
  return { email };
}
function normalise(name, d, c) {
  switch (name) {
    case "Moodle":
      return d
        .filter(
          (r) =>
            !r.suspended &&
            r.roles.some((t) => t.shortname === (c.studentRole || "student")),
        )
        .map((r) => roster(r.email));
    case "Blackboard":
      return d.results
        .filter(
          (r) =>
            r.courseRoleId === (c.studentRole || "Student") &&
            r.availability?.available === "Yes",
        )
        .map((r) => roster(r.user.contact.email));
    case "Sakai":
      return d.members
        .filter(
          (r) =>
            r.status === "Active" &&
            r.roles.some(
              (role) => role.endsWith("#Learner") || role === "Learner",
            ),
        )
        .map((r) => roster(r.email));
    case "Timetable":
      return d.classes
        .filter(
          (r) => r.module_code === ref(c.course) && r.term === ref(c.term),
        )
        .map((r) => {
          const start = ref(r.starts_at);
          if (
            !/(Z|[+-]\d{2}:\d{2})$/.test(start) ||
            !["Lecture", "Tutorial", "Placement", "Practical"].includes(r.kind)
          )
            deny(502);
          return {
            Module: ref(r.module_code),
            Term: ref(r.term),
            Activity: r.kind,
            Venue: ref(r.room),
            Scheduled: new Date(start).toISOString(),
          };
        });
    case "ITS":
      return d.registrations
        .filter(
          (r) =>
            r.module_code === ref(c.course) &&
            r.term === ref(c.term) &&
            r.status === "active",
        )
        .map((r) => roster(r.email));
    case "Microsoft Teams":
      return d.value.map((r) => ({
        participant: ref(r.emailAddress || r.identity?.id),
        seconds: number(r.totalAttendanceInSeconds),
      }));
    case "Campus Wi-Fi":
    case "NFC":
      return d.events
        .filter((r) => r.venue === ref(c.venue) && r.verified === true)
        .map((r) => ({
          student: ref(r.student_number),
          venue: ref(r.venue),
          time: new Date(r.timestamp).toISOString(),
        }));
    case "Examination eligibility":
      return d.records.map((r) => {
        const attended = number(r.attended),
          required = number(r.required);
        return {
          student: ref(r.student_number),
          module: ref(r.module_code),
          attended,
          required,
          meetsThreshold: attended >= required,
        };
      });
    case "DHET":
      return d.records.map((r) => ({
        term: ref(r.term),
        module: ref(r.module_code),
        sessions: number(r.sessions),
        attended: number(r.attended),
      }));
    default:
      deny();
  }
}
async function credential(name, c, origin, send, signal) {
  if (c.token) return c.token;
  const body = new URLSearchParams({ grant_type: "client_credentials" });
  const headers = {};
  let endpoint;
  if (name === "Microsoft Teams") {
    if (
      origin.origin !== "https://graph.microsoft.com" ||
      !/^[-a-z0-9.]+$/i.test(c.tenant)
    )
      deny(502);
    endpoint = new URL(
      "https://login.microsoftonline.com/" +
        enc(c.tenant) +
        "/oauth2/v2.0/token",
    );
    body.set("scope", "https://graph.microsoft.com/.default");
    body.set("client_id", ref(c.clientId));
    body.set("client_secret", c.clientSecret);
  } else if (name === "Blackboard") {
    endpoint = new URL("/learn/api/public/v1/oauth2/token", origin);
    headers.Authorization =
      "Basic " +
      Buffer.from(c.clientId + ":" + c.clientSecret).toString("base64");
  } else deny(502);
  const r = await send(endpoint, {
    method: "POST",
    body,
    headers,
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (!r.ok) deny(502);
  return (await r.json()).access_token;
}
async function read(u, name, env = process.env, send = fetch) {
  const cfg = config(u, env);
  if (!Object.hasOwn(cfg, name)) deny();
  const c = cfg[name];
  try {
    const origin = new URL(c.url);
    if (
      origin.protocol !== "https:" ||
      origin.username ||
      origin.password ||
      origin.hash
    )
      deny(502);
    let url = origin;
    const signal = AbortSignal.timeout(8000);
    const token = await credential(name, c, origin, send, signal);
    if (
      typeof token !== "string" ||
      !token ||
      token.length > 32000 ||
      /\s/.test(token)
    )
      deny(502);
    const options = {
      redirect: "error",
      cache: "no-store",
      signal,
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    };
    if (name === "Moodle") {
      url = new URL(
        "webservice/rest/server.php",
        origin.href.replace(/\/?$/, "/"),
      );
      options.method = "POST";
      delete options.headers.Authorization;
      options.body = new URLSearchParams({
        wstoken: token,
        wsfunction: "core_enrol_get_enrolled_users",
        moodlewsrestformat: "json",
        courseid: ref(c.course),
        "options[0][name]": "onlyactive",
        "options[0][value]": "1",
      });
    }
    if (name === "Blackboard")
      url = new URL(
        "/learn/api/public/v1/courses/" +
          enc(c.course) +
          "/users?expand=user&limit=100",
        origin,
      );
    if (name === "Sakai")
      options.headers.Accept =
        "application/vnd.ims.lti-nrps.v2.membershipcontainer+json";
    if (name === "Microsoft Teams") {
      if (origin.origin !== "https://graph.microsoft.com") deny(502);
      url = new URL(
        "/v1.0/users/" +
          enc(c.organiser) +
          "/onlineMeetings/" +
          enc(c.meeting) +
          "/attendanceReports/" +
          enc(c.report) +
          "/attendanceRecords",
        origin,
      );
    }
    const result = [];
    for (let i = 0; i < 10; i++) {
      if (url.origin !== origin.origin || url.username || url.password)
        deny(502);
      const res = await send(url, options);
      if (!res.ok || Number(res.headers.get("content-length")) > 2000000)
        deny(502);
      let bytes = 0;
      const chunks = [];
      for await (const chunk of res.body) {
        bytes += chunk.length;
        if (bytes > 2000000) deny(502);
        chunks.push(chunk);
      }
      const d = JSON.parse(Buffer.concat(chunks).toString());
      result.push(...normalise(name, d, c));
      if (result.length > 500) deny(502);
      const next =
        d["@odata.nextLink"] ||
        d.paging?.nextPage ||
        res.headers.get("link")?.match(/<([^>]+)>;\s*rel="?next/i)?.[1];
      if (!next) return { rows: result, reviewOnly: true };
      url = new URL(next, url);
    }
    deny(502);
  } catch {
    deny(502);
  }
}
module.exports = { available, read };

// Local data contracts only. No provider credentials or network transport.
const campusContracts = [
  [
    "Moodle",
    "Course enrolments",
    "Course ID and enrolment consent",
    { idnumber: "S001", course: "BIO101" },
  ],
  [
    "Blackboard",
    "Class membership",
    "Learn deployment and course permissions",
    { userId: "S001", courseId: "BIO101" },
  ],
  [
    "Sakai",
    "Site membership",
    "Site roster permission",
    { userEid: "S001", siteId: "BIO101" },
  ],
  [
    "ITS",
    "Registration",
    "Registrar-approved extract and term mapping",
    { student_number: "S001", module_code: "BIO101", year: 2026 },
  ],
  [
    "Microsoft Teams",
    "Meeting attendance review",
    "Tenant consent and meeting match",
    { identity: "S001", meetingId: "M01", totalAttendanceInSeconds: 1200 },
  ],
  [
    "SAFIRE / SAML",
    "Federated identity",
    "Registered service provider and signed metadata",
    { subject: "fixture", entityID: "example.invalid" },
  ],
  [
    "Microsoft Entra / Google",
    "OpenID Connect",
    "Approved issuer, verified accounts and campus MFA policy",
    { sub: "fixture", email: "demo@example.invalid" },
  ],
  [
    "Campus Wi-Fi",
    "Venue verification",
    "Approved network identifiers and privacy review",
    { venue: "Hall A", network: "demo" },
  ],
  [
    "NFC",
    "Card reader",
    "Reader attestation and alternative check-in method",
    { reader: "R01", cardAlias: "fixture" },
  ],
  [
    "Examination eligibility",
    "Provisional review",
    "Senate rules and appeals sign-off",
    { module: "BIO101", attended: 8, required: 10 },
  ],
  [
    "DHET",
    "Aggregate reporting",
    "Approved format and institutional sign-off",
    { term: "2026", sessions: 10, attended: 8 },
  ],
];
function mapCampus(name, row) {
  const spec = campusContracts.find((c) => c[0] === name);
  if (!spec) throw Error("Unknown provider");
  const fields = Object.keys(spec[3]);
  const values = fields.map((k) => {
    const v = row[k];
    if (
      typeof spec[3][k] === "number"
        ? !Number.isSafeInteger(v) || v < 0
        : typeof v !== "string" || !v.trim()
    )
      throw Error("Invalid " + k);
    return typeof v === "string" ? v.trim() : v;
  });
  if (["Moodle", "Blackboard", "Sakai", "ITS"].includes(name))
    return {
      studentRef: values[0],
      moduleRef: values[1],
      ...(values.length === 3 ? { year: values[2] } : {}),
    };
  return {
    reviewOnly: true,
    ...Object.fromEntries(fields.map((k, i) => [k, values[i]])),
  };
}
if (typeof module !== "undefined")
  module.exports = { campusContracts, mapCampus };

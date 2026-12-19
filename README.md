# EdUTEND 6.0

The public university evaluation and operations guide is at /universities.html and /EdUTEND-6.0.html. Run node qa/measure.js for the isolated 5,000-student response-size and report pagination checks. Only the explicit scripts/publish.js allowlist ships to the static site.

Before upgrading a v4 database apply the additive SQL following the version 4 marker in db/schema.sql in a transaction. The v6 gate checks the revision, authenticated workflows and rollback. The new identifier is optional, unique per institution and case-insensitive. Suspending a non-admin account or changing its credentials or ID revokes all sessions. Personal support content is only visible to its student and assigned adviser. Use an approved referral route for sensitive details.

Reports export visible columns and selected or filtered records across local pages. Large individual, student, support, intervention and absence lists use server batches. A complete CSV requests consecutive batches of 250. Reports reflect live changes. Freeze edits during formal extraction and reconcile the exported count with the source before distribution. No automatic eligibility decisions, institutional write-back or external messaging are enabled.

A South African university attendance workspace for administrators, lecturers and students. Original EdUTEND project credited to Code Crafters / Kay-M (MIT).
## University release

| Workspace | What to try |
|---|---|
| University | Set the portal title, authorised PNG crest, colour family, contact, retention window and teaching structure. Configure rules by module and activity. |
| Attendance | Choose a lecture, tutorial, practical or placement. The activity rule overrides grace minutes. Target and activity are recorded with the class. Cancelling preserves the marks and excludes the class from rates. |
| Student services | Students can submit a dispute, a support request or a privacy request. Administrators assign advisors and set a review date. Students can see responses. Record sensitive evidence only through approved institutional systems. |
| Inbox | Read announcements and confirmations. Messages refresh on dashboard load. No external SMS, mail or push service is required. |
| Insights | Compare campus, faculty, department, qualification and term. The executive dataset omits modules with fewer than five participating students. This threshold alone does not guarantee anonymity. |
| Privacy | Revoke other sessions, remove local data, request data review or choose low-data mode. Administrators can manually clear expired read notices. Other records are retained until an approved retention process is configured. |
| Timetable | Download a calendar snapshot as ICS. Refresh the file after changes. |

### Accounts and access

Use institutional administration and teaching accounts for staff. Additional duties are per module. A tutor can open, display and close sessions in an assigned module. Advisors see specifically assigned cases. Deans, heads, coordinators and auditors get grouped insights for delegated modules. These duties add to existing teaching rights. Platform administration remains outside the app. Removing a duty does not remove an independently assigned lecturer role.

### Integration boundaries

Directory creates new accounts. University accepts up to 500 existing student email addresses per module from an LMS or registry export. Validate the module and term before submitting. No automated withdrawals or two-way SIS connections occur.

The optional OpenID Connect adapter requires OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_SECRET, OIDC_INSTITUTION (local institution UUID) and OIDC_ORIGIN (HTTPS site origin without trailing slash). Register the exact callback at /api?sso=callback. Use an institution-controlled issuer with verified email claims. Only active, previously provisioned accounts in that institution which completed initial password change can sign in. Test the provider in a separate preview before enabling. Local login remains available. This does not enforce institution-wide MFA.

### Offline and accessible workflows

Load a lecturer register online first. Select students while disconnected in the same tab and return online to confirm. A conflicting mark rejects the entire batch. The student can save the open class reference as a review draft and submit a dispute when connected. Drafts live in session storage. Automatic background attendance submission is disabled. The interface offers five language options with English fallback. Translations need campus review.

### Release checks

Run npm ci and npm run build. Run node qa/cohort.js for an isolated 5,000-row SQL fixture. This is not a load test of 5,000 simultaneous browsers. Use the v4 upgrade script against an isolated v3 branch first, then apply in one transaction as the database owner. Verify the runtime role and scoped grants match the installation. The application build checks revision 4 and tests synthetic account workflows in a rolled-back savepoint. A code rollback can leave the additive v4 columns and tables in place. Reconcile cancelled classes before using legacy reports.


## Public and authenticated surfaces

The root is a public introduction. Use /portal.html for university access and /setup.html for one-time administrator bootstrap. Setup is available only when the server permits it and requires the configured one-time code. No public registration, role switcher or test data is bundled. Vite builds one React and TypeScript application from ui/main.tsx for the landing page, access, setup and all role workspaces. Language selection is available on the landing page and in the signed-in workspace. Access pages respect the saved preference. The offline timetable opens at /portal.html#saved. The application release is 5.0 and the database remains at revision 4.

## How it works

```mermaid
flowchart TD
  A[Browser] --> B{Workspace}
  B --> C[Practice data in memory]
  B --> D[Institution API]
  D --> E[Role and module checks]
  E --> F[Class roster and attendance]
  E --> G[Schedule and student support]
  F --> H[(PostgreSQL)]
  G --> H
  H --> I[Reports and recovery targets]
```

A class captures active enrolments when it opens. Withdrawing and re-enrolling changes future classes only. A transfer consists of withdrawal and enrolment in the destination module. Administrators set the institutional target in Settings. Modules define the academic term. Schedule dates use South African time.

The denominator includes closed, eligible student-class pairs. Late arrivals count as attended. Excused absences are excluded. All terms are included unless filtered. The minimum number of consecutive future classes to attend is the ceiling of (target × eligible − 100 × attended) / (100 − target), floored at zero. After a missed class a 100% target is unreachable. The calculator assumes enough future classes remain.

Support flags are prompts for staff review. They have no automatic academic consequences. A decline flag compares the two latest five-class periods when neither has excusals. Private follow-up notes are visible to authorised teaching staff and administrators. Review pending requests in Requests. An approval cannot replace a recorded attendance. Corrections require confirmation and an audited reason.

## Build and test

Use Node 22 and npm. Run npm ci, then npm run build. The build copies the local QR decoder and Excel compression library, checks JavaScript syntax and runs node --test. PGlite runs the PostgreSQL tests in memory without production credentials.

Serve dist with python -m http.server 8050 --directory dist after npm run build. With Python Playwright and Chromium installed, run python qa/browser.py, python qa/campus.py and python qa/languages.py. The tests inject synthetic responses on localhost only. Set CHROME_PATH for a custom browser executable. Never deploy the source folder. scripts/publish.js restricts the public output to explicitly listed files.

## Release and migration

1. Use a dedicated PostgreSQL database. Keep EDUTEND_DATABASE_URL or DATABASE_URL in private environment settings. The first takes precedence. Use verified TLS. Keep preview and production records separate. Never commit credentials.
2. Back up the target and test restoration. Rehearse npm run db:migrate on an isolated copy. The transaction adds the 3.0 objects and snapshots existing rosters once. **Version 2 has no enrolment dates.** Reconstructed rosters use current membership plus recorded marks. Verify them against institutional registers before using historical rates. The application labels these sessions.
3. On a new installation only, temporarily set ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME and INSTITUTION_NAME. Run npm run db:admin and remove those settings. The alternative first administrator setup uses EDUTEND_SETUP_HASH on an empty database. Remove it after setup. Existing installations retain their accounts.
4. Deploy with the Other preset, npm run build and dist output. Only the Vercel production build runs scripts/verify-db.js. The upgrade expects a dedicated v2 database and saves eight durable tables in owner-restricted tables prefixed edutend_before_v3_ before applying the additive migration. It excludes transient sessions and login counters. This in-database snapshot protects against migration mistakes and shares the original database’s failure domain. Restrict access and manage retention with the institutional database owner. A failed verification aborts the transaction. Subsequent production builds skip the snapshot and migration once revision 3 exists. Every production build tests authenticated workflows with temporary users inside a rolled-back savepoint. Preview builds use isolated PGlite tests without institutional data. Check the production release log before directing authenticated users to version 3. Verify GET /api reports ready. Test a lecturer session, student check-in, attendance correction, approval conflict and export on a protected preview. Roll back application code if needed and preserve new records. Restore a database backup only after reconciling subsequent writes.
5. For bulk creation use Directory and paste up to 25 tab-separated name, email and unique temporary password rows without a header. Each batch is transactional. Initial passwords must change on first login.

## Operating boundaries

The static shell excludes API responses. Offline timetables require an explicit save on a private device and are cleared on sign-out. Check-in requires a connection. QR display counts update at code rotation. Shared codes cannot establish physical presence. CSV and Excel exports are local. PDF uses the browser print dialog.

There are no paid integrations. Use the existing free allowances and monitor quotas. The application does not provision services. Large cohorts need load and concurrency tests before rollout. Student-module summaries and full report datasets are currently fetched together. Test real cameras, assistive technology, device installation, backups and record retention with the institution before admitting real students. Campus-specific provider validation, direct LMS synchronisation and full interface translation require further integration.

For installations with a restricted runtime role, the production upgrade uses the project's direct Neon connection only after matching the endpoint, database name and institution table identity against the EdUTEND connection. It targets the EdUTEND database exclusively. The runtime account receives access to required v3 objects and repeats the workflow checks. It does not need schema creation rights.

## Campus handover and operating limits

Connections shows approval requirements to administrators. Live reads require all three deployment settings below. Leave them unset until approval. The browser can choose a provider by name but cannot choose an endpoint, credentials, tenant or course.

- EDUTEND_CONNECT_APPROVAL must equal approved.
- EDUTEND_CONNECT_ORG must match the administrator’s institution UUID.
- EDUTEND_PROVIDERS is a server-only JSON object keyed by the exact provider names below. Each entry requires approved set to true, an HTTPS url and a token. Blackboard and Teams can instead use clientId and clientSecret. Keep secrets in deployment settings. Revoke access by removing the approval setting and redeploying, then revoke credentials at the source.

| Provider | Connection and required fields |
|---|---|
| Moodle | Site root and course ID in course. REST enrolment service with permission to read active student roles and email. Optional studentRole overrides student. |
| Blackboard | Learn origin and course ID in course. OAuth client credentials or bearer. Reads available course members with expanded user contacts. Optional studentRole overrides Student. |
| Sakai | Provide the LTI Names and Role Provisioning Services membership URL and valid bearer token from the approved platform. Reads active learners with released email. No launch registration or automatic token renewal. |
| Microsoft Teams | Use https://graph.microsoft.com with organiser, meeting and report IDs. Client credentials also require tenant and authorised Graph access. Reads attendance duration for review only. |
| ITS | University-managed JSON endpoint with registrations containing module_code, term, status and email. Set course and term to the approved values. Only active entries are shown. |
| Campus Wi-Fi and NFC | Campus controller or reader gateway must supply events containing verified, student_number, venue and timestamp. Set venue. No browser hardware tracking or automatic attendance changes. |
| Examination eligibility | Campus endpoint supplies records with student_number, module_code, attended and required. Threshold comparison is advisory. |
| DHET | Campus reporting endpoint supplies records with term, module_code, sessions and attended. Review only. No government submission or HEMIS certification. |

ITS, reader, network and reporting feeds require the university to expose the specified JSON contracts. Each configuration targets one approved source per provider. Validate role names, scope, term, permissions and pagination in an isolated tenant before rollout. Reads are bounded at ten pages and 500 returned entries. The audit stores provider and count. Administrators review enrolment addresses and confirm the destination module before importing. No automatic withdrawal, score change or official decision occurs.

SAFIRE requires an institution-operated SAML-to-OIDC broker with a verified email claim and registered federation trust. The application consumes OIDC only. Do not send raw SAML assertions to the callback. Direct Microsoft and Google issuers must also supply verified email claims.

For OIDC, leave EDUTEND_INSTITUTIONAL_SSO unset until written approval. After validation with a test tenant, set it to approved alongside the five settings above and redeploy. Remove that flag and redeploy to close sign-in. Revoke active sessions separately if access must end immediately.

The local five-language catalogue covers the main workspaces, sign-in, actions, report headings and common validation messages. Keep free-text submissions and institution-defined terminology in the original language. Some dynamic and provider responses can appear in English. Run qa/languages.py on the local test server to check narrow layouts and option values. Confirm terminology with native speakers before formal adoption. Inbox checks are opt-in per tab and pause when hidden, offline or in low-data mode.

A disconnected lecturer can submit a previously loaded register for one automatic attempt on reconnect. Students can queue an attendance dispute for review. Keep the same tab open. Reloading requires manual review of a pending register. Register submissions are kept in session storage for up to one hour of active portal time, checked on reopening and removed on sign-out. A dispute payload does not survive reload. After a failed attempt check the server record before submitting again. Never infer presence from a saved code.

### Operational review

- Inventory account identifiers, module memberships, attendance, requests, notes, audit records and downloaded exports. Assign an owner and retention period per category. Confirm access and correction procedures using fictional records.
- On suspected exposure, restrict access, revoke affected sessions, record the time and scope without copying sensitive payloads, preserve relevant audit entries and escalate to the institution’s designated privacy contact.
- Before a migration, confirm recovery availability and rehearse restoration in isolation. Compare tenant totals and enrolment histories, verify permissions with separate roles and run the authenticated smoke checks. Obtain owner approval before switching traffic or disposing of the recovery copy.
- Run qa/campus.py alongside qa/browser.py against the local static server. For an isolated HTTP burst, set PG_BIN to the directory containing PostgreSQL 17 binaries and run node qa/burst.js as an unprivileged user with port 5497 free. The fixture runs on loopback with a temporary database. The 5,000-request barrier run saved 5,000 marks with p95 of 4,954 ms. Hosting limits, internet latency and simultaneous devices still need a separate authorised pilot.

## 6.0.1 operations

- Run the application build and tests with npm run build. Run node qa/restore.js to restore a local PGlite snapshot of synthetic records and verify access, marks and enrolment. It never connects to the hosted database. Production recovery still needs the operator's isolated restore and signed reconciliation.
- Serve dist on localhost port 8050. Run qa/production.py, qa/browser.py, qa/campus.py and qa/languages.py using Python Playwright with CHROME_PATH set to a local Chromium. Set AXE_PATH to a local axe-core 4 axe.min.js and run qa/accessibility.py for automated checks. Perform screen-reader, zoom, keyboard and language acceptance with campus users before rollout.
- Scheduled classes offer a 50-minute quick start from 15 minutes before until 15 minutes after the scheduled start. The standard editor allows a different duration. Activity rules override the quick-start grace of ten minutes. Placement totals show session durations, not evidence of time worked.
- Bulk corrections lock the session, verify up to 100 original statuses and timestamps and reject the whole selection on conflict. Student receipts include the student's own history without staff notes. Published intervention outcomes count only the latest follow-up per student and module.
- A bulk enrolment requires a matching review stamp. An administrator may reverse the batch from Audit for 24 hours before the next class begins if enrolments have not changed. Reversal restores prior withdrawals, withdraws new members and preserves history. No university system receives a change.
- Complete report downloads check the institution's audit revision before and after collection and use one cut-off for class completion. Independently reconcile formal exports. Use a change freeze if importing outside the API.
- The Timetable provider is review-only. Require the same organisation and provider approvals as other feeds. Its configured course and term must match module_code and term in the classes array. Required fields also include room, kind and starts_at with an explicit UTC offset. No automated import or write-back is enabled.
- Leave EDUTEND_OVERLAP_REVIEW and EDUTEND_OVERLAP_REVIEW_ORG unset until written approval. A value of approved and the approved institution UUID are both required. Review is limited to staff with access to both completed classes. A time overlap is only a prompt for human review. There is no automated sanction.
- A pilot proposal is generated locally as a text download. No enquiry is transmitted. The downloadable guide is in English. No paid monitoring, external messaging or background polling service is required.

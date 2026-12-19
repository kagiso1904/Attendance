# EdUTEND 3.0

A South African university attendance workspace for administrators, lecturers and students. Original EdUTEND project credited to Code Crafters / Kay-M (MIT).

## Explore in three minutes

Open the deployment home page. Choose a practice role to explore fictional Kwezi University data in memory. No account or database is needed for the walkthrough. Reload to reset. The practice adapter simulates selected workflows. It never submits attendance to an institution.

| Role | Try this |
| --- | --- |
| Administrator | Compare department rates and lecturer workloads. Export the module report to Excel. |
| Lecturer | Start a scheduled class from Timetable, show the full-screen practice QR and close the session. Open Support and record a follow-up. |
| Student | Review recovery targets. Enter DEMO on Attendance or scan the practice QR from a second device. |

Practice mode has fixed sample metrics. Account administration, actual scans against a live session, persistent changes and offline timetable storage require a configured deployment. Never enter personal records into the practice workspace.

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

For a static demo, serve public using python -m http.server 8050 --directory public and open http://localhost:8050/?demo=student. The static server has no API. For browser checks install Python Playwright and Chromium, then run python qa/browser.py with that server running. Set CHROME_PATH to use an existing Chromium binary.

## Release and migration

1. Use a dedicated PostgreSQL database. Keep EDUTEND_DATABASE_URL or DATABASE_URL in private environment settings. The first takes precedence. Use verified TLS. Keep preview and production records separate. Never commit credentials.
2. Back up the target and test restoration. Rehearse npm run db:migrate on an isolated copy. The transaction adds the 3.0 objects and snapshots existing rosters once. **Version 2 has no enrolment dates.** Reconstructed rosters use current membership plus recorded marks. Verify them against institutional registers before using historical rates. The application labels these sessions.
3. On a new installation only, temporarily set ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME and INSTITUTION_NAME. Run npm run db:admin and remove those settings. The alternative first administrator setup uses EDUTEND_SETUP_HASH on an empty database. Remove it after setup. Existing installations retain their accounts.
4. Deploy with the Other preset, npm run build and public output. Only the Vercel production build runs scripts/verify-db.js. The upgrade expects a dedicated v2 database and saves eight durable tables in owner-restricted tables prefixed edutend_before_v3_ before applying the additive migration. It excludes transient sessions and login counters. This in-database snapshot protects against migration mistakes and shares the original database’s failure domain. Restrict access and manage retention with the institutional database owner. A failed verification aborts the transaction. Subsequent production builds skip the snapshot and migration once revision 3 exists. Every production build tests authenticated workflows with temporary users inside a rolled-back savepoint. Preview builds use isolated PGlite tests without institutional data. Check the production release log before directing authenticated users to version 3. Verify GET /api reports ready. Test a lecturer session, student check-in, attendance correction, approval conflict and export on a protected preview. Roll back application code if needed and preserve new records. Restore a database backup only after reconciling subsequent writes.
5. For bulk creation use Directory and paste up to 25 tab-separated name, email and unique temporary password rows without a header. Each batch is transactional. Initial passwords must change on first login.

## Operating boundaries

The static shell excludes API responses. Offline timetables require an explicit save on a private device and are cleared on sign-out. Check-in requires a connection. QR display counts update at code rotation. Shared codes cannot establish physical presence. CSV and Excel exports are local. PDF uses the browser print dialog.

There are no paid integrations. Use the existing free allowances and monitor quotas. The application does not provision services. Large cohorts need load and concurrency tests before rollout. Student-module summaries and full report datasets are currently fetched together. Test real cameras, assistive technology, device installation, backups and record retention with the institution before admitting real students. External identity federation, campus LMS synchronisation and translated interfaces require further integration.

For installations with a restricted runtime role, the production upgrade uses the project's direct Neon connection only after matching the endpoint, database name and institution table identity against the EdUTEND connection. It targets the EdUTEND database exclusively. The runtime account receives access to required v3 objects and repeats the workflow checks. It does not need schema creation rights.

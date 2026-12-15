# EdUTEND 2.0

Replacement implementation for Code Crafters' EdUTEND academic attendance platform. Original project credited to Code Crafters / Kay-M (MIT). No demo users or synthetic attendance records are installed.

## Deploy

1. Provision a dedicated persistent PostgreSQL database (do not use an expiring free database for institutional records). Require verified TLS. Set DATABASE_URL in a private local .env and Vercel Preview/Production environment settings. Never commit secrets.
2. Node 22: run npm install, npm test, npm run db:migrate. Set ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, INSTITUTION_NAME in .env temporarily and run npm run db:admin. Remove bootstrap variables afterward. First sign-in requires password change. Repeat with a distinct email/institution for additional institutions.
3. Deploy root on Vercel with build command npm run build and output public. /api GET returns 200 only when database/schema is reachable; application routes require HTTPS and same-origin requests. Test on a protected preview before promoting. Use a separate preview database if possible.
4. Admin creates users, modules and enrolments; lecturer opens a session and displays rotating QR; student scans on phone or pastes code. Staff can review roster, export CSV, correct records with an audit reason, and review absence requests.

## Scope and limitations

This is an implementation baseline, not a certified production release. No migration of legacy browser-stored attendance. Login throttling, password hashing, server sessions, signed rotating QR, tenant and role checks, duplicate attendance constraint, CSV sanitisation, audit history, and unit tests are implemented. QR sharing cannot prove physical presence. The dashboard shows up to 200 latest sessions, so percentages are recent estimates, not lifetime academic reports. Before institutional launch: test database-backed role boundaries/concurrency, full browser workflows, load, backups/restores, MFA/SSO, accessible design, security review, data-retention policies, and institution approval. Email delivery, LMS integration, offline queue, PDF/XLSX reports, bulk imports, timetable integration, advanced reporting and real-time push are not implemented. Poll/refresh is used instead. Do not use with real student records before these gates are satisfied.

## First administrator activation

If `EDUTEND_SETUP_HASH` is configured in Vercel, an empty database exposes the first-administrator setup form. The secret code is checked against its SHA-256 digest on the server. Initial setup is transaction-locked and disabled once the first institution or user exists. Remove the environment variable after activation. Never commit the activation code or database credentials. `node scripts/verify-db.js` checks target tables, applies the initial schema, exercises database writes in a rollback-only test transaction and verifies the unique attendance constraint. Run only against the dedicated EdUTEND database. 

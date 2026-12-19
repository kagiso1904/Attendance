BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS emblem text NOT NULL DEFAULT '';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS portal_title text NOT NULL DEFAULT 'EdUTEND';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS palette text NOT NULL DEFAULT 'Forest';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS contact text NOT NULL DEFAULT '';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS retention_days int NOT NULL DEFAULT 90;
ALTER TABLE modules ADD COLUMN IF NOT EXISTS campus text NOT NULL DEFAULT 'Main';
ALTER TABLE modules ADD COLUMN IF NOT EXISTS faculty text NOT NULL DEFAULT 'General';
ALTER TABLE modules ADD COLUMN IF NOT EXISTS programme text NOT NULL DEFAULT '';
ALTER TABLE modules ADD COLUMN IF NOT EXISTS cohort text NOT NULL DEFAULT '';
ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'Lecture';
ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS required_rate int;
ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS cancelled boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS teaching_rules(module_id uuid REFERENCES modules,kind text NOT NULL,target int NOT NULL CHECK(target BETWEEN 1 AND 100),grace int NOT NULL CHECK(grace BETWEEN 0 AND 240),PRIMARY KEY(module_id,kind));
CREATE TABLE IF NOT EXISTS duties(module_id uuid REFERENCES modules,staff_id uuid REFERENCES users,duty text NOT NULL,PRIMARY KEY(module_id,staff_id));
CREATE TABLE IF NOT EXISTS notices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),recipient uuid NOT NULL REFERENCES users,body text NOT NULL,priority text NOT NULL DEFAULT 'Normal',seen boolean DEFAULT false,created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS student_cases(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),institution_id uuid NOT NULL REFERENCES institutions,student_id uuid NOT NULL REFERENCES users,module_id uuid REFERENCES modules,session_id uuid REFERENCES class_sessions,category text NOT NULL,detail text NOT NULL,owner_id uuid REFERENCES users,stage text NOT NULL DEFAULT 'Submitted',reply text NOT NULL DEFAULT '',due date,updated_at timestamptz DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS case_dispute ON student_cases(student_id,session_id) WHERE session_id IS NOT NULL AND stage!='Closed';
CREATE INDEX IF NOT EXISTS inbox_by_user ON notices(recipient,created_at DESC);
CREATE INDEX IF NOT EXISTS cases_by_org ON student_cases(institution_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS attendance_by_student ON attendance(student_id,session_id);
CREATE INDEX IF NOT EXISTS modules_by_staff ON modules(lecturer_id,term);
CREATE INDEX IF NOT EXISTS absence_by_session ON absence_requests(session_id,status);
CREATE OR REPLACE VIEW class_results AS
SELECT r.session_id,r.student_id,s.module_id,s.starts_at,
(s.closed_at IS NOT NULL OR s.ends_at<=now()) AND NOT s.cancelled AS finished,
CASE WHEN s.cancelled THEN 'cancelled' ELSE COALESCE(a.status,CASE WHEN s.closed_at IS NOT NULL OR s.ends_at<=now() THEN 'absent' ELSE 'open' END) END AS status
FROM roster_members r JOIN class_sessions s ON s.id=r.session_id LEFT JOIN attendance a USING(session_id,student_id);
INSERT INTO revisions VALUES(4) ON CONFLICT DO NOTHING;
REVOKE ALL ON notices,student_cases,duties,teaching_rules FROM PUBLIC,edutend_app;
GRANT SELECT,INSERT,UPDATE ON student_cases,teaching_rules TO edutend_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON notices,duties TO edutend_app;
SELECT version FROM revisions ORDER BY version;
COMMIT;

BEGIN;
CREATE TABLE IF NOT EXISTS institutions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(name) BETWEEN 2 AND 150));
CREATE TABLE IF NOT EXISTS users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),institution_id uuid NOT NULL REFERENCES institutions(id),email text UNIQUE NOT NULL CHECK(email=lower(email)),name text NOT NULL,role text NOT NULL CHECK(role IN ('admin','lecturer','student')),password_hash text NOT NULL,must_change boolean NOT NULL DEFAULT true,active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS login_limits(key text PRIMARY KEY,attempts int NOT NULL,until_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS auth_sessions(token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS modules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),institution_id uuid NOT NULL REFERENCES institutions(id),code text NOT NULL,title text NOT NULL,department text NOT NULL,term text NOT NULL,lecturer_id uuid NOT NULL REFERENCES users(id),UNIQUE(institution_id,code,term));
CREATE TABLE IF NOT EXISTS enrolments(module_id uuid REFERENCES modules(id),student_id uuid REFERENCES users(id),PRIMARY KEY(module_id,student_id));
CREATE TABLE IF NOT EXISTS class_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),module_id uuid NOT NULL REFERENCES modules(id),label text NOT NULL,starts_at timestamptz NOT NULL DEFAULT now(),ends_at timestamptz NOT NULL,closed_at timestamptz,secret text NOT NULL,late_after timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS attendance(session_id uuid REFERENCES class_sessions(id),student_id uuid REFERENCES users(id),status text NOT NULL CHECK(status IN ('present','late','absent','excused')),recorded_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(session_id,student_id));
CREATE TABLE IF NOT EXISTS absence_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid NOT NULL REFERENCES class_sessions(id),student_id uuid NOT NULL REFERENCES users(id),reason text NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(session_id,student_id));
CREATE TABLE IF NOT EXISTS audit_logs(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,institution_id uuid NOT NULL REFERENCES institutions(id),actor_id uuid NOT NULL REFERENCES users(id),action text NOT NULL,details jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS sessions_module_idx ON class_sessions(module_id,starts_at);
CREATE INDEX IF NOT EXISTS enrolments_student_idx ON enrolments(student_id);
CREATE INDEX IF NOT EXISTS auth_expiry_idx ON auth_sessions(expires_at);
CREATE INDEX IF NOT EXISTS audit_institution_idx ON audit_logs(institution_id,created_at);

ALTER TABLE institutions ADD COLUMN IF NOT EXISTS target int NOT NULL DEFAULT 75 CHECK(target BETWEEN 1 AND 100);
ALTER TABLE enrolments ADD COLUMN IF NOT EXISTS joined_at timestamptz;
ALTER TABLE enrolments ALTER COLUMN joined_at SET DEFAULT now();
ALTER TABLE enrolments ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;
ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS reconstructed boolean NOT NULL DEFAULT true;
ALTER TABLE class_sessions ALTER COLUMN reconstructed SET DEFAULT false;
CREATE TABLE IF NOT EXISTS roster_members(session_id uuid REFERENCES class_sessions, student_id uuid REFERENCES users, PRIMARY KEY(session_id,student_id));
CREATE INDEX IF NOT EXISTS roster_student ON roster_members(student_id,session_id);
-- Only reconstruct pre-upgrade sessions once. Unknown dates remain null.
CREATE TABLE IF NOT EXISTS revisions(version int PRIMARY KEY);
WITH first_run AS (INSERT INTO revisions VALUES(3) ON CONFLICT DO NOTHING RETURNING version)
INSERT INTO roster_members SELECT s.id,e.student_id FROM first_run,class_sessions s JOIN enrolments e ON e.module_id=s.module_id WHERE s.reconstructed
UNION SELECT a.session_id,a.student_id FROM attendance a,first_run ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION capture_class() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO roster_members SELECT NEW.id,student_id FROM enrolments WHERE module_id=NEW.module_id AND withdrawn_at IS NULL AND (joined_at IS NULL OR joined_at<=NEW.starts_at);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS snapshot_class ON class_sessions;
CREATE TRIGGER snapshot_class AFTER INSERT ON class_sessions FOR EACH ROW EXECUTE FUNCTION capture_class();
CREATE TABLE IF NOT EXISTS timetable(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),module_id uuid REFERENCES modules NOT NULL,label text NOT NULL,room text NOT NULL,starts_at timestamptz NOT NULL,session_id uuid UNIQUE REFERENCES class_sessions);
CREATE TABLE IF NOT EXISTS followups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),module_id uuid REFERENCES modules NOT NULL,student_id uuid REFERENCES users NOT NULL,author uuid REFERENCES users NOT NULL,note text NOT NULL,state text NOT NULL CHECK(state IN ('Open','Resolved')),created_at timestamptz DEFAULT now());
CREATE OR REPLACE VIEW class_results AS
SELECT r.session_id,r.student_id,s.module_id,s.starts_at,
s.closed_at IS NOT NULL OR s.ends_at<=now() AS finished,
COALESCE(a.status,CASE WHEN s.closed_at IS NOT NULL OR s.ends_at<=now() THEN 'absent' ELSE 'open' END) status
FROM roster_members r JOIN class_sessions s ON s.id=r.session_id LEFT JOIN attendance a USING(session_id,student_id);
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
ALTER TABLE users ADD COLUMN IF NOT EXISTS campus_id varchar(48);
CREATE UNIQUE INDEX IF NOT EXISTS campus_identifier ON users(institution_id,lower(campus_id)) WHERE campus_id IS NOT NULL;
ALTER TABLE timetable ADD COLUMN IF NOT EXISTS kind text CHECK(kind IN ('Lecture','Tutorial','Practical','Placement'));
ALTER TABLE followups ADD COLUMN IF NOT EXISTS due date;
CREATE INDEX IF NOT EXISTS case_queue ON student_cases(institution_id,stage,due);
CREATE INDEX IF NOT EXISTS timetable_module ON timetable(module_id,starts_at);
CREATE INDEX IF NOT EXISTS followup_lookup ON followups(module_id,created_at DESC);
INSERT INTO revisions VALUES(6) ON CONFLICT DO NOTHING;
COMMIT;

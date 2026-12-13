-- Sunrise Grammar School: full schema. Safe to run again at any time
-- (every statement is IF NOT EXISTS), so it also repairs an older database
-- that is missing the posts / attendance / exams / marks / fees tables.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,            -- phone (01XXXXXXXXX) or school ID
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','teacher','student','guardian')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','pending','active','disabled')),
  hash TEXT, salt TEXT
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS attempts (login TEXT PRIMARY KEY, fails INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS classes (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS subjects (id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES classes(id), name TEXT NOT NULL, teacher_id INTEGER REFERENCES users(id));
CREATE TABLE IF NOT EXISTS students (user_id INTEGER PRIMARY KEY REFERENCES users(id), class_id INTEGER NOT NULL REFERENCES classes(id), section TEXT, roll INTEGER, consent_date TEXT);
CREATE TABLE IF NOT EXISTS guardian_child (guardian_id INTEGER REFERENCES users(id), student_id INTEGER REFERENCES users(id), PRIMARY KEY (guardian_id, student_id));
CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, class_id INTEGER, subject_id INTEGER, author_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT, video TEXT, day TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS attendance (student_id INTEGER, day TEXT, status TEXT CHECK (status IN ('P','A','L')), by_id INTEGER, PRIMARY KEY (student_id, day));
CREATE TABLE IF NOT EXISTS exams (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, published INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS marks (exam_id INTEGER, student_id INTEGER, subject_id INTEGER, score REAL, by_id INTEGER, at TEXT, PRIMARY KEY (exam_id, student_id, subject_id));
CREATE TABLE IF NOT EXISTS fees (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, title TEXT NOT NULL, amount REAL NOT NULL, paid_on TEXT, method TEXT, by_id INTEGER);
CREATE INDEX IF NOT EXISTS posts_kind_day ON posts (kind, day DESC, id DESC);
CREATE INDEX IF NOT EXISTS subjects_teacher ON subjects (teacher_id);
CREATE INDEX IF NOT EXISTS students_class ON students (class_id);
CREATE INDEX IF NOT EXISTS fees_student ON fees (student_id);

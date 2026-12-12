CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,            -- phone (01XXXXXXXXX) or school ID
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','teacher','student','guardian')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','pending','active','disabled')),
  hash TEXT, salt TEXT
);
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE attempts (login TEXT PRIMARY KEY, fails INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE classes (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE subjects (id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES classes(id), name TEXT NOT NULL, teacher_id INTEGER REFERENCES users(id));
CREATE TABLE students (user_id INTEGER PRIMARY KEY REFERENCES users(id), class_id INTEGER NOT NULL REFERENCES classes(id), section TEXT, roll INTEGER, consent_date TEXT);
CREATE TABLE guardian_child (guardian_id INTEGER REFERENCES users(id), student_id INTEGER REFERENCES users(id), PRIMARY KEY (guardian_id, student_id));

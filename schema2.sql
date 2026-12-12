CREATE TABLE posts (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, class_id INTEGER, subject_id INTEGER, author_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT, video TEXT, day TEXT NOT NULL);
CREATE TABLE attendance (student_id INTEGER, day TEXT, status TEXT CHECK (status IN ('P','A','L')), by_id INTEGER, PRIMARY KEY (student_id, day));
CREATE TABLE exams (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, published INTEGER NOT NULL DEFAULT 0);
CREATE TABLE marks (exam_id INTEGER, student_id INTEGER, subject_id INTEGER, score REAL, by_id INTEGER, at TEXT, PRIMARY KEY (exam_id, student_id, subject_id));
CREATE TABLE fees (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, title TEXT NOT NULL, amount REAL NOT NULL, paid_on TEXT, method TEXT, by_id INTEGER);

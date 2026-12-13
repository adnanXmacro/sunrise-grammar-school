// DEV ONLY: prints SQL that fills a LOCAL database with demo accounts and data.
// Usage: npm run db:local && npm run seed:local   (never run this against the remote database)
// All demo accounts use the password: sunrise123
import { pbkdf2Sync, randomBytes } from 'node:crypto';

const pass = 'sunrise123';
const hash = salt => pbkdf2Sync(pass, salt, 100000, 32, 'sha256').toString('hex'); // matches src/worker.js
const user = (id, login, name, role) => {
  const salt = randomBytes(16).toString('hex');
  return `INSERT OR REPLACE INTO users (id,login,name,role,status,hash,salt) VALUES (${id},'${login}','${name}','${role}','active','${hash(salt)}','${salt}');`;
};
const day = n => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const q = s => s.replace(/'/g, "''");

const sql = [
  'DELETE FROM sessions; DELETE FROM attempts; DELETE FROM posts; DELETE FROM attendance; DELETE FROM marks; DELETE FROM exams; DELETE FROM fees; DELETE FROM guardian_child; DELETE FROM students; DELETE FROM subjects; DELETE FROM classes; DELETE FROM users;',
  user(1, '01700000001', 'Rahima Akter (Admin)', 'admin'),
  user(2, '01700000002', 'Mr. Karim Hossain', 'teacher'),
  user(3, '01700000005', 'Ms. Nasrin Sultana', 'teacher'),
  user(10, '01700000003', 'Tahmid Rahman', 'student'),
  user(11, '01700000006', 'Mim Chowdhury', 'student'),
  user(12, '01700000007', 'Arif Hasan', 'student'),
  user(20, '01700000004', 'Mrs. Rahman (Guardian)', 'guardian'),
  `INSERT INTO users (id,login,name,role,status) VALUES (30,'01700000008','New Teacher (invited)','teacher','invited'),(31,'01700000009','Waiting Parent','guardian','pending');`,
  `INSERT INTO classes (id,name) VALUES (1,'Class Six'),(2,'Class Seven');`,
  `INSERT INTO subjects (id,class_id,name,teacher_id) VALUES (1,1,'Mathematics',2),(2,1,'English',3),(3,1,'Science',2),(4,2,'Mathematics',2),(5,2,'Bangla',NULL);`,
  `INSERT INTO students (user_id,class_id,section,roll,consent_date) VALUES (10,1,'A',1,'2026-01-05'),(11,1,'A',2,'2026-01-05'),(12,2,'B',1,'2026-01-06');`,
  `INSERT INTO guardian_child VALUES (20,10);`,
  `INSERT INTO posts (kind,class_id,subject_id,author_id,title,body,video,day) VALUES
    ('video',1,1,2,'Fractions made easy','Chapter 3 · watch before Sunday''s class.','dQw4w9WgXcQ','${day(1)}'),
    ('video',1,3,2,'Photosynthesis explained','Short overview, take notes.','jNQXAC9IVRw','${day(3)}'),
    ('homework',1,1,2,'Exercise 3.2, questions 1 to 10','Show all working. Submit on Sunday.',NULL,'${day(0)}'),
    ('homework',1,2,3,'Write a paragraph: My best friend','100 words, neat handwriting.',NULL,'${day(2)}'),
    ('notice',NULL,NULL,1,'Winter break','School will be closed from 24 December to 1 January. Classes resume on 2 January.',NULL,'${day(1)}'),
    ('notice',1,NULL,1,'Parent meeting, Class Six','Friday at 10:00 AM in the main hall. Please attend.',NULL,'${day(4)}'),
    ('timetable',1,NULL,1,'Class Six timetable','Sun: Math, English, Science\nMon: Bangla, English, Math\nTue: Science, Math, ICT',NULL,'${day(10)}');`,
  ...Array.from({ length: 12 }, (_, i) => `INSERT INTO attendance VALUES (10,'${day(i + 1)}','${i === 3 ? 'A' : i === 7 ? 'L' : 'P'}',2),(11,'${day(i + 1)}','P',2);`),
  `INSERT INTO exams (id,name,published) VALUES (1,'Half Yearly 2026',1),(2,'Annual 2026',0);`,
  `INSERT INTO marks VALUES (1,10,1,86,2,'x'),(1,10,2,74,3,'x'),(1,10,3,68,2,'x'),(1,11,1,55,2,'x'),(1,11,2,81,3,'x'),(1,11,3,47,2,'x');`,
  `INSERT INTO fees (student_id,title,amount,paid_on,method,by_id) VALUES (10,'January tuition',1500,'${day(30)}','bKash',1),(10,'February tuition',1500,NULL,NULL,NULL),(11,'January tuition',1500,NULL,NULL,NULL),(12,'January tuition',1800,'${day(20)}','Cash',1);`,
].join('\n');
console.log(sql);

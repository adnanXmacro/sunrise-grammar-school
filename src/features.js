const out = (d, status = 200) => Response.json(d, { status, headers: { 'Cache-Control': 'no-store' } });
const no = (error = 'Not allowed.', status = 403) => out({ error }, status);
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Dhaka
const grade = s => s >= 80 ? 5 : s >= 70 ? 4 : s >= 60 ? 3.5 : s >= 50 ? 3 : s >= 40 ? 2 : s >= 33 ? 1 : 0;

export async function features(url, req, me, body, q, db) {
  const path = url.pathname.slice(7), post = req.method === 'POST', p = url.searchParams;
  const all = async (sql, ...a) => (await q(sql, ...a).all()).results;
  const admin = me.role === 'admin', teacher = me.role === 'teacher';
  const kids = me.role === 'student' ? [me.id]
    : me.role === 'guardian' ? (await all('SELECT student_id i FROM guardian_child WHERE guardian_id=?', me.id)).map(r => r.i) : [];
  const classes = admin ? await all('SELECT id, name FROM classes')
    : teacher ? await all('SELECT DISTINCT c.id, c.name FROM classes c JOIN subjects s ON s.class_id=c.id WHERE s.teacher_id=?', me.id)
    : await all('SELECT DISTINCT c.id, c.name FROM classes c JOIN students s ON s.class_id=c.id WHERE s.user_id IN (SELECT value FROM json_each(?))', JSON.stringify(kids));
  const subjects = admin ? await all('SELECT s.id, s.class_id, c.name || \' \' || s.name AS name FROM subjects s JOIN classes c ON c.id=s.class_id')
    : teacher ? await all('SELECT s.id, s.class_id, c.name || \' \' || s.name AS name FROM subjects s JOIN classes c ON c.id=s.class_id WHERE s.teacher_id=?', me.id) : [];
  const roster = cls => all('SELECT u.id, u.name, s.roll FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=? ORDER BY s.roll', cls);

  if (path === 'lists') return out({ classes, subjects, today: today(), exams: await all('SELECT * FROM exams ORDER BY id DESC') });

  if (path === 'posts' && !post) {
    const rows = await all(`SELECT p.*, u.name AS author, c.name AS class, s.name AS subject FROM posts p JOIN users u ON u.id=p.author_id
      LEFT JOIN classes c ON c.id=p.class_id LEFT JOIN subjects s ON s.id=p.subject_id
      WHERE p.kind=? AND (p.class_id IS NULL OR p.class_id IN (SELECT value FROM json_each(?))) ORDER BY p.day DESC, p.id DESC LIMIT 100`,
      p.get('kind'), JSON.stringify(classes.map(c => c.id)));
    return out(rows.map(r => ({ ...r, mine: admin || r.author_id === me.id })));
  }
  if (path === 'posts') {
    const { kind } = body, title = String(body.title || '').trim().slice(0, 120);
    const lesson = kind === 'video' || kind === 'homework';
    if (!lesson && !['notice', 'timetable'].includes(kind)) return no('Unknown type.', 400);
    const subject = lesson ? subjects.find(s => s.id === Number(body.subject_id)) : null;
    if (lesson ? !subject : !admin) return no();
    const cls = lesson ? subject.class_id : Number(body.class_id) || null;
    const video = String(body.url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/)?.[1] || null;
    if (!title || (kind === 'video' && !video)) return no('Add a title and a valid YouTube link.', 400);
    await q('INSERT INTO posts (kind,class_id,subject_id,author_id,title,body,video,day) VALUES (?,?,?,?,?,?,?,?)',
      kind, cls, subject?.id ?? null, me.id, title, String(body.body || '').slice(0, 3000), video, today()).run();
    return out({ ok: true });
  }
  if (path === 'delete' && post) {
    await q('DELETE FROM posts WHERE id=? AND (author_id=? OR ?=1)', Number(body.id), me.id, admin ? 1 : 0).run();
    return out({ ok: true });
  }

  if (path === 'roll') {
    const cls = Number(post ? body.class_id : p.get('class_id')), day = String(post ? body.day : p.get('day'));
    if (!(admin || teacher) || !classes.some(c => c.id === cls)) return no();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today()) return no('Choose a valid date.', 400);
    const list = await roster(cls);
    if (post) {
      const rows = list.filter(s => ['P', 'A', 'L'].includes(body.marks?.[s.id]))
        .map(s => q('INSERT OR REPLACE INTO attendance VALUES (?,?,?,?)', s.id, day, body.marks[s.id], me.id));
      if (rows.length) await db.batch(rows);
      return out({ ok: true });
    }
    const saved = await all('SELECT student_id, status FROM attendance WHERE day=?', day);
    return out(list.map(s => ({ ...s, value: saved.find(a => a.student_id === s.id)?.status || 'P' })));
  }

  if (path === 'sheet') {
    const exam = Number(post ? body.exam_id : p.get('exam_id'));
    const subject = subjects.find(s => s.id === Number(post ? body.subject_id : p.get('subject_id')));
    const e = await q('SELECT * FROM exams WHERE id=?', exam).first();
    if (!subject || !e) return no();
    const list = await roster(subject.class_id);
    if (post) {
      if (e.published) return no('Results are published and locked.');
      const rows = [];
      for (const s of list) {
        const v = body.marks?.[s.id];
        if (v === undefined || v === '') continue;
        if (!(Number(v) >= 0 && Number(v) <= 100)) return no('Marks must be 0 to 100.', 400);
        rows.push(q('INSERT OR REPLACE INTO marks VALUES (?,?,?,?,?,?)', exam, s.id, subject.id, Number(v), me.id, new Date().toISOString()));
      }
      if (rows.length) await db.batch(rows);
      return out({ ok: true });
    }
    const saved = await all('SELECT student_id, score FROM marks WHERE exam_id=? AND subject_id=?', exam, subject.id);
    return out(list.map(s => ({ ...s, value: saved.find(m => m.student_id === s.id)?.score ?? '' })));
  }

  if (path === 'exam' && post) {
    if (!admin) return no();
    if (body.id) await q('UPDATE exams SET published=1-published WHERE id=?', Number(body.id)).run();
    else if (String(body.name || '').trim()) await q('INSERT OR IGNORE INTO exams (name) VALUES (?)', body.name.trim()).run();
    return out({ ok: true });
  }

  if (path === 'record') {
    const result = [];
    for (const id of kids) {
      const user = await q('SELECT u.name, s.class_id FROM users u JOIN students s ON s.user_id=u.id WHERE u.id=?', id).first();
      if (!user) continue;
      const attendance = await all('SELECT day, status FROM attendance WHERE student_id=? ORDER BY day DESC LIMIT 60', id);
      const fees = await all('SELECT title, amount, paid_on, method FROM fees WHERE student_id=? ORDER BY id DESC', id);
      const marks = await all(`SELECT e.name AS exam, s.name AS subject, m.score FROM marks m JOIN exams e ON e.id=m.exam_id AND e.published=1
        JOIN subjects s ON s.id=m.subject_id WHERE m.student_id=? ORDER BY e.id DESC, s.name`, id);
      const total = (await q('SELECT COUNT(*) n FROM subjects WHERE class_id=?', user.class_id).first()).n;
      const results = [...new Set(marks.map(m => m.exam))].map(exam => {
        const rows = marks.filter(m => m.exam === exam), points = rows.map(m => grade(m.score));
        const gpa = rows.length < total ? 'incomplete' : points.includes(0) ? '0.00' : (points.reduce((a, b) => a + b, 0) / total).toFixed(2);
        return { exam, gpa, rows };
      });
      result.push({ name: user.name, attendance, fees, results });
    }
    return out(result);
  }

  if (path === 'fees') {
    if (!admin) return no();
    if (!post) return out(await all('SELECT f.*, u.name FROM fees f JOIN users u ON u.id=f.student_id ORDER BY f.paid_on IS NOT NULL, f.id DESC LIMIT 200'));
    if (body.id) {
      await q('UPDATE fees SET paid_on=?, method=?, by_id=? WHERE id=? AND paid_on IS NULL', today(), String(body.method), me.id, Number(body.id)).run();
    } else {
      const title = String(body.title || '').trim(), amount = Number(body.amount);
      if (!title || !(amount > 0)) return no('Enter a title and amount.', 400);
      await q('INSERT INTO fees (student_id,title,amount,by_id) SELECT user_id,?,?,? FROM students WHERE class_id=?', title, amount, me.id, Number(body.class_id)).run();
    }
    return out({ ok: true });
  }
  return no('Not found.', 404);
}

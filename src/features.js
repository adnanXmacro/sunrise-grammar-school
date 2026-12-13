// Feature endpoints, mounted at /api/x/*
// Notices, lessons, homework, timetable, attendance, marks, exams, fees, records and the home summary.
const out = (d, status = 200) => Response.json(d, { status, headers: { 'Cache-Control': 'no-store' } });
const no = (error = 'Not allowed.', status = 403) => out({ error }, status);
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Dhaka (UTC+6)
const grade = s => s >= 80 ? 5 : s >= 70 ? 4 : s >= 60 ? 3.5 : s >= 50 ? 3 : s >= 40 ? 2 : s >= 33 ? 1 : 0;
const ID = /^[\w-]{11}$/;

// Accepts youtu.be, youtube.com/watch, /shorts, /live, /embed and m./music. hosts, with or without https://
export function youtubeId(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.split('/')[1];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = u.pathname === '/watch' ? u.searchParams.get('v')
        : u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/)?.[1];
    }
    return ID.test(id || '') ? id : null;
  } catch { return null; }
}

export async function features(url, req, me, body, q, db) {
  const path = url.pathname.slice(7), post = req.method === 'POST', p = url.searchParams;
  const all = async (sql, ...a) => (await q(sql, ...a).all()).results;
  const admin = me.role === 'admin', teacher = me.role === 'teacher', staff = admin || teacher;

  // Lazy lookups: each one runs at most once, and only when an endpoint needs it.
  const memo = fn => { let v; return () => v ??= fn(); };
  const kids = memo(async () => me.role === 'student' ? [me.id]
    : me.role === 'guardian' ? (await all('SELECT student_id i FROM guardian_child WHERE guardian_id=?', me.id)).map(r => r.i) : []);
  const classes = memo(async () => admin ? all('SELECT id, name FROM classes ORDER BY id')
    : teacher ? all('SELECT DISTINCT c.id, c.name FROM classes c JOIN subjects s ON s.class_id=c.id WHERE s.teacher_id=? ORDER BY c.id', me.id)
    : all('SELECT DISTINCT c.id, c.name FROM classes c JOIN students s ON s.class_id=c.id WHERE s.user_id IN (SELECT value FROM json_each(?)) ORDER BY c.id', JSON.stringify(await kids())));
  const subjects = memo(async () => admin ? all("SELECT s.id, s.class_id, c.name || ' ' || s.name AS name FROM subjects s JOIN classes c ON c.id=s.class_id ORDER BY c.id, s.name")
    : teacher ? all("SELECT s.id, s.class_id, c.name || ' ' || s.name AS name FROM subjects s JOIN classes c ON c.id=s.class_id WHERE s.teacher_id=? ORDER BY c.id, s.name", me.id) : []);
  const roster = cls => all('SELECT u.id, u.name, s.roll FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=? ORDER BY s.roll, u.name', cls);
  const feed = async (kind, limit = 100) => {
    const rows = await all(`SELECT p.id, p.kind, p.class_id, p.subject_id, p.author_id, p.title, p.body, p.video, p.day,
        u.name AS author, c.name AS class, s.name AS subject FROM posts p JOIN users u ON u.id=p.author_id
      LEFT JOIN classes c ON c.id=p.class_id LEFT JOIN subjects s ON s.id=p.subject_id
      WHERE p.kind=? AND (p.class_id IS NULL OR p.class_id IN (SELECT value FROM json_each(?)))
      ORDER BY p.day DESC, p.id DESC LIMIT ?`,
      kind, JSON.stringify((await classes()).map(c => c.id)), limit);
    return rows.map(r => ({ ...r, mine: admin || r.author_id === me.id }));
  };

  if (path === 'lists') {
    return out({ classes: await classes(), subjects: await subjects(), today: today(), exams: await all('SELECT * FROM exams ORDER BY id DESC') });
  }

  if (path === 'home') {
    const ids = JSON.stringify(await kids());
    const data = { today: today(), notices: await feed('notice', 3), videos: await feed('video', 3), homework: await feed('homework', 3) };
    if (admin) {
      const n = await q(`SELECT
        (SELECT COUNT(*) FROM users WHERE status='pending') AS pending,
        (SELECT COUNT(*) FROM users WHERE status='active' AND role='student') AS students,
        (SELECT COUNT(*) FROM users WHERE status='active' AND role='teacher') AS teachers,
        (SELECT COUNT(*) FROM fees WHERE paid_on IS NULL) AS dues,
        (SELECT COALESCE(SUM(amount),0) FROM fees WHERE paid_on IS NULL) AS due_total`).first();
      data.stats = n;
    } else if (teacher) {
      data.stats = { subjects: (await subjects()).length, classes: (await classes()).length };
    } else {
      const since = new Date(Date.now() + 6 * 3600e3 - 30 * 86400e3).toISOString().slice(0, 10);
      const kidRows = await all(`SELECT u.id, u.name, c.name AS class, st.section, st.roll,
          (SELECT COUNT(*) FROM attendance a WHERE a.student_id=u.id AND a.day>=? AND a.status='P') AS present,
          (SELECT COUNT(*) FROM attendance a WHERE a.student_id=u.id AND a.day>=? AND a.status='A') AS absent,
          (SELECT COUNT(*) FROM attendance a WHERE a.student_id=u.id AND a.day>=? AND a.status='L') AS late,
          (SELECT COALESCE(SUM(f.amount),0) FROM fees f WHERE f.student_id=u.id AND f.paid_on IS NULL) AS due
        FROM users u JOIN students st ON st.user_id=u.id JOIN classes c ON c.id=st.class_id
        WHERE u.id IN (SELECT value FROM json_each(?)) ORDER BY u.name`, since, since, since, ids);
      data.kids = kidRows;
    }
    return out(data);
  }

  if (path === 'posts' && !post) return out(await feed(String(p.get('kind') || '')));

  if (path === 'posts') {
    const { kind } = body, title = String(body.title || '').trim().slice(0, 120);
    const lesson = kind === 'video' || kind === 'homework';
    if (!lesson && !['notice', 'timetable'].includes(kind)) return no('Unknown post type.', 400);
    if (!(lesson ? staff : admin)) return no('Only ' + (lesson ? 'teachers and the school office' : 'the school office') + ' can post this.');
    if (!title) return no('Please add a title.', 400);

    let cls = null, subjectId = null;
    if (lesson) {
      const subject = (await subjects()).find(s => s.id === Number(body.subject_id));
      if (!subject) return no('Choose the class and subject first.', 400);
      cls = subject.class_id; subjectId = subject.id;
    } else cls = Number(body.class_id) || null;

    const link = String(body.url || '').trim(), video = link ? youtubeId(link) : null;
    if (kind === 'video' && !video) return no(link ? 'That does not look like a YouTube link. Paste the link from the YouTube Share button.' : 'Paste the YouTube link for this lesson.', 400);
    if (link && !video) return no('That does not look like a YouTube link.', 400);
    const text = String(body.body || '').slice(0, 3000);

    if (body.id) { // edit an existing post
      const r = await q('UPDATE posts SET class_id=?, subject_id=?, title=?, body=?, video=? WHERE id=? AND kind=? AND (author_id=? OR ?=1)',
        cls, subjectId, title, text, video, Number(body.id), kind, me.id, admin ? 1 : 0).run();
      return r.meta.changes ? out({ ok: true }) : no('You can only edit your own posts.');
    }
    await q('INSERT INTO posts (kind,class_id,subject_id,author_id,title,body,video,day) VALUES (?,?,?,?,?,?,?,?)',
      kind, cls, subjectId, me.id, title, text, video, today()).run();
    return out({ ok: true });
  }
  if (path === 'delete' && post) {
    await q('DELETE FROM posts WHERE id=? AND (author_id=? OR ?=1)', Number(body.id), me.id, admin ? 1 : 0).run();
    return out({ ok: true });
  }

  if (path === 'roll') {
    const cls = Number(post ? body.class_id : p.get('class_id')), day = String(post ? body.day : p.get('day'));
    if (!staff || !(await classes()).some(c => c.id === cls)) return no();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today()) return no('Choose a valid date (not in the future).', 400);
    const list = await roster(cls);
    if (post) {
      const rows = list.filter(s => ['P', 'A', 'L'].includes(body.marks?.[s.id]))
        .map(s => q('INSERT OR REPLACE INTO attendance VALUES (?,?,?,?)', s.id, day, body.marks[s.id], me.id));
      if (rows.length) await db.batch(rows);
      return out({ ok: true, saved: rows.length });
    }
    const saved = await all('SELECT student_id, status FROM attendance WHERE day=? AND student_id IN (SELECT user_id FROM students WHERE class_id=?)', day, cls);
    const seen = new Map(saved.map(a => [a.student_id, a.status]));
    return out({ taken: saved.length > 0, students: list.map(s => ({ ...s, value: seen.get(s.id) || 'P' })) });
  }

  if (path === 'sheet') {
    const exam = Number(post ? body.exam_id : p.get('exam_id'));
    const subject = (await subjects()).find(s => s.id === Number(post ? body.subject_id : p.get('subject_id')));
    const e = await q('SELECT * FROM exams WHERE id=?', exam).first();
    if (!subject || !e) return no('Choose an exam and a class/subject.', 400);
    const list = await roster(subject.class_id);
    if (post) {
      if (e.published) return no('Results are published and locked.');
      const rows = [];
      for (const s of list) {
        const v = body.marks?.[s.id];
        if (v === undefined || v === null || v === '') continue;
        if (!(Number(v) >= 0 && Number(v) <= 100)) return no(`Marks for ${s.name} must be between 0 and 100.`, 400);
        rows.push(q('INSERT OR REPLACE INTO marks VALUES (?,?,?,?,?,?)', exam, s.id, subject.id, Number(v), me.id, new Date().toISOString()));
      }
      if (rows.length) await db.batch(rows);
      return out({ ok: true, saved: rows.length });
    }
    const saved = await all('SELECT student_id, score FROM marks WHERE exam_id=? AND subject_id=?', exam, subject.id);
    const seen = new Map(saved.map(m => [m.student_id, m.score]));
    return out({ locked: !!e.published, students: list.map(s => ({ ...s, value: seen.get(s.id) ?? '' })) });
  }

  if (path === 'exam' && post) {
    if (!admin) return no();
    if (body.id) await q('UPDATE exams SET published=1-published WHERE id=?', Number(body.id)).run();
    else if (String(body.name || '').trim()) {
      const r = await q('INSERT OR IGNORE INTO exams (name) VALUES (?)', String(body.name).trim().slice(0, 80)).run();
      if (!r.meta.changes) return no('That exam already exists.', 400);
    } else return no('Enter an exam name.', 400);
    return out({ ok: true });
  }

  if (path === 'record') {
    const result = [];
    for (const id of await kids()) {
      const user = await q('SELECT u.name, s.class_id FROM users u JOIN students s ON s.user_id=u.id WHERE u.id=?', id).first();
      if (!user) continue;
      const attendance = await all('SELECT day, status FROM attendance WHERE student_id=? ORDER BY day DESC LIMIT 90', id);
      const fees = await all('SELECT title, amount, paid_on, method FROM fees WHERE student_id=? ORDER BY id DESC', id);
      const marks = await all(`SELECT e.name AS exam, s.name AS subject, m.score FROM marks m JOIN exams e ON e.id=m.exam_id AND e.published=1
        JOIN subjects s ON s.id=m.subject_id WHERE m.student_id=? ORDER BY e.id DESC, s.name`, id);
      const total = (await q('SELECT COUNT(*) n FROM subjects WHERE class_id=?', user.class_id).first()).n;
      const results = [...new Set(marks.map(m => m.exam))].map(exam => {
        const rows = marks.filter(m => m.exam === exam).map(m => ({ ...m, grade: grade(m.score) })), points = rows.map(m => m.grade);
        const gpa = rows.length < total ? 'incomplete' : points.includes(0) ? '0.00' : (points.reduce((a, b) => a + b, 0) / total).toFixed(2);
        return { exam, gpa, rows };
      });
      result.push({ id, name: user.name, attendance, fees, results });
    }
    return out(result);
  }

  if (path === 'fees') {
    if (!admin) return no();
    if (!post) return out(await all('SELECT f.*, u.name FROM fees f JOIN users u ON u.id=f.student_id ORDER BY f.paid_on IS NOT NULL, f.id DESC LIMIT 300'));
    if (body.id) {
      if (!['Cash', 'bKash', 'Nagad', 'Bank'].includes(body.method)) return no('Choose how it was paid.', 400);
      await q('UPDATE fees SET paid_on=?, method=?, by_id=? WHERE id=? AND paid_on IS NULL', today(), body.method, me.id, Number(body.id)).run();
    } else {
      const title = String(body.title || '').trim().slice(0, 100), amount = Number(body.amount);
      if (!title || !(amount > 0)) return no('Enter a title and an amount.', 400);
      const r = await q('INSERT INTO fees (student_id,title,amount,by_id) SELECT user_id,?,?,? FROM students WHERE class_id=?', title, amount, me.id, Number(body.class_id)).run();
      if (!r.meta.changes) return no('No students in that class yet.', 400);
    }
    return out({ ok: true });
  }
  return no('Not found.', 404);
}

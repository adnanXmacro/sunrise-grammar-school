import { features } from './features.js';
const DAY = 86400, LIFE = 400 * DAY;
const now = () => Math.floor(Date.now() / 1000);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const enc = s => new TextEncoder().encode(s);
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc(s)));
const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const fail = (error, status = 400) => json({ error }, status);
const cookie = (v, age) => ({ 'Set-Cookie': `sid=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}` });

async function hashPass(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc(salt), iterations: 100000 }, key, 256));
}

function cleanLogin(v) {
  const s = String(v || '').trim().toUpperCase().replace(/[\s-]/g, '')
    .replace(/[০-৯]/g, d => d.charCodeAt(0) - 0x09E6);
  const phone = s.match(/^(?:\+?88)?(01\d{9})$/);
  return phone ? phone[1] : s;
}

async function handle(req, env) {
    const path = new URL(req.url).pathname;
    if (!path.startsWith('/api/')) return fail('Not found.', 404);
    const db = env.DB;
    const q = (sql, ...a) => db.prepare(sql).bind(...a);
    let body = {};
    if (req.method === 'POST') {
      if (!req.headers.get('Content-Type')?.startsWith('application/json')) return fail('Bad request');
      body = await req.json().catch(() => null) || {};
    }
    const post = p => req.method === 'POST' && path === p;

    if (post('/api/signup') || post('/api/login')) {
      const login = cleanLogin(body.login), password = String(body.password || '');
      if (!login || password.length < 8 || password.length > 100) return fail('Enter your number and a password of 8 or more characters.');
      const user = await q('SELECT * FROM users WHERE login=?', login).first();

      if (path === '/api/signup') {
        if (user?.status !== 'invited') return fail('Sign-up is not open for this number. Contact the school office.');
        const salt = rand(16);
        await q("UPDATE users SET hash=?, salt=?, status='pending' WHERE id=? AND status='invited'",
          await hashPass(password, salt), salt, user.id).run();
        return json({ message: 'Signed up. Wait for the school to approve you.' });
      }

      const tries = await q('SELECT * FROM attempts WHERE login=?', login).first();
      if (tries && tries.fails >= 5 && tries.until > now()) return fail('Too many tries. Wait 15 minutes.', 429);
      const ok = user?.hash && await hashPass(password, user.salt) === user.hash;
      if (!ok) {
        await q(`INSERT INTO attempts VALUES (?1,1,?2) ON CONFLICT(login) DO UPDATE SET
          fails = CASE WHEN until < ?3 THEN 1 ELSE fails+1 END, until=?2`, login, now() + 900, now()).run();
        return fail('Wrong number or password.', 401);
      }
      if (user.status !== 'active') return fail('Your account is not approved.', 403);
      const token = rand(32);
      await db.batch([
        q('DELETE FROM attempts WHERE login=?', login),
        q('INSERT INTO sessions VALUES (?,?,?)', await sha(token), user.id, now() + LIFE),
      ]);
      return json({ ok: true }, 200, cookie(token, LIFE));
    }

    // Everything below needs a session
    const token = req.headers.get('Cookie')?.match(/(?:^|; )sid=([a-f0-9]{64})/)?.[1];
    const me = token && await q(`SELECT u.id, u.name, u.role, u.login FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token=? AND s.expires>? AND u.status='active'`, await sha(token), now()).first();
    if (!me) return fail('Please log in.', 401);

    if (path === '/api/me') return json(me);
    if (post('/api/logout')) {
      await q('DELETE FROM sessions WHERE token=?', await sha(token)).run();
      return json({ ok: true }, 200, cookie('', 0));
    }

    if (path === '/api/portal') {
      const subjects = `SELECT s.id, s.name, c.name AS class, u.name AS teacher FROM subjects s
        JOIN classes c ON c.id=s.class_id LEFT JOIN users u ON u.id=s.teacher_id`;
      const pupils = `SELECT u.name, c.name AS class, st.section, st.roll, st.class_id FROM students st
        JOIN users u ON u.id=st.user_id JOIN classes c ON c.id=st.class_id`;
      let lines = [];
      if (me.role === 'teacher') {
        const r = await q(subjects + ' WHERE s.teacher_id=? ORDER BY c.id, s.name', me.id).all();
        lines = r.results.map(x => `${x.class}: ${x.name}`);
      } else if (me.role === 'student') {
        const p = await q(pupils + ' WHERE st.user_id=?', me.id).first();
        if (p) {
          const r = await q(subjects + ' WHERE s.class_id=? ORDER BY s.name', p.class_id).all();
          lines = [`${p.class} ${p.section || ''} · Roll ${p.roll || '-'}`,
            ...r.results.map(x => `${x.name}${x.teacher ? ' · ' + x.teacher : ''}`)];
        }
      } else if (me.role === 'guardian') {
        const r = await q(pupils + ' JOIN guardian_child g ON g.student_id=st.user_id WHERE g.guardian_id=?', me.id).all();
        lines = r.results.map(p => `${p.name} · ${p.class} ${p.section || ''} · Roll ${p.roll || '-'}`);
      }
      return json(lines);
    }

    if (path.startsWith('/api/x/')) return features(new URL(req.url), req, me, body, q, db);

    if (path.startsWith('/api/admin/')) {
      if (me.role !== 'admin') return fail('Not allowed.', 403);
      if (path === '/api/admin/users' && req.method === 'GET') {
        const r = await q("SELECT id, login, name, role, status FROM users ORDER BY status='pending' DESC, name").all();
        return json(r.results);
      }
      if (path === '/api/admin/school' && req.method === 'GET') {
        const [classes, subjects, users, students, links] = (await db.batch([
          q('SELECT * FROM classes ORDER BY id'),
          q('SELECT * FROM subjects ORDER BY class_id, name'),
          q("SELECT id, name, login, role FROM users WHERE status<>'disabled' ORDER BY name"),
          q('SELECT * FROM students'),
          q('SELECT * FROM guardian_child'),
        ])).map(r => r.results);
        return json({ classes, subjects, users, students, links });
      }
      const done = r => r.meta.changes ? json({ ok: true }) : fail('Not saved. Check the choices, or it already exists.');
      const text = v => String(v || '').trim().slice(0, 60);
      const teacher = "(SELECT id FROM users WHERE id=? AND role='teacher')";
      if (post('/api/admin/class')) {
        if (!text(body.name)) return fail('Enter a class name.');
        return done(await q('INSERT OR IGNORE INTO classes (name) VALUES (?)', text(body.name)).run());
      }
      if (post('/api/admin/subject')) {
        const name = text(body.name), cls = Number(body.class_id);
        if (!name) return fail('Enter a subject name.');
        return done(await q(`INSERT INTO subjects (class_id, name, teacher_id) SELECT id, ?, ${teacher} FROM classes
          WHERE id=? AND NOT EXISTS (SELECT 1 FROM subjects WHERE class_id=? AND name=?)`,
          name, Number(body.teacher_id), cls, cls, name).run());
      }
      if (post('/api/admin/assign')) {
        return done(await q(`UPDATE subjects SET teacher_id=${teacher} WHERE id=?`,
          Number(body.teacher_id), Number(body.subject_id)).run());
      }
      if (post('/api/admin/student')) {
        const date = String(body.consent_date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Enter the date the guardian signed consent.');
        return done(await q(`INSERT INTO students (user_id, class_id, section, roll, consent_date)
          SELECT u.id, c.id, ?, ?, ? FROM users u, classes c WHERE u.id=? AND u.role='student' AND c.id=?
          ON CONFLICT(user_id) DO UPDATE SET class_id=excluded.class_id, section=excluded.section,
          roll=excluded.roll, consent_date=excluded.consent_date`,
          text(body.section), Number(body.roll) || null, date, Number(body.user_id), Number(body.class_id)).run());
      }
      if (post('/api/admin/admit')) {
        // One step: create the student's account (invited), place them in a class, optionally add/link a guardian.
        const login = cleanLogin(body.login), name = String(body.name || '').trim().slice(0, 100);
        const cls = Number(body.class_id), date = String(body.consent_date || ''), roll = Number(body.roll) || null, section = text(body.section);
        if (!name || !login) return fail('Enter the student’s name and phone number or school ID.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Enter the date the guardian signed consent.');
        if (!(await q('SELECT 1 FROM classes WHERE id=?', cls).first())) return fail('Choose a class.');

        let stu = await q('SELECT id, role FROM users WHERE login=?', login).first();
        if (stu && stu.role !== 'student') return fail(`That number is already used by a ${stu.role}.`);
        if (stu && await q('SELECT 1 FROM students WHERE user_id=?', stu.id).first()) return fail('That student is already admitted. Edit them under Students.');
        if (roll && await q('SELECT 1 FROM students WHERE class_id=? AND IFNULL(section,\'\')=? AND roll=?', cls, section, roll).first())
          return fail(`Roll ${roll} is already taken in that class${section ? ' section ' + section : ''}.`);

        const gLogin = body.guardian_login ? cleanLogin(body.guardian_login) : '', gName = String(body.guardian_name || '').trim().slice(0, 100);
        let guardian = null;
        if (gLogin) {
          guardian = await q('SELECT id, role FROM users WHERE login=?', gLogin).first();
          if (guardian && guardian.role !== 'guardian') return fail(`The guardian number is already used by a ${guardian.role}.`);
          if (!guardian && !gName) return fail('Enter the guardian’s name.');
          if (gLogin === login) return fail('The guardian needs a different number from the student.');
        }

        if (!stu) stu = { id: (await q("INSERT INTO users (login, name, role) VALUES (?,?,'student')", login, name).run()).meta.last_row_id };
        if (gLogin && !guardian) guardian = { id: (await q("INSERT INTO users (login, name, role) VALUES (?,?,'guardian')", gLogin, gName).run()).meta.last_row_id };
        const rows = [q('INSERT INTO students (user_id, class_id, section, roll, consent_date) VALUES (?,?,?,?,?)', stu.id, cls, section, roll, date)];
        if (guardian) rows.push(q('INSERT OR IGNORE INTO guardian_child VALUES (?,?)', guardian.id, stu.id));
        await db.batch(rows);
        return json({ ok: true });
      }
      if (post('/api/admin/link') || post('/api/admin/unlink')) {
        const g = Number(body.guardian_id), s = Number(body.student_id);
        if (path.endsWith('unlink')) return done(await q('DELETE FROM guardian_child WHERE guardian_id=? AND student_id=?', g, s).run());
        return done(await q(`INSERT OR IGNORE INTO guardian_child SELECT g.id, s.id FROM users g, users s
          WHERE g.id=? AND g.role='guardian' AND s.id=? AND s.role='student'`, g, s).run());
      }
      if (post('/api/admin/users')) {
        const login = cleanLogin(body.login), name = String(body.name || '').trim().slice(0, 100);
        if (!login || !name || !['admin', 'teacher', 'student', 'guardian'].includes(body.role)) return fail('Fill in all fields.');
        const r = await q('INSERT OR IGNORE INTO users (login, name, role) VALUES (?,?,?)', login, name, body.role).run();
        return r.meta.changes ? json({ ok: true }) : fail('That number or ID already exists.');
      }
      if (post('/api/admin/action')) {
        const id = Number(body.id);
        if (id === me.id) return fail('You cannot change your own account here.');
        const sql = {
          approve: "UPDATE users SET status='active' WHERE id=? AND status='pending'",
          disable: "UPDATE users SET status='disabled' WHERE id=?",
          reset: "UPDATE users SET status='invited', hash=NULL, salt=NULL WHERE id=?",
        }[body.action];
        if (!sql) return fail('Unknown action.');
        const statements = [q(sql, id)];
        if (body.action !== 'approve') {
          statements.push(q('DELETE FROM sessions WHERE user_id=?', id),
            q('DELETE FROM attempts WHERE login=(SELECT login FROM users WHERE id=?)', id));
        }
        await db.batch(statements);
        return json({ ok: true });
      }
    }
    return fail('Not found.', 404);
}

export default {
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch (e) {
      console.error(e);
      const msg = String(e?.message || e);
      // A missing table means schema.sql has not been run on this database yet.
      return fail(/no such (table|column)/i.test(msg)
        ? 'The database is not set up yet. Run schema.sql (see README).'
        : 'Something went wrong on the server. Please try again.', 500);
    }
  },
};

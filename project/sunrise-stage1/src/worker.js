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

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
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
    const me = token && await q(`SELECT u.id, u.name, u.role FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token=? AND s.expires>? AND u.status='active'`, await sha(token), now()).first();
    if (!me) return fail('Please log in.', 401);

    if (path === '/api/me') return json(me);
    if (post('/api/logout')) {
      await q('DELETE FROM sessions WHERE token=?', await sha(token)).run();
      return json({ ok: true }, 200, cookie('', 0));
    }

    if (path.startsWith('/api/admin/')) {
      if (me.role !== 'admin') return fail('Not allowed.', 403);
      if (path === '/api/admin/users' && req.method === 'GET') {
        const r = await q("SELECT id, login, name, role, status FROM users ORDER BY status='pending' DESC, name").all();
        return json(r.results);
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
  },
};

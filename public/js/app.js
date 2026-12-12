import { el, input, select, card, button, run, toast, api } from './js/ui.js';
import { tools, setAdminCallbacks } from './features.js';

const MENUS = {
  admin: ['Attendance', 'Results', 'Fees', 'Notices'],
  teacher: ['My classes', 'Video lessons', 'Attendance', 'Marks', 'Homework', 'Notices'],
  student: ['Video lessons', 'Homework', 'Attendance', 'Timetable', 'Results', 'Fees'],
  guardian: ['My children', 'Attendance', 'Results', 'Homework', 'Fees', 'Notices']
};

const app = document.getElementById('app');
let currentMe = null;
let navItems = [];

// ---------- Login screen ----------
function loginScreen() {
  const login = input('Phone number or school ID', 'text');
  const pass = input('Password (8 or more)', 'password');
  const data = () => ({ login: login.value, password: pass.value });
  app.innerHTML = '';
  app.append(el('div', { className: 'login-card' },
    el('h2', { textContent: 'Sunrise Grammar School' }),
    el('p', { textContent: 'Sign in to continue' }),
    login, pass,
    button('Log in', async () => {
      try {
        await api('/api/login', data());
        await start();
      } catch (e) { toast(e.message, 'error'); }
    }),
    button('Sign up', async () => {
      try {
        const d = await api('/api/signup', data());
        toast(d.message, 'info');
      } catch (e) { toast(e.message, 'error'); }
    }, 'alt')
  ));
}

// ---------- People (admin user management) ----------
async function people(box) {
  const d = await api('/api/admin/users');
  const name = input('Full name');
  const login = input('Phone number or school ID');
  const role = select('Role', Object.keys(MENUS).map(r => ({ id: r, name: r })));
  const rows = d.map(u => {
    const act = action => async () => {
      if (action !== 'approve' && !confirm(action + ' ' + u.name + '?')) return;
      await api('/api/admin/action', { id: u.id, action });
      await people(box);
    };
    return card(u.name,
      el('div', { textContent: `${u.role} · ${u.login} · ${u.status}` }),
      ...(u.status === 'pending' ? [button('Approve', act('approve'))] : []),
      button('Reset password', act('reset'), 'alt'),
      button('Disable', act('disable'), 'alt')
    );
  });
  box.replaceChildren(
    card('Add a person',
      name, login, role,
      button('Add', async () => {
        await api('/api/admin/users', { name: name.value, login: login.value, role: role.value });
        await people(box);
      })),
    ...rows
  );
}

// ---------- School management (classes/students/guardians) ----------
async function school(box, tab) {
  const d = await api('/api/admin/school');
  const of = role => d.users.filter(u => u.role === role);
  const name = (list, id) => list.find(x => x.id === id)?.name || 'none';
  const save = async (url, data) => {
    await api('/api/admin/' + url, data);
    await school(box, tab);
  };
  if (tab === 'Classes') {
    const cls = input('New class, e.g. Class One');
    const sub = input('Subject, e.g. Bangla');
    const pick = select('Class', d.classes.map(c => ({ id: c.id, name: c.name })));
    const who = select('Teacher', of('teacher').map(t => ({ id: t.id, name: t.name })));
    return box.replaceChildren(
      card('Add a class', cls, button('Add class', () => save('class', { name: cls.value }))),
      card('Add a subject', pick, sub, who, button('Add subject', () => save('subject', { class_id: pick.value, name: sub.value, teacher_id: who.value }))),
      ...d.classes.map(c => card(c.name, ...d.subjects.filter(s => s.class_id === c.id).map(s => {
        const t = select('Change teacher', of('teacher').map(t2 => ({ id: t2.id, name: t2.name })));
        t.onchange = run(() => save('assign', { subject_id: s.id, teacher_id: t.value }));
        return el('div', {}, `${s.name} · ${name(d.users, s.teacher_id)}`, t);
      })))
    );
  }
  if (tab === 'Students') {
    const who = select('Student', of('student').map(s => ({ id: s.id, name: s.name })));
    const cls = select('Class', d.classes.map(c => ({ id: c.id, name: c.name })));
    const section = input('Section');
    const roll = input('Roll', 'number');
    const date = input('', 'date');
    who.onchange = () => {
      const s = d.students.find(x => x.user_id === +who.value) || {};
      cls.value = s.class_id || ''; section.value = s.section || ''; roll.value = s.roll || ''; date.value = s.consent_date || '';
    };
    return box.replaceChildren(
      card('Admit or move a student', who, cls, section, roll,
        el('label', { textContent: 'Guardian consent signed on' }), date,
        button('Save', () => save('student', { user_id: who.value, class_id: cls.value, section: section.value, roll: roll.value, consent_date: date.value }))),
      ...d.students.map(s => card(name(d.users, s.user_id), el('div', { textContent: `${name(d.classes, s.class_id)} ${s.section || ''} · Roll ${s.roll || '-'}` })))
    );
  }
  const g = select('Guardian', of('guardian').map(x => ({ id: x.id, name: x.name })));
  const child = select('Child', of('student').map(x => ({ id: x.id, name: x.name })));
  return box.replaceChildren(
    card('Link a guardian to a child', g, child, button('Link', () => save('link', { guardian_id: g.value, student_id: child.value }))),
    ...d.links.map(l => card(name(d.users, l.guardian_id), el('div', { textContent: 'Child: ' + name(d.users, l.student_id) }),
      button('Remove link', () => save('unlink', l), 'alt')))
  );
}

// Register admin callbacks for features.js tools
setAdminCallbacks(people, (box, tab) => school(box, tab));

// ---------- Shell rendering ----------
async function start() {
  let me;
  try { me = await api('/api/me'); } catch { return loginScreen(); }
  currentMe = me;

  const box = el('div');
  const lines = me.role === 'admin' ? [] : await api('/api/portal');

  // Build nav items from tools
  const toolItems = tools(me, box);
  navItems = toolItems;

  // Render app shell
  app.innerHTML = '';
  app.append(
    el('header', { className: 'app-header' },
      el('span', { className: 'logo', textContent: 'Sunrise Grammar School' }),
      el('div', { className: 'user' },
        el('span', { className: 'user-avatar', textContent: me.name.slice(0, 1).toUpperCase() }),
        el('span', {}, me.name, el('small', { textContent: ' · ' + me.role + ' portal' })),
        button('Log out', async () => {
          await api('/api/logout', {});
          loginScreen();
        }, 'alt')
      )
    ),
    el('div', { className: 'app-body' },
      el('nav', { className: 'app-sidebar' },
        el('h3', { textContent: 'Menu' }),
        ...toolItems.map(([label, fn], idx) => {
          const link = el('a', { href: '#', textContent: label });
          link.onclick = (e) => {
            e.preventDefault();
            // Clear active state
            document.querySelectorAll('.app-sidebar a').forEach(a => a.classList.remove('active'));
            link.classList.add('active');
            // Clear box and call tool function
            box.innerHTML = '';
            if (typeof fn === 'function') fn();
          };
          return link;
        })
      ),
      el('main', { className: 'app-main' }, box)
    )
  );

  // If admin, also show people management at the bottom
  if (me.role === 'admin') {
    const adminBox = el('div');
    box.append(adminBox);
    await people(adminBox);
  }

  // Show portal lines at the top of the main content
  await renderPortal(lines, box);
}

async function renderPortal(lines, box) {
  if (lines.length) {
    box.prepend(...lines.map(t => el('div', { className: 'card', textContent: t })));
  }
}

// Start the app
loginScreen();

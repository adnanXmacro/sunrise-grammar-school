// School-office pages, reached from More. Each page: (root, ctx) => renders itself.
import { api, x } from '../api.js';
import { h, icon, tile, badge, avatar, empty, btn, field, input, select, segmented, chips, sheet, confirmSheet, actionSheet,
  toast, fmtDay, money, isoToday, section, mount } from '../ui.js';

export const ADMIN_PAGES = {
  people: { label: 'People', hint: 'Add people and approve sign-ups', ic: 'users', tone: 'warn', fn: people },
  classes: { label: 'Classes & subjects', hint: 'Set up classes and assign teachers', ic: 'layers', fn: classes },
  students: { label: 'Students', hint: 'Admit students and set roll numbers', ic: 'cap', tone: 'info', fn: students },
  guardians: { label: 'Guardians', hint: 'Link guardians to their children', ic: 'user', tone: 'ok', fn: guardians },
  exams: { label: 'Exams & results', hint: 'Create exams and publish results', ic: 'award', fn: exams },
  fees: { label: 'Fees', hint: 'Charge fees and record payments', ic: 'card', tone: 'bad', fn: fees },
};
export function adminPage(key, root, ctx) {
  ctx.title(ADMIN_PAGES[key].label, 'more');
  return ADMIN_PAGES[key].fn(root, ctx);
}

const save = async (path, data, okMsg) => { await api('/api/admin/' + path, data); if (okMsg) toast(okMsg); };
const choice = (options, value, onChange) => {
  const box = h('div', { className: 'paychips' });
  const draw = () => mount(box, ...options.map(o => h('button', { type: 'button', className: 'chip' + (o === value ? ' on' : ''), onclick: () => { value = o; onChange(o); draw(); } }, o)));
  draw(); return box;
};
const sheetForm = (title, fields, label, action) => sheet(title, sh => [...fields, btn(label, async () => { await action(sh); }, { block: true })]);

/* ---------- People ---------- */
const STATUS = { invited: ['Invited', 'info'], pending: ['Needs approval', 'warn'], active: ['Active', 'ok'], disabled: ['Disabled', ''] };
async function people(root, ctx) {
  let list = await api('/api/admin/users'), filter = list.some(u => u.status === 'pending') ? 'pending' : 'all', term = '';
  const reload = async () => { list = await api('/api/admin/users'); ctx.badge('more', list.filter(u => u.status === 'pending').length); draw(); };
  const search = input({ type: 'search', placeholder: 'Search name or number', enterKeyHint: 'search' });
  search.oninput = () => { term = search.value.trim().toLowerCase(); drawList(); };
  const holder = h('div'), chipBox = h('div');

  const match = u => (filter === 'all' || (filter === 'pending' ? u.status === 'pending' : u.role === filter)) &&
    (!term || u.name.toLowerCase().includes(term) || u.login.toLowerCase().includes(term));
  const drawList = () => {
    const rows = list.filter(match);
    mount(holder, rows.length ? h('div', { className: 'list' }, ...rows.map(u => h('button', { className: 'item', type: 'button', onclick: () => userSheet(u, reload) },
      avatar(u.name, 'sm'), h('div', { className: 'grow' }, h('div', { className: 't' }, u.name), h('div', { className: 's' }, `${u.role} · ${u.login}`)),
      badge(...STATUS[u.status])))) : empty('users', filter === 'pending' ? 'No one is waiting' : 'No one found', filter === 'pending' ? 'New sign-ups that need approval will appear here.' : 'Try another search or filter.'));
  };
  const draw = () => {
    const n = list.filter(u => u.status === 'pending').length;
    mount(chipBox, chips([['pending', 'Needs approval', n], ['all', 'Everyone'], ['teacher', 'Teachers'], ['student', 'Students'], ['guardian', 'Guardians'], ['admin', 'Office']], filter, k => { filter = k; draw(); }));
    drawList();
  };
  mount(root, h('div', { className: 'search' }, icon('search'), search), chipBox, holder);
  draw();
  ctx.fab({ label: 'Add person', onClick: () => addPerson(reload) });
}
function addPerson(done) {
  const name = input({ placeholder: 'Full name', autocomplete: 'off' });
  const login = input({ inputMode: 'tel', placeholder: '01XXXXXXXXX or school ID', autocapitalize: 'off' });
  const role = select('Choose role', [{ id: 'teacher', name: 'Teacher' }, { id: 'student', name: 'Student' }, { id: 'guardian', name: 'Guardian' }, { id: 'admin', name: 'School office (admin)' }]);
  sheetForm('Add a person', [field('Full name', name), field('Phone number or school ID', login, 'They will use this to sign up.'), field('Role', role)], 'Add person', async sh => {
    if (!name.value.trim() || !login.value.trim() || !role.value) throw new Error('Fill in the name, number and role.');
    await save('users', { name: name.value, login: login.value, role: role.value }, 'Added. They can now sign up.');
    sh.close(); await done();
  });
}
function userSheet(u, done) {
  const act = (action, ok) => async sh => { sh.close(); await api('/api/admin/action', { id: u.id, action }); toast(ok); await done(); };
  sheet(u.name, sh => [
    h('div', { className: 'row', style: { margin: '-4px 0 16px' } }, avatar(u.name), h('div', { className: 'grow' }, h('div', { className: 'small muted' }, `${u.role} · ${u.login}`), badge(...STATUS[u.status]))),
    u.status === 'pending' && btn('Approve this person', () => act('approve', 'Approved')(sh), { block: true, ic: 'check' }),
    u.status === 'pending' && h('div', { style: { height: '10px' } }),
    h('div', { className: 'list' },
      h('button', { className: 'item', type: 'button', onclick: async () => {
        if (!(await confirmSheet('Reset password?', `${u.name} will be logged out and must sign up again to choose a new password.`, 'Reset'))) return;
        await act('reset', 'Reset. They can sign up again.')(sh);
      } }, tile('key', 'warn'), h('div', { className: 'grow' }, h('div', { className: 't' }, 'Reset password'), h('div', { className: 's' }, 'Lets them sign up again')), icon('chev', 'chev s18')),
      u.status !== 'disabled' && h('button', { className: 'item', type: 'button', onclick: async () => {
        if (!(await confirmSheet('Disable this account?', `${u.name} will be logged out and cannot use the app.`, 'Disable', true))) return;
        await act('disable', 'Account disabled')(sh);
      } }, tile('ban', 'bad'), h('div', { className: 'grow' }, h('div', { className: 't' }, 'Disable account')), icon('chev', 'chev s18'))),
  ].filter(Boolean));
}

/* ---------- Classes & subjects ---------- */
async function classes(root, ctx) {
  const draw = async () => {
    const S = await api('/api/admin/school'), teachers = S.users.filter(u => u.role === 'teacher');
    const name = id => S.users.find(u => u.id === id)?.name;
    const count = id => S.students.filter(s => s.class_id === id).length;
    mount(root, S.classes.length ? S.classes.map(c => {
      const subs = S.subjects.filter(s => s.class_id === c.id);
      return h('div', { className: 'card pad0' },
        h('div', { className: 'row', style: { padding: '14px 16px' } }, tile('layers'), h('div', { className: 'grow' }, h('div', { className: 'strong' }, c.name), h('div', { className: 'small muted' }, `${count(c.id)} students · ${subs.length} subjects`)),
          h('button', { className: 'btn soft sm', type: 'button', onclick: () => addSubject(S, c.id, draw) }, 'Add subject')),
        subs.length ? h('div', { style: { borderTop: '1px solid var(--line)' } }, ...subs.map(s => h('button', { className: 'item', type: 'button', style: { minHeight: '54px' }, onclick: () => assign(s, teachers, draw) },
          h('div', { className: 'grow t' }, s.name), s.teacher_id ? h('span', { className: 'small muted' }, name(s.teacher_id)) : badge('No teacher', 'warn'), icon('chev', 'chev s18')))) : null);
    }) : empty('layers', 'No classes yet', 'Start by adding your first class, for example “Class Six”.', btn('Add a class', () => addClass(draw), { kind: 'soft', ic: 'plus' })));
    ctx.fab(S.classes.length ? { label: 'Add', onClick: () => actionSheet('Add', [['layers', 'New class', () => addClass(draw)], ['book', 'New subject', () => addSubject(S, '', draw)]]) } : null);
  };
  await draw();
}
function addClass(done) {
  const name = input({ placeholder: 'e.g. Class Six' });
  sheetForm('New class', [field('Class name', name)], 'Add class', async sh => {
    if (!name.value.trim()) throw new Error('Enter a class name.');
    await save('class', { name: name.value }, 'Class added'); sh.close(); await done();
  });
}
function addSubject(S, classId, done) {
  const cls = select('Choose class', S.classes, classId), name = input({ placeholder: 'e.g. Mathematics' });
  const t = select('Assign later', S.users.filter(u => u.role === 'teacher'));
  sheetForm('New subject', [field('Class', cls), field('Subject name', name), field('Teacher', t, 'You can change this any time.')], 'Add subject', async sh => {
    if (!cls.value || !name.value.trim()) throw new Error('Choose a class and enter the subject name.');
    await save('subject', { class_id: cls.value, name: name.value, teacher_id: t.value }, 'Subject added'); sh.close(); await done();
  });
}
function assign(s, teachers, done) {
  const t = select('No teacher', teachers, s.teacher_id || '');
  sheetForm(s.name, [field('Teacher', t, teachers.length ? 'Teachers can post lessons and enter marks for this subject.' : 'Add a teacher under People first.')], 'Save', async sh => {
    await save('assign', { subject_id: s.id, teacher_id: t.value }, 'Teacher updated'); sh.close(); await done();
  });
}

/* ---------- Students ---------- */
async function students(root, ctx) {
  const draw = async () => {
    const S = await api('/api/admin/school');
    const placed = new Map(S.students.map(s => [s.user_id, s]));
    const loose = S.users.filter(u => u.role === 'student' && !placed.has(u.id));
    const cname = id => S.classes.find(c => c.id === id)?.name;
    const row = (u, st) => h('button', { className: 'item', type: 'button', onclick: () => admit(S, u.id, st, draw) }, avatar(u.name, 'sm'),
      h('div', { className: 'grow' }, h('div', { className: 't' }, u.name), h('div', { className: 's' }, st ? `${cname(st.class_id)}${st.section ? ' · ' + st.section : ''} · Roll ${st.roll || '-'}` : 'Not in a class yet')),
      st ? icon('chev', 'chev s18') : badge('Needs a class', 'warn'));
    const byClass = S.classes.map(c => [c, S.students.filter(s => s.class_id === c.id)]).filter(([, l]) => l.length);
    mount(root, 
      loose.length > 0 && h('div', {}, section('Waiting for a class'), h('div', { className: 'list' }, ...loose.map(u => row(u)))),
      ...byClass.map(([c, l]) => h('div', {}, section(c.name), h('div', { className: 'list' }, ...l.sort((a, b) => (a.roll || 999) - (b.roll || 999)).map(st => row(S.users.find(u => u.id === st.user_id) || { id: st.user_id, name: 'Student ' + st.user_id }, st))))),
      !loose.length && !byClass.length && empty('cap', 'No students yet', 'Admit your first student. Add their name, phone number or school ID, and class in one step.', S.classes.length ? btn('Admit student', () => admitNew(S, draw), { kind: 'soft', ic: 'plus' }) : btn('Set up classes first', () => ctx.go('more/classes'), { kind: 'soft' })));
    ctx.fab({ label: 'Admit student', onClick: () => admitNew(S, draw) });
    if (ctx.parts[1] === 'new') { history.replaceState(null, '', '#/more/students'); ctx.parts.length = 1; admitNew(S, draw); }
  };
  await draw();
}
function admitNew(S, done) {
  if (!S.classes.length) return sheet('Admit student', sh => [empty('layers', 'Add a class first', 'Students are placed in a class when admitted.', btn('Set up classes', () => { sh.close(); setTimeout(() => location.hash = '#/more/classes', 120); }, { block: true }))]);
  const name = input({ placeholder: 'Full name', autocomplete: 'off' });
  const login = input({ inputMode: 'tel', placeholder: '01XXXXXXXXX or school ID', autocapitalize: 'off' });
  const cls = select('Choose class', S.classes, S.classes.length === 1 ? S.classes[0].id : '');
  const sec = input({ placeholder: 'e.g. A' }), roll = input({ type: 'number', inputMode: 'numeric', placeholder: 'e.g. 12', min: 1 });
  const date = input({ type: 'date', value: isoToday(), max: isoToday() });
  const gName = input({ placeholder: 'Guardian’s name', autocomplete: 'off' }), gLogin = input({ inputMode: 'tel', placeholder: '01XXXXXXXXX', autocapitalize: 'off' });
  const fd = field('Roll no.', roll), fs = field('Section', sec); fd.style.marginBottom = fs.style.marginBottom = '0';
  sheetForm('Admit student', [
    h('div', { className: 'notice-bar info' }, icon('alert', 's20'), 'The student can then sign up with this number and will see their class straight away. You approve them once in People.'),
    field('Student name', name), field('Student phone number or school ID', login),
    field('Class', cls), h('div', { className: 'row top', style: { marginBottom: '14px' } }, h('div', { className: 'grow' }, fs), h('div', { className: 'grow' }, fd)),
    field('Guardian consent signed on', date),
    section('Guardian (optional)'),
    field('Guardian’s phone number', gLogin, 'If this number already belongs to a guardian, the child is linked to them.'),
    field('Guardian’s name', gName, 'Only needed for a new guardian.'),
  ], 'Admit student', async sh => {
    if (!name.value.trim() || !login.value.trim()) throw new Error('Enter the student’s name and phone number or ID.');
    if (!cls.value) throw new Error('Choose a class.');
    if (!date.value) throw new Error('Enter the consent date.');
    await save('admit', { name: name.value, login: login.value, class_id: cls.value, section: sec.value, roll: roll.value, consent_date: date.value, guardian_login: gLogin.value, guardian_name: gName.value }, 'Student admitted. They can now sign up.');
    sh.close(); await done();
  });
}
function admit(S, userId, st, done) {
  const who = select('Choose student', S.users.filter(u => u.role === 'student'), userId);
  const cls = select('Choose class', S.classes, st?.class_id || ''), section_ = input({ placeholder: 'e.g. A', value: st?.section || '' });
  const roll = input({ type: 'number', inputMode: 'numeric', placeholder: 'e.g. 12', value: st?.roll || '', min: 1 });
  const date = input({ type: 'date', value: st?.consent_date || '', max: isoToday() });
  if (userId) who.disabled = true;
  sheetForm(st ? 'Edit student' : 'Admit student', [field('Student', who), field('Class', cls), h('div', { className: 'row top' }, h('div', { className: 'grow' }, field('Section', section_)), h('div', { className: 'grow' }, field('Roll no.', roll))),
    field('Guardian consent signed on', date, 'Required. The date the guardian signed the consent form.')], 'Save', async sh => {
    if (!who.value || !cls.value) throw new Error('Choose the student and the class.');
    if (!date.value) throw new Error('Enter the date the guardian signed consent.');
    await save('student', { user_id: who.value, class_id: cls.value, section: section_.value, roll: roll.value, consent_date: date.value }, 'Student saved'); sh.close(); await done();
  });
}

/* ---------- Guardians ---------- */
async function guardians(root, ctx) {
  const draw = async () => {
    const S = await api('/api/admin/school'), nm = id => S.users.find(u => u.id === id)?.name || 'Unknown';
    const gs = S.users.filter(u => u.role === 'guardian');
    mount(root, gs.length ? gs.map(g => {
      const kids = S.links.filter(l => l.guardian_id === g.id);
      return h('div', { className: 'card pad0' },
        h('div', { className: 'row', style: { padding: '14px 16px' } }, avatar(g.name, 'sm'), h('div', { className: 'grow' }, h('div', { className: 'strong' }, g.name), h('div', { className: 'small muted' }, g.login))),
        kids.length ? h('div', { style: { borderTop: '1px solid var(--line)' } }, ...kids.map(l => h('div', { className: 'item', style: { minHeight: '54px' } }, tile('cap', 'info'), h('div', { className: 'grow t' }, nm(l.student_id)),
          h('button', { className: 'btn danger sm', type: 'button', onclick: async () => {
            if (!(await confirmSheet('Remove link?', `${g.name} will no longer see ${nm(l.student_id)}’s records.`, 'Remove', true))) return;
            await save('unlink', { guardian_id: l.guardian_id, student_id: l.student_id }, 'Link removed'); await draw();
          } }, 'Remove')))) : h('div', { className: 'item small muted', style: { borderTop: '1px solid var(--line)', minHeight: '48px' } }, 'No child linked yet'));
    }) : empty('user', 'No guardians yet', 'Add guardians under People (role: Guardian), then link them to their child here.'));
    ctx.fab(gs.length ? { label: 'Link a child', ic: 'link', onClick: () => link(S, draw) } : null);
  };
  await draw();
}
function link(S, done) {
  const g = select('Choose guardian', S.users.filter(u => u.role === 'guardian')), s = select('Choose child', S.users.filter(u => u.role === 'student'));
  sheetForm('Link a guardian to a child', [field('Guardian', g), field('Child', s)], 'Link', async sh => {
    if (!g.value || !s.value) throw new Error('Choose both a guardian and a child.');
    await save('link', { guardian_id: g.value, student_id: s.value }, 'Linked'); sh.close(); await done();
  });
}

/* ---------- Exams ---------- */
async function exams(root, ctx) {
  const draw = async () => {
    const L = await x('lists');
    mount(root, L.exams.length ? [h('div', { className: 'notice-bar info' }, icon('alert', 's20'), 'Publishing makes marks visible to students and guardians, and locks them from editing.'),
      h('div', { className: 'list' }, ...L.exams.map(e => h('div', { className: 'item' }, tile('award', e.published ? 'ok' : ''), h('div', { className: 'grow' }, h('div', { className: 't' }, e.name), h('div', { className: 's' }, e.published ? 'Results published' : 'Draft, not visible')),
        h('button', { className: 'switch' + (e.published ? ' on' : ''), type: 'button', role: 'switch', attrs: { 'aria-checked': String(!!e.published), 'aria-label': 'Publish ' + e.name }, onclick: async () => {
          if (!(await confirmSheet(e.published ? 'Unpublish results?' : 'Publish results?', e.published ? 'Students and guardians will no longer see these marks.' : 'Students and guardians will see their marks, and teachers cannot edit them.', e.published ? 'Unpublish' : 'Publish'))) return;
          await x('exam', { id: e.id }); toast(e.published ? 'Unpublished' : 'Published'); await draw();
        } }))))]
      : empty('award', 'No exams yet', 'Create an exam, such as “Half Yearly 2027”. Teachers can then enter marks.', btn('Create exam', () => addExam(draw), { kind: 'soft', ic: 'plus' })));
    ctx.fab(L.exams.length ? { label: 'New exam', onClick: () => addExam(draw) } : null);
  };
  await draw();
}
function addExam(done) {
  const name = input({ placeholder: 'e.g. Half Yearly 2027', maxLength: 80 });
  sheetForm('New exam', [field('Exam name', name)], 'Create exam', async sh => {
    if (!name.value.trim()) throw new Error('Enter the exam name.');
    await x('exam', { name: name.value }); toast('Exam created'); sh.close(); await done();
  });
}

/* ---------- Fees ---------- */
async function fees(root, ctx) {
  let view = 'due';
  const draw = async () => {
    const [L, list] = await Promise.all([x('lists'), x('fees')]);
    const due = list.filter(f => !f.paid_on), paid = list.filter(f => f.paid_on), shown = view === 'due' ? due : paid;
    mount(root, 
      h('div', { className: 'card' }, h('div', { className: 'sumcard' }, tile('card', due.length ? 'bad' : 'ok'), h('div', { className: 'grow' }, h('div', { className: 'small muted' }, 'Total outstanding'), h('b', {}, money(due.reduce((s, f) => s + f.amount, 0))), h('div', { className: 'small muted' }, `${due.length} unpaid`)))),
      segmented([['due', `Due (${due.length})`], ['paid', `Paid (${paid.length})`]], view, k => { view = k; draw(); }),
      shown.length ? h('div', { className: 'list' }, ...shown.map(f => h('button', { className: 'item', type: 'button', disabled: !!f.paid_on, onclick: () => pay(f, draw) },
        avatar(f.name, 'sm'), h('div', { className: 'grow' }, h('div', { className: 't' }, f.name), h('div', { className: 's' }, f.title + (f.paid_on ? ` · ${f.method}, ${fmtDay(f.paid_on)}` : ''))),
        h('b', {}, money(f.amount)), !f.paid_on && icon('chev', 'chev s18'))))
        : empty('card', view === 'due' ? 'Nothing due' : 'No payments yet', view === 'due' ? 'Charge a class with the button below.' : 'Payments you record will show up here.'));
    ctx.fab({ label: 'Charge a class', onClick: () => charge(L, draw) });
  };
  await draw();
}
function pay(f, done) {
  let method = 'Cash';
  sheetForm('Record payment', [h('div', { className: 'card flat' }, h('div', { className: 'strong' }, f.name), h('div', { className: 'small muted' }, f.title), h('b', { style: { fontSize: '22px' } }, money(f.amount))),
    h('div', { className: 'small strong muted', style: { marginBottom: '8px' } }, 'Paid by'), choice(['Cash', 'bKash', 'Nagad', 'Bank'], method, m => { method = m; })], 'Mark as paid', async sh => {
    await x('fees', { id: f.id, method }); toast('Payment recorded'); sh.close(); await done();
  });
}
function charge(L, done) {
  const cls = select('Choose class', L.classes), title = input({ placeholder: 'e.g. January tuition' }), amount = input({ type: 'number', inputMode: 'decimal', placeholder: 'Amount in ৳', min: 1 });
  sheetForm('Charge a whole class', [field('Class', cls, 'Every student in the class gets this fee.'), field('Fee name', title), field('Amount (৳)', amount)], 'Add fee', async sh => {
    if (!cls.value) throw new Error('Choose a class.');
    if (!title.value.trim() || !(Number(amount.value) > 0)) throw new Error('Enter a fee name and an amount.');
    await x('fees', { class_id: cls.value, title: title.value, amount: amount.value }); toast('Fee added'); sh.close(); await done();
  });
}

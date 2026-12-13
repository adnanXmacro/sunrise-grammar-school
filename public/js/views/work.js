// Class tab (staff: attendance + marks) and Progress tab (students/guardians: attendance, results, fees)
import { x } from '../api.js';
import { h, icon, tile, badge, empty, btn, field, input, select, segmented, chips, toast, avatar, section,
  fmtDay, dayParts, isoToday, money, GRADE, mount } from '../ui.js';

export async function workView(root, ctx) {
  return ctx.staff ? staffWork(root, ctx) : viewerWork(root, ctx);
}

/* ================= staff ================= */
async function staffWork(root, ctx) {
  const sub = ctx.parts[0] === 'marks' ? 'marks' : 'attendance';
  const L = await x('lists');
  const tabs = segmented([['attendance', 'Attendance'], ['marks', 'Marks']], sub, k => ctx.go('work/' + k));
  if (sub === 'attendance') return rollCall(root, ctx, L, tabs);
  return markSheet(root, ctx, L, tabs);
}

async function rollCall(root, ctx, L, tabs) {
  if (!L.classes.length) return mount(root, tabs, empty('users', 'No classes yet',
    ctx.me.role === 'admin' ? 'Create a class and admit students first (More → Classes).' : 'You will see your classes here once the school office assigns you a subject.'));

  const cls = select(null, L.classes, L.classes[0].id), day = input({ type: 'date', value: L.today, max: L.today });
  const body = h('div'); let marks = {}, students = [], dirty = false, taken = false, req = 0;

  const counts = () => { const c = { P: 0, A: 0, L: 0 }; students.forEach(s => c[marks[s.id]]++); return c; };
  const drawBar = () => {
    const c = counts();
    const save = btn('Save', async () => {
      await x('roll', { class_id: cls.value, day: day.value, marks });
      dirty = false; taken = true; toast('Attendance saved'); drawBar();
    });
    ctx.saveBar(students.length ? h('div', { className: 'row', style: { width: '100%' } },
      h('div', { className: 'grow' }, h('b', {}, `${c.P} present`), ` · ${c.A} absent · ${c.L} late`, h('br'), taken && !dirty ? 'Saved for this date' : 'Not saved yet'),
      save) : null);
  };

  const draw = () => {
    const rows = students.map(s => {
      const pal = h('div', { className: 'pal', role: 'group', attrs: { 'aria-label': 'Attendance for ' + s.name } });
      const paint = () => [...pal.children].forEach(b => { const on = b.dataset.v === marks[s.id]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      [['P', 'Present'], ['A', 'Absent'], ['L', 'Late']].forEach(([v, label]) =>
        pal.append(h('button', { type: 'button', className: v, dataset: { v }, attrs: { 'aria-label': label }, onclick: () => { marks[s.id] = v; dirty = true; paint(); drawBar(); } }, v)));
      paint();
      return h('div', { className: 'item' }, h('span', { className: 'roll' }, s.roll || '-'), h('div', { className: 'grow t' }, s.name), pal);
    });
    mount(body, 
      taken && h('div', { className: 'notice-bar info' }, icon('check', 's20'), 'Attendance was already taken for this date. You can change it and save again.'),
      h('div', { className: 'row', style: { margin: '0 2px 10px' } }, h('div', { className: 'grow small muted' }, `${students.length} students`),
        h('button', { className: 'btn soft sm', type: 'button', onclick: () => { students.forEach(s => marks[s.id] = 'P'); dirty = true; draw(); drawBar(); } }, 'Mark all present')),
      students.length ? h('div', { className: 'list' }, ...rows) : empty('users', 'No students in this class', 'Admit students to this class from More → Students.'));
    drawBar();
  };
  const load = async () => {
    const my = ++req; mount(body, h('div', { className: 'skel' }));
    ctx.saveBar(null);
    const r = await x('roll?' + new URLSearchParams({ class_id: cls.value, day: day.value }));
    if (my !== req || !ctx.live()) return;
    students = r.students; taken = r.taken; dirty = false; marks = Object.fromEntries(students.map(s => [s.id, s.value])); draw();
  };
  const safe = () => load().catch(e => { mount(body, empty('alert', 'Could not load', e.message)); });
  cls.onchange = safe; day.onchange = () => { if (day.value) safe(); };

  const fc = field('Class', cls), fd = field('Date', day);
  fc.style.marginBottom = fd.style.marginBottom = '0';
  mount(root, tabs, h('div', { className: 'card' }, h('div', { className: 'row top' }, h('div', { className: 'grow' }, fc), h('div', { className: 'grow' }, fd))), body);
  await load();
}

async function markSheet(root, ctx, L, tabs) {
  if (!L.subjects.length) return mount(root, tabs, empty('book', 'No subjects yet',
    ctx.me.role === 'admin' ? 'Add classes and subjects first (More → Classes).' : 'Ask the school office to assign you a subject. Then you can enter marks here.'));
  if (!L.exams.length) return mount(root, tabs, empty('award', 'No exams yet',
    ctx.me.role === 'admin' ? 'Create an exam first (More → Exams).' : 'The school office creates exams. Marks entry opens once one exists.'));

  const open = L.exams.filter(e => !e.published);
  const exam = select(null, L.exams.map(e => ({ id: e.id, name: e.name + (e.published ? ' (published)' : '') })), (open[0] || L.exams[0]).id);
  const subj = select(null, L.subjects, L.subjects[0].id);
  const body = h('div'); let students = [], values = {}, locked = false, dirty = false, req = 0;

  const bar = () => {
    const n = Object.values(values).filter(v => v !== '').length;
    ctx.saveBar(students.length && !locked ? h('div', { className: 'row', style: { width: '100%' } },
      h('div', { className: 'grow' }, h('b', {}, `${n} of ${students.length}`), ' entered', h('br'), dirty ? 'Not saved yet' : 'Saved'),
      btn('Save marks', async () => {
        for (const s of students) { const v = values[s.id]; if (v !== '' && !(Number(v) >= 0 && Number(v) <= 100)) throw new Error(`Marks for ${s.name} must be 0 to 100.`); }
        await x('sheet', { exam_id: exam.value, subject_id: subj.value, marks: values });
        dirty = false; toast('Marks saved'); bar();
      })) : null);
  };
  const draw = () => {
    mount(body, 
      locked && h('div', { className: 'notice-bar' }, icon('alert', 's20'), 'Results for this exam are published, so marks are locked.'),
      students.length ? h('div', { className: 'list marks' }, ...students.map(s => {
        const f = input({ type: 'number', inputMode: 'decimal', min: 0, max: 100, step: 'any', placeholder: '/100', value: values[s.id], disabled: locked, attrs: { 'aria-label': 'Marks for ' + s.name } });
        f.oninput = () => { values[s.id] = f.value; dirty = true; const bad = f.value !== '' && !(Number(f.value) >= 0 && Number(f.value) <= 100); f.setAttribute('aria-invalid', String(bad)); bar(); };
        return h('div', { className: 'item' }, h('span', { className: 'roll' }, s.roll || '-'), h('div', { className: 'grow t' }, s.name), f);
      })) : empty('users', 'No students in this class', 'Admit students to the class from More → Students.'));
    bar();
  };
  const load = async () => {
    const my = ++req; mount(body, h('div', { className: 'skel' })); ctx.saveBar(null);
    const r = await x('sheet?' + new URLSearchParams({ exam_id: exam.value, subject_id: subj.value }));
    if (my !== req || !ctx.live()) return;
    students = r.students; locked = r.locked; dirty = false; values = Object.fromEntries(students.map(s => [s.id, s.value === null ? '' : String(s.value)])); draw();
  };
  const safe = () => load().catch(e => mount(body, empty('alert', 'Could not load', e.message)));
  exam.onchange = safe; subj.onchange = safe;
  mount(root, tabs, h('div', { className: 'card' }, field('Exam', exam), field('Class and subject', subj)), body);
  await load();
}

/* ================= students & guardians ================= */
const GR = g => GRADE[g] ?? '–';

async function viewerWork(root, ctx) {
  const sub = ['attendance', 'results', 'fees'].includes(ctx.parts[0]) ? ctx.parts[0] : 'attendance';
  const kids = await x('record');
  const tabs = segmented([['attendance', 'Attendance'], ['results', 'Results'], ['fees', 'Fees']], sub, k => ctx.go('work/' + k));
  if (!kids.length) return mount(root, tabs, empty('users', ctx.me.role === 'guardian' ? 'No child linked yet' : 'No class yet',
    'The school office needs to finish setting up your account. Please contact them.'));

  let who = kids[0].id;
  const draw = () => {
    const k = kids.find(z => z.id === who);
    mount(root, tabs,
      kids.length > 1 && chips(kids.map(z => [z.id, z.name.split(' ')[0]]), who, id => { who = id; draw(); }),
      kids.length > 1 && h('div', { className: 'small muted', style: { margin: '-4px 2px 12px' } }, 'Showing ' + k.name),
      sub === 'attendance' ? attendancePanel(k) : sub === 'results' ? resultsPanel(k) : feesPanel(k));
  };
  draw();
}

function attendancePanel(k) {
  const a = k.attendance;
  if (!a.length) return empty('clipboard', 'No attendance yet', 'Attendance will show up here after teachers take roll call.');
  const c = { P: 0, A: 0, L: 0 }; a.forEach(r => c[r.status]++);
  const pct = Math.round(((c.P + c.L) / a.length) * 100);
  const months = new Map(); a.forEach(r => { const p = dayParts(r.day); (months.get(p.month) || months.set(p.month, []).get(p.month)).push([r, p]); });
  return [
    h('div', { className: 'card' }, h('div', { className: 'row' },
      h('div', { className: 'ring', style: { '--p': pct }, attrs: { role: 'img', 'aria-label': pct + ' percent attendance' } }, h('b', {}, pct + '%')),
      h('div', { className: 'grow' }, h('div', { className: 'strong' }, 'Attendance'), h('div', { className: 'small muted' }, `Last ${a.length} school days`))),
      h('div', { className: 'counts' }, h('div', {}, h('b', {}, c.P), 'Present'), h('div', {}, h('b', {}, c.L), 'Late'), h('div', {}, h('b', {}, c.A), 'Absent'))),
    h('div', { className: 'list' }, ...[...months].map(([m, list]) => h('div', {}, h('div', { className: 'month' }, m),
      h('div', { className: 'daychips' }, ...list.map(([r, p]) => h('div', { className: 'daychip ' + r.status, title: `${fmtDay(r.day)}: ${{ P: 'Present', A: 'Absent', L: 'Late' }[r.status]}` }, p.dow, h('b', {}, p.num))))))),
    h('div', { className: 'row small muted', style: { justifyContent: 'center', gap: '14px' } }, badge('P present', 'ok'), badge('L late', 'warn'), badge('A absent', 'bad')),
  ];
}

function resultsPanel(k) {
  if (!k.results.length) return empty('award', 'No results yet', 'Results appear here after the school publishes them.');
  return k.results.map(r => h('div', { className: 'card pad0' },
    h('div', { className: 'row', style: { padding: '14px 16px' } }, h('div', { className: 'grow' }, h('div', { className: 'strong' }, r.exam), h('div', { className: 'small muted' }, `${r.rows.length} subject${r.rows.length === 1 ? '' : 's'}`)),
      h('div', { className: 'gpa' }, h('b', {}, r.gpa === 'incomplete' ? '–' : r.gpa), h('span', {}, r.gpa === 'incomplete' ? 'Incomplete' : 'GPA'))),
    h('div', { style: { borderTop: '1px solid var(--line)' } }, ...r.rows.map(m => h('div', { className: 'item', style: { minHeight: '56px' } },
      h('div', { className: 'grow' }, h('div', { className: 't' }, m.subject), h('div', { className: 'bar ' + (m.score >= 60 ? '' : m.score >= 40 ? 'mid' : 'low') }, h('i', { style: { width: Math.min(100, m.score) + '%' } }))),
      h('b', {}, String(m.score)), h('span', { className: 'grade ' + (m.grade === 0 ? 'muted' : '') }, GR(m.grade)))))));
}

function feesPanel(k) {
  if (!k.fees.length) return empty('card', 'No fees', 'Fees charged by the school will show up here.');
  const due = k.fees.filter(f => !f.paid_on).reduce((s, f) => s + f.amount, 0);
  return [
    h('div', { className: 'card' }, h('div', { className: 'sumcard' }, tile('card', due ? 'bad' : 'ok'),
      h('div', { className: 'grow' }, h('div', { className: 'small muted' }, due ? 'Total due' : 'All paid'), h('b', {}, due ? money(due) : 'Nothing due')))),
    h('div', { className: 'list' }, ...k.fees.map(f => h('div', { className: 'item' },
      h('div', { className: 'grow' }, h('div', { className: 't' }, f.title), h('div', { className: 's' }, f.paid_on ? `Paid ${fmtDay(f.paid_on)} · ${f.method}` : 'Please pay at the school office')),
      h('div', { style: { textAlign: 'right' } }, h('div', { className: 'strong' }, money(f.amount)), badge(f.paid_on ? 'Paid' : 'Due', f.paid_on ? 'ok' : 'bad'))))),
  ];
}

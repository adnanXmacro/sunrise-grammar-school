import { x } from '../api.js';
import { h, icon, section, tile, badge, empty, fmtDay, money, videoThumb, avatar, mount } from '../ui.js';

const greeting = () => { const hr = new Date().getHours(); return hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : hr < 21 ? 'Good evening' : 'Good night'; };
const ROLE = { admin: 'School office', teacher: 'Teacher', student: 'Student', guardian: 'Guardian' };
const pct = k => { const n = k.present + k.absent + k.late; return n ? Math.round(((k.present + k.late) / n) * 100) : null; };

export async function homeView(root, ctx) {
  const { me, go } = ctx;
  const d = await x('home');

  const quick = (items) => h('div', { className: 'quick' }, ...items.map(([ic, label, to, tone, n]) =>
    h('a', { href: '#/' + to }, tile(ic, tone), label, n > 0 && badge(String(n), 'bad'))));

  const hero = h('div', { className: 'hero' },
    h('div', { className: 'hi' }, greeting()),
    h('div', { className: 'nm' }, me.name),
    h('div', { className: 'tags' },
      h('span', { className: 'tag' }, ROLE[me.role]),
      d.kids?.length === 1 && h('span', { className: 'tag' }, `${d.kids[0].class}${d.kids[0].section ? ' · ' + d.kids[0].section : ''}`),
      h('span', { className: 'tag' }, fmtDay(d.today) === 'Today' ? new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }) : d.today)));

  let top = [], actions;
  if (me.role === 'admin') {
    ctx.badge('more', d.stats.pending);
    top = [h('div', { className: 'stats' },
      stat(d.stats.students, 'Students'), stat(d.stats.teachers, 'Teachers'),
      stat(money(d.stats.due_total), `Fees due (${d.stats.dues})`, d.stats.dues ? 'bad' : ''))];
    actions = quick([
      ['users', 'Approvals', 'more/people', 'warn', d.stats.pending],
      ['megaphone', 'Post notice', 'notices/new'],
      ['clipboard', 'Attendance', 'work/attendance', 'ok'],
      ['cap', 'Admit student', 'more/students/new', 'info'],
      ['card', 'Fees', 'more/fees'],
      ['award', 'Exams', 'more/exams'],
    ]);
  } else if (me.role === 'teacher') {
    top = [h('div', { className: 'stats' }, stat(d.stats.classes, 'Classes'), stat(d.stats.subjects, 'Subjects'))];
    actions = quick([
      ['clipboard', 'Take attendance', 'work/attendance', 'ok'],
      ['edit', 'Enter marks', 'work/marks', 'info'],
      ['video', 'Post lesson', 'learn/videos/new'],
      ['book', 'Post homework', 'learn/homework/new', 'warn'],
      ['learn', 'My lessons', 'learn/videos'],
      ['bell', 'Notices', 'notices'],
    ]);
  } else {
    top = d.kids.length ? d.kids.map(kidCard) : [h('div', { className: 'notice-bar' }, icon('alert', 's20'),
      me.role === 'guardian' ? 'No child is linked to your account yet. Please ask the school office.' : 'You have not been placed in a class yet. Please ask the school office.')];
    actions = quick([
      ['learn', 'Video lessons', 'learn/videos'],
      ['book', 'Homework', 'learn/homework', 'warn'],
      ['cal', 'Timetable', 'learn/timetable', 'info'],
      ['clipboard', 'Attendance', 'work/attendance', 'ok'],
      ['award', 'Results', 'work/results'],
      ['card', 'Fees', 'work/fees', 'bad'],
    ]);
  }

  const noticeRows = d.notices.length
    ? h('div', { className: 'list' }, ...d.notices.map(n => h('a', { className: 'item', href: '#/notices' },
      tile('bell'), h('div', { className: 'grow' }, h('div', { className: 't' }, n.title), h('div', { className: 's' }, [fmtDay(n.day), n.class || 'Everyone'].join(' · '))), icon('chev', 'chev s18'))))
    : null;

  const lessons = d.videos.length ? h('div', { className: 'hscroll' }, ...d.videos.map(v => h('div', { className: 'card post' },
    videoThumb(v.video, v.title),
    h('div', { className: 'pad' }, h('h3', {}, v.title), h('div', { className: 'meta' }, [v.subject, fmtDay(v.day)].filter(Boolean).join(' · '))))))
    : null;

  const homework = d.homework.length
    ? h('div', { className: 'list' }, ...d.homework.map(n => h('a', { className: 'item', href: '#/learn/homework' },
      tile('book', 'warn'), h('div', { className: 'grow' }, h('div', { className: 't' }, n.title), h('div', { className: 's' }, [n.subject, n.class, fmtDay(n.day)].filter(Boolean).join(' · '))), icon('chev', 'chev s18'))))
    : null;

  mount(root, hero, ...top, section('Quick links'), actions,
    section('Latest notices', h('a', { href: '#/notices' }, 'See all')),
    noticeRows || empty('bell', 'No notices yet', 'Announcements from the school will show up here.'),
    section('New lessons', h('a', { href: '#/learn/videos' }, 'See all')),
    lessons || empty('learn', 'No video lessons yet', ctx.staff ? 'Post your first lesson from the Learn tab.' : 'Lessons from your teachers will show up here.'),
    section('Homework', h('a', { href: '#/learn/homework' }, 'See all')),
    homework || empty('book', 'No homework', 'Nothing has been set. Enjoy!'));
}

const stat = (value, label, tone = '') => h('div', { className: 'stat ' + tone }, h('b', {}, String(value)), h('span', {}, label));

function kidCard(k) {
  const p = pct(k);
  return h('div', { className: 'card' },
    h('div', { className: 'kid' }, avatar(k.name),
      h('div', { className: 'grow' }, h('div', { className: 'strong' }, k.name), h('div', { className: 'small muted' }, `${k.class}${k.section ? ' · ' + k.section : ''} · Roll ${k.roll || '-'}`))),
    h('div', { className: 'stats', style: { marginTop: '12px', marginBottom: 0 } },
      h('div', { className: 'stat ' + (p != null && p < 75 ? 'bad' : 'ok') }, h('b', {}, p == null ? '–' : p + '%'), h('span', {}, 'Attendance, 30 days')),
      h('div', { className: 'stat ' + (k.due ? 'bad' : '') }, h('b', {}, k.due ? money(k.due) : 'Clear'), h('span', {}, 'Fees due'))));
}

// Learn tab (video lessons, homework, timetable) and the Notices tab share one list + composer.
import { x } from '../api.js';
import { h, icon, tile, empty, btn, field, input, textarea, select, segmented, chips, sheet, confirmSheet, actionSheet,
  toast, fmtDay, linkify, videoThumb, youtubeId, ytThumb, ytWatch, mount } from '../ui.js';

const KINDS = {
  video: { name: 'video lesson', empty: 'No video lessons yet', ic: 'learn', tone: '' },
  homework: { name: 'homework', empty: 'No homework yet', ic: 'book', tone: 'warn' },
  notice: { name: 'notice', empty: 'No notices yet', ic: 'bell', tone: '' },
  timetable: { name: 'timetable', empty: 'No timetable yet', ic: 'cal', tone: 'info' },
};
const isLesson = k => k === 'video' || k === 'homework';

export async function learnView(root, ctx) {
  const sub = ['videos', 'homework', 'timetable'].includes(ctx.parts[0]) ? ctx.parts[0] : 'videos';
  const kind = { videos: 'video', homework: 'homework', timetable: 'timetable' }[sub];
  const tabs = segmented([['videos', 'Videos'], ['homework', 'Homework'], ['timetable', 'Timetable']], sub, k => ctx.go('learn/' + k));
  await postsPage(root, ctx, kind, { top: tabs, autoNew: ctx.parts[1] === 'new', base: 'learn/' + sub });
}
export const noticesView = (root, ctx) => postsPage(root, ctx, 'notice', { autoNew: ctx.parts[0] === 'new', base: 'notices' });

async function postsPage(root, ctx, kind, { top, autoNew, base }) {
  const K = KINDS[kind], lesson = isLesson(kind);
  const canPost = lesson ? ctx.staff : ctx.me.role === 'admin';
  const [L, first] = await Promise.all([x('lists'), x('posts?kind=' + kind)]);
  let rows = first, filter = 'all';

  const reload = async () => { rows = await x('posts?kind=' + kind); draw(); };
  const edit = r => openComposer(ctx, kind, L, r, reload);

  const filterKey = r => lesson ? r.subject_id : (r.class_id ?? 0);
  const filterLabel = r => lesson ? r.subject + (new Set(rows.map(z => z.class_id)).size > 1 ? ' · ' + r.class : '') : (r.class || 'Everyone');

  function draw() {
    const keys = new Map(); rows.forEach(r => keys.set(filterKey(r), filterLabel(r)));
    if (filter !== 'all' && !keys.has(filter)) filter = 'all';
    const shown = filter === 'all' ? rows : rows.filter(r => filterKey(r) === filter);
    mount(root, 
      top,
      keys.size > 1 && chips([['all', 'All', rows.length], ...[...keys].map(([k, label]) => [k, label, rows.filter(r => filterKey(r) === k).length])], filter, k => { filter = k; draw(); }),
      shown.length ? shown.map(r => postCard(r, kind, { edit: () => edit(r), reload })) : empty(K.ic, K.empty,
        canPost ? `Tap “New ${K.name}” to post the first one.` : 'Check back soon. New posts from the school will show up here.',
        canPost && btn('New ' + K.name, () => openComposer(ctx, kind, L, null, reload), { kind: 'soft', ic: 'plus' })));
  }
  draw();
  if (canPost) ctx.fab({ label: 'New ' + (kind === 'video' ? 'lesson' : K.name), onClick: () => openComposer(ctx, kind, L, null, reload) });
  if (autoNew && canPost) { history.replaceState(null, '', '#/' + base); openComposer(ctx, kind, L, null, reload); }
}

// ---------- one post ----------
function bodyBlock(text) {
  if (!text?.trim()) return null;
  const box = h('div', { className: 'body clamp' }, ...linkify(text));
  const more = h('button', { className: 'more-t', type: 'button', hidden: true }, 'Read more');
  more.onclick = () => { const open = box.classList.toggle('clamp'); more.textContent = open ? 'Read more' : 'Show less'; };
  requestAnimationFrame(() => { more.hidden = box.scrollHeight <= box.clientHeight + 1; });
  return [box, more];
}

export function postCard(r, kind, { edit, reload }) {
  const K = KINDS[kind];
  const meta = h('div', { className: 'meta' },
    h('span', {}, fmtDay(r.day)),
    kind !== 'notice' && r.class ? h('span', {}, r.class) : null,
    kind === 'notice' ? h('span', {}, r.class || 'Everyone') : null,
    r.subject && h('span', {}, r.subject),
    h('span', {}, r.author));

  const menu = r.mine && h('button', { className: 'icon-btn postmenu', type: 'button', attrs: { 'aria-label': 'Options for ' + r.title }, onclick: () => actionSheet(r.title, [
    ['edit', 'Edit', edit],
    ['trash', 'Delete', async () => {
      if (!(await confirmSheet('Delete this post?', `“${r.title}” will be removed for everyone. This cannot be undone.`, 'Delete', true))) return;
      await x('delete', { id: r.id }); toast('Deleted'); await reload();
    }, 'bad'],
  ]) }, icon('dots'));

  return h('article', { className: 'card post' },
    r.video && videoThumb(r.video, r.title),
    h('div', { className: 'pad' },
      h('div', { className: 'row top' },
        !r.video && tile(K.ic, K.tone),
        h('div', { className: 'grow' }, h('h3', {}, r.title), meta),
        menu),
      bodyBlock(r.body),
      r.video && h('a', { className: 'yt-link', href: ytWatch(r.video), target: '_blank', rel: 'noopener noreferrer' }, icon('ext', 's18'), 'Open in YouTube')));
}

// ---------- composer (new + edit) ----------
function openComposer(ctx, kind, L, existing, onDone) {
  const lesson = isLesson(kind), K = KINDS[kind];
  sheet((existing ? 'Edit ' : 'New ') + K.name, sh => {
    if (lesson && !L.subjects.length) {
      const admin = ctx.me.role === 'admin';
      return [empty('layers', admin ? 'Add a class and subject first' : 'No subjects assigned to you yet',
        admin ? 'Lessons and homework are posted to a subject. Create your classes and subjects, then come back.' : 'Ask the school office to assign you a subject. Then you can post lessons and homework here.',
        admin && btn('Set up classes', () => { sh.close(); setTimeout(() => ctx.go('more/classes'), 120); }, { block: true }))];
    }
    const target = lesson
      ? select('Choose class and subject', L.subjects, existing?.subject_id ?? (L.subjects.length === 1 ? L.subjects[0].id : ''))
      : select(kind === 'notice' ? 'Everyone' : 'Choose a class', L.classes, existing?.class_id ?? '');
    const title = input({ placeholder: kind === 'video' ? 'e.g. Fractions made easy' : kind === 'homework' ? 'e.g. Exercise 3.2, questions 1 to 10' : kind === 'timetable' ? 'e.g. Class Six timetable' : 'e.g. Winter break', value: existing?.title || '', maxLength: 120, enterKeyHint: 'next' });
    const link = input({ type: 'url', inputMode: 'url', placeholder: 'Paste the YouTube link', value: existing?.video ? ytWatch(existing.video) : '', autocapitalize: 'off', spellcheck: false });
    const hint = h('small', {}), preview = h('div', { style: { marginBottom: '14px' } });
    const text = textarea({ placeholder: kind === 'timetable' ? 'Write the timetable here' : 'Add details (optional)', value: existing?.body || '', maxLength: 3000 });

    const check = () => {
      const v = link.value.trim(), id = youtubeId(v);
      link.removeAttribute('aria-invalid'); hint.className = '';
      mount(preview, );
      if (!v) hint.textContent = kind === 'video' ? 'Open the video on YouTube, tap Share, then Copy link.' : 'Optional. Add a YouTube video that explains the homework.';
      else if (id) {
        hint.className = 'good'; hint.textContent = 'Video found';
        preview.append(h('div', { className: 'thumb', style: { borderRadius: '14px' } }, h('img', { src: ytThumb(id), alt: '', onerror: e => e.target.remove() })));
      } else { link.setAttribute('aria-invalid', 'true'); hint.className = 'err'; hint.textContent = 'That is not a YouTube link yet. Check it and try again.'; }
    };
    link.oninput = check; check();

    const save = btn(existing ? 'Save changes' : 'Publish', async () => {
      if (lesson && !target.value) throw new Error('Choose the class and subject first.');
      if (!title.value.trim()) { title.focus(); throw new Error('Please add a title.'); }
      if (kind === 'video' && !youtubeId(link.value)) { link.focus(); throw new Error(link.value.trim() ? 'That is not a YouTube link.' : 'Paste the YouTube link for this lesson.'); }
      if (link.value.trim() && !youtubeId(link.value)) throw new Error('That is not a YouTube link.');
      await x('posts', { id: existing?.id, kind, subject_id: lesson ? target.value : undefined, class_id: lesson ? undefined : target.value,
        title: title.value, body: text.value, url: link.value });
      sh.close(); toast(existing ? 'Changes saved' : 'Published'); await onDone();
    }, { block: true });

    return [
      field(lesson ? 'Class and subject' : 'Send to', target),
      field('Title', title),
      (kind === 'video' || kind === 'homework') && field(kind === 'video' ? 'YouTube link' : 'YouTube link (optional)', link, hint),
      (kind === 'video' || kind === 'homework') && preview,
      field(kind === 'timetable' ? 'Timetable' : 'Description', text),
      save,
    ];
  });
}

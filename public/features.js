const area = (placeholder) => el('textarea', { placeholder, rows: 3, style: 'width:100%;font:inherit' });
const player = id => el('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + id, allowFullscreen: true,
  referrerPolicy: 'strict-origin-when-cross-origin', style: 'width:100%;aspect-ratio:16/9;border:0' });
const send = (path, data) => api('/api/x/' + path, data);

async function posts(box, me, kind) {
  const L = await send('lists'), rows = await send('posts?kind=' + kind), lesson = kind === 'video' || kind === 'homework';
  const items = rows.map(r => card(r.title,
    el('div', { textContent: [r.day, r.class || 'Everyone', r.subject, r.author].filter(Boolean).join(' · ') }),
    ...(r.video ? [player(r.video)] : []), el('p', { textContent: r.body, style: 'white-space:pre-wrap' }),
    ...(r.mine ? [button('Delete', async () => { if (confirm('Delete?')) { await send('delete', { id: r.id }); await posts(box, me, kind); } }, 'alt')] : [])));
  if (me.role === 'admin' || (me.role === 'teacher' && lesson)) {
    const to = lesson ? select('Class and subject', L.subjects) : select('Everyone', L.classes);
    const title = input('Title'), text = area('Description'), link = input('YouTube link'), preview = el('div');
    link.oninput = () => { const id = link.value.match(/(?:youtu\.be\/|v=|shorts\/|live\/)([\w-]{11})/)?.[1]; preview.replaceChildren(...(id ? [player(id)] : [])); };
    items.unshift(card('Add new', to, title, ...(kind === 'video' ? [link, preview] : []), text,
      button('Publish', async () => {
        await send('posts', { kind, [lesson ? 'subject_id' : 'class_id']: to.value, title: title.value, body: text.value, url: link.value });
        await posts(box, me, kind);
      })));
  }
  box.replaceChildren(...items);
}

async function sheet(box, type) {
  const L = await send('lists'), att = type === 'roll';
  const first = att ? select('Class', L.classes) : select('Exam', L.exams);
  const second = att ? input('', 'date') : select('Class and subject', L.subjects);
  if (att) second.value = L.today;
  const list = el('div');
  const load = button('Open', async () => {
    const key = att ? { class_id: first.value, day: second.value } : { exam_id: first.value, subject_id: second.value };
    const rows = await send(type + '?' + new URLSearchParams(key));
    const fields = rows.map(r => {
      const f = att ? el('select', {}, ...[['P', 'Present'], ['A', 'Absent'], ['L', 'Late']].map(([value, textContent]) => el('option', { value, textContent }))) : input('Marks out of 100', 'number');
      f.value = r.value;
      return { id: r.id, f, row: card(`${r.roll || '-'}. ${r.name}`, f) };
    });
    list.replaceChildren(...fields.map(x => x.row), button('Save', async () => {
      await send(type, { ...key, marks: Object.fromEntries(fields.map(x => [x.id, x.f.value])) });
      alert('Saved');
    }));
  });
  box.replaceChildren(card(att ? 'Attendance' : 'Enter marks', first, second, load), list);
}

async function exams(box) {
  const L = await send('lists'), name = input('New exam, e.g. Half Yearly 2027');
  box.replaceChildren(card('Exams', name, button('Add', async () => { await send('exam', { name: name.value }); await exams(box); })),
    ...L.exams.map(e => card(e.name, button(e.published ? 'Unpublish' : 'Publish results', async () => {
      if (confirm('Change publishing for ' + e.name + '?')) { await send('exam', { id: e.id }); await exams(box); }
    }, 'alt'))));
}

async function fees(box) {
  const L = await send('lists'), cls = select('Class', L.classes), title = input('Fee, e.g. January tuition'), amount = input('Amount (৳)', 'number');
  const rows = (await send('fees')).map(f => {
    const how = select('Paid by', ['Cash', 'bKash', 'Nagad', 'Bank'].map(n => ({ id: n, name: n })));
    return card(`${f.name} · ${f.title} · ৳${f.amount}`, ...(f.paid_on ? [el('div', { textContent: `Paid ${f.paid_on} · ${f.method}` })]
      : [how, button('Mark paid', async () => { if (!how.value) return alert('Choose how it was paid'); await send('fees', { id: f.id, method: how.value }); await fees(box); })]));
  });
  box.replaceChildren(card('Charge a whole class', cls, title, amount,
    button('Add fee', async () => { await send('fees', { class_id: cls.value, title: title.value, amount: amount.value }); await fees(box); })), ...rows);
}

async function record(box, part) {
  const line = textContent => el('div', { textContent });
  box.replaceChildren(...(await send('record')).map(k => card(k.name, ...(
    part === 'Attendance' ? k.attendance.map(a => line(`${a.day}: ${{ P: 'Present', A: 'Absent', L: 'Late' }[a.status]}`))
    : part === 'Fees' ? k.fees.map(f => line(`${f.title} · ৳${f.amount} · ${f.paid_on ? 'Paid ' + f.paid_on : 'Due'}`))
    : k.results.flatMap(r => [el('b', { textContent: `${r.exam} · GPA ${r.gpa}` }), ...r.rows.map(m => line(`${m.subject}: ${m.score}`))])))));
}

function tools(me, box) {
  const staff = me.role === 'admin' || me.role === 'teacher';
  const items = [['Video lessons', () => posts(box, me, 'video')], ['Homework', () => posts(box, me, 'homework')],
    ['Notices', () => posts(box, me, 'notice')], ['Timetable', () => posts(box, me, 'timetable')],
    ...(staff ? [['Attendance', () => sheet(box, 'roll')], ['Marks', () => sheet(box, 'sheet')]]
      : ['Attendance', 'Results', 'Fees'].map(n => [n, () => record(box, n)])),
    ...(me.role === 'admin' ? [['People', () => people(box)], ...['Classes', 'Students', 'Guardians'].map(t => [t, () => school(box, t)]),
      ['Exams', () => exams(box)], ['Fees', () => fees(box)]] : [])];
  return el('div', { className: 'grid' }, ...items.map(([t, f]) => button(t, f)));
}

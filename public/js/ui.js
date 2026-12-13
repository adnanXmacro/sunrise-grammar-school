// Shared UI helpers: element builder, buttons, sheets, toasts, form controls.
import { icon, PLAY } from './icons.js';
export { icon };

// h('div', {className:'x', onclick: fn}, 'text', childNode, [more]) -> element. Null/false children are skipped.
export const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k === 'attrs') for (const [a, b] of Object.entries(v)) n.setAttribute(a, b);
    else if (k in n || k.startsWith('on')) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat(Infinity).filter(c => c != null && c !== false));
  return n;
};
// Replace a node's children, skipping null/false and flattening arrays (native replaceChildren would print "false").
export const mount = (node, ...kids) => node.replaceChildren(...kids.flat(Infinity).filter(c => c != null && c !== false));
export const txt = (tag, cls, text) => h(tag, { className: cls }, text);

// ---------- formatting ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const parse = d => { const [y, m, dd] = String(d).split('-').map(Number); return new Date(y, m - 1, dd); };
export const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const fmtDay = d => {
  if (!d) return '';
  const t = parse(d), n = parse(isoToday()), diff = Math.round((n - t) / 864e5);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${t.getDate()} ${MONTHS[t.getMonth()]}` + (t.getFullYear() !== n.getFullYear() ? ' ' + t.getFullYear() : '');
};
export const dayParts = d => { const t = parse(d); return { dow: DAYS[t.getDay()], num: t.getDate(), month: MONTHS[t.getMonth()] + ' ' + t.getFullYear() }; };
export const money = n => '৳' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const initial = name => (String(name || '?').replace(/^(mr|mrs|ms|dr)\.?\s+/i, '').trim()[0] || '?').toUpperCase();
export const GRADE = { 5: 'A+', 4: 'A', 3.5: 'A-', 3: 'B', 2: 'C', 1: 'D', 0: 'F' };

// Turns http(s) links inside plain text into tappable links (built as nodes, so it is safe).
export const linkify = text => {
  const parts = String(text || '').split(/(https?:\/\/[^\s<]+)/g);
  return parts.map((p, i) => i % 2
    ? h('a', { href: p, target: '_blank', rel: 'noopener noreferrer' }, p)
    : p);
};

// ---------- YouTube ----------
const YT = /^[\w-]{11}$/;
export function youtubeId(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.split('/')[1];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/)?.[1];
    }
    return YT.test(id || '') ? id : null;
  } catch { return null; }
}
export const ytThumb = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const ytWatch = id => `https://www.youtube.com/watch?v=${id}`;

// 16:9 thumbnail; tapping it swaps in the player (no heavy iframe until the student asks for it)
export function videoThumb(id, title = 'Lesson video') {
  const box = h('button', { className: 'thumb', type: 'button', attrs: { 'aria-label': 'Play: ' + title } },
    h('img', { src: ytThumb(id), alt: '', loading: 'lazy', onerror: e => e.target.remove() }),
    h('span', { className: 'play', innerHTML: `<i>${PLAY}</i>` }));
  box.onclick = () => {
    const frame = h('iframe', {
      src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`, title,
      allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowFullscreen: true,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    const wrap = h('div', { className: 'thumb' }, frame);
    box.replaceWith(wrap);
  };
  return box;
}

// ---------- small components ----------
export const badge = (text, tone = '') => h('span', { className: 'badge ' + tone }, text);
export const avatar = (name, cls = '') => h('span', { className: 'avatar ' + cls }, initial(name));
export const tile = (name, tone = '') => h('span', { className: 'tile ' + tone }, icon(name));
export const section = (title, action) => h('div', { className: 'h-sec' }, h('h2', {}, title), action);

export const skeleton = (n = 3) => h('div', { 'aria-busy': 'true', attrs: { 'aria-label': 'Loading' } },
  ...Array.from({ length: n }, () => h('div', { className: 'skel' })));

export const empty = (ic, title, text, action) => h('div', { className: 'empty' },
  h('div', { className: 'big' }, icon(ic)), h('h3', {}, title), text && h('p', {}, text), action);

// Async-aware button: shows a spinner while the handler runs, and reports errors as a toast.
export function btn(label, onClick, { kind = '', ic, block = false, type = 'button' } = {}) {
  const b = h('button', { type, className: ['btn', kind, block && 'block'].filter(Boolean).join(' ') }, ic && icon(ic, 's20'), label);
  b.onclick = async e => {
    if (b.classList.contains('loading')) return;
    b.classList.add('loading');
    try { await onClick(e, b); } catch (err) { toast(err.message || 'Something went wrong.', 'error'); } finally { b.classList.remove('loading'); }
  };
  return b;
}

export const segmented = (options, value, onChange) => {
  const root = h('div', { className: 'seg', role: 'tablist' }, ...options.map(([k, label]) =>
    h('button', { type: 'button', role: 'tab', className: k === value ? 'on' : '', attrs: { 'aria-selected': String(k === value) }, onclick: () => onChange(k) }, label)));
  return root;
};
export const chips = (options, value, onChange) => h('div', { className: 'chips' }, ...options.map(([k, label, n]) =>
  h('button', { type: 'button', className: 'chip' + (k === value ? ' on' : ''), onclick: () => onChange(k) }, label, n != null && h('span', { className: 'n' }, n))));

// ---------- form controls ----------
export const field = (label, control, hint) => h('label', { className: 'field' }, h('span', {}, label), control, hint && (hint instanceof Node ? hint : h('small', {}, hint)));
export const input = (props = {}) => h('input', { type: 'text', autocomplete: 'off', ...props });
export const textarea = (props = {}) => h('textarea', { rows: 4, ...props });
export const select = (placeholder, items, value = '') => {
  const s = h('select', {}, placeholder != null && h('option', { value: '' }, placeholder),
    ...items.map(i => h('option', { value: i.id }, i.name + (i.login ? ' · ' + i.login : ''))));
  s.value = String(value ?? '');
  return s;
};

// ---------- toast ----------
export function toast(message, type = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', className: 'toasts', role: 'status', attrs: { 'aria-live': 'polite' } }); document.body.append(box); }
  const t = h('div', { className: 'toast ' + type }, icon(type === 'error' ? 'alert' : 'check'), h('span', {}, message));
  box.append(t);
  setTimeout(() => t.remove(), type === 'error' ? 5500 : 2600);
}

// ---------- bottom sheet (closes with the phone's Back button too) ----------
const stack = []; let skip = 0;
window.addEventListener('popstate', () => {
  if (skip > 0) { skip--; return; }
  const top = stack[stack.length - 1];
  if (top) top.close(true);
});
export function sheet(title, build) {
  const prev = document.activeElement;
  const panel = h('div', { className: 'sheet', role: 'dialog', attrs: { 'aria-modal': 'true', 'aria-label': title } }, h('div', { className: 'grab' }), title && h('h2', {}, title));
  const back = h('div', { className: 'backdrop' }, panel);
  const api = {
    panel,
    close(fromPop = false) {
      const i = stack.indexOf(api); if (i < 0) return;
      stack.splice(i, 1); back.remove();
      if (!stack.length) document.body.classList.remove('lock');
      if (!fromPop) { skip++; history.back(); }
      prev?.focus?.();
    },
  };
  back.addEventListener('pointerdown', e => { if (e.target === back) api.close(); });
  stack.push(api); history.pushState({ sheet: true }, '');
  document.body.classList.add('lock'); document.body.append(back);
  panel.append(...[].concat(build(api)).filter(Boolean));
  panel.querySelector('input:not([type=date]),select,textarea')?.focus?.({ preventScroll: true });
  return api;
}
export const closeAllSheets = () => { while (stack.length) stack[stack.length - 1].close(true); };

export const confirmSheet = (title, message, label = 'Confirm', danger = false) => new Promise(resolve => {
  let done = false;
  const s = sheet(title, sh => [
    h('p', { className: 'muted', style: { marginBottom: '16px', marginTop: '-6px' } }, message),
    h('div', { className: 'actions' },
      h('button', { className: 'btn ghost', type: 'button', onclick: () => { done = true; sh.close(); resolve(false); } }, 'Cancel'),
      h('button', { className: 'btn ' + (danger ? 'danger' : ''), type: 'button', onclick: () => { done = true; sh.close(); resolve(true); } }, label)),
  ]);
  const close = s.close; s.close = (...a) => { close(...a); if (!done) resolve(false); done = true; };
});

// Menu of actions in a sheet: items = [[icon, label, handler, tone?]]
export const actionSheet = (title, items, header) => sheet(title, sh => [
  header,
  h('div', { className: 'list' }, ...items.filter(Boolean).map(([ic, label, fn, tone]) =>
    h('button', { className: 'item', type: 'button', onclick: async () => { sh.close(); await new Promise(r => setTimeout(r, 60)); try { await fn(); } catch (e) { toast(e.message, 'error'); } } },
      tile(ic, tone), h('span', { className: 'grow t' }, label), icon('chev', 'chev s18')))),
]);

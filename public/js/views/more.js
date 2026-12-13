import { api } from '../api.js';
import { h, icon, tile, badge, avatar, section, btn, confirmSheet, toast, mount } from '../ui.js';
import { adminPage, ADMIN_PAGES } from './admin.js';

const ROLE = { admin: 'School office', teacher: 'Teacher', student: 'Student', guardian: 'Guardian' };

export async function moreView(root, ctx) {
  const { me } = ctx, sub = ctx.parts[0];
  if (sub && me.role === 'admin' && ADMIN_PAGES[sub]) return adminPage(sub, root, ctx);

  const lines = me.role === 'admin' ? [] : await api('/api/portal').catch(() => []);
  const profile = h('div', { className: 'card' }, h('div', { className: 'row' }, avatar(me.name, 'lg'),
    h('div', { className: 'grow' }, h('div', { style: { fontSize: '19px', fontWeight: 750, lineHeight: 1.25 } }, me.name),
      h('div', { className: 'row', style: { gap: '8px', marginTop: '6px' } }, badge(ROLE[me.role], 'brand'), h('span', { className: 'small muted' }, me.login || '')))));

  const info = lines.length && h('div', {}, section(me.role === 'teacher' ? 'My classes' : me.role === 'guardian' ? 'My children' : 'My class'),
    h('div', { className: 'list' }, ...lines.map(t => h('div', { className: 'item', style: { minHeight: '50px' } }, tile(me.role === 'teacher' ? 'layers' : me.role === 'guardian' ? 'user' : 'book'), h('div', { className: 'grow t' }, t)))));

  const admin = me.role === 'admin' && h('div', {}, section('School management'),
    h('div', { className: 'list' }, ...Object.entries(ADMIN_PAGES).map(([key, p]) =>
      h('a', { className: 'item', href: '#/more/' + key }, tile(p.ic, p.tone), h('div', { className: 'grow' }, h('div', { className: 't' }, p.label), h('div', { className: 's' }, p.hint)), icon('chev', 'chev s18')))));

  const install = h('button', { className: 'item', type: 'button', hidden: !window.__install, onclick: async () => {
    const e = window.__install; if (!e) return; e.prompt(); await e.userChoice; window.__install = null; install.hidden = true;
  } }, tile('download'), h('div', { className: 'grow t' }, 'Install app on this phone'), icon('chev', 'chev s18'));

  const ios = /iphone|ipad/i.test(navigator.userAgent) && !navigator.standalone;
  const app = h('div', {}, section('App'), h('div', { className: 'list' },
    install,
    ios && h('div', { className: 'item' }, tile('download'), h('div', { className: 'grow' }, h('div', { className: 't' }, 'Add to Home Screen'), h('div', { className: 's' }, 'Tap the Share button in Safari, then “Add to Home Screen”.'))),
    h('button', { className: 'item', type: 'button', onclick: async () => {
      if (!(await confirmSheet('Log out?', 'You will need your number and password to log in again.', 'Log out'))) return;
      try { await api('/api/logout', {}); } catch { /* already logged out */ }
      location.hash = ''; location.reload();
    } }, tile('logout', 'bad'), h('div', { className: 'grow t' }, 'Log out'))));

  mount(root, profile, info, admin, app, h('p', { className: 'ver' }, 'Sunrise Grammar School · v2'));
}

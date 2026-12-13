// App shell: session check, hash router, top bar, bottom navigation.
import { api } from './api.js';
import { h, icon, closeAllSheets, skeleton, empty, btn, toast, mount } from './ui.js';
import { LOGO } from './icons.js';
import { loginView } from './views/login.js';
import { homeView } from './views/home.js';
import { learnView, noticesView } from './views/posts.js';
import { workView } from './views/work.js';
import { moreView } from './views/more.js';

const root = document.getElementById('app');
const VIEWS = { home: homeView, learn: learnView, notices: noticesView, work: workView, more: moreView };
const state = { me: null, badges: {} };
let shell = null, token = 0;

const isStaff = me => me.role === 'admin' || me.role === 'teacher';
const tabs = me => [
  ['home', 'Home', 'home'],
  ['learn', 'Learn', 'learn'],
  ['notices', 'Notices', 'bell'],
  ['work', isStaff(me) ? 'Class' : 'Progress', isStaff(me) ? 'clipboard' : 'chart'],
  ['more', 'More', 'grid'],
];

export const go = (hash, replace = false) => {
  const url = '#/' + hash.replace(/^#?\/?/, '');
  if (replace) history.replaceState(null, '', url), render(); else location.hash = url;
};

// ---------- boot ----------
async function boot() {
  try { state.me = await api('/api/me'); }
  catch (e) {
    if (e.status !== 0) return showLogin();
    // No internet: don't pretend the session ended
    return mount(root, h('div', { className: 'app' }, empty('alert', 'You are offline', 'Connect to the internet to open Sunrise Grammar School.', btn('Try again', boot, { kind: 'soft' }))));
  }
  buildShell();
  if (state.me.role === 'admin') api('/api/admin/users').then(u => setBadge('more', u.filter(x => x.status === 'pending').length)).catch(() => {});
  render();
}

function showLogin(message) {
  state.me = null; shell = null; closeAllSheets();
  mount(root, );
  loginView(root, async () => { await boot(); });
  if (message) toast(message, 'error');
}

window.addEventListener('auth-lost', () => { if (state.me) showLogin('Your session ended. Please log in again.'); });
window.addEventListener('hashchange', () => { if (state.me) render(); });

// ---------- shell ----------
function buildShell() {
  const me = state.me;
  const top = h('header', { className: 'topbar' });
  const main = h('main');
  const nav = h('nav', { className: 'nav', attrs: { 'aria-label': 'Main' } }, ...tabs(me).map(([key, label, ic]) =>
    h('a', { href: '#/' + key, dataset: { tab: key } }, h('span', { className: 'pill' }, icon(ic)), label)));
  const overlay = h('div');
  shell = { top, main, nav, overlay };
  mount(root, h('div', { className: 'app' }, top, main, nav, overlay));
  window.onscroll = () => top.classList.toggle('scrolled', scrollY > 4);
}

function setBadge(tab, n) {
  state.badges[tab] = n;
  const a = shell?.nav.querySelector(`[data-tab="${tab}"]`); if (!a) return;
  a.querySelector('.dot')?.remove();
  if (n > 0) a.append(h('span', { className: 'dot', attrs: { 'aria-label': n + ' waiting' } }, n > 9 ? '9+' : String(n)));
}

function makeCtx(t, tab, parts) {
  const live = () => t === token;
  const me = state.me;
  const ctx = {
    me, parts, tab, go, staff: isStaff(me),
    title(text, backTo) { if (live()) drawTop(text, backTo); },
    fab(cfg) {
      if (!live()) return;
      shell.overlay.querySelector('.fab')?.remove();
      if (!cfg) return shell.main.classList.remove('has-fab');
      shell.main.classList.add('has-fab');
      shell.overlay.append(h('button', { className: 'fab', type: 'button', onclick: cfg.onClick }, icon(cfg.ic || 'plus'), cfg.label));
    },
    saveBar(el) {
      if (!live()) return;
      shell.overlay.querySelector('.savebar')?.remove();
      shell.main.classList.toggle('has-save', !!el);
      if (el) shell.overlay.append(h('div', { className: 'savebar' }, el));
    },
    badge: setBadge,
    live,
    rerender: () => live() && render(),
  };
  return ctx;
}

function drawTop(title, backTo) {
  const me = state.me, { top } = shell;
  const home = !title;
  mount(top, 
    backTo != null && h('button', { className: 'icon-btn back', type: 'button', attrs: { 'aria-label': 'Back' }, onclick: () => (backTo === true ? history.back() : go(backTo)) }, icon('back')),
    home
      ? h('div', { className: 'brandmark' }, h('span', { innerHTML: LOGO, style: { display: 'flex' } }), h('b', {}, 'Sunrise Grammar School'))
      : h('h1', {}, title),
    h('button', { className: 'icon-btn avatar-btn', type: 'button', attrs: { 'aria-label': 'Account' }, onclick: () => go('more') },
      h('span', { className: 'avatar sm' }, (me.name.replace(/^(mr|mrs|ms|dr)\.?\s+/i, '')[0] || '?').toUpperCase())));
}

async function render() {
  if (!state.me || !shell) return;
  const t = ++token;
  closeAllSheets();
  const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
  const tab = VIEWS[parts[0]] ? parts[0] : 'home';
  const ctx = makeCtx(t, tab, parts.slice(1));

  shell.nav.querySelectorAll('a').forEach(a => {
    const on = a.dataset.tab === tab;
    a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  Object.entries(state.badges).forEach(([k, n]) => setBadge(k, n));

  const main = h('main', {}, skeleton(3));
  shell.main.replaceWith(main); shell.main = main;
  mount(shell.overlay, );
  drawTop(tab === 'home' ? '' : tabs(state.me).find(x => x[0] === tab)[1]);
  scrollTo(0, 0);

  try {
    await VIEWS[tab](main, ctx); // views replace the skeleton once their data has loaded
  } catch (e) {
    if (t !== token) return;
    mount(main, empty('alert', 'Could not load this page', e.message || 'Please try again.', btn('Try again', () => render(), { kind: 'soft' })));
  }
}

boot();

// Installable app: offline shell via service worker, and an install button under More
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__install = e; });

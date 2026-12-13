import { api } from '../api.js';
import { h, icon, btn, field, input, segmented, toast, mount } from '../ui.js';
import { LOGO } from '../icons.js';

export function loginView(app, onDone) {
  let mode = 'login', notice = '';
  const draw = () => {
    const login = input({ name: 'username', inputMode: 'tel', autocomplete: 'username', placeholder: '01XXXXXXXXX or school ID', autocapitalize: 'off' });
    const pass = input({ name: 'password', type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', placeholder: mode === 'login' ? 'Your password' : 'Choose a password (8 or more)' });
    const eye = h('button', { type: 'button', className: '', attrs: { 'aria-label': 'Show password' } }, icon('eye'));
    eye.onclick = () => { const show = pass.type === 'password'; pass.type = show ? 'text' : 'password'; mount(eye, icon(show ? 'eyeoff' : 'eye')); };

    const submit = btn(mode === 'login' ? 'Log in' : 'Create my password', async () => {
      if (!login.value.trim()) { login.focus(); throw new Error('Enter your phone number or school ID.'); }
      if (pass.value.length < 8) { pass.focus(); throw new Error('Your password needs 8 or more characters.'); }
      const body = { login: login.value, password: pass.value };
      if (mode === 'login') { await api('/api/login', body); await onDone(); }
      else {
        const r = await api('/api/signup', body);
        mode = 'login'; notice = r.message; draw();
      }
    }, { block: true, type: 'submit' });

    const form = h('form', { noValidate: true, onsubmit: e => { e.preventDefault(); submit.click(); } },
      notice && h('div', { className: 'notice-bar ok' }, icon('check', 's20'), notice),
      mode === 'signup' && h('div', { className: 'notice-bar info' }, icon('alert', 's20'),
        'First time here? Use the number the school office has on file. After you sign up, the office will approve your account.'),
      field('Phone number or school ID', login),
      field(mode === 'login' ? 'Password' : 'New password', h('div', { className: 'pw' }, pass, eye)),
      submit);

    mount(app, h('div', { className: 'login' },
      h('div', { className: 'top' },
        h('div', { className: 'logo', innerHTML: LOGO }),
        h('h1', {}, 'Sunrise Grammar School'),
        h('p', {}, 'Lessons, homework, attendance and results in your pocket')),
      h('div', { className: 'panel' },
        segmented([['login', 'Log in'], ['signup', 'First-time sign up']], mode, m => { mode = m; notice = ''; draw(); }),
        form),
      h('p', { className: 'foot' }, 'Need help? Please contact the school office.')));
  };
  draw();
}

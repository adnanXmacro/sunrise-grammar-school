import { api } from './api.js';

export const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

export const input = (placeholder, type = 'text') =>
  el('input', { placeholder, type });

export const select = (label, items) =>
  el('select', {},
    el('option', { value: '', textContent: label }),
    ...items.map(i => el('option', {
      value: i.id,
      textContent: i.name + (i.login ? ' · ' + i.login : '')
    }))
  );

export const card = (title, ...kids) =>
  el('div', { className: 'card' },
    el('div', { className: 'card-header', textContent: title }),
    el('div', { className: 'card-body' }, ...kids));

export const button = (text, fn, className = '') => {
  const cls = className === 'alt' ? 'btn btn-alt' : 'btn btn-primary';
  return el('button', {
    textContent: text,
    className: cls + (className && className !== 'alt' ? ' ' + className : ''),
    onclick: run(fn)
  });
};

export const run = fn => async () => {
  try { await fn(); } catch (e) { toast(e.message || 'Error', 'error'); }
};

export const toast = (message, type = 'info') => {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = el('div', { id: 'toast-container', className: 'toast-container' });
    document.body.append(container);
  }
  const t = el('div', { className: `toast ${type}` },
    el('div', { textContent: message }),
    el('button', {
      className: 'btn btn-danger btn-small',
      textContent: '✕',
      onclick: () => t.remove()
    })
  );
  container.append(t);
  setTimeout(() => t.remove(), 5000);
};

export { api };

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

// Same-origin JSON calls. GET when there is no body, POST with a JSON body otherwise.
export async function api(url, body) {
  let res;
  try {
    res = await fetch(url, body === undefined ? { credentials: 'same-origin' } : {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  let data = null;
  try { data = await res.json(); } catch { /* server sent something that is not JSON */ }
  if (!res.ok) {
    if (res.status === 401 && !url.endsWith('/login') && !url.endsWith('/me')) window.dispatchEvent(new Event('auth-lost'));
    throw new ApiError(data?.error || 'Something went wrong. Please try again.', res.status);
  }
  return data;
}
export const x = (path, body) => api('/api/x/' + path, body);

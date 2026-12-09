const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const apiBaseUrl = API_BASE;

export const TOKEN_KEY = 'voiceloom_token';
export const USER_KEY = 'voiceloom_user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(path, { method = 'GET', body, headers = {}, isForm = false, signal } = {}) {
  const token = getToken();

  const opts = { method, headers: { ...headers }, signal };
  if (token) opts.headers.Authorization = `Bearer ${token}`;

  if (body !== undefined && body !== null) {
    if (isForm) {
      opts.body = body;
    } else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }

  const res = await fetch(`${API_BASE}${path}`, opts);

  if (res.status === 401 && token) {
    clearSession();
    window.dispatchEvent(new CustomEvent('voiceloom:unauthorized'));
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : await res.blob();

  if (!res.ok) {
    const message =
      (data && data.error && data.error.message) ||
      (data && data.message) ||
      `Request failed (${res.status})`;
    throw new ApiError(message, res.status, data?.error?.code);
  }

  return data;
}

export async function apiBlob(path, { method = 'GET', body } = {}) {
  const token = getToken();
  const opts = { method, headers: {} };
  if (token) opts.headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}${path}`, opts);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      message = j?.error?.message || message;
    } catch {}
    throw new ApiError(message, res.status);
  }
  return { blob: await res.blob(), contentType: res.headers.get('content-type') };
}

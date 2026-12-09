import { create } from 'zustand';
import { api, getToken, setSession, clearSession, USER_KEY } from '../lib/api';

function readUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

export const useAuthStore = create((set) => ({
  user: readUser(),
  token: getToken(),
  loading: false,
  bootstrapped: false,

  async bootstrap() {
    const token = getToken();
    if (!token) {
      set({ bootstrapped: true });
      return;
    }
    try {
      const { user } = await api('/api/auth/me');
      set({ user, token, bootstrapped: true });
    } catch {
      clearSession();
      set({ user: null, token: null, bootstrapped: true });
    }
  },

  async login(username, password) {
    const { token, user } = await api('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    setSession(token, user);
    set({ user, token });
    return user;
  },

  async register(username, password) {
    const { token, user } = await api('/api/auth/register', {
      method: 'POST',
      body: { username, password },
    });
    setSession(token, user);
    set({ user, token });
    return user;
  },

  logout() {
    clearSession();
    set({ user: null, token: null });
  },
}));

import { create } from 'zustand';
import { api } from '../api';

// Who is signed in, and whether the server still needs its first-run setup.
export const useAuth = create((set) => ({
  status: null, // { setupNeeded, setupDone, user }
  async load() {
    try {
      set({ status: await api.get('/api/auth/status') });
    } catch {
      set({ status: { setupNeeded: false, setupDone: true, user: null } });
    }
  },
  setUser(user) {
    set((s) => ({ status: { ...(s.status || {}), setupNeeded: false, user } }));
  },
  async logout() {
    await api.post('/api/auth/logout').catch(() => {});
    window.location.href = '/';
  },
}));

export const useUser = () => useAuth((s) => s.status?.user || null);
export const useIsAdmin = () => useAuth((s) => s.status?.user?.role === 'admin');

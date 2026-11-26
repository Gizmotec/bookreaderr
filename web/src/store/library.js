import { create } from 'zustand';
import { api } from '../api';

// Shared library list (used by the sidebar, Home and the Library page).
export const useLibrary = create((set, get) => ({
  books: null,
  stamp: null,
  async load(force) {
    try {
      const d = await api.get('/api/library');
      if (force || d.lastScan !== get().stamp || !get().books) set({ books: d.books, stamp: d.lastScan });
      else set({ books: d.books });
    } catch {
      if (!get().books) set({ books: [] });
    }
  },
}));

export const isListening = (b) => b.progress && !b.progress.finished && b.progress.position > 5;
export const isFinished = (b) => !!b.progress?.finished;
export const isNew = (b) => !b.progress || (!b.progress.finished && b.progress.position <= 5);

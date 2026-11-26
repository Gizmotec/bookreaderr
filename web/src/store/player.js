// Global audiobook player. One <audio> element, many files per book.
import { create } from 'zustand';
import { api } from '../api';
import { useAuth } from './auth';

const audio = new Audio();
audio.preload = 'auto';

const ls = {
  get: (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

export function chapterAt(book, pos) {
  if (!book?.chapters?.length) return { index: -1, chapter: null };
  let idx = book.chapters.findIndex((c) => pos >= c.start && pos < c.end - 0.01);
  if (idx === -1) idx = pos >= book.duration - 1 ? book.chapters.length - 1 : 0;
  return { index: idx, chapter: book.chapters[idx] };
}

function fileAt(book, pos) {
  const files = book.files;
  for (let i = files.length - 1; i >= 0; i--) if (pos >= files[i].start) return i;
  return 0;
}

let lastSaved = 0;
let pausedAt = 0;
let pendingSeek = null;

export const usePlayer = create((set, get) => ({
  book: null,
  fileIndex: 0,
  position: 0,
  playing: false,
  buffering: false,
  speed: ls.get('bookreaderr.speed', 1),
  volume: ls.get('bookreaderr.volume', 1),
  sleep: null, // { type: 'time', endsAt } | { type: 'chapter' }
  expanded: false,
  panel: ls.get('bookreaderr.panel', true), // desktop "Now playing" side panel
  error: null,

  setPanel(panel) {
    ls.set('bookreaderr.panel', panel);
    set({ panel });
  },

  async play(book, startAt) {
    const cur = get();
    if (cur.book?.id === book.id && startAt == null) {
      if (!cur.playing) get().toggle();
      return;
    }
    let pos = startAt;
    if (pos == null) {
      const p = book.progress || (await api.get(`/api/progress`).then((all) => all[book.id]).catch(() => null));
      pos = p && !p.finished ? p.position : 0;
    }
    set({ book, position: pos, error: null });
    ls.set('bookreaderr.last', { id: book.id, uid: useAuth.getState().status?.user?.id });
    get()._load(pos, true);
    updateMediaSession(book);
  },

  _load(pos, autoplay) {
    const { book } = get();
    if (!book) return;
    const i = fileAt(book, pos);
    const offset = Math.max(0, pos - book.files[i].start);
    const src = `/api/library/${book.id}/file/${i}`;
    if (get().fileIndex !== i || !audio.src.endsWith(src)) {
      set({ fileIndex: i, buffering: true });
      pendingSeek = offset;
      audio.src = src;
      audio.load();
    } else {
      audio.currentTime = offset;
    }
    audio.playbackRate = get().speed;
    audio.volume = get().volume;
    if (autoplay) audio.play().catch(() => set({ playing: false }));
  },

  toggle() {
    const { book } = get();
    if (!book) return;
    if (audio.paused) {
      // Rewind a little after a long break so you don't lose the thread.
      if (pausedAt && Date.now() - pausedAt > 5 * 60 * 1000) get().skip(-10);
      if (!audio.src) get()._load(get().position, true);
      else audio.play().catch(() => {});
    } else audio.pause();
  },

  pause() {
    audio.pause();
  },

  seek(pos) {
    const { book } = get();
    if (!book) return;
    pos = Math.max(0, Math.min(book.duration - 0.5, pos));
    set({ position: pos });
    get()._load(pos, !audio.paused);
    get().saveProgress(true);
  },

  skip(delta) {
    get().seek(get().position + delta);
  },

  chapter(dir) {
    const { book, position } = get();
    if (!book) return;
    const { index, chapter } = chapterAt(book, position);
    if (dir < 0 && chapter && position - chapter.start > 3) return get().seek(chapter.start);
    const next = book.chapters[index + dir];
    if (next) get().seek(next.start);
  },

  setSpeed(speed) {
    audio.playbackRate = speed;
    ls.set('bookreaderr.speed', speed);
    set({ speed });
  },

  setVolume(volume) {
    audio.volume = volume;
    ls.set('bookreaderr.volume', volume);
    set({ volume });
  },

  setSleep(sleep) {
    set({ sleep });
  },

  setExpanded(expanded) {
    set({ expanded });
  },

  close() {
    get().saveProgress(true);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    set({ book: null, playing: false, expanded: false, sleep: null });
    ls.set('bookreaderr.last', null);
  },

  saveProgress(force = false) {
    const { book, position } = get();
    if (!book) return;
    if (!force && Date.now() - lastSaved < 10000) return;
    lastSaved = Date.now();
    fetch(`/api/progress/${book.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ position, duration: book.duration }),
      keepalive: true,
    }).catch(() => {});
  },
}));

// ----- wire the <audio> element to the store -----
const S = () => usePlayer.getState();

audio.addEventListener('loadedmetadata', () => {
  if (pendingSeek != null) {
    audio.currentTime = pendingSeek;
    pendingSeek = null;
  }
  audio.playbackRate = S().speed;
});
audio.addEventListener('playing', () => usePlayer.setState({ playing: true, buffering: false }));
audio.addEventListener('play', () => usePlayer.setState({ playing: true }));
audio.addEventListener('waiting', () => usePlayer.setState({ buffering: true }));
audio.addEventListener('canplay', () => usePlayer.setState({ buffering: false }));
audio.addEventListener('pause', () => {
  pausedAt = Date.now();
  usePlayer.setState({ playing: false });
  S().saveProgress(true);
});
audio.addEventListener('error', () => {
  if (!audio.getAttribute('src')) return;
  usePlayer.setState({ playing: false, buffering: false, error: 'This file could not be played.' });
});
audio.addEventListener('timeupdate', () => {
  const { book, fileIndex, sleep } = S();
  if (!book || pendingSeek != null) return;
  const prev = S().position;
  const position = book.files[fileIndex].start + audio.currentTime;
  usePlayer.setState({ position });
  S().saveProgress();

  if (sleep?.type === 'time' && Date.now() >= sleep.endsAt) {
    audio.pause();
    usePlayer.setState({ sleep: null });
  } else if (sleep?.type === 'chapter') {
    const { chapter } = chapterAt(book, prev);
    if (chapter && prev < chapter.end && position >= chapter.end - 0.25) {
      audio.pause();
      usePlayer.setState({ sleep: null });
    }
  }
  if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && book.duration) {
    try {
      navigator.mediaSession.setPositionState({ duration: book.duration, position: Math.min(position, book.duration), playbackRate: audio.playbackRate });
    } catch {}
  }
});
audio.addEventListener('ended', () => {
  const { book, fileIndex } = S();
  if (!book) return;
  if (fileIndex < book.files.length - 1) {
    S()._load(book.files[fileIndex + 1].start, true);
  } else {
    usePlayer.setState({ playing: false, position: book.duration });
    fetch(`/api/progress/${book.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ position: book.duration, duration: book.duration, finished: true }),
    }).catch(() => {});
  }
});

window.addEventListener('pagehide', () => S().saveProgress(true));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') S().saveProgress(true);
});

function updateMediaSession(book) {
  if (!('mediaSession' in navigator)) return;
  const art = book.cover ? [{ src: new URL(book.cover, location.origin).href, sizes: '512x512', type: 'image/jpeg' }] : [];
  navigator.mediaSession.metadata = new MediaMetadata({ title: book.title, artist: (book.authors || []).join(', '), album: book.series?.[0]?.title || 'Audiobook', artwork: art });
  const ms = navigator.mediaSession;
  const h = (a, fn) => {
    try {
      ms.setActionHandler(a, fn);
    } catch {}
  };
  h('play', () => S().toggle());
  h('pause', () => S().pause());
  h('seekbackward', (d) => S().skip(-(d.seekOffset || 15)));
  h('seekforward', (d) => S().skip(d.seekOffset || 30));
  h('seekto', (d) => S().seek(d.seekTime));
  h('previoustrack', () => S().chapter(-1));
  h('nexttrack', () => S().chapter(1));
}

// Restore the last book (paused) so the mini player is there after a reload.
export async function restoreLast() {
  const last = ls.get('bookreaderr.last', null);
  // Only bring back a book this same person was playing on this browser.
  if (!last?.id || S().book || last.uid !== useAuth.getState().status?.user?.id) return;
  try {
    const book = await api.get(`/api/library/${last.id}`);
    const pos = book.progress && !book.progress.finished ? book.progress.position : 0;
    usePlayer.setState({ book, position: pos, fileIndex: fileAt(book, pos) });
    updateMediaSession(book);
  } catch {}
}

import { api, bustCache } from '../api';
import { toast } from '../components/ui';
import { useSystem } from '../components/Layout';

export const toPayload = (b) => ({
  asin: b.asin,
  title: b.title,
  subtitle: b.subtitle,
  authors: b.authors,
  narrators: b.narrators,
  series: b.series,
  cover: b.cover,
  description: b.description,
  genres: b.genres,
  releaseDate: b.releaseDate,
  rating: b.rating,
  runtimeMin: b.runtimeMin,
});

// "Get it": add to Wanted, then search indexers and grab the best release.
export async function getIt(b) {
  try {
    await api.post('/api/wanted', { book: toPayload(b) });
    const r = await api.post(`/api/wanted/${b.asin}/search`);
    bustCache('/api/');
    useSystem.getState().refresh();
    if (r.grabbed) toast.ok(`Downloading “${b.title}”`);
    else if (r.searching) toast.ok(`Still looking for “${b.title}” in more ways (author, series, other stores). Check Downloads → Wanted in a minute.`);
    else if (r.outcome === 'not_released') toast.ok(`“${b.title}” is not out yet. ${r.note}`);
    else if (r.outcome === 'too_new') toast.ok(`“${b.title}” is very new. It is on your Wanted list, and bookreaderr checks every 3 hours.`);
    else if (r.candidates > 0) toast.ok(`No exact match for “${b.title}”. ${r.note} Open the book and press “Choose release”.`);
    else if (r.outcome === 'ebook_only') toast.ok(`Only the ebook of “${b.title}” is on your indexers. It stays on your Wanted list.`);
    else toast.ok(`“${b.title}” is not on your indexers yet. It is on your Wanted list, and bookreaderr keeps looking.`);
    return r.grabbed;
  } catch (e) {
    toast.err(e.message);
    return false;
  }
}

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
    else if (r.candidates > 0)
      toast.ok(`No exact match for “${b.title}”, but ${r.candidates} possible ${r.candidates === 1 ? 'release' : 'releases'} found. Open the book and press “Choose release” to pick one.`);
    else toast.ok(`“${b.title}” is not on your indexers yet. It is on your Wanted list, and bookreaderr checks again every few hours.`);
    return r.grabbed;
  } catch (e) {
    toast.err(e.message);
    return false;
  }
}

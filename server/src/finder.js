// Fallback ladder for finding a book on the indexers.
//
// Each step tries a different way to name the book. We stop at the first step that
// finds a release we are sure about (see prowlarr.isConfident). If no step finds one,
// we say why (not out yet, very new, only an ebook, only a series pack...) so the
// Wanted list can retry at a sensible time.
import * as prowlarr from './prowlarr.js';
import * as audible from './audible.js';
import { settings } from './store.js';

const { cleanTitle, surname, norm } = prowlarr;
const DAY = 86400000;

const uniq = (arr) => [...new Set(arr.map((q) => q.replace(/\s+/g, ' ').trim()).filter((q) => q.length > 1))];
const noArticle = (t) => t.replace(/^(the|a|an)\s+/i, '');
const swapAnd = (t) => (/&/.test(t) ? t.replace(/\s*&\s*/g, ' and ') : / and /i.test(t) ? t.replace(/ and /gi, ' & ') : null);
const noApostrophe = (t) => (/['’]/.test(t) ? t.replace(/['’]s\b/g, 's').replace(/['’]/g, '') : null);

function seriesInfo(book) {
  const s = (book.series || [])[0];
  if (!s?.title) return null;
  const n = s.sequence ? String(s.sequence).replace(/^0+(?=\d)/, '') : null;
  return { title: cleanTitle(s.title), n };
}

// The steps. Each returns a list of [query, categories].
const STEPS = [
  {
    key: 'exact',
    label: 'Title and author',
    queries: (b) => {
      const t = cleanTitle(b.title);
      const a = (b.authors || [])[0] || '';
      return [
        [`${t} ${surname(a)}`, []],
        [t, []],
        [`${t} ${a}`, [3030]],
      ];
    },
  },
  {
    key: 'variants',
    label: 'Other ways to write the title',
    queries: (b) => {
      const t = cleanTitle(b.title);
      const a = (b.authors || [])[0] || '';
      const last = surname(a);
      const sr = seriesInfo(b);
      const full = String(b.title || '').replace(/[()[\]:]/g, ' ');
      const out = [];
      if (full.length < 90 && norm(full) !== norm(t)) out.push(full);
      if (b.subtitle && b.subtitle.length < 60) out.push(`${t} ${b.subtitle}`);
      for (const v of [swapAnd(t), noApostrophe(t), noArticle(t) !== t ? noArticle(t) : null]) if (v) out.push(`${v} ${last}`);
      if (sr?.n) {
        const pad = sr.n.padStart(2, '0');
        out.push(`${sr.title} ${sr.n}`, `${sr.title} Book ${sr.n}`, `${sr.title} ${pad}`, `${last} ${sr.title} ${sr.n}`);
      }
      const narr = surname((b.narrators || [])[0] || '');
      if (narr && narr !== last) out.push(`${t} ${narr}`);
      return uniq(out).map((q) => [q, []]);
    },
  },
  {
    key: 'wide',
    label: 'Everything by the author and series',
    queries: (b) => {
      const a = (b.authors || [])[0] || '';
      const sr = seriesInfo(b);
      const out = [];
      if (a) {
        out.push(a);
        // "B.V. Larson" is often written "BV Larson" or "B V Larson".
        const squashed = a.replace(/\b([A-Z])\.\s*/g, '$1');
        if (squashed !== a) out.push(squashed);
      }
      if (sr) out.push(sr.title, `${sr.title} ${surname(a)}`);
      return uniq(out).map((q) => [q, []]);
    },
  },
  {
    key: 'regions',
    label: 'Title in other Audible stores',
    queries: async (b) => {
      const a = (b.authors || [])[0] || '';
      const last = surname(a);
      if (!last) return [];
      const mine = norm(cleanTitle(b.title));
      const here = settings().audibleRegion || 'us';
      const titles = new Set();
      await Promise.all(
        ['us', 'uk', 'ca', 'au']
          .filter((r) => r !== here)
          .map(async (r) => {
            try {
              const { items } = await audible.search(`${cleanTitle(b.title)} ${a}`, 0, 8, r);
              for (const it of items) {
                const sameAuthor = (it.authors || []).some((x) => surname(x) === last);
                const sameLength = !b.runtimeMin || !it.runtimeMin || Math.abs(it.runtimeMin - b.runtimeMin) <= Math.max(20, b.runtimeMin * 0.08);
                const t = cleanTitle(it.title);
                if (!sameAuthor || !sameLength) continue;
                // Same book, other store: its title and subtitle are valid names for matching too.
                (b._alts ||= []).push({ title: it.title, subtitle: it.subtitle || null });
                if (norm(t) !== mine) titles.add(t);
              }
            } catch {}
          })
      );
      return uniq([...titles].slice(0, 4).flatMap((t) => [`${t} ${last}`, t])).map((q) => [q, []]);
    },
  },
];

// "Series 1-5", "Books 6 thru 11", "[1 3]" -> covers book n?
function packRange(title) {
  const m = title.match(/(?:^|[^\d])(\d{1,3})\s*(?:-|–|to|thru|through)\s*(\d{1,3})(?!\d)/i) || title.match(/[[(](\d{1,3})\s+(\d{1,3})[\])]/);
  if (!m) return null;
  const a = Number(m[1]);
  const z = Number(m[2]);
  return a < z && z - a < 60 ? [a, z] : null;
}

function classify(book, all, rawCount, ebookHits) {
  const today = new Date().toISOString().slice(0, 10);
  const sr = seriesInfo(book);
  const n = sr?.n ? Number(sr.n) : null;
  const last = surname((book.authors || [])[0] || '');
  const packs = [];
  if (n) {
    const srWords = norm(sr.title).split(' ').filter((w) => w.length > 2);
    for (const r of all) {
      const t = norm(r.title);
      const range = packRange(r.title);
      const aboutSeries = srWords.length && srWords.every((w) => t.includes(w));
      if (range && range[0] <= n && n <= range[1] && (aboutSeries || (last && t.includes(last))) && r.seeders > 0) {
        r.pack = range;
        packs.push(r);
      }
    }
  }
  // Close matches only: most of the title, or half of it plus the author.
  const possible = all.filter((r) => !r.pack && r.seeders > 0 && r.rel && (r.rel.phrase || r.rel.titleHit >= 0.75 || (r.rel.author && r.rel.titleHit >= 0.5)) && (r.rel.author || r.rel.phrase));
  const rel = book.releaseDate || null;
  const ageDays = rel ? (Date.now() - new Date(rel).getTime()) / DAY : null;

  if (rel && rel > today) return { outcome: 'not_released', note: `Comes out on ${rel}. It will be grabbed after release.`, retryAt: new Date(rel).getTime() + 2 * 3600000, packs, possible };
  if (ageDays != null && ageDays < 21) {
    const extra = possible.length ? ` ${possible.length} possible ${possible.length === 1 ? 'release' : 'releases'} found, which you can check yourself.` : '';
    return { outcome: 'too_new', note: `Came out ${Math.max(0, Math.round(ageDays))} days ago. New books usually reach the indexers within days or weeks. Checking every 3 hours.${extra}`, retryAt: Date.now() + 3 * 3600000, packs, possible };
  }
  if (possible.length) return { outcome: 'candidates', note: `${possible.length} possible ${possible.length === 1 ? 'release' : 'releases'}, but none is clearly this book. You can pick one.`, packs, possible };
  if (packs.length) return { outcome: 'pack', note: `Only found in a series pack (${packs.length}). You can pick one.`, packs, possible };
  if (ebookHits) return { outcome: 'ebook_only', note: 'Only the ebook is on your indexers, not the audiobook.', packs, possible };
  return { outcome: 'not_found', note: rawCount ? 'Nothing on your indexers matches this book yet.' : 'Your indexers found nothing for this book yet.', packs, possible };
}

/**
 * Run the ladder.
 * @param book catalog book (title, authors, narrators, series, releaseDate, runtimeMin)
 * @param opts.budgetMs stop starting new steps after this long (the rest can run later)
 * @param opts.fromStep start at this step index (used to continue in the background)
 */
export async function hunt(input, { budgetMs = Infinity, fromStep = 0, onStep } = {}) {
  const started = Date.now();
  const book = { ...input, _alts: [] }; // local copy: steps may add other-store titles
  // Not out yet: do not search at all. Torrents for unreleased books are almost always fakes.
  const today = new Date().toISOString().slice(0, 10);
  if (book.releaseDate && book.releaseDate > today) {
    return { done: true, outcome: 'not_released', note: `Comes out on ${book.releaseDate}. It will be grabbed after release.`, retryAt: new Date(book.releaseDate).getTime() + 2 * 3600000, steps: [], results: [], packs: [], possible: [] };
  }
  const lists = [];
  const tried = new Set();
  const steps = [];
  let ebookHits = 0;
  let rawCount = 0;
  let merged = [];
  const minSeeders = settings().minSeeders || 1;
  const wantWords = norm(cleanTitle(book.title));
  const last = surname((book.authors || [])[0] || '');

  for (let i = fromStep; i < STEPS.length; i++) {
    if (Date.now() - started > budgetMs) return { done: false, nextStep: i, steps, results: merged };
    const step = STEPS[i];
    const qs = (await step.queries(book)).filter(([q]) => !tried.has(q.toLowerCase()));
    qs.forEach(([q]) => tried.add(q.toLowerCase()));
    onStep?.(step);
    const res = qs.length ? await Promise.all(qs.slice(0, 8).map(([q, c]) => prowlarr.rawSearch(q, c))) : [];
    // Even with no new searches, a step can teach us new names for the book (other stores),
    // so judge everything found so far again below.
    for (const list of res) {
      rawCount += list.length;
      for (const r of list) {
        const t = norm(r.title);
        if (/\b(epub|mobi|azw3?|pdf)\b/.test(t) && wantWords && t.includes(wantWords) && (!last || t.includes(last))) ebookHits++;
      }
    }
    lists.push(...res);
    merged = prowlarr.mergeShape(lists, book);
    const best = merged.find((r) => r.confident && r.seeders >= minSeeders);
    steps.push({ key: step.key, label: step.label, queries: qs.map(([q]) => q), found: !!best });
    if (best) return { done: true, outcome: 'found', best, step: step.key, steps, results: merged };
  }
  const c = classify(book, merged, rawCount, ebookHits);
  return { done: true, ...c, steps, results: merged };
}

export const STEP_COUNT = STEPS.length;

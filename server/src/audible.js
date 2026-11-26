// Discovery + metadata via Audible's public catalog API (no account needed).
import { settings } from './store.js';

const HOSTS = {
  us: 'api.audible.com',
  uk: 'api.audible.co.uk',
  ca: 'api.audible.ca',
  au: 'api.audible.com.au',
  de: 'api.audible.de',
  fr: 'api.audible.fr',
  it: 'api.audible.it',
  es: 'api.audible.es',
  in: 'api.audible.in',
  jp: 'api.audible.co.jp',
};

const RG = 'media,contributors,product_attrs,product_desc,rating,series,category_ladders';
const cache = new Map();
const TTL = 1000 * 60 * 30;

function host(region) {
  return HOSTS[region || settings().audibleRegion] || HOSTS.us;
}

async function call(pathname, params = {}, region) {
  const url = new URL(`https://${host(region)}/1.0/${pathname}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, v);
  const key = url.toString();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const res = await fetch(url, { headers: { 'User-Agent': 'Bookreaderr/1.0', Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Audible ${res.status}`);
  const data = await res.json();
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return data;
}

export function normalize(p) {
  if (!p) return null;
  const imgs = p.product_images || {};
  const cover = imgs['900'] || imgs['500'] || Object.values(imgs)[0] || null;
  const dist = p.rating?.overall_distribution;
  const genres = [];
  for (const ladder of p.category_ladders || []) {
    for (const c of ladder.ladder || []) if (!genres.find((g) => g.id === c.id)) genres.push({ id: c.id, name: c.name });
  }
  return {
    asin: p.asin,
    title: p.title,
    subtitle: p.subtitle || null,
    authors: (p.authors || []).map((a) => a.name),
    narrators: (p.narrators || []).map((a) => a.name),
    cover,
    runtimeMin: p.runtime_length_min || null,
    series: (p.series || []).map((s) => ({ asin: s.asin, title: s.title, sequence: s.sequence })),
    rating: dist ? Number(dist.display_average_rating) : null,
    ratingCount: dist?.num_ratings || 0,
    releaseDate: p.release_date || null,
    publisher: p.publisher_name || null,
    language: p.language || null,
    summary: p.merchandising_summary || null,
    description: p.publisher_summary || p.merchandising_summary || null,
    genres: genres.slice(0, 6),
    abridged: p.format_type === 'abridged',
  };
}

const list = (data) => (data.products || data.similar_products || []).map(normalize).filter((b) => b && b.title);

export async function search(q, page = 0, num = 30, region) {
  const data = await call(
    'catalog/products',
    {
      keywords: q,
      num_results: num,
      page,
      products_sort_by: 'Relevance',
      response_groups: RG,
      image_sizes: '500,900',
    },
    region
  );
  return { total: data.total_results || 0, items: list(data) };
}

export async function shelf({ categoryId, sort = 'BestSellers', num = 24, page = 0 } = {}) {
  const data = await call('catalog/products', {
    category_id: categoryId,
    num_results: num,
    page,
    products_sort_by: sort,
    response_groups: RG,
    image_sizes: '500,900',
  });
  return list(data).filter((b) => (b.runtimeMin || 0) > 60);
}

export async function product(asin) {
  const data = await call(`catalog/products/${encodeURIComponent(asin)}`, {
    response_groups: RG,
    image_sizes: '500,900',
  });
  return normalize(data.product);
}

export async function similar(asin, type = 'InTheSameSeries', num = 20) {
  try {
    const data = await call(`catalog/products/${encodeURIComponent(asin)}/sims`, {
      similarity_type: type,
      num_results: num,
      response_groups: RG,
      image_sizes: '500',
    });
    return list(data);
  } catch {
    return [];
  }
}

export async function categories() {
  const data = await call('catalog/categories', { categories_num_levels: 1 });
  return (data.categories || []).map((c) => ({ id: c.id, name: c.name }));
}

export const REGIONS = Object.keys(HOSTS);

// Sub-genres of one genre (for example Fantasy and Science Fiction under Sci-Fi & Fantasy).
export async function subcategories(id) {
  const data = await call(`catalog/categories/${encodeURIComponent(id)}`, { categories_num_levels: 1 });
  return (data.category?.children || []).map((c) => ({ id: c.id, name: c.name }));
}

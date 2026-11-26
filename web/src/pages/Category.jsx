import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { cached } from '../api';
import { CatalogCard, gridCls } from '../components/BookCard';
import { Chips, Spinner } from '../components/ui';

const MAX_PAGES = 40; // 40 x 50 = 2000 books per list

export function CategoryGrid({ id }) {
  const [sort, setSort] = useState('best');
  const [sub, setSub] = useState('all');
  const [subs, setSubs] = useState([]);
  const [items, setItems] = useState(null);
  const [page, setPage] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [done, setDone] = useState(false);
  const sentinel = useRef(null);
  const cat = sub === 'all' ? id : sub;

  useEffect(() => {
    setSub('all');
    setSubs([]);
    cached(`/api/discover/category/${id}/subs`, 6 * 3600 * 1000).then(setSubs).catch(() => {});
  }, [id]);

  // First page whenever the genre, sub-genre or sort changes.
  useEffect(() => {
    let live = true;
    setItems(null);
    setPage(0);
    setDone(false);
    cached(`/api/discover/category/${cat}?sort=${sort}&page=0`)
      .then((r) => live && (setItems(r), setDone(r.length === 0)))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [cat, sort]);

  const more = async () => {
    if (loadingMore || done || !items) return;
    const next = page + 1;
    if (next >= MAX_PAGES) return setDone(true);
    setLoadingMore(true);
    try {
      const r = await cached(`/api/discover/category/${cat}?sort=${sort}&page=${next}`);
      setItems((old) => {
        const have = new Set(old.map((b) => b.asin));
        return [...old, ...r.filter((b) => !have.has(b.asin))];
      });
      setPage(next);
      if (!r.length) setDone(true);
    } catch {
      setDone(true);
    } finally {
      setLoadingMore(false);
    }
  };

  // Load the next page when the bottom of the grid comes into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && more(), { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  });

  return (
    <>
      <Chips
        className="mb-3 px-3"
        value={sort}
        onChange={setSort}
        options={[
          { value: 'best', label: 'Best sellers' },
          { value: 'new', label: 'New releases' },
          { value: 'rating', label: 'Top rated' },
        ]}
      />
      {subs.length > 0 && (
        <Chips className="mb-4 px-3" value={sub} onChange={setSub} options={[{ value: 'all', label: 'All' }, ...subs.map((s) => ({ value: s.id, label: s.name }))]} />
      )}
      <div className={gridCls}>
        {items
          ? items.map((b) => <CatalogCard key={b.asin} b={b} className="fade-in" />)
          : Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="p-3">
                <div className="skeleton aspect-square rounded-md" />
                <div className="skeleton mt-3 h-4 w-4/5 rounded" />
                <div className="skeleton mt-2 h-3 w-1/2 rounded" />
              </div>
            ))}
      </div>
      {items && !done && (
        <div ref={sentinel} className="flex justify-center py-8">
          {loadingMore && <Spinner className="size-6" />}
        </div>
      )}
    </>
  );
}

export default function Category() {
  const { id } = useParams();
  const [params] = useSearchParams();
  return (
    <div className="px-3 pt-2 pb-10 md:px-5">
      <div className="px-3 pt-4 pb-6">
        <div className="text-[13px] font-semibold text-ink-400">Genre</div>
        <h1 className="mt-1 text-[clamp(32px,5vw,64px)] leading-none font-extrabold tracking-[-0.04em]">{params.get('name') || 'Category'}</h1>
      </div>
      <CategoryGrid id={id} />
    </div>
  );
}

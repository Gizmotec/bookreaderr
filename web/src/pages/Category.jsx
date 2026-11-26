import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { cached } from '../api';
import { CatalogCard, gridCls } from '../components/BookCard';
import { Chips } from '../components/ui';

export function CategoryGrid({ id }) {
  const [sort, setSort] = useState('best');
  const [items, setItems] = useState(null);
  useEffect(() => {
    setItems(null);
    cached(`/api/discover/category/${id}?sort=${sort}`).then(setItems).catch(() => setItems([]));
  }, [id, sort]);
  return (
    <>
      <Chips
        className="mb-4 px-3"
        value={sort}
        onChange={setSort}
        options={[
          { value: 'best', label: 'Best sellers' },
          { value: 'new', label: 'New releases' },
          { value: 'rating', label: 'Top rated' },
        ]}
      />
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

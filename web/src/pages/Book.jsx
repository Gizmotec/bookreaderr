import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowDownToLine, Play, Star, Bookmark, BookmarkCheck, ListFilter, LoaderCircle } from 'lucide-react';
import { api, bustCache, cached } from '../api';
import Cover from '../components/Cover';
import { CatalogCard, Shelf, shelfItem } from '../components/BookCard';
import ReleasesPanel from '../components/ReleasesPanel';
import { Button, IconButton, Spinner, toast } from '../components/ui';
import { minutes, safeHtml, joinNames } from '../lib/format';
import { usePlayer } from '../store/player';
import { getIt, toPayload } from '../lib/actions';

// ---------- shared pieces for both book pages ----------
export function DetailHeader({ cover, title, author, label = 'Audiobook', subtitle, meta }) {
  return (
    <header className="relative bg-gradient-to-b from-ink-600 to-ink-800 px-6 pt-6 pb-6 md:-mt-16 md:px-8 md:pt-24">
      <div className="flex flex-col gap-6 @xl:flex-row @xl:items-end">
        <Cover src={cover} title={title} author={author} className="w-48 shadow-[0_12px_40px_rgba(0,0,0,0.6)] md:w-[232px]" rounded="rounded-md" shadow={false} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold">{label}</div>
          <h1 className="mt-2 line-clamp-3 text-[clamp(32px,5.2vw,80px)] leading-[0.98] font-extrabold tracking-[-0.045em]">{title}</h1>
          {subtitle && <p className="mt-3 line-clamp-2 text-base text-ink-200">{subtitle}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink-200">{meta}</div>
        </div>
      </div>
    </header>
  );
}

export const Dot = () => <span className="text-ink-300">•</span>;

export function ActionBar({ children }) {
  return <div className="flex items-center gap-5 bg-gradient-to-b from-ink-800/70 to-transparent px-6 py-6 md:px-8">{children}</div>;
}

export function BigCircle({ onClick, label, busy, children, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={label}
      title={label}
      className="grid size-14 shrink-0 place-items-center rounded-full bg-accent-400 text-black transition hover:scale-[1.05] hover:bg-accent-300 active:scale-95 disabled:opacity-60"
    >
      {busy ? <LoaderCircle className="size-6 animate-spin" /> : children}
    </button>
  );
}

export function Description({ html }) {
  const [more, setMore] = useState(false);
  if (!html) return null;
  return (
    <div>
      <div className={`prose-desc relative text-[15px] leading-relaxed text-ink-300 ${more ? '' : 'max-h-[9.5rem] overflow-hidden'}`}>
        <div dangerouslySetInnerHTML={{ __html: safeHtml(html) }} />
        {!more && <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-ink-950 to-transparent md:from-ink-900" />}
      </div>
      <button onClick={() => setMore(!more)} className="mt-2 text-sm font-bold text-ink-100 hover:underline">
        {more ? 'Show less' : 'Show more'}
      </button>
    </div>
  );
}

export function InfoCard({ rows }) {
  const shown = rows.filter((r) => r[1]);
  if (!shown.length) return null;
  return (
    <div className="rounded-lg bg-ink-800 p-5">
      <h3 className="mb-4 text-base font-bold">Details</h3>
      <dl className="space-y-3 text-sm">
        {shown.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[104px_1fr] gap-3">
            <dt className="text-ink-400">{k}</dt>
            <dd className="min-w-0 text-ink-100">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ---------- catalog book page ----------
export default function Book() {
  const { asin } = useParams();
  const [b, setB] = useState(null);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(false);
  const [busy, setBusy] = useState(null);
  const play = usePlayer((s) => s.play);
  const nav = useNavigate();

  const load = (fresh) => {
    if (fresh) bustCache(`/api/book/${asin}`);
    return cached(`/api/book/${asin}`, 60 * 1000).then(setB).catch((e) => setError(e.message));
  };

  useEffect(() => {
    setB(null);
    setError(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asin]);

  if (error) return <div className="p-10 text-center text-ink-400">{error}</div>;
  if (!b)
    return (
      <div className="grid h-[60vh] place-items-center">
        <Spinner className="size-7" />
      </div>
    );

  const series = b.series?.[0];
  const toggleWanted = async () => {
    setBusy('wanted');
    try {
      if (b.wanted) await api.del(`/api/wanted/${b.asin}`);
      else await api.post('/api/wanted', { book: toPayload(b) });
      toast.ok(b.wanted ? 'Removed from Wanted' : 'Added to Wanted. Bookreaderr keeps looking for it.');
      bustCache('/api/');
      await load(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="pb-12">
      <DetailHeader
        cover={b.cover}
        title={b.title}
        author={b.authors[0]}
        label={series ? `${series.title}${series.sequence ? ` · Book ${series.sequence}` : ''}` : 'Audiobook'}
        subtitle={b.subtitle}
        meta={
          <>
            <span className="font-bold text-ink-100">{joinNames(b.authors, 2)}</span>
            {b.releaseDate && (
              <>
                <Dot /> {b.releaseDate.slice(0, 4)}
              </>
            )}
            {b.runtimeMin ? (
              <>
                <Dot /> {minutes(b.runtimeMin)}
              </>
            ) : null}
            {b.rating ? (
              <>
                <Dot />
                <span className="flex items-center gap-1">
                  <Star className="size-3.5 fill-current" /> {b.rating.toFixed(1)}
                  <span className="text-ink-300">({b.ratingCount.toLocaleString()})</span>
                </span>
              </>
            ) : null}
          </>
        }
      />

      <ActionBar>
        {b.inLibrary ? (
          <BigCircle label="Play" onClick={async () => play(await api.get(`/api/library/${b.inLibrary}`))}>
            <Play className="ml-1 size-6 fill-current" strokeWidth={0} />
          </BigCircle>
        ) : b.download ? (
          <button onClick={() => nav('/activity')} className="flex h-14 items-center gap-3 rounded-full bg-ink-700 pr-6 pl-5 text-sm font-bold hover:bg-ink-600">
            <LoaderCircle className="size-5 animate-spin text-accent-400" />
            Downloading · {Math.round((b.download.progress || 0) * 100)}%
          </button>
        ) : (
          <BigCircle
            label="Get it"
            busy={busy === 'get'}
            onClick={async () => {
              setBusy('get');
              await getIt(b);
              await load(true);
              setBusy(null);
            }}
          >
            <ArrowDownToLine className="size-6" strokeWidth={2.5} />
          </BigCircle>
        )}
        {!b.inLibrary && !b.download && (
          <>
            <IconButton label={b.wanted ? 'Remove from Wanted' : 'Add to Wanted'} size="lg" onClick={toggleWanted} disabled={busy === 'wanted'} className={b.wanted ? '!text-accent-400' : ''}>
              {b.wanted ? <BookmarkCheck className="size-7" /> : <Bookmark className="size-7" strokeWidth={1.6} />}
            </IconButton>
            <Button variant="outline" size="sm" onClick={() => setPanel(true)} title="See every release your indexers found and pick one">
              <ListFilter className="size-4" /> Choose release
            </Button>
          </>
        )}
        {b.inLibrary && (
          <Link to={`/library/${b.inLibrary}`} className="text-sm font-bold text-ink-400 hover:text-ink-100 hover:underline">
            Open in your library
          </Link>
        )}
        {!b.inLibrary && !b.download && <span className="hidden text-[13px] text-ink-400 lg:block">Get it finds the best release and downloads it. Or save it to Wanted and Bookreaderr will grab it later.</span>}
      </ActionBar>

      <div className="grid gap-8 px-6 md:px-8 @4xl:grid-cols-[1fr_340px]">
        <section className="min-w-0">
          <h2 className="mb-3 text-2xl font-bold tracking-[-0.02em]">About this audiobook</h2>
          <div className="max-w-3xl">
            <Description html={b.description} />
          </div>
          {b.genres?.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {b.genres.map((g) => (
                <Link key={g.id} to={`/category/${g.id}?name=${encodeURIComponent(g.name)}`} className="rounded-full bg-ink-800 px-3 py-1.5 text-[13px] font-medium text-ink-100 transition hover:bg-ink-700">
                  {g.name}
                </Link>
              ))}
            </div>
          )}
        </section>
        <aside>
          <InfoCard
            rows={[
              ['Written by', joinNames(b.authors, 4)],
              ['Narrated by', joinNames(b.narrators, 3)],
              ['Series', series && `${series.title}${series.sequence ? `, book ${series.sequence}` : ''}`],
              ['Length', minutes(b.runtimeMin)],
              ['Released', b.releaseDate && new Date(b.releaseDate).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })],
              ['Publisher', b.publisher],
              ['Language', b.language && b.language[0].toUpperCase() + b.language.slice(1)],
              ['Version', b.abridged ? 'Abridged' : 'Unabridged'],
            ]}
          />
        </aside>
      </div>

      <div className="mt-12 space-y-10 px-3 md:px-5">
        {b.seriesBooks?.length > 0 && (
          <Shelf title={`More in ${series?.title || 'this series'}`}>
            {b.seriesBooks.map((x) => (
              <CatalogCard key={x.asin} b={x} className={shelfItem} />
            ))}
          </Shelf>
        )}
        {b.authorBooks?.length > 0 && (
          <Shelf title={`More by ${b.authors[0]}`}>
            {b.authorBooks.map((x) => (
              <CatalogCard key={x.asin} b={x} className={shelfItem} />
            ))}
          </Shelf>
        )}
      </div>
      <ReleasesPanel open={panel} onClose={() => setPanel(false)} book={toPayload(b)} onGrabbed={() => load(true)} />
    </div>
  );
}

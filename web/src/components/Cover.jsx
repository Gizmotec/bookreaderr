import { useState } from 'react';
import { LogoMark } from './Logo';

// Book cover with a quiet fallback when there is no image.
export default function Cover({ src, title, author, className = '', rounded = 'rounded-md', shadow = true }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const showImg = src && !failed;
  return (
    <div className={`@container relative aspect-square shrink-0 overflow-hidden bg-ink-800 ${rounded} ${shadow ? 'shadow-[0_8px_24px_rgba(0,0,0,0.5)]' : ''} ${className}`}>
      {!showImg && (
        <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-ink-700 to-ink-800 p-[11%]">
          <LogoMark className="size-[18%] min-w-3 opacity-90" />
          <div className="min-w-0">
            <div className="line-clamp-3 text-[clamp(10px,8cqw,18px)] leading-tight font-bold text-ink-100">{title}</div>
            {author && <div className="mt-1 truncate text-[clamp(8px,5cqw,12px)] text-ink-400">{author}</div>}
          </div>
        </div>
      )}
      {showImg && (
        <img
          src={src}
          alt={title || ''}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}

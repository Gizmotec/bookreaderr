// Bookreaderr mark: a bookmark (book) holding sound bars (audio).
export function LogoMark({ className = 'size-8' }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="#2fd16b" />
      <path d="M150 132c0-14.4 11.6-26 26-26h160c14.4 0 26 11.6 26 26v270c0 8.6-9.8 13.5-16.7 8.4L256 344l-89.3 66.4c-6.9 5.1-16.7.2-16.7-8.4V132z" fill="#000" />
      <rect x="196" y="190" width="28" height="64" rx="14" fill="#2fd16b" />
      <rect x="242" y="158" width="28" height="128" rx="14" fill="#2fd16b" />
      <rect x="288" y="178" width="28" height="88" rx="14" fill="#2fd16b" />
    </svg>
  );
}

export default function Logo({ className = '' }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark className="size-8" />
      <span className="text-[19px] font-bold tracking-[-0.04em]">bookreaderr</span>
    </span>
  );
}

export function LogoMark({ size = 22 }: { size?: number }) {
  // A single path that branches into two possible futures.
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <rect width="24" height="24" rx="6" fill="#2563EB" />
      <path d="M4.5 12h6l3.5-5h5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.5 12l3.5 5h5" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="4.5" cy="12" r="1.6" fill="#fff" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="text-[13.5px] font-semibold tracking-[0.08em]">AFTERTRACE</span>
    </span>
  );
}

// Original abstract mark — a gradient badge with a simple magnifying-glass
// glyph. Deliberately not a reproduction of any real product's logo.

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} width="28" height="28" viewBox="0 0 28 28" role="img" aria-label="glean">
      <defs>
        <linearGradient id="brandGradient" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-2)" />
        </linearGradient>
      </defs>
      <rect width="28" height="28" rx="8" fill="url(#brandGradient)" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="white" strokeWidth="2" />
      <line x1="16" y1="16" x2="20" y2="20" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

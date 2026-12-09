// Line icons drawn for Pion (24px grid, 2px stroke). The mark is a plumb bob.
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const Mark = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <line x1="16" y1="2" x2="16" y2="15" stroke="currentColor" strokeWidth="2.2" />
    <path d="M16 14 L23 22 A8 8 0 1 1 9 22 Z" fill="currentColor" />
  </svg>
);

export const Icon = {
  train: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10" />
    </svg>
  ),
  history: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <path d="M4 19h16M7 16V11M12 16V6M17 16v-7" />
    </svg>
  ),
  plan: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16M8 14h3M8 17h6" />
    </svg>
  ),
  share: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  ),
  account: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  ),
  back: () => (
    <svg viewBox="0 0 24 24" {...S} width="20" height="20" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  ),
  video: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="M16 10l5-3v10l-5-3" />
    </svg>
  ),
  camera: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  ),
  file: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  ),
  lock: () => (
    <svg viewBox="0 0 24 24" {...S} width="16" height="16" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  ),
  flip: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2M20 4v5h-5M4 20v-5h5" />
    </svg>
  ),
};

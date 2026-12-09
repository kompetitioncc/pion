// Line icons drawn for Pion (24px grid, 2px stroke). The mark is a barbell on a dashed plumb line.
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** A barbell crossed by a dashed plumb line: the bar path should stay vertical over the midfoot. */
export const Mark = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect x="1.5" y="14.7" width="29" height="2.6" rx="1.3" fill="currentColor"/>
    <rect x="4" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/>
    <rect x="23.6" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/>
    <path d="M14.9 2.8h2.2v2.4h-2.2zM14.9 6.8h2.2v2.4h-2.2zM14.9 10.8h2.2v2.4h-2.2zM14.9 14.8h2.2v2.4h-2.2zM14.9 18.8h2.2v2.4h-2.2zM14.9 22.8h2.2v2.4h-2.2zM14.9 26.8h2.2v2.4h-2.2z" fill="currentColor"/>
  </svg>
);

export const Icon = {
  coach: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 10h8M8 13h5" />
    </svg>
  ),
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
  posture: () => (
    <svg viewBox="0 0 24 24" {...S} aria-hidden="true">
      <circle cx="12" cy="4.5" r="2" />
      <path d="M12 7.5v7M12 14.5l-2.5 6.5M12 14.5l2.5 6.5M8 10h8" />
      <path d="M19 3v18" strokeDasharray="2 2.5" />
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
  trophy: () => (
    <svg viewBox="0 0 24 24" {...S} width="28" height="28" aria-hidden="true">
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8" />
    </svg>
  ),
};

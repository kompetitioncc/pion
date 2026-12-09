// Which features this build carries. VITE_EDITION=free is the first public App Store version: the analysis
// only, everything unlocked, no payments. No AI coach, no training plan, no workout mode and no Strava, so
// none of their data flows exist in that build either (simpler privacy labels and review).
export const FREE_EDITION = import.meta.env.VITE_EDITION === 'free';

export const FEATURES = {
  coach: !FREE_EDITION,
  plan: !FREE_EDITION,
  workout: !FREE_EDITION,
  strava: !FREE_EDITION,
} as const;

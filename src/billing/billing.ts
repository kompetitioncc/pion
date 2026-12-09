// One subscription ("Pion Pro", monthly) sold through three stores:
//  - web:     Stripe Checkout via our own small API (server/worker.ts)
//  - iOS:     App Store in-app purchase, via RevenueCat
//  - Android: Google Play Billing, via RevenueCat
// Apple and Google require their own billing for digital subscriptions inside the
// apps, so native builds never show the web checkout.
import { Capacitor } from '@capacitor/core';
import { PRICE } from './plans';
import { tt, ttf } from '../i18n';
import { FREE_EDITION } from '../edition';

export interface Plan {
  active: boolean;
  trial: boolean;
  renews: number | null;
  willRenew: boolean;
  source: 'none' | 'stripe' | 'appstore' | 'playstore' | 'demo' | 'beta' | 'free';
}

export interface Billing {
  kind: 'stripe' | 'native' | 'demo' | 'beta' | 'free';
  status(): Promise<Plan>;
  price(): Promise<string>;
  purchase(): Promise<Plan>;
  restore(email?: string): Promise<Plan | 'email-sent'>;
  manage(): Promise<void>;
}

export const FREE: Plan = { active: false, trial: false, renews: null, willRenew: false, source: 'none' };
export const PRICE_FALLBACK = PRICE;
import { API, inviteHeader } from '../api';
const LIC = 'pion.license';
const CACHE = 'pion.plan';

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

/** Last known plan, so an offline user keeps Pro until the paid period ends. */
function cached(): Plan {
  try {
    const p = JSON.parse(store.get(CACHE) ?? 'null') as Plan | null;
    if (p?.active && p.renews && p.renews > Date.now()) return p;
  } catch {
    /* ignore */
  }
  return FREE;
}
const remember = (p: Plan) => {
  store.set(CACHE, JSON.stringify(p));
  return p;
};

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const tok = store.get(LIC);
  const res = await fetch(API + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...inviteHeader(), ...(tok ? { authorization: `Bearer ${tok}` } : {}), ...init.headers },
  });
  if (!res.ok) throw new Error((await res.text()) || ttf('Błąd serwera ({0})', res.status));
  return res.json() as Promise<T>;
}

const stripe: Billing = {
  kind: 'stripe',
  async status() {
    const url = new URL(location.href);
    const sid = url.searchParams.get('session_id');
    const rt = url.searchParams.get('restore');
    if (sid || rt) {
      const r = await api<{ token: string }>(sid ? `/api/claim?session_id=${encodeURIComponent(sid)}` : `/api/claim?restore=${encodeURIComponent(rt!)}`);
      store.set(LIC, r.token);
      url.searchParams.delete('session_id');
      url.searchParams.delete('restore');
      history.replaceState(null, '', url.toString());
    }
    if (!store.get(LIC)) return FREE;
    try {
      const r = await api<{ active: boolean; trial: boolean; renews: number | null; willRenew: boolean }>('/api/entitlement');
      return remember({ ...r, source: r.active ? 'stripe' : 'none' });
    } catch {
      return cached();
    }
  },
  async price() {
    try {
      return (await api<{ price: string }>('/api/price')).price;
    } catch {
      return PRICE_FALLBACK;
    }
  },
  async purchase() {
    const back = location.href.split('#')[0].split('?')[0];
    const r = await api<{ url: string }>('/api/checkout', { method: 'POST', body: JSON.stringify({ returnUrl: back }) });
    location.href = r.url;
    return new Promise<Plan>(() => {});
  },
  async restore(email) {
    if (!email) throw new Error(tt('Podaj adres e-mail użyty przy zakupie.'));
    const back = location.href.split('#')[0].split('?')[0];
    await api('/api/restore', { method: 'POST', body: JSON.stringify({ email, returnUrl: back }) });
    return 'email-sent';
  },
  async manage() {
    const back = location.href.split('?')[0];
    const r = await api<{ url: string }>('/api/portal', { method: 'POST', body: JSON.stringify({ returnUrl: back }) });
    location.href = r.url;
  },
};

type RC = typeof import('@revenuecat/purchases-capacitor').Purchases;
let rcReady: Promise<RC> | null = null;
function rc(): Promise<RC> {
  if (!rcReady) {
    rcReady = (async () => {
      const { Purchases } = await import('@revenuecat/purchases-capacitor');
      const ios = Capacitor.getPlatform() === 'ios';
      const apiKey = (ios ? import.meta.env.VITE_RC_IOS_KEY : import.meta.env.VITE_RC_ANDROID_KEY) as string;
      await Purchases.configure({ apiKey });
      return Purchases;
    })();
  }
  return rcReady;
}

type Info = Awaited<ReturnType<RC['getCustomerInfo']>>['customerInfo'];
function fromInfo(info: Info): Plan {
  const e = info.entitlements.active['pro'];
  if (!e?.isActive) return FREE;
  return remember({
    active: true,
    trial: e.periodType === 'TRIAL',
    renews: e.expirationDate ? Date.parse(e.expirationDate) : null,
    willRenew: e.willRenew,
    source: Capacitor.getPlatform() === 'ios' ? 'appstore' : 'playstore',
  });
}

const native: Billing = {
  kind: 'native',
  async status() {
    try {
      const P = await rc();
      return fromInfo((await P.getCustomerInfo()).customerInfo);
    } catch {
      return cached();
    }
  },
  async price() {
    try {
      const o = await (await rc()).getOfferings();
      return o.current?.monthly?.product.priceString ?? PRICE_FALLBACK;
    } catch {
      return PRICE_FALLBACK;
    }
  },
  async purchase() {
    const P = await rc();
    const pkg = (await P.getOfferings()).current?.monthly;
    if (!pkg) throw new Error(tt('Sklep nie zwrócił oferty. Spróbuj ponownie za chwilę.'));
    const r = await P.purchasePackage({ aPackage: pkg });
    return fromInfo(r.customerInfo);
  },
  async restore() {
    const P = await rc();
    return fromInfo((await P.restorePurchases()).customerInfo);
  },
  async manage() {
    const P = await rc();
    const url = (await P.getCustomerInfo()).customerInfo.managementURL;
    if (url) window.open(url, '_system');
  },
};

/** Local stand-in used when no payment backend is configured (development, previews). */
const DEMO = 'pion.demo-pro';
const demo: Billing = {
  kind: 'demo',
  async status() {
    const until = Number(store.get(DEMO) ?? 0);
    return until > Date.now()
      ? { active: true, trial: true, renews: until, willRenew: true, source: 'demo' }
      : FREE;
  },
  async price() {
    return PRICE_FALLBACK;
  },
  async purchase() {
    store.set(DEMO, String(Date.now() + 7 * 864e5));
    return this.status();
  },
  async restore() {
    return this.status();
  },
  async manage() {
    store.set(DEMO, null);
  },
};

/** Closed beta (VITE_BETA=1): testers get everything, no payments. Access is controlled by the server's invite gate. */
export const BETA = import.meta.env.VITE_BETA === '1';
const beta: Billing = {
  kind: 'beta',
  async status() {
    return { active: true, trial: false, renews: null, willRenew: false, source: 'beta' };
  },
  async price() {
    return PRICE_FALLBACK;
  },
  async purchase() {
    return this.status();
  },
  async restore() {
    return this.status();
  },
  async manage() {},
};

/** The free App Store edition: everything unlocked, nothing to buy. */
const free: Billing = {
  ...beta,
  kind: 'free',
  async status() {
    return { active: true, trial: false, renews: null, willRenew: false, source: 'free' };
  },
};

export function createBilling(): Billing {
  if (FREE_EDITION) return free;
  if (BETA) return beta;
  if (Capacitor.isNativePlatform()) return native;
  return API ? stripe : demo;
}

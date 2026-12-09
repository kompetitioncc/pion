// Closed beta gate. With BETA_CODES set (a secret: comma-separated invite codes), every request needs a
// cookie from a valid code. Testers open the invite link /?kod=CODE once, or type the code on the gate page.
// Removing a code from BETA_CODES locks out whoever used it. Nothing is indexed by search engines.

export interface BetaEnv {
  /** "1" turns the gate on even before any code is set: closed by default. */
  BETA?: string;
  BETA_CODES?: string;
  ASSETS?: { fetch(req: Request): Promise<Response> };
}

const COOKIE = 'pion_beta';
/** Readable before the gate: the terms (testers accept them when they enter) and what those pages need. */
const OPEN = /^\/(regulamin\.html|prywatnosc\.html|site\.css|icon\.svg|fonts\/[\w.-]+\.woff2)$/;
const NOINDEX = { 'x-robots-tag': 'noindex, nofollow' };

async function hash(code: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pion-beta:${code.trim().toUpperCase()}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function valid(env: BetaEnv): Promise<Set<string>> {
  const codes = (env.BETA_CODES ?? '').split(',').map((c) => c.trim()).filter(Boolean);
  return new Set(await Promise.all(codes.map(hash)));
}

function cookieOf(req: Request): string | null {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}

function setCookie(h: string) {
  return `${COOKIE}=${h}; Path=/; Max-Age=${90 * 864e2}; HttpOnly; Secure; SameSite=Lax`;
}

/** Only same-site paths as the place to go after the gate. */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function gatePage(next: string, error = false): Response {
  const html = `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Pion: zamknięta beta</title>
<style>
:root{color-scheme:light dark;--plate:#1e43d8}
body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:Canvas;color:CanvasText}
main{width:min(100% - 40px,380px);display:grid;gap:14px}
h1{font-size:28px;margin:0;line-height:1.1}
p{margin:0;opacity:.85}
label{display:grid;gap:6px;font-weight:600}
input{font:inherit;padding:12px 14px;border-radius:10px;border:1px solid color-mix(in srgb,CanvasText 30%,transparent);background:Canvas;color:CanvasText;text-transform:uppercase;letter-spacing:.08em}
button{font:inherit;font-weight:600;padding:12px 16px;border-radius:10px;border:0;background:var(--plate);color:#fff;cursor:pointer}
.err{color:#c0392b;font-weight:600}
svg{color:var(--plate)}
</style></head><body><main>
<svg width="44" height="44" viewBox="0 0 32 32" aria-hidden="true"><rect x="1.5" y="14.7" width="29" height="2.6" rx="1.3" fill="currentColor"/><rect x="4" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/><rect x="23.6" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/><path d="M14.9 2.8h2.2v2.4h-2.2zM14.9 6.8h2.2v2.4h-2.2zM14.9 10.8h2.2v2.4h-2.2zM14.9 14.8h2.2v2.4h-2.2zM14.9 18.8h2.2v2.4h-2.2zM14.9 22.8h2.2v2.4h-2.2zM14.9 26.8h2.2v2.4h-2.2z" fill="currentColor"/></svg>
<h1>Pion: zamknięta beta</h1>
<p>Analiza techniki ćwiczeń z nagrania telefonem. Na razie tylko dla zaproszonych osób.</p>
<form method="post" action="/beta">
<input type="hidden" name="next" value="${esc(next)}">
<label for="kod">Kod zaproszenia<input id="kod" name="kod" autocomplete="off" autocapitalize="characters" required></label>
${error ? '<p class="err" role="alert">Ten kod nie działa. Sprawdź, czy jest przepisany dokładnie.</p>' : ''}
<p style="margin-top:12px"><button type="submit">Wejdź</button></p>
<p style="margin-top:12px;font-size:14px">Wchodząc, akceptujesz <a href="/regulamin.html">regulamin</a>, w tym poufność zamkniętej bety i zakaz kopiowania aplikacji (punkt 9).</p>
</form>
<p style="font-size:13px;opacity:.7">© 2026 Jakub Obitko. Wszelkie prawa zastrzeżone.</p>
</main></body></html>`;
  return new Response(html, { status: error ? 403 : 401, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...NOINDEX } });
}

const redirect = (to: string, cookie?: string) =>
  new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}), ...NOINDEX } });

/**
 * Returns a response when the gate answers the request itself (robots.txt, the gate page, a redirect after
 * a code), or null when the request may go on to the app.
 */
export async function gate(req: Request, env: BetaEnv): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain', ...NOINDEX } });
  if (req.method === 'GET' && OPEN.test(url.pathname)) return null;
  const codes = await valid(env);
  if (req.method === 'POST' && url.pathname === '/beta') {
    const form = await req.formData().catch(() => null);
    const next = safeNext(String(form?.get('next') ?? '/'));
    const h = await hash(String(form?.get('kod') ?? ''));
    return codes.has(h) ? redirect(next, setCookie(h)) : gatePage(next, true);
  }
  const kod = url.searchParams.get('kod');
  if (kod !== null && req.method === 'GET') {
    url.searchParams.delete('kod');
    const next = url.pathname + (url.search || '') + url.hash;
    const h = await hash(kod);
    return codes.has(h) ? redirect(next, setCookie(h)) : gatePage(next, true);
  }
  const c = cookieOf(req);
  if (c && codes.has(c)) return null;
  if (req.method === 'GET' && (req.headers.get('accept') ?? '').includes('text/html')) return gatePage(safeNext(url.pathname + url.search));
  return new Response('Zamknięta beta: potrzebny kod zaproszenia.', { status: 401, headers: { 'content-type': 'text/plain; charset=utf-8', ...NOINDEX } });
}

/** Adds the no-index header to a response that went through the gate. */
export function noindex(res: Response): Response {
  const r = new Response(res.body, res);
  r.headers.set('x-robots-tag', NOINDEX['x-robots-tag']);
  return r;
}

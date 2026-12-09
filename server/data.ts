// Beta data: bug reports, and analyses testers choose to send (with their corrections, the skeleton and,
// if they agree, the video) so the rules and thresholds can be checked against real lifts.
//
//   POST   /api/feedback                {kind, text, email?, screen?, contributionId?, meta}  → {id}
//   POST   /api/contrib                 {exercise, view, reps…, landmarks, meta}          → {id}
//   PUT    /api/contrib/:id/video       raw video body (≤ 24 MB)                          → {ok}
//   DELETE /api/contrib/:id             the sender withdraws it                           → {ok}
//   GET    /api/admin                   (Basic auth, ADMIN_PASSWORD) list of both, as a page
//   GET    /api/admin/file/<key>        (Basic auth) landmarks or video from the file store
//
// Who sent it: in the closed beta, the tester (first 12 hex of the invite-code hash); once signed in, the user id.

import { HttpError, jsonBody, newId, num, str, type D1, type KV } from './http';

export interface DataEnv {
  DB?: D1;
  FILES?: KV;
  ADMIN_PASSWORD?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  /** Where to e-mail a copy of each bug report (optional). */
  FEEDBACK_TO?: string;
}

export interface Who {
  tester: string | null;
  userId: string | null;
}

const MAX_VIDEO = 24 * 1024 * 1024; // the file store takes values up to 25 MiB
const KINDS = new Set(['bug', 'analysis', 'idea']);
const FEELS = new Set(['ok', 'too_high', 'too_low']);

function need(env: DataEnv): { db: D1; files: KV } {
  if (!env.DB || !env.FILES) throw new HttpError(503, 'Zbieranie danych nie jest skonfigurowane.');
  return { db: env.DB, files: env.FILES };
}

function anyone(who: Who) {
  if (!who.tester && !who.userId) throw new HttpError(401, 'Zaloguj się, żeby wysłać.');
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function notify(env: DataEnv, subject: string, text: string) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || !env.FEEDBACK_TO) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: env.FEEDBACK_TO, subject, text }),
  }).catch(() => undefined);
}

function admin(req: Request, env: DataEnv) {
  const pw = env.ADMIN_PASSWORD;
  const h = req.headers.get('authorization') ?? '';
  const given = h.startsWith('Basic ') ? atob(h.slice(6)).split(':').slice(1).join(':') : '';
  if (!pw || given !== pw)
    throw Object.assign(new HttpError(401, 'admin'), { headers: { 'www-authenticate': 'Basic realm="Pion admin", charset="UTF-8"' } });
}

export async function dataRoute(req: Request, env: DataEnv, p: string, who: Who, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<unknown | Response> {
  if (req.method === 'POST' && p === '/api/feedback') {
    anyone(who);
    const { db } = need(env);
    const b = await jsonBody<Record<string, unknown>>(req, 64 * 1024);
    const kind = KINDS.has(String(b.kind)) ? String(b.kind) : 'bug';
    const text = str(b.text, 5000).trim();
    if (text.length < 3) throw new HttpError(400, 'Opisz problem w kilku słowach.');
    const id = newId();
    const email = str(b.email, 200).trim() || null;
    await db
      .prepare('INSERT INTO feedback (id, created_at, kind, text, email, tester, user_id, screen, contribution_id, meta) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(id, Date.now(), kind, text, email, who.tester, who.userId, str(b.screen, 100) || null, str(b.contributionId, 60) || null, JSON.stringify(b.meta ?? {}).slice(0, 20000))
      .run();
    const mail = notify(env, `Pion: ${kind === 'idea' ? 'pomysł' : 'zgłoszenie'} ${id}`, `${text}\n\nEkran: ${str(b.screen, 100)}\nE-mail: ${email ?? '-'}\nTester: ${who.tester ?? '-'}\n\n${JSON.stringify(b.meta ?? {}, null, 1).slice(0, 4000)}`);
    if (ctx) ctx.waitUntil(mail);
    else await mail;
    return { id };
  }

  if (req.method === 'POST' && p === '/api/contrib') {
    anyone(who);
    const { db, files } = need(env);
    const b = await jsonBody<Record<string, unknown>>(req, 4 * 1024 * 1024);
    const exercise = str(b.exercise, 30);
    if (!/^[a-z]+$/.test(exercise)) throw new HttpError(400, 'exercise');
    const id = newId();
    const feel = FEELS.has(String(b.scoreFeel)) ? String(b.scoreFeel) : null;
    await files.put(`contrib/${id}/landmarks.json`, JSON.stringify(b.landmarks ?? null));
    await db
      .prepare(
        'INSERT INTO contributions (id, created_at, tester, user_id, exercise, view, reps_detected, reps_actual, score, score_feel, load_kg, comment, meta) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(id, Date.now(), who.tester, who.userId, exercise, str(b.view, 10) || null, num(b.repsDetected), num(b.repsActual), num(b.score), feel, num(b.loadKg), str(b.comment, 2000) || null, JSON.stringify(b.meta ?? {}).slice(0, 200000))
      .run();
    return { id };
  }

  const m = p.match(/^\/api\/contrib\/([\w-]{6,40})(\/video)?$/);
  if (m) {
    anyone(who);
    const { db, files } = need(env);
    const row = await db.prepare('SELECT id, created_at, tester, user_id, has_video FROM contributions WHERE id = ?').bind(m[1]).first<{ created_at: number; tester: string | null; user_id: string | null; has_video: number }>();
    const mine = row && ((who.tester && row.tester === who.tester) || (who.userId && row.user_id === who.userId));
    if (!row || !mine) throw new HttpError(404, 'not found');
    if (req.method === 'PUT' && m[2]) {
      if (row.has_video) throw new HttpError(409, 'already sent');
      if (Date.now() - row.created_at > 3600e3) throw new HttpError(410, 'too late');
      const type = (req.headers.get('content-type') ?? '').split(';')[0];
      if (!/^video\/[\w.+-]+$/.test(type)) throw new HttpError(415, 'video only');
      const len = Number(req.headers.get('content-length') ?? 0);
      if (!len || len > MAX_VIDEO) throw new HttpError(413, 'Nagranie jest za duże do wysłania (limit 24 MB).');
      const buf = await req.arrayBuffer();
      if (buf.byteLength > MAX_VIDEO) throw new HttpError(413, 'too large');
      await files.put(`contrib/${m[1]}/video`, buf, { metadata: { type } });
      await db.prepare('UPDATE contributions SET has_video = 1, video_bytes = ? WHERE id = ?').bind(buf.byteLength, m[1]).run();
      return { ok: true };
    }
    if (req.method === 'DELETE' && !m[2]) {
      await files.delete(`contrib/${m[1]}/landmarks.json`);
      await files.delete(`contrib/${m[1]}/video`);
      await db.batch([db.prepare('DELETE FROM contributions WHERE id = ?').bind(m[1]), db.prepare('UPDATE feedback SET contribution_id = NULL WHERE contribution_id = ?').bind(m[1])]);
      return { ok: true };
    }
  }

  if (req.method === 'GET' && p.startsWith('/api/admin/file/')) {
    admin(req, env);
    const { files } = need(env);
    const key = decodeURIComponent(p.slice('/api/admin/file/'.length));
    if (!/^contrib\/[\w-]+\/(landmarks\.json|video)$/.test(key)) throw new HttpError(400, 'key');
    const { value, metadata } = await files.getWithMetadata<{ type?: string }>(key, 'stream');
    if (!value) throw new HttpError(404, 'not found');
    const type = key.endsWith('.json') ? 'application/json' : (metadata?.type ?? 'video/mp4');
    return new Response(value, { headers: { 'content-type': type, 'content-disposition': `attachment; filename="${key.replace(/\//g, '_')}${type === 'video/quicktime' ? '.mov' : type.startsWith('video/') ? '.mp4' : ''}"`, 'cache-control': 'no-store' } });
  }

  if (req.method === 'POST' && p === '/api/admin/feedback') {
    admin(req, env);
    const { db } = need(env);
    const form = await req.formData();
    await db.prepare('UPDATE feedback SET status = ? WHERE id = ?').bind(String(form.get('status') ?? 'new').slice(0, 20), String(form.get('id') ?? '')).run();
    return new Response(null, { status: 303, headers: { location: '/api/admin' } });
  }

  if (req.method === 'GET' && p === '/api/admin') {
    admin(req, env);
    const { db } = need(env);
    const fb = (await db.prepare('SELECT * FROM feedback ORDER BY created_at DESC LIMIT 200').all<Record<string, unknown>>()).results;
    const co = (await db.prepare('SELECT * FROM contributions ORDER BY created_at DESC LIMIT 300').all<Record<string, unknown>>()).results;
    const when = (t: unknown) => new Date(Number(t)).toISOString().slice(0, 16).replace('T', ' ');
    const file = (id: unknown, f: string) => `/api/admin/file/${encodeURIComponent(`contrib/${id}/${f}`)}`;
    const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Pion: beta</title>
<style>body{font:14px/1.45 system-ui,sans-serif;margin:20px;color:#111}table{border-collapse:collapse;width:100%;margin-bottom:32px}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f3f3f3;position:sticky;top:0}pre{white-space:pre-wrap;margin:0;max-width:520px}.new{background:#fff7e0}.diff{color:#b00;font-weight:600}form{display:inline}</style></head><body>
<h1>Zgłoszenia (${fb.length})</h1>
<table><tr><th>Kiedy</th><th>Rodzaj</th><th>Treść</th><th>Kto</th><th>Ekran / analiza</th><th>Szczegóły</th><th>Stan</th></tr>
${fb
  .map(
    (r) => `<tr class="${r.status === 'new' ? 'new' : ''}"><td>${when(r.created_at)}</td><td>${esc(r.kind)}</td><td><pre>${esc(r.text)}</pre></td><td>${esc(r.email ?? '')}<br><small>${esc(r.tester ?? r.user_id ?? '')}</small></td><td>${esc(r.screen ?? '')}${r.contribution_id ? `<br><a href="#c-${esc(r.contribution_id)}">analiza</a>` : ''}</td><td><details><summary>meta</summary><pre>${esc(r.meta)}</pre></details></td><td><form method="post" action="/api/admin/feedback"><input type="hidden" name="id" value="${esc(r.id)}"><select name="status" onchange="this.form.submit()">${['new', 'seen', 'fixed', 'wontfix'].map((s) => `<option${s === r.status ? ' selected' : ''}>${s}</option>`).join('')}</select></form></td></tr>`,
  )
  .join('\n')}
</table>
<h1>Przesłane analizy (${co.length})</h1>
<table><tr><th>Kiedy</th><th>Ćwiczenie</th><th>Ujęcie</th><th>Powt. wykryte / faktyczne</th><th>Ocena / odczucie</th><th>Ciężar</th><th>Komentarz</th><th>Pliki</th><th>Kto</th></tr>
${co
  .map(
    (r) => `<tr id="c-${esc(r.id)}"><td>${when(r.created_at)}</td><td>${esc(r.exercise)}</td><td>${esc(r.view ?? '')}</td><td class="${r.reps_actual !== null && r.reps_actual !== r.reps_detected ? 'diff' : ''}">${esc(r.reps_detected)} / ${esc(r.reps_actual ?? '?')}</td><td>${esc(r.score ?? '–')} / ${esc(r.score_feel ?? '')}</td><td>${esc(r.load_kg ?? '')}</td><td><pre>${esc(r.comment ?? '')}</pre></td><td><a href="${file(r.id, 'landmarks.json')}">szkielet</a>${r.has_video ? ` · <a href="${file(r.id, 'video')}">wideo</a> (${Math.round(Number(r.video_bytes) / 1e5) / 10} MB)` : ''}<details><summary>meta</summary><pre>${esc(String(r.meta).slice(0, 3000))}</pre></details></td><td><small>${esc(r.tester ?? r.user_id ?? '')}</small></td></tr>`,
  )
  .join('\n')}
</table></body></html>`;
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  }
  return undefined;
}

// The training coach: questions about technique and training, answered by Claude with the user's own data
// (profile, recent analyses, plan, workouts) as context. The app builds that summary; nothing else is sent.
//
//   POST /api/coach   {messages: [{role, content}], context, lang}  → NDJSON stream:
//                     {"t": "text"}…  then {"done": true, "left": n}  or {"error": "…"} / {"refusal": true}
//
// Signed-in users and closed-beta testers only; a daily cap per person (COACH_DAILY, default 30 questions).

import Anthropic from '@anthropic-ai/sdk';
import { HttpError, jsonBody, type D1 } from './http';
import type { Who } from './data';

export interface CoachEnv {
  DB?: D1;
  ANTHROPIC_API_KEY?: string;
  /** Questions per person per day. */
  COACH_DAILY?: string;
}

type Ctx = { waitUntil(p: Promise<unknown>): void };

export const COACH_MODEL = 'claude-opus-5-5';
const MAX_TURNS = 24;
const MAX_MSG = 2000;
const MAX_CONTEXT = 8000;

const SYSTEM: Record<'pl' | 'en', string> = {
  pl: `Jesteś trenerem w aplikacji Pion, która ocenia technikę ćwiczeń siłowych z nagrania telefonem (przysiad, martwy ciąg, wyciskanie, podciąganie i inne). Odpowiadasz na pytania o technikę, planowanie treningu, progresję ciężaru, rozgrzewkę i regenerację.

Zasady:
- Pisz po polsku, krótko i konkretnie: najpierw odpowiedź, potem 1–3 wskazówki do zastosowania na najbliższym treningu. Bez wstępów.
- Opieraj się na danych użytkownika z sekcji „Dane z aplikacji”, gdy są istotne (wyniki analiz, uwagi, plan, ciężary). Odwołuj się do nich wprost, np. „w ostatnim przysiadzie…”. Nie wymyślaj danych, których tam nie ma.
- Wyniki Pion pochodzą z analizy szkieletu 2D z jednej kamery: kąty i głębokość są przybliżone. Gdy ocena może wynikać z ustawienia kamery, powiedz to.
- Nie stawiasz diagnoz i nie zastępujesz lekarza ani fizjoterapeuty. Przy bólu, drętwieniu, urazie, ciąży lub chorobie zalecaj przerwanie ćwiczenia, które boli, i konsultację ze specjalistą.
- Nie układasz diet leczniczych ani nie doradzasz w sprawie leków i suplementów poza ogólnikami.
- Gdy pytanie nie dotyczy treningu, grzecznie wróć do tematu.
- Nie zmyślaj badań. Jeśli powołujesz się na wiedzę, mów ogólnie („badania nad hipertrofią sugerują…”), chyba że znasz źródło na pewno.
- Formatowanie: zwykły tekst, krótkie akapity, najwyżej prosta lista z myślnikami. Bez tabel i nagłówków.`,
  en: `You are the coach in Pion, an app that rates strength-exercise technique from a phone video (squat, deadlift, bench press, pull-up and others). You answer questions about technique, programming, load progression, warm-ups and recovery.

Rules:
- Write in English, short and specific: the answer first, then 1–3 cues to use in the next session. No preamble.
- Draw on the user's data in the "App data" section when it is relevant (analysis scores, findings, plan, loads). Refer to it directly, e.g. "in your last squat…". Never invent data that is not there.
- Pion's results come from a 2D skeleton seen by one camera: angles and depth are approximate. When a rating may come from the camera position, say so.
- You do not diagnose and you are no substitute for a doctor or physiotherapist. With pain, numbness, injury, pregnancy or illness, advise stopping the exercise that hurts and seeing a professional.
- No therapeutic diets, and no advice on medication or supplements beyond generalities.
- If a question is not about training, politely steer back.
- Do not make up studies. When drawing on research, speak generally ("research on hypertrophy suggests…") unless you are sure of the source.
- Formatting: plain text, short paragraphs, at most a simple dash list. No tables or headings.`,
};

export interface CoachMsg {
  role: 'user' | 'assistant';
  content: string;
}

/** Checks the conversation: alternating turns that start and end with the user, within the size limits. */
export function cleanMessages(raw: unknown): CoachMsg[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new HttpError(400, 'Brak pytania.');
  const msgs = raw.slice(-MAX_TURNS).map((m) => {
    const role = (m as CoachMsg)?.role;
    const content = String((m as CoachMsg)?.content ?? '').trim();
    if ((role !== 'user' && role !== 'assistant') || !content) throw new HttpError(400, 'Nieprawidłowa rozmowa.');
    if (content.length > MAX_MSG) throw new HttpError(400, 'Pytanie jest za długie.');
    return { role, content } as CoachMsg;
  });
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw new HttpError(400, 'Nieprawidłowa rozmowa.');
  for (let i = 1; i < msgs.length; i++) if (msgs[i].role === msgs[i - 1].role) throw new HttpError(400, 'Nieprawidłowa rozmowa.');
  return msgs;
}

const today = () => new Date().toISOString().slice(0, 10);

async function used(db: D1, who: string): Promise<number> {
  const r = await db.prepare('SELECT messages FROM coach_usage WHERE who = ? AND day = ?').bind(who, today()).first<{ messages: number }>();
  return r?.messages ?? 0;
}

export async function coachRoute(req: Request, env: CoachEnv, p: string, who: Who, ctx?: Ctx): Promise<unknown> {
  if (p === '/api/coach/status' && req.method === 'GET') {
    const id = whoKey(who);
    const limit = daily(env);
    const on = !!env.ANTHROPIC_API_KEY && !!env.DB;
    return { available: on, signedIn: !!id, left: on && id ? Math.max(0, limit - (await used(env.DB!, id))) : 0, limit };
  }
  if (p !== '/api/coach' || req.method !== 'POST') return undefined;
  if (!env.ANTHROPIC_API_KEY || !env.DB) throw new HttpError(503, 'Trener nie jest jeszcze włączony.');
  const id = whoKey(who);
  if (!id) throw new HttpError(401, 'Zaloguj się, żeby rozmawiać z trenerem.');
  const body = await jsonBody<{ messages?: unknown; context?: unknown; lang?: unknown }>(req, 64 * 1024);
  const messages = cleanMessages(body.messages);
  const lang = body.lang === 'en' ? 'en' : 'pl';
  const context = String(body.context ?? '').slice(0, MAX_CONTEXT);

  const db = env.DB;
  const limit = daily(env);
  const n = await used(db, id);
  if (n >= limit) throw new HttpError(429, 'Na dziś to już wszystkie pytania do trenera. Wróć jutro.');
  await db
    .prepare('INSERT INTO coach_usage (who, day, messages) VALUES (?, ?, 1) ON CONFLICT(who, day) DO UPDATE SET messages = messages + 1')
    .bind(id, today())
    .run();
  const left = limit - n - 1;

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const enc = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const w = writable.getWriter();
  const send = (o: unknown) => w.write(enc.encode(JSON.stringify(o) + '\n'));

  const run = (async () => {
    let inTok = 0;
    let outTok = 0;
    let got = false;
    try {
      const stream = client.beta.messages.stream({
        model: COACH_MODEL,
        max_tokens: 8000,
        output_config: { effort: 'low' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: [
          { type: 'text', text: SYSTEM[lang], cache_control: { type: 'ephemeral' } },
          { type: 'text', text: (lang === 'en' ? 'App data:\n' : 'Dane z aplikacji:\n') + (context || (lang === 'en' ? '(none yet)' : '(brak)')) },
        ],
        messages,
      });
      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
          got = true;
          await send({ t: ev.delta.text });
        }
      }
      const final = await stream.finalMessage();
      inTok = (final.usage.input_tokens ?? 0) + (final.usage.cache_read_input_tokens ?? 0) + (final.usage.cache_creation_input_tokens ?? 0);
      outTok = final.usage.output_tokens ?? 0;
      if (final.stop_reason === 'refusal') await send({ refusal: true });
      await send({ done: true, left, truncated: final.stop_reason === 'max_tokens' });
    } catch (e) {
      console.error('coach', e);
      const status = (e as { status?: number }).status;
      await send({ error: status === 429 || status === 529 ? 'Trener jest teraz zajęty. Spróbuj za chwilę.' : 'Trener nie odpowiedział. Spróbuj jeszcze raz.' }).catch(() => undefined);
      // an answer that never started does not count against the day
      if (!got) await db.prepare('UPDATE coach_usage SET messages = MAX(0, messages - 1) WHERE who = ? AND day = ?').bind(id, today()).run().catch(() => undefined);
    } finally {
      if (inTok || outTok)
        await db
          .prepare('UPDATE coach_usage SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ? WHERE who = ? AND day = ?')
          .bind(inTok, outTok, id, today())
          .run()
          .catch(() => undefined);
      await w.close().catch(() => undefined);
    }
  })();
  ctx?.waitUntil(run);

  return new Response(readable, {
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}

function daily(env: CoachEnv) {
  const n = Number(env.COACH_DAILY);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 30;
}

/** The person the daily cap counts against: the account once signed in, otherwise the beta tester. */
export function whoKey(who: Who): string | null {
  return who.userId ? `u:${who.userId}` : who.tester ? `t:${who.tester}` : null;
}

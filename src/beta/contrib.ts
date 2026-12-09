// Beta: bug reports, and analyses a tester chooses to send so the counting and the rules can be checked on
// real lifts: their corrections (real rep count, how the score felt), the skeleton and, if they tick it, the video.
// Nothing leaves the device without that explicit tap. Sent analyses can be withdrawn from the report.
import { api } from '../api';
import { BETA } from '../billing/billing';
import { lang } from '../i18n';
import { getVideo, KEEP, type Session } from '../store/db';

export { BETA };
export const MAX_VIDEO = 24 * 1024 * 1024;
export type Feel = 'ok' | 'too_high' | 'too_low';
const SENT = 'pion.contrib';

function sentMap(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}
function setSent(session: string, id: string | null) {
  const m = sentMap();
  if (id) m[session] = id;
  else delete m[session];
  try {
    localStorage.setItem(SENT, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}
export const contributionOf = (session: string): string | null => sentMap()[session] ?? null;

/** Device and app details that help reproduce a problem (no identifiers). */
export function deviceMeta() {
  return {
    app: '1.0.0-beta',
    lang,
    ua: navigator.userAgent.slice(0, 300),
    screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
    viewport: `${innerWidth}x${innerHeight}`,
    url: location.hash.slice(0, 100),
  };
}

const r1 = (v: number) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r3 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);

/** The skeleton in a compact form: per frame t, progress, signal and KEEP landmarks as [x, y, visibility]. */
export function landmarksOf(s: Session) {
  const a = s.analysis;
  return {
    v: 1,
    fps: a.fps,
    width: a.width,
    height: a.height,
    keep: KEEP,
    frames: a.frames.map((f) => [r3(f.t), f.p === null ? null : r3(f.p), f.s === null ? null : r1(f.s), KEEP.map((i) => (f.pose?.[i] ? [r1(f.pose[i].x), r1(f.pose[i].y), r3(f.pose[i].v)] : null))]),
  };
}

export interface ContribInput {
  repsActual: number | null;
  scoreFeel: Feel | null;
  comment: string;
  withVideo: boolean;
}

export async function contribute(s: Session, inp: ContribInput, onStage?: (stage: 'data' | 'video') => void): Promise<{ id: string; video: 'sent' | 'none' | 'too-big' }> {
  const a = s.analysis;
  const { frames: _f, ...rest } = a;
  void _f;
  onStage?.('data');
  const { id } = await api<{ id: string }>('/api/contrib', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      exercise: a.exercise,
      view: a.view,
      repsDetected: a.reps.length,
      repsActual: inp.repsActual,
      score: a.score,
      scoreFeel: inp.scoreFeel,
      loadKg: a.profile.loadKg || null,
      comment: inp.comment.trim(),
      landmarks: landmarksOf(s),
      meta: { analysis: rest, device: deviceMeta(), recordedAt: s.createdAt },
    }),
  });
  setSent(s.id, id);
  let video: 'sent' | 'none' | 'too-big' = 'none';
  if (inp.withVideo) {
    const blob = await getVideo(s.id).catch(() => null);
    if (blob && blob.size > MAX_VIDEO) video = 'too-big';
    else if (blob) {
      onStage?.('video');
      await api(`/api/contrib/${id}/video`, { method: 'PUT', headers: { 'content-type': blob.type || 'video/mp4' }, body: blob });
      video = 'sent';
    }
  }
  return { id, video };
}

export async function withdraw(session: string): Promise<void> {
  const id = contributionOf(session);
  if (!id) return;
  await api(`/api/contrib/${id}`, { method: 'DELETE' }).catch((e: Error) => {
    if (!/not found/i.test(e.message)) throw e;
  });
  setSent(session, null);
}

export type Kind = 'bug' | 'analysis' | 'idea';
export async function sendFeedback(f: { kind: Kind; text: string; email?: string; screen?: string; session?: string }) {
  return api<{ id: string }>('/api/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...f, contributionId: f.session ? contributionOf(f.session) : undefined, meta: { device: deviceMeta(), session: f.session } }),
  });
}

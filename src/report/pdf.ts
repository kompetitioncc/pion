// A4 report built with jsPDF. Barlow is embedded so Polish characters render.
import { Capacitor } from '@capacitor/core';
import { jsPDF } from 'jspdf';
import { EXERCISES } from '../engine/exercises';
import { median } from '../engine/geometry';
import type { Status } from '../engine/types';
import type { Session } from '../store/db';
import { f1, f2, fatigue, tempo, verdict } from '../ui/screens/Report';
import { tt, ttf, LOCALE } from '../i18n';

const C = {
  ink: [17, 18, 20] as const,
  muted: [91, 94, 100] as const,
  line: [226, 226, 222] as const,
  panel: [242, 242, 239] as const,
  plate: [30, 67, 216] as const,
  good: [13, 143, 76] as const,
  warn: [184, 110, 0] as const,
  bad: [212, 37, 37] as const,
};
const ST: Record<Status, readonly [number, number, number]> = { good: C.good, warn: C.warn, bad: C.bad };
const statusOf = (s: number): Status => (s >= 80 ? 'good' : s >= 60 ? 'warn' : 'bad');

async function font(url: string) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function makePdf(s: Session) {
  const a = s.analysis;
  const ex = EXERCISES[a.exercise];
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const base = new URL('./', document.baseURI).href;
  const [reg, semi] = await Promise.all([font(base + 'fonts/Barlow_400Regular.ttf'), font(base + 'fonts/Barlow_600SemiBold.ttf')]);
  doc.addFileToVFS('Barlow-Regular.ttf', reg);
  doc.addFont('Barlow-Regular.ttf', 'Barlow', 'normal');
  doc.addFileToVFS('Barlow-SemiBold.ttf', semi);
  doc.addFont('Barlow-SemiBold.ttf', 'Barlow', 'bold');

  const W = 210, M = 16, CW = W - M * 2;
  let y = 0;
  const color = (c: readonly number[]) => doc.setTextColor(c[0], c[1], c[2]);
  const fill = (c: readonly number[]) => doc.setFillColor(c[0], c[1], c[2]);
  const stroke = (c: readonly number[]) => doc.setDrawColor(c[0], c[1], c[2]);
  const text = (t: string, x: number, yy: number, size: number, bold = false, c: readonly number[] = C.ink, opts?: Parameters<jsPDF['text']>[3]) => {
    doc.setFont('Barlow', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    color(c);
    doc.text(t, x, yy, opts);
  };
  const wrap = (t: string, x: number, yy: number, w: number, size: number, c: readonly number[] = C.ink) => {
    doc.setFont('Barlow', 'normal');
    doc.setFontSize(size);
    color(c);
    const lines = doc.splitTextToSize(t, w) as string[];
    doc.text(lines, x, yy);
    return lines.length * size * 0.42;
  };
  const need = (h: number) => {
    if (y + h > 280) {
      doc.addPage();
      y = 20;
    }
  };

  // header band
  fill(C.plate);
  doc.rect(0, 0, W, 34, 'F');
  text('Pion', M, 14, 13, true, [255, 255, 255]);
  text(ttf('Raport techniki: {0}', ex.name), M, 26, 22, true, [255, 255, 255]);
  const date = new Date(s.createdAt).toLocaleString(LOCALE, { dateStyle: 'long', timeStyle: 'short' });
  text(date, W - M, 14, 10, false, [255, 255, 255], { align: 'right' });
  y = 48;

  // score + context
  const sc = a.score;
  text(sc === null ? '–' : String(sc), M, y + 14, 54, true, sc === null ? C.muted : ST[statusOf(sc)]);
  text(verdict(sc), M + 40, y + 2, 16, true);
  const ctxLine = [
    ttf('Ujęcie {0}', a.view === 'side' ? tt('z boku') : a.view === 'front' ? tt('z przodu') : tt('pod kątem')),
    ex.usesLoad && a.profile.loadKg ? ttf('obciążenie {0} kg', a.profile.loadKg) : null,
    ttf('wzrost {0} cm, masa {1} kg', a.profile.heightCm, a.profile.massKg),
    ttf('nagranie {0} s, {1} kl./s', f1(a.duration), Math.round(a.fps)),
  ].filter(Boolean).join(', ');
  wrap(ctxLine, M + 40, y + 9, CW - 40, 10, C.muted);
  if (s.sample) text(tt('Przykładowa analiza na manekinie'), M + 40, y + 20, 10, true, C.plate);
  y += 28;

  // stats row
  const mcv = a.reps.map((r) => r.mcv).filter((v): v is number => v !== null);
  const pw = a.reps.map((r) => r.powerW).filter((v): v is number => v !== null);
  const stats: [string, string][] = [
    [String(a.reps.length), tt('powtórzeń')],
    [a.reps.length ? `${tempo({ ecc: median(a.reps.map((r) => r.ecc)), pause: median(a.reps.map((r) => r.pause)), con: median(a.reps.map((r) => r.con)) })} s` : '–', tt('tempo dół, pauza, góra')],
    [mcv.length ? `${f2(mcv.reduce((x, z) => x + z, 0) / mcv.length)} m/s` : '–', tt('śr. prędkość koncentryczna')],
    [a.velocityLoss !== null ? `${Math.round(a.velocityLoss * 100)}%` : '–', a.velocityLoss !== null ? ttf('spadek prędkości: {0}', fatigue(a.velocityLoss)) : tt('spadek prędkości')],
    [pw.length ? `${Math.round(pw.reduce((x, z) => x + z, 0) / pw.length)} W` : '–', tt('śr. moc, szacunek')],
  ];
  const sw = CW / stats.length;
  fill(C.panel);
  doc.roundedRect(M, y, CW, 22, 2, 2, 'F');
  stats.forEach(([v, l], i) => {
    text(v, M + 4 + i * sw, y + 9, 14, true);
    wrap(l, M + 4 + i * sw, y + 15, sw - 6, 8, C.muted);
  });
  y += 32;

  // warnings
  for (const w of [...a.warnings, ...(a.unsupported.length ? [ttf('Z tego ujęcia nie oceniono: {0}.', a.unsupported.join(', ').toLowerCase())] : [])]) {
    need(10);
    y += wrap(w, M, y, CW, 9.5, C.warn) + 2;
  }
  y += 4;

  // findings
  text(tt('Ocena elementów techniki'), M, y, 15, true);
  y += 8;
  for (const f of a.findings) {
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(f.note, CW - 10) as string[];
    const h = 11 + lines.length * 4.4;
    need(h);
    fill(ST[f.worst]);
    doc.circle(M + 2, y - 1.3, 1.8, 'F');
    text(f.name, M + 7, y, 12, true);
    text(ttf('{0} dobrze, {1} uwaga, {2} błąd; typowo {3}', f.good, f.warn, f.bad, f.typical), W - M, y, 9, false, C.muted, { align: 'right' });
    y += 5.5;
    wrap(f.note, M + 7, y, CW - 10, 10);
    y += lines.length * 4.4 + 4;
  }

  // movement trace
  need(70);
  y += 4;
  text(ttf('{0} w czasie', ex.signalName), M, y, 15, true);
  y += 5;
  const pts = a.frames.filter((f) => f.s !== null);
  if (pts.length > 1) {
    const ch = 50;
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
    const vals = pts.map((p) => p.s!);
    const lo = Math.min(...vals, ex.turn), hi = Math.max(...vals, ex.start);
    const X = (t: number) => M + ((t - t0) / (t1 - t0 || 1)) * CW;
    const Y = (v: number) => y + ((hi - v) / (hi - lo || 1)) * ch;
    a.reps.forEach((r) => {
      const c = ST[statusOf(r.score)];
      doc.setFillColor(c[0], c[1], c[2]);
      doc.setGState(doc.GState({ opacity: 0.15 }));
      doc.rect(X(r.tStart), y, X(r.tEnd) - X(r.tStart), ch, 'F');
      doc.setGState(doc.GState({ opacity: 1 }));
      text(String(r.n), (X(r.tStart) + X(r.tEnd)) / 2, y - 1, 8, false, C.muted, { align: 'center' });
    });
    stroke(C.plate);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.setLineWidth(0.3);
    doc.line(M, Y(ex.turn), M + CW, Y(ex.turn));
    doc.setLineDashPattern([], 0);
    stroke(C.ink);
    doc.setLineWidth(0.45);
    const step = Math.max(1, Math.floor(pts.length / 400));
    for (let i = step; i < pts.length; i += step) doc.line(X(pts[i - step].t), Y(pts[i - step].s!), X(pts[i].t), Y(pts[i].s!));
    y += ch + 6;
    text(`0 s`, M, y, 8, false, C.muted);
    text(`${f1(t1 - t0)} s`, M + CW, y, 8, false, C.muted, { align: 'right' });
    y += 8;
  }

  // reps table
  need(20);
  text(tt('Powtórzenia'), M, y, 15, true);
  y += 7;
  const cols = [
    { h: tt('Nr'), w: 10 },
    { h: tt('Ocena'), w: 16 },
    { h: 'Tempo, s', w: 26 },
    { h: tt('Zakres'), w: 18 },
    { h: tt('Prędkość'), w: 22 },
    { h: tt('Moc'), w: 16 },
    { h: tt('Najważniejsza uwaga'), w: CW - 108 },
  ];
  const head = () => {
    fill(C.panel);
    doc.rect(M, y - 4.5, CW, 7, 'F');
    let x = M + 2;
    cols.forEach((c) => {
      text(c.h, x, y, 9, true, C.muted);
      x += c.w;
    });
    y += 7;
  };
  head();
  for (const r of a.reps) {
    if (y > 278) {
      doc.addPage();
      y = 20;
      head();
    }
    const w = r.rules.filter((q) => q.status !== 'good').sort((p, q) => (p.status === 'bad' ? -1 : 1) - (q.status === 'bad' ? -1 : 1))[0];
    const cells = [
      String(r.n),
      String(r.score),
      tempo(r),
      r.romCm !== null ? `${Math.round(r.romCm)} cm` : '–',
      r.mcv !== null ? `${f2(r.mcv)} m/s` : '–',
      r.powerW !== null ? `${Math.round(r.powerW)} W` : '–',
      w ? `${w.name}: ${w.shown}` : tt('bez uwag'),
    ];
    let x = M + 2;
    cells.forEach((c, i) => {
      const t = i === 6 ? (doc.splitTextToSize(c, cols[6].w - 2) as string[])[0] : c;
      text(t, x, y, 9.5, i === 1, i === 1 ? ST[statusOf(r.score)] : C.ink);
      x += cols[i].w;
    });
    stroke(C.line);
    doc.setLineWidth(0.2);
    doc.line(M, y + 2.2, M + CW, y + 2.2);
    y += 6.5;
  }

  // stills
  if (s.thumbs.length) {
    y += 8;
    need(80);
    text(tt('Najniższy punkt każdego powtórzenia'), M, y, 15, true);
    y += 6;
    const per = 4, gap = 4, tw = (CW - gap * (per - 1)) / per;
    const ar = a.height && a.width ? a.height / a.width : 1.3;
    const th = Math.min(tw * ar, 70);
    s.thumbs.forEach((src, i) => {
      const col = i % per;
      if (col === 0 && i) y += th + 10;
      if (y + th > 282) {
        doc.addPage();
        y = 20;
      }
      const x = M + col * (tw + gap);
      try {
        doc.addImage(src, 'JPEG', x, y, tw, th);
      } catch {
        /* skip a broken still */
      }
      text(ttf('Powtórzenie {0}: {1}/100', i + 1, a.reps[i]?.score ?? '–'), x, y + th + 4.5, 8.5, false, C.muted);
    });
  }

  // footer on every page
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    text(
      tt('Pion ocenia geometrię ruchu z obrazu 2D; cm, m/s i W to szacunki. Narzędzie treningowe, nie diagnoza medyczna.'),
      M, 291, 7.5, false, C.muted,
    );
    text(`${i} / ${n}`, W - M, 291, 7.5, false, C.muted, { align: 'right' });
  }

  const name = `pion-${a.exercise}-${new Date(s.createdAt).toISOString().slice(0, 10)}.pdf`;
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const data = doc.output('datauristring').split(',')[1];
    const f = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    await Share.share({ title: `Raport: ${ex.name}`, url: f.uri });
  } else {
    doc.save(name);
  }
}

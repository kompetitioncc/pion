// Beta: the "help tune the analysis" block on a report, and the bug-report sheet.
import { useEffect, useState } from 'react';
import { useApp } from '../../App';
import { contributionOf, contribute, MAX_VIDEO, sendFeedback, withdraw, type Feel, type Kind } from '../../beta/contrib';
import { getVideo, type Session } from '../../store/db';
import { tt, ttf, DS } from '../../i18n';

const LEGAL_PRIVACY = '#prywatnosc';

/** Under a report: confirm or correct what the app counted, and optionally send the set to the team. */
export function HelpModel({ s }: { s: Session }) {
  const { toast } = useApp();
  const a = s.analysis;
  const [sent, setSent] = useState(() => contributionOf(s.id));
  const [reps, setReps] = useState(String(a.reps.length));
  const [feel, setFeel] = useState<Feel | null>(null);
  const [comment, setComment] = useState('');
  const [videoSize, setVideoSize] = useState<number | null>(null);
  const [withVideo, setWithVideo] = useState(true);
  const [busy, setBusy] = useState<null | 'data' | 'video'>(null);
  useEffect(() => {
    getVideo(s.id)
      .then((b) => setVideoSize(b ? b.size : null))
      .catch(() => setVideoSize(null));
  }, [s.id]);
  const tooBig = videoSize !== null && videoSize > MAX_VIDEO;
  const repsN = reps.trim() === '' ? null : Math.max(0, Math.min(200, Math.round(Number(reps.replace(',', '.')))));

  const send = async () => {
    setBusy('data');
    try {
      const r = await contribute(s, { repsActual: Number.isFinite(repsN) ? repsN : null, scoreFeel: feel, comment, withVideo: withVideo && videoSize !== null && !tooBig }, setBusy);
      setSent(r.id);
      toast(r.video === 'sent' ? tt('Wysłano z nagraniem. Dziękujemy!') : tt('Wysłano. Dziękujemy!'));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (sent)
    return (
      <section className="section panel" style={{ display: 'grid', gap: 10 }}>
        <h2>{tt('Dziękujemy za pomoc')}</h2>
        <p className="muted">{tt('Ta analiza trafiła do zespołu i posłuży do dopracowania liczenia powtórzeń i oceny techniki.')}</p>
        <div>
          <button
            className="btn ghost"
            onClick={async () => {
              try {
                await withdraw(s.id);
                setSent(null);
                toast(tt('Wycofano i usunięto z serwera'));
              } catch (e) {
                toast((e as Error).message);
              }
            }}
          >
            {tt('Wycofaj zgodę i usuń z serwera')}</button>
        </div>
      </section>
    );

  return (
    <section className="section panel form" style={{ display: 'grid', gap: 14 }} aria-labelledby="hm-t">
      <div>
        <h2 id="hm-t">{tt('Pomóż dopracować analizę')}<span className="tag">beta</span></h2>
        <p className="muted small" style={{ marginTop: 4 }}>{tt('Powiedz, co się nie zgadza. Każda poprawka uczy Pion liczyć i oceniać dokładniej.')}</p>
      </div>
      <div className="fields">
        <label className="f" htmlFor="hm-r">
          {ttf('Ile powtórzeń było naprawdę? Wykryto: {0}', a.reps.length)}
          <span className="unit">
            <input id="hm-r" inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} />
          </span>
        </label>
      </div>
      {a.score !== null && (
        <div className="field">
          <span className="lab" id="hm-f">{ttf('Ocena techniki {0}/100 wydaje Ci się', a.score)}</span>
          <div className="seg" role="group" aria-labelledby="hm-f">
            {(
              [
                ['ok', tt('trafna')],
                ['too_high', tt('za wysoka')],
                ['too_low', tt('za niska')],
              ] as const
            ).map(([k, l]) => (
              <button key={k} aria-pressed={feel === k} onClick={() => setFeel(feel === k ? null : k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="f" htmlFor="hm-c">
        {tt('Komentarz')}<span className="hint">{tt('Np. „powtórzenie 3 było płytsze”, „kolana nie uciekały do środka”.')}</span>
        <textarea id="hm-c" rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      {videoSize !== null && (
        <label className="check" htmlFor="hm-v">
          <input id="hm-v" type="checkbox" checked={withVideo && !tooBig} disabled={tooBig} onChange={(e) => setWithVideo(e.target.checked)} />
          <span>
            {tooBig ? tt('Nagranie jest za duże do wysłania (limit 24 MB). Wyślemy sam szkielet ruchu.') : ttf('Dołącz nagranie ({0} MB)', (videoSize / 1048576).toFixed(1).replace('.', DS))}
          </span>
        </label>
      )}
      <p className="fine">
        {tt('Wysyłasz zespołowi Pion: szkielet ruchu (punkty ciała z klatek), wyniki tej analizy, Twoje poprawki, wzrost, masę ciała i ciężar')}
        {videoSize !== null && !tooBig && withVideo ? tt(', oraz nagranie, na którym może być widać Twoją twarz i otoczenie') : ''}
        {'. '}
        {tt('Używamy ich tylko do ulepszania analizy w Pion. Możesz je wycofać tutaj w każdej chwili.')}{' '}
        <a href={LEGAL_PRIVACY}>{tt('Szczegóły w polityce prywatności')}</a>.
      </p>
      <div>
        <button className="btn primary" onClick={send} disabled={busy !== null}>
          {busy === 'video' ? tt('Wysyłanie nagrania…') : busy ? tt('Wysyłanie…') : tt('Wyślij zespołowi')}
        </button>
      </div>
    </section>
  );
}

/** A sheet to report a bug or suggest something; opened from the account screen and from a report. */
export function BugSheet({ onClose, screen, session }: { onClose: () => void; screen: string; session?: string }) {
  const { toast } = useApp();
  const [kind, setKind] = useState<Kind>(session ? 'analysis' : 'bug');
  const [text, setText] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const send = async () => {
    if (text.trim().length < 3) return toast(tt('Opisz problem w kilku słowach.'));
    setBusy(true);
    try {
      await sendFeedback({ kind, text, email: email.trim() || undefined, screen, session });
      toast(tt('Zgłoszenie wysłane. Dziękujemy!'));
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet form" role="dialog" aria-modal="true" aria-labelledby="bug-t" onClick={(e) => e.stopPropagation()} style={{ display: 'grid', gap: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id="bug-t">{tt('Zgłoś błąd lub pomysł')}</h2>
          <button className="btn ghost" onClick={onClose}>
            {tt('Zamknij')}</button>
        </div>
        <div className="seg" role="group" aria-label={tt('Rodzaj zgłoszenia')}>
          {(
            [
              ['bug', tt('Błąd')],
              ['analysis', tt('Zła analiza')],
              ['idea', tt('Pomysł')],
            ] as const
          ).map(([k, l]) => (
            <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {l}
            </button>
          ))}
        </div>
        <label className="f" htmlFor="bug-x">
          {kind === 'idea' ? tt('Co by Ci pomogło?') : tt('Co się stało?')}
          <span className="hint">{kind === 'idea' ? '' : tt('Kroki, które do tego doprowadziły, i co miało się stać zamiast tego.')}</span>
          <textarea id="bug-x" rows={5} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </label>
        <label className="f" htmlFor="bug-e">
          {tt('E-mail do odpowiedzi')}<span className="hint">{tt('Opcjonalnie.')}</span>
          <span className="unit">
            <input id="bug-e" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </span>
        </label>
        <p className="fine">{tt('Razem ze zgłoszeniem wysyłamy model urządzenia, przeglądarkę, rozmiar ekranu i język aplikacji, żeby łatwiej odtworzyć problem. Nagrania nie są dołączane.')}</p>
        <div>
          <button className="btn primary" onClick={send} disabled={busy}>
            {busy ? tt('Wysyłanie…') : tt('Wyślij')}
          </button>
        </div>
      </div>
    </div>
  );
}

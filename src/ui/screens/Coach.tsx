import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../App';
import { Icon } from '../icons';
import { accountsAvailable } from '../../auth/account';
import { anyProvider, SignIn, useProviders, useUser } from './SignIn';
import { ask, clearChat, coachConsent, coachStatus, setCoachConsent, gatherContext, MAX_QUESTION, saveChat, savedChat, type Msg, type Status } from '../../coach/chat';
import { tt, ttf } from '../../i18n';

const STARTERS = [
  'Co poprawić w moim ostatnim przysiadzie?',
  'Jak dobrać ciężar na następny trening?',
  'Dlaczego tracę prędkość sztangi pod koniec serii?',
  'Jak się rozgrzać przed martwym ciągiem?',
];
const ABOUT_REPORT = 'Wytłumacz mi wynik tej analizy i co mam zmienić na następnym treningu.';

export function Coach({ about }: { about?: string }) {
  const user = useUser();
  const prov = useProviders();
  if (accountsAvailable() && !user && anyProvider(prov))
    return (
      <Shell>
        <div style={{ maxWidth: 520 }}>
          <SignIn title={tt('Zaloguj się, żeby rozmawiać z trenerem')} lede={tt('Trener odpowiada na podstawie Twoich analiz, planu i treningów, więc potrzebuje konta.')} />
        </div>
      </Shell>
    );
  return <Consent about={about} />;
}

function Consent({ about }: { about?: string }) {
  const { go } = useApp();
  const [ok, setOk] = useState(coachConsent);
  if (ok) return <Chat about={about} />;
  return (
    <Shell>
      <div className="panel" style={{ maxWidth: 620 }}>
        <h2 className="as-h3">{tt('Zanim zapytasz')}</h2>
        <p style={{ marginTop: 8 }}>
          {tt('Trenera AI obsługuje model Claude firmy Anthropic, PBC (USA). Gdy zadasz pytanie, Pion wyśle do Anthropic treść rozmowy i krótkie podsumowanie Twoich danych z aplikacji:')}</p>
        <ul className="small" style={{ margin: '8px 0 0 18px' }}>
          <li>{tt('wzrost i masę ciała,')}</li>
          <li>{tt('cel, poziom i najbliższe dni planu,')}</li>
          <li>{tt('wyniki i uwagi z ostatnich analiz,')}</li>
          <li>{tt('ostatnie treningi: ćwiczenia, serie, powtórzenia, ciężary.')}</li>
        </ul>
        <p className="small muted" style={{ marginTop: 8 }}>
          {tt('Nie wysyłamy imienia, e-maila, nagrań ani schorzeń zaznaczonych w planie. Anthropic nie używa tych danych do trenowania modeli. Zgodę wycofasz w Koncie.')}{' '}
          <a href="#prywatnosc">{tt('Polityka prywatności')}</a>
        </p>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={() => { setCoachConsent(true); setOk(true); }}>{tt('Zgadzam się, przejdź do trenera')}</button>
          <button className="btn ghost" onClick={() => go({ name: 'home' })}>{tt('Nie teraz')}</button>
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const { go } = useApp();
  return (
    <div className="wrap coach">
      <button className="back" onClick={() => go({ name: 'home' })}>
        <Icon.back /> {tt('Start')}
      </button>
      <div className="top">
        <div>
          <h1>{tt('Trener AI')}</h1>
          <p className="lede">{tt('Pytaj o technikę, ciężary, plan i regenerację. Trener widzi Twoje wyniki analiz, plan i ostatnie treningi.')}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function Chat({ about }: { about?: string }) {
  const { toast } = useApp();
  const first = useRef(savedChat());
  const sameTopic = !about || first.current.focus === about;
  const [msgs, setMsgs] = useState<Msg[]>(sameTopic ? first.current.msgs : []);
  const [focus, setFocus] = useState<string | undefined>(about ?? first.current.focus);
  const [text, setText] = useState(about && !sameTopic ? tt(ABOUT_REPORT) : '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const stop = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    coachStatus().then(setStatus);
    return () => stop.current?.abort();
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [msgs.length, busy]);

  async function send(q: string) {
    q = q.trim();
    if (!q || busy) return;
    const base: Msg[] = [...msgs, { role: 'user', content: q }];
    setMsgs([...base, { role: 'assistant', content: '' }]);
    setText('');
    setBusy(true);
    const ac = new AbortController();
    stop.current = ac;
    let answer = '';
    try {
      const context = await gatherContext(focus);
      const r = await ask(base, context, (t) => {
        answer += t;
        setMsgs([...base, { role: 'assistant', content: answer }]);
      }, ac.signal);
      if (r.refusal && !answer.trim()) answer = tt('Na to pytanie nie odpowiem. Zapytaj o technikę, plan albo regenerację.');
      if (r.truncated) answer += '…';
      if (r.left !== undefined) setStatus((s) => (s ? { ...s, left: r.left! } : s));
      if (!answer.trim()) {
        setMsgs(msgs);
        setText(q);
        return;
      }
      const done: Msg[] = [...base, { role: 'assistant', content: answer }];
      setMsgs(done);
      saveChat(done, focus);
    } catch (e) {
      toast((e as Error).message);
      setMsgs(msgs);
      setText(q);
    } finally {
      setBusy(false);
      stop.current = null;
    }
  }

  function reset() {
    stop.current?.abort();
    clearChat();
    setMsgs([]);
    setFocus(undefined);
  }

  const out = status && status.available && status.left <= 0;
  return (
    <Shell>
      {status && !status.available && (
        <div className="panel"><p>{tt('Trener nie jest jeszcze włączony na tym serwerze.')}</p></div>
      )}
      {focus && <p className="small muted">{tt('Rozmowa o wybranej analizie.')}</p>}
      <div className="chat" aria-live="polite" aria-busy={busy}>
        {msgs.length === 0 && (
          <div className="chips starters">
            {STARTERS.map((s) => (
              <button key={s} className="chip toggle" onClick={() => send(tt(s))} disabled={busy || !!out}>{tt(s)}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            <span className="sr-only">{m.role === 'user' ? tt('Ty:') : tt('Trener:')} </span>
            {m.content || (busy && i === msgs.length - 1 ? <span className="dots" aria-label={tt('Trener pisze…')}><i /><i /><i /></span> : null)}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label className="sr-only" htmlFor="coach-q">{tt('Pytanie do trenera')}</label>
        <textarea
          id="coach-q"
          value={text}
          maxLength={MAX_QUESTION}
          rows={2}
          placeholder={out ? tt('Na dziś to już wszystkie pytania do trenera. Wróć jutro.') : tt('Zadaj pytanie…')}
          disabled={!!out}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <div className="row">
          <button className="btn primary" type="submit" disabled={busy || !text.trim() || !!out}>{busy ? tt('Trener pisze…') : tt('Wyślij')}</button>
          {busy && <button className="btn ghost" type="button" onClick={() => stop.current?.abort()}>{tt('Zatrzymaj')}</button>}
          {!busy && msgs.length > 0 && <button className="btn ghost" type="button" onClick={reset}>{tt('Nowa rozmowa')}</button>}
        </div>
        {status?.available && <p className="small muted">{ttf('Zostało pytań na dziś: {0} z {1}.', status.left, status.limit)}</p>}
      </form>
      <p className="small muted">
        {tt('Odpowiedzi pisze model językowy Claude (Anthropic) na podstawie Twoich danych z aplikacji. Mogą zawierać błędy. To nie jest porada medyczna: przy bólu lub urazie skonsultuj się z lekarzem albo fizjoterapeutą.')}
      </p>
    </Shell>
  );
}

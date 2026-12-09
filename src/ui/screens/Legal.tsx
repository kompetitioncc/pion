import { useApp } from '../../App';
import { COPYRIGHT, privacy, terms } from '../../legal/docs';
import { Icon } from '../icons';
import { tt } from '../../i18n';

export function Legal({ doc }: { doc: 'terms' | 'privacy' }) {
  const { go } = useApp();
  const d = doc === 'terms' ? terms() : privacy();
  return (
    <div className="wrap legal">
      <button className="back" onClick={() => go({ name: 'account' })}>
        <Icon.back /> {' '}{tt('Konto')}</button>
      <h1>{d.title}</h1>
      <p className="lede">{d.lede}</p>
      {d.sections.map((s) => (
        <section key={s.h}>
          <h2>{s.h}</h2>
          {s.p.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </section>
      ))}
      <p className="fine" style={{ marginTop: 32 }}>
        {doc === 'terms' ? (
          <a href="#prywatnosc">{tt('Polityka prywatności')}</a>
        ) : (
          <a href="#regulamin">{tt('Regulamin')}</a>
        )}
      </p>
      <p className="fine">{COPYRIGHT}</p>
    </div>
  );
}

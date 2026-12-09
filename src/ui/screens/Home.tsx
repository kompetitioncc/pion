import { useApp } from '../../App';
import { EXERCISE_LIST } from '../../engine/exercises';
import { FREE_PER_WEEK, usesThisWeek } from '../../store/prefs';
import { Figure } from '../Figure';
import { Icon } from '../icons';
import { SessionList } from './History';

const VIEW: Record<string, string> = { side: 'z boku', front: 'z przodu', oblique: 'pod kątem' };

export function Home() {
  const { go, plan } = useApp();
  const left = Math.max(0, FREE_PER_WEEK - usesThisWeek());
  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>Trening</h1>
          <p className="lede">Wybierz ćwiczenie, nagraj serię telefonem i sprawdź technikę każdego powtórzenia.</p>
        </div>
        {!plan.active && (
          <button className="btn" onClick={() => go({ name: 'account' })}>
            {left > 0 ? `Plan darmowy: ${left} z ${FREE_PER_WEEK} analiz w tym tygodniu` : 'Limit darmowych analiz wykorzystany'}
          </button>
        )}
      </div>

      <div className="ex-grid">
        {EXERCISE_LIST.map((e) => (
          <button key={e.id} className="card" onClick={() => go({ name: 'setup', ex: e.id })}>
            <div className="fig-box">
              <Figure id={e.id} />
            </div>
            <div>
              <h3>{e.name}</h3>
              <p>{e.short}</p>
              <div className="chips">
                {e.views.map((v) => (
                  <span key={v} className="chip">
                    {VIEW[v]}
                  </span>
                ))}
                {!e.free && !plan.active && (
                  <span className="chip pro">
                    <Icon.lock /> Pro
                  </span>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>

      <section className="section">
        <h2>Ostatnie analizy</h2>
        <SessionList limit={4} />
      </section>
    </div>
  );
}

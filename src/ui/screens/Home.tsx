import { useApp } from '../../App';
import { EXERCISE_LIST, EXERCISES } from '../../engine/exercises';
import { FREE_PER_WEEK, usesThisWeek } from '../../store/prefs';
import { Figure } from '../Figure';
import { Icon } from '../icons';
import { SessionList } from './History';
import { itemText, nextDay, usePlan } from './Plan';

const VIEW: Record<string, string> = { side: 'z boku', front: 'z przodu', oblique: 'pod kątem' };

export function Home() {
  const { go, plan } = useApp();
  const left = Math.max(0, FREE_PER_WEEK - usesThisWeek());
  const tp = usePlan();
  const nd = nextDay(tp);
  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>Trening</h1>
          <p className="lede">Wybierz ćwiczenie, nagraj serię telefonem i sprawdź technikę każdego powtórzenia.</p>
        </div>
        {!plan.active && (
          <button className="quota" onClick={() => go({ name: 'account' })}>
            {left > 0 ? `Zostały ${left} z ${FREE_PER_WEEK} darmowych analiz w tym tygodniu` : 'Darmowe analizy na ten tydzień wykorzystane'}
          </button>
        )}
      </div>

      {nd ? (
        <button className="panel today-card item-like" onClick={() => go({ name: 'plan' })}>
          <div>
            <div className="small muted">
              {nd.today ? 'Dziś w planie' : `Następny trening: ${new Date(nd.day.date).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}`}
            </div>
            <h2 className="as-h3" style={{ marginTop: 4 }}>
              Tydzień {nd.day.week}, dzień {nd.day.day}
            </h2>
            <p className="small" style={{ marginTop: 4 }}>
              {nd.day.items.map((i) => `${i.ex === 'cardio' ? 'Cardio' : EXERCISES[i.ex].name} ${itemText(i)}`).join('  ·  ')}
            </p>
          </div>
          <Icon.plan />
        </button>
      ) : (
        <button className="panel today-card item-like" onClick={() => go({ name: 'plan' })}>
          <div>
            <h2 className="as-h3">Plan treningowy na 4 tygodnie</h2>
            <p className="small muted" style={{ marginTop: 4 }}>
              Ciężary, serie i docelowa prędkość sztangi, liczone z Twoich nagrań.
            </p>
          </div>
          <Icon.plan />
        </button>
      )}

      <h2 className="sr-only">Ćwiczenia</h2>
      <div className="ex-grid">
        {EXERCISE_LIST.map((e) => (
          <button key={e.id} className="card" onClick={() => go({ name: 'setup', ex: e.id })}>
            <div className="fig-box">
              <Figure id={e.id} />
            </div>
            <div>
              <h3>{e.name}</h3>
              <p>{e.short}</p>
              <p className="card-meta">
                Kamera {e.views.map((v) => VIEW[v]).join(' lub ')}
                {!e.free && !plan.active && (
                  <span className="pro-mark">
                    <Icon.lock /> Pro
                  </span>
                )}
              </p>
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

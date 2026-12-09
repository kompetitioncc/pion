import { FEATURES } from '../../edition';
import { useState } from 'react';
import { useApp } from '../../App';
import { EXERCISE_LIST, EXERCISES, type Pattern } from '../../engine/exercises';
import type { ExerciseId } from '../../engine/types';
import { FREE_PER_WEEK, usesThisWeek } from '../../store/prefs';
import { Figure } from '../Figure';
import { Icon } from '../icons';
import { SessionList } from './History';
import { itemText, nextDay, usePlan } from './Plan';
import { tt, ttf, LOCALE } from '../../i18n';
import { current } from '../../store/workout';

const VIEW: Record<string, string> = { side: tt('z boku'), front: tt('z przodu'), oblique: tt('pod kątem') };

/** The exercise list by movement pattern: what a balanced week is made of. */
const GROUPS: { name: string; patterns: Pattern[] }[] = [
  { name: tt('Przysiad'), patterns: ['squat'] },
  { name: tt('Zawias biodrowy'), patterns: ['hinge'] },
  { name: tt('Na jednej nodze'), patterns: ['single'] },
  { name: tt('Wypychanie'), patterns: ['hpush', 'vpush'] },
  { name: tt('Przyciąganie'), patterns: ['hpull', 'vpull'] },
];

export function Home() {
  const { go, plan } = useApp();
  const left = Math.max(0, FREE_PER_WEEK - usesThisWeek());
  const tp = usePlan();
  const nd = nextDay(tp);
  const [moving, setMoving] = useState<ExerciseId | null>(null);
  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>{tt('Trening')}</h1>
          <p className="lede">{tt('Wybierz ćwiczenie, nagraj serię telefonem i sprawdź technikę każdego powtórzenia.')}</p>
        </div>
        {!plan.active && (
          <button className="quota" onClick={() => go({ name: 'account' })}>
            {left > 0 ? ttf('Zostały {0} z {1} darmowych analiz w tym tygodniu', left, FREE_PER_WEEK) : tt('Darmowe analizy na ten tydzień wykorzystane')}
          </button>
        )}
      </div>

      {FEATURES.plan && (nd ? (
        <button className="panel today-card item-like" onClick={() => go({ name: 'plan' })}>
          <div>
            <div className="small muted">
              {nd.today ? tt('Dziś w planie') : ttf('Następny trening: {0}', new Date(nd.day.date).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }))}
            </div>
            <h2 className="as-h3" style={{ marginTop: 4 }}>
              {ttf('Tydzień {0}, dzień {1}', nd.day.week, nd.day.day)}
            </h2>
            <p className="small" style={{ marginTop: 4 }}>
              {nd.day.items.map((i) => `${i.ex === 'cardio' ? tt('Cardio') : EXERCISES[i.ex].name} ${itemText(i)}`).join('  ·  ')}
            </p>
          </div>
          <Icon.plan />
        </button>
      ) : (
        <button className="panel today-card item-like" onClick={() => go({ name: 'plan' })}>
          <div>
            <h2 className="as-h3">{tt('Plan treningowy na 4 tygodnie')}</h2>
            <p className="small muted" style={{ marginTop: 4 }}>
              {tt('Ciężary, serie i docelowa prędkość sztangi, liczone z Twoich nagrań.')}</p>
          </div>
          <Icon.plan />
        </button>
      ))}

      {FEATURES.workout && (
      <button className="panel today-card item-like wk-start" onClick={() => go({ name: 'workout' })}>
        <div>
          <h2 className="as-h3">{current() ? tt('Wróć do treningu') : tt('Tryb treningu')}</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            {tt('Ciężar, nagranie serii, potwierdzenie powtórzeń i odliczanie przerwy, seria po serii.')}</p>
        </div>
        <Icon.train />
      </button>
      )}

      {FEATURES.coach && (
      <button className="panel today-card item-like" onClick={() => go({ name: 'coach' })}>
        <div>
          <h2 className="as-h3">{tt('Trener AI')}</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            {tt('Zapytaj o technikę, ciężar albo plan. Odpowiada na podstawie Twoich analiz i treningów.')}</p>
        </div>
        <Icon.coach />
      </button>
      )}

      <button className="panel today-card item-like" onClick={() => go({ name: 'posture' })}>
        <div>
          <h2 className="as-h3">{tt('Postawa ze zdjęć')}</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            {tt('Dwa zdjęcia, przodem i bokiem: linia pionu, wysokość barków i bioder, ustawienie kolan i głowy.')}</p>
        </div>
        <Icon.posture />
      </button>

      <h2 className="sr-only">{tt('Ćwiczenia')}</h2>
      {GROUPS.map((g) => (
        <section className="ex-group" key={g.name} aria-labelledby={`g-${g.patterns[0]}`}>
          <h3 className="ex-group-h" id={`g-${g.patterns[0]}`}>{g.name}</h3>
          <div className="ex-grid">
            {EXERCISE_LIST.filter((e) => g.patterns.includes(e.pattern)).map((e) => (
              <button
                key={e.id}
                className="card"
                onClick={() => go({ name: 'setup', ex: e.id })}
                onMouseEnter={() => setMoving(e.id)}
                onMouseLeave={() => setMoving(null)}
                onFocus={() => setMoving(e.id)}
                onBlur={() => setMoving(null)}
              >
                <div className="fig-box">
                  <Figure id={e.id} animate={moving === e.id} />
                </div>
                <div>
                  <h4>{e.name}</h4>
                  <p>{e.short}</p>
                  <p className="card-meta">
                    {tt('Kamera')}{' '}{e.views.map((v) => VIEW[v]).join(tt(' lub '))}
                    {!e.free && !plan.active && (
                      <span className="pro-mark">
                        <Icon.lock /> {' '}{tt('Pro')}</span>
                    )}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      ))}

      <section className="section">
        <h2>{tt('Ostatnie analizy')}</h2>
        <SessionList limit={4} />
      </section>
    </div>
  );
}

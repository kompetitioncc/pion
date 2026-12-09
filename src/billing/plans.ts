// What each plan includes. One table for the paywall, the account screen and the sales site.
import { FREE_PER_WEEK } from '../store/prefs';
import { tt, ttf } from '../i18n';

export const PRICE = tt('29,99 zł');
export const TRIAL_DAYS = 7;

export const PLAN_ROWS: [string, string, string][] = [
  [tt('Przysiad i pompka'), 'tak', 'tak'],
  [tt('Pozostałe 10 ćwiczeń: martwe ciągi, hip thrust, przysiad przedni, wykroki, wyciskania, wiosłowanie, podciąganie'), 'nie', 'tak'],
  [tt('Analizy'), ttf('{0} na tydzień', FREE_PER_WEEK), tt('bez limitu')],
  [tt('Szkielet, kąty i wzorzec ruchu na Twoim wideo'), 'tak', 'tak'],
  [tt('Wideo z liniami do udostępnienia'), 'tak', 'tak'],
  [tt('Prędkość (m/s), moc (W), tor ruchu w cm'), 'nie', 'tak'],
  [tt('Strefy prędkości, spadek prędkości, szacowane maksimum'), 'nie', 'tak'],
  [tt('Plan treningowy, także z uwzględnieniem schorzeń'), tt('1. tydzień'), tt('4 tygodnie')],
  [tt('Postawa ze zdjęć: linia pionu, barki, biodra, kolana, głowa'), 'tak', 'tak'],
  [tt('Strava: wysyłanie treningów, import cardio'), 'tak', 'tak'],
  [tt('Raport PDF'), 'nie', 'tak'],
  [tt('Historia'), tt('5 ostatnich'), tt('pełna')],
];

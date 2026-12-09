// What each plan includes. One table for the paywall, the account screen and the sales site.
import { FREE_PER_WEEK } from '../store/prefs';

export const PRICE = '29,99 zł';
export const TRIAL_DAYS = 7;

export const PLAN_ROWS: [string, string, string][] = [
  ['Przysiad i pompka', 'tak', 'tak'],
  ['Martwy ciąg, martwy ciąg rumuński, wyciskanie nad głowę, wykrok', 'nie', 'tak'],
  ['Analizy', `${FREE_PER_WEEK} na tydzień`, 'bez limitu'],
  ['Szkielet, kąty i wzorzec ruchu na Twoim wideo', 'tak', 'tak'],
  ['Wideo z liniami do udostępnienia', 'tak', 'tak'],
  ['Prędkość (m/s), moc (W), tor ruchu w cm', 'nie', 'tak'],
  ['Strefy prędkości, spadek prędkości, szacowane maksimum', 'nie', 'tak'],
  ['Plan treningowy', '1. tydzień', '4 tygodnie'],
  ['Strava: wysyłanie treningów, import cardio', 'tak', 'tak'],
  ['Raport PDF', 'nie', 'tak'],
  ['Historia', '5 ostatnich', 'pełna'],
];

// Sales site: static HTML built from the same data as the app (exercises and their rules, the plan
// table, the terms and privacy policy), so the page can't promise what the app doesn't do.
// Usage: npm run build:site  → dist-site/ (index, regulamin, prywatnosc, the app itself under app/)
// With SITE_LANG=en the same script writes the English pages to <out>/en/ (index, terms, privacy) and
// leaves the rest of <out> alone, so it runs after the Polish build. Texts from the app come out of the
// app's own dictionary (src/i18n); the copy written only for the site is given in both languages here.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLAN_ROWS, PRICE, TRIAL_DAYS } from '../src/billing/plans';
import { EXERCISE_LIST } from '../src/engine/exercises';
import { COPYRIGHT, operator, privacy, terms, type LegalDoc } from '../src/legal/docs';
import { FREE_PER_WEEK } from '../src/store/prefs';
import { lang, tt } from '../src/i18n';

const root = join(__dirname, '..');
const EN = lang === 'en';
/** Site copy in the language being built. */
const L = (pl: string, en: string) => (EN ? en : pl);
const base = process.env.SITE_OUT ? join(root, process.env.SITE_OUT) : join(root, 'dist-site');
const out = EN ? join(base, 'en') : base;
/** Shared files (css, images, fonts, the app) live at the root of the site; English pages are one folder down. */
const up = EN ? '../' : '';
const FILES = EN ? { home: '', terms: 'terms.html', privacy: 'privacy.html' } : { home: '', terms: 'regulamin.html', privacy: 'prywatnosc.html' };
/** The same page in the other language, as a path from the site root. */
const OTHER: Record<string, string> = EN
  ? { '': '', 'terms.html': 'regulamin.html', 'privacy.html': 'prywatnosc.html' }
  : { '': 'en/', 'regulamin.html': 'en/terms.html', 'prywatnosc.html': 'en/privacy.html' };
const here = (p: string) => (EN ? `en/${p}` : p);
const env = (k: string) => (process.env[k] ?? '').trim();
const STORE = { ios: env('SITE_APPSTORE_URL'), android: env('SITE_PLAY_URL') };
/** Public address, e.g. https://pion.app (no trailing slash). Needed for canonical links, share previews and the sitemap. */
const SITE = env('SITE_URL').replace(/\/+$/, '');
const op = operator();

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Screenshot as <picture>: WebP with PNG fallback, real pixel size halved (shots are taken at 2x), lazy unless above the fold. */
function shot(shotName: string, alt: string, eager = false): string {
  // English pages use English app screenshots (site/img/en/) where there are any
  const name = EN && existsSync(join(root, 'site', 'img', 'en', `${shotName}.png`)) ? `en/${shotName}` : shotName;
  const png = readFileSync(join(root, 'site', 'img', `${name}.png`));
  const w = Math.round(png.readUInt32BE(16) / 2), h = Math.round(png.readUInt32BE(20) / 2);
  const webp = existsSync(join(root, 'site', 'img', `${name}.webp`));
  const img = `<img src="${up}img/${name}.png" width="${w}" height="${h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" alt="${esc(alt)}">`;
  return webp ? `<picture><source srcset="${up}img/${name}.webp" type="image/webp">${img}</picture>` : img;
}

const VIEW: Record<string, string> = { side: tt('z boku'), front: tt('z przodu'), oblique: L('pod kątem 30–45°', 'at a 30–45° angle') };

function page(title: string, description: string, body: string, path = ''): string {
  const abs = (p: string) => (SITE ? `${SITE}/${p}` : p);
  const alt = OTHER[path] ?? '';
  const [plPath, enPath] = EN ? [alt, here(path)] : [path, alt];
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${SITE ? `<link rel="canonical" href="${abs(here(path))}">\n<meta property="og:url" content="${abs(here(path))}">\n<link rel="alternate" hreflang="pl" href="${abs(plPath)}">\n<link rel="alternate" hreflang="en" href="${abs(enPath)}">\n<link rel="alternate" hreflang="x-default" href="${abs(enPath)}">\n` : ''}<meta property="og:type" content="website">
<meta property="og:locale" content="${EN ? 'en_GB' : 'pl_PL'}">
<meta property="og:site_name" content="Pion">
<meta property="og:image" content="${SITE ? abs(`img/${EN ? 'en/' : ''}score.png`) : `${up}img/${EN ? 'en/' : ''}score.png`}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1e43d8">
<link rel="icon" href="${up}icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}site.css">
</head>
<body>
<header class="bar">
  <a class="brand" href="./"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="1.5" y="14.7" width="29" height="2.6" rx="1.3" fill="currentColor"/><rect x="4" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/><rect x="23.6" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/><path d="M14.9 2.8h2.2v2.4h-2.2zM14.9 6.8h2.2v2.4h-2.2zM14.9 10.8h2.2v2.4h-2.2zM14.9 14.8h2.2v2.4h-2.2zM14.9 18.8h2.2v2.4h-2.2zM14.9 22.8h2.2v2.4h-2.2zM14.9 26.8h2.2v2.4h-2.2z" fill="currentColor"/></svg>Pion</a>
  <nav><a href="./#cwiczenia">${L('Ćwiczenia', 'Exercises')}</a><a href="./#weryfikacja">${L('Dokładność', 'Accuracy')}</a><a href="./#cennik">${L('Cennik', 'Pricing')}</a><a href="${up}${alt}" hreflang="${EN ? 'pl' : 'en'}" lang="${EN ? 'pl' : 'en'}">${EN ? 'Polski' : 'English'}</a></nav>
  <a class="btn primary" href="${APP}">${L('Otwórz aplikację', 'Open the app')}</a>
</header>
${body}
<footer class="foot">
  <p>${op ? `${L('Pion udostępnia', 'Pion is provided by')} ${esc(op.name)}, ${esc(op.address)}${op.nip ? `, NIP ${esc(op.nip)}` : ''}. ${L('Kontakt', 'Contact')}: <a href="mailto:${esc(op.email)}">${esc(op.email)}</a>.` : L('Wersja podglądowa strony: Pion nie jest jeszcze sprzedawany.', 'Preview version of the site: Pion is not on sale yet.')}</p>
  <p><a href="${FILES.terms}">${esc(tt('Regulamin'))}</a> · <a href="${FILES.privacy}">${esc(tt('Polityka prywatności'))}</a></p>
  <p>${esc(COPYRIGHT)} ${L('Kopiowanie aplikacji, jej wyglądu i rozwiązań jest zabronione', 'Copying the app, its look or its solutions is prohibited')} (<a href="${FILES.terms}">${L('regulamin, punkt 9', 'terms, section 9')}</a>).</p>
</footer>
</body>
</html>
`;
}

const APP = `${up}app/?lang=${lang}`;

function home(): string {
  const stores = [
    STORE.ios && `<a href="${esc(STORE.ios)}">${L('Pion w App Store', 'Pion on the App Store')}</a>`,
    STORE.android && `<a href="${esc(STORE.android)}">${L('Pion w Google Play', 'Pion on Google Play')}</a>`,
  ].filter(Boolean);
  const exRows = EXERCISE_LIST.map(
    (e) => `<tr><th scope="row">${esc(e.name)}<span>${esc(e.short)}</span></th><td data-k="${L('Kamera', 'Camera')}">${esc(e.views.map((v) => VIEW[v]).join(L(' lub ', ' or ')))}</td><td data-k="${L('Oceniamy', 'We assess')}">${esc(
      [...new Set(e.rules.map((r) => r.name))].join(', '),
    )}</td><td data-k="Plan">${e.free ? L('darmowy', 'free') : 'Pro'}</td></tr>`,
  ).join('\n');
  const planRows = PLAN_ROWS.map(([f, a, b]) => `<tr><th scope="row">${esc(f)}</th><td${a === 'nie' ? ' class="no"' : ''}>${esc(tt(a))}</td><td>${esc(tt(b))}</td></tr>`).join('\n');
  return page(
    L('Pion: technika i prędkość sztangi z nagrania telefonem', 'Pion: lifting technique and bar speed from a phone video'),
    L(
      'Nagraj serię przysiadów, martwego ciągu lub wyciskania. Pion liczy powtórzenia, mierzy kąty, tempo i prędkość w m/s, rysuje linie na Twoim wideo. Analiza działa na telefonie.',
      'Film a set of squats, deadlifts or presses. Pion counts reps, measures angles, tempo and velocity in m/s, and draws lines on your video. The analysis runs on your phone.',
    ),
    `<main>
<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Pion',
      applicationCategory: 'SportsApplication',
      operatingSystem: L('iOS, Android, przeglądarka', 'iOS, Android, web browser'),
      inLanguage: lang,
      offers: { '@type': 'Offer', price: PRICE.replace(/[^\d,.]/g, '').replace(',', '.'), priceCurrency: 'PLN' },
      ...(op ? { publisher: { '@type': 'Organization', name: op.name } } : {}),
    }).replace(/</g, '\\u003c')}</script>
<section class="hero">
  <div>
    <h1>${L('Technika i prędkość sztangi z jednego nagrania telefonem', 'Lifting technique and bar speed from one phone video')}</h1>
    <p class="lead">${L(
      'Ustawiasz telefon z boku, nagrywasz serię i wgrywasz film. Pion liczy powtórzenia, mierzy głębokość, kąty w stawach i tempo, podaje prędkość każdego powtórzenia w m/s i rysuje na Twoim nagraniu dwie sylwetki: Twoją i wzorzec ułożony z Twoich proporcji. Wszystko liczy się na telefonie, więc film nie trafia na żaden serwer.',
      'Put your phone to the side, film a set and upload the video. Pion counts reps, measures depth, joint angles and tempo, gives the velocity of every rep in m/s and draws two figures on your video: yours, and a model built from your own proportions. Everything is computed on the phone, so the video never goes to a server.',
    )}</p>
    <p class="cta"><a class="btn primary" href="${APP}">${L('Otwórz Pion w przeglądarce', 'Open Pion in your browser')}</a> <a href="#cennik">${L('Plan darmowy i cena Pro', 'Free plan and Pro price')}</a></p>
    ${stores.length ? `<p class="stores">${stores.join(' · ')}</p>` : ''}
  </div>
  <figure class="shot">${shot('score', L('Raport przykładowej serii przysiadów w Pion: ocena serii na 100, liczba powtórzeń, tempo, średnia prędkość, spadek prędkości, zakres ruchu i moc, a pod spodem ocena każdego powtórzenia.', 'Pion report for a sample set of squats: set score out of 100, rep count, tempo, average velocity, velocity loss, range of motion and power, with the score of every rep below.'), true)}</figure>
</section>

<section class="block">
  <h2>${L('Co jest w raporcie po jednej serii', 'What the report shows after one set')}</h2>
  <div class="prose">
    <p>${L(
      'Każde powtórzenie dostaje ocenę i listę reguł, które spełniło albo nie, z konkretną wskazówką: o ile stopni udo zostało nad poziomem, o ile tułów pochylił się bardziej niż piszczele, ile trwało zejście. Uwagę klikasz i oglądasz na nagraniu w zwolnionym tempie, z liniami na ciele.',
      'Every rep gets a score and a list of the rules it met or missed, with a specific cue: how many degrees above parallel the thigh stopped, how much more the torso leaned than the shins, how long the descent took. Click a note to watch it on the video in slow motion, with lines on the body.',
    )}</p>
    <p>${L(
      'Pod oceną jest przebieg ruchu w czasie, z polami w kolorze oceny każdego powtórzenia, i tabela: tempo zejścia, pauzy i wstawania, zakres ruchu w centymetrach, prędkość i moc. Raport zapiszesz jako PDF, a wideo z liniami jako film do wysłania trenerowi.',
      'Below the score is the movement over time, with each rep shaded in the colour of its score, and a table: descent, pause and ascent tempo, range of motion in centimetres, velocity and power. Save the report as a PDF, and the video with lines as a clip to send your coach.',
    )}</p>
  </div>
  <div class="pair">
    <figure>${shot('timeline', L('Wykres wysokości bioder w czasie dla sześciu powtórzeń przysiadu; każde powtórzenie ma pole w kolorze swojej oceny, przerywana linia oznacza docelową głębokość.', 'Chart of hip height over time for six squat reps; each rep has a band in the colour of its score, and a dashed line marks the target depth.'))}<figcaption>${L('Wysokość bioder w czasie: sześć przysiadów, ostatnie dwa płytsze i gorzej ocenione.', 'Hip height over time: six squats, the last two shallower and scored lower.')}</figcaption></figure>
    <figure>${shot('table', L('Tabela powtórzeń: numer, ocena, tempo zejścia, pauzy i wstawania, zakres ruchu w centymetrach, prędkość w m/s, moc w watach i najważniejsza uwaga.', 'Rep table: number, score, descent, pause and ascent tempo, range of motion in centimetres, velocity in m/s, power in watts and the main note.'))}<figcaption>${L('Tabela powtórzeń z najważniejszą uwagą do każdego.', 'Rep table with the main note for each rep.')}</figcaption></figure>
  </div>
</section>

<section class="block" id="cwiczenia">
  <h2>${L('Ćwiczenia, ustawienie kamery i reguły oceny', 'Exercises, camera placement and scoring rules')}</h2>
  <p class="prose">${L(
    'Każda reguła jest oceniana tylko z ujęcia, z którego da się ją zmierzyć. Kolana nad stopami widać z przodu, głębokość i pochylenie tułowia z boku; raport mówi, czego z danego nagrania nie ocenił.',
    'Each rule is scored only from a view it can be measured from. Knees over feet show from the front, depth and torso lean from the side; the report says what it did not assess from a given video.',
  )}</p>
  <div class="tablewrap"><table class="ex">
    <thead><tr><th>${L('Ćwiczenie', 'Exercise')}</th><th>${L('Kamera', 'Camera')}</th><th>${L('Co oceniamy', 'What we assess')}</th><th>Plan</th></tr></thead>
    <tbody>
${exRows}
    </tbody>
  </table></div>
</section>

<section class="block">
  <h2>${L('Prędkość sztangi, szacowane maksimum i plan na 4 tygodnie', 'Bar speed, estimated max and a 4-week plan')}</h2>
  <div class="prose">
    <p>${L(
      'Z prędkości pierwszych powtórzeń Pion szacuje, jakim procentem maksimum był ciężar, a z dwóch lub trzech serii z różnym obciążeniem liczy szacowane maksimum bez próby maksymalnej. Spadek prędkości w serii mówi, kiedy ją skończyć: przy treningu siły zwykle około 20%, przy budowaniu masy około 35%.',
      'From the speed of the first reps Pion estimates what percentage of your max the load was, and from two or three sets at different loads it works out an estimated max without a max attempt. Velocity loss within a set tells you when to stop: usually around 20% for strength, around 35% for muscle growth.',
    )}</p>
    <p>${L(
      'Plan na 4 tygodnie bierze te liczby i rozpisuje ciężary, serie i docelową prędkość na każdy dzień treningowy; czwarty tydzień jest lżejszy. Każdy wzorzec ruchu (przysiad, zawias biodrowy, jedna noga, wypychanie i przyciąganie) wraca co najmniej dwa razy w tygodniu, a liczba serii mieści się w zakresach z badań dla Twojego celu i doświadczenia. Średniozaawansowani dostają dni ciężkie, średnie i lekkie, początkujący stały schemat z rosnącym ciężarem. Serie wyślesz do Stravy jako trening siłowy, a bieganie i rower ze Stravy trafiają do dziennika obok.',
      'The 4-week plan takes these numbers and sets out loads, sets and target velocity for every training day; the fourth week is lighter. Every movement pattern (squat, hip hinge, single leg, push and pull) comes back at least twice a week, and the number of sets stays within research-based ranges for your goal and experience. Intermediate lifters get heavy, medium and light days; beginners a fixed scheme with rising load. Send your sets to Strava as a strength workout, and your runs and rides from Strava land in the log alongside.',
    )}</p>
  </div>
  <div class="pair wide-left">
    <figure>${shot('plan', L('Pierwszy tydzień planu: trzy dni treningowe, przy każdym ćwiczeniu serie, powtórzenia w zapasie i docelowa prędkość sztangi, przycisk nagrania serii.', 'First week of the plan: three training days, each exercise with sets, reps in reserve and target bar speed, and a button to film the set.'))}<figcaption>${L('Tydzień planu z docelową prędkością przy każdym ćwiczeniu.', 'A week of the plan with the target velocity for each exercise.')}</figcaption></figure>
    <figure>${shot('velocity', L('Prędkość kolejnych powtórzeń jako paski, strefa prędkości, szacowany procent maksimum i rada o spadku prędkości.', 'Velocity of each rep as bars, the velocity zone, the estimated percentage of max and advice on velocity loss.'))}<figcaption>${L('Prędkość powtórzeń i rada, kiedy skończyć serię.', 'Rep velocity and advice on when to end the set.')}</figcaption></figure>
  </div>
</section>

<section class="block" id="zdrowie">
  <h2>${L('Plan przy bólu pleców, kolan, barku, nadciśnieniu i w ciąży', 'Plans for back, knee or shoulder pain, high blood pressure and pregnancy')}</h2>
  <div class="prose">
    <p>${L(
      'Przy tworzeniu planu możesz zaznaczyć przewlekły ból krzyża, ból kolana, ból barku, nadciśnienie albo ciążę. Plan zamienia wtedy ćwiczenia, które najmocniej obciążają dane miejsce: martwy ciąg z podłogi na hip thrust, wyciskanie nad głowę na pompki, a w ciąży ćwiczenia na plecach na wersje na stojąco. Zostawia więcej powtórzeń w zapasie, przy nadciśnieniu i w ciąży ogranicza ciężar, a przy kolanach proponuje rower zamiast biegania. Każda zmiana ma w planie powód i źródło.',
      'When you create a plan you can tick chronic low back pain, knee pain, shoulder pain, high blood pressure or pregnancy. The plan then swaps the exercises that load that area most: the floor deadlift for a hip thrust, the overhead press for push-ups, and in pregnancy exercises lying on your back for other versions. It leaves more reps in reserve, caps the load with high blood pressure and in pregnancy, and suggests cycling instead of running for knees. Every change in the plan comes with a reason and a source.',
    )}</p>
    <p>${L(
      'To nie jest leczenie. Pion prosi, żeby pokazać plan lekarzowi lub fizjoterapeucie, i wypisuje objawy, przy których trzeba przerwać trening.',
      'This is not treatment. Pion asks you to show the plan to a doctor or physiotherapist, and lists the symptoms that mean you should stop training.',
    )}</p>
  </div>
  <h3>${L('Postawa ze zdjęć', 'Posture from photos')}</h3>
  <div class="prose">
    <p>${L(
      'Dwa zdjęcia na stojąco, przodem lub tyłem i bokiem. Pion nanosi linię pionu i mierzy, o ile stopni jeden bark lub biodro jest niżej, czy kolana schodzą do środka, czy głowa jest wysunięta przed barki i czy kolana są w przeproście. Zdjęcia nie opuszczają telefonu i nie są zapisywane.',
      'Two standing photos, front or back and side. Pion draws a plumb line and measures how many degrees lower one shoulder or hip is, whether the knees angle inward, whether the head sits forward of the shoulders and whether the knees hyperextend. The photos never leave the phone and are not saved.',
    )}</p>
    <p>${L(
      'To przesiew, nie diagnoza. Jedno zdjęcie pokazuje kilka stopni błędu, a postawa na stojąco słabo przewiduje ból. Wynik mówi, co warto sprawdzić u fizjoterapeuty i jakie ćwiczenia dodać, a nie co jest „źle”.',
      'It is a screen, not a diagnosis. A single photo carries a few degrees of error, and standing posture is a poor predictor of pain. The result tells you what is worth checking with a physiotherapist and which exercises to add, not what is “wrong”.',
    )}</p>
  </div>
</section>

<section class="block" id="weryfikacja">
  <h2>${L('Jak sprawdzamy, czy wynik się zgadza', 'How we check that the results are right')}</h2>
  <div class="prose">
    <p>${L(
      'Obraz z jednej kamery jest płaski. Kąty są wiarygodne z ujęcia, dla którego reguła jest napisana, a centymetry, m/s i waty to szacunki przeliczone z Twojego wzrostu. Aplikacja pokazuje je jako szacunki i nie ocenia tego, czego z danego ujęcia nie widać.',
      'An image from one camera is flat. Angles are reliable from the view a rule is written for, while centimetres, m/s and watts are estimates scaled from your height. The app shows them as estimates and does not score what cannot be seen from a given view.',
    )}</p>
    <p>${L(
      'Wzorzec na wideo i reguły oceny sprawdzają testy automatyczne. Sylwetka, która porusza się dokładnie po wzorcu, musi przejść wszystkie reguły swojego ćwiczenia, także z drganiem punktów takim jak na nagraniu z telefonu. Prędkość tej samej serii policzona z 15, 24 i 30 klatek na sekundę musi wyjść taka sama z dokładnością do 3%. Prawdziwe nagrania porównujemy klatka po klatce z tym, co pokazuje raport; tak znaleźliśmy na przykład fałszywe odrywanie pięt, gdy stopy zasłaniała skrzynia.',
      'The on-video model and the scoring rules are checked by automated tests. A figure that moves exactly along the model must pass every rule for its exercise, even with landmark jitter like that in a phone video. The velocity of the same set computed at 15, 24 and 30 frames per second must agree within 3%. We compare real videos frame by frame with what the report shows; that is how we found, for example, false heel lifts when a box hid the feet.',
    )}</p>
    <p>${L(
      'Gdy model gubi nogi, na przykład zasłonięte talerzem przy martwym ciągu, Pion nie pokazuje przypadkowych liczb, tylko mówi, jak przestawić kamerę. Czego jeszcze nie zrobiliśmy: nie porównaliśmy wyników z laboratoryjnym systemem motion capture ani z enkoderem liniowym na sztandze. Do tego czasu traktuj prędkość jako dobrą miarę zmian między seriami, a nie wynik laboratoryjny.',
      'When the model loses the legs, for example behind a plate in the deadlift, Pion does not show random numbers; it tells you how to move the camera. What we have not done yet: compared the results with a lab motion-capture system or a linear position transducer on the bar. Until then, treat velocity as a good measure of change between sets, not a lab result.',
    )}</p>
    <p>${L(
      'Poniżej cudze nagranie z wolną licencją, przepuszczone przez Pion bez żadnych poprawek. Kamera stoi skośnie z tyłu, a stojak zasłania część stóp. Pion policzył oba powtórzenia, ocenił głębokość i tempo, a czterech reguł, których z tego kąta nie da się rzetelnie sprawdzić, nie ocenił i napisał to wprost.',
      'Below is someone else’s openly licensed video, run through Pion without any edits. The camera is diagonally behind and the rack hides part of the feet. Pion counted both reps and scored depth and tempo; the four rules that cannot be checked reliably from this angle it left unscored, and said so.',
    )}</p>
  </div>
  <div class="pair wide-left">
    <figure>${shot('cc-squat', L('Raport Pion z nagrania przysiadu filmowanego skośnie z tyłu: linie na sylwetce, ocena 100, dwa powtórzenia, prędkość 0,53 m/s, oraz komunikaty: kamera stoi pod kątem, z tego ujęcia nie oceniamy tułowia, pięt, kolan i symetrii.', 'Pion report for a squat video filmed diagonally from behind: lines on the body, score 100, two reps, velocity 0.53 m/s, and the messages: the camera is at an angle; torso, heels, knees and symmetry are not assessed from this view.'))}<figcaption>${L('Raport z obcego nagrania: to, czego nie widać, jest nazwane, a nie zgadywane.', 'Report from someone else’s video: what cannot be seen is named, not guessed.')}</figcaption></figure>
    <figure>${shot('cc-squat-frame', L('Klatka z dołu przysiadu z naniesionymi liniami Pion i kątami w kolanach, licznik powtórzeń i prędkość w rogu.', 'Frame from the bottom of the squat with Pion’s lines and knee angles drawn, and the rep counter and velocity in the corner.'))}<figcaption>${L('Dół przysiadu z liniami z eksportu wideo. Kąty z ujęcia skośnego są zniekształcone, dlatego nie wchodzą do oceny.', 'Bottom of the squat with lines from the video export. Angles from a diagonal view are distorted, so they are not scored.')}</figcaption></figure>
  </div>
  <p class="fine credit">${L('Nagranie', 'Video')}: FitnessScape, <a href="https://commons.wikimedia.org/wiki/File:Squat_-_exercise_demonstration_video.webm">„Squat – exercise demonstration video”</a>, Wikimedia Commons, ${L('licencja', 'licence')} <a href="https://creativecommons.org/licenses/by/3.0/${L('deed.pl', 'deed.en')}">CC BY 3.0</a>. ${L('Zmiany: naniesione linie i liczby analizy Pion, kadr ze zrzutu ekranu aplikacji.', 'Changes: Pion’s analysis lines and numbers drawn on, frame from a screenshot of the app.')}</p>
</section>

<section class="block">
  <h2>${L('Nagranie zostaje na telefonie', 'Your video stays on your phone')}</h2>
  <p class="prose">${L(
    `Model ruchu działa na Twoim urządzeniu. Nagrania, wyniki, wzrost i masa ciała zapisują się tylko w pamięci aplikacji; nie ma kont, analityki ani reklam. Do Stravy trafia wyłącznie to, co sam wyślesz: opis serii, bez wideo. Szczegóły są w <a href="${FILES.privacy}">polityce prywatności</a>.`,
    `The pose model runs on your device. Videos, results, height and body mass are saved only in the app’s storage; there are no accounts, analytics or ads. Strava receives only what you send yourself: a description of the set, without video. Details are in the <a href="${FILES.privacy}">privacy policy</a>.`,
  )}</p>
</section>

<section class="block" id="cennik">
  <h2>${L('Cennik', 'Pricing')}</h2>
  <p class="prose">${L(
    `Jeden plan płatny: Pion Pro za ${esc(PRICE)} miesięcznie, pierwsze ${TRIAL_DAYS} dni bez opłat. Bez subskrypcji masz przysiad i pompkę, ${FREE_PER_WEEK} analizy w tygodniu, linie na wideo i pierwszy tydzień planu. Subskrypcję anulujesz w ustawieniach App Store, Google Play albo w panelu płatności; dostęp trwa do końca opłaconego miesiąca.`,
    `One paid plan: Pion Pro for ${esc(PRICE)} a month, with the first ${TRIAL_DAYS} days free. Without a subscription you get the squat and push-up, ${FREE_PER_WEEK} analyses a week, lines on video and the first week of the plan. Cancel in your App Store or Google Play settings or in the billing portal; access lasts until the end of the paid month.`,
  )}</p>
  <div class="tablewrap"><table class="plans">
    <thead><tr><th>${L('Co dostajesz', 'What you get')}</th><th>${L('Bez subskrypcji', 'Without a subscription')}</th><th>Pion Pro, ${esc(PRICE)} ${L('/ mies.', '/ month')}</th></tr></thead>
    <tbody>
${planRows}
    </tbody>
  </table></div>
  <p class="cta"><a class="btn primary" href="${APP}">${L(`Otwórz Pion i wypróbuj Pro przez ${TRIAL_DAYS} dni`, `Open Pion and try Pro for ${TRIAL_DAYS} days`)}</a></p>
</section>

<section class="block">
  <h2>${L('Pytania przed zakupem', 'Questions before you buy')}</h2>
  <dl class="qa">
    <dt>${L('Jaki telefon albo komputer jest potrzebny?', 'What phone or computer do I need?')}</dt>
    <dd>${L(
      'iPhone z iOS 13 lub nowszym, telefon z Androidem 5.1 lub nowszym, albo aktualna przeglądarka z włączonym WebGL. Nagrania możesz też analizować na komputerze: wgrywasz film nagrany telefonem.',
      'An iPhone with iOS 13 or later, an Android phone with Android 5.1 or later, or an up-to-date browser with WebGL turned on. You can also analyse videos on a computer: upload a clip filmed with your phone.',
    )}</dd>
    <dt>${L('Gdzie postawić telefon?', 'Where do I put the phone?')}</dt>
    <dd>${L(
      'Zwykle z boku, na wysokości bioder, 2,5–3 m od Ciebie, z całą sylwetką i stopami w kadrze. Przy martwym ciągu lekko z przodu, pod kątem 30–45°, na wysokości kolan i 3–4 m od sztangi, żeby talerz nie zasłaniał nóg. Przed nagraniem aplikacja pokazuje ustawienie dla wybranego ćwiczenia.',
      'Usually to the side, at hip height, 2.5–3 m away, with your whole body and feet in frame. For the deadlift, slightly in front at a 30–45° angle, at knee height and 3–4 m from the bar, so the plate doesn’t hide your legs. Before you film, the app shows the placement for the chosen exercise.',
    )}</dd>
    <dt>${L('Jak długo trwa analiza?', 'How long does the analysis take?')}</dt>
    <dd>${L(
      'Model ogląda 15 klatek na sekundę nagrania. Na laptopie bez karty graficznej 30-sekundowa seria zajmuje około 50 sekund; z kartą graficzną, w tym w nowszych telefonach, zwykle mniej. Przed analizą zaznaczasz samą serię: odcięcie dojścia do sztangi i odkładania skraca czas w tej samej proporcji.',
      'The model looks at 15 frames per second of video. On a laptop without a graphics card a 30-second set takes about 50 seconds; with a GPU, including newer phones, usually less. Before the analysis you select just the set: cutting out walking up to the bar and racking it shortens the time in proportion.',
    )}</dd>
    <dt>${L('Czy działa bez internetu?', 'Does it work offline?')}</dt>
    <dd>${L(
      "W aplikacji na iPhone'a i Androida analiza działa bez internetu, bo model jest w aplikacji. W przeglądarce połączenie jest potrzebne do wczytania aplikacji i modelu. Internet jest też potrzebny do zakupu i do Stravy.",
      'In the iPhone and Android app the analysis works offline, because the model is inside the app. In the browser, a connection is needed to load the app and the model. You also need the internet to buy and to use Strava.',
    )}</dd>
    <dt>${L('Mam kontuzję. Czy mogę korzystać z Pion?', 'I have an injury. Can I use Pion?')}</dt>
    <dd>${L(
      'Plan uwzględnia kilka częstych schorzeń, ale nie ocenia przyczyny bólu. Po urazie, przy ostrym bólu albo drętwieniu najpierw lekarz lub fizjoterapeuta. Pion przyda się potem, żeby sprawdzać technikę ćwiczeń, które Ci zalecono.',
      'The plan accounts for a few common conditions, but it does not assess the cause of pain. After an injury, or with sharp pain or numbness, see a doctor or physiotherapist first. Pion is useful afterwards to check your technique in the exercises you were prescribed.',
    )}</dd>
    <dt>${L('Czy Pion zastąpi trenera?', 'Will Pion replace a coach?')}</dt>
    <dd>${L(
      'Nie. Pion mierzy to, co widać na nagraniu, i porównuje z regułami techniki. Trener widzi więcej: historię kontuzji, zmęczenie, cel. Raport PDF i wideo z liniami są po to, żeby było o czym z nim rozmawiać.',
      'No. Pion measures what can be seen in the video and compares it with technique rules. A coach sees more: injury history, fatigue, goals. The PDF report and the video with lines are there to give you something to discuss with them.',
    )}</dd>
  </dl>
</section>
</main>`,
  );
}

function legal(d: LegalDoc, file: string): string {
  const body = `<main class="legal">
<h1>${esc(d.title)}</h1>
<p class="lead">${esc(d.lede)}</p>
${d.sections.map((s) => `<section><h2>${esc(s.h)}</h2>${s.p.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`).join('\n')}
</main>`;
  return page(`${d.title}: Pion`, d.lede, body, file);
}

if (EN) {
  // English pages only: shared files were written by the Polish run.
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), home());
  writeFileSync(join(out, FILES.terms), legal(terms(), FILES.terms));
  writeFileSync(join(out, FILES.privacy), legal(privacy(), FILES.privacy));
  console.log('English site written to', out);
} else {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'fonts'), { recursive: true });
  writeFileSync(join(out, 'index.html'), home());
  writeFileSync(join(out, FILES.terms), legal(terms(), FILES.terms));
  writeFileSync(join(out, FILES.privacy), legal(privacy(), FILES.privacy));
  if (SITE) {
    writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /app/\nSitemap: ${SITE}/sitemap.xml\n`);
    const pages = ['', 'regulamin.html', 'prywatnosc.html', 'en/', 'en/terms.html', 'en/privacy.html'];
    const urls = pages.map((u) => `  <url><loc>${SITE}/${u}</loc></url>`).join('\n');
    writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  }
  cpSync(join(root, 'site', 'site.css'), join(out, 'site.css'));
  cpSync(join(root, 'site', 'img'), join(out, 'img'), { recursive: true });
  cpSync(join(root, 'public', 'icon.svg'), join(out, 'icon.svg'));
  for (const [pkg, re] of [
    ['barlow', /^barlow-latin(-ext)?-(400|600)-normal\.woff2$/],
    ['barlow-condensed', /^barlow-condensed-latin(-ext)?-600-normal\.woff2$/],
  ] as const) {
    const dir = join(root, 'node_modules', '@fontsource', pkg, 'files');
    for (const f of readdirSync(dir)) if (re.test(f)) cpSync(join(dir, f), join(out, 'fonts', f));
  }
  // the app itself, built with base './', runs from app/
  const app = process.env.SITE_APP_DIR || join(root, 'dist');
  if (existsSync(join(app, 'index.html'))) cpSync(app, join(out, 'app'), { recursive: true });
  else console.warn('no app build found at', app, '- run npm run build first; "Otwórz aplikację" links to app/');
  console.log('site written to', out, op ? '' : '(no seller data: preview footer)');
}

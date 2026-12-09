// Sales site: static HTML built from the same data as the app (exercises and their rules, the plan
// table, the terms and privacy policy), so the page can't promise what the app doesn't do.
// Usage: npm run build:site  → dist-site/ (index, regulamin, prywatnosc, the app itself under app/)
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLAN_ROWS, PRICE, TRIAL_DAYS } from '../src/billing/plans';
import { EXERCISE_LIST } from '../src/engine/exercises';
import { COPYRIGHT, operator, privacy, terms, type LegalDoc } from '../src/legal/docs';
import { FREE_PER_WEEK } from '../src/store/prefs';

const root = join(__dirname, '..');
const out = process.env.SITE_OUT ? join(root, process.env.SITE_OUT) : join(root, 'dist-site');
const env = (k: string) => (process.env[k] ?? '').trim();
const STORE = { ios: env('SITE_APPSTORE_URL'), android: env('SITE_PLAY_URL') };
/** Public address, e.g. https://pion.app (no trailing slash). Needed for canonical links, share previews and the sitemap. */
const SITE = env('SITE_URL').replace(/\/+$/, '');
const op = operator();

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Screenshot as <picture>: WebP with PNG fallback, real pixel size halved (shots are taken at 2x), lazy unless above the fold. */
function shot(name: string, alt: string, eager = false): string {
  const png = readFileSync(join(root, 'site', 'img', `${name}.png`));
  const w = Math.round(png.readUInt32BE(16) / 2), h = Math.round(png.readUInt32BE(20) / 2);
  const webp = existsSync(join(root, 'site', 'img', `${name}.webp`));
  const img = `<img src="img/${name}.png" width="${w}" height="${h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" alt="${esc(alt)}">`;
  return webp ? `<picture><source srcset="img/${name}.webp" type="image/webp">${img}</picture>` : img;
}

const VIEW: Record<string, string> = { side: 'z boku', front: 'z przodu', oblique: 'pod kątem 30–45°' };

function page(title: string, description: string, body: string, path = ''): string {
  const abs = (p: string) => (SITE ? `${SITE}/${p}` : p);
  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${SITE ? `<link rel="canonical" href="${abs(path)}">\n<meta property="og:url" content="${abs(path)}">\n` : ''}<meta property="og:type" content="website">
<meta property="og:locale" content="pl_PL">
<meta property="og:site_name" content="Pion">
<meta property="og:image" content="${abs('img/score.png')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1e43d8">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="site.css">
</head>
<body>
<header class="bar">
  <a class="brand" href="./"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="1.5" y="14.7" width="29" height="2.6" rx="1.3" fill="currentColor"/><rect x="4" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/><rect x="23.6" y="8" width="4.4" height="16" rx="1.4" fill="currentColor"/><path d="M14.9 2.8h2.2v2.4h-2.2zM14.9 6.8h2.2v2.4h-2.2zM14.9 10.8h2.2v2.4h-2.2zM14.9 14.8h2.2v2.4h-2.2zM14.9 18.8h2.2v2.4h-2.2zM14.9 22.8h2.2v2.4h-2.2zM14.9 26.8h2.2v2.4h-2.2z" fill="currentColor"/></svg>Pion</a>
  <nav><a href="./#cwiczenia">Ćwiczenia</a><a href="./#weryfikacja">Dokładność</a><a href="./#cennik">Cennik</a></nav>
  <a class="btn primary" href="app/">Otwórz aplikację</a>
</header>
${body}
<footer class="foot">
  <p>${op ? `Pion udostępnia ${esc(op.name)}, ${esc(op.address)}${op.nip ? `, NIP ${esc(op.nip)}` : ''}. Kontakt: <a href="mailto:${esc(op.email)}">${esc(op.email)}</a>.` : 'Wersja podglądowa strony: Pion nie jest jeszcze sprzedawany.'}</p>
  <p><a href="regulamin.html">Regulamin</a> · <a href="prywatnosc.html">Polityka prywatności</a></p>
  <p>${esc(COPYRIGHT)} Kopiowanie aplikacji, jej wyglądu i rozwiązań jest zabronione (<a href="regulamin.html">regulamin, punkt 9</a>).</p>
</footer>
</body>
</html>
`;
}

function home(): string {
  const stores = [
    STORE.ios && `<a href="${esc(STORE.ios)}">Pion w App Store</a>`,
    STORE.android && `<a href="${esc(STORE.android)}">Pion w Google Play</a>`,
  ].filter(Boolean);
  const exRows = EXERCISE_LIST.map(
    (e) => `<tr><th scope="row">${esc(e.name)}<span>${esc(e.short)}</span></th><td data-k="Kamera">${esc(e.views.map((v) => VIEW[v]).join(' lub '))}</td><td data-k="Oceniamy">${esc(
      [...new Set(e.rules.map((r) => r.name))].join(', '),
    )}</td><td data-k="Plan">${e.free ? 'darmowy' : 'Pro'}</td></tr>`,
  ).join('\n');
  const planRows = PLAN_ROWS.map(([f, a, b]) => `<tr><th scope="row">${esc(f)}</th><td${a === 'nie' ? ' class="no"' : ''}>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('\n');
  return page(
    'Pion: technika i prędkość sztangi z nagrania telefonem',
    'Nagraj serię przysiadów, martwego ciągu lub wyciskania. Pion liczy powtórzenia, mierzy kąty, tempo i prędkość w m/s, rysuje linie na Twoim wideo. Analiza działa na telefonie.',
    `<main>
<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Pion',
      applicationCategory: 'SportsApplication',
      operatingSystem: 'iOS, Android, przeglądarka',
      inLanguage: 'pl',
      offers: { '@type': 'Offer', price: PRICE.replace(/[^\d,]/g, '').replace(',', '.'), priceCurrency: 'PLN' },
      ...(op ? { publisher: { '@type': 'Organization', name: op.name } } : {}),
    }).replace(/</g, '\\u003c')}</script>
<section class="hero">
  <div>
    <h1>Technika i prędkość sztangi z jednego nagrania telefonem</h1>
    <p class="lead">Ustawiasz telefon z boku, nagrywasz serię i wgrywasz film. Pion liczy powtórzenia, mierzy głębokość, kąty w stawach i tempo, podaje prędkość każdego powtórzenia w m/s i rysuje na Twoim nagraniu dwie sylwetki: Twoją i wzorzec ułożony z Twoich proporcji. Wszystko liczy się na telefonie, więc film nie trafia na żaden serwer.</p>
    <p class="cta"><a class="btn primary" href="app/">Otwórz Pion w przeglądarce</a> <a href="#cennik">Plan darmowy i cena Pro</a></p>
    ${stores.length ? `<p class="stores">${stores.join(' · ')}</p>` : ''}
  </div>
  <figure class="shot">${shot('score', 'Raport przykładowej serii przysiadów w Pion: ocena serii na 100, liczba powtórzeń, tempo, średnia prędkość, spadek prędkości, zakres ruchu i moc, a pod spodem ocena każdego powtórzenia.', true)}</figure>
</section>

<section class="block">
  <h2>Co jest w raporcie po jednej serii</h2>
  <div class="prose">
    <p>Każde powtórzenie dostaje ocenę i listę reguł, które spełniło albo nie, z konkretną wskazówką: o ile stopni udo zostało nad poziomem, o ile tułów pochylił się bardziej niż piszczele, ile trwało zejście. Uwagę klikasz i oglądasz na nagraniu w zwolnionym tempie, z liniami na ciele.</p>
    <p>Pod oceną jest przebieg ruchu w czasie, z polami w kolorze oceny każdego powtórzenia, i tabela: tempo zejścia, pauzy i wstawania, zakres ruchu w centymetrach, prędkość i moc. Raport zapiszesz jako PDF, a wideo z liniami jako film do wysłania trenerowi.</p>
  </div>
  <div class="pair">
    <figure>${shot('timeline', 'Wykres wysokości bioder w czasie dla sześciu powtórzeń przysiadu; każde powtórzenie ma pole w kolorze swojej oceny, przerywana linia oznacza docelową głębokość.')}<figcaption>Wysokość bioder w czasie: sześć przysiadów, ostatnie dwa płytsze i gorzej ocenione.</figcaption></figure>
    <figure>${shot('table', 'Tabela powtórzeń: numer, ocena, tempo zejścia, pauzy i wstawania, zakres ruchu w centymetrach, prędkość w m/s, moc w watach i najważniejsza uwaga.')}<figcaption>Tabela powtórzeń z najważniejszą uwagą do każdego.</figcaption></figure>
  </div>
</section>

<section class="block" id="cwiczenia">
  <h2>Ćwiczenia, ustawienie kamery i reguły oceny</h2>
  <p class="prose">Każda reguła jest oceniana tylko z ujęcia, z którego da się ją zmierzyć. Kolana nad stopami widać z przodu, głębokość i pochylenie tułowia z boku; raport mówi, czego z danego nagrania nie ocenił.</p>
  <div class="tablewrap"><table class="ex">
    <thead><tr><th>Ćwiczenie</th><th>Kamera</th><th>Co oceniamy</th><th>Plan</th></tr></thead>
    <tbody>
${exRows}
    </tbody>
  </table></div>
</section>

<section class="block">
  <h2>Prędkość sztangi, szacowane maksimum i plan na 4 tygodnie</h2>
  <div class="prose">
    <p>Z prędkości pierwszych powtórzeń Pion szacuje, jakim procentem maksimum był ciężar, a z dwóch lub trzech serii z różnym obciążeniem liczy szacowane maksimum bez próby maksymalnej. Spadek prędkości w serii mówi, kiedy ją skończyć: przy treningu siły zwykle około 20%, przy budowaniu masy około 35%.</p>
    <p>Plan na 4 tygodnie bierze te liczby i rozpisuje ciężary, serie i docelową prędkość na każdy dzień treningowy; czwarty tydzień jest lżejszy. Każdy wzorzec ruchu (przysiad, zawias biodrowy, jedna noga, wypychanie i przyciąganie) wraca co najmniej dwa razy w tygodniu, a liczba serii mieści się w zakresach z badań dla Twojego celu i doświadczenia. Średniozaawansowani dostają dni ciężkie, średnie i lekkie, początkujący stały schemat z rosnącym ciężarem. Serie wyślesz do Stravy jako trening siłowy, a bieganie i rower ze Stravy trafiają do dziennika obok.</p>
  </div>
  <div class="pair wide-left">
    <figure>${shot('plan', 'Pierwszy tydzień planu: trzy dni treningowe, przy każdym ćwiczeniu serie, powtórzenia w zapasie i docelowa prędkość sztangi, przycisk nagrania serii.')}<figcaption>Tydzień planu z docelową prędkością przy każdym ćwiczeniu.</figcaption></figure>
    <figure>${shot('velocity', 'Prędkość kolejnych powtórzeń jako paski, strefa prędkości, szacowany procent maksimum i rada o spadku prędkości.')}<figcaption>Prędkość powtórzeń i rada, kiedy skończyć serię.</figcaption></figure>
  </div>
</section>

<section class="block" id="zdrowie">
  <h2>Plan przy bólu pleców, kolan, barku, nadciśnieniu i w ciąży</h2>
  <div class="prose">
    <p>Przy tworzeniu planu możesz zaznaczyć przewlekły ból krzyża, ból kolana, ból barku, nadciśnienie albo ciążę. Plan zamienia wtedy ćwiczenia, które najmocniej obciążają dane miejsce: martwy ciąg z podłogi na hip thrust, wyciskanie nad głowę na pompki, a w ciąży ćwiczenia na plecach na wersje na stojąco. Zostawia więcej powtórzeń w zapasie, przy nadciśnieniu i w ciąży ogranicza ciężar, a przy kolanach proponuje rower zamiast biegania. Każda zmiana ma w planie powód i źródło.</p>
    <p>To nie jest leczenie. Pion prosi, żeby pokazać plan lekarzowi lub fizjoterapeucie, i wypisuje objawy, przy których trzeba przerwać trening.</p>
  </div>
  <h3>Postawa ze zdjęć</h3>
  <div class="prose">
    <p>Dwa zdjęcia na stojąco, przodem lub tyłem i bokiem. Pion nanosi linię pionu i mierzy, o ile stopni jeden bark lub biodro jest niżej, czy kolana schodzą do środka, czy głowa jest wysunięta przed barki i czy kolana są w przeproście. Zdjęcia nie opuszczają telefonu i nie są zapisywane.</p>
    <p>To przesiew, nie diagnoza. Jedno zdjęcie pokazuje kilka stopni błędu, a postawa na stojąco słabo przewiduje ból. Wynik mówi, co warto sprawdzić u fizjoterapeuty i jakie ćwiczenia dodać, a nie co jest „źle”.</p>
  </div>
</section>

<section class="block" id="weryfikacja">
  <h2>Jak sprawdzamy, czy wynik się zgadza</h2>
  <div class="prose">
    <p>Obraz z jednej kamery jest płaski. Kąty są wiarygodne z ujęcia, dla którego reguła jest napisana, a centymetry, m/s i waty to szacunki przeliczone z Twojego wzrostu. Aplikacja pokazuje je jako szacunki i nie ocenia tego, czego z danego ujęcia nie widać.</p>
    <p>Wzorzec na wideo i reguły oceny sprawdzają testy automatyczne. Sylwetka, która porusza się dokładnie po wzorcu, musi przejść wszystkie reguły swojego ćwiczenia, także z drganiem punktów takim jak na nagraniu z telefonu. Prędkość tej samej serii policzona z 15, 24 i 30 klatek na sekundę musi wyjść taka sama z dokładnością do 3%. Prawdziwe nagrania porównujemy klatka po klatce z tym, co pokazuje raport; tak znaleźliśmy na przykład fałszywe odrywanie pięt, gdy stopy zasłaniała skrzynia.</p>
    <p>Gdy model gubi nogi, na przykład zasłonięte talerzem przy martwym ciągu, Pion nie pokazuje przypadkowych liczb, tylko mówi, jak przestawić kamerę. Czego jeszcze nie zrobiliśmy: nie porównaliśmy wyników z laboratoryjnym systemem motion capture ani z enkoderem liniowym na sztandze. Do tego czasu traktuj prędkość jako dobrą miarę zmian między seriami, a nie wynik laboratoryjny.</p>
    <p>Poniżej cudze nagranie z wolną licencją, przepuszczone przez Pion bez żadnych poprawek. Kamera stoi skośnie z tyłu, a stojak zasłania część stóp. Pion policzył oba powtórzenia, ocenił głębokość i tempo, a czterech reguł, których z tego kąta nie da się rzetelnie sprawdzić, nie ocenił i napisał to wprost.</p>
  </div>
  <div class="pair wide-left">
    <figure>${shot('cc-squat', 'Raport Pion z nagrania przysiadu filmowanego skośnie z tyłu: linie na sylwetce, ocena 100, dwa powtórzenia, prędkość 0,53 m/s, oraz komunikaty: kamera stoi pod kątem, z tego ujęcia nie oceniamy tułowia, pięt, kolan i symetrii.')}<figcaption>Raport z obcego nagrania: to, czego nie widać, jest nazwane, a nie zgadywane.</figcaption></figure>
    <figure>${shot('cc-squat-frame', 'Klatka z dołu przysiadu z naniesionymi liniami Pion i kątami w kolanach, licznik powtórzeń i prędkość w rogu.')}<figcaption>Dół przysiadu z liniami z eksportu wideo. Kąty z ujęcia skośnego są zniekształcone, dlatego nie wchodzą do oceny.</figcaption></figure>
  </div>
  <p class="fine credit">Nagranie: FitnessScape, <a href="https://commons.wikimedia.org/wiki/File:Squat_-_exercise_demonstration_video.webm">„Squat – exercise demonstration video”</a>, Wikimedia Commons, licencja <a href="https://creativecommons.org/licenses/by/3.0/deed.pl">CC BY 3.0</a>. Zmiany: naniesione linie i liczby analizy Pion, kadr ze zrzutu ekranu aplikacji.</p>
</section>

<section class="block">
  <h2>Nagranie zostaje na telefonie</h2>
  <p class="prose">Model ruchu działa na Twoim urządzeniu. Nagrania, wyniki, wzrost i masa ciała zapisują się tylko w pamięci aplikacji; nie ma kont, analityki ani reklam. Do Stravy trafia wyłącznie to, co sam wyślesz: opis serii, bez wideo. Szczegóły są w <a href="prywatnosc.html">polityce prywatności</a>.</p>
</section>

<section class="block" id="cennik">
  <h2>Cennik</h2>
  <p class="prose">Jeden plan płatny: Pion Pro za ${esc(PRICE)} miesięcznie, pierwsze ${TRIAL_DAYS} dni bez opłat. Bez subskrypcji masz przysiad i pompkę, ${FREE_PER_WEEK} analizy w tygodniu, linie na wideo i pierwszy tydzień planu. Subskrypcję anulujesz w ustawieniach App Store, Google Play albo w panelu płatności; dostęp trwa do końca opłaconego miesiąca.</p>
  <div class="tablewrap"><table class="plans">
    <thead><tr><th>Co dostajesz</th><th>Bez subskrypcji</th><th>Pion Pro, ${esc(PRICE)} / mies.</th></tr></thead>
    <tbody>
${planRows}
    </tbody>
  </table></div>
  <p class="cta"><a class="btn primary" href="app/">Otwórz Pion i wypróbuj Pro przez ${TRIAL_DAYS} dni</a></p>
</section>

<section class="block">
  <h2>Pytania przed zakupem</h2>
  <dl class="qa">
    <dt>Jaki telefon albo komputer jest potrzebny?</dt>
    <dd>iPhone z iOS 13 lub nowszym, telefon z Androidem 5.1 lub nowszym, albo aktualna przeglądarka z włączonym WebGL. Nagrania możesz też analizować na komputerze: wgrywasz film nagrany telefonem.</dd>
    <dt>Gdzie postawić telefon?</dt>
    <dd>Zwykle z boku, na wysokości bioder, 2,5–3 m od Ciebie, z całą sylwetką i stopami w kadrze. Przy martwym ciągu lekko z przodu, pod kątem 30–45°, na wysokości kolan i 3–4 m od sztangi, żeby talerz nie zasłaniał nóg. Przed nagraniem aplikacja pokazuje ustawienie dla wybranego ćwiczenia.</dd>
    <dt>Jak długo trwa analiza?</dt>
    <dd>Model ogląda 15 klatek na sekundę nagrania. Na laptopie bez karty graficznej 30-sekundowa seria zajmuje około 50 sekund; z kartą graficzną, w tym w nowszych telefonach, zwykle mniej. Przed analizą zaznaczasz samą serię: odcięcie dojścia do sztangi i odkładania skraca czas w tej samej proporcji.</dd>
    <dt>Czy działa bez internetu?</dt>
    <dd>W aplikacji na iPhone'a i Androida analiza działa bez internetu, bo model jest w aplikacji. W przeglądarce połączenie jest potrzebne do wczytania aplikacji i modelu. Internet jest też potrzebny do zakupu i do Stravy.</dd>
    <dt>Mam kontuzję. Czy mogę korzystać z Pion?</dt>
    <dd>Plan uwzględnia kilka częstych schorzeń, ale nie ocenia przyczyny bólu. Po urazie, przy ostrym bólu albo drętwieniu najpierw lekarz lub fizjoterapeuta. Pion przyda się potem, żeby sprawdzać technikę ćwiczeń, które Ci zalecono.</dd>
    <dt>Czy Pion zastąpi trenera?</dt>
    <dd>Nie. Pion mierzy to, co widać na nagraniu, i porównuje z regułami techniki. Trener widzi więcej: historię kontuzji, zmęczenie, cel. Raport PDF i wideo z liniami są po to, żeby było o czym z nim rozmawiać.</dd>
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

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'fonts'), { recursive: true });
writeFileSync(join(out, 'index.html'), home());
writeFileSync(join(out, 'regulamin.html'), legal(terms(), 'regulamin.html'));
writeFileSync(join(out, 'prywatnosc.html'), legal(privacy(), 'prywatnosc.html'));
if (SITE) {
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /app/\nSitemap: ${SITE}/sitemap.xml\n`);
  const urls = ['', 'regulamin.html', 'prywatnosc.html'].map((u) => `  <url><loc>${SITE}/${u}</loc></url>`).join('\n');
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

# Pion 1.0 w App Store: lista kroków

Stan na grudzień 2026. Ogólny opis kanałów sprzedaży i Androida: `docs/SKLEPY.md`. Ten plik to konkretna ścieżka do pierwszej wersji na iPhone'a, od weryfikacji konta deweloperskiego do wysłania do recenzji.

## Co już jest w kodzie

- Projekt iOS (Capacitor 6): `ios/App`, Bundle ID `app.pion.technika`, tylko iPhone (`TARGETED_DEVICE_FAMILY = 1`), iOS 15.0+, wersja 1.0 (build 1).
- `Info.plist`: opisy uprawnień kamery, mikrofonu i galerii (PL), schemat URL `app.pion.technika` (powrót z logowania i Stravy), `ITSAppUsesNonExemptEncryption = false` (tylko HTTPS, bez pytań o eksport szyfrowania przy każdym buildzie), języki PL i EN.
- `PrivacyInfo.xcprivacy`: brak śledzenia; zbierane dane zgodne z tabelą „Etykieta prywatności” niżej.
- Angielskie i polskie opisy uprawnień: `ios/App/App/en.lproj/InfoPlist.strings`, `pl.lproj/InfoPlist.strings` (trzeba je dodać do targetu, krok 4).
- Logowanie: e-mail z kodem, Apple, Google, Facebook. Apple jest obowiązkowe, gdy aplikacja oferuje Google lub Facebooka (wytyczna 4.8): jest, przez stronę Apple w przeglądarce systemowej.
- Usuwanie konta w aplikacji (wytyczna 5.1.1(v)): Konto → „Usuń konto”, usuwa wszystko z serwera.
- Trener AI: przed pierwszym pytaniem prosi o wyraźną zgodę na wysłanie danych do Anthropic (wytyczna 5.1.2(i) o udostępnianiu danych zewnętrznej AI); zgodę wycofuje się w Koncie.
- Konto dla recenzenta bez skrzynki e-mail: sekrety `REVIEW_EMAIL` i `REVIEW_CODE` (niżej).
- Zamknięta beta w aplikacji: ekran kodu zaproszenia (tylko build z `VITE_BETA=1`), kod idzie w nagłówku `x-pion-invite`.

## 1. Konto deweloperskie (po weryfikacji)

1. developer.apple.com → Certificates, Identifiers & Profiles → **Identifiers** → App ID `app.pion.technika`, capabilities: **In-App Purchase**, **Sign In with Apple**.
2. Ten sam ekran → **Services IDs** → nowy, np. `app.pion.technika.signin`. Włącz Sign In with Apple → Configure: Primary App ID `app.pion.technika`, domena workera (np. `pion.<konto>.workers.dev`), Return URL `https://pion.<konto>.workers.dev/api/auth/apple/callback`.
3. **Keys** → nowy klucz z Sign In with Apple (powiązany z App ID). Pobierz `.p8` (tylko raz!), zapisz Key ID. Team ID jest w prawym górnym rogu.
4. App Store Connect → **Umowy, podatki i bankowość**: zaakceptuj umowę „Paid Apps”, uzupełnij bank i formularze podatkowe. Bez tego subskrypcje nie ruszą.

## 2. Sekrety w Cloudflare (Worker `pion` → Settings → Variables and Secrets)

| Sekret | Do czego | Skąd |
|---|---|---|
| `BETA_CODES` | kody zaproszeń (po przecinku) | wymyślasz; usunięcie kodu odcina testera |
| `ADMIN_PASSWORD` | `/api/admin` (zgłoszenia, wysłane analizy) | wymyślasz |
| `RESEND_API_KEY`, `MAIL_FROM` | kody logowania e-mailem | resend.com, zweryfikowana domena; `MAIL_FROM` np. `Pion <login@twojadomena.pl>` (to zwykła zmienna) |
| `FEEDBACK_TO` | kopia zgłoszeń błędów na e-mail (opcjonalnie) | Twój adres |
| `APPLE_CLIENT_ID` | Services ID z kroku 1.2 | `app.pion.technika.signin` |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | klucz z kroku 1.3 | treść pliku `.p8` w całości |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | logowanie Google | console.cloud.google.com → APIs & Services → Credentials → OAuth client ID, typ „Web application”, Authorized redirect URI `https://pion.<konto>.workers.dev/api/auth/google/callback`; ekran zgody: nazwa Pion, link do polityki prywatności |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | logowanie Facebook | developers.facebook.com → aplikacja „Consumer” → Facebook Login → Valid OAuth Redirect URIs `https://pion.<konto>.workers.dev/api/auth/facebook/callback`; przed publikacją tryb „Live” i link do polityki prywatności |
| `ANTHROPIC_API_KEY` | trener AI | platform.claude.com → API keys; ustaw limit wydatków na koncie |
| `REVIEW_EMAIL`, `REVIEW_CODE` | konto dla recenzenta Apple | np. `appreview@twojadomena.pl` i 6 cyfr; usuń po zatwierdzeniu |
| `STRIPE_*`, `LICENSE_SECRET`, `STRAVA_*` | płatności web, Strava | `docs/SKLEPY.md` |

Zwykłe zmienne są w `wrangler.toml`: `APP_ORIGINS` (już zawiera `capacitor://localhost` i `https://localhost` dla aplikacji), `APP_SCHEME = app.pion.technika`, `COACH_DAILY` (limit pytań do trenera na dzień, domyślnie 30).

Brakuje jeszcze R2? Nie: dane bety i historii są w KV `FILES` i D1 `pion`, oba już podpięte.

## 2a. Pierwsze wydanie: wersja darmowa

Na start aplikacja idzie do App Store za darmo, żeby zdobyć pierwszych użytkowników. Build z `VITE_EDITION=free`:

- **Jest:** wszystkie ćwiczenia, analiza z nagrania i kamera na żywo, raport z prędkością, mocą, RIR i szacowanym maksimum, historia z trendami, raport PDF, wideo na rolkę/relację, postawa ze zdjęć, konto (opcjonalne, synchronizacja historii), zgłaszanie błędów. Bez limitów.
- **Nie ma:** płatności i paywalla, trenera AI, planu treningowego, trybu treningu, Stravy. Ekranów nie ma w nawigacji, stare linki prowadzą na start.
- Historia działa bez logowania; logowanie jest w zakładce Konto.

Co to zmienia w kolejnych krokach:

| Krok | Wersja darmowa |
|---|---|
| Sekrety (§2) | potrzebne: logowanie (Resend, Apple, Google, Facebook), `REVIEW_EMAIL`/`REVIEW_CODE`, opcjonalnie `FEEDBACK_TO`. **Niepotrzebne:** `ANTHROPIC_API_KEY`, RevenueCat, Stripe, Strava |
| Worker | `BETA = "0"` (już ustawione), więc aplikacja nie pyta o kod zaproszenia |
| Xcode (§4) | **bez** capability In-App Purchase; Sign In with Apple zostaje (jest logowanie przez Google/Facebook) |
| App Store Connect (§5) | **pomiń subskrypcje**; cena: Darmowa |
| Etykieta prywatności | jak w tabeli w §5, ale **bez** „Zakupy → Historia zakupów” i bez pytań do trenera AI w „Treści użytkownika” (zostają zgłoszenia błędów); w „Fitness” zamiast „wyniki analiz, treningi, plan” wpisz „wyniki analiz” |
| Notatki dla recenzenta | usuń zdania o subskrypcji i trenerze AI |

Gdy wrócą płatności i trener: zwykły build bez `VITE_EDITION`, a w App Store Connect dodaj subskrypcję i uzupełnij etykietę.

## 3. Build

Na Macu z Xcode 16+ i CocoaPods:

```bash
npm ci
# PIERWSZE WYDANIE: wersja darmowa (sama analiza, bez płatności, trenera AI, planu, trybu treningu i Stravy):
VITE_EDITION=free VITE_API_URL=https://pion.<konto>.workers.dev npm run cap:sync:free
# TestFlight w czasie zamkniętej bety (ekran kodu zaproszenia, API workera):
VITE_BETA=1 VITE_API_URL=https://pion.<konto>.workers.dev VITE_RC_IOS_KEY=appl_xxx npm run build
# wersja publiczna (po wyłączeniu bramki BETA w workerze): bez VITE_BETA
npx cap sync ios
npx cap open ios
```

Ikony: `npx @capacitor/assets generate --ios` z obrazka 1024 × 1024 bez przezroczystości (App Store odrzuca ikonę z kanałem alfa).

## 4. Xcode (raz)

1. Target **App** → Signing & Capabilities: Team, „Automatically manage signing”, dodaj **In-App Purchase** i **Sign In with Apple**.
2. Przeciągnij `App/PrivacyInfo.xcprivacy`, `App/en.lproj` i `App/pl.lproj` do grupy App (zaznacz target App). Project → Info → Localizations: dodaj Polish.
3. Product → Archive → Distribute App → App Store Connect → Upload. Kolejne buildy: zwiększ `CURRENT_PROJECT_VERSION`.

## 5. App Store Connect

1. Aplikacje → „+” → Nowa aplikacja: platforma iOS, nazwa **Pion: technika ćwiczeń**, język główny polski, Bundle ID `app.pion.technika`, SKU `pion-ios`.
2. Subskrypcje: grupa „Pion Pro”, produkt `pion_pro_monthly`, 1 miesiąc, 29,99 zł, oferta wprowadzająca 1 tydzień za darmo; opis PL i EN; zrzut paywalla do recenzji. RevenueCat: jak w `docs/SKLEPY.md` §3.
3. **Etykieta prywatności** (App Privacy). Śledzenie: nie. Wszystkie poniższe: powiązane z użytkownikiem, cel „Funkcjonalność aplikacji”:

   | Kategoria Apple | Co | Kiedy |
   |---|---|---|
   | Dane kontaktowe → Adres e-mail | logowanie | po zalogowaniu |
   | Dane kontaktowe → Imię i nazwisko | jeśli przekaże je Apple/Google/Facebook | po zalogowaniu |
   | Identyfikatory → Identyfikator użytkownika | konto | po zalogowaniu |
   | Zdrowie i fitness → Fitness | wyniki analiz, treningi, plan | po zalogowaniu (synchronizacja historii) |
   | Zdrowie i fitness → Zdrowie | wzrost, masa ciała, schorzenia zaznaczone w planie | po zalogowaniu (synchronizacja) |
   | Treści użytkownika → Inne treści | pytania do trenera AI (przechodzą przez serwer do Anthropic, nie są zapisywane), zgłoszenia błędów | gdy użytkownik wyśle |
   | Zakupy → Historia zakupów | subskrypcja (RevenueCat) | przy zakupie |

   Nagrania wideo: nie są zbierane (zostają na telefonie). Wyjątek to beta: tester może sam wysłać nagranie; w wersji publicznej (bez `VITE_BETA`) ta funkcja jest wyłączona. Jeśli zostawisz ją w wersji publicznej, dodaj „Zdjęcia lub filmy” i „Inne dane diagnostyczne”.
4. **Wiek**: kwestionariusz odpowiada „nie” na treści dla dorosłych; aplikacja ma czat z AI na temat treningu, z ograniczeniem tematu w instrukcji systemowej; zaznacz to zgodnie z pytaniami o treści generowane przez użytkowników lub AI, jeśli kwestionariusz o to pyta.
5. URL polityki prywatności: `https://<domena>/prywatnosc.html` (EN: `/en/privacy.html`); URL wsparcia: strona z adresem e-mail.
6. Kategoria: Zdrowie i fitness (dodatkowa: Sport).

## 6. Wpis w sklepie

Limity Apple: nazwa i podtytuł do 30 znaków, słowa kluczowe do 100 znaków.

### Polski

- **Nazwa**: Pion: technika ćwiczeń
- **Podtytuł**: Ocena techniki z kamery
- **Tekst promocyjny**: Nagraj serię telefonem: Pion liczy powtórzenia, ocenia technikę 0–100 i mówi, co poprawić. Teraz z trenerem AI.
- **Słowa kluczowe**: przysiad,martwy ciąg,technika,siłownia,trening,wyciskanie,podciąganie,forma,trener,plan
- **Opis**:

  Nagraj serię telefonem, a Pion oceni technikę każdego powtórzenia.

  Pion śledzi 33 punkty ciała w każdej klatce, liczy powtórzenia i mierzy kąty w stawach, głębokość i tempo. Linie na nagraniu zmieniają kolor: zielony to dobra pozycja, pomarańczowy uwaga, czerwony błąd. Dostajesz ocenę 0–100, listę rzeczy do poprawy z konkretnymi wskazówkami i kadr każdego powtórzenia.

  12 ćwiczeń: przysiad, przysiad przedni, martwy ciąg, martwy ciąg rumuński, hip thrust, wykrok, przysiad bułgarski, wyciskanie leżąc, pompka, wyciskanie nad głowę, wiosłowanie sztangą, podciąganie.

  Tryb treningu: wybierasz ciężar, nagrywasz serię, potwierdzasz liczbę powtórzeń, a Pion odlicza przerwę i prowadzi do kolejnej serii.

  Trener AI: zapytaj, co poprawić w ostatnim przysiadzie albo jaki ciężar wziąć jutro. Odpowiada na podstawie Twoich analiz, planu i treningów.

  Plan treningowy na 4 tygodnie z ciężarami liczonymi z Twoich nagrań, prędkość sztangi (m/s), moc i spadek prędkości jako miara zmęczenia, raport PDF, Strava.

  Prywatność: analiza ruchu działa na telefonie, nagrania go nie opuszczają. Konto jest po to, żeby historia nie zginęła przy zmianie telefonu.

  Pion Pro: 29,99 zł miesięcznie, 7 dni za darmo. Subskrypcja odnawia się automatycznie; anulujesz ją w ustawieniach konta Apple najpóźniej 24 godziny przed końcem okresu. Regulamin: <URL>/regulamin.html. Prywatność: <URL>/prywatnosc.html.

  Pion to narzędzie treningowe, nie wyrób medyczny.

- **Co nowego (1.0)**: Pierwsza wersja.

### English

- **Name**: Pion: exercise technique
- **Subtitle**: Form scores from your camera
- **Promotional text**: Film a set on your phone: Pion counts reps, scores your technique 0–100 and tells you what to fix. Now with an AI coach.
- **Keywords**: squat,deadlift,form,technique,gym,workout,bench press,pull-up,coach,lifting
- **Description**:

  Film a set on your phone and Pion scores the technique of every rep.

  Pion tracks 33 body points in every frame, counts reps and measures joint angles, depth and tempo. The lines on the video change colour: green is a good position, orange a warning, red a fault. You get a 0–100 score, a list of what to fix with specific cues, and a still of every rep.

  12 exercises: back squat, front squat, deadlift, Romanian deadlift, hip thrust, lunge, Bulgarian split squat, bench press, push-up, overhead press, barbell row, pull-up.

  Workout mode: pick the load, film the set, confirm the reps, and Pion counts down your rest and takes you to the next set.

  AI coach: ask what to fix in your last squat or what load to use tomorrow. It answers from your own analyses, plan and workouts.

  A 4-week training plan with loads worked out from your videos, bar speed (m/s), power and velocity loss as a fatigue measure, PDF reports, Strava.

  Privacy: movement analysis runs on your phone, and videos never leave it. The account exists so your history survives a change of phone.

  Pion Pro: PLN 29.99 a month, 7 days free. The subscription renews automatically; cancel it in your Apple account settings at least 24 hours before the period ends. Terms: <URL>/en/terms.html. Privacy: <URL>/en/privacy.html.

  Pion is a training tool, not a medical device.

### Zrzuty ekranu

Wymagany rozmiar iPhone 6,9" (1320 × 2868 px, pionowo), 3–10 sztuk. Kolejność: raport z kolorowym szkieletem na nagraniu i wynikiem, „Co poprawić”, tryb treningu (przerwa), trener AI z odpowiedzią o analizie, plan na 4 tygodnie, prędkość w kolejnych powtórzeniach. Na zrzutach tylko nagrania osób, które się na to zgodziły (najlepiej Twoje); przykładowa analiza z aplikacji się nadaje.

## 7. Notatki dla recenzenta (App Review Information, po angielsku)

```
Sign-in: open History (tab bar) or the AI coach, type <REVIEW_EMAIL> under
"or with a code by e-mail", tap "Send code", then enter <REVIEW_CODE> and tap "Sign in"
(no e-mail is sent to this address; the code is fixed for review).
Sign in with Apple, Google and Facebook are also available.

[Only while the closed beta gate is on:] On first launch the app asks for an invite code: <CODE>.

How to test: Home → any exercise (e.g. Squat) → "Upload a video" (a squat filmed from the side) or "Live camera".
The analysis runs on the device (MediaPipe pose model); no video is uploaded.
A sample analysis is preloaded in History if you have no video at hand.

AI coach: Home → "AI coach". Before the first question the app asks for explicit consent to send
the question and a summary of the user's training data to Anthropic (Claude). Answers are limited
to training topics and include a medical disclaimer. Consent can be withdrawn in Account → Privacy.

Account deletion: Account → "Delete account".
Subscription: Pion Pro (auto-renewable, monthly, 1-week free trial), testable in Sandbox.
```

## 8. Przed wysłaniem do recenzji

- [ ] Wszystkie sekrety z §2 ustawione; logowanie e-mailem, Apple i Google sprawdzone na telefonie z TestFlight.
- [ ] Facebook w trybie „Live” albo przycisk Facebooka ukryty (brak sekretów = brak przycisku).
- [ ] Bramka bety: albo podajesz recenzentowi kod, albo przed publikacją ustawiasz `BETA = "0"` i usuwasz `BETA_CODES` (wtedy też build bez `VITE_BETA`).
- [ ] Zakup i „Przywróć zakup” w Sandbox.
- [ ] Trener AI odpowiada (klucz Anthropic, limit wydatków ustawiony).
- [ ] Polityka prywatności i regulamin opublikowane pod adresami z §5; dane sprzedawcy (`VITE_OPERATOR_*`) uzupełnione.
- [ ] Usuń `REVIEW_EMAIL` i `REVIEW_CODE` po zatwierdzeniu (albo zostaw na kolejne recenzje, ale zmień kod).

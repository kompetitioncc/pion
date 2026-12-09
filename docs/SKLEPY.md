# Pion: wydanie i subskrypcja

Jeden plan płatny: **Pion Pro, 29,99 zł miesięcznie, 7 dni za darmo**. Ta sama aplikacja (React + Capacitor) działa w przeglądarce, na iPhonie i na Androidzie. W aplikacjach mobilnych subskrypcję sprzedaje sklep (Apple i Google tego wymagają dla treści cyfrowych), w przeglądarce Stripe.

| Kanał | Płatność | Kod |
|---|---|---|
| Web | Stripe Checkout + portal klienta | `server/worker.ts`, `src/billing/billing.ts` (`stripe`) |
| iOS | App Store, przez RevenueCat | `src/billing/billing.ts` (`native`) |
| Android | Google Play Billing, przez RevenueCat | jw. |

Plan darmowy: przysiad i pompka, 3 analizy na tydzień, szkielet, kąty i wzorzec, wideo z liniami, 1. tydzień planu, Strava, 5 ostatnich analiz w historii. Pro: wszystkie 6 ćwiczeń, bez limitu, prędkość, moc, tor ruchu, strefy prędkości, spadek prędkości, szacowane maksimum, pełny plan na 4 tygodnie, raport PDF, pełna historia.

## 1. Przed startem

- [ ] Sprawdź dostępność nazwy „Pion” w EUIPO i w obu sklepach; zarejestruj domenę (w kodzie: `pion.app`, zmień w `src/ui/screens/Account.tsx`, stała `LEGAL`).
- [ ] Dane sprzedawcy w `.env` (`VITE_OPERATOR_NAME`, `VITE_OPERATOR_ADDRESS`, `VITE_OPERATOR_NIP`, `VITE_OPERATOR_EMAIL`). Regulamin i polityka prywatności (`src/legal/docs.ts`) są wbudowane w aplikację (`#regulamin`, `#prywatnosc`) i w stronę (`regulamin.html`, `prywatnosc.html`). Bez tych danych dokumenty mają dopisek „wersja podglądowa”, a build produkcyjny z włączonymi płatnościami kończy się błędem.
- [ ] Prawnik: sprawdź oba dokumenty, w szczególności odstąpienie od umowy dla treści cyfrowych (zgoda na natychmiastowe wykonanie), reklamacje, automatyczne odnowienie, listę odbiorców danych (Stripe, Resend, RevenueCat, Strava, Cloudflare) i zapis, że aplikacja nie jest wyrobem medycznym. Po zmianie podbij `LEGAL_VERSION`.
- [ ] Strona sprzedażowa: `npm run build:site`, wgraj `dist-site/` (np. Cloudflare Pages). Linki do sklepów pojawią się po ustawieniu `SITE_APPSTORE_URL` i `SITE_PLAY_URL`. Zrzuty pochodzą z przykładowej analizy (`npm run site:shots`); nagrania prawdziwych osób tylko za ich pisemną zgodą.
- [ ] Ikony i ekrany startowe: `npx @capacitor/assets generate` z `public/icon-512.png` (1024 px do App Store).

## 2. Web (Stripe)

1. Stripe → Produkty: „Pion Pro”, cena cykliczna 29,99 PLN / miesiąc. Zapisz `price_…`.
2. Stripe → Ustawienia → Portal klienta: włącz anulowanie i zmianę metody płatności.
3. Worker:
   ```bash
   cd server
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put LICENSE_SECRET     # losowe 32+ znaki
   npx wrangler secret put RESEND_API_KEY     # opcjonalnie: przywracanie zakupu e-mailem
   # w wrangler.toml: STRIPE_PRICE_ID, APP_ORIGINS (adres aplikacji), MAIL_FROM
   npx wrangler deploy
   ```
4. Build aplikacji z `VITE_API_URL=https://pion-api.<konto>.workers.dev` i wdrożenie `dist/` na dowolny hosting statyczny (Cloudflare Pages, Netlify). Wymagany HTTPS (kamera).

API nie ma bazy danych: źródłem prawdy jest Stripe, aplikacja trzyma podpisany token z identyfikatorem klienta. Testy: `tests/worker.test.ts`.

## 2a. Strava (opcjonalnie)

1. https://www.strava.com/settings/api → nowa aplikacja. **Authorization Callback Domain**: domena workera (np. `pion-api.<konto>.workers.dev`, bez `https://`).
2. Worker:
   ```bash
   npx wrangler secret put STRAVA_CLIENT_SECRET
   # w wrangler.toml: STRAVA_CLIENT_ID, APP_SCHEME (app.pion.technika, jak w Info.plist i AndroidManifest)
   npx wrangler deploy
   ```
3. Zakresy: `activity:read_all` (import cardio) i `activity:write` (wysyłanie treningu). Tokeny Stravy są szyfrowane AES-GCM w workerze i trzymane po stronie aplikacji; worker nie ma bazy.
4. **Limit**: nowa aplikacja w Stravie obsługuje tylko 1 sportowca (Ciebie). Przed startem złóż wniosek o zwiększenie limitu (formularz w ustawieniach API Stravy), z opisem, zrzutami ekranu i linkiem do polityki prywatności. Do czasu akceptacji panel Stravy w aplikacji zadziała tylko na koncie autora.
5. Wytyczne marki Stravy: przycisk „Connect with Strava” i „Powered by Strava” przy danych z importu (do dopięcia przed wnioskiem).

Panel Stravy pokazuje się, gdy aplikacja ma `VITE_API_URL`; bez `STRAVA_CLIENT_ID` w workerze połączenie zwróci błąd.

## 3. iPhone (App Store)

> Aktualna, szczegółowa ścieżka (konta, logowanie, trener AI, etykieta prywatności, wpis PL/EN, notatki dla recenzenta): **`docs/APPSTORE.md`**. Poniżej skrót.

1. App Store Connect: umowa „Paid Apps”, dane bankowe i podatkowe.
2. Nowa aplikacja, Bundle ID `app.pion.technika` (jak w `capacitor.config.ts`).
3. Subskrypcje → grupa „Pion Pro” → produkt `pion_pro_monthly`, 1 miesiąc, cena 29,99 zł, oferta wprowadzająca: darmowy tydzień. Lokalizacja PL i zrzut ekranu paywalla do recenzji.
4. RevenueCat: projekt, aplikacja iOS (klucz In-App Purchase z App Store Connect), uprawnienie `pro`, oferta `default` z pakietem miesięcznym → `pion_pro_monthly`. Klucz publiczny SDK do `VITE_RC_IOS_KEY`.
5. Xcode (`npx cap open ios`): zespół podpisujący, capability „In-App Purchase”, dodaj `App/PrivacyInfo.xcprivacy` do targetu (plik już jest w katalogu). Opisy uprawnień kamery, mikrofonu i galerii są w `Info.plist`.
6. Etykieta prywatności: tabela w `docs/APPSTORE.md` §5 (konto, synchronizowana historia, pytania do trenera AI, zakupy).
7. Test w Sandbox, potem TestFlight, potem recenzja.

## 4. Android (Google Play)

1. Play Console: konto płatności sprzedawcy, nowa aplikacja `app.pion.technika`.
2. Produkty → Subskrypcje: `pion_pro`, abonament podstawowy `monthly` (odnawiany co miesiąc, 29,99 PLN), oferta: 7 dni bezpłatnego okresu próbnego.
3. RevenueCat: aplikacja Android z kluczem konta usługi Google; ten sam `pro` i `default`. Klucz SDK do `VITE_RC_ANDROID_KEY`.
4. Android Studio (`npx cap open android`): podpis wydania, `targetSdk` zgodny z bieżącym wymaganiem Play. Uprawnienie `CAMERA` jest w manifeście, `BILLING` dodaje SDK RevenueCat.
5. Formularz „Bezpieczeństwo danych”: brak zbieranych danych poza zakupami (RevenueCat). Ścieżka testów wewnętrznych z testerami licencji.

## 5. Wpisy w sklepach (PL)

> Wersja aktualna (12 ćwiczeń, tryb treningu, trener AI, konto) jest w `docs/APPSTORE.md` §6; poniższy tekst to pierwsza wersja, do Google Play dostosuj tamten.

- **Nazwa**: Pion: technika ćwiczeń
- **Podtytuł (iOS)**: Trener techniki z kamery
- **Krótki opis (Google)**: Nagraj serię telefonem i sprawdź technikę każdego powtórzenia.
- **Słowa kluczowe (iOS)**: przysiad,martwy ciąg,technika,siłownia,trening,pompki,wyciskanie,analiza ruchu,forma
- **Kategoria**: Zdrowie i fitness. Wiek: 4+.
- **Opis**:

  Nagraj serię telefonem, a Pion sprawdzi technikę każdego powtórzenia.

  Pion rozpoznaje 33 punkty ciała w każdej klatce, liczy powtórzenia, mierzy kąty w stawach i tempo. Segmenty ciała zmieniają kolor: zielony to dobra pozycja, pomarańczowy uwaga, czerwony błąd. Niebieski wzorzec pokazuje, gdzie powinno być Twoje ciało w tej samej fazie ruchu.

  Ćwiczenia: przysiad, martwy ciąg rumuński, pompka, wyciskanie nad głowę, wykrok.

  Dla każdej serii dostajesz ocenę 0–100, listę rzeczy do poprawy z konkretnymi wskazówkami, tempo każdej fazy, a w Pion Pro także prędkość (m/s), moc (W), tor ruchu w centymetrach, spadek prędkości jako miarę zmęczenia i raport PDF.

  Prywatność: analiza działa w całości na telefonie. Nagrania nigdzie nie trafiają i nie są zapisywane.

  Pion Pro: 29,99 zł miesięcznie, 7 dni za darmo. Subskrypcja odnawia się automatycznie, możesz ją anulować w ustawieniach konta sklepu najpóźniej 24 godziny przed końcem okresu.

  Pion to narzędzie treningowe, nie wyrób medyczny.

- **Zrzuty ekranu**: raport z nagraniem i kolorowym szkieletem, ekran „Co poprawić”, prędkość w kolejnych powtórzeniach, wybór ćwiczenia z rysunkami.

## 6. Lista kontrolna recenzji

- [ ] Paywall pokazuje cenę, okres, informację o odnawianiu i linki do regulaminu i prywatności (jest w `Paywall`).
- [ ] „Przywróć zakup” działa (jest).
- [ ] W aplikacjach mobilnych brak odnośników do płatności na stronie (kod używa tylko RevenueCat na platformach natywnych).
- [ ] Usunięcie danych z poziomu aplikacji (Konto → Usuń wszystkie dane) i usunięcie konta (Konto → Usuń konto), wymagane przez wytyczną 5.1.1(v).
- [ ] Zastrzeżenie zdrowotne w raporcie i w opisie.
- [ ] Konto demo dla recenzenta: sekrety `REVIEW_EMAIL` i `REVIEW_CODE`, treść notatki w `docs/APPSTORE.md` §7. Funkcje Pro w Sandbox.

# Pion

Analiza techniki ćwiczeń siłowych z nagrania telefonem. Użytkownik wybiera ćwiczenie, nagrywa serię (albo włącza kamerę na żywo), a Pion:

- wykrywa 33 punkty ciała w każdej klatce (MediaPipe Pose Landmarker, **w całości na urządzeniu**),
- liczy powtórzenia i mierzy tempo każdej fazy (dół, pauza, góra),
- ocenia technikę regułami biomechanicznymi i koloruje segmenty ciała na zielono, pomarańczowo lub czerwono,
- rysuje **wzorzec**: proporcje ciała użytkownika ustawione w poprawnej pozycji dla tej samej fazy ruchu,
- przelicza piksele na centymetry ze wzrostu i podaje zakres ruchu, średnią prędkość koncentryczną (m/s), moc (W) i spadek prędkości w serii jako miarę zmęczenia,
- dzieli nagranie na serie, przypisuje powtórzenia do stref prędkości i szacuje maksimum (1RM) z prędkości sztangi,
- układa 4-tygodniowy plan (cel, dni w tygodniu, doświadczenie) z ciężarami liczonymi z tych szacunków, prowadzi dziennik treningów,
- rysuje linie na prawdziwym nagraniu (także w trakcie analizy) i zapisuje wideo z liniami do udostępnienia (MP4, H.264),
- wysyła trening siłowy do Stravy i pobiera z niej cardio do dziennika,
- tworzy raport PDF z tabelą powtórzeń, wykresem przebiegu ruchu i kadrem z najniższego punktu każdego powtórzenia.

Nagranie nigdy nie opuszcza urządzenia. Jeśli użytkownik ma włączone „Zachowaj nagrania”, ostatnie 30 filmów zostaje w IndexedDB, żeby można było obejrzeć je z liniami w historii. Do Stravy idzie tylko opis treningu (ćwiczenie, serie, powtórzenia, ciężar, prędkość), bez wideo.

Jeśli model nie widzi wyraźnie nóg (np. talerz zasłania kolana przy martwym ciągu filmowanym idealnie z boku), raport mówi wprost, że nagrania nie da się ocenić, i podpowiada, jak ustawić kamerę, zamiast pokazywać przypadkowe liczby.

## Ćwiczenia

| Ćwiczenie | Ujęcie | Co oceniamy |
|---|---|---|
| Przysiad | z boku, z przodu | głębokość (kąt uda do poziomu), tułów względem piszczeli, pięty, koślawienie kolan, przesunięcie bioder, tempo |
| Martwy ciąg | z boku, pod kątem 30–45° | tor sztangi przy nogach, biodra nie uciekają przed sztangą, pełny wyprost, przeprost w górze, głowa, tempo opuszczania |
| Martwy ciąg rumuński | z boku | zakres zawiasu, ugięcie kolan (zawias a przysiad), ciężar przy nogach, głowa, wyprost bioder, tempo |
| Pompka | z boku | głębokość, linia ciała (opadanie lub unoszenie bioder), wyprost, tempo |
| Wyciskanie nad głowę | z przodu, z boku | wyprost łokci, symetria rąk, przedramiona w pionie, wariant dolnej pozycji (bez karania), odchylenie tułowia, tor nad środkiem stopy, pomoc nóg, tempo opuszczania |
| Wykrok | z boku, z przodu | głębokość, tułów, kolano nad stopą, tempo |

Progi są w `src/engine/exercises.ts`, każda reguła ma wartość, ocenę i konkretną wskazówkę po polsku.

## Uruchomienie

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testy silnika (syntetyczne sylwetki) i API płatności
npm run build      # dist/
npm run build:site # dist-site/: strona sprzedażowa, regulamin, polityka prywatności + aplikacja w app/
npm run site:shots # zrzuty do site/img z przykładowej analizy (wymaga `npm run preview`)
```

Bez `VITE_API_URL` płatności działają w trybie podglądu: przycisk „Wypróbuj 7 dni” włącza Pro lokalnie. Zobacz `.env.example`.

## Struktura

```
src/engine/      analiza ruchu: geometria, filtr One Euro, licznik powtórzeń, reguły, prędkość i moc, strefy i 1RM (vbt.ts) (czysty TypeScript, testowany)
src/pose/        MediaPipe na urządzeniu; odczyt klatek przez WebCodecs (frames.ts) z pomijaniem klatek bez ruchu
src/plan/        generator planu treningowego
src/integrations/ Strava (OAuth przez worker, wysyłanie treningu, import cardio)
src/ui/          ekrany (React), nakładka na wideo, rysunki ćwiczeń
src/report/      raport PDF (jsPDF z osadzonym fontem Barlow), eksport wideo z liniami (WebCodecs + mp4-muxer)
src/billing/     subskrypcja: Stripe (web), App Store i Google Play przez RevenueCat (aplikacje)
src/store/       IndexedDB (historia), localStorage (ustawienia)
server/          Cloudflare Worker: Stripe Checkout, licencja, portal klienta, przywracanie zakupu, Strava OAuth
ios/, android/   projekty Capacitor
src/legal/       regulamin i polityka prywatności (jeden tekst dla aplikacji i strony)
scripts/, site/  generator strony sprzedażowej (z tych samych danych co aplikacja) i jej CSS
e2e/             testy w przeglądarce na prawdziwych nagraniach (Playwright)
public/models    modele MediaPipe (lite: kamera na żywo, full: analiza nagrań)
```

## Jak liczymy

- **Powtórzenie**: sygnał główny ćwiczenia (np. wysokość bioder dla przysiadu, kąt biodra dla RDL) zamieniany na postęp 0→1 między pozycją startową a punktem zwrotnym. Histereza wejścia i wyjścia plus wykrywanie bezruchu wyznaczają start, pauzę i koniec. Ruch poniżej progu zakresu liczy się jako niepełne powtórzenie.
- **Ujęcie** (bok, przód, skos) z proporcji szerokości barków do długości tułowia; strona bliżej kamery z widoczności punktów.
- **Skala**: odległość biodro–kostka to ok. 0,47 wzrostu, więc cm/px = 0,47 × wzrost / długość nogi w px. Długość nogi to mediana z klatek stania w obrębie serii (`setLegLen`), a analiza robi drugi, szybki przebieg z tą wartością: dojście do sztangi bliżej kamery nie zmienia skali ani progów.
- **Prędkość**: średnia prędkość fazy koncentrycznej. Czas fazy liczymy z interpolowanych przejść przez 10% i 90% zakresu, rozciągniętych na całą fazę modelem krzywej S (`concentric()` w analyzer.ts), więc wynik nie zależy od liczby klatek: przy 15, 24 i 30 kl./s różnica mieści się w 3% (testy), na prawdziwych nagraniach 1–4%. **Moc** = (obciążenie + udział masy ciała) × g × prędkość. **Spadek prędkości** = (najszybsze z pierwszych dwóch − ostatnie) / najszybsze.
- **Wzorzec**: łańcuch stawów z długościami segmentów użytkownika i kątami docelowymi (`GHOST_KEYS`) interpolowanymi po postępie ruchu; w zawiasach ręce ze sztangą ustawiane nad śródstopiem. `tests/pattern.test.ts` sprawdza, że sylwetka idąca dokładnie po wzorcu (także z szumem punktów) przechodzi wszystkie reguły swojego ćwiczenia.
- **Strefy i 1RM**: dla każdego boju minimalna prędkość przy maksimum (MVT, np. przysiad 0,30 m/s, martwy ciąg 0,15 m/s) i typowe nachylenie profilu obciążenie–prędkość. Przy 2+ nagraniach z ciężarami różniącymi się o 10% liczymy regresję i 1RM z przecięcia z MVT; z jednej serii szacunek jest grubszy i aplikacja to mówi.
- **Serie**: przerwa dłuższa niż 25 s między powtórzeniami zaczyna nową serię.
- **Przycinanie**: nagrania dłuższe niż 12 s otwierają ekran „Zaznacz serię” z paskiem miniatur; model ogląda tylko zaznaczony fragment (WebCodecs zaczyna dekodowanie od klatki kluczowej przed początkiem i kończy na końcu fragmentu). Przysiad 51 s przycięty do 30 s: 88 s → 49 s analizy, te same powtórzenia, prędkość i zakres. Eksport wideo obejmuje tylko analizowany fragment.
- **Szybkość analizy**: klatki dekodowane przez WebCodecs (bez przewijania wideo), próbkowanie 15 kl./s (12 dla nagrań ponad 2 min); pomiar na czterech nagraniach względem 30 kl./s: te same powtórzenia i werdykty, prędkość w granicach 4%, czas krótszy o 25–40%. Model „lite” był szybszy o 30–40%, ale zmieniał werdykty, więc zostaje „full”. Pokrętła do testów: `?fps=`, `?model=lite`, `?skip=0`, a klatki prawie identyczne z poprzednią (porównanie miniatur 24 px) są pomijane i interpolowane. Na nagraniu 50 s: 257 s → 118 s → 88 s w przeglądarce bez GPU; z GPU (telefon, laptop) detekcja jest kilka razy szybsza.
- **Wiarygodność**: rozrzut długości uda i goleni między klatkami oraz widoczność biodra, kolana i kostki. Gdy model gubi nogi, nie liczymy powtórzeń. Reguła pięt wymaga, by kostka unosiła się razem z piętą, i błędu w co najmniej dwóch powtórzeniach: pojedyncze skoki punktów stóp to szum.

Ograniczenia, o których aplikacja mówi użytkownikowi: obraz jest 2D, więc wartości w cm, m/s i W to szacunki; reguły zależne od ujęcia nie są oceniane z niewłaściwej strony.

## Wydanie: web, iPhone, Android

Szczegóły: [docs/SKLEPY.md](docs/SKLEPY.md) (konfiguracja subskrypcji, wpisy do sklepów, lista kontrolna recenzji).

```bash
npm run cap:sync          # build + kopiowanie do ios/ i android/
npx cap open ios          # Xcode (macOS)
npx cap open android      # Android Studio
```

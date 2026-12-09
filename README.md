# Pion

Analiza techniki ćwiczeń siłowych z nagrania telefonem. Użytkownik wybiera ćwiczenie, nagrywa serię (albo włącza kamerę na żywo), a Pion:

- wykrywa 33 punkty ciała w każdej klatce (MediaPipe Pose Landmarker, **w całości na urządzeniu**),
- liczy powtórzenia i mierzy tempo każdej fazy (dół, pauza, góra),
- ocenia technikę regułami biomechanicznymi i koloruje segmenty ciała na zielono, pomarańczowo lub czerwono,
- rysuje **wzorzec**: proporcje ciała użytkownika ustawione w poprawnej pozycji dla tej samej fazy ruchu,
- przelicza piksele na centymetry ze wzrostu i podaje zakres ruchu, średnią prędkość koncentryczną (m/s), moc (W) i spadek prędkości w serii jako miarę zmęczenia,
- tworzy raport PDF z tabelą powtórzeń, wykresem przebiegu ruchu i kadrem z najniższego punktu każdego powtórzenia.

Nagranie nie jest wysyłane ani zapisywane. W historii (IndexedDB) zostaje szkielet ruchu, wyniki i po jednym kadrze na powtórzenie.

## Ćwiczenia

| Ćwiczenie | Ujęcie | Co oceniamy |
|---|---|---|
| Przysiad | z boku, z przodu | głębokość (kąt uda do poziomu), tułów względem piszczeli, pięty, koślawienie kolan, przesunięcie bioder, tempo |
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
```

Bez `VITE_API_URL` płatności działają w trybie podglądu: przycisk „Wypróbuj 7 dni” włącza Pro lokalnie. Zobacz `.env.example`.

## Struktura

```
src/engine/      analiza ruchu: geometria, filtr One Euro, licznik powtórzeń, reguły, prędkość i moc (czysty TypeScript, testowany)
src/pose/        MediaPipe na urządzeniu, analiza wideo klatka po klatce
src/ui/          ekrany (React), nakładka na wideo, rysunki ćwiczeń
src/report/      raport PDF (jsPDF z osadzonym fontem Barlow)
src/billing/     subskrypcja: Stripe (web), App Store i Google Play przez RevenueCat (aplikacje)
src/store/       IndexedDB (historia), localStorage (ustawienia)
server/          Cloudflare Worker: Stripe Checkout, licencja, portal klienta, przywracanie zakupu
ios/, android/   projekty Capacitor
e2e/             testy w przeglądarce na prawdziwych nagraniach (Playwright)
public/models    modele MediaPipe (lite: kamera na żywo, full: analiza nagrań)
```

## Jak liczymy

- **Powtórzenie**: sygnał główny ćwiczenia (np. wysokość bioder dla przysiadu, kąt biodra dla RDL) zamieniany na postęp 0→1 między pozycją startową a punktem zwrotnym. Histereza wejścia i wyjścia plus wykrywanie bezruchu wyznaczają start, pauzę i koniec. Ruch poniżej progu zakresu liczy się jako niepełne powtórzenie.
- **Ujęcie** (bok, przód, skos) z proporcji szerokości barków do długości tułowia; strona bliżej kamery z widoczności punktów.
- **Skala**: odległość biodro–kostka to ok. 0,47 wzrostu, więc cm/px = 0,47 × wzrost / max(biodro–kostka w px).
- **Prędkość**: zakres ruchu punktu obciążenia w fazie koncentrycznej / czas tej fazy. **Moc** = (obciążenie + udział masy ciała) × g × prędkość. **Spadek prędkości** = (najszybsze z pierwszych dwóch − ostatnie) / najszybsze.
- **Wzorzec**: łańcuch stawów z długościami segmentów użytkownika i kątami docelowymi interpolowanymi po postępie ruchu.

Ograniczenia, o których aplikacja mówi użytkownikowi: obraz jest 2D, więc wartości w cm, m/s i W to szacunki; reguły zależne od ujęcia nie są oceniane z niewłaściwej strony.

## Wydanie: web, iPhone, Android

Szczegóły: [docs/SKLEPY.md](docs/SKLEPY.md) (konfiguracja subskrypcji, wpisy do sklepów, lista kontrolna recenzji).

```bash
npm run cap:sync          # build + kopiowanie do ios/ i android/
npx cap open ios          # Xcode (macOS)
npx cap open android      # Android Studio
```

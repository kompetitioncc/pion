// Terms and privacy policy. One source for the in-app screens and the sales site.
// Seller details come from the build environment (VITE_OPERATOR_*); a production build with payments
// refuses to run without them (see vite.config.ts), so no placeholder can reach a paying customer.
// Have a lawyer read both texts before launch; docs/SKLEPY.md lists what to check.

import { tt, ttf, LOCALE } from '../i18n';
export const LEGAL_VERSION = new Date(2026, 11, 9).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
/** Author and owner of the rights to Pion. */
export const AUTHOR = tt('Jakub Obitko');
export const COPYRIGHT = ttf('© 2026 {0}. Wszelkie prawa zastrzeżone.', AUTHOR);

export interface Operator {
  name: string;
  address: string;
  nip: string;
  email: string;
}

const env = (k: string): string => ((import.meta as { env?: Record<string, string> }).env?.[k] ?? '').trim();

export function operator(): Operator | null {
  const o = { name: env('VITE_OPERATOR_NAME'), address: env('VITE_OPERATOR_ADDRESS'), nip: env('VITE_OPERATOR_NIP'), email: env('VITE_OPERATOR_EMAIL') };
  return o.name && o.address && o.email ? o : null;
}

export interface Section {
  h: string;
  p: string[];
}
export interface LegalDoc {
  title: string;
  lede: string;
  sections: Section[];
}

function who(o: Operator | null): string {
  if (!o) return tt('Wersja podglądowa: Pion nie jest jeszcze sprzedawany. Przed uruchomieniem sprzedaży w tym miejscu pojawią się nazwa, adres, NIP i e-mail sprzedawcy.');
  return `${o.name}, ${o.address}${o.nip ? `, NIP ${o.nip}` : ''}, e-mail: ${o.email}.`;
}
const mail = (o: Operator | null) => (o ? o.email : tt('adres e-mail sprzedawcy podany wyżej'));

export function terms(o: Operator | null = operator()): LegalDoc {
  return {
    title: tt('Regulamin'),
    lede: ttf('Zasady korzystania z aplikacji Pion w przeglądarce, na iPhonie i na Androidzie. Obowiązuje od {0}.', LEGAL_VERSION),
    sections: [
      {
        h: tt('1. Kto świadczy usługę'),
        p: [
          ttf('Aplikację Pion udostępnia: {0} W regulaminie nazywamy tę osobę „sprzedawcą”, a osobę korzystającą z aplikacji „użytkownikiem”.', who(o)),
          ttf('Kontakt w każdej sprawie, także reklamacje i odstąpienie od umowy: {0}.', mail(o)),
        ],
      },
      {
        h: tt('2. Co robi aplikacja'),
        p: [
          tt('Pion analizuje nagranie ćwiczenia siłowego: wykrywa punkty ciała w każdej klatce, liczy powtórzenia, mierzy kąty w stawach i tempo, porównuje ruch z wzorcem i ocenia technikę według reguł opisanych w aplikacji. Z wzrostu podanego przez użytkownika szacuje odległości, prędkość i moc, a z prędkości sztangi szacowane maksimum i ciężary w planie treningowym.'),
          tt('Wszystkie te wartości pochodzą z obrazu 2D z jednej kamery i są szacunkami. Ich dokładność zależy od ustawienia kamery, światła i tego, czy sylwetka jest w całości widoczna. Gdy model nie widzi ciała wystarczająco dobrze, aplikacja informuje o tym zamiast podawać wynik.'),
          tt('Pion jest narzędziem treningowym. Nie jest wyrobem medycznym, nie stawia diagnoz i nie zastępuje trenera ani fizjoterapeuty. Ćwiczysz na własną odpowiedzialność; przy bólu przerwij ćwiczenie i skonsultuj się ze specjalistą.'),
        ],
      },
      {
        h: tt('3. Wymagania techniczne'),
        p: [
          tt('iPhone z iOS 13 lub nowszym, telefon z Androidem 5.1 lub nowszym albo aktualna przeglądarka (Safari, Chrome, Edge, Firefox) z włączonym WebGL. Zapis wideo z liniami wymaga przeglądarki obsługującej WebCodecs (aktualne Safari i Chrome). Analiza na żywo wymaga zgody na dostęp do kamery. Połączenie z internetem jest potrzebne do pobrania aplikacji i modelu ruchu, zakupu oraz połączenia ze Stravą; sama analiza działa na urządzeniu.'),
        ],
      },
      {
        h: tt('4. Zawarcie i zakończenie umowy'),
        p: [
          tt('Umowa o korzystanie z darmowej wersji aplikacji zostaje zawarta, gdy uruchamiasz aplikację, i trwa, dopóki z niej korzystasz. Konto jest dobrowolne. Możesz zakończyć umowę w każdej chwili, usuwając aplikację lub wybierając w ustawieniach „Usuń wszystkie dane z urządzenia”, a jeśli masz konto, także „Usuń konto”.'),
          tt('Umowa o Pion Pro zostaje zawarta w chwili zakupu subskrypcji (także rozpoczęcia okresu próbnego) i trwa do końca opłaconego okresu, w którym ją anulujesz.'),
        ],
      },
      {
        h: tt('5. Plan darmowy i Pion Pro'),
        p: [
          tt('Plan darmowy obejmuje przysiad i pompkę, 3 analizy na tydzień, szkielet, kąty i wzorzec ruchu na wideo, zapis wideo z liniami, pierwszy tydzień planu treningowego, połączenie ze Stravą i 5 ostatnich analiz w historii.'),
          tt('Pion Pro dodaje: wszystkie ćwiczenia, analizy bez limitu, prędkość, moc i tor ruchu, strefy i spadek prędkości, szacowane maksimum, pełny plan na 4 tygodnie, raport PDF i pełną historię. Aktualne porównanie jest na ekranie zakupu.'),
          tt('Cena Pion Pro to 29,99 zł brutto miesięcznie, chyba że ekran zakupu podaje inną kwotę; obowiązuje kwota z ekranu zakupu. Pierwsze 7 dni jest bezpłatne. Po okresie próbnym subskrypcja odnawia się co miesiąc i jest pobierana opłata, dopóki jej nie anulujesz.'),
          tt('Subskrypcję kupioną w App Store lub Google Play opłacasz i anulujesz w ustawieniach konta Apple lub Google; obowiązują przy tym także zasady tych sklepów. Subskrypcję kupioną na stronie opłacasz przez Stripe i anulujesz w panelu płatności dostępnym w aplikacji (Konto, „Zarządzaj”). Anuluj najpóźniej 24 godziny przed końcem okresu, żeby nie została odnowiona; dostęp do Pion Pro trwa do końca opłaconego okresu.'),
        ],
      },
      {
        h: tt('6. Odstąpienie od umowy'),
        p: [
          tt('Jeśli jesteś konsumentem (albo przedsiębiorcą zawierającym umowę niezwiązaną zawodowo z Twoją działalnością), możesz odstąpić od umowy o Pion Pro w ciągu 14 dni od jej zawarcia bez podawania przyczyny. Wystarczy wysłać oświadczenie przed upływem tego terminu, na przykład e-mailem na adres sprzedawcy. Możesz użyć wzoru: „Odstępuję od umowy o subskrypcję Pion Pro zawartej dnia …, imię i nazwisko …, adres e-mail użyty przy zakupie …”.'),
          tt('Zwracamy wszystkie płatności w ciągu 14 dni od otrzymania oświadczenia, tym samym sposobem, jakim zapłaciłeś. Zakupy w App Store i Google Play zwraca sklep, który przyjął płatność: wniosek złożysz na reportaproblem.apple.com albo w Google Play (Historia zamówień); jeśli sklep odmówi, napisz do sprzedawcy.'),
        ],
      },
      {
        h: tt('7. Reklamacje'),
        p: [
          tt('Sprzedawca odpowiada za zgodność usługi z umową na zasadach ustawy o prawach konsumenta. Jeśli aplikacja nie działa tak, jak opisuje to regulamin, napisz na adres sprzedawcy: opisz problem, podaj urządzenie i wersję systemu oraz, przy Pion Pro, sposób zakupu. Odpowiemy w ciągu 14 dni.'),
          tt('Konsument może też skorzystać z pozasądowych sposobów rozwiązywania sporów, na przykład z pomocy miejskiego lub powiatowego rzecznika konsumentów albo wojewódzkiego inspektoratu Inspekcji Handlowej.'),
        ],
      },
      {
        h: tt('8. Treści i zasady korzystania'),
        p: [
          tt('Nagrania i wyniki zostają na Twoim urządzeniu; sprzedawca ich nie otrzymuje. Nie wolno używać aplikacji do przekazywania treści bezprawnych ani do zakłócania działania usług, z którymi się łączy (serwer płatności, Strava).'),
          tt('Własne raporty PDF i wideo z liniami możesz zachować i pokazywać, na przykład trenerowi lub w mediach społecznościowych. Nie daje to żadnych praw do samej aplikacji (punkt 9).'),
        ],
      },
      {
        h: tt('9. Prawa autorskie i zakaz kopiowania'),
        p: [
          ttf('Autorem aplikacji Pion i jedynym właścicielem praw do niej jest {0}. Ochroną objęte są w szczególności: kod źródłowy i wynikowy, wygląd i układ ekranów, nazwa i logo Pion, rysunki i animacje ćwiczeń, reguły oceny techniki wraz z ich progami i wskazówkami, wzorce ruchu, sposób układania planów treningowych, teksty aplikacji i strony oraz zestawienia danych. Są one utworami w rozumieniu ustawy z 4 lutego 1994 r. o prawie autorskim i prawach pokrewnych, a ich niepublicznie dostępne części stanowią także tajemnicę przedsiębiorstwa w rozumieniu ustawy z 16 kwietnia 1993 r. o zwalczaniu nieuczciwej konkurencji.', AUTHOR),
          tt('Użytkownik otrzymuje niewyłączną, nieprzenoszalną i odwołalną licencję na korzystanie z aplikacji wyłącznie na własny użytek, w zakresie opisanym w regulaminie. Licencja nie obejmuje żadnych innych praw.'),
          ttf('Bez pisemnej zgody {0} zabronione jest w szczególności: kopiowanie, powielanie i rozpowszechnianie aplikacji lub jakiejkolwiek jej części; jej modyfikowanie, tłumaczenie i tworzenie na jej podstawie opracowań; dekompilacja, deasemblacja i inne formy inżynierii wstecznej, z wyjątkiem przypadków, na które wprost pozwala art. 75 ust. 2 ustawy o prawie autorskim; automatyczne pobieranie zawartości; tworzenie lub udostępnianie aplikacji, stron i usług naśladujących Pion (jego nazwę, logo, wygląd, reguły oceny lub sposób działania); używanie nazwy i logo Pion.', AUTHOR),
          tt('W czasie zamkniętej bety aplikacja, jej funkcje i kod zaproszenia są poufne. Uczestnik bety nie przekazuje kodu ani dostępu innym osobom i nie ujawnia niepublicznych funkcji, wyglądu ani rozwiązań aplikacji osobom trzecim, w szczególności podmiotom tworzącym podobne produkty.'),
          ttf('Naruszenie tych zasad powoduje wygaśnięcie licencji i może skutkować odpowiedzialnością cywilną i karną, w tym roszczeniami z art. 79 ustawy o prawie autorskim i z ustawy o zwalczaniu nieuczciwej konkurencji. Pytania o zgodę lub współpracę: {0}.', mail(o)),
        ],
      },
      {
        h: tt('10. Zmiany regulaminu'),
        p: [
          tt('Sprzedawca może zmienić regulamin z ważnej przyczyny: zmiany przepisów, zmiany zakresu funkcji, cen lub dostawców płatności. Zmiana dotycząca Pion Pro wchodzi w życie od następnego okresu rozliczeniowego, a o zmianie informujemy w aplikacji co najmniej 14 dni wcześniej. Jeśli się nie zgadzasz, możesz anulować subskrypcję przed tą datą.'),
        ],
      },
      {
        h: tt('11. Postanowienia końcowe'),
        p: [
          tt('Umowa podlega prawu polskiemu. Konsument mieszkający w innym kraju UE zachowuje ochronę, którą dają mu przepisy tego kraju. Spory z konsumentami rozstrzyga sąd właściwy według przepisów ogólnych.'),
        ],
      },
    ],
  };
}

export function privacy(o: Operator | null = operator()): LegalDoc {
  return {
    title: tt('Polityka prywatności'),
    lede: ttf('Jakie dane przetwarza Pion, gdzie i po co. Obowiązuje od {0}.', LEGAL_VERSION),
    sections: [
      {
        h: tt('Administrator'),
        p: [ttf('Administratorem danych jest: {0} W sprawach danych osobowych pisz na {1}.', who(o), mail(o))],
      },
      {
        h: tt('Co zostaje tylko na Twoim urządzeniu'),
        p: [
          tt('Nagrania, punkty ciała wykryte w klatkach, wyniki analiz, kadry z powtórzeń, wzrost i masa ciała, plan treningowy i zaimportowane treningi cardio są zapisywane w pamięci aplikacji na Twoim urządzeniu (IndexedDB i localStorage). Model ruchu działa na urządzeniu, więc obraz z kamery i nagrania nie są nigdzie wysyłane. Sprzedawca nie ma do tych danych dostępu.'),
          tt('Możesz w każdej chwili usunąć pojedynczą analizę albo wszystko naraz (Konto, „Usuń wszystkie dane z urządzenia”). Domyślnie aplikacja trzyma 30 ostatnich nagrań, żeby można było je obejrzeć z liniami; zapisywanie nagrań wyłączysz w ustawieniach.'),
          tt('Pion nie używa analityki, reklam ani plików śledzących. Poza urządzenie trafia tylko to, co opisujemy niżej: historia na koncie, jeśli się zalogujesz, i dane, które sam wyślesz w czasie testów. Pamięć przeglądarki służy wyłącznie działaniu aplikacji, więc nie wymaga zgody na pliki cookies.'),
        ],
      },
      {
        h: tt('Zakup na stronie (Stripe)'),
        p: [
          tt('Płatność przyjmuje Stripe Payments Europe Ltd. (Irlandia). Stripe przetwarza Twój e-mail, dane karty i adres rozliczeniowy jako odrębny administrator; sprzedawca nie widzi danych karty. Sprzedawca otrzymuje od Stripe identyfikator klienta, e-mail, stan subskrypcji i historię płatności.'),
          tt('Podstawa: wykonanie umowy (art. 6 ust. 1 lit. b RODO) i obowiązki podatkowe (art. 6 ust. 1 lit. c RODO). Dane płatności przechowujemy przez okres wymagany przepisami podatkowymi, zwykle 5 lat od końca roku, w którym nastąpiła płatność.'),
          tt('Jeśli przywracasz zakup e-mailem, adres e-mail jest przekazywany firmie Resend, Inc. (USA), która wysyła wiadomość z linkiem. Przekazanie do USA odbywa się na podstawie standardowych klauzul umownych lub programu EU-U.S. Data Privacy Framework.'),
        ],
      },
      {
        h: tt('Zakup w App Store lub Google Play'),
        p: [
          tt('Płatność obsługuje Apple albo Google jako odrębny administrator, na swoich zasadach. Do sprawdzenia, czy subskrypcja jest aktywna, aplikacja używa usługi RevenueCat, Inc. (USA), która otrzymuje losowy identyfikator instalacji i potwierdzenie zakupu ze sklepu, bez imienia, e-maila i danych karty. Podstawa: wykonanie umowy.'),
        ],
      },
      {
        h: tt('Strava (tylko jeśli połączysz konto)'),
        p: [
          tt('Połączenie ze Stravą przechodzi przez serwer Pion. Serwer wymienia kod autoryzacji na klucze dostępu, szyfruje je i oddaje aplikacji; zaszyfrowane klucze są przechowywane na Twoim urządzeniu, a serwer ich nie zapisuje. Gdy synchronizujesz, serwer pobiera listę Twoich treningów cardio i przekazuje ją do aplikacji; gdy wysyłasz serię, przekazuje do Stravy jej opis (ćwiczenie, serie, powtórzenia, ciężar, prędkość), bez wideo.'),
          tt('Podstawa: Twoje żądanie wykonania usługi (art. 6 ust. 1 lit. b RODO). Odbiorcą danych jest Strava, Inc. (USA), działająca na swoich zasadach. Połączenie zerwiesz w aplikacji (Konto, Strava) albo w ustawieniach Stravy.'),
        ],
      },
      {
        h: tt('Konto i historia na koncie (jeśli się zalogujesz)'),
        p: [
          tt('Konto jest dobrowolne. Logujesz się kodem wysłanym na e-mail albo przez Apple, Google lub Facebooka. Zapisujemy wtedy identyfikator konta, adres e-mail (jeśli go podasz lub dostawca go przekaże), imię i nazwisko (jeśli dostawca je przekaże), identyfikator konta u dostawcy logowania oraz zaszyfrowany skrót klucza sesji każdego zalogowanego urządzenia z datą ostatniego użycia i opisem przeglądarki lub systemu. Od Apple, Google i Facebooka nie dostajemy haseł ani dostępu do Twoich kont, tylko potwierdzenie tożsamości.'),
          tt('Po zalogowaniu historia jest zapisywana na serwerze Pion, żeby nie zginęła przy zmianie telefonu i była dostępna na innych urządzeniach: wyniki analiz, szkielet ruchu, kadry z powtórzeń, ukończone treningi, plan treningowy, wzrost, masa ciała i ostatnie ciężary. Nagrania wideo nie są wysyłane i zostają na urządzeniu.'),
          tt('Podstawa: wykonanie umowy, czyli prowadzenie konta i historii, o które prosisz (art. 6 ust. 1 lit. b RODO). Dane trzymamy, dopóki masz konto. Konto usuniesz w aplikacji (Konto, „Usuń konto”): wtedy usuwamy z serwera konto, historię, treningi, plan i analizy wysłane w czasie testów, a zgłoszenia błędów pozbawiamy powiązania z Tobą i adresu e-mail. Dane przechowujemy w usługach Cloudflare, Inc.; kod logowania wysyła e-mailem Resend, Inc. (USA). Przekazanie danych do USA odbywa się na podstawie standardowych klauzul umownych lub programu EU-U.S. Data Privacy Framework. Apple, Google i Meta przetwarzają dane logowania jako odrębni administratorzy, na swoich zasadach.'),
        ],
      },
      {
        h: tt('Trener AI (jeśli z niego korzystasz)'),
        p: [
          tt('Gdy zadajesz pytanie trenerowi AI, serwer Pion przekazuje je wraz z dotychczasową rozmową i krótkim podsumowaniem danych z aplikacji firmie Anthropic, PBC (USA), która generuje odpowiedź modelem Claude. Podsumowanie obejmuje: wzrost i masę ciała, cel, poziom i najbliższe dni planu, wyniki i uwagi z ostatnich analiz (bez nagrań i bez szkieletu ruchu) oraz ostatnie treningi. Nie wysyłamy imienia, adresu e-mail, nagrań ani schorzeń zaznaczonych w planie; jeśli sam je opiszesz w pytaniu, trafią do Anthropic razem z nim.'),
          tt('Podstawa: Twoja zgoda (art. 6 ust. 1 lit. a RODO), o którą prosimy przed pierwszym pytaniem; wycofasz ją w każdej chwili w Koncie (Prywatność, „Wycofaj zgodę”), co nie wpływa na zgodność z prawem wcześniejszego przetwarzania. Anthropic przetwarza dane jako nasz podmiot przetwarzający, zgodnie ze swoimi warunkami komercyjnymi dla API, i nie używa ich do trenowania modeli. Przekazanie do USA odbywa się na podstawie standardowych klauzul umownych lub programu EU-U.S. Data Privacy Framework. Serwer Pion nie zapisuje treści rozmowy; zapisuje tylko liczbę pytań i zużycie w danym dniu, żeby pilnować dziennego limitu. Rozmowa zostaje na Twoim urządzeniu, dopóki nie zaczniesz nowej.'),
          tt('Odpowiedzi trenera pisze model językowy i mogą zawierać błędy. Nie są poradą medyczną ani nie zastępują lekarza czy fizjoterapeuty.'),
        ],
      },
      {
        h: tt('Zgłoszenia błędów i analizy wysłane w czasie testów'),
        p: [
          tt('W czasie testów możesz wysłać zgłoszenie błędu lub pomysł. Zapisujemy jego treść, rodzaj, ekran, na którym powstało, e-mail, jeśli go podasz, oraz dane techniczne: model urządzenia i przeglądarki, rozmiar ekranu i język aplikacji. Podstawa: prawnie uzasadniony interes w usuwaniu błędów (art. 6 ust. 1 lit. f RODO). Przechowujemy je do zakończenia testów, najdłużej 24 miesiące.'),
          tt('Możesz też, pod raportem z analizy, wysłać zespołowi tę jedną analizę: szkielet ruchu (punkty ciała wykryte w klatkach), wyniki, Twoje poprawki (faktyczna liczba powtórzeń, odczucie co do oceny, komentarz), wzrost, masę ciała i ciężar oraz, jeśli to zaznaczysz, samo nagranie. Na nagraniu może być widać Twoją twarz i otoczenie. Nic nie jest wysyłane bez Twojego kliknięcia.'),
          tt('Te dane służą wyłącznie do sprawdzania i ulepszania liczenia powtórzeń i oceny techniki w Pion; nie publikujemy ich, nie sprzedajemy i nie używamy do rozpoznawania osób. Mają do nich dostęp tylko osoby rozwijające Pion. Podstawa: Twoja zgoda (art. 6 ust. 1 lit. a RODO), którą wycofasz w każdej chwili przyciskiem „Wycofaj zgodę i usuń z serwera” w raporcie albo pisząc do administratora; wtedy usuwamy analizę i nagranie z serwera. Wycofanie zgody nie wpływa na zgodność z prawem przetwarzania przed wycofaniem. Bez wycofania przechowujemy je do zakończenia prac nad modelem, najdłużej 24 miesiące.'),
          tt('Przesłane dane przechowujemy w usługach Cloudflare, Inc. (baza danych i magazyn plików). Wysłanie łączymy tylko z losowym identyfikatorem kodu zaproszenia, nie z Twoim imieniem. Kopia zgłoszenia błędu może zostać wysłana e-mailem do zespołu przez Resend, Inc. (USA). Przekazanie danych do USA odbywa się na podstawie standardowych klauzul umownych lub programu EU-U.S. Data Privacy Framework.'),
        ],
      },
      {
        h: tt('Serwer i hosting'),
        p: [
          tt('Strona i serwer płatności działają w infrastrukturze Cloudflare, Inc. Przy każdym zapytaniu Cloudflare przetwarza adres IP i dane techniczne przeglądarki w dziennikach, przez krótki czas, w celu zapewnienia działania i bezpieczeństwa usługi (prawnie uzasadniony interes, art. 6 ust. 1 lit. f RODO).'),
        ],
      },
      {
        h: tt('Twoje prawa'),
        p: [
          tt('Masz prawo dostępu do swoich danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przeniesienia oraz sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie. Napisz na adres administratora; odpowiemy w ciągu miesiąca. Możesz też złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).'),
          tt('Podanie danych przy zakupie jest dobrowolne, ale bez nich nie można kupić Pion Pro. Nie podejmujemy decyzji opartych wyłącznie na zautomatyzowanym przetwarzaniu, które wywoływałyby wobec Ciebie skutki prawne; ocena techniki w aplikacji jest informacją treningową.'),
          tt('Pion Pro mogą kupić osoby, które ukończyły 16 lat.'),
        ],
      },
    ],
  };
}

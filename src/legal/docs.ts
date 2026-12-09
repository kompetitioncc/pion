// Terms and privacy policy. One source for the in-app screens and the sales site.
// Seller details come from the build environment (VITE_OPERATOR_*); a production build with payments
// refuses to run without them (see vite.config.ts), so no placeholder can reach a paying customer.
// Have a lawyer read both texts before launch; docs/SKLEPY.md lists what to check.

export const LEGAL_VERSION = '9 grudnia 2026';
/** Author and owner of the rights to Pion. */
export const AUTHOR = 'Jakub Obitko';
export const COPYRIGHT = `© 2026 ${AUTHOR}. Wszelkie prawa zastrzeżone.`;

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
  if (!o) return 'Wersja podglądowa: Pion nie jest jeszcze sprzedawany. Przed uruchomieniem sprzedaży w tym miejscu pojawią się nazwa, adres, NIP i e-mail sprzedawcy.';
  return `${o.name}, ${o.address}${o.nip ? `, NIP ${o.nip}` : ''}, e-mail: ${o.email}.`;
}
const mail = (o: Operator | null) => (o ? o.email : 'adres e-mail sprzedawcy podany wyżej');

export function terms(o: Operator | null = operator()): LegalDoc {
  return {
    title: 'Regulamin',
    lede: `Zasady korzystania z aplikacji Pion w przeglądarce, na iPhonie i na Androidzie. Obowiązuje od ${LEGAL_VERSION}.`,
    sections: [
      {
        h: '1. Kto świadczy usługę',
        p: [
          `Aplikację Pion udostępnia: ${who(o)} W regulaminie nazywamy tę osobę „sprzedawcą”, a osobę korzystającą z aplikacji „użytkownikiem”.`,
          `Kontakt w każdej sprawie, także reklamacje i odstąpienie od umowy: ${mail(o)}.`,
        ],
      },
      {
        h: '2. Co robi aplikacja',
        p: [
          'Pion analizuje nagranie ćwiczenia siłowego: wykrywa punkty ciała w każdej klatce, liczy powtórzenia, mierzy kąty w stawach i tempo, porównuje ruch z wzorcem i ocenia technikę według reguł opisanych w aplikacji. Z wzrostu podanego przez użytkownika szacuje odległości, prędkość i moc, a z prędkości sztangi szacowane maksimum i ciężary w planie treningowym.',
          'Wszystkie te wartości pochodzą z obrazu 2D z jednej kamery i są szacunkami. Ich dokładność zależy od ustawienia kamery, światła i tego, czy sylwetka jest w całości widoczna. Gdy model nie widzi ciała wystarczająco dobrze, aplikacja informuje o tym zamiast podawać wynik.',
          'Pion jest narzędziem treningowym. Nie jest wyrobem medycznym, nie stawia diagnoz i nie zastępuje trenera ani fizjoterapeuty. Ćwiczysz na własną odpowiedzialność; przy bólu przerwij ćwiczenie i skonsultuj się ze specjalistą.',
        ],
      },
      {
        h: '3. Wymagania techniczne',
        p: [
          'iPhone z iOS 13 lub nowszym, telefon z Androidem 5.1 lub nowszym albo aktualna przeglądarka (Safari, Chrome, Edge, Firefox) z włączonym WebGL. Zapis wideo z liniami wymaga przeglądarki obsługującej WebCodecs (aktualne Safari i Chrome). Analiza na żywo wymaga zgody na dostęp do kamery. Połączenie z internetem jest potrzebne do pobrania aplikacji i modelu ruchu, zakupu oraz połączenia ze Stravą; sama analiza działa na urządzeniu.',
        ],
      },
      {
        h: '4. Zawarcie i zakończenie umowy',
        p: [
          'Umowa o korzystanie z darmowej wersji aplikacji zostaje zawarta, gdy uruchamiasz aplikację, i trwa, dopóki z niej korzystasz. Pion nie zakłada kont: możesz zakończyć umowę w każdej chwili, usuwając aplikację lub wybierając w ustawieniach „Usuń wszystkie dane z urządzenia”.',
          'Umowa o Pion Pro zostaje zawarta w chwili zakupu subskrypcji (także rozpoczęcia okresu próbnego) i trwa do końca opłaconego okresu, w którym ją anulujesz.',
        ],
      },
      {
        h: '5. Plan darmowy i Pion Pro',
        p: [
          'Plan darmowy obejmuje przysiad i pompkę, 3 analizy na tydzień, szkielet, kąty i wzorzec ruchu na wideo, zapis wideo z liniami, pierwszy tydzień planu treningowego, połączenie ze Stravą i 5 ostatnich analiz w historii.',
          'Pion Pro dodaje: wszystkie ćwiczenia, analizy bez limitu, prędkość, moc i tor ruchu, strefy i spadek prędkości, szacowane maksimum, pełny plan na 4 tygodnie, raport PDF i pełną historię. Aktualne porównanie jest na ekranie zakupu.',
          'Cena Pion Pro to 29,99 zł brutto miesięcznie, chyba że ekran zakupu podaje inną kwotę; obowiązuje kwota z ekranu zakupu. Pierwsze 7 dni jest bezpłatne. Po okresie próbnym subskrypcja odnawia się co miesiąc i jest pobierana opłata, dopóki jej nie anulujesz.',
          'Subskrypcję kupioną w App Store lub Google Play opłacasz i anulujesz w ustawieniach konta Apple lub Google; obowiązują przy tym także zasady tych sklepów. Subskrypcję kupioną na stronie opłacasz przez Stripe i anulujesz w panelu płatności dostępnym w aplikacji (Konto, „Zarządzaj”). Anuluj najpóźniej 24 godziny przed końcem okresu, żeby nie została odnowiona; dostęp do Pion Pro trwa do końca opłaconego okresu.',
        ],
      },
      {
        h: '6. Odstąpienie od umowy',
        p: [
          'Jeśli jesteś konsumentem (albo przedsiębiorcą zawierającym umowę niezwiązaną zawodowo z Twoją działalnością), możesz odstąpić od umowy o Pion Pro w ciągu 14 dni od jej zawarcia bez podawania przyczyny. Wystarczy wysłać oświadczenie przed upływem tego terminu, na przykład e-mailem na adres sprzedawcy. Możesz użyć wzoru: „Odstępuję od umowy o subskrypcję Pion Pro zawartej dnia …, imię i nazwisko …, adres e-mail użyty przy zakupie …”.',
          'Zwracamy wszystkie płatności w ciągu 14 dni od otrzymania oświadczenia, tym samym sposobem, jakim zapłaciłeś. Zakupy w App Store i Google Play zwraca sklep, który przyjął płatność: wniosek złożysz na reportaproblem.apple.com albo w Google Play (Historia zamówień); jeśli sklep odmówi, napisz do sprzedawcy.',
        ],
      },
      {
        h: '7. Reklamacje',
        p: [
          'Sprzedawca odpowiada za zgodność usługi z umową na zasadach ustawy o prawach konsumenta. Jeśli aplikacja nie działa tak, jak opisuje to regulamin, napisz na adres sprzedawcy: opisz problem, podaj urządzenie i wersję systemu oraz, przy Pion Pro, sposób zakupu. Odpowiemy w ciągu 14 dni.',
          'Konsument może też skorzystać z pozasądowych sposobów rozwiązywania sporów, na przykład z pomocy miejskiego lub powiatowego rzecznika konsumentów albo wojewódzkiego inspektoratu Inspekcji Handlowej.',
        ],
      },
      {
        h: '8. Treści i zasady korzystania',
        p: [
          'Nagrania i wyniki zostają na Twoim urządzeniu; sprzedawca ich nie otrzymuje. Nie wolno używać aplikacji do przekazywania treści bezprawnych ani do zakłócania działania usług, z którymi się łączy (serwer płatności, Strava).',
          'Własne raporty PDF i wideo z liniami możesz zachować i pokazywać, na przykład trenerowi lub w mediach społecznościowych. Nie daje to żadnych praw do samej aplikacji (punkt 9).',
        ],
      },
      {
        h: '9. Prawa autorskie i zakaz kopiowania',
        p: [
          `Autorem aplikacji Pion i jedynym właścicielem praw do niej jest ${AUTHOR}. Ochroną objęte są w szczególności: kod źródłowy i wynikowy, wygląd i układ ekranów, nazwa i logo Pion, rysunki i animacje ćwiczeń, reguły oceny techniki wraz z ich progami i wskazówkami, wzorce ruchu, sposób układania planów treningowych, teksty aplikacji i strony oraz zestawienia danych. Są one utworami w rozumieniu ustawy z 4 lutego 1994 r. o prawie autorskim i prawach pokrewnych, a ich niepublicznie dostępne części stanowią także tajemnicę przedsiębiorstwa w rozumieniu ustawy z 16 kwietnia 1993 r. o zwalczaniu nieuczciwej konkurencji.`,
          'Użytkownik otrzymuje niewyłączną, nieprzenoszalną i odwołalną licencję na korzystanie z aplikacji wyłącznie na własny użytek, w zakresie opisanym w regulaminie. Licencja nie obejmuje żadnych innych praw.',
          `Bez pisemnej zgody ${AUTHOR} zabronione jest w szczególności: kopiowanie, powielanie i rozpowszechnianie aplikacji lub jakiejkolwiek jej części; jej modyfikowanie, tłumaczenie i tworzenie na jej podstawie opracowań; dekompilacja, deasemblacja i inne formy inżynierii wstecznej, z wyjątkiem przypadków, na które wprost pozwala art. 75 ust. 2 ustawy o prawie autorskim; automatyczne pobieranie zawartości; tworzenie lub udostępnianie aplikacji, stron i usług naśladujących Pion (jego nazwę, logo, wygląd, reguły oceny lub sposób działania); używanie nazwy i logo Pion.`,
          'W czasie zamkniętej bety aplikacja, jej funkcje i kod zaproszenia są poufne. Uczestnik bety nie przekazuje kodu ani dostępu innym osobom i nie ujawnia niepublicznych funkcji, wyglądu ani rozwiązań aplikacji osobom trzecim, w szczególności podmiotom tworzącym podobne produkty.',
          `Naruszenie tych zasad powoduje wygaśnięcie licencji i może skutkować odpowiedzialnością cywilną i karną, w tym roszczeniami z art. 79 ustawy o prawie autorskim i z ustawy o zwalczaniu nieuczciwej konkurencji. Pytania o zgodę lub współpracę: ${mail(o)}.`,
        ],
      },
      {
        h: '10. Zmiany regulaminu',
        p: [
          'Sprzedawca może zmienić regulamin z ważnej przyczyny: zmiany przepisów, zmiany zakresu funkcji, cen lub dostawców płatności. Zmiana dotycząca Pion Pro wchodzi w życie od następnego okresu rozliczeniowego, a o zmianie informujemy w aplikacji co najmniej 14 dni wcześniej. Jeśli się nie zgadzasz, możesz anulować subskrypcję przed tą datą.',
        ],
      },
      {
        h: '11. Postanowienia końcowe',
        p: [
          'Umowa podlega prawu polskiemu. Konsument mieszkający w innym kraju UE zachowuje ochronę, którą dają mu przepisy tego kraju. Spory z konsumentami rozstrzyga sąd właściwy według przepisów ogólnych.',
        ],
      },
    ],
  };
}

export function privacy(o: Operator | null = operator()): LegalDoc {
  return {
    title: 'Polityka prywatności',
    lede: `Jakie dane przetwarza Pion, gdzie i po co. Obowiązuje od ${LEGAL_VERSION}.`,
    sections: [
      {
        h: 'Administrator',
        p: [`Administratorem danych jest: ${who(o)} W sprawach danych osobowych pisz na ${mail(o)}.`],
      },
      {
        h: 'Co zostaje tylko na Twoim urządzeniu',
        p: [
          'Nagrania, punkty ciała wykryte w klatkach, wyniki analiz, kadry z powtórzeń, wzrost i masa ciała, plan treningowy i zaimportowane treningi cardio są zapisywane w pamięci aplikacji na Twoim urządzeniu (IndexedDB i localStorage). Model ruchu działa na urządzeniu, więc obraz z kamery i nagrania nie są nigdzie wysyłane. Sprzedawca nie ma do tych danych dostępu.',
          'Możesz w każdej chwili usunąć pojedynczą analizę albo wszystko naraz (Konto, „Usuń wszystkie dane z urządzenia”). Domyślnie aplikacja trzyma 30 ostatnich nagrań, żeby można było je obejrzeć z liniami; zapisywanie nagrań wyłączysz w ustawieniach.',
          'Pion nie zakłada kont, nie używa analityki, reklam ani plików śledzących. Pamięć przeglądarki służy wyłącznie działaniu aplikacji, więc nie wymaga zgody na pliki cookies.',
        ],
      },
      {
        h: 'Zakup na stronie (Stripe)',
        p: [
          'Płatność przyjmuje Stripe Payments Europe Ltd. (Irlandia). Stripe przetwarza Twój e-mail, dane karty i adres rozliczeniowy jako odrębny administrator; sprzedawca nie widzi danych karty. Sprzedawca otrzymuje od Stripe identyfikator klienta, e-mail, stan subskrypcji i historię płatności.',
          'Podstawa: wykonanie umowy (art. 6 ust. 1 lit. b RODO) i obowiązki podatkowe (art. 6 ust. 1 lit. c RODO). Dane płatności przechowujemy przez okres wymagany przepisami podatkowymi, zwykle 5 lat od końca roku, w którym nastąpiła płatność.',
          'Jeśli przywracasz zakup e-mailem, adres e-mail jest przekazywany firmie Resend, Inc. (USA), która wysyła wiadomość z linkiem. Przekazanie do USA odbywa się na podstawie standardowych klauzul umownych lub programu EU-U.S. Data Privacy Framework.',
        ],
      },
      {
        h: 'Zakup w App Store lub Google Play',
        p: [
          'Płatność obsługuje Apple albo Google jako odrębny administrator, na swoich zasadach. Do sprawdzenia, czy subskrypcja jest aktywna, aplikacja używa usługi RevenueCat, Inc. (USA), która otrzymuje losowy identyfikator instalacji i potwierdzenie zakupu ze sklepu, bez imienia, e-maila i danych karty. Podstawa: wykonanie umowy.',
        ],
      },
      {
        h: 'Strava (tylko jeśli połączysz konto)',
        p: [
          'Połączenie ze Stravą przechodzi przez serwer Pion. Serwer wymienia kod autoryzacji na klucze dostępu, szyfruje je i oddaje aplikacji; zaszyfrowane klucze są przechowywane na Twoim urządzeniu, a serwer ich nie zapisuje. Gdy synchronizujesz, serwer pobiera listę Twoich treningów cardio i przekazuje ją do aplikacji; gdy wysyłasz serię, przekazuje do Stravy jej opis (ćwiczenie, serie, powtórzenia, ciężar, prędkość), bez wideo.',
          'Podstawa: Twoje żądanie wykonania usługi (art. 6 ust. 1 lit. b RODO). Odbiorcą danych jest Strava, Inc. (USA), działająca na swoich zasadach. Połączenie zerwiesz w aplikacji (Konto, Strava) albo w ustawieniach Stravy.',
        ],
      },
      {
        h: 'Serwer i hosting',
        p: [
          'Strona i serwer płatności działają w infrastrukturze Cloudflare, Inc. Przy każdym zapytaniu Cloudflare przetwarza adres IP i dane techniczne przeglądarki w dziennikach, przez krótki czas, w celu zapewnienia działania i bezpieczeństwa usługi (prawnie uzasadniony interes, art. 6 ust. 1 lit. f RODO).',
        ],
      },
      {
        h: 'Twoje prawa',
        p: [
          'Masz prawo dostępu do swoich danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przeniesienia oraz sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie. Napisz na adres administratora; odpowiemy w ciągu miesiąca. Możesz też złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).',
          'Podanie danych przy zakupie jest dobrowolne, ale bez nich nie można kupić Pion Pro. Nie podejmujemy decyzji opartych wyłącznie na zautomatyzowanym przetwarzaniu, które wywoływałyby wobec Ciebie skutki prawne; ocena techniki w aplikacji jest informacją treningową.',
          'Pion Pro mogą kupić osoby, które ukończyły 16 lat.',
        ],
      },
    ],
  };
}

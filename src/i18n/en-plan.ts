// English for the plan generator and health conditions.
const PLAN: Record<string, string> = {
  'Przewlekły ból krzyża': 'Chronic low back pain',
  'Ból kolana lub choroba zwyrodnieniowa kolana': 'Knee pain or knee osteoarthritis',
  'Ból barku (stożek rotatorów)': 'Shoulder pain (rotator cuff)',
  'Nadciśnienie tętnicze': 'High blood pressure',
  Ciąża: 'Pregnancy',
  'Ból trwa ponad 3 miesiące i lekarz wykluczył poważną przyczynę.': 'Pain for more than 3 months, with a serious cause ruled out by a doctor.',
  'Również po rekonstrukcji lub endoprotezie, gdy fizjoterapeuta pozwolił na trening siłowy.':
    'Also after reconstruction or knee replacement, once a physiotherapist has cleared you for strength training.',
  'Ból przy unoszeniu ręki, bez urazu i bez utraty siły.': 'Pain when raising the arm, with no injury and no loss of strength.',
  'Ciśnienie leczone i kontrolowane. Przy wartościach 160/100 lub wyższych najpierw lekarz.':
    'Blood pressure treated and controlled. At 160/100 or higher, see a doctor first.',
  'Ciąża bez przeciwwskazań do aktywności, potwierdzona przez lekarza lub położną.':
    'Pregnancy with no contraindications to exercise, confirmed by a doctor or midwife.',
  'Przerwij trening i skontaktuj się z lekarzem, gdy pojawi się: ból w klatce piersiowej, duszność nieproporcjonalna do wysiłku, ':
    'Stop training and contact a doctor if you get: chest pain, breathlessness out of proportion to the effort, ',
  'zawroty głowy lub omdlenie, drętwienie albo osłabienie nogi lub ręki, zaburzenia oddawania moczu, ból nocny niezależny od ruchu, ':
    'dizziness or fainting, numbness or weakness in a leg or arm, problems passing urine, night pain unrelated to movement, ',
  'a w ciąży: krwawienie, wyciek płynu, regularne skurcze, ból łydki z obrzękiem.':
    'and in pregnancy: bleeding, leaking fluid, regular contractions, calf pain with swelling.',
  'Ból w trakcie ćwiczenia do 3 na 10 jest w porządku, jeśli mija do następnego dnia i nie narasta z tygodnia na tydzień. ':
    'Pain up to 3 out of 10 during exercise is fine if it settles by the next day and doesn’t build week to week. ',
  'Silniejszy albo utrzymujący się ból: zmniejsz ciężar lub zakres i daj znać fizjoterapeucie.':
    'Stronger or lasting pain: reduce the load or range and tell your physiotherapist.',
  'Martwy ciąg z podłogi najmocniej obciąża odcinek lędźwiowy. Na start zawias bez odkładania sztangi na ziemię; wraca, gdy ból jest pod kontrolą.':
    'Deadlifting from the floor loads the lower back the most. Start with a hinge that doesn’t return the bar to the floor; it comes back once the pain is under control.',
  'Przysiad bułgarski daje największy nacisk na kolano nogi wykrocznej. Wykrok pozwala łatwiej dobrać zakres.':
    'The Bulgarian split squat puts the most load on the front knee. A lunge makes it easier to choose your range.',
  'Wyciskanie nad głowę wraca, gdy unoszenie ręki ponad bark jest bez bólu. Do tego czasu wypychanie w poziomie.':
    'The overhead press comes back once raising your arm overhead is pain-free. Until then, horizontal pushing.',
  'Po pierwszym trymestrze unikamy długiego leżenia na plecach. Pompki przy ścianie lub na podwyższeniu.':
    'After the first trimester, avoid lying on your back for long. Wall or incline push-ups instead.',
  'Hip thrust to pozycja na plecach z ciężarem na brzuchu. Zamiast niego martwy ciąg rumuński z umiarkowanym ciężarem.':
    'The hip thrust is done on your back with a load on your belly. Instead, a Romanian deadlift with a moderate load.',
  ' Zamiennik masz już w planie.': ' The replacement is already in your plan.',
  'Zakres bez bólu. Plecy w pozycji neutralnej, tułów napięty przed ruchem.': 'Pain-free range. Back neutral, torso braced before you move.',
  'Ból krzyża: regularne ćwiczenia zmniejszają ból przewlekły. Pierwsze tygodnie z większym zapasem, ciężar w górę dopiero, gdy ból jest stabilny.':
    'Low back pain: regular exercise reduces chronic pain. Leave more reps in reserve in the first weeks; increase the load only once the pain is stable.',
  'Głębokość do granicy bez bólu, np. do skrzyni. Schodź niżej z tygodnia na tydzień.': 'Depth to your pain-free limit, e.g. to a box. Go lower week by week.',
  'Krótszy zakres na start. Kolano nad stopą.': 'Shorter range to start. Knee over the foot.',
  'Kolano: trening siłowy i rower zmniejszają ból w chorobie zwyrodnieniowej. Cardio najlepiej na rowerze.':
    'Knee: strength training and cycling reduce osteoarthritis pain. Cardio is best on a bike.',
  'Łokcie ok. 45° od tułowia, zakres bez bólu.': 'Elbows about 45° from the torso, pain-free range.',
  'Zakres bez bólu. Jeśli wis boli, ściąganie gumy z góry albo podciąganie z podparciem nóg.':
    'Pain-free range. If hanging hurts, band pull-downs or pull-ups with your feet supported.',
  'Bark: ćwiczenia z kontrolą ruchu łopatki i stopniowo większym oporem pomagają przy bólu stożka rotatorów. Dodaj rotację zewnętrzną z gumą 2–3 × 15 na koniec treningu.':
    'Shoulder: exercises with shoulder-blade control and gradually more resistance help rotator cuff pain. Add band external rotations, 2–3 × 15, at the end of the session.',
  'Nie wstrzymuj oddechu: wydech przy wysiłku.': 'Don’t hold your breath: breathe out on the effort.',
  'Nadciśnienie: siłowo do 80% maksimum, zawsze z zapasem powtórzeń i bez wstrzymywania oddechu. Ćwiczenia wytrzymałościowe i izometryczne (np. deska, ściskanie) obniżają ciśnienie skurczowe.':
    'High blood pressure: strength work up to 80% of max, always with reps in reserve and without holding your breath. Endurance and isometric exercise (e.g. plank, hand grip) lower systolic pressure.',
  'Tempo, przy którym da się rozmawiać. Bez wstrzymywania oddechu.': 'A pace at which you can talk. No breath-holding.',
  'Ciąża: co najmniej 150 minut umiarkowanego ruchu w tygodniu, w tym trening siłowy. Bez ćwiczeń do upadku i bez leżenia na plecach, jeśli pojawiają się zawroty głowy lub mdłości.':
    'Pregnancy: at least 150 minutes of moderate activity a week, including strength training. No training to failure, and no lying on your back if you get dizzy or nauseous.',
  'Ćwiczenia zmniejszają przewlekły ból krzyża w porównaniu z brakiem leczenia.': 'Exercise reduces chronic low back pain compared with no treatment.',
  'Hayden i in. 2021, Cochrane': 'Hayden et al. 2021, Cochrane',
  'Trening siłowy, rower, joga i ćwiczenia w wodzie zmniejszają ból w chorobie zwyrodnieniowej kolana.':
    'Strength training, cycling, yoga and water exercise reduce pain in knee osteoarthritis.',
  'Mo i in. 2023, Orthop J Sports Med': 'Mo et al. 2023, Orthop J Sports Med',
  'Ćwiczenia z oporem po endoprotezie kolana poprawiają siłę i zmniejszają ból.': 'Resistance exercise after knee replacement improves strength and reduces pain.',
  'Wei i in. 2024, BMC Musculoskelet Disord': 'Wei et al. 2024, BMC Musculoskelet Disord',
  'Programy z kontrolą ruchu zmniejszają niepełnosprawność przy bólu stożka rotatorów.': 'Motor-control programmes reduce disability in rotator cuff pain.',
  'Lafrance i in. 2024, JOSPT': 'Lafrance et al. 2024, JOSPT',
  'Ćwiczenia aerobowe i izometryczne obniżają ciśnienie skurczowe u osób z nadciśnieniem.':
    'Aerobic and isometric exercise lower systolic pressure in people with hypertension.',
  'Gao i in. 2023, Front Public Health': 'Gao et al. 2023, Front Public Health',
  'Aktywność w ciąży, w tym siłowa, bez przeciwwskazań: korzyści dla matki i dziecka.':
    'Activity in pregnancy, including strength work, without contraindications: benefits for mother and baby.',
  'Mottola i in. 2018, JOGC': 'Mottola et al. 2018, JOGC',
  'nogi i biodra': 'legs and hips',
  wypychanie: 'push',
  przyciąganie: 'pull',
  'Masa mięśniowa': 'Muscle mass',
  'Technika i sprawność': 'Technique and fitness',
  Początkujący: 'Beginner',
  Średniozaawansowany: 'Intermediate',
  Zaawansowany: 'Advanced',
  'dzień ciężki': 'heavy day',
  'dzień średni': 'medium day',
  'dzień lekki': 'light day',
  'Całe ciało A': 'Full body A',
  'Całe ciało B': 'Full body B',
  'Całe ciało C': 'Full body C',
  Dół: 'Lower',
  Góra: 'Upper',
  'Całe ciało': 'Full body',
  'Rozgrzewka: 2–3 serie z rosnącym ciężarem, 5 → 3 → 1 powtórzeń, bez zmęczenia.': 'Warm-up: 2–3 sets with rising load, 5 → 3 → 1 reps, without fatigue.',
  'Rozgrzewka: pusty gryf × 8, {0}.': 'Warm-up: empty bar × 8, {0}.',
  'Tempo 3 s w dół, krótka pauza, płynnie w górę. Nagraj jedną serię.': 'Tempo 3 s down, short pause, smoothly up. Film one set.',
  'Jeśli nie zrobisz tylu powtórzeń: guma oporowa albo powolne opuszczanie (3–5 s) z podskoku.':
    'If you can’t do that many reps: a resistance band, or slow negatives (3–5 s) from a jump.',
  'Za łatwe przy zapasie powtórzeń: nogi na podwyższeniu albo plecak z obciążeniem.': 'Too easy for the reps in reserve: feet elevated or a weighted backpack.',
  'Po treningu siłowym, spokojne tempo, w którym da się rozmawiać (strefa 2). Rower: mniej obciąża kolana niż bieganie.':
    'After strength training, an easy conversational pace (zone 2). Cycling: easier on the knees than running.',
  'Po treningu siłowym, spokojne tempo, w którym da się rozmawiać (strefa 2). Najlepiej rower: mniej koliduje z przyrostem mięśni niż bieganie.':
    'After strength training, an easy conversational pace (zone 2). Ideally cycling: it interferes less with muscle growth than running.',
  'Po treningu siłowym, spokojne tempo, w którym da się rozmawiać (strefa 2).': 'After strength training, an easy conversational pace (zone 2).',
  'Ciężar dnia: jeśli pierwsze powtórzenie jest szybsze niż górna granica docelowej prędkości, dodaj 2,5–5%. ':
    'Load of the day: if the first rep is faster than the top of the target velocity, add 2.5–5%. ',
  'Jeśli wolniejsze niż dolna, odejmij 5%. Forma zmienia się z dnia na dzień i plan ma to uwzględniać.':
    'If it’s slower than the bottom, take off 5%. Readiness changes day to day and the plan should allow for it.',
  'Więcej serii w tygodniu daje więcej mięśni i siły, ale z malejącym zyskiem.': 'More weekly sets give more muscle and strength, with diminishing returns.',
  'Pelland i in. 2026, Sports Med': 'Pelland et al. 2026, Sports Med',
  'Dokładanie serii w jednym treningu daje coraz mniej, więc objętość rozkładamy na dni.':
    'Adding sets within one session gives less and less, so volume is spread across days.',
  'Remmert i in. 2026, Sports Med': 'Remmert et al. 2026, Sports Med',
  'Każdy wzorzec ruchu co najmniej 2× w tygodniu: siła rośnie z częstotliwością.': 'Each movement pattern at least 2× a week: strength rises with frequency.',
  'Schoenfeld i in. 2019, J Sports Sci': 'Schoenfeld et al. 2019, J Sports Sci',
  'Mięśnie rosną tym bardziej, im bliżej upadku kończysz serię; siła rośnie podobnie w szerokim zakresie RIR.':
    'Muscles grow more the closer to failure you end a set; strength gains are similar across a wide range of RIR.',
  'Robinson i in. 2024, Sports Med': 'Robinson et al. 2024, Sports Med',
  'Spadek prędkości w serii mierzy zmęczenie; niższy próg dla siły, wyższy dla masy.':
    'Velocity loss within a set measures fatigue; a lower threshold for strength, a higher one for muscle mass.',
  'Jukic i in. 2023, Sports Med': 'Jukic et al. 2023, Sports Med',
  'Dni ciężki, średni i lekki dają więcej siły u trenujących; u początkujących nie ma różnicy.':
    'Heavy, medium and light days build more strength in trained lifters; in beginners there is no difference.',
  'Moesgaard i in. 2022, Sports Med': 'Moesgaard et al. 2022, Sports Med',
  'Dłuższe przerwy lekko sprzyjają masie mięśni nóg i rąk.': 'Longer rests slightly favour leg and arm muscle growth.',
  'Singer i in. 2024, Front Sports Act Living': 'Singer et al. 2024, Front Sports Act Living',
  'Bieganie może hamować przyrost mięśni bardziej niż rower, dlatego przy celu „masa” polecamy rower.':
    'Running may blunt muscle growth more than cycling, so for the “muscle mass” goal we recommend cycling.',
  'Lundberg i in. 2022, Sports Med': 'Lundberg et al. 2022, Sports Med',
};
export default PLAN;

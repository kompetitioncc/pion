// English for the analysis engine: exercise rules, posture checks, velocity and analyser warnings.
const ENGINE: Record<string, string> = {
  // exercises.ts
  Jednonóż: 'Single leg',
  'Wypychanie poziome': 'Horizontal push',
  'Wypychanie pionowe': 'Vertical push',
  'Przyciąganie poziome': 'Horizontal pull',
  'Przyciąganie pionowe': 'Vertical pull',
  'Kontrola opuszczania': 'Lowering control',
  'Faza ekscentryczna {0}: {1} pod kontrolą.': 'Eccentric phase {0}: {1} under control.',
  'Opuszczanie trwa {0}. Celuj w {1} lub dłużej: wolniejsza faza ekscentryczna daje więcej kontroli i bodźca.':
    'Lowering takes {0}. Aim for {1} or longer: a slower eccentric gives more control and more stimulus.',
  'Przysiad ze sztangą, hantlami lub bez obciążenia': 'Squat with a barbell, dumbbells or bodyweight',
  'Telefon na wysokości bioder, 2,5–3 m z boku. Całe ciało w kadrze, łącznie ze stopami.':
    'Phone at hip height, 2.5–3 m to the side. Whole body in frame, feet included.',
  biodra: 'hips',
  Głębokość: 'Depth',
  'udo {0} nad poziomem': 'thigh {0} above parallel',
  'udo {0} pod poziomem': 'thigh {0} below parallel',
  'Biodra schodzą poniżej linii kolan: pełna głębokość.': 'Hips drop below the knees: full depth.',
  'Udo w poziomie: przysiad do równoległej.': 'Thigh parallel: a parallel squat.',
  'Udo zatrzymuje się {0} nad poziomem. Zejdź kilka centymetrów niżej, jeśli mobilność pozwala.':
    'The thigh stops {0} above parallel. Go a few centimetres lower if your mobility allows.',
  'Płytki przysiad: udo {0} nad poziomem. Zmniejsz ciężar i pracuj w pełnym zakresie.':
    'Shallow squat: thigh {0} above parallel. Reduce the load and work through the full range.',
  'biodra na {0} wysokości': 'hips at {0} of height',
  'Zejście na pełną głębokość.': 'Full-depth descent.',
  'Za płytko. Z tego ujęcia głębokość jest szacunkowa: dla pewności nagraj serię z boku.':
    'Too shallow. Depth is approximate from this angle: film a set from the side to be sure.',
  'Tułów a piszczele': 'Torso vs shins',
  'Tułów i piszczele pracują niemal równolegle.': 'Torso and shins stay almost parallel.',
  'Tułów pochyla się o {0}° bardziej niż piszczele: klatka opada. Napnij górę pleców i prowadź łokcie pod gryf. Przy przysiadzie z nisko położoną sztangą większy skłon jest naturalny.':
    'The torso leans {0}° more than the shins: the chest is dropping. Brace your upper back and drive the elbows under the bar. With a low-bar squat, more lean is natural.',
  'Pięty na podłodze': 'Heels down',
  'pięty na ziemi': 'heels down',
  'pięta w górę o {0} goleni': 'heel up by {0} of shin length',
  'Ciężar na całej stopie, pięty zostają na ziemi.': 'Weight over the whole foot; heels stay down.',
  'Pięty odrywają się od podłogi. Przenieś ciężar na środek stopy; jeśli brakuje mobilności w stawie skokowym, podłóż niskie podkładki pod pięty.':
    'Heels lift off the floor. Shift your weight to mid-foot; if ankle mobility is limiting, put small plates under your heels.',
  'Kolana nad stopami': 'Knees over feet',
  'rozstaw kolan {0} stóp': 'knee width {0} of foot width',
  'Kolana idą w linii stóp.': 'Knees track over the feet.',
  'Kolana uciekają do środka przy wstawaniu (koślawienie). Myśl o „rozsuwaniu podłogi” stopami i wypychaniu kolan na zewnątrz.':
    'Knees cave in on the way up (valgus). Think about “spreading the floor” with your feet and pushing the knees out.',
  Symetria: 'Symmetry',
  'przesunięcie {0} szer. bioder': 'shift {0} of hip width',
  'Biodra zostają nad środkiem stóp.': 'Hips stay centred over the feet.',
  'Biodra uciekają w bok. Sprawdź, czy jedna strona nie przejmuje pracy; pomaga trening jednonóż.':
    'Hips shift to one side. Check whether one side is taking over; single-leg work helps.',
  zejście: 'descent',
  'Martwy ciąg rumuński': 'Romanian deadlift',
  'Zawias biodrowy ze sztangą lub hantlami': 'Hip hinge with a barbell or dumbbells',
  'Kamera dokładnie z boku, na wysokości bioder. Widoczne stopy, kolana i głowa.':
    'Camera exactly side-on, at hip height. Feet, knees and head visible.',
  'Kąt biodra': 'Hip angle',
  'ciężar (nadgarstki)': 'load (wrists)',
  'Zakres zawiasu': 'Hinge range',
  'Pełny zawias: biodro zgięte do {0}.': 'Full hinge: hip flexed to {0}.',
  'Krótki zakres (biodro {0}). Odsuń biodra dalej w tył; schodź tak nisko, jak pozwala napięcie z tyłu ud przy prostych plecach.':
    'Short range (hip {0}). Push your hips further back; go as low as your hamstrings allow with a flat back.',
  'Ugięcie kolan': 'Knee bend',
  'Kolana lekko ugięte i stałe, praca idzie z bioder.': 'Knees slightly bent and fixed; the work comes from the hips.',
  'Kolana zginają się do {0}: ruch zamienia się w przysiad. Ustaw lekkie ugięcie na starcie i nie zmieniaj go.':
    'Knees bend to {0}: the movement turns into a squat. Set a slight bend at the start and keep it.',
  'Kolana całkowicie zablokowane. Zostaw lekkie ugięcie, żeby odciążyć tył kolan.':
    'Knees fully locked. Keep a slight bend to take stress off the back of the knees.',
  'Ciężar przy nogach': 'Load close to the legs',
  '{0} dł. nogi od śródstopia': '{0} of leg length from mid-foot',
  'Ciężar jedzie blisko nóg, nad środkiem stopy.': 'The load travels close to the legs, over mid-foot.',
  'Ciężar odjeżdża od nóg i obciąża dolny odcinek pleców. Ściągnij łopatki i „przeciągaj” gryf po udach.':
    'The load drifts away from the legs and loads the lower back. Pull your shoulder blades back and “drag” the bar along your thighs.',
  'Głowa w linii': 'Head in line',
  'Szyja w przedłużeniu tułowia.': 'Neck in line with the torso.',
  'Głowa zadarta do lustra. Patrz w podłogę ok. 2 m przed sobą, broda lekko schowana.':
    'Head cranked up to the mirror. Look at the floor about 2 m ahead, chin slightly tucked.',
  'Wyprost na górze': 'Lockout at the top',
  'Pełny wyprost bioder między powtórzeniami.': 'Full hip extension between reps.',
  'Biodra nie dochodzą do pełnego wyprostu. Na górze napnij pośladki, bez odchylania tułowia w tył.':
    'Hips don’t reach full extension. Squeeze your glutes at the top without leaning back.',
  'Martwy ciąg': 'Deadlift',
  'Klasyczny, sztanga z podłogi': 'Conventional, bar from the floor',
  'Kamera z boku, lekko z przodu (ok. 30–45°), żeby talerz nie zasłaniał nóg i rąk. Telefon na wysokości kolan, 3–4 m od sztangi, cała sylwetka z głową w kadrze.':
    'Camera to the side, slightly in front (about 30–45°), so the plate doesn’t hide your legs and arms. Phone at knee height, 3–4 m from the bar, whole body including the head in frame.',
  'Wysokość sztangi': 'Bar height',
  'sztanga (dłonie)': 'bar (hands)',
  'Sztanga nad śródstopiem': 'Bar over mid-foot',
  'Sztanga jedzie pionowo, blisko nóg, nad środkiem stopy.': 'The bar travels vertically, close to the legs, over mid-foot.',
  'Sztanga odjeżdża od nóg. Przed ruchem „złam” gryf w dłoniach, ściągnij łopatki i prowadź sztangę po goleniach i udach.':
    'The bar drifts away from the legs. Before the pull, “bend” the bar in your hands, pull your shoulder blades back and drag the bar up your shins and thighs.',
  'Biodra i klatka razem': 'Hips and chest together',
  'plecy pochylone o {0}': 'back leaning {0}',
  'Biodra i klatka idą w górę razem, plecy trzymają kąt do kolan.': 'Hips and chest rise together; the back holds its angle until the knees.',
  'Biodra uciekają w górę szybciej niż klatka i ciąg przechodzi na plecy. Przed oderwaniem napnij najszersze i „pchaj podłogę” nogami.':
    'Hips shoot up faster than the chest and the pull moves onto your back. Before the bar leaves the floor, tighten your lats and “push the floor away” with your legs.',
  'Pełny wyprost': 'Full lockout',
  'Pełny wyprost bioder i kolan na górze.': 'Hips and knees fully extended at the top.',
  'Na górze brakuje wyprostu bioder. Dokończ ruch pośladkami, aż staniesz prosto.':
    'Hip extension is missing at the top. Finish with your glutes until you are standing tall.',
  'Bez odchylania na górze': 'No leaning back at the top',
  'tułów {0} za pionem': 'torso {0} past vertical',
  'Na górze stoisz prosto, bez przeprostu w lędźwiach.': 'You stand tall at the top, without overextending your lower back.',
  'Odchylasz się za pion na górze. Zatrzymaj ruch w pozycji stojącej, napinając pośladki i brzuch.':
    'You lean back past vertical at the top. Stop in a standing position, squeezing your glutes and abs.',
  'Głowa mocno zadarta. Wzrok w podłogę kilka metrów przed sobą.': 'Head tilted far back. Look at the floor a few metres ahead.',
  Pompka: 'Push-up',
  'Klasyczna pompka na dłoniach': 'Standard push-up on the hands',
  'Telefon na podłodze, 2 m z boku. Widoczne całe ciało od dłoni do stóp.': 'Phone on the floor, 2 m to the side. Whole body visible from hands to feet.',
  'Kąt łokcia': 'Elbow angle',
  barki: 'shoulders',
  'łokieć {0}': 'elbow {0}',
  'Klatka schodzi nisko, łokieć {0}.': 'Chest goes low, elbow {0}.',
  'Łokieć zgina się tylko do {0}. Schodź, aż klatka będzie kilka centymetrów nad podłogą; jeśli brakuje siły, oprzyj dłonie wyżej.':
    'The elbow only bends to {0}. Go down until your chest is a few centimetres off the floor; if strength is lacking, put your hands on something higher.',
  'Linia ciała': 'Body line',
  opad: 'sag',
  uniesienie: 'pike',
  'Ciało w jednej linii od barków do kostek.': 'Body in one line from shoulders to ankles.',
  'Biodra opadają ({0} od linii). Napnij brzuch i pośladki, jakbyś trzymał deskę.':
    'Hips sag ({0} off the line). Brace your abs and glutes as if holding a plank.',
  'Biodra za wysoko ({0} od linii). Opuść je do linii barków i kostek.': 'Hips too high ({0} off the line). Lower them into line with shoulders and ankles.',
  'Pełny wyprost rąk w każdym powtórzeniu.': 'Arms fully straight on every rep.',
  'Ręce nie prostują się do końca. Dokończ każde powtórzenie na górze.': 'Arms don’t fully straighten. Finish every rep at the top.',
  'Wyciskanie nad głowę': 'Overhead press',
  'Stojąc, sztanga lub hantle': 'Standing, barbell or dumbbells',
  'Najlepiej dwa nagrania: z przodu (symetria rąk) i z boku (tułów, tor ciężaru). Kamera na wysokości klatki.':
    'Ideally two videos: from the front (arm symmetry) and from the side (torso, load path). Camera at chest height.',
  'Wysokość dłoni': 'Hand height',
  'ciężar (dłonie)': 'load (hands)',
  'Wyprost łokci': 'Elbow lockout',
  'Pełny wyprost nad głową.': 'Full lockout overhead.',
  'Ręce zatrzymują się przy {0}. Dociśnij ciężar do pełnego wyprostu, głowa „przechodzi” pod ramionami.':
    'Arms stop at {0}. Press to full lockout, with your head coming “through” under your arms.',
  'Symetria rąk': 'Arm symmetry',
  'różnica {0}': 'difference {0}',
  'Obie ręce prostują się tak samo.': 'Both arms straighten equally.',
  'Różnica wyprostu łokci między stronami: {0}. Jedna ręka kończy ruch wcześniej; sprawdź, czy ciężar nie przechyla się na mocniejszą stronę.':
    'Elbow extension differs between sides: {0}. One arm finishes earlier; check the load isn’t tipping towards your stronger side.',
  'Przedramiona w pionie': 'Forearms vertical',
  'Przedramiona pionowo pod ciężarem przez cały ruch.': 'Forearms vertical under the load throughout.',
  'Przedramiona odchylają się o {0} od pionu. Trzymaj nadgarstki dokładnie nad łokciami, wtedy siła idzie prosto w górę.':
    'Forearms tilt {0} from vertical. Keep your wrists directly over your elbows so the force goes straight up.',
  'Wariant dolnej pozycji': 'Bottom position variant',
  'łokcie poniżej barków': 'elbows below shoulders',
  'łokcie na wysokości barków': 'elbows at shoulder height',
  'Głęboki wariant: łokcie schodzą poniżej barków. To poprawna odmiana, większy zakres dla barków.':
    'Deep variant: elbows go below the shoulders. This is a valid variation with more shoulder range.',
  'Krótszy wariant: łokcie zatrzymują się na wysokości barków. To poprawna odmiana, mniej obciąża stawy barkowe.':
    'Shorter variant: elbows stop at shoulder height. This is a valid variation that puts less load on the shoulder joints.',
  'Tułów stabilny': 'Stable torso',
  'Tułów pionowo, bez nadmiernego wygięcia w lędźwiach.': 'Torso upright, without excessive arching of the lower back.',
  'Tułów odchyla się w tył o {0}, lędźwie przejmują pracę. Napnij pośladki i brzuch, żebra w dół.':
    'The torso leans back {0} and the lower back takes over. Squeeze glutes and abs, ribs down.',
  'Tor nad środkiem stopy': 'Path over mid-foot',
  '{0} dł. ręki od pionu': '{0} of arm length from vertical',
  'Na górze ciężar stoi nad środkiem stopy.': 'At the top, the load sits over mid-foot.',
  'Na górze ciężar jest przed linią środka stopy. Przesuń go nad głowę, w linię barków i bioder.':
    'At the top, the load is in front of mid-foot. Move it over your head, in line with shoulders and hips.',
  'Bez pomocy nóg': 'No leg drive',
  'Nogi proste, pracują tylko ręce i barki.': 'Legs straight; only arms and shoulders work.',
  'Kolana się uginają, nogi pomagają wypchnąć ciężar (push press). Jeśli to ma być ścisłe wyciskanie, zablokuj kolana.':
    'The knees bend and the legs help drive the load (push press). For a strict press, lock your knees.',
  'opuszczanie ciężaru': 'lowering the load',
  Wykrok: 'Lunge',
  'Wykrok w przód, w tył lub w miejscu': 'Forward, reverse or split-stance lunge',
  'Kamera z boku, na wysokości bioder, tak by obie nogi były widoczne w kroku.': 'Camera to the side, at hip height, with both legs visible in the stance.',
  'Kąt przedniego kolana': 'Front knee angle',
  'przednie kolano {0}': 'front knee {0}',
  'Pełne zejście, przednie kolano {0}.': 'Full descent, front knee {0}.',
  'Przednie kolano zgina się tylko do {0}. Opuść tylne kolano niemal do podłogi.': 'The front knee only bends to {0}. Lower your back knee almost to the floor.',
  'Tułów w pionie': 'Torso upright',
  'Tułów prosto nad biodrami.': 'Torso straight over the hips.',
  'Tułów pochyla się o {0}. Jeśli to nie jest celowy wariant na pośladki, trzymaj klatkę wysoko i schodź pionowo w dół.':
    'The torso leans {0}. Unless it’s a deliberate glute-focused variant, keep your chest up and go straight down.',
  'Kolano nad stopą': 'Knee over foot',
  'Przednie kolano prowadzone nad stopą.': 'Front knee tracks over the foot.',
  'Przednie kolano ucieka w bok. Prowadź je w linii drugiego palca stopy.': 'The front knee drifts sideways. Track it in line with your second toe.',
  'Przysiad przedni': 'Front squat',
  'Sztanga z przodu, na barkach': 'Bar in front, on the shoulders',
  'Telefon na wysokości bioder, 2,5–3 m z boku. Całe ciało w kadrze, łokcie widoczne.': 'Phone at hip height, 2.5–3 m to the side. Whole body in frame, elbows visible.',
  'Tułów pionowo': 'Torso upright',
  'Tułów stoi wyżej niż piszczele: sztanga zostaje nad środkiem stopy.': 'The torso stays more upright than the shins: the bar stays over mid-foot.',
  'Tułów pochyla się o {0}° bardziej niż piszczele i sztanga zaczyna zjeżdżać z barków. Prowadź łokcie w górę i do przodu, kolana wypychaj nad palce.':
    'The torso leans {0}° more than the shins and the bar starts to roll off your shoulders. Drive your elbows up and forward and push your knees over your toes.',
  'Łokcie wysoko': 'Elbows high',
  'ramię {0} pod poziomem': 'upper arm {0} below horizontal',
  'Łokcie wysoko przez całe wstawanie, sztanga leży na barkach.': 'Elbows stay high all the way up; the bar rests on the shoulders.',
  'Łokcie opadają (ramię {0} pod poziomem), góra pleców się zaokrągla. Na wyjściu z dołu myśl „łokcie do sufitu”.':
    'Elbows drop (upper arm {0} below horizontal) and the upper back rounds. Coming out of the hole, think “elbows to the ceiling”.',
  'Przysiad bułgarski': 'Bulgarian split squat',
  'Tylna stopa na ławce, hantle lub bez': 'Rear foot on a bench, with or without dumbbells',
  'Kamera z boku, na wysokości bioder, 2,5 m. W kadrze ławka i obie stopy.': 'Camera to the side, at hip height, 2.5 m. Bench and both feet in frame.',
  'Przednie kolano zgina się tylko do {0}. Schodź, aż udo będzie w poziomie; jeśli tylne biodro to blokuje, obniż ławkę.':
    'The front knee only bends to {0}. Go down until the thigh is parallel; if your rear hip stops you, use a lower bench.',
  'Pochylenie tułowia': 'Torso lean',
  'Tułów lekko pochylony nad przednią nogą: tak ma być.': 'Torso slightly forward over the front leg: as it should be.',
  'Tułów pochyla się o {0}. Niewielki skłon przenosi pracę na pośladek, ale tak duży zabiera równowagę. Stań dalej od ławki i trzymaj klatkę wyżej.':
    'The torso leans {0}. A slight lean shifts work to the glute, but this much costs balance. Stand further from the bench and keep your chest higher.',
  'Przednie kolano ucieka do środka. Prowadź je w linii drugiego palca stopy.': 'The front knee caves in. Track it in line with your second toe.',
  'Wyciskanie leżąc': 'Bench press',
  'Sztanga na ławce płaskiej': 'Barbell on a flat bench',
  'Kamera dokładnie z boku ławki, na jej wysokości, 2–2,5 m. W kadrze dłonie na gryfie, biodra i stopy.':
    'Camera exactly side-on to the bench, at bench height, 2–2.5 m. Hands on the bar, hips and feet in frame.',
  'Do klatki': 'To the chest',
  '{0} dł. ręki nad barkiem': '{0} of arm length above the shoulder',
  'Sztanga schodzi do klatki w każdym powtórzeniu.': 'The bar comes down to the chest on every rep.',
  'Sztanga zatrzymuje się nad klatką. Opuszczaj ją do dolnej części mostka; krótszy zakres to mniej pracy dla klatki.':
    'The bar stops above the chest. Lower it to your lower sternum; a shorter range means less work for the chest.',
  'Pełny wyprost łokci między powtórzeniami.': 'Elbows fully locked between reps.',
  'Łokcie nie prostują się do końca. Dociśnij sztangę do pełnego wyprostu.': 'Elbows don’t fully straighten. Press the bar to full lockout.',
  'Przedramię w pionie': 'Forearm vertical',
  'Na dole przedramię stoi pionowo pod sztangą: siła idzie prosto w górę.': 'At the bottom the forearm is vertical under the bar: the force goes straight up.',
  'Na dole przedramię jest pochylone: sztanga dotyka klatki za wysoko albo za nisko względem łokci. Szukaj miejsca, w którym nadgarstek jest dokładnie nad łokciem.':
    'At the bottom the forearm is tilted: the bar touches the chest too high or too low relative to the elbows. Find the spot where the wrist is directly over the elbow.',
  'Sztanga nad barkiem': 'Bar over the shoulder',
  '{0} dł. ręki od barku': '{0} of arm length from the shoulder',
  'Na górze sztanga stoi nad stawem barkowym.': 'At the top, the bar sits over the shoulder joint.',
  'Na górze sztanga jest przesunięta względem barków. Kończ ruch z gryfem nad barkami, wtedy łatwiej go utrzymać.':
    'At the top, the bar is off the shoulders. Finish with the bar over your shoulders, where it’s easier to hold.',
  'Biodra na ławce': 'Hips on the bench',
  'biodra w górę o {0} dł. nogi': 'hips up by {0} of leg length',
  'Pośladki zostają na ławce, napęd z nóg idzie w podłogę.': 'Glutes stay on the bench; leg drive goes into the floor.',
  'Biodra odrywają się od ławki. Pchaj stopami w podłogę w stronę głowy, ale pośladki trzymaj na ławce.':
    'Hips lift off the bench. Push your feet into the floor towards your head, but keep your glutes on the bench.',
  'opuszczanie sztangi': 'lowering the bar',
  'Wiosłowanie sztangą': 'Barbell row',
  'W opadzie tułowia, nachwytem lub podchwytem': 'Bent over, overhand or underhand grip',
  'Kamera z boku, na wysokości bioder, 2,5–3 m. W kadrze głowa, dłonie i stopy.': 'Camera to the side, at hip height, 2.5–3 m. Head, hands and feet in frame.',
  'Pełne przyciągnięcie': 'Full pull',
  'Sztanga dochodzi do brzucha, łokcie za linią tułowia.': 'The bar reaches the stomach, elbows behind the torso.',
  'Łokieć zgina się tylko do {0}: sztanga nie dochodzi do tułowia. Zmniejsz ciężar i ciągnij łokcie za plecy.':
    'The elbow only bends to {0}: the bar doesn’t reach the torso. Reduce the load and pull your elbows behind you.',
  'Tułów nieruchomo': 'Torso still',
  'tułów {0} o {1}': 'torso {0} by {1}',
  'w górę': 'up',
  'w dół': 'down',
  'Tułów stoi w miejscu, pracują plecy i ręce.': 'The torso stays put; back and arms do the work.',
  'Tułów podnosi się o {0} przy każdym ciągnięciu: ruch robią biodra, nie plecy. Zmniejsz ciężar.':
    'The torso rises {0} on every pull: the hips are doing the movement, not the back. Reduce the load.',
  'Tułów opada o {0}. Napnij brzuch i trzymaj stały kąt w biodrach.': 'The torso drops {0}. Brace your abs and hold a constant hip angle.',
  'Opad tułowia': 'Torso angle',
  'tułów {0} od pionu': 'torso {0} from vertical',
  'Tułów pochylony o {0}: sztanga ciągnięta w stronę bioder, pracują plecy.': 'Torso leaning {0}: the bar is pulled towards the hips and the back works.',
  'Tułów prawie pionowo ({0}). Ruch przechodzi w szrugsy; pochyl się mocniej, z biodrami w tył.':
    'Torso almost upright ({0}). The movement turns into a shrug; lean further forward with your hips back.',
  'Wyprost na dole': 'Arms straight at the bottom',
  'Ręce prostują się na dole, pełny zakres.': 'Arms straighten at the bottom: full range.',
  'Ręce nie prostują się na dole. Opuszczaj sztangę do pełnego wyprostu łokci.': 'Arms don’t straighten at the bottom. Lower the bar until your elbows are straight.',
  Podciąganie: 'Pull-up',
  'Na drążku, nachwytem lub podchwytem': 'On a bar, overhand or underhand grip',
  'Kamera z przodu lub z boku, 2,5–3 m, nieco poniżej drążka. W kadrze drążek i stopy.':
    'Camera in front or to the side, 2.5–3 m, a little below the bar. Bar and feet in frame.',
  'Wysokość barków pod drążkiem': 'Shoulder height under the bar',
  'Broda nad drążkiem': 'Chin over the bar',
  'nos nad drążkiem': 'nose over the bar',
  'nos {0} dł. ręki pod drążkiem': 'nose {0} of arm length below the bar',
  'Broda przechodzi nad drążek.': 'The chin clears the bar.',
  'Broda zostaje pod drążkiem. Ciągnij łokcie w dół do żeber; jeśli brakuje siły, użyj gumy lub zrób wolne opuszczanie.':
    'The chin stays below the bar. Pull your elbows down to your ribs; if strength is lacking, use a band or do slow negatives.',
  'Pełny zwis': 'Dead hang',
  'Każde powtórzenie zaczyna się z prostych rąk.': 'Every rep starts from straight arms.',
  'Ręce nie prostują się na dole. Opuszczaj się do pełnego zwisu, inaczej zakres jest połowiczny.':
    'Arms don’t straighten at the bottom. Lower to a dead hang, otherwise it’s only half the range.',
  'Bez bujania': 'No swinging',
  'biodra {0} dł. nogi {1}': 'hips {0} of leg length {1}',
  'w przód': 'forward',
  'w tył': 'back',
  'Ciało wisi spokojnie, ciągną plecy i ręce.': 'The body hangs still; back and arms do the pulling.',
  'Biodra bujają się w przód i w tył: rozpęd zabiera pracę mięśniom. Napnij brzuch i pośladki, nogi trzymaj razem.':
    'Hips swing back and forth: momentum takes work away from the muscles. Brace abs and glutes and keep your legs together.',
  'Obie ręce pracują tak samo.': 'Both arms work equally.',
  'Na górze łokcie różnią się o {0}: jedna strona ciągnie więcej. Sprawdź chwyt i ustaw dłonie symetrycznie.':
    'At the top the elbows differ by {0}: one side pulls more. Check your grip and place your hands symmetrically.',
  'Hip thrust': 'Hip thrust',
  'Łopatki na ławce, sztanga na biodrach': 'Shoulder blades on a bench, bar across the hips',
  'Kamera dokładnie z boku, na wysokości ławki, 2–2,5 m. W kadrze barki, biodra, kolana i stopy.':
    'Camera exactly side-on, at bench height, 2–2.5 m. Shoulders, hips, knees and feet in frame.',
  'Pełny wyprost bioder': 'Full hip extension',
  'Na górze barki, biodra i kolana w jednej linii.': 'At the top, shoulders, hips and knees in one line.',
  'Biodra zatrzymują się przy {0}. Dociśnij pośladkami do linii barki–kolana, bez wyginania lędźwi.':
    'Hips stop at {0}. Drive with your glutes up to the shoulder–knee line, without arching your lower back.',
  'Piszczele w pionie': 'Shins vertical',
  'piszczel {0} od pionu': 'shin {0} from vertical',
  'Na górze piszczele pionowo: pracują głównie pośladki.': 'At the top the shins are vertical: mostly the glutes work.',
  'Stopy za blisko ławki, kolana wychodzą przed stopy i pracują uda. Odsuń stopy dalej.':
    'Feet too close to the bench; the knees go past the feet and the quads take over. Move your feet further out.',
  'Stopy za daleko od ławki, pracuje tył uda. Przysuń stopy bliżej.': 'Feet too far from the bench; the hamstrings take over. Bring your feet closer.',
  'Tułów prowadzi miednicę': 'Torso leads the pelvis',
  'głowa {0} od linii tułowia': 'head {0} off the torso line',
  'Broda lekko schowana, wzrok do przodu.': 'Chin slightly tucked, eyes forward.',
  'Głowa odchyla się w tył razem z ruchem. Patrz przed siebie, broda schowana: łatwiej utrzymać żebra w dół i nie przeprostować lędźwi.':
    'The head tips back with the movement. Look forward with your chin tucked: it’s easier to keep your ribs down and not overextend your lower back.',
  'opuszczanie bioder': 'lowering the hips',

  // posture.ts
  'Na zdjęciu nie widać całej sylwetki od uszu po kostki.': 'The photo doesn’t show the whole body from ears to ankles.',
  'To zdjęcie wygląda na zrobione z boku. Tu potrzebne jest zdjęcie przodem albo tyłem.':
    'This photo looks side-on. A front or back photo is needed here.',
  'Wysokość barków': 'Shoulder height',
  '{0} bark niżej o {1}°.': '{0} shoulder lower by {1}°.',
  Lewy: 'Left',
  Prawy: 'Right',
  'Barki na podobnej wysokości.': 'Shoulders at a similar height.',
  'Częste i zwykle bez znaczenia, np. u osób noszących torbę na jednym ramieniu. Ćwiczenia jednorącz pomogą wyrównać siłę stron.':
    'Common and usually harmless, e.g. in people who carry a bag on one shoulder. Single-arm exercises help even out strength between sides.',
  'Wysokość bioder': 'Hip height',
  '{0} biodro niżej o {1}°.': '{0} hip lower by {1}°.',
  Lewe: 'Left',
  Prawe: 'Right',
  'Biodra na podobnej wysokości.': 'Hips at a similar height.',
  'Sprawdź, czy stoisz z ciężarem równo na obu stopach. Jeśli różnica powtarza się na kolejnych zdjęciach, a do tego jeden bark jest wyżej, pokaż to fizjoterapeucie: przyczyną bywa różnica długości nóg albo skolioza.':
    'Check that your weight is evenly on both feet. If the difference shows up again in later photos and one shoulder is also higher, show it to a physiotherapist: the cause can be a leg-length difference or scoliosis.',
  'Przechylenie głowy': 'Head tilt',
  'Głowa przechylona o {0}° w {1} stronę.': 'Head tilted {0}° to the {1}.',
  lewą: 'left',
  prawą: 'right',
  'Głowa prosto.': 'Head straight.',
  'Tułów nad stopami': 'Torso over the feet',
  'Tułów przesunięty w {0} stronę względem stóp.': 'Torso shifted to the {0} relative to the feet.',
  'Tułów nad środkiem stóp.': 'Torso centred over the feet.',
  'Kolano {0}': 'Knee {0}',
  'Kolano schodzi do środka o {0}° (koślawość).': 'The knee angles inward by {0}° (valgus).',
  'Kolano odchodzi na zewnątrz o {0}° (szpotawość).': 'The knee angles outward by {0}° (varus).',
  'Kolano w linii biodra i kostki.': 'Knee in line with hip and ankle.',
  'Na stojąco to często budowa kości, a nie błąd. W przysiadzie Pion sprawdzi, czy kolana idą nad stopami.':
    'When standing this is often bone structure, not a fault. In the squat, Pion checks whether the knees track over the feet.',
  'Na zdjęciu nie widać całej sylwetki od ucha po kostkę.': 'The photo doesn’t show the whole body from ear to ankle.',
  'To zdjęcie wygląda na zrobione przodem. Tu potrzebne jest zdjęcie z boku.': 'This photo looks front-on. A side photo is needed here.',
  'Głowa nad barkami': 'Head over shoulders',
  'Głowa wysunięta do przodu: ucho {0}° przed linią barku.': 'Head forward: ear {0}° in front of the shoulder line.',
  'Ucho mniej więcej nad barkiem.': 'Ear roughly over the shoulder.',
  'U dorosłych wysunięta głowa wiąże się z bólem szyi, a ćwiczenia (wzmacnianie głębokich zginaczy szyi i mięśni między łopatkami) zmniejszają ją. Dodaj wiosłowanie do planu i cofanie brody 2 × 10 dziennie.':
    'In adults, forward head posture is linked to neck pain, and exercise (strengthening the deep neck flexors and the muscles between the shoulder blades) reduces it. Add rows to your plan and chin tucks 2 × 10 daily.',
  'Biodra względem linii pionu': 'Hips relative to the plumb line',
  'Biodra wysunięte przed linię barków i kostek, tułów odchylony do tyłu.': 'Hips pushed in front of the shoulder–ankle line, torso leaning back.',
  'Bark, biodro i kostka blisko jednej linii.': 'Shoulder, hip and ankle close to one line.',
  'Wzmacniaj mięśnie brzucha i pośladków (deska, hip thrust) i ćwicz stanie z ciężarem na całej stopie.':
    'Strengthen your abs and glutes (plank, hip thrust) and practise standing with your weight over the whole foot.',
  'Kolana w wyproście': 'Knees when straight',
  'Kolano przeprostowane o {0}°.': 'Knee hyperextended by {0}°.',
  'Kolano wyprostowane bez przeprostu.': 'Knee straight without hyperextension.',
  'Stój z lekko odblokowanymi kolanami. W ćwiczeniach kończ wyprost bez „zamykania” kolana.':
    'Stand with your knees slightly unlocked. In exercises, finish extension without “snapping” the knee back.',
  'Wysunięta głowa wiąże się z bólem szyi u dorosłych i starszych, ale nie u nastolatków.':
    'Forward head posture is linked to neck pain in adults and older people, but not in adolescents.',
  'Mahmoud i in. 2019, Curr Rev Musculoskelet Med': 'Mahmoud et al. 2019, Curr Rev Musculoskelet Med',
  'Ćwiczenia zmniejszają wysunięcie głowy i umiarkowanie zmniejszają ból szyi.': 'Exercise reduces forward head posture and moderately reduces neck pain.',
  'Sheikhhoseini i in. 2018, J Manipulative Physiol Ther': 'Sheikhhoseini et al. 2018, J Manipulative Physiol Ther',
  'Związek postawy w płaszczyźnie strzałkowej z bólem pleców jest niepewny; wytrzymałość mięśni tułowia wydaje się ważniejsza.':
    'The link between sagittal posture and back pain is uncertain; trunk muscle endurance appears to matter more.',
  'Potthoff i in. 2018, J Pediatr Rehabil Med': 'Potthoff et al. 2018, J Pediatr Rehabil Med',
  'Część cech postawy stojącej (wysunięta głowa, „sway-back”) wiąże się z bólem szyi u młodzieży; badania są przekrojowe.':
    'Some standing posture features (forward head, sway-back) are linked to neck pain in young people; the studies are cross-sectional.',
  'Wirth i in. 2018, Chiropr Man Therap': 'Wirth et al. 2018, Chiropr Man Therap',

  // vbt.ts
  'Siła maksymalna': 'Maximal strength',
  'ciężary powyżej ok. 90% maksimum': 'loads above about 90% of max',
  Siła: 'Strength',
  'ok. 60–75% maksimum, ruch dynamiczny': 'about 60–75% of max, explosive',
  'Siła i szybkość': 'Strength-speed',
  Szybkość: 'Speed',
  'lekki ciężar, maksymalnie szybko': 'light load, as fast as possible',
  'Spadek prędkości {0} to więcej niż {1} zalecane dla tego celu. Zakończ serię wcześniej albo zmniejsz ciężar: ostatnie powtórzenia głównie męczą.':
    'A velocity loss of {0} is more than the {1} recommended for this goal. End the set earlier or reduce the load: the last reps mostly add fatigue.',
  'Spadek prędkości {0}, nieco ponad {1} zalecane dla tego celu. W następnej serii skończ o powtórzenie wcześniej.':
    'Velocity loss {0}, slightly over the {1} recommended for this goal. Stop one rep earlier next set.',
  'Spadek prędkości tylko {0}. Dla przyrostu mięśni możesz zrobić 1–3 powtórzenia więcej (do ok. {1}).':
    'Velocity loss only {0}. For muscle growth you can do 1–3 more reps (up to about {1}).',
  'Spadek prędkości {0}: w normie dla tego celu (do {1}).': 'Velocity loss {0}: within range for this goal (up to {1}).',

  // analyzer.ts
  'Model nie widzi wyraźnie bioder, kolan i kostek na tym nagraniu, więc nie liczymy powtórzeń ani oceny, żeby nie pokazać przypadkowych liczb. ':
    'The model can’t see your hips, knees and ankles clearly in this video, so reps and score are not counted, to avoid showing random numbers. ',
  'Najczęstsze przyczyny: talerz lub sprzęt zasłania nogi, głowa albo stopy poza kadrem, słabe światło. ':
    'Most common causes: a plate or equipment hides the legs, head or feet out of frame, poor light. ',
  'Jak ustawić kamerę: {0}': 'How to place the camera: {0}',
  'Na {0}% klatek nie widać całej sylwetki. Odsuń telefon lub popraw oświetlenie.': 'The whole body isn’t visible in {0}% of frames. Move the phone back or improve the lighting.',
  'Kamera stoi pod kątem do ćwiczącego. Kąty w stawach są wtedy zniekształcone: ustaw telefon dokładnie z boku lub z przodu.':
    'The camera is at an angle to the lifter, which distorts joint angles: place the phone exactly side-on or front-on.',
  'To ćwiczenie oceniamy najlepiej z ujęcia {0}.': 'This exercise is best assessed when filmed {0}.',
  'Ujęcie pod kątem: wartości kątów są przybliżone.': 'Filmed at an angle: angle values are approximate.',
  'Niska liczba klatek ({0}/s): tempo i prędkość są mniej dokładne.': 'Low frame rate ({0}/s): tempo and velocity are less accurate.',
  'Nie wykryto pełnych powtórzeń. Sprawdź, czy wybrane ćwiczenie zgadza się z nagraniem i czy widać całe ciało.':
    'No full reps detected. Check that the selected exercise matches the video and that your whole body is visible.',
  'Pominięto {0} {1} (za mały zakres ruchu).': 'Skipped {0} {1} (range of motion too small).',
  'niepełne powtórzenie': 'partial rep',
  'niepełne powtórzenia': 'partial reps',
};
export default ENGINE;

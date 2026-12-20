/**
 * Kici-Shooter 67 - all the words: storybook narrator, kill feed, bot names + chat, morals, tips.
 * Pure data + pure functions; `rnd` parameters are floats in [0,1) supplied by the caller
 * (nothing in here calls Math.random, so the same inputs always give the same line).
 *
 * VOICE: a narrator of picture books for two-year-olds describing a deathmatch with total calm.
 * Very short declarative sentences, present tense, repetition, deadpan.
 *
 * Narrator grammar rule (Polish): names are arbitrary nicknames, so they only ever appear in the
 * NOMINATIVE and verbs are in the PRESENT TENSE (no gendered past tense, no declined names, no
 * adjectives or pronouns agreeing with a name). Label style ("Nadawca: {k}.") is fine.
 * Good: "{k} ma Miau-K 47. {v} ma problem."  Bad: "{k} zastrzelił {v}a", "{v} jest smutny".
 * The same goes for second person lines: no gendered forms ("jesteś smutnym kotkiem", not "jesteś smutny").
 *
 * Placeholders: {k} killer, {v} victim, {s} killer streak (kill lines), {n} player name (join / leave lines).
 */
import { KF, type KillCause, type L10n } from './types';

export type BotChatSituation = 'spawn' | 'kill' | 'death' | 'win' | 'lose' | 'idle' | 'true67' | 'poop' | 'greet' | 'vote';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Row = readonly [pl: string, en: string];
const bank = (rows: readonly Row[]): L10n[] => rows.map(([pl, en]) => ({ pl, en }));

function unit(rnd: number): number {
  if (!(rnd >= 0)) return 0; // also catches NaN
  return rnd >= 1 ? rnd - Math.floor(rnd) : rnd;
}

/** Deterministic pick: `rnd` in [0,1) selects an element (out of range values are wrapped). */
export function pick<T>(list: readonly T[], rnd: number): T {
  const i = Math.floor(unit(rnd) * list.length);
  return list[i < list.length ? i : list.length - 1];
}

function fillStr(s: string, vars: Record<string, string>): string {
  return s.replace(/\{([a-z])\}/g, (m, key: string) => (key in vars ? vars[key] : m));
}

/** Substitutes {x} placeholders in both languages, e.g. fillLine(pick(JOIN_LINES, rnd), { n: name }). */
export function fillLine(line: L10n, vars: Record<string, string>): L10n {
  return { pl: fillStr(line.pl, vars), en: fillStr(line.en, vars) };
}

// ---------------------------------------------------------------------------
// Kill narration: one pool per cause
// ---------------------------------------------------------------------------

const CAUSE_LINES: Record<KillCause, L10n[]> = {
  miauk47: bank([
    ['{k} ma Miau-K 47. {v} ma problem.', '{k} has a Meow-K 47. {v} has a problem.'],
    ['{k} sypie chrupki. {v} nie ma apetytu. Nie szkodzi.', '{k} serves kibble. {v} is not hungry. That is fine.'],
    ['Chrup, chrup, chrup. To {k} karmi. {v} ma już dość.', 'Crunch, crunch, crunch. {k} is serving. {v} has had enough.'],
    ['{k} ciągnie myszkę w dół. Chrupki lecą prosto. {v} leci do tyłu.', '{k} pulls the mouse down. The kibble flies straight. {v} flies backwards.'],
    ['Pora karmienia! {k} nakłada. {v} dostaje dokładkę. I jeszcze jedną.', 'Feeding time! {k} dishes it out. {v} gets seconds. And thirds.'],
    ['{k} strzela chrupkami. Trzydzieści chrupków. {v} łapie wszystkie. Niechcący.', '{k} fires kibble. Thirty pieces. {v} catches every one. By accident.'],
    ['Sucha karma jest zdrowa. Tak mówi {k}. {v} ma inne zdanie.', 'Dry food is healthy. {k} says so. {v} disagrees.'],
  ]),
  klebkomiot: bank([
    ['Kłębkomiot się kręci. {k} się cieszy. {v} już nie.', 'The Yarnstorm spins. {k} is happy. {v} no longer is.'],
    ['{k} ma dużo wełny. {v} wygląda teraz jak sweter.', '{k} has a lot of wool. {v} now looks like a sweater.'],
    ['Brrrrr, mówi Kłębkomiot. {v} nic nie mówi. {v} rozplątuje się w ciszy. {k} kręci dalej.', 'Brrrrr, says the Yarnstorm. {v} says nothing. {v} untangles in silence. {k} keeps spinning.'],
    ['{k} robi na drutach. Bardzo szybko. {v} to teraz szalik.', '{k} is knitting. Very fast. {v} is a scarf now.'],
    ['Sto pięćdziesiąt kłębków. {k} liczy na głos. {v} nie zdąża.', 'One hundred and fifty yarn balls. {k} counts out loud. {v} cannot keep up.'],
    ['Koty lubią kłębki. {v} od dzisiaj nie lubi. {k} wie dlaczego.', 'Cats love yarn. As of today {v} does not. {k} knows why.'],
  ]),
  psikacze: bank([
    ['Psik, psik, psik. {k} podlewa. {v} nie jest kwiatkiem. {v} moknie i tak.', 'Spritz, spritz, spritz. {k} is watering. {v} is not a plant. {v} gets wet anyway.'],
    ['{v} wchodzi na stół. Tak nie wolno. {k} ma dwa Psikacze.', '{v} climbs on the table. That is not allowed. {k} has two Spritzers.'],
    ['{k} psika lewą łapą. {k} psika prawą łapą. {v} kapie.', '{k} spritzes with the left paw. {k} spritzes with the right paw. {v} drips.'],
    ['Koty nie lubią wody. {k} o tym wie. {v} właśnie sobie przypomina.', 'Cats do not like water. {k} knows that. {v} is being reminded.'],
    ['A psik! To nie katar. To {k}. {v} idzie się suszyć.', 'Achoo! That is not a cold. That is {k}. {v} goes off to dry.'],
    ['Dwa Psikacze. Jeden mokry kot. {k} umie liczyć. {v} umie schnąć.', 'Two Spritzers. One wet cat. {k} can count. {v} can drip-dry.'],
  ]),
  laser: bank([
    ['{v} widzi czerwoną kropkę. {v} chce ją złapać. Kropka łapie pierwsza. Kropka to {k}.', '{v} sees a red dot. {v} wants to catch it. The dot catches first. The dot is {k}.'],
    ['Czerwona kropka siada na nosie. {v} robi zeza. {k} robi punkt.', 'The red dot lands on a nose. {v} goes cross-eyed. {k} scores.'],
    ['{k} siedzi daleko. {k} patrzy przez lunetę. {v} nie patrzy wcale. Błąd.', '{k} sits far away. {k} looks through the scope. {v} is not looking at all. Mistake.'],
    ['Nikt nigdy nie złapał kropki. {v} próbuje. Kropka wygrywa. Kropkę trzyma {k}.', 'Nobody has ever caught the dot. {v} tries. The dot wins. {k} holds the dot.'],
    ['Kropka jest tu. Kropka jest tam. Teraz kropkę ma {v}. {k} dziękuje za uwagę.', 'The dot is here. The dot is there. Now {v} has the dot. {k} thanks you for your attention.'],
    ['Pik. Jedno kliknięcie. {k} gasi wskaźnik. {v} gaśnie razem z nim.', 'Click. Just the one. {k} switches off the pointer. {v} switches off with it.'],
  ]),
  rybomiot: bank([
    ['{k} częstuje rybą. Ryba robi BUM. {v} nie prosi o dokładkę.', '{k} offers a fish. The fish goes BOOM. {v} does not ask for seconds.'],
    ['Nadawca: {k}. Odbiorca: {v}. Zawartość: ryba. Ryba robi BUM.', 'From: {k}. To: {v}. Contents: one fish. The fish goes BOOM.'],
    ['Pachnie jak w Wigilię. {k} podaje rybę. {v} wstaje od stołu. Szybko i wysoko.', 'It smells like Christmas Eve. {k} serves the fish. {v} leaves the table. Fast and high.'],
    ['{k} ma Rybomiot. {v} ma pecha. Ryba nie ma zdania.', '{k} has a Fish Launcher. {v} has bad luck. The fish has no opinion.'],
    ['{k} strzela rybą. Ryba leci łukiem. {v} podziwia łuk. Za długo.', '{k} fires a fish. The fish flies in an arc. {v} admires the arc. For too long.'],
    ['Dzieci i ryby głosu nie mają. Ta ryba ma. Mówi BUM. {k} wysyła. {v} słucha z bliska.', 'Fish should be seen and not heard. This one is heard. It says BOOM. {k} sends it. {v} listens up close.'],
  ]),
  drapaki: bank([
    ['Trzy gwiazdki. Ciach, ciach, ciach. {k} rzuca. {v} zbiera wszystkie trzy.', 'Three little stars. Swish, swish, swish. {k} throws. {v} collects all three.'],
    ['{k} jest cicho. Bardzo cicho. {v} nic nie słyszy. Potem też nic.', '{k} is quiet. Very quiet. {v} hears nothing. And then still nothing.'],
    ['Jest trzecia w nocy. Coś spada ze stołu. To nie szklanka. To {v}. {k} udaje, że śpi.', 'It is 3 AM. Something falls off the table. Not a glass. It is {v}. {k} pretends to be asleep.'],
    ['{k} ostrzy pazurki. Tym razem nie o kanapę. Kanapa oddycha z ulgą. {v} nie.', '{k} sharpens claws. Not on the sofa this time. The sofa is relieved. {v} is not.'],
    ['Gwiazdka z nieba! {v} myśli życzenie. Za późno. To Drapak. Pozdrawia {k}.', 'A shooting star! {v} makes a wish. Too late. It is a Scratcher. {k} says hi.'],
    ['{k} mówi: drap. {v} mówi: au. Koniec rozmowy.', '{k} says: scratch. {v} says: ow. End of conversation.'],
  ]),
  kapciomiot: bank([
    ['{k} ma kapcie. Dwie lufy kapci. {v} dostaje wychowanie.', '{k} has slippers. Two barrels of slippers. {v} gets some manners.'],
    ['A kto to widział, tak biegać po domu! {k} sięga po kapeć. {v} już nie biega.', 'Running in the house? Well, I never! {k} reaches for the slipper. {v} is not running anymore.'],
    ['{k} rzuca kapciem. Kapeć nigdy nie chybia. {v} wie o tym od teraz.', '{k} throws a slipper. The slipper never misses. {v} knows that as of now.'],
    ['{v} nie zjada szarlotki. {k} zdejmuje kapeć. Morał jest krótki.', '{v} does not finish the apple pie. {k} takes off a slipper. The moral is short.'],
    ['Bum, pierwszy kapeć. Bum, drugi kapeć. {k} chodzi teraz boso. {v} nie chodzi wcale.', 'Boom, first slipper. Boom, second slipper. {k} is barefoot now. {v} is not walking at all.'],
    ['{k} mówi: załóż kapcie, bo ciągnie od podłogi. {v} nie słucha. {v} dostaje kapcie. Ekspresem.', '{k} says: put your slippers on, the floor is cold. {v} does not listen. {v} gets the slippers. Express delivery.'],
    ['Nie ma, że boli. Jest kapeć. {k} wychowuje. {v} się wychowuje.', 'No whining. Only slipper. {k} teaches. {v} learns.'],
  ]),
  psik: bank([
    ['To jest Psik. Psik to pistolet na wodę. {k} celuje w nos. {v} ma nos.', 'This is the Squirt. The Squirt is a water pistol. {k} aims for the nose. {v} has a nose.'],
    ['{k} ma tylko pistolet na wodę. To wystarcza. {v} woli o tym nie mówić.', '{k} only has a water pistol. That is enough. {v} would rather not talk about it.'],
    ['Psik. Psik. Psik. {v} kapie. {k} nawet nie przeładowuje.', 'Squirt. Squirt. Squirt. {v} drips. {k} does not even reload.'],
    ['{v} przegrywa z pistoletem na wodę. Z pistoletem. Na wodę. {k} nie komentuje.', '{v} loses to a water pistol. A water. Pistol. {k} has no comment.'],
    ['{k} oszczędza chrupki. {k} bierze Psik. {v} to mokra robota.', '{k} is saving kibble. {k} takes the Squirt. {v} is wet work.'],
    ['{k} strzela wodą. To tylko woda. {v} to tylko kot. Koty i woda to trudny temat.', '{k} shoots water. It is only water. {v} is only a cat. Cats and water: it is complicated.'],
  ]),
  ogorek: bank([
    ['To jest ogórek. Zwykły ogórek. {v} skacze pod sufit. {k} trzyma ogórek.', 'This is a cucumber. A plain cucumber. {v} jumps to the ceiling. {k} is holding the cucumber.'],
    ['{k} kładzie ogórek. {v} się odwraca. Reszta jest w internecie.', '{k} puts down a cucumber. {v} turns around. The rest is on the internet.'],
    ['Ogórek jest zielony. Ogórek jest zdrowy. {v} ma inne zdanie. {k} ma ogórek.', 'The cucumber is green. The cucumber is healthy. {v} has a different opinion. {k} has a cucumber.'],
    ['{v} ma karabin. {k} ma warzywo. Wygrywa warzywo.', '{v} has a gun. {k} has a vegetable. The vegetable wins.'],
    ['Warzywa są ważne. {k} podaje ogórek. {v} dziękuje, nie chce. {k} nalega.', 'Vegetables are important. {k} offers a cucumber. {v} says no, thank you. {k} insists.'],
    ['{k} robi mizerię. {v} ma mizerną minę.', '{k} stays cool as a cucumber. {v} is in a pickle.'],
    ['Ogórek! Ogórek z tyłu! {v} nie zdąża krzyknąć. {k} zdąża machnąć.', 'Cucumber! Cucumber behind you! {v} has no time to scream. {k} has time to swing.'],
  ]),
  sledz: bank([
    ['{k} wyciąga ość. {k} rzuca śledzia. {v} zatyka nos. To nie pomaga.', '{k} pulls the fishbone. {k} throws the herring. {v} holds their nose. It does not help.'],
    ['Tik. Tak. Tik. Tak. To śledź. {k} zna tę rybę. {v} poznaje ją za późno.', 'Tick. Tock. Tick. Tock. It is a herring. {k} knows this fish. {v} meets it too late.'],
    ['Śledź leży i tyka. Ryby nie tykają. {v} myśli o tym za długo. {k} już liczy punkty.', 'A herring lies there, ticking. Fish do not tick. {v} thinks about it for too long. {k} is already counting points.'],
    ['Śledź w śmietanie? Nie. Śledź w powietrzu. {k} rzuca. {v} łapie. Niestety.', 'Herring in cream? No. Herring in mid-air. {k} throws. {v} catches. Unfortunately.'],
    ['{k} rzuca rybę za róg. Za rogiem stoi {v}. Już nie stoi.', '{k} throws a fish around the corner. {v} is standing around the corner. Not anymore.'],
    ['Odbija się raz. Odbija się dwa. Nadawca: {k}. Odbiorca: {v}. Smacznego.', 'It bounces once. It bounces twice. From: {k}. To: {v}. Enjoy your meal.'],
  ]),
  kupa: bank([
    ['{k} zostawia niespodziankę. {v} znajduje niespodziankę. Łapką.', '{k} leaves a surprise. {v} finds the surprise. With a paw.'],
    ['To jest kupa. Kupa leży i czeka. {v} nie patrzy pod nogi. {k} patrzy z daleka.', 'This is a poop. The poop lies and waits. {v} does not look down. {k} watches from afar.'],
    ['{v} wdeptuje. Plask. {k} nigdy po sobie nie sprząta. To się opłaca.', '{v} steps in it. Splat. {k} never cleans up. It pays off.'],
    ['Kto zostawia kupę? {k}. Kto w nią wchodzi? {v}. Wszystko się zgadza.', 'Who left the poop? {k}. Who steps in it? {v}. Everything adds up.'],
    ['Kuweta jest tam. Kupa jest tu. {v} też jest tu. Niestety. {k} macha z daleka.', 'The litter box is over there. The poop is over here. So is {v}. Sadly. {k} waves from afar.'],
    ['Fuj, mówi {v}. Hi, hi, mówi {k}. Narrator nic nie mówi. Narrator zatyka nos.', 'Eww, says {v}. Hee hee, says {k}. The narrator says nothing. The narrator holds his nose.'],
  ]),
  tecza: bank([
    ['{k} ma Tęczowe Działo. Tęcza jest piękna. {v} ogląda ją od środka.', '{k} has the Rainbow Cannon. The rainbow is beautiful. {v} sees it from the inside.'],
    ['Czerwony, pomarańczowy, żółty, zielony, {v}, niebieski, fioletowy. {k} zna kolory.', 'Red, orange, yellow, green, {v}, blue, purple. {k} knows the colors.'],
    ['Po deszczu jest tęcza. Po tęczy nie ma nic. {k} sprawdza. {v} potwierdza.', 'After the rain comes a rainbow. After the rainbow comes nothing. {k} checks. {v} confirms.'],
    ['Na końcu tęczy jest skarb. Na końcu tej tęczy jest {v}. {k} nie narzeka.', 'At the end of the rainbow there is treasure. At the end of this one there is {v}. {k} is not complaining.'],
    ['{k} maluje świat na tęczowo. {v} to teraz bardzo kolorowy kotek. I bardzo smutny.', '{k} paints the world rainbow. {v} is now a very colorful kitty. And a very sad one.'],
    ['Tęcza leci przez wszystko. {v} to też wszystko. {k} dmucha w lufę.', 'The rainbow goes through everything. {v} counts as everything. {k} blows on the barrel.'],
  ]),
  belly_bounce: bank([
    ['{k} ma brzuszek. Brzuszek robi BĘC. {v} leci daleko.', '{k} has a belly. The belly goes BONK. {v} flies far.'],
    ['{k} zjada trzy obiady. Teraz wiadomo po co. {v} wie najlepiej.', '{k} eats three dinners. Now we know why. {v} knows best.'],
    ['Brzuszek to nie wstyd. Brzuszek to broń. {k} to wie. {v} leci i przytakuje.', 'A belly is nothing to be ashamed of. A belly is a weapon. {k} knows. {v} nods in mid-air.'],
    ['{v} podchodzi za blisko. {k} wciąga powietrze. BĘC. {v} zwiedza sufit.', '{v} comes too close. {k} takes a deep breath. BONK. {v} tours the ceiling.'],
    ['To nie trzęsienie ziemi. To {k}. {v} odbija się jak piłeczka.', 'That is not an earthquake. That is {k}. {v} bounces like a little ball.'],
    ['{k} nie strzela. {k} po prostu jest. {v} odbija się od faktów.', '{k} does not shoot. {k} simply exists. {v} bounces off the facts.'],
  ]),
  herring_rain: bank([
    ['Pada deszcz. Deszcz śledzi. {v} nie ma parasola. {k} ma prognozę pogody.', 'It is raining. Raining herring. {v} has no umbrella. {k} has the forecast.'],
    ['Prognoza pogody: przelotne śledzie. Miejscami {v}. Prognozę czyta {k}.', 'Weather forecast: scattered herring. Locally {v}. Your forecaster is {k}.'],
    ['{v} patrzy w niebo. Na niebie jest ryba. I druga. I szósta. {k} zamawia deszcz.', '{v} looks at the sky. There is a fish in the sky. And another. And a sixth. {k} ordered rain.'],
    ['Sześć śledzi spada z nieba. {v} łapie jednego. Jeden wystarcza. {k} dziękuje chmurom.', 'Six herrings fall from the sky. {v} catches one. One is enough. {k} thanks the clouds.'],
    ['Mama mówi: weź czapkę, bo pada. {v} nie bierze czapki. Pada śledź. {k} kiwa głową.', 'Mom says: wear a hat, it is raining. {v} does not wear a hat. It is raining herring. {k} nods.'],
    ['Kap, kap, pada deszczyk. Plask, plask, pada śledź. BUM, BUM, pada {v}. {k} lubi taką pogodę.', 'Drip, drop, the rain falls. Splat, splat, the herring falls. BOOM, BOOM, {v} falls. {k} loves this weather.'],
  ]),
  world: bank([
    ['{v} spada z mapy. {k} trochę pomaga. Odrobinkę.', '{v} falls off the map. {k} helps a little. A tiny bit.'],
    ['Koty spadają na cztery łapy. {v} wciąż spada. {k} czeka na wynik.', 'Cats always land on their feet. {v} is still falling. {k} awaits the result.'],
    ['{k} mówi: papa. {v} leci w dół. Długo. Bardzo długo.', '{k} says: bye-bye. {v} goes down. For a long time. A very long time.'],
    ['Tu jest krawędź. Tam jest {v}. Coraz niżej. {k} macha łapką.', 'Here is the edge. There is {v}. Lower and lower. {k} waves a paw.'],
    ['{v} wychodzi poza obrazek. Poza obrazkiem nie ma nic. {k} przewraca stronę.', '{v} walks off the picture. There is nothing outside the picture. {k} turns the page.'],
    ['Grawitacja działa. {k} sprawdza na przykładzie. Przykład to {v}.', 'Gravity works. {k} runs a demonstration. The demonstration is {v}.'],
  ]),
  hazard: bank([
    ['{k} popycha. {v} wpada tam, gdzie nie wolno. Dlatego nie wolno.', '{k} pushes. {v} falls in where it is not allowed. This is why it is not allowed.'],
    ['Mama mówi: nie wchodź tam. {v} wchodzi. {k} pomaga wejść.', 'Mom says: do not go in there. {v} goes in. {k} helps.'],
    ['Auć. Gorąco? Mokro? Jedno i drugie jest złe. {v} sprawdza. {k} notuje wynik.', 'Ouch. Hot? Wet? Both are bad. {v} checks. {k} writes down the result.'],
    ['Plusk albo ssss. Narrator nie widzi dokładnie. {v} znika. {k} dostaje punkty.', 'Splash, or maybe sizzle. The narrator cannot quite see. {v} disappears. {k} gets the points.'],
    ['To miejsce robi kuku. {v} sprawdza, czy naprawdę. Naprawdę. Punkty zbiera {k}.', 'This place gives boo-boos. {v} checks if it really does. It really does. The points go to {k}.'],
    ['{k} nie strzela. Podłoga robi resztę. {v} to smutny kotek.', '{k} does not shoot. The floor does the rest. {v} is a sad kitty.'],
  ]),
};

// ---------------------------------------------------------------------------
// Kill narration: flag pools
// ---------------------------------------------------------------------------

/** Only {v} appears here. */
const SUICIDE_LINES: L10n[] = bank([
  ['{v} robi sobie kuku. Zupełnie bez pomocy.', '{v} gets a boo-boo. Entirely unassisted.'],
  ['To jest {v}. {v} wygrywa walkę ze sobą. I przegrywa.', 'This is {v}. {v} wins a fight against {v}. And loses it.'],
  ['{v} nie potrzebuje wrogów. {v} radzi sobie doskonale.', '{v} needs no enemies. {v} is doing great alone.'],
  ['Skill issue, mówi internet. Narrator tylko czyta. {v} nie komentuje.', 'Skill issue, says the internet. The narrator only reads. {v} has no comment.'],
  ['{v} sprawdza, czy to boli. Boli.', '{v} checks whether that hurts. It hurts.'],
  ['Minus tysiąc aury. {v} idzie do kąta. {v} zna drogę.', 'Minus a thousand aura. {v} goes to the naughty corner. {v} knows the way.'],
  ['Nikt nie strzela. A {v} i tak leży. To talent.', 'Nobody is shooting. {v} is down anyway. That takes talent.'],
  ['{v} robi sobie przerwę. Nagłą. Niechcący.', '{v} takes a break. A sudden one. By accident.'],
  ['Kto to robi? {v}. Kto obrywa? {v}. Narrator zamyka oczy.', 'Who did it? {v}. Who got hit? {v}. The narrator closes his eyes.'],
]);

const SUICIDE_FISH: L10n[] = bank([
  ['{v} rzuca śledzia. Śledź wraca. Śledzie są wierne.', '{v} throws a herring. The herring comes back. Herrings are loyal.'],
  ['To jest ryba. To jest {v}. Są za blisko. BUM.', 'This is a fish. This is {v}. They are too close. BOOM.'],
  ['{v} częstuje rybą. Częstuje siebie. Smacznego.', '{v} serves fish. To {v}. Enjoy your meal.'],
  ['{v} liczy do trzech. Śledź liczy do dwóch.', '{v} counts to three. The herring counts to two.'],
  ['Ryba robi BUM. {v} stoi obok. {v} zawsze stoi obok.', 'The fish goes BOOM. {v} is standing next to it. {v} is always standing next to it.'],
]);

const SUICIDE_RAIN: L10n[] = bank([
  ['{v} zamawia deszcz śledzi. {v} zapomina odejść.', '{v} orders a herring rain. {v} forgets to walk away.'],
  ['Prognoza: śledzie. {v} zna prognozę. {v} nie bierze parasola.', 'Forecast: herring. {v} knows the forecast. {v} takes no umbrella.'],
  ['{v} woła ryby z nieba. Ryby przychodzą. Wszystkie do {v}.', '{v} calls fish from the sky. The fish come. All of them to {v}.'],
]);

const SUICIDE_POOP: L10n[] = bank([
  ['{v} robi kupę. {v} wdeptuje w kupę. Kółko się zamyka.', '{v} makes a poop. {v} steps in the poop. The circle of life.'],
  ['Kto zostawia kupę? {v}. Kto wdeptuje? {v}. Sprawiedliwie.', 'Who left the poop? {v}. Who steps in it? {v}. Fair is fair.'],
  ['{v} zapomina, gdzie leży niespodzianka. Niespodzianka!', '{v} forgets where the surprise is. Surprise!'],
  ['Sprzątaj po sobie, mówi mama. {v} nie sprząta. {v} żałuje.', 'Clean up after yourself, says Mom. {v} does not. {v} regrets it.'],
  ['To jest kuweta. {v} nie trafia do kuwety. Potem trafia. Butem.', 'This is the litter box. {v} misses the litter box. Then {v} finds it. Foot first.'],
]);

const SUICIDE_VOID: L10n[] = bank([
  ['{v} spada z mapy. Nikt nie pomaga. Nikt nie musi.', '{v} falls off the map. Nobody helps. Nobody needs to.'],
  ['Tu kończy się obrazek. {v} idzie dalej. Dalej nie ma kartki.', 'The picture ends here. {v} keeps walking. There is no more page.'],
  ['Koty spadają na cztery łapy. {v} sprawdza. Tu nie ma na co spaść.', 'Cats always land on their feet. {v} checks. There is nothing to land on.'],
  ['{v} skacze. Hop! Dobry skok. Zły kierunek.', '{v} jumps. Hop! Good jump. Wrong direction.'],
  ['{v} leci w dół. Leci i leci. Narrator macha na pożegnanie.', '{v} goes down. And down. The narrator waves goodbye.'],
]);

const SUICIDE_HAZARD: L10n[] = bank([
  ['Nie wolno tam wchodzić. {v} wchodzi. Teraz wiadomo, czemu nie wolno.', 'You must not go in there. {v} goes in. Now we know why you must not.'],
  ['{v} sprawdza, czy podłoga to lawa. Podłoga to lawa.', '{v} checks whether the floor is lava. The floor is lava.'],
  ['Mama mówi: nie dotykaj, bo kuku. {v} dotyka. Kuku.', 'Mom says: do not touch, it will hurt. {v} touches. It hurts.'],
  ['{v} wchodzi tam, gdzie boli. I stoi. I stoi. Nie ma, że boli? Jest, że boli.', '{v} walks in where it hurts. And stays. And stays. No pain, no gain? Just pain.'],
]);

const SUICIDE_BY_CAUSE: Partial<Record<KillCause, L10n[]>> = {
  rybomiot: SUICIDE_FISH,
  sledz: SUICIDE_FISH,
  herring_rain: [...SUICIDE_RAIN, ...SUICIDE_FISH.slice(1)],
  kupa: SUICIDE_POOP,
  world: SUICIDE_VOID,
  hazard: SUICIDE_HAZARD,
};

const TRUE67_LINES: L10n[] = bank([
  ['Sześć. Siedem. {k} robi to naprawdę. {v} jest numerem siedem. TRUE SIX SEVEN.', 'Six. Seven. {k} really does it. {v} is number seven. TRUE SIX SEVEN.'],
  ['Najpierw szósty. Potem siódmy. Siódmy to {v}. {k} to legenda przedszkola. +1000 aury.', 'First the sixth. Then the seventh. The seventh is {v}. {k} is a kindergarten legend. +1000 aura.'],
  ['SIX. SEVEN. Narrator wstaje z fotela. {k} tańczy. {v} też chce tańczyć. Nie może.', 'SIX. SEVEN. The narrator rises from his armchair. {k} dances. {v} wants to dance too. {v} cannot.'],
  ['Sześć i siedem. Bez jednej drzemki. {k} przechodzi do historii. {v} przechodzi do statystyk.', 'Six and seven. Without a single nap. {k} goes down in history. {v} goes down in the statistics.'],
  ['Dzieci, patrzcie uważnie. To jest TRUE SIX SEVEN. Wykonuje {k}. Pomaga {v}. Niechętnie.', 'Children, look closely. This is a TRUE SIX SEVEN. Performed by {k}. Assisted by {v}. Reluctantly.'],
  ['Sześć, siedem! Sześć, siedem! Cały internet krzyczy. {k} się kłania. {v} nie klaszcze.', 'Six, seven! Six, seven! The whole internet is screaming. {k} takes a bow. {v} does not clap.'],
]);

/** Killer just reached six in a row: everybody knows what comes after six. */
const STREAK6_LINES: L10n[] = bank([
  ['{k} ma już sześć. Wszyscy wiedzą, co jest po sześć. {v} woli nie wiedzieć.', '{k} is on six. Everybody knows what comes after six. {v} would rather not know.'],
  ['Sześć. To {k}. Jeszcze jeden i będzie siedem. {v} nie zdąża ostrzec reszty.', 'Six. That is {k}. One more makes seven. {v} has no time to warn the others.'],
  ['{k} mówi: six... Wszyscy czekają na seven. {v} już nie czeka.', '{k} says: six... Everybody waits for seven. {v} is done waiting.'],
  ['Numer sześć to {v}. {k} rozgląda się za siódemką. Uciekajcie, kotki.', 'Number six is {v}. {k} is looking around for a seven. Run, kitties.'],
]);

const POOP_LINES: L10n[] = bank([
  ['Skibidi kuweta. {k} stawia. {v} wdeptuje. Fuj.', 'Skibidi litter box. {k} lays it. {v} steps in it. Eww.'],
  ['{v} wchodzi w kupę. To podobno na szczęście. {k} ma szczęście. {v} ma kupę.', '{v} steps in poop. They say it brings luck. {k} gets the luck. {v} gets the poop.'],
  ['Uwaga, kupa! Za późno. {v} już wie. {k} chichocze w kącie.', 'Watch out, poop! Too late. {v} knows now. {k} giggles in the corner.'],
  ['{k} nie korzysta z kuwety. {k} ma plan. Plan działa. {v} potwierdza.', '{k} does not use the litter box. {k} has a plan. The plan works. {v} can confirm.'],
  ['Plask. Chlup. Fuj. Trzy słowa. Jedna kupa. Autor: {k}. Znalazca: {v}.', 'Splat. Squelch. Eww. Three words. One poop. Author: {k}. Finder: {v}.'],
  ['{v} pachnie teraz inaczej. Wszyscy to czują. {k} mówi: to nie ja.', '{v} smells different now. Everyone can tell. {k} says: it was not me.'],
  ['Brązowy alarm! {v} nie patrzy pod łapki. {k} liczy punkty. Wychodzi 67.', 'Code brown! {v} does not watch their paws. {k} counts the points. It comes to 67.'],
]);

const BACKSTAB_LINES: L10n[] = bank([
  ['{v} patrzy w przód. {k} stoi z tyłu. Dzieci, zawsze patrzcie za siebie.', '{v} looks ahead. {k} stands behind. Children, always look behind you.'],
  ['Puk, puk. Kto tam? {k}. {v} nie zdąża się odwrócić.', "Knock, knock. Who's there? {k}. {v} does not turn around in time."],
  ['A kuku! To mówi {k}. {v} nie lubi tej zabawy.', 'Peekaboo! says {k}. {v} does not like this game.'],
  ['{k} skrada się na paluszkach. Cicho, cichutko. {v} dowiaduje się na samym końcu.', '{k} sneaks on tiptoe. Quiet, so quiet. {v} is the very last to find out.'],
  ['{v} ma plecy. {k} to zauważa. Plecy nie mają oczu.', '{v} has a back. {k} notices. Backs have no eyes.'],
  ['To jest {v}. To są plecy. A za plecami stoi {k}. Niespodzianka.', 'This is {v}. This is a back. And behind the back stands {k}. Surprise.'],
]);

const HEADSHOT_LINES: L10n[] = bank([
  ['{k} celuje w nosek. {k} trafia w nosek. {v} nie ma już ochoty na zabawę.', '{k} aims for the nose. {k} hits the nose. {v} does not feel like playing anymore.'],
  ['Koty mają duże głowy. {v} ma bardzo dużą. {k} dziękuje.', 'Cats have big heads. {v} has a very big one. {k} says thank you.'],
  ['Bęc między uszy. Tam, gdzie zwykle jest czapka. {v} siada. {k} nie chybia.', 'Bonk between the ears. Right where the hat goes. {v} sits down. {k} does not miss.'],
  ['Głowa, ramiona, kolana, pięty. {k} wybiera głowę. {v} kończy piosenkę.', 'Head, shoulders, knees and toes. {k} picks head. {v} is done singing.'],
  ['Gdzie jest nosek? Tu jest nosek! {k} znajduje nosek. {v} żałuje, że ma nosek.', 'Where is the nose? There is the nose! {k} finds it. {v} regrets having one.'],
  ['Jeden strzał. Jedna głowa. {k} umie liczyć do jednego. {v} widzi gwiazdki.', 'One shot. One head. {k} can count to one. {v} sees stars.'],
  ['Pac w czółko. To nie buziak na dobranoc. To {k}. Ale {v} i tak idzie spać.', 'A boop on the forehead. Not a goodnight kiss. It is {k}. {v} goes to sleep anyway.'],
  ['{v} wystawia głowę zza klocka. Tylko troszkę. {k} potrzebuje tylko troszkę.', '{v} peeks out from behind a block. Just a little. {k} only needs a little.'],
  ['HEADSHOT, mówi internet. Bęc w główkę, mówi narrator. {k} trafia. {v} potwierdza.', 'HEADSHOT, says the internet. Bonk on the noggin, says the narrator. {k} delivers. {v} confirms.'],
]);

const REVENGE_LINES: L10n[] = bank([
  ['{k} pamięta. {k} wraca. {v} też już pamięta.', '{k} remembers. {k} comes back. Now {v} remembers too.'],
  ['Kto się czubi, ten się lubi. {k} i {v} lubią się bardzo.', 'They only fight because they care. {k} and {v} care a lot.'],
  ['Oko za oko. Wąs za wąs. {k} wyrównuje rachunki. {v} dostaje paragon.', 'An eye for an eye. A whisker for a whisker. {k} settles the score. {v} gets the receipt.'],
  ['Proszę pani, a {v} zaczyna! To mówi {k}. I załatwia sprawę bez pani.', 'Miss! {v} started it! says {k}. And then settles it without the teacher.'],
  ['Zemsta jest słodka. Jak kisiel. {k} zjada cały. {v} tylko patrzy.', 'Revenge is sweet. Like pudding. {k} eats all of it. {v} only watches.'],
  ['Karma wraca. Sucha albo mokra. {k} przynosi miskę. {v} nie ma apetytu.', 'What goes around comes around. Like the zoomies. {k} comes around. {v} goes down.'],
]);

const DANCING_LINES: L10n[] = bank([
  ['{v} tańczy. {k} nie szanuje sztuki.', '{v} is dancing. {k} has no respect for the arts.'],
  ['{v} robi six seven. {k} robi swoje. Koniec występu.', '{v} does the six seven. {k} does the job. End of show.'],
  ['Tańczyć trzeba umieć. I trzeba wiedzieć kiedy. {v} umie. {k} wie kiedy.', 'You have to know how to dance. And when. {v} knows how. {k} knows when.'],
  ['Najpierw obowiązki, potem taniec. {v} myli kolejność. {k} poprawia.', 'Chores first, dancing later. {v} gets the order wrong. {k} corrects it.'],
  ['To jest scena. To jest {v}. A to jest krytyk. Krytyk to {k}. Recenzja jest krótka.', 'This is the stage. This is {v}. And this is the critic. The critic is {k}. The review is short.'],
  ['{v} kręci się w kółko. Ładnie się kręci. {k} naciska stop.', '{v} spins round and round. A lovely spin. {k} presses stop.'],
]);

const ENDED_STREAK_LINES: L10n[] = bank([
  ['{v} ma serię. {k} ma inne plany. Seria idzie spać.', '{v} is on a streak. {k} has other plans. The streak goes to sleep.'],
  ['Wszystko, co dobre, szybko się kończy. Bajka. Kisiel. Seria. {k} zamyka książkę. {v} protestuje.', 'All good things come to an end. Stories. Pudding. Streaks. {k} closes the book. {v} protests.'],
  ['{v} myśli: nikt mnie nie zatrzyma. {k} czyta w myślach.', '{v} thinks: nobody can stop me. {k} can read minds.'],
  ['Koniec rampage. Pora na leżakowanie. {k} gasi światło. {v} rozkłada leżak.', 'Rampage over. Nap time. {k} turns off the light. {v} unfolds the cot.'],
  ['Seria jest jak bańka mydlana. {v} ma bańkę. {k} ma palec. Pyk.', 'A streak is like a soap bubble. {v} has the bubble. {k} has a finger. Pop.'],
]);

const AIRBORNE_LINES: L10n[] = bank([
  ['{k} skacze. {k} strzela w locie. {k} ląduje. {v} też ląduje. Inaczej.', '{k} jumps. {k} shoots in mid-air. {k} lands. {v} lands too. Differently.'],
  ['Hop! To {k}. W powietrzu. Z bronią. {v} patrzy w górę. Błąd.', 'Hop! It is {k}. In the air. Armed. {v} looks up. Mistake.'],
  ['Koty nie latają. Koty skaczą. {k} skacze najlepiej. {v} ogląda to z dołu.', 'Cats do not fly. Cats jump. {k} jumps best. {v} watches from below.'],
  ['{k} nie dotyka podłogi. Podłoga to lawa. {v} dotyka podłogi. Całym kotem.', '{k} is not touching the floor. The floor is lava. {v} is touching the floor. With the whole cat.'],
  ['Fik-mik w powietrzu. {k} trafia bez lądowania. {v} bije brawo. W myślach.', 'A flip in mid-air. {k} scores without landing. {v} applauds. On the inside.'],
]);

const LONGSHOT_LINES: L10n[] = bank([
  ['{k} stoi tam. {v} stoi tu. Pomiędzy jest cała mapa. To nie przeszkadza.', '{k} stands over there. {v} stands over here. The whole map lies in between. It does not matter.'],
  ['Z daleka wszystko jest małe. {v} to mała kropeczka. {k} trafia w kropeczkę.', 'From far away everything is small. {v} is a tiny dot. {k} hits the tiny dot.'],
  ['{k} strzela z drugiego pokoju. {v} nie wie skąd. Nikt nie wie. To daleko.', '{k} shoots from another room. {v} does not know from where. Nobody does. It is far.'],
  ['Za siedmioma górami, za siedmioma klockami stoi {k}. {k} trafia stamtąd. {v} nie dowierza.', 'Far, far away, beyond seven toy blocks, stands {k}. {k} hits from there. {v} cannot believe it.'],
  ['{v} myśli: tu nikt mnie nie dosięgnie. {k} dosięga.', '{v} thinks: nobody can reach me here. {k} reaches.'],
]);

const FIRST_BLOOD_LINES: L10n[] = bank([
  ['Bajka dopiero się zaczyna. {k} już ma fraga. {v} już ma dość.', 'The story has only just begun. {k} already has a frag. {v} has already had enough.'],
  ['Dawno, dawno temu, czyli przed chwilą, {k} otwiera wynik. {v} otwiera listę smutnych kotków.', 'Once upon a time, that is, a moment ago, {k} opens the scoring. {v} opens the list of sad kitties.'],
  ['Pierwsza strona. Pierwszy frag. {k} nie czeka na wstęp. {v} nie zdąża przeczytać tytułu.', 'First page. First frag. {k} skips the introduction. {v} does not get to read the title.'],
  ['Ktoś musi być pierwszy. To {k}. Ktoś musi być tym drugim. To {v}.', 'Somebody has to be first. That is {k}. Somebody has to be the other one. That is {v}.'],
  ['PIERWSZE MIAU. Miauczy {v}. Powód: {k}.', 'FIRST MEOW. Meowing: {v}. Reason: {k}.'],
]);

/** Killer streak >= 4; {s} = streak. */
const STREAK_LINES: L10n[] = bank([
  ['To już {s} z rzędu. {k} nie robi przerw. {v} robi przerwę.', 'That makes {s} in a row. {k} takes no breaks. {v} takes a break.'],
  ['{k} liczy głośno: {s}! {v} pomaga liczyć. Niechętnie.', '{k} counts out loud: {s}! {v} helps with the counting. Reluctantly.'],
  ['{s} z rzędu. {k} jest na fali. {v} jest pod falą.', '{s} in a row. {k} is riding the wave. {v} is under the wave.'],
  ['Mama woła na obiad. {k} nie idzie. {k} ma {s} z rzędu. {v} może iść.', 'Mom calls for dinner. {k} is not coming. {k} has {s} in a row. {v} is free to go.'],
]);

/** Share of lines taken from a flag pool when at least one flag applies. */
const FLAG_SHARE = 0.6;
/** Share of the flag lines given to the most important applicable flag. */
const TOP_FLAG_SHARE = 0.6;

/** One or two toddler-book sentences narrating a kill. Placeholders already substituted. */
export function narrateKill(cause: KillCause, flags: number, streak: number, killer: string, victim: string, rnd: number): L10n {
  const r = unit(rnd);
  const vars = { k: killer, v: victim, s: String(streak) };
  const causePool = CAUSE_LINES[cause] ?? CAUSE_LINES.world;

  // Suicide: only the victim is named (also used when there is nobody to credit).
  if ((flags & KF.SUICIDE) !== 0 || killer === '') {
    const own = SUICIDE_BY_CAUSE[cause];
    if (own && r < 0.7) return fillLine(pick(own, r / 0.7), vars);
    return fillLine(pick(SUICIDE_LINES, own ? (r - 0.7) / 0.3 : r), vars);
  }
  // The TRUE SIX SEVEN is always narrated as such.
  if ((flags & KF.TRUE67) !== 0) return fillLine(pick(TRUE67_LINES, r), vars);

  // Applicable special pools, most notable first.
  const pools: L10n[][] = [];
  if (streak === 6) pools.push(STREAK6_LINES);
  if ((flags & KF.FIRST_BLOOD) !== 0) pools.push(FIRST_BLOOD_LINES);
  if ((flags & KF.REVENGE) !== 0) pools.push(REVENGE_LINES);
  if ((flags & KF.ENDED_STREAK) !== 0) pools.push(ENDED_STREAK_LINES);
  if ((flags & KF.WHILE_DANCING) !== 0) pools.push(DANCING_LINES);
  if ((flags & KF.BACKSTAB) !== 0) pools.push(BACKSTAB_LINES);
  if ((flags & KF.POOP) !== 0) pools.push(POOP_LINES);
  if ((flags & KF.AIRBORNE) !== 0) pools.push(AIRBORNE_LINES);
  if ((flags & KF.LONGSHOT) !== 0) pools.push(LONGSHOT_LINES);
  if ((flags & KF.HEADSHOT) !== 0) pools.push(HEADSHOT_LINES);
  if (streak >= 4 && streak !== 6) pools.push(STREAK_LINES);

  if (pools.length === 0) return fillLine(pick(causePool, r), vars);
  if (r >= FLAG_SHARE) return fillLine(pick(causePool, (r - FLAG_SHARE) / (1 - FLAG_SHARE)), vars);

  const u = r / FLAG_SHARE;
  if (pools.length === 1) return fillLine(pick(pools[0], u), vars);
  if (u < TOP_FLAG_SHARE) return fillLine(pick(pools[0], u / TOP_FLAG_SHARE), vars);
  const w = ((u - TOP_FLAG_SHARE) / (1 - TOP_FLAG_SHARE)) * (pools.length - 1);
  const i = Math.min(pools.length - 2, Math.floor(w));
  return fillLine(pick(pools[1 + i], w - i), vars);
}

// ---------------------------------------------------------------------------
// Death screen (second person, shown to the victim)
// ---------------------------------------------------------------------------

const DEATH_GENERIC: L10n[] = bank([
  ['Jesteś smutnym kotkiem.', 'You are a sad kitty.'],
  ['To nie lag. To Ty.', 'It is not lag. It is you.'],
  ['Skill issue. Tak mówi internet. Narrator tylko czyta.', 'Skill issue. So says the internet. The narrator only reads.'],
  ['Idziesz spać. Na chwilkę.', 'You go to sleep. Just for a moment.'],
  ['Pora na leżakowanie.', 'Nap time.'],
  ['Koty mają dziewięć żyć. To było jedno z nich.', 'Cats have nine lives. That was one of them.'],
  ['Nie płacz. Koty nie płaczą. Koty się mszczą.', 'Do not cry. Cats do not cry. Cats get even.'],
  ['Kotku, nic się nie stało. Wstajemy. Otrzepujemy futerko.', 'There, there, kitty. Nothing happened. Up we get. Dust off the fur.'],
  ['Minus aura. Ale tylko trochę.', 'Minus aura. But only a little.'],
  ['Bruh.', 'Bruh.'],
  ['Mama mówi, że i tak jesteś najlepszym kotkiem.', 'Mom says you are still the best kitty.'],
  ['Policz do trzech. Spróbuj jeszcze raz.', 'Count to three. Try again.'],
  ['To tylko gra. Tak mówią ci, którzy przegrywają.', 'It is only a game. That is what the losing side says.'],
  ['Wdech. Wydech. Respawn.', 'Breathe in. Breathe out. Respawn.'],
  ['Narrator wszystko widzi. Narrator nie ocenia. Narrator trochę ocenia.', 'The narrator sees everything. The narrator does not judge. The narrator judges a little.'],
  ['Nie ma, że boli. Jest respawn.', 'No whining. There is a respawn.'],
  ['Leżysz. Odpoczywasz. Tak to nazwijmy.', 'You are lying down. Resting. Let us call it that.'],
  ['Tak właśnie grają NPC. Bez urazy.', 'That is how NPCs play. No offense.'],
  ['GG EZ? Nie tym razem.', 'GG EZ? Not this time.'],
  ['A kto to widział, tak wybiegać na środek.', 'Running out into the open like that. Well, I never.'],
]);

const DEATH_FISH: L10n[] = bank([
  ['Ryba robi BUM. Ty robisz fik.', 'The fish goes BOOM. You go flop.'],
  ['Jeśli ryba tyka, to nie jest zwykła ryba.', 'If the fish is ticking, it is not a regular fish.'],
  ['Pachniesz jak Wigilia.', 'You smell like Christmas Eve.'],
]);

const DEATH_BY_CAUSE: Record<KillCause, L10n[]> = {
  miauk47: bank([
    ['Za dużo chrupków naraz.', 'Too much kibble at once.'],
    ['Chrupki są zdrowe. W mniejszych porcjach.', 'Kibble is good for you. In smaller portions.'],
  ]),
  klebkomiot: bank([
    ['Jesteś teraz swetrem.', 'You are a sweater now.'],
    ['Tyle wełny. A Tobie wcale nie jest ciepło.', 'So much wool. And you do not feel warm at all.'],
  ]),
  psikacze: bank([
    ['To tylko woda. A jednak przykro.', 'It is only water. And yet it stings.'],
    ['Na stół się nie wchodzi. Teraz już wiesz.', 'No climbing on the table. Now you know.'],
  ]),
  laser: bank([
    ['Nie da się złapać kropki. Kropka łapie Ciebie.', 'You cannot catch the dot. The dot catches you.'],
    ['Czerwona kropka na nosie to zły znak.', 'A red dot on your nose is a bad sign.'],
  ]),
  rybomiot: DEATH_FISH,
  drapaki: bank([
    ['Ciach, ciach, ciach. I po krzyku.', 'Swish, swish, swish. And that is that.'],
    ['Nic nie słychać. I właśnie o to chodzi.', 'You hear nothing. That is the whole point.'],
  ]),
  kapciomiot: bank([
    ['Dostajesz kapciem. Babcia wie, za co.', 'You get the slipper. Grandma knows what for.'],
    ['Kapeć nigdy nie chybia.', 'The slipper never misses.'],
  ]),
  psik: bank([
    ['Pistolet na wodę. Tak. Naprawdę.', 'A water pistol. Yes. Really.'],
    ['Schniesz. To chwilę potrwa.', 'You are drying. This will take a while.'],
  ]),
  ogorek: bank([
    ['To tylko ogórek. A jednak.', 'It is only a cucumber. And yet.'],
    ['Pokonuje Cię warzywo. Warzywo.', 'You are defeated by a vegetable. A vegetable.'],
    ['Ogórek 1, Ty 0.', 'Cucumber 1, you 0.'],
  ]),
  sledz: DEATH_FISH,
  kupa: bank([
    ['Wdeptujesz w kupę. To podobno na szczęście.', 'You step in poop. They say it brings luck.'],
    ['Zawsze patrz pod łapki.', 'Always watch your paws.'],
    ['Pachniesz przygodą. I nie tylko.', 'You smell of adventure. And not only adventure.'],
  ]),
  tecza: bank([
    ['Tęcza jest piękna. Z daleka.', 'The rainbow is beautiful. From a distance.'],
    ['Jesteś bardzo kolorowym smutnym kotkiem.', 'You are a very colorful sad kitty.'],
  ]),
  belly_bounce: bank([
    ['Odbijasz się od brzuszka. Fizyka jest bezlitosna.', 'You bounce off a belly. Physics shows no mercy.'],
    ['Pokonuje Cię trzeci obiad.', 'You are defeated by a third dinner.'],
  ]),
  herring_rain: [...bank([['Dziś przelotne śledzie. Weź parasol.', 'Scattered herring today. Take an umbrella.']]), ...DEATH_FISH],
  world: bank([
    ['Poza obrazkiem nie ma nic. Teraz już wiesz.', 'There is nothing outside the picture. Now you know.'],
    ['Koty spadają na cztery łapy. O ile jest na co.', 'Cats always land on their feet. Provided there is something to land on.'],
    ['Dobry skok. Zły kierunek.', 'Good jump. Wrong direction.'],
  ]),
  hazard: bank([
    ['Podłoga to lawa. Uprzedzamy od przedszkola.', 'The floor is lava. You were told in kindergarten.'],
    ['Nie wchodzimy tam, gdzie robi kuku.', 'We do not walk into places that give boo-boos.'],
  ]),
};

const DEATH_SUICIDE: L10n[] = bank([
  ['Robisz to sobie zupełnie bez pomocy.', 'You do this to yourself. Entirely unassisted.'],
  ['Wróg numer jeden: Ty.', 'Enemy number one: you.'],
  ['Nikt nie strzela. A jednak leżysz.', 'Nobody is shooting. And yet you are down.'],
  ['Minus tysiąc aury. Do kąta.', 'Minus a thousand aura. Off to the naughty corner.'],
]);
const DEATH_HEADSHOT: L10n[] = bank([
  ['Masz bardzo dużą głowę. Trudno nie trafić.', 'You have a very big head. It is hard to miss.'],
  ['Prosto w nosek.', 'Right on the nose.'],
  ['Głowę chowamy. Powtarzamy: głowę chowamy.', 'We hide our head. Repeat: we hide our head.'],
]);
const DEATH_BACKSTAB: L10n[] = bank([
  ['Zawsze patrz za siebie.', 'Always look behind you.'],
  ['Plecy nie mają oczu. Szkoda.', 'Backs have no eyes. Pity.'],
]);
const DEATH_DANCING: L10n[] = bank([
  ['Najpierw obowiązki, potem taniec.', 'Chores first, dancing later.'],
  ['Tańczysz pięknie. Krótko, ale pięknie.', 'You dance beautifully. Briefly, but beautifully.'],
]);
const DEATH_STREAK_ENDED: L10n[] = bank([
  ['Seria idzie spać. Ty też.', 'The streak goes to sleep. So do you.'],
  ['Było tak pięknie. Bańka robi pyk.', 'It was going so well. The bubble goes pop.'],
]);
const DEATH_TRUE67: L10n[] = bank([
  ['Jesteś siódemką. Ktoś musi.', 'You are the seven. Somebody has to be.'],
  ['Przechodzisz do historii. Jako numer siedem.', 'You go down in history. As number seven.'],
]);
const DEATH_REVENGE: L10n[] = bank([
  ['Karma wraca. Sucha albo mokra.', 'What goes around comes around. Like the zoomies.'],
  ['Kto zaczyna, ten obrywa. Stara przedszkolna zasada.', 'Whoever starts it, gets it. An old kindergarten rule.'],
]);

/** Short line for the victim's death screen. */
export function deathLine(cause: KillCause, flags: number, rnd: number): L10n {
  const r = unit(rnd);
  const pools: L10n[][] = [];
  if ((flags & KF.SUICIDE) !== 0) pools.push(DEATH_SUICIDE);
  if ((flags & KF.TRUE67) !== 0) pools.push(DEATH_TRUE67);
  if ((flags & KF.WHILE_DANCING) !== 0) pools.push(DEATH_DANCING);
  if ((flags & KF.ENDED_STREAK) !== 0) pools.push(DEATH_STREAK_ENDED);
  if ((flags & KF.REVENGE) !== 0 && (flags & KF.SUICIDE) === 0) pools.push(DEATH_REVENGE);
  if ((flags & KF.BACKSTAB) !== 0) pools.push(DEATH_BACKSTAB);
  if ((flags & KF.HEADSHOT) !== 0) pools.push(DEATH_HEADSHOT);
  const byCause = DEATH_BY_CAUSE[cause];
  if (byCause) pools.push(byCause);

  if (pools.length === 0 || r >= 0.72) return pick(DEATH_GENERIC, pools.length === 0 ? r : (r - 0.72) / 0.28);
  const w = (r / 0.72) * pools.length;
  const i = Math.min(pools.length - 1, Math.floor(w));
  return pick(pools[i], w - i);
}

// ---------------------------------------------------------------------------
// Announcer
// ---------------------------------------------------------------------------

const MULTI_TITLES: L10n[] = bank([
  ['DOUBLE KICI', 'DOUBLE KITTY'],
  ['TRIPLE MIAU', 'TRIPLE MEOW'],
  ['MULTI MRAU', 'MULTI MROW'],
  ['MEGA KUWETA', 'MEGA LITTER BOX'],
  ['LUDZIE, CO TU SIĘ DZIEJE', 'PEOPLE, WHAT IS GOING ON'],
  ['SIEDEM ZA JEDNYM ZAMACHEM', 'SEVEN AT ONE BLOW'],
  ['DZWOŃCIE PO MAMĘ', 'SOMEBODY CALL MOM'],
]);

/** Title for a multi kill (2 = double ...), null below 2. */
export function multiKillTitle(multi: number): L10n | null {
  if (!(multi >= 2)) return null;
  return MULTI_TITLES[Math.min(MULTI_TITLES.length - 1, Math.floor(multi) - 2)];
}

const STREAK_TITLES: Record<number, L10n> = {
  3: { pl: 'KOCI SZAŁ', en: 'KITTY SPREE' },
  5: { pl: 'KOCI RAMPAGE', en: 'KITTY RAMPAGE' },
  7: { pl: 'SZEŚĆ... SIEDEM!', en: 'SIX... SEVEN!' },
  10: { pl: 'POSTRACH PRZEDSZKOLA', en: 'TERROR OF THE KINDERGARTEN' },
  15: { pl: 'NIE DO ZATRZYMANIA (PORA SPAĆ)', en: 'UNSTOPPABLE (PAST BEDTIME)' },
  20: { pl: 'KOTLIKE', en: 'CATLIKE' },
  25: { pl: 'LEGENDA OSIEDLA (MAMA WOŁA NA OBIAD)', en: 'NEIGHBORHOOD LEGEND (MOM IS CALLING)' },
  67: { pl: 'SZEŚĆDZIESIĄT SIEDEM. KONIEC INTERNETU', en: 'SIXTY-SEVEN. THE INTERNET IS OVER' },
};
const STREAK_TITLE_BEYOND: L10n = { pl: 'TO JUŻ NIE JEST BAJKA DLA DZIECI', en: 'THIS IS NO LONGER A CHILDREN\u2019S BOOK'.replace('\u2019', "'") };

/** Title for a kill streak (3, 5, 7, 10 ...), null when the streak number has no title. */
export function streakTitle(streak: number): L10n | null {
  const own = STREAK_TITLES[streak];
  if (own) return own;
  if (streak >= 30 && streak % 5 === 0) return STREAK_TITLE_BEYOND;
  return null;
}

/** Announcer texts by key (GameEvent 'announce' keys + client side ones). */
export const ANNOUNCE: Record<string, L10n> = {
  fight: { pl: 'DO BOJU, KOTKI!', en: 'FIGHT, KITTIES!' },
  first_blood: { pl: 'PIERWSZE MIAU', en: 'FIRST MEOW' },
  one_minute: { pl: 'MINUTA DO DOBRANOCKI', en: 'ONE MINUTE TO BEDTIME' },
  last_ten: { pl: 'OSTATNIE 10 SEKUND!', en: 'LAST 10 SECONDS!' },
  true67: { pl: 'TRUE SIX SEVEN!!!', en: 'TRUE SIX SEVEN!!!' },
  revenge: { pl: 'ZEMSTA! KARMA WRACA', en: 'REVENGE! KARMA IS SERVED' },
  headshot: { pl: 'PROSTO W NOSEK!', en: 'RIGHT ON THE NOSE!' },
  humiliation: { pl: 'UPOKORZENIE! (OGÓRKIEM)', en: 'HUMILIATION! (BY CUCUMBER)' },
  poop: { pl: 'FUJ! WDEPNIĘCIE ROKU', en: 'EWW! MISSTEP OF THE YEAR' },
  winner: { pl: 'WYGRYWASZ! +1000 AURY', en: 'YOU WIN! +1000 AURA' },
  loser: { pl: 'SKILL ISSUE (I TAK CIĘ KOCHAMY)', en: 'SKILL ISSUE (WE LOVE YOU ANYWAY)' },
  vote: { pl: 'GŁOSOWANIE! KTÓRA BAJKA TERAZ?', en: 'VOTE! WHICH STORY NEXT?' },
  lead_taken: { pl: 'PROWADZISZ! SIGMA', en: 'YOU TAKE THE LEAD! SIGMA' },
  lead_lost: { pl: 'TRACISZ PROWADZENIE. BRUH', en: 'YOU LOSE THE LEAD. BRUH' },
  tied: { pl: 'REMIS! NIKT SIĘ NIE DZIELI', en: 'TIED! NOBODY IS SHARING' },
  spawn_protect: { pl: 'OCHRONA: MAMA PATRZY', en: 'PROTECTED: MOM IS WATCHING' },
  frag_limit_near: { pl: 'KONIEC BAJKI BLISKO!', en: 'THE STORY IS ALMOST OVER!' },
  overtime: { pl: 'DOGRYWKA! NIKT NIE IDZIE SPAĆ', en: 'OVERTIME! NOBODY GOES TO BED' },
  warmup: { pl: 'ROZGRZEWKA ŁAPEK', en: 'WARMING UP THE PAWS' },
  match_end: { pl: 'KONIEC BAJKI', en: 'THE END' },
  denied: { pl: 'A GUZIK!', en: 'DENIED!' },
  airshot: { pl: 'KOT W POWIETRZU!', en: 'CAT IN THE AIR!' },
  longshot: { pl: 'Z DRUGIEGO POKOJU!', en: 'FROM ANOTHER ROOM!' },
  backstab: { pl: 'A KUKU!', en: 'PEEKABOO!' },
  streak_ended: { pl: 'KONIEC SERII. LEŻAKOWANIE', en: 'STREAK OVER. NAP TIME' },
  suicide: { pl: 'SKILL ISSUE', en: 'SKILL ISSUE' },
};

/** Doge-speak style popup words shown around the screen on kills. */
export const MEME_POPUPS: string[] = [
  'wow',
  'such frag',
  'very miau',
  'much 67',
  '+1000 aury',
  'skill issue',
  'sigma moment',
  'bez kitu',
  'ale urwał',
  'so kuweta',
  'many chrupki',
  'such rizz',
  'very sigma',
  'much wow',
  'SIX SEVEN',
  '6-7',
  'mrau',
  'GG EZ',
  'ez',
  'bruh',
  'no cap',
  'kocie rizz',
  'aura +67',
  'git gud, kotku',
  'much pazur',
  'very headshot',
  'such kapeć',
  'wow kupa',
  'so skibidi',
  'duże W',
  'mega W',
  'sztos',
  'ale sztos',
  'essa',
  'sigma kot',
  'NPC detected',
  'zero cringe',
  'ale akcja',
  'ja nie mogę',
  'co za kot',
  'kozak',
  'petarda',
  'mlem',
  'chonk approved',
  'such śledź',
  'much bum',
  'very fik',
  'plot twist',
  'szacun',
  'sheesh',
  'tak się gra',
  'babcia dumna',
  'mama patrzy',
  'aura jak 500+',
  '2 fragi w cenie 1',
  'tylko dziś: -100% HP',
  'pov: wygrywasz',
  'nie ma, że boli',
  'a kto to widział',
  'do kuwety',
  'idź spać',
  'pora na drzemkę',
  'so pif-paf',
  'many łapki',
  'very puszysty',
  'such bajka',
  'koniec bajki',
  'literally miau',
];

// ---------------------------------------------------------------------------
// Bots
// ---------------------------------------------------------------------------

/** Bot nicknames (each at most 16 characters). */
export const BOT_NAMES: string[] = [
  'xX_Mruczek_Xx',
  'SigmaKot',
  'SkibidiKuweta',
  'PanKlusek',
  'Pierożek2015',
  'KotJanusza',
  'MiauMaster67',
  'Pysia',
  'Bigos',
  'DachowiecPL',
  'Kluska',
  'NieDlaPsa',
  'BabciaHalinka',
  'Kapeć67',
  'Mruczysław',
  'Miaugorzata',
  'Kocimir',
  'Futrzysław',
  'Wąsisław',
  'Kotosław',
  'xX_Pazur_Xx',
  'xXKuwetaXx',
  'KoxMruczek',
  'EzKotek',
  'GG_Mrau',
  'SigmaZKuwety',
  'RizzKot',
  'AuraFarmer67',
  'SkibidiMrau',
  'NoobekMiau',
  'ProKociak',
  'ChrupekPro',
  'Headshotek',
  'NosekSniper',
  'OgórekZTyłu',
  'Ogórkofob',
  'KartonEnjoyer',
  'KrólKuwety',
  'ŁowcaKropki',
  'PogromcaMyszy',
  'Mlekopij',
  'Sierściuch',
  'Kłaczek',
  'Pazurek',
  'Wąsacz',
  'Futrzak',
  'Rudzielec',
  'Tygrysek',
  'Mizia',
  'Pusia',
  'Łatek',
  'Kiciuś',
  'Mruczuś2014',
  'Zosia_z_3b',
  'Kot_z_5a',
  'Pyza',
  'Kopytko',
  'Knedel',
  'Naleśnik',
  'Pączek',
  'Sernik',
  'Makowiec',
  'Kisiel67',
  'Budyń',
  'Żurek',
  'Schabowy',
  'Kartofel',
  'Kompot',
  'RosółBabci',
  'KotletMielony',
  'ŚledźWOleju',
  'Zupa_Pomidorowa',
  'Leniwy_Pieróg',
  'Szpinak_Fuj',
  'PanKanapka',
  'PaniMiseczka',
  'WujekWąs',
  'CiociaKicia',
  'DziadekMruk',
  'KotSąsiada',
  'SąsiadZParteru',
  'PaniZPrzedszkola',
  'Leżakowanie',
  'BezDrzemki',
  'ZarazWracam',
  'MamaWoła',
  'AFK_NaObiedzie',
  'TataGraNocą',
  'ZmęczonyTata',
  'NiewyspanaMama',
  'NiePatrzPodNogi',
  'Wdepnął_W_To',
  'PingTysiąc',
  'MyszkaBezKulki',
  'NaPewnoNieBot',
  'CzłowiekSerio',
  'KotBezButów',
  'Tygrys_Pokojowy',
  'Lew_Kanapowy',
  'Pantera_Z_Bloku',
  'Ryś_Balkonowy',
  'Kocur_Osiedlowy',
  'GłodnyOd5Minut',
  'PustaMiska',
  'TrzeciaWNocy',
  'ZrzucamSzklanki',
  'SiedzęWKartonie',
  'DrapięKanapę',
  'ŚpięNaLaptopie',
  'Sześć_Siedem',
  'Six7Kot',
  'Kapcioszek',
];

const BOT_CHAT: Record<BotChatSituation, string[]> = {
  spawn: [
    'wracam',
    'już jestem',
    'ok, teraz na serio',
    'dobra, koniec żartów',
    'kto ma tęczę??',
    'mama dała mi jeszcze 10 minut',
    'tym razem patrzę pod nogi',
    'respawn i jazda',
    'gdzie jest kocimiętka',
    'o, znowu ja',
    'nowe życie, stare błędy',
    'zostało mi 8 żyć. chyba',
    'lecimy',
    'idę po was. powoli, ale idę',
    'koniec leżakowania',
    'back',
  ],
  kill: [
    '67',
    'six seven!!',
    'gg ez',
    'ez',
    'skill issue',
    'sigma',
    '+1000 aury',
    'siema, do widzenia',
    'przepraszam. żart, nie przepraszam',
    'mamo, patrz!!',
    'to nie cheaty, to talent',
    'idź spać',
    'pora na leżakowanie',
    'bruh, ja nawet nie celuję',
    'łatwo poszło',
    'kotek idzie spać',
    'nagrywa to ktoś?',
    'do kuwety',
    'tak grają npc',
    'rizz w łapkach',
    'ale urwał',
    '6... 7...',
  ],
  death: [
    'lag',
    'to był lag',
    'co',
    'bruh',
    'serio?',
    'myszka mi się zacięła',
    'kot mi wszedł na klawiaturę',
    'ale mnie ogórkiem...',
    'haxy',
    'nie liczy się',
    'to brat grał, nie ja',
    'mama mnie wołała',
    'słońce świeci mi w monitor',
    'ej no',
    'nie fair',
    'zgłaszam to pani',
    'aua',
    'zemsta będzie słodka',
    'ok, to bolało',
    'pauza! mówię pauza!',
    'f',
    'kto tak kampi??',
  ],
  win: [
    'gg',
    'gg ez',
    'ez',
    'gg, należy mi się jak 500+',
    'sigma wygrywa',
    'dziękuję mamie i kuwecie',
    'kto jest najlepszym kotkiem? ja',
    '67 67 67',
    'łatwo',
    'aura: nieskończoność',
    'dzięki za grę, było miło (mi)',
    'mówcie mi mistrzu',
    'rewanż? proszę bardzo',
    'idę po smaczka w nagrodę',
    'gg wp',
    'babcia będzie dumna',
  ],
  lose: [
    'gg',
    'gg wp',
    'rewanż!',
    'mapa była zła',
    'to przez laga',
    'nie liczy się, to rozgrzewka',
    'daję wam fory',
    'następna moja',
    'i tak mam lepszą aurę',
    'skill issue (mój)',
    'nie ma, że boli. gg',
    'mama mówi, że liczy się udział',
    'bruh',
    'kto głosował na tę mapę',
    'idę się wypłakać do kuwety',
    'gratki',
    'no dobra, gg',
  ],
  idle: [
    'ktoś widział kocimiętkę?',
    'mama woła na obiad, zaraz wracam',
    'kto kampi przy tęczy?',
    '67',
    'nudzi mi się',
    'gdzie wszyscy',
    'jest tu jakiś kot?',
    'piję mleko, nie strzelać',
    'chwila, drapię się',
    'kto zjadł tuńczyka',
    'ale tu ładnie narysowane',
    'siedzę w kartonie, nie przeszkadzać',
    'o, czerwona kropka',
    'pusta miska od 5 minut. tragedia',
    'zaraz dobranocka',
    'idę na leżakowanie. żart. idę po was',
    'kto ma sigma aim, łapka w górę',
    'ktoś chce się zamienić na ogórki?',
    'brb, kuweta',
    'babcia pyta, czy wygrywam',
    'jeszcze jeden mecz i spać. serio',
  ],
  true67: [
    'six seven!!!',
    '67!!!!',
    'o nie, to się dzieje naprawdę',
    'true six seven, ludzie!!',
    'widzieliście to??',
    'aura +10000',
    'legenda',
    'zgłaszam za bycie zbyt sigma',
    '67 67 67 67 67 67 67',
    'internet tego nie wytrzyma',
    'mamo, patrz!!',
    'to jest ten moment',
    'szacun',
    'sześć siedem, ja nie mogę',
    'wyłączam grę. żart. ale szacun',
    'kto to nagrał??',
  ],
  poop: [
    'kto mi podłożył kupę???',
    'fuj',
    'fuuuuj',
    'kto tu nie sprząta po sobie',
    'wdepnięte. super',
    'to podobno na szczęście...',
    'śmierdzi tu',
    'kuweta jest od tego!!',
    'zgłaszam to do sanepidu',
    'skibidi kuweta, serio?',
    'moje łapki...',
    'kto. to. zrobił.',
    'nie patrzę pod nogi, mój błąd',
    'brązowy alarm',
    'mama mnie nie wpuści do domu',
    'ale wtopa. dosłownie',
  ],
  greet: [
    'siema',
    'hej',
    'elo',
    'siemka, kotki',
    'cześć wszystkim',
    'gl hf',
    'miau',
    'dzień dobry, przychodzę po fragi',
    'hejka',
    'witam i o zdrowie pytam',
    'kto gra na serio?',
    'gramy fair, bez ogórków w plecy',
    'siema, jest tu jakaś sigma?',
    'mam 10 minut do kolacji, szybko',
    'yo',
    'dobry wieczór państwu',
  ],
  vote: [
    'głosuję na kosmos',
    'kuchnia!!',
    'tylko nie karton',
    'plac zabaw, proszę',
    'pokój zabaw > reszta',
    'kosmos kosmos kosmos',
    'obojętnie, i tak wygram',
    'ta sama jeszcze raz!',
    'kto głosuje na kuchnię, ten sigma',
    'kosmos, bo tam się wysoko skacze',
    'karton. jeśli się mieszczę, to siedzę',
    'dajcie kuchnię, burczy mi w brzuchu',
    'głosujcie mądrze',
    'jeszcze jedna mapa i idę spać. serio',
    'piaskownica to duża kuweta. plac!',
    'demokracja: wygrywa moja mapa',
  ],
};

/** A lower-case chat line for a bot (at most 80 characters). */
export function botChat(situation: BotChatSituation, rnd: number): string {
  return pick(BOT_CHAT[situation] ?? BOT_CHAT.idle, rnd);
}

// ---------------------------------------------------------------------------
// Loading screens, menu, morals
// ---------------------------------------------------------------------------

export const LOADING_TIPS: L10n[] = bank([
  ['Trafienie w głowę boli bardziej. Tak jak w życiu.', 'Headshots hurt more. Just like in life.'],
  ['Koty zawsze spadają na cztery łapy. Chyba że na kupę-minę.', 'Cats always land on their feet. Unless they land on a poop mine.'],
  ['Pierwszy chrupek z Miau-K 47 leci prosto. Potem ciągnij myszkę w dół.', 'The first kibble from the Meow-K 47 flies straight. After that, pull the mouse down.'],
  ['Stój, kiedy strzelasz. Biegaj, kiedy nie strzelasz. Proste.', 'Stand still when you shoot. Run when you do not. Simple.'],
  ['Shift to chodzenie na paluszkach. Cicho i celnie.', 'Shift means walking on tiptoe. Quiet and accurate.'],
  ['Kupa-mina uzbraja się sekundę. Potem czeka. Kupy są cierpliwe.', 'A poop mine takes one second to arm. Then it waits. Poops are patient.'],
  ['Ogórek w plecy boli najbardziej. Zwłaszcza dumę.', 'A cucumber in the back hurts the most. Especially your pride.'],
  ['Śledź odbija się od ścian. Rzucaj za róg. Zatkaj nos.', 'The herring bounces off walls. Throw it around corners. Hold your nose.'],
  ['Kocimiętka 67 mnoży obrażenia razy dwa i pół. Rozsądek dzieli przez zero.', 'Catnip 67 multiplies damage by two and a half. It divides common sense by zero.'],
  ['Zabójstwo leczy. Taniec nie leczy. Ale tańczyć trzeba.', 'A frag heals you. Dancing does not. But dance you must.'],
  ['Szósty i siódmy frag bez zgonu to TRUE SIX SEVEN. 670 punktów. I chaos.', 'Frags six and seven without dying make a TRUE SIX SEVEN. 670 points. And chaos.'],
  ['Klawisz V zmienia widok. Z trzeciej osoby widać własny ogon.', 'The V key changes the view. In third person you can see your own tail.'],
  ['Klawisz T to taniec six seven. Tańcz ostrożnie. Krytycy mają broń.', 'The T key is the six seven dance. Dance carefully. The critics are armed.'],
  ['Zmyk i Cień skaczą dwa razy. Reszta kotów patrzy z zazdrością.', 'Zoom and Shadow can jump twice. The other cats watch with envy.'],
  ['Kłębkomiot rozkręca się powoli. Prawy przycisk myszy rozkręca go zawczasu.', 'The Yarnstorm is slow to spin up. The right mouse button spins it up ahead of time.'],
  ['Wskaźnik Laserowy bez lunety trafia głównie w sufit. Użyj prawego przycisku myszy.', 'Without the scope the Laser Pointer mostly hits the ceiling. Use the right mouse button.'],
  ['Kartonowa zbroja bierze na siebie połowę obrażeń. Karton rozwiązuje większość kocich problemów.', 'Cardboard armor soaks up half the damage. A box solves most cat problems.'],
  ['Mleko: 25. Tuńczyk: 50. Bita śmietana: 100. Dietetyk nie pyta.', 'Milk: 25. Tuna: 50. Whipped cream: 100. The dietitian does not ask.'],
  ['Skacz w rytmie, a będziesz coraz szybciej. To się nazywa bunny hop. Króliki nie mają tu nic do gadania.', 'Jump in rhythm and you go faster and faster. It is called a bunny hop. The bunnies have no say in it.'],
  ['Tęczowe Działo ma trzy strzały i przebija wszystkich. Kto pierwszy, ten tęczowy.', 'The Rainbow Cannon has three shots and goes through everyone. First come, first rainbowed.'],
  ['Mecz trwa 6 minut i 7 sekund. Nie pytaj dlaczego. Wiesz dlaczego.', 'A match lasts 6 minutes and 7 seconds. Do not ask why. You know why.'],
  ['Po odrodzeniu masz chwilę ochrony. Mama patrzy. Potem mama odwraca wzrok.', 'After respawning you are protected for a moment. Mom is watching. Then Mom looks away.'],
  ['Babcia Mrau leczy się sama. Babcie są nie do zdarcia.', 'Granny Mrau heals on her own. Grandmas are indestructible.'],
  ['Chmura zapachu po kupie-minie spowalnia. I odbiera godność.', 'The stink cloud from a poop mine slows you down. And takes your dignity.'],
  ['Worek karmy uzupełnia amunicję. Dorzuca też śledzia i kupę-minę. Zbilansowana dieta.', 'A bag of kibble refills your ammo. It also adds a herring and a poop mine. A balanced diet.'],
  ['Bąbel nie biega. Bąbel nadchodzi.', 'Bubble does not run. Bubble arrives.'],
  ['Strzelanie w powietrzu jest niecelne. Wyjątek: gdy trafisz. Wtedy to styl.', 'Shooting in mid-air is inaccurate. Exception: when you hit. Then it is style.'],
  ['Kucnij, a rozrzut zmaleje. Małe koty to celne koty.', 'Crouch and your spread shrinks. Small cats are accurate cats.'],
  ['Karton, który się rusza, to nie karton. To Cień.', 'A box that moves is not a box. It is Shadow.'],
  ['Klawisz E to umiejętność Twojego kota. Naciskaj często. Sama się nie naciśnie.', "The E key is your cat's ability. Press it often. It will not press itself."],
  ['Głosuj na następną mapę. To jedyne wybory, w których wygrywa kosmos.', 'Vote for the next map. It is the only election that outer space can win.'],
  ['Jeśli przegrywasz, to lag. Jeśli wygrywasz, to talent.', 'If you are losing, it is lag. If you are winning, it is talent.'],
  ['Jeszcze jeden mecz i spać. Tak mówisz od trzech meczów.', 'One more match and then bed. You have been saying that for three matches.'],
  ['Tę książeczkę czytano już tysiąc razy. Dziś jest raz tysiąc pierwszy.', 'This book has been read a thousand times. Tonight is time one thousand and one.'],
  ['Dzieci śpią? To dobrze. Graj cicho.', 'Kids asleep? Good. Play quietly.'],
  ['Narrator czyta wszystko spokojnym głosem. Narrator też jest zmęczony.', 'The narrator reads everything in a calm voice. The narrator is tired too.'],
  ['A kto to widział, żeby kot miał karabin. Ty. Właśnie teraz.', 'A cat with a rifle. Whoever saw such a thing. You. Right now.'],
  ['Promocja: dwa fragi w cenie jednego. Wystarczy śledź i tłok.', 'Special offer: two frags for the price of one. All it takes is a herring and a crowd.'],
  ['Rosół babci leczy wszystko. W tej grze robi to mleko. Też dobre.', "Grandma's chicken soup cures everything. In this game milk does that. Also good."],
  ['Nie ma, że boli. Jest respawn.', 'No whining. There is a respawn.'],
]);

/** Rotating subtitles under the logo on the book-cover main menu ("Kici-Shooter 67 mówi: ..."). */
export const MENU_SUBTITLES: L10n[] = bank([
  ['mówi: "SIX SEVEN!"', 'says: "SIX SEVEN!"'],
  ['nie chce spać', 'will not go to sleep'],
  ['i kupa-mina', 'and the poop mine'],
  ['idzie do przedszkola (uzbrojony)', 'goes to kindergarten (armed)'],
  ['nie dzieli się zabawkami', 'does not share toys'],
  ['i wybuchowy śledź', 'and the explosive herring'],
  ['sprząta pokój (Kłębkomiotem)', 'tidies the room (with a Yarnstorm)'],
  ['mówi: skill issue', 'says: skill issue'],
  ['zakłada kapcie', 'puts on slippers'],
  ['nie lubi ogórków', 'does not like cucumbers'],
  ['liczy do siedmiu', 'counts to seven'],
  ['ma +1000 aury', 'has +1000 aura'],
  ['i pierwsza kocimiętka', 'and the first catnip'],
  ['jedzie na wakacje (po fragi)', 'goes on vacation (for the frags)'],
  ['myje łapki', 'washes paws'],
  ['mówi: GG EZ', 'says: GG EZ'],
  ['zostaje sigmą', 'becomes a sigma'],
  ['gubi kapcia', 'loses a slipper'],
  ['robi headshota', 'lands a headshot'],
  ['czytany po raz tysiąc pierwszy', 'read for the one thousand and first time'],
  ['mówi: PIF-PAF!', 'says: PEW-PEW!'],
  ['i bardzo zmęczony narrator', 'and the very tired narrator'],
]);

/** Fake "also in this series" back-cover titles. */
export const SERIES_TITLES: L10n[] = bank([
  ['Kici-Shooter na nocniku', 'Kici-Shooter on the potty'],
  ['Kici-Shooter u dentysty (z Miau-K 47)', 'Kici-Shooter at the dentist (with a Meow-K 47)'],
  ['Kici-Shooter mówi: skill issue', 'Kici-Shooter says: skill issue'],
  ['Kici-Shooter i pierwszy headshot', 'Kici-Shooter and the first headshot'],
  ['Kici-Shooter idzie do przedszkola', 'Kici-Shooter goes to kindergarten'],
  ['Kici-Shooter nie chce spać', 'Kici-Shooter will not go to sleep'],
  ['Kici-Shooter mówi: przepraszam (po headshocie)', 'Kici-Shooter says: sorry (after the headshot)'],
  ['Kici-Shooter gotuje rosół (z wybuchowym śledziem)', 'Kici-Shooter cooks soup (with explosive herring)'],
  ['Kici-Shooter ma braciszka (i daje mu fory)', 'Kici-Shooter has a baby brother (and goes easy on him)'],
  ['Kici-Shooter na rowerze. Pierwszy bunny hop', 'Kici-Shooter on a bike. The first bunny hop'],
  ['Kici-Shooter na basenie. Koty nie lubią wody', 'Kici-Shooter at the pool. Cats do not like water'],
  ['Kici-Shooter ma urodziny. Dostaje Rybomiot', 'Kici-Shooter has a birthday. And gets a Fish Launcher'],
  ['Kici-Shooter u babci (dostaje kapciem)', "Kici-Shooter at Grandma's (and gets the slipper)"],
  ['Kici-Shooter dzieli się zabawkami. Żart', 'Kici-Shooter shares toys. Just kidding'],
  ['Kici-Shooter myje zęby. I przeładowuje', 'Kici-Shooter brushes teeth. And reloads'],
  ['Kici-Shooter piecze ciasto (BUM)', 'Kici-Shooter bakes a cake (BOOM)'],
  ['Kici-Shooter leci w kosmos', 'Kici-Shooter flies to space'],
  ['Kici-Shooter mówi: PIF-PAF!', 'Kici-Shooter says: PEW-PEW!'],
  ['Kici-Shooter i straszny ogórek', 'Kici-Shooter and the scary cucumber'],
  ['Kici-Shooter gubi kapcia', 'Kici-Shooter loses a slipper'],
  ['Kici-Shooter liczy do siedmiu (od sześciu)', 'Kici-Shooter counts to seven (starting at six)'],
  ['Kici-Shooter i wielka kupa-mina', 'Kici-Shooter and the big poop mine'],
  ['Kici-Shooter nie lubi przegrywać', 'Kici-Shooter does not like losing'],
  ['Kici-Shooter u lekarza. To tylko lag', 'Kici-Shooter at the doctor. It is only lag'],
  ['Kici-Shooter lepi bałwana. Bałwan ma lepszy aim', 'Kici-Shooter builds a snowman. The snowman has better aim'],
  ['Kici-Shooter na leżakowaniu (nikt nie śpi)', 'Kici-Shooter at nap time (nobody sleeps)'],
  ['Kici-Shooter mówi dobranoc. O trzeciej w nocy', 'Kici-Shooter says goodnight. At 3 AM'],
  ['Kici-Shooter i 500 plus (aury)', 'Kici-Shooter and the 500 bonus (of aura)'],
  ['Kici-Shooter robi zakupy. Chrupki w promocji', 'Kici-Shooter goes shopping. Kibble is on sale'],
  ['Kici-Shooter zostaje sigmą', 'Kici-Shooter becomes a sigma'],
  ['Kici-Shooter sprząta kuwetę. Żart. Minuje', 'Kici-Shooter cleans the litter box. Just kidding. Mines it'],
  ['Wielka księga Kici-Shootera: 67 bajek na dobranoc', 'The Big Book of Kici-Shooter: 67 bedtime stories'],
]);

/** Extra end-of-match morals (maps also have their own). */
export const MORALS: L10n[] = bank([
  ['Morał: dzielimy się zabawkami. Ale nie Rybomiotem.', 'Moral: we share our toys. But not the Fish Launcher.'],
  ['Morał: kto pierwszy, ten lepszy. Kto ostatni, ten gapa.', 'Moral: first come, first served. Last come, last place.'],
  ['Morał: zawsze patrzymy pod łapki.', 'Moral: we always watch our paws.'],
  ['Morał: po zabawie sprzątamy. Kupy-miny też.', 'Moral: we tidy up after playing. Poop mines too.'],
  ['Morał: nie tańczymy, kiedy inni celują.', 'Moral: we do not dance while others are aiming.'],
  ['Morał: warzywa są ważne. Zwłaszcza ogórek.', 'Moral: vegetables are important. Especially the cucumber.'],
  ['Morał: babci się nie pyskuje. Babcia ma Kapciomiot.', 'Moral: we do not talk back to Grandma. Grandma has a Slipper Cannon.'],
  ['Morał: przegrywać też trzeba umieć. Niektórzy umieją bardzo dobrze.', 'Moral: losing is a skill too. Some are very skilled.'],
  ['Morał: liczy się udział. I fragi. Głównie fragi.', 'Moral: taking part is what counts. And frags. Mostly frags.'],
  ['Morał: po szóstce jest siódemka. Zawsze.', 'Moral: after six comes seven. Always.'],
  ['Morał: kto pod kim kupy kopie, ten sam w nie wpada.', 'Moral: he who lays a poop mine for others steps in it himself.'],
  ['Morał: nie wszystko, co czerwone i świeci, da się złapać.', 'Moral: not everything red and shiny can be caught.'],
  ['Morał: dzieci i ryby głosu nie mają. Chyba że ryba robi BUM.', 'Moral: fish should be seen and not heard. Unless the fish goes BOOM.'],
  ['Morał: karton rozwiązuje wszystkie problemy. Oprócz Tęczowego Działa.', 'Moral: a cardboard box solves every problem. Except the Rainbow Cannon.'],
  ['Morał: kto rano wstaje, ten ma lepszy ping.', 'Moral: the early bird gets the better ping.'],
  ['Morał: gdzie dwóch się bije, tam trzeci rzuca śledzia.', 'Moral: when two cats fight, the third one throws a herring.'],
  ['Morał: nie chwal dnia przed zachodem słońca. Ani serii przed siódmym fragiem.', 'Moral: do not count your frags before they hatch. Especially not the seventh.'],
  ['Morał: bez pracy nie ma kołaczy. Bez celowania nie ma 67.', 'Moral: no pain, no gain. No aim, no 67.'],
  ['Morał: mądry kot po szkodzie. A po kupie-minie jeszcze mądrzejszy.', 'Moral: a cat is wiser after the event. And wiser still after the poop mine.'],
  ['Morał: lepszy Psik w łapce niż Tęczowe Działo na dachu.', 'Moral: a Squirt in the paw is worth two Rainbow Cannons on the roof.'],
  ['Morał: ciekawość to pierwszy stopień do respawnu.', 'Moral: curiosity respawned the cat.'],
  ['Morał: aura nie rośnie na drzewach. Aurę się farmi.', 'Moral: aura does not grow on trees. Aura is farmed.'],
  ['Morał: po każdym meczu myjemy łapki.', 'Moral: we wash our paws after every match.'],
  ['Morał: mówimy proszę, dziękuję i GG.', 'Moral: we say please, thank you and GG.'],
  ['Morał: kto się śmieje ostatni, ten ma laga.', 'Moral: he who laughs last has lag.'],
  ['Morał: wszyscy są zwycięzcami. Ale puchar jest jeden.', 'Moral: everyone is a winner. But there is only one trophy.'],
  ['Morał: co za dużo, to niezdrowo. Nie dotyczy śledzi.', 'Moral: too much of a good thing is bad for you. Does not apply to herring.'],
  ['Morał: a teraz spać. Naprawdę. Jeszcze tylko jeden mecz.', 'Moral: and now to bed. Really. Just one more match.'],
  ['Morał: nie ma morału. Jest 67.', 'Moral: there is no moral. There is 67.'],
]);

// ---------------------------------------------------------------------------
// Narrated join / leave / respawn / result lines
// ---------------------------------------------------------------------------

/** Narrated "player joined" lines; {n} = player name. Use with fillLine(). */
export const JOIN_LINES: L10n[] = bank([
  ['To jest {n}. {n} przychodzi się pobawić.', 'This is {n}. {n} has come to play.'],
  ['Puk, puk. To {n}. {n} ma broń i dobre chęci.', 'Knock, knock. It is {n}. {n} has a weapon and good intentions.'],
  ['{n} wchodzi do pokoju. Nie zdejmuje butów. A kto to widział.', '{n} walks into the room. Shoes still on. Well, I never.'],
  ['Nowy kotek na stronie! To {n}. Przywitajcie się. Ostrożnie.', 'A new kitty on the page! It is {n}. Say hello. Carefully.'],
  ['{n} dołącza do bajki. Bajka robi się głośniejsza.', '{n} joins the story. The story gets louder.'],
  ['Przychodzi {n}. Mama pozwala. Ale tylko do kolacji.', 'Here comes {n}. Mom said yes. But only until dinner.'],
  ['{n} siada do zabawy. Zabawki są naładowane.', '{n} sits down to play. The toys are loaded.'],
  ['{n} wskakuje do gry. Na cztery łapy.', '{n} jumps into the game. Landing on all four paws.'],
  ['Uwaga, kotki. Idzie {n}.', 'Heads up, kitties. Here comes {n}.'],
]);

/** Narrated "player left" lines; {n} = player name. Use with fillLine(). */
export const LEAVE_LINES: L10n[] = bank([
  ['{n} idzie do domu. Wszyscy machają: papa.', '{n} goes home. Everybody waves: bye-bye.'],
  ['{n} idzie na obiad. Rosół stygnie.', '{n} goes to dinner. The soup is getting cold.'],
  ['Mama woła. {n} wychodzi. Nie ma dyskusji.', 'Mom is calling. {n} leaves. No discussion.'],
  ['{n} zamyka książeczkę. Dobranoc.', '{n} closes the book. Goodnight.'],
  ['{n} znika ze strony. Zostaje tylko pusta miseczka.', '{n} disappears from the page. Only an empty bowl remains.'],
  ['{n} idzie spać. Tym razem naprawdę.', '{n} goes to sleep. For real this time.'],
  ['To jest {n}. {n} wychodzi. Rage quit? Narrator nie ocenia.', 'This is {n}. {n} leaves. Rage quit? The narrator does not judge.'],
  ['{n} wraca do przedszkola. Tam jest spokojniej.', '{n} goes back to kindergarten. It is calmer there.'],
  ['{n} kończy zabawę. Babcia stoi w drzwiach.', '{n} is done playing. Grandma is standing in the doorway.'],
]);

/** Shown to the local player on respawn (second person). */
export const RESPAWN_LINES: L10n[] = bank([
  ['Wstajesz. Otrzepujesz futerko. Jeszcze raz.', 'You get up. You dust off your fur. Once more.'],
  ['Zostało Ci osiem żyć. Mniej więcej.', 'You have eight lives left. More or less.'],
  ['Dzień dobry, kotku. Koniec drzemki.', 'Good morning, kitty. Nap is over.'],
  ['Nowa strona. Ten sam kotek. Lepszy plan.', 'New page. Same kitty. Better plan.'],
  ['Wracasz do zabawy. Tym razem patrz pod łapki.', 'Back to playing. Watch your paws this time.'],
  ['Koniec leżakowania. Do boju.', 'Nap time is over. Off you go.'],
  ['Hop! Znowu jesteś. Ktoś się zdziwi.', 'Hop! Here you are again. Somebody is in for a surprise.'],
  ['Mleko wypite? Łapki umyte? To strzelamy.', 'Milk finished? Paws washed? Then we shoot.'],
  ['Narrator w Ciebie wierzy. Trochę.', 'The narrator believes in you. A little.'],
  ['Jeszcze raz. I jeszcze raz. Tak się czyta bajki.', 'Again. And again. That is how stories are read.'],
  ['Wracasz w jednym kawałku. Puszystym.', 'You are back in one piece. A fluffy one.'],
]);

/** End-of-match line for the winner (second person). */
export const WIN_LINES: L10n[] = bank([
  ['Wygrywasz. Jesteś najlepszym kotkiem na tej stronie.', 'You win. You are the best kitty on this page.'],
  ['Pierwsze miejsce. Mama będzie dumna. Babcia już jest.', 'First place. Mom will be proud. Grandma already is.'],
  ['Wygrana! +1000 aury. Aura nie mieści się w kartonie.', 'Victory! +1000 aura. The aura does not fit in the box.'],
  ['To jest zwycięzca. Zwycięzca to Ty. Koniec bajki.', 'This is the winner. The winner is you. The end.'],
  ['GG EZ, mówi internet. Brawo, mówi narrator.', 'GG EZ, says the internet. Well done, says the narrator.'],
  ['Wszyscy są smutnymi kotkami. Oprócz Ciebie.', 'Everybody is a sad kitty. Except you.'],
  ['Sigma. Tak po prostu. Sigma.', 'Sigma. Just like that. Sigma.'],
  ['Możesz tańczyć. Teraz naprawdę wolno.', 'You may dance. Now it really is allowed.'],
  ['Puchar jest Twój. Kuweta też. Wszystko jest Twoje.', 'The trophy is yours. So is the litter box. Everything is yours.'],
]);

/** End-of-match line for everybody else (second person). */
export const LOSE_LINES: L10n[] = bank([
  ['Nie wygrywasz. Ale ładnie biegasz.', 'You do not win. But you run nicely.'],
  ['Liczy się udział. Tak mówią ci, którzy nie wygrywają.', 'Taking part is what counts. That is what those who do not win say.'],
  ['Skill issue. Nic nie szkodzi. Jutro też jest dzień.', 'Skill issue. Never mind. Tomorrow is another day.'],
  ['Przegrana. Minus aura. Plus doświadczenie.', 'Defeat. Minus aura. Plus experience.'],
  ['Nie ma, że boli. Jest rewanż.', 'No whining. There is a rematch.'],
  ['To była rozgrzewka. Tak powiemy wszystkim.', 'That was a warm-up. That is what we will tell everyone.'],
  ['Ktoś musi nie wygrać. Dziś to Ty.', 'Somebody has to not win. Today it is you.'],
  ['Narrator i tak Cię lubi. Narrator lubi wszystkie kotki.', 'The narrator likes you anyway. The narrator likes all kitties.'],
  ['Głowa do góry. Byle nie nad osłonę.', 'Chin up. Just not above cover.'],
]);

/** "How to play" book pages in narrator voice (default key bindings). */
export const HOWTO_PAGES: { title: L10n; lines: L10n[] }[] = [
  {
    title: { pl: 'Kotek uczy się chodzić (i strzelać)', en: 'Kitty learns to walk (and shoot)' },
    lines: bank([
      ['To jest kotek. Kotek chodzi na WSAD. Kotek skacze spacją.', 'This is a kitty. The kitty walks with WASD. The kitty jumps with Space.'],
      ['Lewy przycisk myszy robi pif-paf. Prawy robi coś ekstra: lunetę albo rozkręcanie Kłębkomiotu.', 'The left mouse button goes pew-pew. The right one does something extra: a scope, or spinning up the Yarnstorm.'],
      ['R przeładowuje. Kotek, który nie przeładowuje, robi klik zamiast pif-paf.', 'R reloads. A kitty who does not reload goes click instead of pew-pew.'],
      ['Pierwsze strzały lecą prosto. Potem broń ucieka w górę. Ciągnij myszkę w dół.', 'The first shots fly straight. Then the gun climbs. Pull the mouse down.'],
      ['Kto biega i skacze, ten trafia w ścianę. Kto stoi, ten trafia w nosek.', 'Run and jump, and you hit the wall. Stand still, and you hit the nose.'],
      ['Shift to chodzenie na paluszkach: cicho i celnie. Ctrl to kucanie: jeszcze celniej.', 'Shift is walking on tiptoe: quiet and accurate. Ctrl is crouching: even more accurate.'],
      ['Skacz w rytmie i skręcaj w locie. Kotek przyspiesza. To bunny hop. Króliki są zazdrosne.', 'Jump in rhythm and turn in mid-air. The kitty speeds up. That is a bunny hop. The bunnies are jealous.'],
      ['Klawisze od 1 do 5 to zabawki: broń, Psik, Ogórek, Śledź i Kupa-Mina. V zmienia widok.', 'Keys 1 to 5 are your toys: main weapon, Squirt, Cucumber, Herring and Poop Mine. V changes the view.'],
      ['Tab pokazuje tabelę. Enter otwiera czat. Bądź miłym kotkiem.', 'Tab shows the scoreboard. Enter opens the chat. Be a nice kitty.'],
    ]),
  },
  {
    title: { pl: 'Siedem kotków, siedem charakterów', en: 'Seven kitties, seven tempers' },
    lines: bank([
      ['Psotka ma Miau-K 47. Psotka jest dobra na początek. E: Dziewięć Żyć leczy.', 'Psotka has a Meow-K 47. Psotka is a good cat to start with. E: Nine Lives heals.'],
      ['Bąbel jest duży i powolny. Bąbel ma Kłębkomiot. E: Brzuszek robi BĘC.', 'Bubble is big and slow. Bubble has a Yarnstorm. E: the Belly goes BONK.'],
      ['Zmyk jest szybki i skacze dwa razy. E: Głupawka. Zmyk nie stoi w miejscu. Ty też nie stój.', 'Zoom is fast and jumps twice. E: Zoomies. Zoom never stands still. Neither should you.'],
      ['Hrabia Wąsik ma Wskaźnik Laserowy. Jeden strzał w głowę, jeden smutny kotek. E: widzi przez ściany.', 'Count Whiskers has a Laser Pointer. One headshot, one sad kitty. E: he sees through walls.'],
      ['Rybka ma Rybomiot i trzy kupy-miny. E: Deszcz Śledzi. Weź parasol.', 'Fishy has a Fish Launcher and three poop mines. E: Herring Rain. Bring an umbrella.'],
      ['Cień jest cichy. Cień ma Drapaki. E: Cień jest kartonem. Ogórek w plecy od Cienia kończy rozmowę.', 'Shadow is quiet. Shadow has Scratchers. E: Shadow is a box. A cucumber in the back from Shadow ends the conversation.'],
      ['Babcia Mrau ma Kapciomiot. E: Miseczka Mleka leczy. Babci się nie pyskuje.', 'Granny Mrau has a Slipper Cannon. E: the Bowl of Milk heals. Nobody talks back to Granny.'],
      ['Kotka zmieniasz klawiszem M. Nowy kotek przychodzi po następnej drzemce.', 'Press M to change your cat. The new kitty arrives after your next nap.'],
    ]),
  },
  {
    title: { pl: 'Smaczki, kocimiętka i niespodzianki', en: 'Treats, catnip and surprises' },
    lines: bank([
      ['Mleko daje 25 zdrowia. Tuńczyk 50. Bita śmietana 100, nawet ponad kreskę.', 'Milk gives 25 health. Tuna gives 50. Whipped cream gives 100, even over the line.'],
      ['Worek karmy to amunicja. Do tego jeden śledź i jedna kupa-mina. Gratis.', 'A bag of kibble is ammo. Plus one herring and one poop mine. On the house.'],
      ['Kartonowa zbroja bierze na siebie połowę kuku.', 'Cardboard armor takes half of every boo-boo.'],
      ['Kocimiętka GŁUPAWKA: biegasz szybciej i strzelasz szybciej. Przez 12 sekund.', 'Catnip ZOOMIES: you run faster and shoot faster. For 12 seconds.'],
      ['Kocimiętka TRYB 67: obrażenia razy dwa i pół. 10 sekund chaosu.', 'Catnip MODE 67: damage times two and a half. 10 seconds of chaos.'],
      ['Smaczek CHONK: jesteś wielkim kotem. Boli o połowę mniej. Trudniej się schować.', 'Treat CHONK: you are a huge cat. It hurts half as much. Hiding gets harder.'],
      ['Tęczowe Działo ma trzy strzały. Tęcza przechodzi przez wszystkich.', 'The Rainbow Cannon has three shots. The rainbow goes through everyone.'],
      ['Śledź (4 albo G): rzucasz, odbija się, robi BUM. Własny śledź też boli.', 'Herring (4 or G): you throw it, it bounces, it goes BOOM. Your own herring hurts too.'],
      ['Kupa-Mina (5 albo X): kładziesz, uzbraja się sekundę, czeka. Kto wdepnie, ten fuj. Chmurka zapachu spowalnia.', 'Poop Mine (5 or X): you place it, it arms for a second, it waits. Whoever steps in it: eww. The stink cloud slows you down.'],
    ]),
  },
  {
    title: { pl: 'Zasada SIX SEVEN', en: 'The SIX SEVEN rule' },
    lines: bank([
      ['Każdy frag to 67 punktów. Zawsze 67. Tak jest i już.', 'Every frag is worth 67 points. Always 67. That is just how it is.'],
      ['Po każdym fragu kotek krzyczy: SIX SEVEN! I tańczy. Łapki w górę, łapki w dół.', 'After every frag the kitty screams: SIX SEVEN! And dances. Paws up, paws down.'],
      ['Taniec nie przeszkadza w strzelaniu. Kotek umie jedno i drugie naraz.', 'The dance does not stop the shooting. The kitty can do both at once.'],
      ['Szósty frag, a zaraz po nim siódmy, bez żadnej drzemki po drodze. To jest TRUE SIX SEVEN.', 'The sixth frag, and right after it the seventh, with no nap in between. That is a TRUE SIX SEVEN.'],
      ['TRUE SIX SEVEN daje 670 punktów. Cały serwer to widzi. Cały serwer to słyszy.', 'A TRUE SIX SEVEN is worth 670 points. The whole server sees it. The whole server hears it.'],
      ['Mecz trwa 6 minut i 7 sekund. Albo do limitu fragów. Kto ma najwięcej punktów, ten wygrywa.', 'A match lasts 6 minutes and 7 seconds. Or until the frag limit. Whoever has the most points wins.'],
      ['T to taniec na życzenie. B to koło tańców. Tańcz ostrożnie.', 'T is a dance on demand. B is the dance wheel. Dance carefully.'],
      ['Na końcu jest podium, morał i głosowanie na następną bajkę. A potem jeszcze raz. I jeszcze raz.', 'At the end there is a podium, a moral and a vote for the next story. And then again. And again.'],
    ]),
  },
];

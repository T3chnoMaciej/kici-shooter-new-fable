/** Kici-Shooter 67 HUD - string table (Polish primary, English secondary). */
import type { L10n } from '../../../shared/types';
import { registerStrings } from '../../i18n';

export const HUD_STRINGS: Record<string, L10n> = {
  'hud.key.space': { pl: 'Spacja', en: 'Space' },
  'hud.key.lmb': { pl: 'LPM', en: 'LMB' },
  'hud.key.mmb': { pl: 'ŚPM', en: 'MMB' },
  'hud.key.rmb': { pl: 'PPM', en: 'RMB' },

  // vitals
  'hud.hp': { pl: 'MLEKO', en: 'MILK' },
  'hud.armor': { pl: 'KARTON', en: 'CARDBOARD' },
  'hud.overheal': { pl: 'ŚMIETANKA!', en: 'CREAMED UP!' },
  'hud.pw.zoomies': { pl: 'GŁUPAWKA', en: 'ZOOMIES' },
  'hud.pw.mode67': { pl: 'TRYB 67', en: 'MODE 67' },
  'hud.pw.chonk': { pl: 'CHONK', en: 'CHONK' },

  // weapon
  'hud.reload': { pl: 'PRZEŁADUJ [{0}]', en: 'RELOAD [{0}]' },
  'hud.nextcat': { pl: 'Po odrodzeniu: {0}', en: 'After respawn: {0}' },
  'hud.gun.level': { pl: 'poz. {0}', en: 'lvl {0}' },
  'hud.gun.max': { pl: 'MAX', en: 'MAX' },
  'hud.reload.touch': { pl: 'PRZEŁADUJ', en: 'RELOAD' },
  'hud.reloading': { pl: 'Kot ładuje. Kot jest zajęty.', en: 'Cat reloads. Cat is busy.' },
  'hud.noammo': { pl: 'PUSTO. Zmień zabawkę.', en: 'EMPTY. Pick another toy.' },
  'hud.lowammo': { pl: 'mało chrupków', en: 'low on kibble' },
  'hud.pcs': { pl: 'szt.', en: 'pcs' },
  'hud.ab.ready': { pl: 'GOTOWE', en: 'READY' },
  'hud.ab.active': { pl: 'DZIAŁA', en: 'ACTIVE' },

  // match info
  'hud.rank': { pl: 'miejsce', en: 'place' },
  'hud.leader': { pl: 'prowadzi', en: 'leader' },
  'hud.leader.you': { pl: 'prowadzisz!', en: 'you lead!' },
  'hud.fraglimit': { pl: 'do {0}', en: 'to {0}' },
  'hud.warmup.line': { pl: 'Koty myją łapki. Zaraz zaczynamy.', en: 'Cats wash their paws. We start in a moment.' },
  'hud.warmup.page': { pl: 'Dziś czytamy:', en: 'Tonight we read:' },
  'hud.fight': { pl: 'DO KUWETY!', en: 'TO THE LITTER BOX!' },

  // kill feed badges
  'hud.badge.head': { pl: 'W GŁOWĘ', en: 'HEADSHOT' },
  'hud.badge.poop': { pl: 'KUPA', en: 'POOP' },
  'hud.badge.back': { pl: 'W PLECY', en: 'BACKSTAB' },
  'hud.badge.air': { pl: 'W LOCIE', en: 'AIRBORNE' },
  'hud.badge.long': { pl: 'Z DALEKA', en: 'LONGSHOT' },
  'hud.badge.revenge': { pl: 'ZEMSTA', en: 'REVENGE' },
  'hud.badge.true67': { pl: 'TRUE 67', en: 'TRUE 67' },

  // announcements
  'hud.sixseven': { pl: 'SIX SEVEN!', en: 'SIX SEVEN!' },
  'hud.kill.victim': { pl: '{0} jest smutnym kotkiem.', en: '{0} is a sad kitty.' },
  'hud.pts.kill': { pl: 'frag', en: 'frag' },
  'hud.pts.head': { pl: 'w głowę', en: 'headshot' },
  'hud.pts.streak': { pl: 'seria x{0}', en: 'streak x{0}' },
  'hud.pts.true67': { pl: 'TRUE SIX SEVEN', en: 'TRUE SIX SEVEN' },
  'hud.ann.first_blood': { pl: 'PIERWSZE MIAU', en: 'FIRST MEOW' },
  'hud.ann.xmas_star': { pl: 'PIERWSZA GWIAZDKA!', en: 'THE FIRST STAR!' },
  'hud.xmas.star.line': { pl: 'Kotki dostają prezenty. Ostatni kotek dostaje najlepszy.', en: 'Kitties get presents. The last kitty gets the best one.' },
  'hud.xmas.star.in': { pl: 'gwiazdka za', en: 'star in' },
  'hud.ann.revenge': { pl: 'ZEMSTA JEST SŁODKA', en: 'REVENGE IS SWEET' },
  'hud.ann.headshot': { pl: 'PROSTO W NOSEK', en: 'RIGHT ON THE NOSE' },
  'hud.ann.backstab': { pl: 'OGÓREK ZA PLECAMI', en: 'CUCUMBER BEHIND YOU' },
  'hud.ann.poop': { pl: 'KTOŚ WDEPNĄŁ', en: 'SOMEBODY STEPPED IN IT' },
  'hud.ann.airborne': { pl: 'KOT LATAJĄCY', en: 'FLYING CAT' },
  'hud.ann.longshot': { pl: 'Z DRUGIEGO POKOJU', en: 'FROM THE OTHER ROOM' },
  'hud.ann.ended': { pl: 'KONIEC BAJKI DLA: {0}', en: 'STORY OVER FOR: {0}' },
  'hud.ann.dancing': { pl: 'NIE TAŃCZY SIĘ NA WOJNIE', en: 'NO DANCING IN A WARZONE' },
  'hud.dealwithit': { pl: 'RADŹ SOBIE Z TYM', en: 'DEAL WITH IT' },
  'hud.true67.title': { pl: 'TRUE SIX SEVEN', en: 'TRUE SIX SEVEN' },
  'hud.true67.who': { pl: '{0} robi sześć. {0} robi siedem. Wszyscy patrzą.', en: '{0} does six. {0} does seven. Everybody stares.' },
  'hud.true67.you': { pl: 'To ty. Robisz sześć. Robisz siedem. Mama nie rozumie.', en: 'It is you. You do six. You do seven. Mom does not get it.' },
  'hud.true67.banner': { pl: 'TRUE SIX SEVEN: {0}', en: 'TRUE SIX SEVEN: {0}' },

  // pickups
  'hud.pick.milk': { pl: '+25 mleko', en: '+25 milk' },
  'hud.pick.tuna': { pl: '+50 tuńczyk', en: '+50 tuna' },
  'hud.pick.cream': { pl: '+100 śmietanka', en: '+100 cream' },
  'hud.pick.kibble': { pl: '+ chrupki, śledź i kupa', en: '+ kibble, herring and poop' },
  'hud.pick.armor': { pl: '+50 karton', en: '+50 cardboard' },

  // chat
  'hud.chat.label': { pl: 'Kot mówi:', en: 'Cat says:' },
  'hud.chat.placeholder': { pl: 'napisz coś miłego (albo nie)', en: 'type something nice (or not)' },
  'hud.chat.hint': { pl: 'Enter - wyślij   Esc - schowaj', en: 'Enter - send   Esc - hide' },
  'hud.chat.bot': { pl: 'BOT', en: 'BOT' },
  'hud.join.0': { pl: '{0} wchodzi do pokoju. {0} nie puka.', en: '{0} enters the room. {0} does not knock.' },
  'hud.join.1': { pl: 'To jest {0}. {0} chce się bawić.', en: 'This is {0}. {0} wants to play.' },
  'hud.join.2': { pl: '{0} przychodzi. {0} nie zdejmuje butów.', en: '{0} arrives. {0} keeps the shoes on.' },
  'hud.leave.0': { pl: '{0} idzie do domu. Mama woła na obiad.', en: '{0} goes home. Mom is calling for dinner.' },
  'hud.leave.1': { pl: '{0} wychodzi. {0} nie mówi do widzenia.', en: '{0} leaves. {0} does not say goodbye.' },
  'hud.leave.2': { pl: '{0} zabiera zabawki i idzie.', en: '{0} takes the toys and leaves.' },

  // emotes
  'hud.emote.title': { pl: 'Tańce', en: 'Dances' },
  'hud.emote.hint.touch': { pl: 'stuknij minkę', en: 'tap a face' },
  'hud.emote.hint.pad': { pl: 'wychyl gałkę, puść przycisk', en: 'tilt the stick, release the button' },
  'hud.emote.hint': { pl: 'rusz myszką, puść klawisz', en: 'move the mouse, release the key' },

  // scoreboard
  'hud.sb.title': { pl: 'Dziennik przedszkolny', en: 'Kindergarten Register' },
  'hud.sb.group': { pl: 'Grupa: Kotki. Przedmiot: strzelanie.', en: 'Group: Kittens. Subject: shooting.' },
  'hud.sb.name': { pl: 'Imię kotka', en: "Kitty's name" },
  'hud.sb.level': { pl: 'Poz.', en: 'Lvl' },
  'hud.sb.kills': { pl: 'Fragi', en: 'Frags' },
  'hud.sb.deaths': { pl: 'Drzemki', en: 'Naps' },
  'hud.sb.score': { pl: 'Punkty', en: 'Score' },
  'hud.sb.ping': { pl: 'Ping', en: 'Ping' },
  'hud.sb.bot': { pl: 'BOT', en: 'BOT' },
  'hud.sb.you': { pl: 'TY', en: 'YOU' },
  'hud.sb.offline': { pl: 'Zabawa w domu (offline)', en: 'Playing at home (offline)' },
  'hud.sb.room': { pl: 'Pokój: {0}', en: 'Room: {0}' },
  'hud.sb.cats': { pl: 'kotków: {0}', en: 'cats: {0}' },
  'hud.sb.timeleft': { pl: 'do końca bajki', en: 'until the story ends' },
  'hud.sb.note': { pl: 'Uwaga do dziennika: nie wolno gryźć kolegów. Strzelać wolno.', en: 'Note to parents: no biting your friends. Shooting is fine.' },
  'hud.sb.limit': { pl: 'Limit fragów: {0}', en: 'Frag limit: {0}' },

  // death
  'hud.death.by': { pl: 'To zrobił kotek:', en: 'This kitty did it:' },
  'hud.death.self': { pl: 'Nikt ci nie pomógł. Zrobiłeś to sam.', en: 'Nobody helped. You did this yourself.' },
  'hud.death.hp': { pl: 'zostało mu {0} mleka', en: '{0} milk left' },
  'hud.death.hpdead': { pl: 'też już śpi', en: 'also napping now' },
  'hud.death.respawn': { pl: 'Pobudka za', en: 'Wake up in' },
  'hud.death.cats.touch': { pl: 'zmień kota', en: 'change cat' },
  'hud.death.cats': { pl: 'zmień kota [{0}]', en: 'change cat [{0}]' },
  'hud.death.tip': { pl: 'Dobra rada:', en: 'Good advice:' },
  'hud.death.with': { pl: 'użył:', en: 'used:' },

  // pause
  'hud.pause.title': { pl: 'Pauza', en: 'Pause' },
  'hud.pause.offline': { pl: 'Mecz gra dalej. Koty nie znają pauzy.', en: 'The match keeps going. Cats do not do pause.' },
  'hud.pause.online': { pl: 'To jest internet. Internetu nie da się zatrzymać.', en: 'This is the internet. You cannot pause the internet.' },
  'hud.pause.resume': { pl: 'Wróć do gry', en: 'Back to the game' },
  'hud.pause.cats': { pl: 'Koty i broń', en: 'Cats and guns' },
  'hud.pause.ceremony': { pl: 'Mecz się skończył. Możesz iść po ciastko.', en: 'The match is over. You may go get a cookie.' },
  'hud.pause.resume.ceremony': { pl: 'Wróć do bajki', en: 'Back to the story' },
  'hud.pause.settings': { pl: 'Ustawienia', en: 'Settings' },
  'hud.pause.quit': { pl: 'Wyjdź do menu', en: 'Quit to menu' },
  'hud.pause.sticker': { pl: 'przerwa na mleko', en: 'milk break' },

  // result + vote corner buttons
  'hud.endbar.menu': { pl: 'Pauza', en: 'Pause' },
  'hud.endbar.quit': { pl: 'Wyjdź do menu', en: 'Quit to menu' },

  // result
  'hud.res.title': { pl: 'I to już koniec bajki.', en: 'And that is the end of the story.' },
  'hud.res.dance': { pl: 'Zwycięzca tańczy.', en: 'The winner dances.' },
  'hud.res.won': { pl: 'To ty wygrywasz. Mama jest dumna. Tata pyta, co to 67.', en: 'You win. Mom is proud. Dad asks what 67 means.' },
  'hud.res.lost': { pl: 'Jesteś na miejscu {0}. To też jest miejsce.', en: 'You are in place {0}. That is also a place.' },
  'hud.res.last': { pl: 'Jesteś na końcu. Ktoś musi być na końcu.', en: 'You are last. Somebody has to be last.' },
  'hud.res.frags': { pl: '{0} fragów', en: '{0} frags' },
  'hud.res.moral': { pl: 'Morał', en: 'Moral' },
  'hud.res.theend': { pl: 'KONIEC', en: 'THE END' },
  'hud.res.xp': { pl: 'Naklejki za dobre sprawowanie', en: 'Stickers for good behaviour' },
  'hud.res.total': { pl: 'Razem', en: 'Total' },
  'hud.res.level': { pl: 'Poziom {0}', en: 'Level {0}' },
  'hud.res.levelup': { pl: 'NOWY POZIOM!', en: 'LEVEL UP!' },
  'hud.res.maxlevel': { pl: 'Poziom 67. Dalej jest tylko trawa.', en: 'Level 67. Beyond this there is only grass.' },
  'hud.res.unlock': { pl: 'Nowość!', en: 'New!' },
  'hud.res.kind.hat': { pl: 'czapka', en: 'hat' },
  'hud.res.kind.skin': { pl: 'malowanie', en: 'skin' },
  'hud.res.kind.emote': { pl: 'taniec', en: 'dance' },
  'hud.res.kind.title': { pl: 'tytuł', en: 'title' },
  'hud.res.gunup': { pl: 'BROŃ ROŚNIE!', en: 'GUN LEVEL UP!' },
  'hud.res.gun': { pl: '{0} - poziom {1}', en: '{0} - level {1}' },
  'hud.res.gun.steady': { pl: 'celniej i spokojniej', en: 'steadier than before' },
  'hud.res.gun.xp': { pl: '{0} poz. {1}', en: '{0} lvl {1}' },
  'hud.res.nothing': { pl: 'Dziś bez naklejek. Jutro też jest dzień.', en: 'No stickers today. Tomorrow is another day.' },

  // vote
  'hud.vote.title': { pl: 'Którą bajkę czytamy teraz?', en: 'Which story do we read next?' },
  'hud.vote.hint.pad': { pl: 'Wybierz okładkę: ✕. Pauza: Options', en: 'Pick a cover: ✕. Pause: Options' },
  'hud.vote.hint.touch': { pl: 'Stuknij okładkę', en: 'Tap a cover' },
  'hud.vote.hint': { pl: 'Kliknij okładkę albo wciśnij 1, 2, 3', en: 'Click a cover or press 1, 2, 3' },
  'hud.vote.yours': { pl: 'twój głos', en: 'your vote' },
  'hud.vote.won': { pl: 'CZYTAMY!', en: 'WE READ THIS!' },
  'hud.vote.votes': { pl: 'głosy', en: 'votes' },
  'hud.vote.again': { pl: 'jeszcze raz!', en: 'again!' },
  'hud.vote.done': { pl: 'Wybrane. Tata przewraca stronę.', en: 'Chosen. Dad turns the page.' },

  // misc
  'hud.fps': { pl: 'FPS', en: 'FPS' },
  'hud.ping': { pl: 'ping', en: 'ping' },
  'hud.dist': { pl: '{0} m', en: '{0} m' },
};

registerStrings(HUD_STRINGS);

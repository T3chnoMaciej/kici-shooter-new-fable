/**
 * Kici-Shooter 67 - "Kocia Wigilia": the Christmas table with its twelve dishes (reward track of the event),
 * plus the festive bits of the cover (entry button, santa hat, snow). Rules and calendar: shared/xmas.ts.
 */
import './xmas.css';
import { DISHES, dishDone, humanVoiceNight, xmasActive, xmasEndsAt, xmasSeason, type Dish, type XmasProfile } from '../../../shared/xmas';
import type { HatId, SkinId } from '../../../shared/types';
import type { Profile } from '../../store';
import { getLang, registerStrings, t, tr } from '../../i18n';
import { CHECK, PADLOCK, btn, clamp, classHead, clear, fmtInt, h, pageFrame, svg, type Screen, type ScreenCtx } from './common';

registerStrings({
  'x.title': { pl: 'Kocia Wigilia', en: 'Kitty Christmas Eve' },
  'x.narr': { pl: 'To jest stół. Na stole jest dwanaście dań. Kotek musi spróbować każdego.', en: 'Here are twelve dishes. Kitty has to try them all.' },
  'x.narr.voice': { pl: 'Tej nocy zwierzęta mówią ludzkim głosem. Kotek mówi: daj rybę.', en: 'Tonight animals speak with a human voice. Kitty says: give me the fish.' },
  'x.narr.full': { pl: 'Stół jest pełny. Kotek też jest pełny. Nikt nie wstaje.', en: 'The table is full. Kitty is full too. Nobody gets up.' },
  'x.end': { pl: 'Do końca:', en: 'Ends in:' },
  'x.over': { pl: 'Święta się skończyły. Zostały okruszki. Prezenty są Twoje.', en: 'Christmas is over. Only crumbs are left. The presents are yours.' },
  'x.count': { pl: 'Twoje bombki', en: 'Your baubles' },
  'x.next': { pl: 'Następne danie', en: 'Next dish' },
  'x.dish': { pl: 'Danie {0} z 12', en: 'Dish {0} of 12' },
  'x.missing': { pl: 'Brakuje: {0}', en: 'Still needed: {0}' },
  'x.after': { pl: 'Kucharz niesie. Będzie po meczu.', en: 'The cook is on the way. After your next match.' },
  'x.have': { pl: 'Zjedzone. Nagroda jest Twoja.', en: 'Eaten. The reward is yours.' },
  'x.wear': { pl: 'Załóż', en: 'Wear it' },
  'x.worn': { pl: 'Założone', en: 'Wearing it' },
  'x.hat': { pl: 'Czapka', en: 'Hat' },
  'x.titlekind': { pl: 'Tytuł', en: 'Title' },
  'x.skin': { pl: 'Skórka na broń', en: 'Weapon skin' },
  'x.seat': { pl: 'Kotek zostawił talerz dla niespodziewanego gościa. Kto przyjdzie?', en: 'Kitty left a plate for an unexpected guest. Who will come?' },
  'x.how': { pl: 'Skąd się biorą bombki?', en: 'Where do baubles come from?' },
  'x.how.match': { pl: 'mecz do końca', en: 'finished match' },
  'x.how.frag': { pl: 'każdy frag', en: 'every frag' },
  'x.how.fish': { pl: 'frag śledziem ekstra', en: 'extra for a herring frag' },
  'x.how.win': { pl: 'wygrany mecz', en: 'winning the match' },
  'x.how.xp': { pl: '+67% XP przez całe święta. Liczy się z botami i online.', en: '+67% XP all through Christmas. Bots and online both count.' },
  'x.star': { pl: 'Pierwsza Gwiazdka', en: 'The First Star' },
  'x.star.p': {
    pl: 'Po 67 sekundach meczu wychodzi gwiazdka. Każdy dostaje prezent. Ostatni kotek w tabeli dostaje TRYB 67. Wujek nie pyta, kiedy ślub.',
    en: 'After 67 seconds of a match the star comes out. Everybody gets a present. The last cat on the board gets MODE 67. Uncle does not ask about the wedding.',
  },
  'x.hay': { pl: 'Pod obrusem jest sianko. Ktoś już w nim śpi.', en: 'There is hay under the tablecloth. Somebody already sleeps in it.' },
  'x.btn.dishes': { pl: 'dania {0} z 12', en: 'dishes {0} of 12' },
  'x.you': { pl: 'To Ty', en: 'You' },
});

/** "1 bombka", "3 bombki", "25 bombek". */
export function bombkiText(n: number): string {
  if (getLang() === 'en') return `${fmtInt(n)} ${n === 1 ? 'bauble' : 'baubles'}`;
  const d = n % 10;
  const few = d >= 2 && d <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return `${fmtInt(n)} ${n === 1 ? 'bombka' : few ? 'bombki' : 'bombek'}`;
}
const missingText = (n: number): string => t('x.missing', getLang() === 'pl' && n === 1 ? '1 bombki' : getLang() === 'pl' ? `${fmtInt(n)} bombek` : bombkiText(n));

/** "13 dni 4 h", on the last day "5 h 12 min", in the last hour "12 min 40 s". */
export function xmasLeft(now = Date.now()): string {
  const s = Math.max(0, Math.floor((xmasEndsAt(now) - now) / 1000));
  const days = Math.floor(s / 86400);
  const hours = Math.floor(s / 3600);
  if (days > 0) return `${days} ${getLang() === 'pl' ? (days === 1 ? 'dzień' : 'dni') : days === 1 ? 'day' : 'days'} ${hours % 24} h`;
  const min = Math.floor(s / 60);
  if (hours > 0) return `${hours} h ${min % 60} min`;
  return `${min} min ${s % 60} s`;
}

/** The profile as this season sees it: last year's bombki do not count. */
function seasonView(p: Profile): XmasProfile {
  const season = xmasSeason();
  return { xp: p.xp, extras: p.extras, xmas: p.xmas.season === season ? p.xmas : { season, bombki: 0 } };
}

/** Dish that gives a cosmetic, used by the locks on the cats screen. */
export const dishFor = (kind: string, id: string): number => DISHES.findIndex((d) => d.reward.kind === kind && 'id' in d.reward && d.reward.id === id);
let wanted = -1;
/** The next opening of the screen shows this dish. */
export function wantDish(i: number): void {
  wanted = i;
}

/** Calls fn every second until the returned stop() is called. */
function everySecond(fn: () => void): () => void {
  // first call right after the screen exists: fn may want to leave it (the event is over)
  const first = window.setTimeout(fn, 0);
  const timer = window.setInterval(fn, 1000);
  return () => {
    window.clearTimeout(first);
    window.clearInterval(timer);
  };
}

// --- drawings --------------------------------------------------------------------------
const INK = '#2a2233';
const S = `stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`;
const F = `fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"`;
const art = (body: string): string => `<svg viewBox="0 0 100 80">${body}</svg>`;
const PLATE = `<ellipse cx="50" cy="60" rx="43" ry="15" fill="#fff" ${S}/><ellipse cx="50" cy="58" rx="31" ry="9" fill="#eef4fa" stroke="#4c8fe6" stroke-width="2"/>`;
const bowl = (soup: string, on = ''): string =>
  `<path d="M12 40 C14 62 30 73 50 73 C70 73 86 62 88 40 Z" fill="#fff" ${S}/><path d="M17 53 q8 7 16 0 t16 0 t16 0 t17 0" fill="none" stroke="#4c8fe6" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="50" cy="40" rx="38" ry="12" fill="#fff" ${S}/><ellipse cx="50" cy="41" rx="31" ry="8" fill="${soup}" ${S}/>${on}`;
const STEAM = `<path class="ksm-x-steam" d="M36 24 q-6 -7 0 -13 M50 21 q-6 -7 0 -14 M64 24 q-6 -7 0 -13" fill="none" stroke="#a9b6c6" stroke-width="3" stroke-linecap="round"/>`;
const eyes = (x: number, y: number, w = 8): string => `<circle cx="${x - w / 2}" cy="${y}" r="1.7" fill="${INK}"/><circle cx="${x + w / 2}" cy="${y}" r="1.7" fill="${INK}"/>`;
const ear = (x: number, y: number, r: number): string =>
  `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M-15 8 C-19 -2 -14 -14 -9 -14 C-5 -13 -4 -7 0 -7 C4 -7 5 -13 9 -14 C14 -14 19 -2 15 8 C8 14 -8 14 -15 8 Z" fill="#fbe6b8" ${S}/><path d="M-10 -8 l1 6 M10 -8 l-1 6" stroke="#f4a6b8" stroke-width="3" stroke-linecap="round"/></g>`;
const pierog = (x: number, y: number, r: number, face = ''): string =>
  `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M-20 7 C-20 -17 20 -17 20 7 q-4 5 -8 0 q-4 5 -8 0 q-4 5 -8 0 q-4 5 -8 0 q-4 5 -8 0 Z" fill="#fdeec6" ${S}/>${face}</g>`;

const DISH_ART: string[] = [
  // barszcz
  art(STEAM + bowl('#b5173f', `<ellipse cx="42" cy="40" rx="6" ry="2.4" fill="#d9486a"/><path d="M58 39 l5 -3 5 3 -5 4 Z" fill="#59c46b" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`) + `<path d="M80 68 q6 -5 9 1 q5 4 -2 6 q-9 2 -7 -7 Z" fill="#b5173f"/><circle cx="95" cy="64" r="2.4" fill="#b5173f"/>`),
  // uszka
  art(PLATE + ear(28, 48, -10) + ear(72, 48, 12) + ear(50, 38, 0) + eyes(50, 40) + `<path d="M47 44 q3 3 6 0" ${F}/>`),
  // pierogi
  art(PLATE + pierog(29, 53, -8) + pierog(71, 53, 8) + pierog(50, 37, 0, eyes(0, -3) + `<path d="M-3 1 q3 3 6 0" ${F}/>`) + `<path d="M40 60 l4 2 M54 61 l5 -1 M48 64 l3 1" stroke="#b07a4a" stroke-width="3" stroke-linecap="round"/>`),
  // carp in the bathtub
  art(
    `<path d="M30 74 l-4 5 M70 74 l4 5" ${S}/><path d="M34 44 C32 20 44 10 57 14 C70 18 72 32 68 46 Z" fill="#e8a24a" ${S}/><path d="M60 15 l9 -8 l1 14" fill="#d9813a" ${S}/><circle cx="46" cy="27" r="5" fill="#fff" ${S}/><circle cx="45" cy="27" r="1.8" fill="${INK}"/><path d="M36 37 q5 -5 9 0 q-5 5 -9 0" fill="#f7c9a0" ${S}/><path d="M56 28 q5 4 0 9 M63 28 q5 4 0 9" ${F}/><path d="M8 42 h84 c0 22 -10 32 -24 32 h-36 c-14 0 -24 -10 -24 -32 Z" fill="#fff" ${S}/><path d="M5 42 h90" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M5 42 h90" stroke="#bfe6ff" stroke-width="2.600" stroke-linecap="round"/><g fill="#fff" stroke="${INK}" stroke-width="2.200"><circle cx="22" cy="37" r="5"/><circle cx="30" cy="35" r="4"/><circle cx="77" cy="36" r="6"/><circle cx="85" cy="38" r="4"/></g><circle cx="80" cy="16" r="3" fill="#bfe6ff" ${S}/><circle cx="87" cy="7" r="2" fill="#bfe6ff" stroke="${INK}" stroke-width="2"/>`,
  ),
  // herring, the other kind has a fuse
  art(
    PLATE +
      `<path d="M16 53 C26 38 52 38 66 53 C52 66 26 66 16 53 Z" fill="#8fb7d6" ${S}/><path d="M64 53 L80 43 L77 53 L80 63 Z" fill="#8fb7d6" ${S}/><circle cx="27" cy="51" r="2.300" fill="${INK}"/><path d="M36 46 q4 7 0 14" ${F}/><g fill="none" stroke="#c9a0e0" stroke-width="3"><ellipse cx="47" cy="51" rx="6" ry="4.500"/><ellipse cx="55" cy="56" rx="6" ry="4"/></g><path d="M44 42 C44 30 56 32 56 20" fill="none" stroke="#b07a4a" stroke-width="3" stroke-linecap="round"/><path d="M56 6 l2.500 7 7 -2 -4 6 6 4 -7 1 -1 7 -4 -6 -7 3 3 -7 -6 -4 7 -1 Z" fill="#ffd23f" stroke="#e8413c" stroke-width="2.400" stroke-linejoin="round"/>`,
  ),
  // cabbage with peas
  art(
    PLATE +
      `<path d="M18 57 C14 44 26 42 28 34 C32 24 44 30 48 24 C56 18 64 26 68 34 C78 34 86 48 80 57 C66 66 32 66 18 57 Z" fill="#d9e8a0" ${S}/><path d="M28 50 q6 -8 12 0 M46 38 q6 -8 11 1 M60 52 q6 -8 11 0 M40 58 q6 -5 11 0" ${F}/><g fill="#59c46b" stroke="${INK}" stroke-width="2.200"><circle cx="36" cy="42" r="4"/><circle cx="54" cy="49" r="4"/><circle cx="68" cy="43" r="4"/><circle cx="46" cy="52" r="4"/><circle cx="28" cy="57" r="4"/></g><path d="M80 26 q8 -1 5 -8 q8 0 6 -8 M86 34 q6 0 8 -6" fill="none" stroke="#9bbf4a" stroke-width="3" stroke-linecap="round"/>`,
  ),
  // compote
  art(
    `<ellipse cx="46" cy="71" rx="34" ry="6" fill="#e6dcc8"/><path d="M70 30 q22 0 18 18 q-3 14 -20 14" fill="none" stroke="${INK}" stroke-width="9"/><path d="M70 30 q22 0 18 18 q-3 14 -20 14" fill="none" stroke="#dff0fb" stroke-width="4"/><path d="M20 14 h52 l-4 52 q-1 6 -7 6 h-30 q-6 0 -7 -6 Z" fill="#dff0fb" ${S}/><path d="M22 28 h48 l-3 37 q-1 4 -5 4 h-32 q-4 0 -5 -4 Z" fill="#a8562c"/><path d="M22 28 q12 5 24 0 t24 0" fill="none" stroke="#d08a55" stroke-width="3"/><g stroke="${INK}" stroke-width="2.200"><circle cx="35" cy="59" r="7" fill="#5a3048"/><circle cx="53" cy="60" r="7" fill="#e8a24a"/><path d="M36 43 q7 -8 14 0 q-7 7 -14 0 Z" fill="#c9804a"/></g>${eyes(46, 36, 0)}<path d="M62 14 L74 2" stroke="#e8413c" stroke-width="4" stroke-linecap="round"/>`,
  ),
  // gingerbread cat
  art(
    PLATE +
      `<path d="M34 24 L33 6 L45 14 Q50 12 55 14 L67 6 L66 24 Q68 34 61 39 L75 42 q6 5 0 10 L62 51 L64 62 q-5 6 -11 0 L50 56 L47 62 q-6 6 -11 0 L38 51 L25 52 q-6 -5 0 -10 L39 39 Q32 34 34 24 Z" fill="#b8703a" ${S}/><path d="M37 13 l5 3 M63 13 l-5 3 M29 45 q3 3 0 5 M71 45 q-3 3 0 5 M40 57 q4 3 7 0 M53 57 q4 3 7 0" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/>${eyes(50, 26, 12)}<path d="M45 31 q5 5 10 0" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/><circle cx="50" cy="42" r="2.600" fill="#e8413c" stroke="${INK}" stroke-width="1.600"/><circle cx="50" cy="50" r="2.600" fill="#59c46b" stroke="${INK}" stroke-width="1.600"/>`,
  ),
  // kutia
  art(
    bowl(
      '#3b3346',
      `<g fill="#f3d28a" stroke="${INK}" stroke-width="1.600"><ellipse cx="34" cy="40" rx="4" ry="2.400"/><ellipse cx="45" cy="44" rx="4" ry="2.400"/><ellipse cx="56" cy="38" rx="4" ry="2.400"/><ellipse cx="66" cy="42" rx="4" ry="2.400"/><ellipse cx="45" cy="37" rx="4" ry="2.400"/></g><path d="M58 46 q4 -5 8 0" fill="#c9804a" stroke="${INK}" stroke-width="2"/>`,
    ) + `<path d="M43 14 q0 -9 8 -9 q8 0 8 7 q0 6 -8 8 v5" fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M43 14 q0 -9 8 -9 q8 0 8 7 q0 6 -8 8 v5" fill="none" stroke="#ffd23f" stroke-width="3.600" stroke-linecap="round" stroke-linejoin="round"/><circle cx="51" cy="31" r="3" fill="#ffd23f" stroke="${INK}" stroke-width="2"/>`,
  ),
  // poppy seed roll
  art(
    PLATE +
      `<path d="M38 20 H74 C88 20 88 60 74 60 H38 Z" fill="#d9964e" ${S}/><path d="M56 21 q9 4 16 1 M60 32 q8 4 18 1 M62 45 q8 4 18 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><ellipse cx="38" cy="40" rx="17" ry="20" fill="#f6cf8c" ${S}/><path d="M38 41 q4 -5 -1 -7 q-8 -1 -8 8 q1 10 11 9 q10 -3 8 -14 q-4 -11 -14 -9" fill="none" stroke="#3b3346" stroke-width="5" stroke-linecap="round"/><path d="M38 41 q4 -5 -1 -7 q-8 -1 -8 8 q1 10 11 9 q10 -3 8 -14 q-4 -11 -14 -9" fill="none" stroke="#8a93a8" stroke-width="1" stroke-dasharray="0.500 4" stroke-linecap="round"/>`,
  ),
  // cheesecake: raisins only on one half
  art(
    PLATE +
      `<path d="M12 44 L46 24 L46 38 L46 60 L12 58 Z" fill="#fff0b8" ${S}/><path d="M12 44 L46 24 L46 34 L12 50 Z" fill="#e0a868" ${S}/><path d="M54 24 L88 44 L88 58 L54 60 Z" fill="#fff0b8" ${S}/><path d="M54 24 L88 44 L88 50 L54 34 Z" fill="#e0a868" ${S}/><g fill="#5a3048"><circle cx="60" cy="45" r="2.800"/><circle cx="69" cy="51" r="2.800"/><circle cx="79" cy="53" r="2.800"/><circle cx="61" cy="54" r="2.800"/></g><path d="M50 66 L48 52 L52 42 L48 30 L51 14" fill="none" stroke="#e8413c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="5 5"/>${eyes(29, 48, 8)}<path d="M26 55 q3 -3 6 0" ${F}/>`,
  ),
  // the empty seat
  '',
];

/** Chair, empty plate and a place card. `guest` = the player's cat sits there. */
function seatArt(guest: string): SVGSVGElement {
  const el = svg(
    art(
      `<path d="M27 58 V12 M73 58 V12" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="M27 58 V12 M73 58 V12" stroke="#c98a52" stroke-width="5" stroke-linecap="round"/><path d="M24 13 Q50 -3 76 13 L74 23 Q50 9 26 23 Z" fill="#c98a52" ${S}/>${guest ? '' : `<path d="M30 30 Q50 22 70 30 V37 Q50 29 30 37 Z M30 44 Q50 38 70 44 V51 Q50 45 30 51 Z" fill="#e0a868" ${S}/>`}<g class="ksm-x-guest"></g>${guest ? `<path class="ksm-x-star" d="M50 0 l3 6.500 7 0.800 -5.200 4.800 1.400 7 L50 15.600 43.800 19.100 l1.400 -7 -5.200 -4.800 7 -0.800 Z" fill="#ffd23f" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/>` : ''}<path d="M3 56 H97 L94 76 q-5.500 4 -11 0 t-11 0 t-11 0 t-11 0 t-11 0 t-11 0 t-11 0 t-11 0 Z" fill="#fff" ${S}/><ellipse cx="50" cy="66" rx="24" ry="8" fill="#fff" ${S}/><ellipse cx="50" cy="65" rx="15" ry="4.500" fill="#eef4fa" stroke="#4c8fe6" stroke-width="2"/><path d="M18 58 v14 M15 58 v4 q3 3 6 0 v-4 M82 72 v-14 q4 3 0 9" ${F}/><rect x="6" y="40" width="7" height="16" rx="1.500" fill="#e8413c" ${S}/><path class="ksm-x-flame" d="M9.500 25 q6 7 0 12 q-6 -5 0 -12 Z" fill="#ffd23f" stroke="${INK}" stroke-width="2"/>`,
    ),
  );
  if (guest) {
    const cat = svg(guest);
    cat.setAttribute('x', '26');
    cat.setAttribute('y', '12');
    cat.setAttribute('width', '48');
    cat.setAttribute('height', '48');
    el.querySelector('.ksm-x-guest')?.append(cat);
  }
  return el;
}

const CLOCHE = art(
  `<ellipse cx="50" cy="63" rx="43" ry="13" fill="#fff" ${S}/><g class="ksm-x-lid"><path d="M16 60 C16 34 32 20 50 20 C68 20 84 34 84 60 C70 66 30 66 16 60 Z" fill="#c9d6e4" ${S}/><path d="M27 52 C28 42 33 35 40 31" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="14" r="5" fill="#ffd23f" ${S}/><path d="M25 36 C30 22 42 17 50 18 C60 17 71 24 76 37 q-4 6 -8 0 q-4 -5 -8 1 q-5 6 -9 0 q-4 -6 -9 0 q-4 5 -8 -1 q-5 -5 -9 -1 Z" fill="#fff" ${S}/></g>`,
);
export const BAUBLE = `<svg viewBox="0 0 40 48"><path d="M20 9 V1" stroke="${INK}" stroke-width="2.600" stroke-linecap="round"/><rect x="14.500" y="6" width="11" height="8" rx="2" fill="#ffd23f" stroke="${INK}" stroke-width="2.600"/><circle cx="20" cy="29" r="16" fill="var(--b, #e8413c)" stroke="${INK}" stroke-width="3"/><path d="M10 26 q2 -7 8 -8" fill="none" stroke="#fff" stroke-width="3.200" stroke-linecap="round" opacity="0.850"/></svg>`;
const BRANCH = `<svg viewBox="-8 -3 252 44" preserveAspectRatio="none"><path d="M4 12 C70 26 160 24 236 8" fill="none" stroke="#7a4f2c" stroke-width="5" stroke-linecap="round"/><path d="${Array.from({ length: 22 }, (_, i) => {
  const x = 10 + i * 10.4;
  const y = 13 + Math.sin((i / 21) * Math.PI) * 9 - i * 0.16;
  return `M${x.toFixed(0)} ${y.toFixed(0)} l-9 -11 M${x.toFixed(0)} ${y.toFixed(0)} l-9 13`;
}).join(' ')}" fill="none" stroke="#2f8f5b" stroke-width="5" stroke-linecap="round"/></svg>`;
export const SANTA_HAT = `<svg viewBox="0 0 80 60"><path d="M12 44 C14 18 36 2 56 12 C66 16 70 26 69 36 C62 28 58 28 56 32 L62 46 Z" fill="#e8413c" ${S}/><path d="M56 32 C54 24 48 20 42 20" ${F}/><circle cx="69" cy="40" r="7.500" fill="#fff" ${S}/><rect x="6" y="41" width="60" height="14" rx="7" fill="#fff" ${S}/></svg>`;
const SNOWCAP = `<svg viewBox="0 0 200 26" preserveAspectRatio="none"><path d="M3 12 Q6 2 24 4 Q60 -1 100 4 Q150 0 178 4 Q196 3 197 12 q-4 12 -14 5 q-8 -5 -15 3 q-9 8 -17 -1 q-10 -7 -19 0 q-10 6 -17 -1 q-9 -5 -18 4 q-9 6 -17 -3 q-10 -7 -20 0 q-9 6 -17 -1 q-9 -5 -16 1 q-10 6 -14 -7 Z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
const BAUBLE_COLORS = ['#e8413c', '#ffc93c', '#59c46b', '#4c8fe6', '#8b62d9'];

const rewardKind = (d: Dish): string => (d.reward.kind === 'xp' ? '' : d.reward.kind === 'hat' ? t('x.hat') : d.reward.kind === 'skin' ? t('x.skin') : t('x.titlekind'));
const rewardName = (d: Dish): string => (d.reward.kind === 'xp' ? `+${d.reward.xp} XP` : tr(d.reward.name));

// --- the cover ----------------------------------------------------------------------------

export interface XmasCover {
  button: HTMLElement;
  hat: SVGSVGElement;
  snow: HTMLElement;
  stop(): void;
}

/** Everything festive on the main screen; null outside the event. onEnd: the event ended while looking. */
export function xmasCover(ctx: ScreenCtx, onEnd: () => void): XmasCover | null {
  if (!xmasActive()) return null;
  const p = seasonView(ctx.profile());
  const left = h('span', { class: 'ksm-xbtn-left' });
  const button = h(
    'button',
    { class: 'ksm-btn ksm-xbtn', attrs: { type: 'button' }, data: { snd: 'ui_page' }, on: { click: () => ctx.go('xmas') } },
    svg(SNOWCAP, 'ksm-xbtn-snow'),
    h('span', { class: 'ksm-xbtn-title', text: t('x.title') }),
    h(
      'span',
      { class: 'ksm-xbtn-row' },
      svg(BAUBLE, 'ksm-xbtn-bauble'),
      h('span', { class: 'ksm-xbtn-count' }, h('b', { text: bombkiText(p.xmas.bombki) }), h('small', { text: t('x.btn.dishes', DISHES.filter((d) => dishDone(p, d)).length) })),
    ),
    left,
  );
  const stop = everySecond(() => {
    if (!xmasActive()) {
      stop();
      onEnd();
      return;
    }
    left.textContent = `${t('x.end')} ${xmasLeft()}`;
  });
  const snow = h('div', { class: 'ksm-snow', attrs: { 'aria-hidden': 'true' } });
  for (let i = 0; i < 18; i++) {
    const size = 0.5 + ((i * 37) % 10) / 12;
    const fall = 9 + ((i * 53) % 9);
    snow.append(h('i', { style: `left:${(i * 61) % 100}%;width:${size}em;height:${size}em;animation-duration:${fall}s;animation-delay:${-((i * 2.7) % fall)}s;--sway:${((i * 29) % 7) - 3}em;--rest:${(i * 41) % 90}%` }));
  }
  return { button, hat: svg(SANTA_HAT, 'ksm-xhat'), snow, stop };
}

// --- the screen ----------------------------------------------------------------------------

export function xmasScreen(ctx: ScreenCtx): Screen {
  const p = seasonView(ctx.profile());
  const have = p.xmas.bombki;
  const next = DISHES.findIndex((d) => !dishDone(p, d));
  const full = next === -1;
  let sel = wanted >= 0 ? wanted : full ? DISHES.length - 1 : next;
  wanted = -1;

  const frame = pageFrame(ctx, {
    title: t('x.title'),
    backLabel: t('c.back'),
    narrator: full ? t('x.narr.full') : humanVoiceNight() ? t('x.narr.voice') : t('x.narr'),
    color: 'var(--red)',
    cls: 'ksm-xmas',
  });
  const left = h('b');
  frame.head.append(h('div', { class: 'ksm-x-left' }, h('span', { text: t('x.end') }), left));

  // --- bombki on a branch ------------------------------------------------------
  const digits = h('div', { class: 'ksm-x-digits', attrs: { role: 'img', 'aria-label': `${t('x.count')}: ${bombkiText(have)}` } });
  [...String(have)].forEach((ch, i) => {
    digits.append(h('span', { class: 'ksm-x-digit', style: `--b:${BAUBLE_COLORS[i % BAUBLE_COLORS.length]};--i:${i}` }, svg(BAUBLE), h('b', { text: ch })));
  });
  const counter = h('div', { class: 'ksm-x-counter' }, svg(BRANCH, 'ksm-x-branch'), digits, h('span', { class: 'ksm-x-counter-label', text: t('x.count') }));

  const artOf = (i: number, open: boolean): SVGSVGElement => {
    if (i === DISHES.length - 1) return seatArt(open ? classHead(ctx.profile().classId, 'happy') : '');
    return svg(open ? DISH_ART[i] : CLOCHE);
  };
  const isOpen = (d: Dish): boolean => have >= d.need || dishDone(p, d);

  // --- card of the picked dish ---------------------------------------------------
  const card = h('div', { class: 'ksm-card ksm-x-card', attrs: { 'aria-live': 'polite' } });
  const paintCard = (): void => {
    const i = sel;
    const d = DISHES[i];
    const done = dishDone(p, d);
    const open = isOpen(d);
    const last = i === DISHES.length - 1;
    clear(card);
    card.classList.toggle('is-done', done);
    card.classList.toggle('is-finale', done && last);
    const r = d.reward;
    let wear: HTMLButtonElement | null = null;
    if (done && r.kind !== 'xp') {
      const cos = ctx.profile().cosmetics;
      const on = cos[r.kind] === r.id;
      wear = btn(on ? t('x.worn') : t('x.wear'), {
        cls: 'ksm-btn-sm ksm-x-wear',
        color: 'var(--green)',
        onClick: () => {
          const prof = ctx.profile();
          if (r.kind === 'hat') prof.cosmetics.hat = r.id as HatId;
          else if (r.kind === 'skin') prof.cosmetics.skin = r.id as SkinId;
          else prof.cosmetics.title = r.id;
          ctx.deps.saveProfile(prof);
          paintCard();
        },
      });
      wear.disabled = on;
    }
    card.append(
      h('div', { class: 'ksm-x-card-head' }, artOf(i, open), h('div', null, h('span', { class: 'ksm-label', text: i === next ? t('x.next') : t('x.dish', i + 1) }), h('h2', { text: tr(d.dish) }))),
      h('p', { class: 'ksm-x-joke', text: last && !open ? t('x.seat') : tr(d.joke) }),
      h('div', { class: 'ksm-x-prize' }, h('span', null, rewardKind(d) ? h('small', { text: rewardKind(d) }) : null, h('b', { text: rewardName(d) })), wear ?? svg(done ? CHECK : PADLOCK)),
    );
    if (done) card.append(h('p', { class: 'ksm-x-state', text: t('x.have') }));
    else {
      card.append(
        h(
          'div',
          { class: 'ksm-x-bar' },
          h('i', { style: `transform:scaleX(${clamp(have / d.need, 0, 1).toFixed(3)})` }),
          h('span', { text: `${fmtInt(have)} / ${d.need}` }),
        ),
        h('p', { class: 'ksm-x-state', text: open ? t('x.after') : missingText(d.need - have) }),
      );
    }
  };

  // --- how to earn ------------------------------------------------------------------
  const rule = (n: string, text: string, color: string): HTMLElement => h('li', null, h('b', { text: n, style: `--c:${color}` }), h('span', { text }));
  const how = h(
    'div',
    { class: 'ksm-x-how' },
    h('h3', { text: t('x.how') }),
    h('ul', null, rule('+3', t('x.how.match'), '#ffc93c'), rule('+1', t('x.how.frag'), '#ff9d94'), rule('+2', t('x.how.fish'), '#8fd0ea'), rule('+10', t('x.how.win'), '#86dd94')),
    h('p', { text: t('x.how.xp') }),
    h('h3', { text: t('x.star') }),
    h('p', { text: t('x.star.p') }),
  );

  // --- the table ----------------------------------------------------------------------
  const cells: HTMLButtonElement[] = [];
  const table = h('div', { class: 'ksm-x-table', attrs: { role: 'group', 'aria-label': t('x.title') } });
  const pick = (i: number): void => {
    sel = i;
    cells.forEach((c, k) => c.setAttribute('aria-pressed', String(k === i)));
    paintCard();
    side.scrollTop = 0;
  };
  DISHES.forEach((d, i) => {
    const done = dishDone(p, d);
    const open = isOpen(d);
    const last = i === DISHES.length - 1;
    const c = h(
      'button',
      {
        class: 'ksm-xd ksm-focusable' + (open ? ' is-open' : '') + (i === next ? ' is-next' : '') + (last ? ' is-seat' : ''),
        attrs: { type: 'button', 'aria-pressed': String(i === sel) },
        data: { snd: open ? 'xmas_bombka' : 'ui_click' },
        on: { click: () => pick(i) },
      },
      h('span', { class: 'ksm-xd-art' }, artOf(i, open), last && open ? h('span', { class: 'ksm-xd-you', text: t('x.you') }) : null),
      h('b', { class: 'ksm-xd-name', text: tr(d.dish) }),
      h('span', { class: 'ksm-xd-prize', text: rewardName(d) }),
      done ? svg(CHECK, 'ksm-xd-check') : h('span', { class: 'ksm-xd-need', style: `--b:${BAUBLE_COLORS[i % BAUBLE_COLORS.length]}` }, svg(BAUBLE), h('b', { text: String(d.need) })),
    );
    cells.push(c);
    table.append(c);
  });
  if (isOpen(DISHES[0])) table.classList.add('has-stain');
  if (full) table.classList.add('is-full');
  const scroll = h('div', { class: 'ksm-x-tablewrap ksm-scroll' }, table, h('p', { class: 'ksm-x-hay', text: t('x.hay') }));
  const side = h('div', { class: 'ksm-x-side ksm-scroll' }, counter, card, how);
  paintCard();
  frame.body.append(side, scroll);

  const stop = everySecond(() => {
    if (!xmasActive()) {
      stop();
      ctx.toast(t('x.over'));
      ctx.back();
      return;
    }
    left.textContent = xmasLeft();
  });

  return {
    el: frame.el,
    mounted() {
      cells[sel].scrollIntoView({ block: 'nearest' });
    },
    dispose: stop,
    onKey(e) {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 4 : e.key === 'ArrowUp' ? -4 : 0;
      if (!step) return false;
      const to = clamp(sel + step, 0, cells.length - 1);
      pick(to);
      cells[to].focus();
      return true;
    },
  };
}

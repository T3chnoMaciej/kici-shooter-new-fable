/**
 * Kici-Shooter 67 - the "turn your phone" page. Phones only: shown while the phone is held upright.
 * In the plain iOS browser it also explains how to put the game on the home screen (the only full screen iPhones have).
 */
import './orientation.css';
import { onLangChange, registerStrings, t } from '../i18n';
import { isAndroid, isIos, isStandalone, isTouch } from '../platform';

/** Chrome on Android hands over its own install dialog; it may come before the page is painted. */
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}
let installEvent: InstallEvent | null = null;
let onInstallable: (() => void) | null = null;
if (isTouch)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e as InstallEvent;
    onInstallable?.();
  });

registerStrings({
  'rotate.title': { pl: 'Obróć telefon', en: 'Turn your phone' },
  'rotate.line': { pl: 'Kotek nie mieści się na stojąco. Kotek mieści się na leżąco.', en: 'Kitty does not fit standing up. Kitty fits lying down.' },
  'rotate.lock': {
    pl: 'Nie obraca się? W Centrum sterowania jest włączona blokada obrotu. Kotek prosi: wyłącz ją.',
    en: 'It does not turn? The rotation lock in Control Centre is on. Kitty says: please turn it off.',
  },
  'rotate.lock.and': { pl: 'Nie obraca się? Zjedź palcem z góry ekranu i włącz autoobracanie.', en: 'It does not turn? Swipe down from the top and switch auto-rotate on.' },
  'rotate.appTitle': { pl: 'Chcesz cały ekran?', en: 'Want the whole screen?' },
  'rotate.appSub': { pl: 'Kotek zamieszka obok innych ikonek. Otwórz tę stronę w Safari i:', en: 'Kitty will live next to your other icons. Open this page in Safari and:' },
  'rotate.step1': { pl: 'Stuknij {0} na dole po prawej, potem {1} <b>Udostępnij</b>.', en: 'Tap {0} at the bottom right, then {1} <b>Share</b>.' },
  'rotate.step2': { pl: 'Wybierz {0} <b>Dodaj do ekranu początkowego</b>.', en: 'Choose {0} <b>Add to Home Screen</b>.' },
  'rotate.step3': { pl: 'Zostaw włączone {0} <b>Otwórz jako aplikację internetową</b>.', en: 'Keep {0} <b>Open as Web App</b> on.' },
  'rotate.step4': { pl: 'Stuknij <b>Dodaj</b>. Od teraz startuj z ikonki z kotkiem.', en: 'Tap <b>Add</b>. From now on start from the kitty icon.' },
  'rotate.install': { pl: 'Zainstaluj kotka', en: 'Install kitty' },
  'rotate.and.sub': { pl: 'Kotek zamieszka obok innych ikonek. Otwórz tę stronę w Chrome i:', en: 'Kitty will live next to your other icons. Open this page in Chrome and:' },
  'rotate.and1': { pl: 'Stuknij <b>⋮</b> w prawym górnym rogu.', en: 'Tap <b>⋮</b> in the top right corner.' },
  'rotate.and2': { pl: 'Wybierz <b>Zainstaluj aplikację</b> albo <b>Dodaj do ekranu głównego</b>.', en: 'Choose <b>Install app</b> or <b>Add to Home screen</b>.' },
  'rotate.and3': { pl: 'Potwierdź. Od teraz startuj z ikonki z kotkiem.', en: 'Confirm. From now on start from the kitty icon.' },
  'rotate.login': { pl: 'W nowej aplikacji zaloguj się jeszcze raz. Tylko raz. Konto jest to samo.', en: 'Log in once more inside the new app. Only once. It is the same account.' },
});

const icon = (body: string): string => `<svg class="kgate-ico" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const MORE = icon('<circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/>');
const SHARE = icon('<path d="M8 10H5v11h14V10h-3M12 15V3M8 7l4-4 4 4"/>');
const PLUS = icon('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>');
const SWITCH = '<i class="kgate-switch"></i>';

const PHONE = `<svg class="kgate-art" viewBox="0 0 240 240" aria-hidden="true">
  <circle class="kgate-sky" cx="120" cy="120" r="112"/>
  <g class="kgate-arrow"><path d="M42 92 A84 84 0 0 1 92 42"/><path d="M47 72 L41 94 L62 87"/><path d="M198 148 A84 84 0 0 1 148 198"/><path d="M193 168 L199 146 L178 153"/></g>
  <g class="kgate-phone">
    <rect class="kgate-body" x="76" y="38" width="88" height="164" rx="18"/>
    <rect class="kgate-glass" x="84" y="46" width="72" height="148" rx="11"/>
    <rect class="kgate-island" x="108" y="52" width="24" height="7" rx="3.5"/>
    <g class="kgate-cat"><g transform="translate(24 24) scale(.8)">
      <path class="kgate-fur" d="M92 112 L90 84 L110 96 Q120 93 130 96 L150 84 L148 112 Q152 148 120 149 Q88 148 92 112Z"/>
      <path class="kgate-mask" d="M120 105 Q143 104 143 123 Q142 144 120 144 Q98 144 97 123 Q97 104 120 105Z"/>
      <circle class="kgate-cheek" cx="104" cy="131" r="4.5"/><circle class="kgate-cheek" cx="136" cy="131" r="4.5"/>
      <circle cx="110" cy="122" r="3.2"/><circle cx="130" cy="122" r="3.2"/>
      <path class="kgate-nose" d="M116.5 128 h7 l-3.5 4z"/>
      <path class="kgate-mouth" d="M120 132 v2 q-4 5 -8 1 M120 134 q4 5 8 1"/>
    </g></g>
  </g>
</svg>`;

/** Someone is typing: Android keyboards squash the page and fake a portrait screen. */
function isTyping(): boolean {
  const el = document.activeElement;
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !/^(button|checkbox|radio|range|color|submit)$/.test(el.type));
}

/** Watches the phone; `onChange` hears every time the page appears or goes away. No-op on desktop. */
export function mountOrientationGate(onChange?: (portrait: boolean) => void): void {
  if (!isTouch) return;
  const install = (isIos || isAndroid) && !isStandalone;
  const root = document.createElement('div');
  root.className = 'kgate' + (install ? ' has-install' : '');
  root.setAttribute('role', 'dialog');
  root.hidden = true;

  const paint = (): void => {
    const steps1 = isAndroid ? ['rotate.and1', 'rotate.and2', 'rotate.and3'].map((k) => t(k)) : [t('rotate.step1', MORE, SHARE), t('rotate.step2', PLUS), t('rotate.step3', SWITCH), t('rotate.step4')];
    const li = steps1.map((s) => `<li><span>${s}</span></li>`).join('');
    const steps = install ? `<section class="kgate-app"><h2>${t('rotate.appTitle')}</h2>${installEvent ? `<button type="button" class="kgate-install">${t('rotate.install')}</button>` : `<p>${t(isAndroid ? 'rotate.and.sub' : 'rotate.appSub')}</p><ol>${li}</ol>`}${isIos ? `<p class="kgate-login">${t('rotate.login')}</p>` : ''}</section>` : '';
    root.innerHTML = `<div class="kgate-page">${PHONE}<h1>${t('rotate.title')}</h1><p class="kgate-line">${t('rotate.line')}</p>${steps}<p class="kgate-lock">${t(isAndroid ? 'rotate.lock.and' : 'rotate.lock')}</p></div>`;
  };
  paint();
  onLangChange(paint);
  onInstallable = paint;
  root.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('.kgate-install') || !installEvent) return;
    void installEvent.prompt(); // good for one try
    installEvent = null;
    paint();
  });
  document.body.appendChild(root);

  const mq = matchMedia('(orientation: portrait)');
  const update = (): void => {
    const show = mq.matches && !isTyping();
    if (show === !root.hidden) return;
    root.hidden = !show;
    onChange?.(show);
  };
  mq.addEventListener('change', update);
  // The keyboard needs a moment to slide away before the media query tells the truth again.
  document.addEventListener('focusout', () => setTimeout(update, 500));
  update();
}

/** Kici-Shooter 67 - settings (also the in-match overlay): game, controls + key bindings, graphics, sound, crosshair. */
import type { Lang } from '../../../shared/types';
import type { Quality } from '../../contracts';
import { registerStrings, setLang, t } from '../../i18n';
import { isStandalone, isTouch } from '../../platform';
import { padButtonName, padsReady } from '../../pad-labels';
import { DEFAULT_BINDINGS, DEFAULT_PAD, type ActionId, type PadAction, type Settings } from '../../store';
import { add, btn, classHead, clear, h, pageFrame, segmented, slider, svg, tabBar, toggle, type Child, type Screen, type ScreenCtx } from './common';
import { ACTION_GROUPS, PAD_ACTIONS, actionName, keyName } from './keys';
import { select } from './play';

registerStrings({
  's.title': { pl: 'Ustawienia', en: 'Settings' },
  's.narr': { pl: 'Tu kotek kręci gałkami. Gałki nie gryzą.', en: 'Here the kitty turns the knobs. The knobs do not bite.' },
  's.tab.game': { pl: 'Gra', en: 'Game' },
  's.tab.controls': { pl: 'Sterowanie', en: 'Controls' },
  's.tab.pad': { pl: 'Kontroler', en: 'Gamepad' },
  's.pad.on': { pl: 'Kontroler działa. L2 celuje, R2 strzela, wciśnięta lewa gałka to sprint.', en: 'The controller works. L2 aims, R2 shoots, press the left stick to sprint.' },
  's.pad.off': { pl: 'Gra nie widzi jeszcze kontrolera. Sparowany? Stuknij palcem w to pole, a potem naciśnij ✕ na kontrolerze (nie PS).', en: 'The game does not see a controller yet. Paired already? Tap this box with a finger, then press ✕ on the controller (not PS).' },
  's.pad.pair': { pl: 'Parowanie: przytrzymaj Create i PS, aż zamruga, i wybierz go w ustawieniach Bluetooth.', en: 'Pairing: hold Create and PS until it blinks, then pick it in the Bluetooth settings.' },
  's.pad.none': { pl: 'Ta przeglądarka nie oddaje grze kontrolerów. Na iPhonie wyłącza je na przykład Tryb blokady (Ustawienia > Prywatność i ochrona).', en: 'This browser gives the game no controllers. On an iPhone Lockdown Mode switches them off, for example (Settings > Privacy & Security).' },
  's.pad.nudge': { pl: 'Dalej nic? Stuknij tutaj', en: 'Still nothing? Tap here' },
  's.pad.nudge.do': { pl: 'Zamknij to okienko, stuknij palcem w grę i naciśnij ✕ na kontrolerze.', en: 'Close this window, tap the game with a finger and press ✕ on the controller.' },
  's.pad.reload': { pl: 'Dalej nic? Wczytaj grę ponownie', en: 'Still nothing? Reload the game' },
  's.pad.diag': { pl: 'Dla mechanika: {0}', en: 'For the mechanic: {0}' },
  's.pad.sens': { pl: 'Czułość gałki', en: 'Stick sensitivity' },
  's.pad.assist': { pl: 'Pomoc w celowaniu', en: 'Aim assist' },
  's.pad.assist.h': { pl: 'Gałka zwalnia na kotku. Celujesz dalej Ty.', en: 'The stick slows down on a kitty. You still do the aiming.' },
  's.pad.rumble': { pl: 'Wibracje', en: 'Rumble' },
  's.pad.rumble.h': { pl: 'Kontroler mruczy razem z kotkiem (jeśli telefon pozwala).', en: 'The controller purrs along (if the phone allows it).' },
  's.pad.keys': { pl: 'Przyciski', en: 'Buttons' },
  's.pad.reset': { pl: 'Przyciski wróciły na swoje miejsca.', en: 'The buttons are back where they belong.' },
  's.tab.gfx': { pl: 'Grafika', en: 'Graphics' },
  's.tab.audio': { pl: 'Dźwięk', en: 'Sound' },
  's.tab.cross': { pl: 'Celownik', en: 'Crosshair' },
  's.lang': { pl: 'Język', en: 'Language' },
  's.lang.h': { pl: 'Kotek zna dwa. Miau liczy się jako trzeci.', en: 'The kitty knows two. Meow counts as a third.' },
  's.fov': { pl: 'Pole widzenia', en: 'Field of view' },
  's.fov.h': { pl: 'Im więcej, tym więcej kotów naraz.', en: 'The more, the more cats at once.' },
  's.bob': { pl: 'Kołysanie widoku', en: 'View bob' },
  's.bob.h': { pl: 'Kotek tupie. Ekran tupie razem z nim.', en: 'The kitty stomps. The screen stomps along.' },
  's.third': { pl: 'Zaczynaj w trzeciej osobie', en: 'Start in third person' },
  's.third.h': { pl: 'Żeby widzieć swoją czapkę.', en: 'So you can see your own hat.' },
  's.chaos': { pl: 'Poziom chaosu i memów', en: 'Chaos and meme level' },
  's.chaos.0': { pl: 'Biblioteka. Cicho sza.', en: 'A library. Hush.' },
  's.chaos.1': { pl: 'Drzemka po obiedzie.', en: 'An after-dinner nap.' },
  's.chaos.2': { pl: 'Kocimiętka z umiarem.', en: 'Catnip in moderation.' },
  's.chaos.3': { pl: 'Urodziny u cioci.', en: "A birthday at auntie's." },
  's.chaos.4': { pl: 'PEŁNE 67. Ekran płonie.', en: 'FULL 67. The screen is on fire.' },
  's.fps': { pl: 'Pokaż FPS', en: 'Show FPS' },
  's.fps.h': { pl: 'Dla kotków, które lubią liczby.', en: 'For kitties who like numbers.' },
  's.sens': { pl: 'Czułość myszy', en: 'Mouse sensitivity' },
  's.sens.touch': { pl: 'Czułość paluszka', en: 'Finger sensitivity' },
  's.zoom.touch': { pl: 'Czułość paluszka przy celowaniu', en: 'Finger sensitivity while aiming' },
  's.zoom': { pl: 'Czułość przy celowaniu', en: 'Aiming sensitivity' },
  's.zoom.h': { pl: 'Mnożnik, kiedy celujesz. Działa też na gałkę kontrolera.', en: 'Multiplier while you aim. Works for the controller stick too.' },
  's.invert': { pl: 'Odwróć oś Y', en: 'Invert Y axis' },
  's.invert.h': { pl: 'Dla pilotów i dziwnych kotków.', en: 'For pilots and odd kitties.' },
  's.keys': { pl: 'Klawisze', en: 'Key bindings' },
  's.keys.h': { pl: 'Kliknij pole, potem naciśnij klawisz albo przycisk myszy. Esc anuluje, Delete czyści.', en: 'Click a slot, then press a key or a mouse button. Esc cancels, Delete clears.' },
  's.keys.reset': { pl: 'Przywróć domyślne', en: 'Reset to defaults' },
  's.keys.done': { pl: 'Klawisze wróciły na swoje miejsca.', en: 'The keys are back where they belong.' },
  's.press': { pl: 'naciśnij...', en: 'press...' },
  's.stolen': { pl: 'Ten klawisz zabrano akcji: {0}.', en: 'That key was taken from: {0}.' },
  's.grp.move': { pl: 'Ruch', en: 'Movement' },
  's.grp.fight': { pl: 'Walka', en: 'Combat' },
  's.grp.meme': { pl: 'Memy i reszta', en: 'Memes and the rest' },
  's.quality': { pl: 'Jakość', en: 'Quality' },
  's.q.auto': { pl: 'Auto', en: 'Auto' },
  's.q.auto.h': { pl: 'kotek sam wybierze', en: 'the kitty decides' },
  's.q.low': { pl: 'Niska', en: 'Low' },
  's.q.low.h': { pl: 'ziemniak też zagra', en: 'runs on a potato' },
  's.q.medium': { pl: 'Średnia', en: 'Medium' },
  's.q.medium.h': { pl: 'cienie i spokój', en: 'shadows and peace' },
  's.q.high': { pl: 'Wysoka', en: 'High' },
  's.q.high.h': { pl: 'wszystko, co mamy', en: 'everything we have' },
  's.scale': { pl: 'Skala renderowania', en: 'Render scale' },
  's.scale.h': { pl: 'Mniej pikseli, więcej klatek.', en: 'Fewer pixels, more frames.' },
  's.aimstick': { pl: 'Prawy drążek', en: 'Right stick' },
  's.aimstick.h': { pl: 'Włączony: trzymasz i kotek się kręci, jak na padzie. Wyłączony: przesuwasz palcem.', en: 'On: hold it and kitty keeps turning, like on a gamepad. Off: swipe to look.' },
  's.shadows': { pl: 'Cienie', en: 'Shadows' },
  's.shadows.h': { pl: 'Działają od jakości średniej.', en: 'Work from medium quality up.' },
  's.outlines': { pl: 'Kontury jak w książeczce', en: 'Storybook outlines' },
  's.outlines.h': { pl: 'Gruba kreska tuszem. Ładniej, ale drożej.', en: 'Thick ink lines. Prettier, but pricier.' },
  's.master': { pl: 'Głośność ogólna', en: 'Master volume' },
  's.sfx': { pl: 'Efekty', en: 'Effects' },
  's.music': { pl: 'Muzyka', en: 'Music' },
  's.voice': { pl: 'Głosy kotów', en: 'Cat voices' },
  's.voice.h': { pl: 'W tym SIX SEVEN. Zwłaszcza SIX SEVEN.', en: 'Including SIX SEVEN. Especially SIX SEVEN.' },
  's.xh.style': { pl: 'Kształt', en: 'Shape' },
  's.xh.dynamic': { pl: 'Dynamiczny', en: 'Dynamic' },
  's.xh.dynamic.h': { pl: 'pokazuje rozrzut', en: 'shows the spread' },
  's.xh.dot': { pl: 'Kropka', en: 'Dot' },
  's.xh.dot.h': { pl: 'jak z lasera', en: 'like a laser pointer' },
  's.xh.cross': { pl: 'Krzyżyk', en: 'Cross' },
  's.xh.cross.h': { pl: 'klasyka', en: 'the classic' },
  's.xh.paw': { pl: 'Łapka', en: 'Paw' },
  's.xh.paw.h': { pl: 'bo tak', en: 'because' },
  's.xh.color': { pl: 'Kolor', en: 'Colour' },
  's.xh.preview': { pl: 'Tak to będzie wyglądać. Kotek na obrazku nic nie podejrzewa.', en: 'This is how it will look. The kitty in the picture suspects nothing.' },
});

type NumKey = 'sensitivity' | 'zoomSensitivity' | 'fov' | 'renderScale' | 'master' | 'sfx' | 'music' | 'voice' | 'chaos' | 'padSens';
type BoolKey = 'padInvertY' | 'padAssist' | 'padRumble' | 'invertY' | 'aimStick' | 'shadows' | 'outlines' | 'showFps' | 'thirdPerson' | 'viewBob';
type TabId = 'game' | 'controls' | 'pad' | 'gfx' | 'audio' | 'cross';

/** Buttons in the order hands find them. 9 (options) is always the pause, 16 (PS) belongs to the console... or the phone. */
const PAD_ORDER = [7, 6, 5, 4, 0, 1, 2, 3, 12, 13, 14, 15, 10, 11, 8, 17];

const XH_COLORS = ['#ffffff', '#ffd23f', '#59c46b', '#3fc1c0', '#ff7eb6', '#e8413c', '#ff8a3c', '#b388ff'];
const pct = (v: number): string => Math.round(v * 100) + '%';
const safeColor = (c: string): string => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#ffffff');

function crossSvg(style: Settings['crosshair'], colorRaw: string): string {
  const color = safeColor(colorRaw);
  const ink = '#2a2233';
  const lines = (d: string): string => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linecap="round"/>`;
  if (style === 'dot') return `<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="4.6" fill="${color}" stroke="${ink}" stroke-width="2"/></svg>`;
  if (style === 'paw')
    return `<svg viewBox="0 0 60 60"><g transform="translate(13 12) scale(0.85)" fill="${color}" stroke="${ink}" stroke-width="2.4"><ellipse cx="20" cy="27" rx="9.5" ry="8"/><ellipse cx="8.5" cy="17" rx="4" ry="5"/><ellipse cx="16" cy="9.5" rx="4" ry="5.2"/><ellipse cx="25" cy="9.5" rx="4" ry="5.2"/><ellipse cx="32" cy="17" rx="4" ry="5"/></g></svg>`;
  if (style === 'cross') return `<svg viewBox="0 0 60 60">${lines('M30 14 V46 M14 30 H46')}</svg>`;
  return `<svg viewBox="0 0 60 60" class="ksm-xh-dyn">${lines('M30 7 V20 M30 40 V53 M7 30 H20 M40 30 H53')}<circle cx="30" cy="30" r="2.2" fill="${color}" stroke="${ink}" stroke-width="1"/></svg>`;
}

export function settingsScreen(ctx: ScreenCtx): Screen {
  const { deps } = ctx;
  const mem = ctx.mem as { tab?: TabId };
  const s = deps.getSettings();
  let tab: TabId = mem.tab ?? 'game';
  let capture: { action: ActionId; idx: number } | null = null;
  let paintKeys: (() => void) | null = null;

  const apply = (): void => {
    deps.saveSettings(s);
    deps.onSettingsChanged(s);
  };

  const frame = pageFrame(ctx, { title: t('s.title'), backLabel: ctx.overlay ? t('c.done') : t('c.back'), narrator: t('s.narr'), color: '#c9b3f5', cls: 'ksm-settings' });
  const panel = h('div', { class: 'ksm-tabpanel ksm-set-panel ksm-scroll' });

  const row = (label: string, hint: string, ctl: Child, hintEl?: HTMLElement): HTMLElement =>
    h('div', { class: 'ksm-set-row' }, h('div', { class: 'ksm-set-label' }, h('b', { text: label }), hintEl ?? (hint ? h('small', { text: hint }) : null)), h('div', { class: 'ksm-set-ctl' }, ctl));
  const num = (key: NumKey, label: string, min: number, max: number, step: number, fmt: (v: number) => string, onRelease?: () => void, onInput?: (v: number) => void): HTMLElement =>
    slider({
      min,
      max,
      step,
      value: s[key],
      label,
      fmt,
      onInput: (v) => {
        s[key] = v;
        onInput?.(v);
        apply();
      },
      onRelease,
    });
  const flag = (key: BoolKey, label: string): HTMLElement =>
    toggle(s[key], label, (v) => {
      s[key] = v;
      apply();
    });

  // --- key binding capture ----------------------------------------------------------
  const swallowClick = (e: MouseEvent): void => {
    e.stopPropagation();
    e.preventDefault();
  };
  const onMouse = (e: MouseEvent): void => {
    if (!capture) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.button === 0) window.addEventListener('click', swallowClick, { capture: true, once: true });
    bind('Mouse' + e.button);
  };
  const endCapture = (): void => {
    capture = null;
    window.removeEventListener('mousedown', onMouse, true);
    paintKeys?.();
  };
  const startCapture = (action: ActionId, idx: number): void => {
    window.removeEventListener('mousedown', onMouse, true);
    capture = { action, idx };
    window.addEventListener('mousedown', onMouse, true);
    paintKeys?.();
  };
  const slotsOf = (a: ActionId): [string, string] => [s.bindings[a]?.[0] ?? '', s.bindings[a]?.[1] ?? ''];
  function bind(code: string): void {
    if (!capture) return;
    const { action, idx } = capture;
    if (code) {
      for (const a of Object.keys(s.bindings) as ActionId[]) {
        if (a !== action && s.bindings[a].includes(code)) {
          s.bindings[a] = s.bindings[a].filter((c) => c !== code);
          ctx.toast(t('s.stolen', actionName(a)));
        }
      }
    }
    const slots = slotsOf(action);
    if (code && slots[1 - idx] === code) slots[1 - idx] = '';
    slots[idx] = code;
    s.bindings[action] = slots.filter(Boolean);
    apply();
    endCapture();
  }

  // --- tabs ---------------------------------------------------------------------------
  const paintGame = (): void => {
    const chaosHint = h('small');
    const paintChaos = (v: number): void => {
      chaosHint.textContent = t('s.chaos.' + (v <= 0 ? 0 : v < 0.34 ? 1 : v < 0.67 ? 2 : v < 1 ? 3 : 4));
    };
    paintChaos(s.chaos);
    add(
      panel,
      row(
        t('s.lang'),
        t('s.lang.h'),
        segmented<Lang>(
          [
            { value: 'pl', label: 'Polski', color: 'var(--red)' },
            { value: 'en', label: 'English', color: 'var(--blue)' },
          ],
          s.lang,
          (l) => {
            s.lang = l;
            apply();
            setLang(l);
          },
        ),
      ),
      row(t('s.fov'), t('s.fov.h'), num('fov', t('s.fov'), 70, 110, 1, (v) => v + '°')),
      row(t('s.chaos'), '', num('chaos', t('s.chaos'), 0, 1, 0.01, pct, undefined, paintChaos), chaosHint),
      row(t('s.bob'), t('s.bob.h'), flag('viewBob', t('s.bob'))),
      row(t('s.third'), t('s.third.h'), flag('thirdPerson', t('s.third'))),
      row(t('s.fps'), t('s.fps.h'), flag('showFps', t('s.fps'))),
    );
  };

  const paintControls = (): void => {
    const sens = t(isTouch ? 's.sens.touch' : 's.sens');
    const zoom = t(isTouch ? 's.zoom.touch' : 's.zoom');
    add(
      panel,
      row(sens, '', num('sensitivity', sens, 0.1, 3, 0.05, (v) => v.toFixed(2) + 'x')),
      row(zoom, t('s.zoom.h'), num('zoomSensitivity', zoom, 0.2, 2, 0.05, (v) => v.toFixed(2) + 'x')),
      row(t('s.invert'), t('s.invert.h'), flag('invertY', t('s.invert'))),
    );
    if (isTouch) {
      add(panel, row(t('s.aimstick'), t('s.aimstick.h'), flag('aimStick', t('s.aimstick'))));
      return; // no keys on a phone
    }
    const binds = h('div', { class: 'ksm-binds-wrap' });
    paintKeys = (): void => {
      clear(binds);
      for (const g of ACTION_GROUPS) {
        const grid = h('div', { class: 'ksm-binds' });
        for (const a of g.actions) {
          const slots = slotsOf(a);
          const cell = (i: number): HTMLButtonElement => {
            const cap = capture?.action === a && capture.idx === i;
            const bEl = h('button', {
              class: 'ksm-key' + (slots[i] ? '' : ' is-empty') + (cap ? ' is-capturing' : ''),
              text: cap ? t('s.press') : slots[i] ? keyName(slots[i]) : '+',
              attrs: { type: 'button', 'aria-label': actionName(a) + ' ' + (i + 1) },
            });
            bEl.addEventListener('click', () => startCapture(a, i));
            return bEl;
          };
          grid.append(h('div', { class: 'ksm-bind' }, h('span', { class: 'ksm-bind-name', text: actionName(a) }), cell(0), cell(1)));
        }
        add(binds, h('div', { class: 'ksm-set-h', text: t('s.grp.' + g.id) }), grid);
      }
    };
    paintKeys();
    const reset = btn(t('s.keys.reset'), {
      cls: 'ksm-btn-sm',
      color: 'var(--paper)',
      onClick: () => {
        capture = null;
        s.bindings = structuredClone(DEFAULT_BINDINGS);
        apply();
        paintKeys?.();
        ctx.toast(t('s.keys.done'));
      },
    });
    add(
      panel,
      h('div', { class: 'ksm-keys-head' }, h('div', { class: 'ksm-set-label' }, h('b', { text: t('s.keys') }), h('small', { text: t('s.keys.h') })), reset),
      binds,
    );
  };

  /** Live: what the browser hands over right now. A real button, because on iOS a tap is what gives the page the pad. */
  const padStatus = (): HTMLElement => {
    const say = h('span');
    const more = h('small');
    const box = h('button', { class: 'ksm-book ksm-padstate', attrs: { type: 'button' } }, say, more);
    const look = (): void => {
      let pads: Gamepad[] = [];
      let api = typeof navigator.getGamepads === 'function' ? 'ok' : 'brak';
      try {
        if (api === 'ok' && padsReady()) pads = Array.from(navigator.getGamepads()).filter((g): g is Gamepad => !!g);
      } catch (err) {
        api = err instanceof Error ? err.name : 'error';
      }
      const g = pads.find((p) => p.buttons.length >= 10);
      const down = g ? g.buttons.flatMap((b, i) => (b.pressed || b.value > 0.5 ? [padButtonName(i)] : [])).join(' ') : '';
      const text = t(api !== 'ok' ? 's.pad.none' : g ? 's.pad.on' : 's.pad.off') + (down ? ' ' + down : '');
      const os = /OS (\d+[_.\d]*) like Mac|Version\/([\d.]+)|Android ([\d.]+)/.exec(navigator.userAgent)?.[0] ?? '?';
      const diag =
        (g || api !== 'ok' ? '' : t('s.pad.pair') + ' ') +
        t('s.pad.diag', [`API ${api}`, `start ${padsReady() ? 1 : 0}`, `pady ${pads.length}`, ...pads.map((p) => `${p.id} / ${p.mapping || 'raw'} / ${p.buttons.length}+${p.axes.length}`), `fokus ${document.hasFocus() ? 1 : 0}`, isStandalone ? 'app' : 'www', os, __BUILD__].join(', '));
      if (say.textContent !== text) say.textContent = text;
      if (more.textContent !== diag) more.textContent = diag;
      box.classList.toggle('is-on', !!g);
    };
    look();
    const timer = window.setInterval(() => (box.isConnected ? look() : window.clearInterval(timer)), 100);
    // iOS looks for controllers again when the page gets the focus back: a system window takes it away for a moment.
    // Second try: a fresh page, but a match would be lost, so only outside of one.
    let nudged = false;
    const again = btn(t('s.pad.nudge'), {
      cls: 'ksm-btn-sm',
      color: 'var(--paper)',
      onClick: () => {
        if (nudged && !ctx.overlay) {
          location.reload();
          return;
        }
        nudged = true;
        window.alert(t('s.pad.nudge.do'));
        if (!ctx.overlay) (again.lastElementChild ?? again).textContent = t('s.pad.reload');
        again.hidden = true;
      },
    });
    again.hidden = true;
    const offer = window.setInterval(() => {
      if (!box.isConnected) window.clearInterval(offer);
      again.hidden = box.classList.contains('is-on');
    }, 4000);
    return h('div', { class: 'ksm-padbox' }, box, again);
  };

  const paintPad = (): void => {
    const binds = h('div', { class: 'ksm-binds ksm-padbinds' });
    for (const i of PAD_ORDER) {
      const pick = select<PadAction>(
        PAD_ACTIONS.map((a) => ({ value: a, label: actionName(a) })),
        s.pad[i] ?? '',
        padButtonName(i),
        (a) => {
          s.pad[i] = a;
          apply();
        },
      );
      binds.append(h('label', { class: 'ksm-bind' }, h('span', { class: 'ksm-padkey', text: padButtonName(i) }), pick));
    }
    const reset = btn(t('s.keys.reset'), {
      cls: 'ksm-btn-sm',
      color: 'var(--paper)',
      onClick: () => {
        s.pad = [...DEFAULT_PAD];
        apply();
        paint();
        ctx.toast(t('s.pad.reset'));
      },
    });
    add(
      panel,
      padStatus(),
      row(t('s.pad.sens'), '', num('padSens', t('s.pad.sens'), 0.3, 2.5, 0.05, (v) => v.toFixed(2) + 'x')),
      row(t('s.pad.assist'), t('s.pad.assist.h'), flag('padAssist', t('s.pad.assist'))),
      row(t('s.pad.rumble'), t('s.pad.rumble.h'), flag('padRumble', t('s.pad.rumble'))),
      row(t('s.invert'), t('s.invert.h'), flag('padInvertY', t('s.invert'))),
      h('div', { class: 'ksm-keys-head' }, h('div', { class: 'ksm-set-label' }, h('b', { text: t('s.pad.keys') })), reset),
      binds,
    );
  };

  const paintGfx = (): void => {
    add(
      panel,
      row(
        t('s.quality'),
        '',
        segmented<Quality | 'auto'>(
          (['auto', 'low', 'medium', 'high'] as const).map((q) => ({ value: q, label: t('s.q.' + q), hint: t(`s.q.${q}.h`), color: 'var(--teal)' })),
          s.quality,
          (q) => {
            s.quality = q;
            apply();
          },
        ),
      ),
      row(t('s.scale'), t('s.scale.h'), num('renderScale', t('s.scale'), 0.5, 1, 0.05, pct)),
      row(t('s.shadows'), t('s.shadows.h'), flag('shadows', t('s.shadows'))),
      row(t('s.outlines'), t('s.outlines.h'), flag('outlines', t('s.outlines'))),
    );
  };

  const paintAudio = (): void => {
    const a = deps.audio;
    add(
      panel,
      row(t('s.master'), '', num('master', t('s.master'), 0, 1, 0.01, pct, () => a.play('ui_click'))),
      row(t('s.sfx'), '', num('sfx', t('s.sfx'), 0, 1, 0.01, pct, () => a.play('hit_head'))),
      row(t('s.music'), '', num('music', t('s.music'), 0, 1, 0.01, pct, () => a.play('tada'))),
      row(t('s.voice'), t('s.voice.h'), num('voice', t('s.voice'), 0, 1, 0.01, pct, () => a.voice('sixseven'))),
    );
  };

  const paintCross = (): void => {
    const preview = h('div', { class: 'ksm-xh-preview' });
    const paintPreview = (): void => {
      clear(preview);
      add(preview, svg(classHead('babel', 'happy'), 'ksm-xh-target'), svg(crossSvg(s.crosshair, s.crosshairColor), 'ksm-xh-cross'));
    };
    paintPreview();
    const swatches = h('div', { class: 'ksm-swatches', attrs: { role: 'radiogroup', 'aria-label': t('s.xh.color') } });
    for (const c of XH_COLORS) {
      const b = h('button', { class: 'ksm-swatch', style: `--c:${c}`, attrs: { type: 'button', role: 'radio', 'aria-label': c, 'aria-checked': String(s.crosshairColor.toLowerCase() === c) } });
      b.addEventListener('click', () => {
        s.crosshairColor = c;
        swatches.querySelectorAll('.ksm-swatch').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        apply();
        paintPreview();
      });
      swatches.append(b);
    }
    add(
      panel,
      h(
        'div',
        { class: 'ksm-xh' },
        h(
          'div',
          { class: 'ksm-xh-opts' },
          row(
            t('s.xh.style'),
            '',
            segmented<Settings['crosshair']>(
              (['dynamic', 'dot', 'cross', 'paw'] as const).map((k) => ({ value: k, label: t('s.xh.' + k), hint: t(`s.xh.${k}.h`), color: 'var(--yellow)' })),
              s.crosshair,
              (v) => {
                s.crosshair = v;
                apply();
                paintPreview();
              },
            ),
          ),
          row(t('s.xh.color'), '', swatches),
        ),
        h('div', { class: 'ksm-xh-side' }, preview, h('p', { class: 'ksm-book', text: t('s.xh.preview') })),
      ),
    );
  };

  const paint = (): void => {
    if (capture) {
      capture = null;
      window.removeEventListener('mousedown', onMouse, true);
    }
    paintKeys = null;
    clear(panel);
    panel.scrollTop = 0;
    panel.dataset.tab = tab;
    if (tab === 'game') paintGame();
    else if (tab === 'controls') paintControls();
    else if (tab === 'pad') paintPad();
    else if (tab === 'gfx') paintGfx();
    else if (tab === 'audio') paintAudio();
    else paintCross();
  };

  const bar = tabBar(
    [
      { id: 'game', label: t('s.tab.game'), color: 'var(--yellow)' },
      { id: 'controls', label: t('s.tab.controls'), color: 'var(--pink)' },
      { id: 'pad', label: t('s.tab.pad'), color: 'var(--blue)' },
      { id: 'gfx', label: t('s.tab.gfx'), color: 'var(--teal)' },
      { id: 'audio', label: t('s.tab.audio'), color: 'var(--green)' },
      { id: 'cross', label: t('s.tab.cross'), color: 'var(--orange)' },
    ],
    tab,
    (id) => {
      tab = id as TabId;
      mem.tab = tab;
      paint();
    },
  );
  paint();
  add(frame.body, bar, panel);

  return {
    el: frame.el,
    onKey(e) {
      if (!capture) return false;
      if (e.code === 'Escape') endCapture();
      else if (e.code === 'Delete' || e.code === 'Backspace') bind('');
      else if (e.code) bind(e.code);
      return true;
    },
    dispose() {
      capture = null;
      window.removeEventListener('mousedown', onMouse, true);
    },
  };
}

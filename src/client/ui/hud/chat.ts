/** Kici-Shooter 67 HUD - chat log + input (bottom left, above the vitals) and the emote wheel. User text is textContent only. */
import { EMOTES, type ClassId, type EmoteId, type L10n } from '../../../shared/types';
import { CHAT_MAX_LEN } from '../../../shared/constants';
import { EMOTE_NAMES } from '../../../shared/progression';
import { t, tr } from '../../i18n';
import { padActive } from '../../pad-labels';
import { isTouch } from '../../platform';
import { add, classInk, h, ico, type HudCtx } from './dom';
import { EMOTE_ICONS } from './icons';

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export type ChatKind = 'chat' | 'system' | 'bot';

interface Line {
  el: HTMLElement;
  txt: HTMLElement;
  ttl: number;
  old: boolean;
  l10n: L10n | null;
}

export interface Chat {
  el: HTMLElement;
  push(kind: ChatKind, name: string, cls: ClassId | null, text: string): void;
  /** Narrator line (join / leave): re-rendered on language change. */
  system(line: L10n): void;
  open(): void;
  close(): void;
  update(dt: number): void;
  relabel(): void;
  reset(): void;
  readonly isOpen: boolean;
}

const MAX_LINES = 6;
const LINE_S = 8;

export function createChat(ctx: HudCtx): Chat {
  const el = h('div', 'kh-chat');
  const log = h('div', 'kh-chat-log');
  const box = h('div', 'kh-chat-box kh-off');
  box.setAttribute('data-ui', '');
  const label = h('span', 'kh-chat-label');
  const input = h('input', 'kh-chat-input');
  input.type = 'text';
  input.maxLength = CHAT_MAX_LEN;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.enterKeyHint = 'send';
  const hint = h('span', 'kh-chat-hint');
  add(box, label, input, hint);
  add(el, log, box);

  const lines: Line[] = [];
  let isOpen = false;
  let closedAt = -1e9;
  let lockedAtOpen = false;

  function relabel(): void {
    label.textContent = t('hud.chat.label');
    input.placeholder = t('hud.chat.placeholder');
    hint.textContent = isTouch ? '' : t('hud.chat.hint');
    for (const l of lines) if (l.l10n) l.txt.textContent = tr(l.l10n);
  }
  relabel();

  function addLine(el2: HTMLElement, txt: HTMLElement, l10n: L10n | null): void {
    log.appendChild(el2);
    lines.push({ el: el2, txt, ttl: LINE_S, old: false, l10n });
    while (lines.length > MAX_LINES) lines.shift()!.el.remove();
  }

  function push(kind: ChatKind, name: string, cls: ClassId | null, text: string): void {
    const row = h('div', 'kh-chat-line is-' + kind);
    const txt = h('span', 'kh-chat-txt', text);
    if (kind === 'system') {
      row.appendChild(txt);
    } else {
      if (kind === 'bot') row.appendChild(h('i', 'kh-chat-bot', t('hud.chat.bot')));
      const nm = h('b', 'kh-chat-name', name + ':');
      if (cls) nm.style.color = classInk(cls);
      add(row, nm, txt);
      ctx.audio.play('ui_chat', { volume: 0.5 });
    }
    addLine(row, txt, null);
  }

  function system(line: L10n): void {
    const row = h('div', 'kh-chat-line is-system');
    const txt = h('span', 'kh-chat-txt', tr(line));
    row.appendChild(txt);
    addLine(row, txt, line);
  }

  function close(): void {
    if (!isOpen) return;
    isOpen = false;
    closedAt = performance.now();
    box.classList.add('kh-off');
    el.classList.remove('is-open');
    input.blur();
    input.value = '';
  }

  function open(): void {
    if (isOpen || performance.now() - closedAt < 180) return;
    isOpen = true;
    lockedAtOpen = !!document.pointerLockElement;
    box.classList.remove('kh-off');
    el.classList.add('is-open');
    input.value = '';
    input.focus({ preventScroll: true });
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = input.value.trim().slice(0, CHAT_MAX_LEN);
      close();
      if (v) ctx.deps.sendChat(v);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      ctx.audio.play('ui_back');
      close();
    }
  });
  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (isOpen && document.activeElement !== input && document.hasFocus()) close();
    }, 0);
  });
  // Escape under pointer lock is swallowed by the browser (it only releases the lock): close the chat with it.
  document.addEventListener('pointerlockchange', () => {
    if (isOpen && lockedAtOpen && !document.pointerLockElement) setTimeout(close, 0);
  });

  function update(dt: number): void {
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.old) continue;
      l.ttl -= dt;
      if (l.ttl <= 0) {
        l.old = true;
        l.el.classList.add('is-old');
      }
    }
  }

  function reset(): void {
    close();
    for (const l of lines) l.el.remove();
    lines.length = 0;
  }

  return {
    el,
    push,
    system,
    open,
    close,
    update,
    relabel,
    reset,
    get isOpen(): boolean {
      return isOpen;
    },
  };
}

// ---------------------------------------------------------------------------
// Emote wheel
// ---------------------------------------------------------------------------

export interface EmoteWheel {
  el: HTMLElement;
  /** Opens the wheel, or closes it; `pick` = fire the selected emote on close. */
  set(open: boolean, pick: boolean): void;
  /** Gamepad stick, -1..1. Letting it spring back keeps the choice until the button is released. */
  aim(x: number, y: number): void;
  relabel(): void;
  readonly isOpen: boolean;
}

const WHEEL_R = 178;
const PTR_MAX = 110;
const PTR_DEAD = 26;

export function createEmoteWheel(ctx: HudCtx): EmoteWheel {
  const el = h('div', 'kh-wheel kh-off');
  const ring = h('div', 'kh-wheel-ring');
  const slots: { el: HTMLElement; icon: HTMLElement; name: HTMLElement; id: EmoteId | '' }[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const s = h('div', 'kh-wheel-slot');
    s.style.left = `calc(var(--u) * ${(Math.cos(a) * WHEEL_R).toFixed(1)})`;
    s.style.top = `calc(var(--u) * ${(Math.sin(a) * WHEEL_R).toFixed(1)})`;
    const icon = ico('', 'kh-wheel-ico');
    const name = h('span', 'kh-wheel-name');
    add(s, icon, name);
    ring.appendChild(s);
    slots.push({ el: s, icon, name, id: '' });
  }
  const hub = h('div', 'kh-wheel-hub');
  const hubTitle = h('div', 'kh-wheel-title');
  const hubSel = h('div', 'kh-wheel-sel');
  const hubHint = h('div', 'kh-wheel-hint');
  add(hub, hubTitle, hubSel, hubHint);
  const ptr = h('i', 'kh-wheel-ptr');
  add(el, ring, hub, ptr);

  let isOpen = false;
  let ax = 0;
  let ay = 0;
  let sel = -1;
  let wheel: EmoteId[] = [...EMOTES];

  function setSel(i: number): void {
    if (i === sel) return;
    if (sel >= 0) slots[sel].el.classList.remove('is-sel');
    sel = i;
    if (i >= 0) {
      slots[i].el.classList.add('is-sel');
      ctx.audio.play('ui_hover');
    }
    hubSel.textContent = i >= 0 && wheel[i] ? tr(EMOTE_NAMES[wheel[i]]) : '...';
  }

  function relabel(): void {
    hubTitle.textContent = t('hud.emote.title');
    hubHint.textContent = t(padActive() ? 'hud.emote.hint.pad' : isTouch ? 'hud.emote.hint.touch' : 'hud.emote.hint');
    for (let i = 0; i < 8; i++) if (slots[i].id) slots[i].name.textContent = tr(EMOTE_NAMES[slots[i].id as EmoteId]);
  }

  function onMove(e: MouseEvent): void {
    ax += e.movementX || 0;
    ay += e.movementY || 0;
    point();
  }

  function aim(x: number, y: number): void {
    if (!isOpen || Math.hypot(x, y) < 0.5) return;
    ax = x * PTR_MAX;
    ay = y * PTR_MAX;
    point();
  }

  function point(): void {
    const len = Math.hypot(ax, ay);
    if (len > PTR_MAX) {
      ax *= PTR_MAX / len;
      ay *= PTR_MAX / len;
    }
    ptr.style.transform = `translate(${ax.toFixed(0)}px,${ay.toFixed(0)}px)`;
    if (len < PTR_DEAD) {
      setSel(-1);
      return;
    }
    const a = Math.atan2(ay, ax) + Math.PI / 2;
    setSel(((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8);
  }

  function set(open: boolean, pickIt: boolean): void {
    if (open === isOpen) return;
    isOpen = open;
    el.classList.toggle('kh-off', !open);
    if (open) {
      const w = ctx.deps.getProfile().wheel;
      wheel = Array.isArray(w) && w.length === 8 ? w : [...EMOTES];
      for (let i = 0; i < 8; i++) {
        const id = wheel[i];
        if (id !== slots[i].id && EMOTE_ICONS[id]) {
          slots[i].id = id;
          slots[i].icon.innerHTML = EMOTE_ICONS[id];
          slots[i].name.textContent = tr(EMOTE_NAMES[id]);
        }
      }
      relabel();
      ax = ay = 0;
      ptr.style.transform = 'translate(0px,0px)';
      sel = -2;
      setSel(-1);
      document.addEventListener('mousemove', onMove);
    } else {
      document.removeEventListener('mousemove', onMove);
      const id = sel >= 0 ? wheel[sel] : undefined;
      if (sel >= 0) slots[sel].el.classList.remove('is-sel');
      sel = -1;
      if (pickIt && id) ctx.deps.emote(id);
    }
  }

  return {
    el,
    set,
    aim,
    relabel,
    get isOpen(): boolean {
      return isOpen;
    },
  };
}

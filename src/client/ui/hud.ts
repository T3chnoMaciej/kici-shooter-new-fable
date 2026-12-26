/**
 * Kici-Shooter 67 - the in-match HUD: DOM over the WebGL canvas.
 * createHud(root, deps) wires all widgets from ./hud/*. update() runs every frame and only touches
 * the DOM when a displayed value actually changes.
 */
import './fonts';
import './hud.css';
import './touch-hud.css';
import './hud/strings';
import type { HudDeps, HudFrame, IHud, WorldView } from '../contracts';
import type { GameEvent, MapDef, MatchResult } from '../../shared/types';
import { xmasActive } from '../../shared/xmas';
import { JOIN_LINES, LEAVE_LINES, fillLine, pick } from '../../shared/texts';
import { onLangChange, t, tr } from '../i18n';
import { add, classOf, h, type HudCtx } from './hud/dom';
import { createVitals } from './hud/vitals';
import { createWeapon } from './hud/weapon';
import { createCrosshair } from './hud/crosshair';
import { createFeedback } from './hud/feedback';
import { createKillFeed } from './hud/killfeed';
import { announceText, createAnnounce } from './hud/announce';
import { createMatchInfo } from './hud/matchinfo';
import { createNameTags } from './hud/nametags';
import { createDeath, createEndBar, createPause, createScoreboard } from './hud/panels';
import { createChat, createEmoteWheel } from './hud/chat';
import { createResult, type XpInfo } from './hud/result';

/** Announcer keys everybody sees; the rest is personal (shown only to the player it is about). */
const GLOBAL_ANNOUNCE = new Set(['one_minute', 'last_ten', 'tied', 'frag_limit_near', 'overtime', 'match_end']);
/** Keys the HUD already presents in a bigger way. */
const SKIP_ANNOUNCE = new Set(['fight', 'warmup', 'true67', 'vote', 'first_blood', 'headshot', 'revenge', 'poop', 'backstab', 'longshot', 'airshot']);
const HOT_ANNOUNCE = new Set(['last_ten', 'overtime', 'frag_limit_near', 'lead_lost', 'loser', 'humiliation']);

export function createHud(root: HTMLElement, deps: HudDeps): IHud {
  const el = h('div', 'kh kh-hidden');
  el.style.pointerEvents = 'none';
  root.appendChild(el);

  const ctx: HudCtx = { deps, audio: deps.audio, root: el, time: 0, settings: deps.getSettings(), langRev: 0 };

  const vitals = createVitals(ctx);
  const weapon = createWeapon(ctx);
  const crosshair = createCrosshair(ctx);
  const feedback = createFeedback(ctx);
  const killfeed = createKillFeed(ctx);
  const announce = createAnnounce(ctx);
  const info = createMatchInfo(ctx);
  const tags = createNameTags(ctx);
  const sb = createScoreboard(ctx);
  const pause = createPause(ctx);
  const endBar = createEndBar(ctx);
  const death = createDeath(ctx);
  const chat = createChat(ctx);
  const wheel = createEmoteWheel(ctx);
  const result = createResult(ctx, () => chat.isOpen);

  add(
    el,
    feedback.el,
    tags.el,
    crosshair.scope,
    crosshair.el,
    weapon.prompt,
    announce.el,
    info.el,
    info.warm,
    killfeed.el,
    vitals.el,
    weapon.el,
    info.perf,
    death.el,
    wheel.el,
    result.el,
    result.voteEl,
    endBar.el,
    chat.el,
    sb.el,
    pause.el,
  );

  let visible = false;
  let paused = false;
  let lastPhase = '';
  let lastView: WorldView | null = null;
  let lastDead = false;

  onLangChange(() => {
    ctx.langRev++;
    vitals.relabel();
    weapon.relabel();
    killfeed.relabel();
    info.relabel();
    sb.relabel();
    pause.relabel();
    endBar.relabel();
    death.relabel();
    chat.relabel();
    wheel.relabel();
    result.relabel();
  });

  function update(dt: number, frame: HudFrame): void {
    ctx.time += dt;
    ctx.settings = deps.getSettings();
    const view = frame.view;
    lastView = view;
    const local = view.local;
    const phase = view.match.phase;
    if (phase !== lastPhase) {
      if (lastPhase === 'warmup' && phase === 'live') {
        announce.slamText(t('hud.fight'), tr(view.map.bookTitle));
        ctx.audio.play('ui_go');
      }
      lastPhase = phase;
      el.dataset.phase = phase;
      el.classList.toggle('is-xmas', xmasActive());
      if (paused) setPaused(true); // the card reads differently over the result page
    }
    const playing = phase === 'live' || phase === 'warmup';
    const dead = playing && !!local && !local.alive;
    if (dead !== lastDead) {
      lastDead = dead;
      el.classList.toggle('is-dead', dead);
    }

    vitals.update(local);
    weapon.update(local);
    crosshair.update(frame, paused || wheel.isOpen || !playing);
    feedback.update(local);
    tags.update(frame);
    killfeed.update(dt);
    announce.update(dt);
    info.update(dt, frame);
    chat.update(dt);
    death.update(view, phase === 'live');
    sb.update(dt, view);
    result.update(dt, view);
  }

  function onEvent(ev: GameEvent, view: WorldView): void {
    switch (ev.t) {
      case 'kill':
        killfeed.push(ev, view);
        announce.onKill(ev, view);
        if (ev.on === view.localId) death.onKilled(ev, view);
        break;
      case 'true67':
        announce.onTrue67(ev.by, view);
        break;
      case 'pickup':
        if (ev.by === view.localId) announce.pickup(ev.kind);
        break;
      case 'chat':
        chat.push(ev.kind, ev.name, ev.kind === 'system' || !view.players.has(ev.by) ? null : classOf(view, ev.by), ev.text);
        break;
      case 'join':
        // bots filling the room before the match would flood the log
        if (!ev.bot || view.match.phase === 'live') chat.system(fillLine(pick(JOIN_LINES, Math.random()), { n: ev.name }));
        break;
      case 'leave':
        chat.system(fillLine(pick(LEAVE_LINES, Math.random()), { n: ev.name }));
        break;
      case 'announce': {
        if (ev.key === 'xmas_star') {
          announce.star();
          info.star(view);
          break;
        }
        if (SKIP_ANNOUNCE.has(ev.key)) break;
        if (!GLOBAL_ANNOUNCE.has(ev.key) && ev.by !== view.localId) break;
        const txt = announceText(ev.key);
        if (txt) announce.ribbon(txt, HOT_ANNOUNCE.has(ev.key) ? 'hot' : 'plain');
        break;
      }
      default:
        break;
    }
  }

  function setPaused(p: boolean): void {
    paused = p;
    const ph = lastView?.match.phase;
    pause.set(p, !!lastView && lastView.online, ph === 'end' || ph === 'vote');
    if (p) chat.close();
  }

  function reset(): void {
    killfeed.reset();
    announce.reset();
    feedback.reset();
    weapon.reset();
    info.reset();
    tags.reset();
    death.reset();
    chat.reset();
    result.reset();
    wheel.set(false, false);
    sb.set(false);
    lastPhase = '';
    delete el.dataset.phase;
  }

  return {
    show(): void {
      visible = true;
      el.classList.remove('kh-hidden');
    },
    hide(): void {
      visible = false;
      el.classList.add('kh-hidden');
      chat.close();
      wheel.set(false, false);
    },
    update,
    onEvent,
    showResult(r: MatchResult, xp: XpInfo, map: MapDef): void {
      wheel.set(false, false);
      result.show(r, xp, map, lastView);
    },
    setScoreboard(open: boolean): void {
      sb.set(open);
    },
    openChat(): void {
      if (visible && !paused) chat.open();
    },
    closeChat(): void {
      chat.close();
    },
    setEmoteWheel(open: boolean): void {
      wheel.set(open && visible && !paused, !paused);
    },
    aimEmoteWheel(x: number, y: number): void {
      wheel.aim(x, y);
    },
    setPaused,
    get capturesInput(): boolean {
      return chat.isOpen;
    },
    flashDamage(amount: number, dirAngle: number | null): void {
      feedback.flashDamage(amount, dirAngle);
    },
    hitMarker(head: boolean, kill: boolean): void {
      crosshair.hitMarker(head, kill);
    },
    reset,
  };
}

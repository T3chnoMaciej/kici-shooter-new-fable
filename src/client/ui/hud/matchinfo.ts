/** Kici-Shooter 67 HUD - match info (top centre), the warmup page with the 3-2-1 countdown and the FPS / ping counter. */
import type { HudFrame } from '../../contracts';
import type { RosterEntry } from '../../../shared/types';
import { t, tr } from '../../i18n';
import { add, anim, fmtTime, h, ico, type HudCtx } from './dom';
import { ICON_CLOCK, ICON_CROWN } from './icons';

export interface MatchInfo {
  el: HTMLElement;
  warm: HTMLElement;
  perf: HTMLElement;
  update(dt: number, frame: HudFrame): void;
  relabel(): void;
  reset(): void;
}

export function createMatchInfo(ctx: HudCtx): MatchInfo {
  const el = h('div', 'kh-mi kh-off');
  const rankBox = h('div', 'kh-mi-side kh-mi-rank');
  const rankNum = h('b', 'kh-mi-rank-n', '#1');
  const rankOf = h('span', 'kh-mi-rank-of');
  const rankLab = h('span', 'kh-mi-lab');
  add(rankBox, rankLab, rankNum, rankOf);
  const clock = h('div', 'kh-mi-clock');
  const clockTxt = h('span', 'kh-mi-time', '6:07');
  add(clock, ico(ICON_CLOCK, 'kh-mi-clock-ico'), clockTxt);
  const leadBox = h('div', 'kh-mi-side kh-mi-lead');
  const leadName = h('span', 'kh-mi-lead-name');
  const leadK = h('b', 'kh-mi-lead-k');
  const leadLab = h('span', 'kh-mi-lab');
  add(leadBox, ico(ICON_CROWN, 'kh-mi-crown'), leadName, leadK, leadLab);
  add(el, rankBox, clock, leadBox);

  const warm = h('div', 'kh-warm kh-off');
  const warmPage = h('div', 'kh-warm-page');
  const warmPre = h('div', 'kh-warm-pre');
  const warmTitle = h('div', 'kh-warm-title');
  const warmLine = h('div', 'kh-warm-line');
  add(warmPage, warmPre, warmTitle, warmLine);
  const warmNum = h('div', 'kh-warm-num');
  add(warm, warmPage, warmNum);

  const perf = h('div', 'kh-perf kh-off');

  let lastPhase = '';
  let lastSec = -1;
  let lastLow = false;
  let acc = 1;
  let lastRank = -1;
  let lastCount = -1;
  let lastLeadId = -2;
  let lastLeadName = '';
  let lastLeadK = -1;
  let lastLimit = -1;
  let warmMap = '';
  let warmRev = -1;
  let lastWarmN = -1;
  let perfAcc = 1;
  let perfOn: boolean | null = null;
  let lastPerf = '';
  let langRev = -1;

  function relabel(): void {
    rankLab.textContent = t('hud.rank');
    lastLeadId = -2;
    lastLimit = -1;
    warmRev = -1;
    lastPerf = '';
    perfAcc = 1;
    acc = 1;
  }

  function reset(): void {
    lastPhase = '';
    lastSec = -1;
    lastWarmN = -1;
    acc = 1;
  }

  function update(dt: number, frame: HudFrame): void {
    const view = frame.view;
    const m = view.match;
    if (langRev !== ctx.langRev) {
      langRev = ctx.langRev;
      relabel();
    }

    // fps / ping
    const wantPerf = !!ctx.settings.showFps;
    if (wantPerf !== perfOn) {
      perfOn = wantPerf;
      perf.classList.toggle('kh-off', !wantPerf);
      perfAcc = 1;
    }
    if (wantPerf) {
      perfAcc += dt;
      if (perfAcc >= 0.5) {
        perfAcc = 0;
        const txt = Math.round(frame.fps) + ' ' + t('hud.fps') + (view.online ? '   ' + t('hud.ping') + ' ' + Math.round(view.ping) + ' ms' : '');
        if (txt !== lastPerf) {
          lastPerf = txt;
          perf.textContent = txt;
        }
      }
    }

    const phase = m.phase;
    if (phase !== lastPhase) {
      lastPhase = phase;
      warm.classList.toggle('kh-off', phase !== 'warmup');
      el.classList.toggle('kh-off', phase !== 'live');
      lastSec = -1;
      lastWarmN = -1;
      warmNum.textContent = '';
      acc = 1;
    }
    const sec = Math.max(0, Math.ceil(m.timeLeft));

    if (phase === 'warmup') {
      if (view.map.id !== warmMap || warmRev !== ctx.langRev) {
        warmMap = view.map.id;
        warmRev = ctx.langRev;
        warmPre.textContent = t('hud.warmup.page');
        warmTitle.textContent = tr(view.map.bookTitle);
        warmLine.textContent = t('hud.warmup.line');
      }
      const n = sec <= 3 ? sec : 0;
      if (n !== lastWarmN) {
        lastWarmN = n;
        warmNum.textContent = n > 0 ? String(n) : '';
        if (n > 0) {
          ctx.audio.play('ui_countdown');
          anim(warmNum, [{ transform: 'scale(2.2) rotate(-8deg)', opacity: 0.2 }, { transform: 'scale(0.9) rotate(3deg)', opacity: 1, offset: 0.3 }, { transform: 'scale(1) rotate(0deg)', opacity: 1 }], 420, { fill: 'none' });
        }
      }
      return;
    }
    if (phase !== 'live') return;

    if (sec !== lastSec) {
      lastSec = sec;
      clockTxt.textContent = fmtTime(sec);
      const low = sec <= 10;
      if (low !== lastLow) {
        lastLow = low;
        el.classList.toggle('is-low', low);
      }
      if (sec > 0 && sec <= 5) ctx.audio.play('ui_countdown', { volume: 0.6 });
    }

    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    const roster = view.roster;
    let me: RosterEntry | null = null;
    let lead: RosterEntry | null = null;
    for (let i = 0; i < roster.length; i++) {
      const r = roster[i];
      if (r.id === view.localId) me = r;
      if (!lead || r.kills > lead.kills || (r.kills === lead.kills && r.score > lead.score)) lead = r;
    }
    let rank = 1;
    if (me) {
      for (let i = 0; i < roster.length; i++) {
        const r = roster[i];
        if (r.kills > me.kills || (r.kills === me.kills && r.score > me.score)) rank++;
      }
    }
    if (rank !== lastRank) {
      lastRank = rank;
      rankNum.textContent = '#' + rank;
      rankBox.classList.toggle('is-first', rank === 1);
    }
    if (roster.length !== lastCount) {
      lastCount = roster.length;
      rankOf.textContent = '/ ' + roster.length;
    }
    if (lead) {
      if (lead.id !== lastLeadId || lead.name !== lastLeadName) {
        lastLeadId = lead.id;
        lastLeadName = lead.name;
        const mine = lead.id === view.localId;
        leadName.textContent = mine ? t('hud.leader.you') : lead.name;
        leadBox.classList.toggle('is-you', mine);
      }
      if (lead.kills !== lastLeadK) {
        lastLeadK = lead.kills;
        leadK.textContent = String(lead.kills);
      }
    }
    if (m.fragLimit !== lastLimit) {
      lastLimit = m.fragLimit;
      leadLab.textContent = m.fragLimit > 0 ? t('hud.fraglimit', m.fragLimit) : '';
    }
  }

  return { el, warm, perf, update, relabel, reset };
}

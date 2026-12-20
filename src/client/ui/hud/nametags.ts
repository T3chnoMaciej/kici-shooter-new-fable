/** Kici-Shooter 67 HUD - name tags: pooled, absolutely positioned elements moved with transform only. */
import type { HudFrame } from '../../contracts';
import { PF, type ClassId, type Vec3 } from '../../../shared/types';
import { CLASSES } from '../../../shared/defs';
import { PLAYER_CROUCH_HEIGHT, PLAYER_HEIGHT } from '../../../shared/constants';
import { TITLES } from '../../../shared/progression';
import { tr } from '../../i18n';
import { add, h, lightTone, type HudCtx } from './dom';

const POOL = 12;
const MAX_DIST = 35;
const FADE_FROM = 24;

interface Tag {
  el: HTMLElement;
  name: HTMLElement;
  lvl: HTMLElement;
  title: HTMLElement;
  hpFill: HTMLElement;
  id: number;
  on: boolean;
  seen: number;
  x: number;
  y: number;
  sc: number;
  op: number;
  mode: number;
  hp: number;
  hpCls: string;
  rName: string;
  rLevel: number;
  rTitle: string;
  rClass: ClassId | '';
  rev: number;
}

export interface NameTags {
  el: HTMLElement;
  update(frame: HudFrame): void;
  reset(): void;
}

export function createNameTags(ctx: HudCtx): NameTags {
  const el = h('div', 'kh-tags');
  const tags: Tag[] = [];
  const byId = new Map<number, Tag>();
  for (let i = 0; i < POOL; i++) {
    const tag = h('div', 'kh-tag');
    tag.style.display = 'none';
    const mark = h('i', 'kh-tag-mark');
    const top = h('div', 'kh-tag-top');
    const lvl = h('span', 'kh-tag-lvl');
    const name = h('span', 'kh-tag-name');
    add(top, lvl, name);
    const title = h('div', 'kh-tag-title');
    const hp = h('div', 'kh-tag-hp');
    const hpFill = h('i');
    hp.appendChild(hpFill);
    add(tag, mark, top, title, hp);
    el.appendChild(tag);
    tags.push({ el: tag, name, lvl, title, hpFill, id: -1, on: false, seen: -1, x: -1e9, y: -1e9, sc: -1, op: -1, mode: -1, hp: -1, hpCls: '', rName: '', rLevel: -1, rTitle: '?', rClass: '', rev: -1 });
  }

  const tmp: Vec3 = { x: 0, y: 0, z: 0 };
  let frameNo = 0;

  function acquire(id: number): Tag | null {
    const own = byId.get(id);
    if (own) return own;
    for (let i = 0; i < tags.length; i++) {
      const tg = tags[i];
      if (tg.on || tg.seen === frameNo) continue;
      if (tg.id >= 0) byId.delete(tg.id);
      tg.id = id;
      byId.set(id, tg);
      tg.x = tg.y = -1e9;
      tg.sc = tg.op = tg.mode = tg.hp = tg.rLevel = tg.rev = -1;
      tg.rName = '';
      tg.rTitle = '?';
      tg.rClass = '';
      tg.hpCls = '';
      return tg;
    }
    return null;
  }

  function update(frame: HudFrame): void {
    frameNo++;
    const view = frame.view;
    const local = view.local;
    if (local) {
      const revealed = local.revealed;
      for (const p of view.players.values()) {
        if (p.isLocal || p.id === view.localId) continue;
        if (!(p.flags & PF.ALIVE) || p.flags & PF.BOXED) continue;
        const rev = revealed.length > 0 && revealed.indexOf(p.id) >= 0;
        const vis = frame.visibleIds.has(p.id);
        if (!vis && !rev) continue;
        const r = p.roster;
        const cls = CLASSES[r.classId];
        tmp.x = p.pos.x;
        tmp.y = p.pos.y + (p.flags & PF.CROUCH ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT) * cls.scale + 0.34;
        tmp.z = p.pos.z;
        const pr = frame.project(tmp);
        if (!pr) continue;
        if (pr.dist > MAX_DIST && !rev) continue;
        const tag = acquire(p.id);
        if (!tag) continue;
        tag.seen = frameNo;

        if (r.name !== tag.rName) {
          tag.rName = r.name;
          tag.name.textContent = r.name;
        }
        if (r.classId !== tag.rClass) {
          tag.rClass = r.classId;
          tag.name.style.color = lightTone(cls.colors.outfit, 0.72);
        }
        if (r.level !== tag.rLevel) {
          tag.rLevel = r.level;
          tag.lvl.textContent = String(r.level);
        }
        if (r.cosmetics.title !== tag.rTitle || tag.rev !== ctx.langRev) {
          tag.rTitle = r.cosmetics.title;
          tag.rev = ctx.langRev;
          const tl = TITLES[r.cosmetics.title];
          tag.title.textContent = tl ? tr(tl) : '';
        }
        const mode = (rev ? 2 : 0) + (vis ? 1 : 0);
        if (mode !== tag.mode) {
          tag.mode = mode;
          tag.el.className = 'kh-tag' + (rev ? ' is-rev' : '') + (vis ? '' : ' is-wall');
        }
        let frac = Math.round((p.hp / cls.hp) * 20);
        frac = frac < 0 ? 0 : frac > 20 ? 20 : frac;
        if (frac !== tag.hp) {
          tag.hp = frac;
          tag.hpFill.style.transform = `scaleX(${frac / 20})`;
          const hc = frac > 10 ? '' : frac > 5 ? 'is-mid' : 'is-low';
          if (hc !== tag.hpCls) {
            tag.hpCls = hc;
            tag.hpFill.className = hc;
          }
        }
        const x = Math.round(pr.x);
        const y = Math.round(pr.y);
        let sc = 1.12 - pr.dist / 45;
        sc = Math.round((sc < 0.62 ? 0.62 : sc > 1 ? 1 : sc) * 20) / 20;
        if (x !== tag.x || y !== tag.y || sc !== tag.sc) {
          tag.x = x;
          tag.y = y;
          tag.sc = sc;
          tag.el.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-100%) scale(${sc})`;
        }
        let op = 1;
        if (!vis) op = 0.85;
        else if (!rev && pr.dist > FADE_FROM) op = Math.round((1 - (pr.dist - FADE_FROM) / (MAX_DIST - FADE_FROM)) * 10) / 10;
        if (op !== tag.op) {
          tag.op = op;
          tag.el.style.opacity = String(op);
        }
        if (!tag.on) {
          tag.on = true;
          tag.el.style.display = '';
        }
      }
    }
    for (let i = 0; i < tags.length; i++) {
      const tg = tags[i];
      if (tg.on && tg.seen !== frameNo) {
        tg.on = false;
        tg.el.style.display = 'none';
      }
    }
  }

  function reset(): void {
    for (const tg of tags) {
      tg.on = false;
      tg.id = -1;
      tg.el.style.display = 'none';
    }
    byId.clear();
  }

  return { el, update, reset };
}

/** Kici-Shooter 67 - online: connect to a server, then the lobby (room list, quick play, create room). */
import { FRAG_LIMIT, MATCH_SECONDS, MAX_PLAYERS } from '../../../shared/constants';
import { MAPS, MAP_IDS } from '../../../shared/maps/index';
import type { BotLevel, RoomInfo, RoomOptions } from '../../../shared/types';
import type { IGameClient, ILobby } from '../../contracts';
import { registerStrings, t, tr } from '../../i18n';
import { GLOBE, LOCK_SMALL, PAW, REFRESH, add, btn, classHead, clamp, clear, h, pageFrame, sadCat, slider, svg, toggle, type Screen, type ScreenCtx } from './common';
import { BOT_LEVELS, pawLoader, plural, select, statePanel } from './play';

registerStrings({
  'o.title': { pl: 'Online', en: 'Online' },
  'o.narr': { pl: 'W internecie mieszkają inne koty. Niektóre umieją strzelać.', en: 'Other cats live on the internet. Some of them can shoot.' },
  'o.where': { pl: 'Dokąd idziemy?', en: 'Where are we going?' },
  'o.where.sub': { pl: 'Serwer to taki duży karton. W środku siedzą koty.', en: 'A server is a big cardboard box. There are cats inside.' },
  'o.addr': { pl: 'Adres serwera', en: 'Server address' },
  'o.connect': { pl: 'Połącz', en: 'Connect' },
  'o.host': { pl: 'Hostuj grę w sieci LAN', en: 'Host a LAN game' },
  'o.host.wait': { pl: 'Rozkładam karton...', en: 'Unfolding the box...' },
  'o.host.fail': { pl: 'Nie udało się postawić serwera.', en: 'Could not start the server.' },
  'o.lan': { pl: 'Twoja gra w sieci LAN: {0}. Podaj ten adres znajomym.', en: 'Your LAN game: {0}. Give this address to your friends.' },
  'o.tip.title': { pl: 'Grasz z kanapy obok?', en: 'Playing from the next couch?' },
  'o.tip': { pl: 'Wpisz adres, który pokazuje gospodarz. Port to zawsze 6767. Oczywiście.', en: 'Type the address shown by the host. The port is always 6767. Obviously.' },
  'o.knock': { pl: 'Puk, puk...', en: 'Knock, knock...' },
  'o.knock.sub': { pl: 'Kotek puka do kartonu {0}.', en: 'The kitty knocks on the box at {0}.' },
  'o.err.title': { pl: 'Kotek jest smutny.', en: 'The kitty is sad.' },
  'o.err.connect': { pl: 'Nikt nie otwiera. Sprawdź adres i czy serwer działa.', en: 'Nobody answers. Check the address and whether the server is running.' },
  'o.err.join': { pl: 'Nie udało się wejść do pokoju.', en: 'Could not join the room.' },
  'o.err.full': { pl: 'Ten pokój jest pełny. Koty siedzą już jeden na drugim.', en: 'This room is full. The cats are already sitting on each other.' },
  'o.err.gone': { pl: 'Tego pokoju już nie ma. Ktoś go zamknął.', en: 'That room is gone. Somebody closed it.' },
  'o.err.version': { pl: 'Serwer czyta inne wydanie tej książeczki. Zaktualizuj grę.', en: 'The server reads a different edition of this book. Update the game.' },
  'o.err.lost': { pl: 'Połączenie uciekło jak kot o 3:00 w nocy.', en: 'The connection ran off like a cat at 3 AM.' },
  'o.rooms': { pl: 'Pokoje', en: 'Rooms' },
  'o.refresh': { pl: 'Odśwież', en: 'Refresh' },
  'o.empty': { pl: 'Pusto.', en: 'Empty.' },
  'o.empty.sub': { pl: 'Nie ma żadnego pokoju. Ktoś musi być pierwszy. Może ty?', en: 'There are no rooms. Somebody has to go first. Maybe you?' },
  'o.full': { pl: 'pełny', en: 'full' },
  'o.phase.warmup': { pl: 'rozgrzewka', en: 'warm-up' },
  'o.phase.live': { pl: 'mecz trwa', en: 'match live' },
  'o.phase.end': { pl: 'koniec', en: 'finished' },
  'o.phase.vote': { pl: 'głosowanie', en: 'map vote' },
  'o.quick': { pl: 'Szybka gra', en: 'Quick play' },
  'o.quick.sub': { pl: 'wrzuć mnie gdziekolwiek', en: 'drop me anywhere' },
  'o.create': { pl: 'Stwórz pokój', en: 'Create a room' },
  'o.f.name': { pl: 'Nazwa', en: 'Name' },
  'o.f.map': { pl: 'Mapa', en: 'Map' },
  'o.f.max': { pl: 'Maks. kotów', en: 'Max cats' },
  'o.f.bots': { pl: 'Dopełnij botami do', en: 'Fill with bots up to' },
  'o.f.level': { pl: 'Poziom botów', en: 'Bot level' },
  'o.f.private': { pl: 'Prywatny (kłódka)', en: 'Private (padlock)' },
  'o.f.random': { pl: 'Losowa', en: 'Random' },
  'o.f.nobots': { pl: 'bez', en: 'none' },
  'o.room.default': { pl: 'karton', en: 'box' },
});

function defaultUrl(lastServer: string): string {
  if (lastServer) return lastServer;
  if (location.protocol === 'http:' || location.protocol === 'https:') return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  return 'ws://localhost:6767/ws';
}

function normalizeUrl(raw: string): string {
  let url = raw.trim().replace(/^http/i, 'ws');
  if (!/^wss?:\/\//i.test(url)) url = 'ws://' + url;
  try {
    const u = new URL(url);
    if (u.pathname === '/' || u.pathname === '') u.pathname = '/ws';
    return u.toString();
  } catch {
    return url;
  }
}

function errText(err: unknown, kind: 'connect' | 'join'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const low = raw.toLowerCase();
  if (/full|pełn/.test(low)) return t('o.err.full');
  if (/not.?found|no such|unknown room|nie istnieje/.test(low)) return t('o.err.gone');
  if (/version|protocol|wersj/.test(low)) return t('o.err.version');
  if (kind === 'join' && /clos|disconn|lost|rozłącz/.test(low)) return t('o.err.lost');
  const base = t(kind === 'connect' ? 'o.err.connect' : 'o.err.join');
  return raw && raw.length < 90 && kind === 'join' ? `${base} (${raw})` : base;
}

export function onlineScreen(ctx: ScreenCtx): Screen {
  const { deps } = ctx;
  const mem = ctx.mem as { form?: RoomOptions };
  const frame = pageFrame(ctx, { title: t('o.title'), backLabel: t('c.back'), narrator: t('o.narr'), color: 'var(--blue)', cls: 'ksm-online' });
  const body = frame.body;
  const narr = frame.head.querySelector('.ksm-page-narr');

  let lobby: ILobby | null = null;
  let handedOff = false;
  let disposed = false;
  let timer = 0;
  let lanAddr = '';
  let lastUrl = defaultUrl(ctx.profile().lastServer);

  const stopTimer = (): void => {
    window.clearInterval(timer);
    timer = 0;
  };

  const doConnect = (raw: string): void => {
    const url = normalizeUrl(raw);
    lastUrl = url;
    stopTimer();
    clear(body);
    body.append(statePanel(classHead('zmyk', 'wow'), t('o.knock'), t('o.knock.sub', url), pawLoader()));
    deps.connect(url).then(
      (l) => {
        if (disposed) {
          l.close();
          return;
        }
        lobby = l;
        const p = ctx.profile();
        p.lastServer = url;
        deps.saveProfile(p);
        viewLobby(l);
      },
      (err: unknown) => {
        if (disposed) return;
        deps.audio.play('ui_error');
        viewConnect(errText(err, 'connect'));
      },
    );
  };

  const viewConnect = (err = ''): void => {
    stopTimer();
    clear(body);
    if (narr) narr.textContent = t('o.narr');
    const input = h('input', { class: 'ksm-input', attrs: { type: 'text', spellcheck: 'false', autocomplete: 'off', placeholder: 'ws://192.168.0.67:6767/ws', 'aria-label': t('o.addr') } });
    input.value = lastUrl;
    const go = (): void => {
      if (input.value.trim()) doConnect(input.value);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') go();
    });
    const lanInfo = h('p', { class: 'ksm-lan ksm-book' });
    const host = (): void => {
      if (!deps.hostLan) return;
      lanInfo.textContent = t('o.host.wait');
      deps.hostLan().then(
        (url) => {
          if (disposed) return;
          lanAddr = url.replace(/^wss?:\/\//, '').replace(/\/ws\/?$/, '');
          doConnect(url);
        },
        () => {
          if (disposed) return;
          lanInfo.textContent = t('o.host.fail');
          deps.audio.play('ui_error');
        },
      );
    };
    const connectBtn = btn(t('o.connect'), { color: 'var(--green)', onClick: go });
    connectBtn.dataset.act = 'connect';
    const card = h(
      'div',
      { class: 'ksm-card ksm-connect' },
      h('div', { class: 'ksm-connect-head' }, svg(GLOBE, 'ksm-connect-globe'), h('div', null, h('h2', { text: t('o.where') }), h('p', { class: 'ksm-book', text: t('o.where.sub') }))),
      h('span', { class: 'ksm-label', text: t('o.addr') }),
      h('div', { class: 'ksm-connect-row' }, input, connectBtn),
      deps.isDesktop && deps.hostLan ? h('div', { class: 'ksm-connect-row' }, btn(t('o.host'), { color: 'var(--yellow)', cls: 'ksm-btn-sm', onClick: host }), lanInfo) : null,
    );
    const side = err
      ? statePanel(sadCat(), t('o.err.title'), err, btn(t('c.retry'), { color: 'var(--yellow)', cls: 'ksm-btn-sm', icon: svg(REFRESH, 'ksm-ico'), onClick: go }))
      : statePanel(classHead('wasik', 'cool'), t('o.tip.title'), t('o.tip'));
    add(body, card, side);
  };

  const viewLobby = (l: ILobby): void => {
    clear(body);
    if (narr && l.motd) narr.textContent = l.motd;
    const list = h('div', { class: 'ksm-rooms-list ksm-scroll' });
    const count = h('span', { class: 'ksm-rooms-count', text: '0' });
    let shown = '';

    const setBusy = (v: boolean): void => {
      body.classList.toggle('is-busy', v);
    };
    const join = (fn: () => Promise<IGameClient>): void => {
      if (body.classList.contains('is-busy')) return;
      setBusy(true);
      fn().then(
        (client) => {
          if (disposed) {
            client.close();
            return;
          }
          handedOff = true;
          stopTimer();
          deps.startOnline(client);
        },
        (err: unknown) => {
          if (disposed) return;
          setBusy(false);
          deps.audio.play('ui_error');
          ctx.toast(errText(err, 'join'), 'error');
          refresh();
        },
      );
    };

    const paint = (rooms: RoomInfo[]): void => {
      const sig = JSON.stringify(rooms);
      if (sig === shown) return;
      shown = sig;
      clear(list);
      count.textContent = String(rooms.length);
      if (!rooms.length) {
        list.append(statePanel(classHead('babel', 'wow'), t('o.empty'), t('o.empty.sub')));
        return;
      }
      for (const r of rooms) {
        const full = r.players >= r.maxPlayers;
        const map = MAPS[r.mapId];
        const row = h(
          'button',
          { class: 'ksm-room' + (full ? ' is-full' : ''), attrs: { type: 'button' } },
          h('span', { class: 'ksm-room-ico' + (r.private ? ' is-private' : '') }, svg(r.private ? LOCK_SMALL : PAW)),
          h('span', { class: 'ksm-room-name', text: r.name }),
          h('span', { class: 'ksm-room-map', text: map ? tr(map.name) : r.mapId }),
          h('span', { class: 'ksm-room-count', text: `${r.players}/${r.maxPlayers}` }),
          h('span', { class: 'ksm-room-bots', text: r.bots ? '+ ' + plural(r.bots, 'p.bots') : '' }),
          h('span', { class: 'ksm-room-phase ksm-phase-' + r.phase, text: full ? t('o.full') : t('o.phase.' + r.phase) }),
        );
        row.addEventListener('click', () => {
          if (full) {
            ctx.toast(t('o.err.full'), 'error');
            return;
          }
          join(() => l.joinRoom(r.id));
        });
        list.append(row);
      }
    };
    const refresh = (): void => {
      l.listRooms().then(
        (rooms) => {
          if (!disposed && lobby === l) paint(rooms);
        },
        () => {
          if (disposed || lobby !== l) return;
          lobby = null;
          l.close();
          deps.audio.play('ui_error');
          viewConnect(t('o.err.lost'));
        },
      );
    };

    const rooms = h(
      'div',
      { class: 'ksm-card ksm-rooms' },
      h('div', { class: 'ksm-rooms-head' }, h('h2', { text: t('o.rooms') }), count, btn(t('o.refresh'), { cls: 'ksm-btn-sm', color: 'var(--paper)', icon: svg(REFRESH, 'ksm-ico'), onClick: refresh })),
      lanAddr ? h('p', { class: 'ksm-lan ksm-lan-banner ksm-book', text: t('o.lan', lanAddr) }) : null,
      list,
    );

    // --- quick play + create room ---------------------------------------------
    const o: RoomOptions = (mem.form ??= {
      name: `${ctx.profile().name}: ${t('o.room.default')}`,
      mapId: '',
      maxPlayers: 8,
      fillBots: 6,
      botLevel: 'dachowiec',
      private: false,
      matchS: MATCH_SECONDS,
      fragLimit: FRAG_LIMIT,
    });
    const name = h('input', { class: 'ksm-input', attrs: { type: 'text', maxlength: '28', spellcheck: 'false', autocomplete: 'off', 'aria-label': t('o.f.name') } });
    name.value = o.name;
    name.addEventListener('input', () => {
      o.name = name.value;
    });
    const row = (label: string, ctl: HTMLElement): HTMLElement => h('div', { class: 'ksm-form-row' }, h('span', { class: 'ksm-label', text: label }), ctl);
    const quick = btn(t('o.quick'), { color: 'var(--red)', cls: 'ksm-btn-big ksm-quick', onClick: () => join(() => l.quickPlay()) });
    quick.append(h('span', { class: 'ksm-quick-sub', text: t('o.quick.sub') }));
    const form = h(
      'div',
      { class: 'ksm-card ksm-form' },
      h('h2', { text: t('o.create') }),
      row(t('o.f.name'), name),
      row(
        t('o.f.map'),
        select([{ value: '', label: t('o.f.random') }, ...MAP_IDS.map((id) => ({ value: id, label: tr(MAPS[id].name) }))], o.mapId, t('o.f.map'), (v) => {
          o.mapId = v;
        }),
      ),
      row(
        t('o.f.max'),
        slider({
          min: 2,
          max: MAX_PLAYERS,
          step: 1,
          value: o.maxPlayers,
          label: t('o.f.max'),
          fmt: (v) => String(v),
          onInput: (v) => {
            o.maxPlayers = v;
          },
        }),
      ),
      row(
        t('o.f.bots'),
        slider({
          min: 0,
          max: MAX_PLAYERS,
          step: 1,
          value: o.fillBots,
          label: t('o.f.bots'),
          fmt: (v) => (v < 2 ? t('o.f.nobots') : String(v)),
          onInput: (v) => {
            o.fillBots = v < 2 ? 0 : v;
          },
        }),
      ),
      row(
        t('o.f.level'),
        select<BotLevel>(
          BOT_LEVELS.map((lv) => ({ value: lv, label: `${t('p.lvl.' + lv)} (${t(`p.lvl.${lv}.h`)})` })),
          o.botLevel,
          t('o.f.level'),
          (v) => {
            o.botLevel = v;
          },
        ),
      ),
      row(
        t('o.f.private'),
        toggle(o.private, t('o.f.private'), (v) => {
          o.private = v;
        }),
      ),
      btn(t('o.create'), {
        color: 'var(--green)',
        cls: 'ksm-form-go',
        onClick: () => {
          const opts: RoomOptions = { ...o, name: o.name.trim().slice(0, 28) || t('o.room.default'), fillBots: clamp(o.fillBots, 0, o.maxPlayers) };
          join(() => l.createRoom(opts));
        },
      }),
    );

    add(body, rooms, h('div', { class: 'ksm-lobby-side' }, quick, form));
    refresh();
    timer = window.setInterval(refresh, 3000);
  };

  viewConnect();

  return {
    el: frame.el,
    dispose() {
      disposed = true;
      stopTimer();
      if (lobby && !handedOff) lobby.close();
      lobby = null;
    },
  };
}

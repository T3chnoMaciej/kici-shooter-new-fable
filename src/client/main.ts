/**
 * Kici-Shooter 67 - application entry: boots engine, audio, menus, HUD and the game loop.
 */
import './ui/fonts';
import './app.css';
import { MAP_IDS } from '../shared/maps';
import { CLASS_IDS } from '../shared/defs';
import { FRAG_LIMIT, MATCH_SECONDS, MAX_PLAYERS } from '../shared/constants';
import { kitsOf } from '../shared/gunsmith';
import { levelFromXp } from '../shared/progression';
import { forceXmas } from '../shared/xmas';
import type { ClassId, JoinInfo, LeaderboardEntry, RoomOptions } from '../shared/types';
import { createAudio } from './audio/audio';
import type { IGameClient, ILobby, OfflineSetup } from './contracts';
import { Engine } from './engine';
import { Game } from './game';
import { Pad } from './gamepad';
import { registerStrings, setLang, t } from './i18n';
import { Input } from './input';
import { httpBase, loadToken, syncProfile } from './net/auth';
import { createProfileSync } from './net/profile-sync';
import { connectOnline, createOfflineClient } from './net/game-client';
import { defaultServerUrl, isTouch } from './platform';
import { MenuBackdrop, mountCatPreview } from './preview';
import { keepAwake } from './wake-lock';
import { loadProfile, loadSettings, saveProfile, saveSettings, type Profile, type Settings } from './store';
import { createTouch } from './touch';
import { createHud } from './ui/hud';
import { createMenus } from './ui/menus';
import { mountOrientationGate } from './ui/orientation';

interface DesktopBridge {
  isDesktop: boolean;
  platform?: string;
  hostLan(): Promise<{ url: string; addresses: string[]; port: number }>;
  stopLan?(): Promise<void>;
  quit(): void;
  toggleFullscreen?(): void;
}

registerStrings({
  'app.disconnected': { pl: 'Połączenie z serwerem zostało przerwane. Kotek jest smutny.', en: 'Connection to the server was lost. Kitty is sad.' },
  'app.connectFail': { pl: 'Nie udało się połączyć z serwerem.', en: 'Could not connect to the server.' },
  'app.pad.on': { pl: 'Kontroler podłączony. Kotek ma teraz dwie gałki.', en: 'Controller connected. Kitty has two sticks now.' },
  'app.pad.off': { pl: 'Kontroler zniknął. Kotek sprawdza pod kanapą.', en: 'The controller is gone. Kitty looks under the sofa.' },
  'app.webgl': { pl: 'Ta przeglądarka nie obsługuje WebGL. Kotek nie może rysować.', en: 'This browser does not support WebGL. Kitty cannot draw.' },
});

function boot(): void {
  const params = new URLSearchParams(location.search);
  let settings: Settings = loadSettings();
  let profile: Profile = loadProfile();
  if (params.get('lang') === 'pl' || params.get('lang') === 'en') settings.lang = params.get('lang') as 'pl' | 'en';
  if (params.has('xmas')) forceXmas(params.get('xmas') !== '0');
  setLang(settings.lang);
  document.documentElement.lang = settings.lang;

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const bootEl = document.getElementById('boot');
  let engine: Engine;
  try {
    engine = new Engine(canvas);
  } catch (err) {
    console.error(err);
    if (bootEl) bootEl.querySelector('.boot-sub')!.textContent = t('app.webgl');
    return;
  }
  if (params.get('q') === 'low' || params.get('q') === 'medium' || params.get('q') === 'high') settings.quality = params.get('q') as 'low' | 'medium' | 'high';
  engine.applySettings(settings);

  const audio = createAudio();
  const applyVolumes = (): void => audio.setVolumes({ master: settings.master, sfx: settings.sfx, music: settings.music, voice: settings.voice });
  applyVolumes();

  const input = new Input(canvas, settings);
  const backdrop = new MenuBackdrop(engine);
  const desktop = (window as unknown as { kiciDesktop?: DesktopBridge }).kiciDesktop;

  let audioUnlocked = false;
  let inMenu = true;
  input.onGesture = () => {
    if (audioUnlocked) {
      audio.unlock(); // iOS suspends audio on calls / app switches, and a gamepad button may not count: any tap brings it back
      return;
    }
    audioUnlocked = true;
    audio.unlock();
    if (inMenu) audio.music('menu');
  };

  const joinInfo = (): JoinInfo => ({
    name: profile.name,
    profileId: profile.profileId,
    classId: profile.classId,
    cosmetics: profile.cosmetics,
    level: levelFromXp(profile.xp).level,
    kits: kitsOf(profile),
  });

  // eslint-disable-next-line prefer-const
  let game: Game;

  const showMenu = (reason: string): void => {
    inMenu = true;
    if (!backdrop.active) backdrop.build();
    menus.showMain();
    if (audioUnlocked) audio.music('menu');
    if (reason) menus.showError(reason === 'disconnected' ? t('app.disconnected') : reason);
  };

  const beginMatch = async (client: IGameClient): Promise<void> => {
    inMenu = false;
    backdrop.dispose();
    const map = client.view.map;
    audio.play('ui_page');
    const ready = new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        game.start(client);
        client.setKits(kitsOf(profile)); // the account may have answered after the lobby said hello
        resolve();
      });
    });
    await menus.showLoading(map, ready, params.has('autostart') ? 0 : 2400);
    menus.hide();
  };

  const startOffline = (setup: OfflineSetup): void => {
    const opts: RoomOptions = {
      name: 'Offline',
      mapId: setup.mapId && MAP_IDS.includes(setup.mapId) ? setup.mapId : MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)],
      maxPlayers: MAX_PLAYERS,
      fillBots: Math.max(2, Math.min(MAX_PLAYERS, setup.bots)),
      botLevel: setup.botLevel,
      private: true,
      matchS: setup.matchS || MATCH_SECONDS,
      fragLimit: setup.fragLimit || FRAG_LIMIT,
    };
    const client = createOfflineClient(joinInfo(), opts);
    void beginMatch(client);
  };

  // --- account progress: the account server keeps the profile, this device keeps a working copy ----
  const accountBase = httpBase(defaultServerUrl());
  let pushTimer = 0;
  const sync = createProfileSync({
    session: () => loadToken(accountBase),
    request: (token, p) => syncProfile(accountBase, token, p),
    profile: () => profile,
    changed: () => {
      saveProfile(profile);
      game?.client?.setKits(kitsOf(profile)); // gun levels from another device
      window.dispatchEvent(new Event('kici-profile'));
    },
  });
  const pushProfile = (): void => {
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => void sync(), 1500);
  };
  window.addEventListener('kici-auth', () => void sync());
  // back from the background: another device may have played in the meantime
  document.addEventListener('visibilitychange', () => document.hidden || void sync());
  void sync();

  const menus = createMenus(document.getElementById('menu-root')!, {
    audio,
    getProfile: () => profile,
    getSettings: () => settings,
    saveProfile: (p) => {
      profile = p;
      saveProfile(p);
      pushProfile();
    },
    saveSettings: (s) => {
      settings = s;
      saveSettings(s);
    },
    onSettingsChanged: (s) => {
      settings = s;
      setLang(s.lang);
      document.documentElement.lang = s.lang;
      engine.applySettings(s);
      input.setSettings(s);
      applyVolumes();
      game.applySettings(s);
    },
    startOffline,
    connect: (url: string, token?: string): Promise<ILobby> => connectOnline(url, joinInfo(), token),
    startOnline: (client) => void beginMatch(client),
    fetchLeaderboard: async (serverUrl: string): Promise<LeaderboardEntry[]> => {
      const base = (serverUrl || defaultServerUrl()).replace(/^ws/, 'http').replace(/\/ws\/?$/, '').replace(/\/$/, '');
      const res = await fetch(base + '/api/leaderboard');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as LeaderboardEntry[] | { entries: LeaderboardEntry[] };
      return Array.isArray(data) ? data : data.entries;
    },
    mountCatPreview,
    isDesktop: !!desktop?.isDesktop,
    hostLan: desktop ? async () => (await desktop.hostLan()).url : undefined,
    quitApp: desktop ? () => desktop.quit() : undefined,
  });

  const hud = createHud(document.getElementById('hud-root')!, {
    audio,
    getProfile: () => profile,
    getSettings: () => settings,
    sendChat: (text) => game.client?.chat(text),
    vote: (idx) => game.client?.vote(idx),
    resume: () => game.setPaused(false),
    pause: () => game.setPaused(true),
    openSettings: () => game.openSettings(),
    openCats: () => game.openCats(),
    quitToMenu: () => {
      game.stop();
      showMenu('');
    },
    emote: (id) => game.emote(id),
  });
  hud.hide();

  const touch = isTouch ? createTouch(document.querySelector<HTMLElement>('#hud-root .kh')!, { input, openChat: () => hud.openChat(), wheel: () => profile.wheel, aimStick: () => settings.aimStick }) : null;

  const pad = new Pad({
    input,
    settings: () => settings,
    ui: () => !game.running || menus.visible || game.paused || game.ceremony,
    chat: () => hud.capturesInput,
    closeChat: () => hud.closeChat(),
    takeOver: () => touch?.release(),
    alive: () => !!game.client?.view.local?.alive,
    // out of a menu page, out of the pause; over the result page and the vote it opens the pause card
    back: () => {
      if (menus.visible) menus.back();
      else if (game.running) game.setPaused(!game.paused);
    },
    wheel: (x, y) => hud.aimEmoteWheel(x, y),
    assist: (dt) => game.assist(dt),
    hover: () => audio.play('ui_hover', { volume: 0.5 }),
    connected: () => menus.notify(t('app.pad.on')),
    lost: () => {
      menus.notify(t('app.pad.off'));
      game.interrupt();
    },
  });

  game = new Game({
    engine,
    audio,
    hud,
    menus,
    input,
    touch,
    pad,
    getSettings: () => settings,
    getProfile: () => profile,
    saveProfile: (p) => {
      profile = p;
      saveProfile(p);
      pushProfile();
    },
    onExit: (reason) => showMenu(reason),
  });

  mountOrientationGate((portrait) => portrait && game.interrupt());

  // --- main loop -------------------------------------------------------------
  let last = performance.now();
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
    last = now;
    engine.tick(dt);
    pad.update(dt);
    keepAwake(isTouch && game.running);
    audio.update(dt);
    if (game.running) game.frame(dt);
    else {
      backdrop.update(dt);
      engine.render(null);
    }
  };

  window.addEventListener('beforeunload', () => game.stop());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F11' && desktop?.toggleFullscreen) {
      e.preventDefault();
      desktop.toggleFullscreen();
    }
  });

  // Debug / automation hooks (used by the headless tests; harmless in production).
  (window as unknown as { __kici: unknown }).__kici = {
    get game() {
      return game;
    },
    engine,
    input,
    pad,
    audio,
    menus,
    hud,
    get profile() {
      return profile;
    },
    get settings() {
      return settings;
    },
    startOffline,
  };

  if (params.has('autostart')) {
    const cls = params.get('class');
    if (cls && (CLASS_IDS as string[]).includes(cls)) profile.classId = cls as ClassId;
    if (params.get('tp') === '1') settings.thirdPerson = true;
    startOffline({
      mapId: params.get('map') ?? '',
      bots: Number(params.get('bots') ?? 8),
      botLevel: (params.get('level') as OfflineSetup['botLevel']) ?? 'dachowiec',
      matchS: Number(params.get('time') ?? MATCH_SECONDS),
      fragLimit: Number(params.get('frags') ?? FRAG_LIMIT),
    });
  } else if (params.has('autojoin')) {
    // automation: connect to a server (default: same origin) and quick-play
    const cls = params.get('class');
    if (cls && (CLASS_IDS as string[]).includes(cls)) profile.classId = cls as ClassId;
    const url = params.get('autojoin') || defaultServerUrl();
    connectOnline(url, joinInfo(), loadToken(httpBase(url))?.token)
      .then((lobby) => lobby.quickPlay())
      .then((client) => beginMatch(client))
      .catch((err: unknown) => showMenu(err instanceof Error ? err.message : t('app.connectFail')));
  } else {
    showMenu('');
  }
  requestAnimationFrame(loop);
  bootEl?.classList.add('hide');
  window.setTimeout(() => bootEl?.remove(), 600);
  (window as unknown as { __ready: boolean }).__ready = true;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

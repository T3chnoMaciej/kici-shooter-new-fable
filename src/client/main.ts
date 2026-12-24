/**
 * Kici-Shooter 67 - application entry: boots engine, audio, menus, HUD and the game loop.
 */
import './ui/fonts';
import './app.css';
import { MAP_IDS } from '../shared/maps';
import { CLASS_IDS } from '../shared/defs';
import { FRAG_LIMIT, MATCH_SECONDS, MAX_PLAYERS } from '../shared/constants';
import { levelFromXp } from '../shared/progression';
import type { ClassId, JoinInfo, LeaderboardEntry, RoomOptions } from '../shared/types';
import { createAudio } from './audio/audio';
import type { IGameClient, ILobby, OfflineSetup } from './contracts';
import { Engine } from './engine';
import { Game } from './game';
import { registerStrings, setLang, t } from './i18n';
import { Input } from './input';
import { httpBase, loadToken, syncProfile } from './net/auth';
import { connectOnline, createOfflineClient } from './net/game-client';
import { defaultServerUrl, isTouch } from './platform';
import { MenuBackdrop, mountCatPreview } from './preview';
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
  'app.webgl': { pl: 'Ta przeglądarka nie obsługuje WebGL. Kotek nie może rysować.', en: 'This browser does not support WebGL. Kitty cannot draw.' },
});

function boot(): void {
  const params = new URLSearchParams(location.search);
  let settings: Settings = loadSettings();
  let profile: Profile = loadProfile();
  if (params.get('lang') === 'pl' || params.get('lang') === 'en') settings.lang = params.get('lang') as 'pl' | 'en';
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
      if (isTouch) audio.unlock(); // iOS suspends audio on calls / app switches: any tap brings it back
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
  const pushProfile = (): void => {
    const sess = loadToken(accountBase);
    if (!sess) return;
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => void syncProfile(accountBase, sess.token, profile), 1500);
  };
  const pullProfile = async (): Promise<void> => {
    const sess = loadToken(accountBase);
    if (!sess) return;
    const r = await syncProfile(accountBase, sess.token);
    if (!r) return;
    const remote = r.profile as Partial<Profile> | null;
    // ponytail: whole copy with more xp wins (offline progress beats an older server copy), no per-field merge
    if (remote && typeof remote.xp === 'number' && remote.xp >= profile.xp) {
      profile = { ...profile, ...remote, stats: { ...profile.stats, ...(remote.stats ?? {}) }, cosmetics: { ...profile.cosmetics, ...(remote.cosmetics ?? {}) } };
    }
    profile.name = r.name; // the account owns the nick
    saveProfile(profile);
    pushProfile();
    window.dispatchEvent(new Event('kici-profile'));
  };
  window.addEventListener('kici-auth', () => void pullProfile());
  void pullProfile();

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
    openSettings: () => game.openSettings(),
    openCats: () => game.openCats(),
    quitToMenu: () => {
      game.stop();
      showMenu('');
    },
    emote: (id) => game.emote(id),
  });
  hud.hide();

  const touch = isTouch ? createTouch(document.querySelector<HTMLElement>('#hud-root .kh')!, { input, openChat: () => hud.openChat(), wheel: () => profile.wheel }) : null;

  game = new Game({
    engine,
    audio,
    hud,
    menus,
    input,
    touch,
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

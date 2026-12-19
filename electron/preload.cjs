'use strict';
/**
 * Kici-Shooter 67 - desktop preload (sandboxed, context-isolated).
 * Exposes the tiny `window.kiciDesktop` bridge the client entry looks for. Nothing else leaks into the page.
 */
const { contextBridge, ipcRenderer } = require('electron');

/** ipcRenderer.invoke wraps main-process errors in "Error invoking remote method ..."; keep only the real message. */
function invoke(channel) {
  return ipcRenderer.invoke(channel).catch((err) => {
    const raw = err && err.message ? String(err.message) : String(err);
    throw new Error(raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, ''));
  });
}

contextBridge.exposeInMainWorld('kiciDesktop', {
  isDesktop: true,
  platform: process.platform,
  /** Starts (or returns) the embedded LAN server: { url: 'ws://127.0.0.1:<port>/ws', addresses: string[], port }. */
  hostLan: () => invoke('kici:host-lan'),
  stopLan: () => invoke('kici:stop-lan'),
  quit: () => {
    ipcRenderer.send('kici:quit');
  },
  toggleFullscreen: () => {
    ipcRenderer.send('kici:toggle-fullscreen');
  },
});

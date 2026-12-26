/**
 * Kici-Shooter 67 - where are we running: touch phone / tablet, installed home-screen app, which game server.
 * `html.is-touch` switches the phone layout on in CSS; desktop browsers never get it.
 */
import { PUBLIC_SERVER_URL } from './net/auth';

const query = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

export const isIos: boolean = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

export const isAndroid: boolean = typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent);

/**
 * Finger-first device. ?touch=1 / ?touch=0 forces it (tests, odd hybrids). A phone stays a phone with a gamepad:
 * the DualSense touchpad counts as a mouse there, which may flip the media query.
 */
export const isTouch: boolean = query.has('touch')
  ? query.get('touch') !== '0'
  : (typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches) || ((isIos || isAndroid) && navigator.maxTouchPoints > 1);

/** Started from the home screen (no browser chrome). */
export const isStandalone: boolean =
  typeof window !== 'undefined' && ((navigator as unknown as { standalone?: boolean }).standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches));

if (isTouch) document.documentElement.classList.add('is-touch');

/**
 * The game server of this page. Static hosting (Vercel) is built with VITE_KICI_SERVER because it has no
 * game server of its own; everywhere else the page host is the server.
 */
export function defaultServerUrl(): string {
  const fixed = import.meta.env.VITE_KICI_SERVER as string | undefined;
  if (fixed) return fixed;
  if (location.protocol === 'http:' || location.protocol === 'https:') return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  return PUBLIC_SERVER_URL; // file:// = the desktop app: no page host, so the public server
}

/** The remembered server, unless an https page could not reach it (ws:// LAN box remembered by the desktop app). */
export function rememberedServer(last: string): string {
  return last && !(location.protocol === 'https:' && /^(ws|http):/i.test(last)) ? last : '';
}

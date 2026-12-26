# Kici-Shooter 67 on the iPhone

The iPhone version is the same web client, installed as a full-screen home-screen app. Same engine,
same gameplay, same accounts, same rooms: phone players meet the desktop players on the same server.
No App Store, no Xcode, no Apple developer account. Target: iPhone 17 / iOS 26, landscape.

## Install (once)

1. Open the game's address in **Safari** on the phone.
2. Tap **...** at the bottom right, then **Share**.
3. Choose **Add to Home Screen**, keep **Open as Web App** on, tap **Add**.
4. Start the game from the kitty icon and turn the phone sideways.
5. Log in once inside the installed app: iOS keeps its storage apart from Safari. The account is the same.

Holding the phone upright in Safari shows the same recipe in the game. If the picture does not turn,
switch the rotation lock off in Control Centre. Updates need nothing: the app loads the newest
deployed version when it starts. There is no service worker, so it needs a network connection to start.

## How it works

- `src/client/platform.ts` detects a touch phone and puts `is-touch` on `<html>`. All phone CSS is scoped
  to `html.is-touch`, so desktop browsers and the desktop app keep their layout. `?touch=1` forces it.
- `src/client/ui/orientation.ts` is the "turn your phone" page. iOS ignores the orientation in the manifest,
  so the game asks politely.
- `public/manifest.webmanifest` and the `apple-*` meta tags in `index.html` make it a full-screen app;
  `--sat --sar --sab --sal` in `theme.css` are the Dynamic Island and home indicator margins.
- `npm run icons -- --web` redraws the home-screen icons in `public/`.

## Hosting

| Part | Where | Notes |
| --- | --- | --- |
| Client (static files) | Vercel, `vercel.json` | built with `VITE_KICI_SERVER=wss://kici-shooter-67.onrender.com/ws` |
| Game server, accounts, leaderboard | Render, `render.yaml` | also serves the client itself |

`VITE_KICI_SERVER` is baked in at build time because Vercel has no game server. A build without it talks
to the host that served the page, as before. Opening the Render address on the phone works just as well.
The free Render server falls asleep: the first login after a quiet hour can take about a minute.

Vercel deploys on every push when the project is linked to the repository, or by hand with `npx vercel --prod`.

## PS5 controller over Bluetooth

iOS and Android pair a DualSense like any Bluetooth device; Safari, home-screen apps and Chrome then expose it through
the Gamepad API with the standard layout. The browser shows a pad only after a button was pressed on the open page.

- **iOS gives the pad only to a page that was tapped.** WebKit sends pad input to the view that is the first responder, so:
  a finger tap on the page, then a button (not PS). iOS 26.0 may take the pad away again after circle; Safari 26.1 fixed it.
- **iOS starts watching controllers only when a page first asks while it is the active view.** A home-screen app that asks
  during launch may never get a pad, however often it is tapped (read from the WebKit sources, not documented by Apple).
  So on iOS nothing may touch `navigator.getGamepads` or `gamepadconnected` before the first tap: check `padsReady()`.
- Settings > Gamepad shows live what the browser hands over (`pady 0` = nothing yet, `API brak` = Lockdown Mode).
- `src/client/gamepad.ts` reads the pad once per frame and feeds the same `Input` as keyboard and touch.
- `src/client/pad-nav.ts` walks over whatever buttons are on the screen, so new screens need nothing special.
- `src/client/aim-assist.ts` is the thumbstick help (off in Settings > Gamepad). It never aims by itself.
- `src/client/wake-lock.ts` keeps the screen on: a phone does not count pad buttons as activity.
- Losing the pad (battery, Bluetooth) pauses the game and brings the thumb buttons back.
- Android treats the DualSense touchpad as a mouse, so `platform.ts` does not trust the pointer media query alone.

## Test

```bash
npm run build && npm start     # then http://<your-ip>:6767 on a phone in the same network
```

- On a computer: browser dev tools, device 874x402 with touch, or add `?touch=1` to the address.
- The build Vercel makes: `VITE_KICI_SERVER=wss://kici-shooter-67.onrender.com/ws npx vite build --outDir /tmp/kici-vercel`.
- `npm run e2e -- --scenario=phone` plays a phone match with a pretend DualSense.
- Check on a real iPhone: a real DualSense (menus, a match, rumble, switching the pad off), both rotations, login, sound after the first tap, a match against bots, a match online.

## Phone and computer on one account

`src/client/net/profile-sync.ts` reads the account copy before saving and adds only what was earned on this
device since the last common version, so playing on two devices adds up instead of overwriting.

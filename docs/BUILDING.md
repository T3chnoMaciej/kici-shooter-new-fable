# Kici-Shooter 67 - building, running, shipping

Requirements: Node.js 22 (18+ works for the server bundle), npm. Nothing else: no native modules.

```bash
npm install
```

## Development

```bash
npm run dev          # Vite client with hot reload: http://localhost:5173
npm run dev:server   # dedicated server with reload: ws://localhost:6767/ws (Vite proxies /ws and /api to it)
npm test             # vitest: physics, simulation, bots, maps, netcode
npm run typecheck
npm run e2e          # headless browser smoke test (needs a build and Playwright)
```

Offline play against bots needs only `npm run dev`. Start `dev:server` as well to test online play.

## Production: web client + dedicated server

```bash
npm run build        # dist/ (client) + dist-server/server.cjs (server, one self-contained file)
npm start            # node dist-server/server.cjs
```

Open `http://localhost:6767`. Friends on the same network open `http://<your-ip>:6767`.
To deploy, copy `dist/` and `dist-server/` to any machine with Node and run
`node dist-server/server.cjs`; no `npm install` is needed there.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `6767` | HTTP + WebSocket port |
| `KICI_DATA_DIR` | `./data` | where `leaderboard.json` is kept |
| `KICI_STATIC_DIR` | `dist/` next to the bundle | built client to serve |

Endpoints: `/` (the game), `/ws` (WebSocket), `/api/leaderboard`, `/api/rooms`, `/health`.
Behind a reverse proxy remember to forward WebSocket upgrades for `/ws`.

## Docker

```bash
docker build -t kici-shooter-67 .
docker run -d --name kici -p 6767:6767 -v kici-data:/data kici-shooter-67
```

The image (node:22-alpine, multi-stage) contains only `dist/` and `dist-server/`, runs as the
unprivileged `node` user, keeps the leaderboard in the `/data` volume and has a `/health` check.
Another port: `docker run -e PORT=8080 -p 8080:8080 ...`.

## Desktop app (Electron)

```bash
npm run desktop:dev  # build, then run the game in Electron
npm run desktop      # run Electron against an existing build
npm run dist         # build + package for the current OS
npm run dist:mac     # on a Mac:    release/*.dmg + *.zip, x64 and arm64
npm run dist:win     # on Windows:  NSIS installer + portable exe, x64
npm run dist:linux   # on Linux:    AppImage + tar.gz, x64
```

Packages land in `release/`. Build each platform on that platform (or use GitHub Actions, below).
Configuration: `electron-builder.yml`. The app ships no `node_modules`: the client and the server
are already bundled, so the whole game is a small `app.asar`.

Useful while developing the shell:

- `KICI_DEV_URL=http://localhost:5173 npm run desktop` - load the Vite dev server instead of `dist/`.
- F11 (or Ctrl+Cmd+F on macOS, Alt+Enter elsewhere) toggles fullscreen; F12 opens DevTools in unpackaged runs.
- `npx electron . --test-exit` prints one `KICI_SELFTEST {json}` line and exits 0 when the window
  loaded and the `window.kiciDesktop` bridge is intact; `--test-exit=lan` also starts the LAN server
  and probes it. On a headless Linux box: `xvfb-run -a npx electron . --no-sandbox --test-exit=lan`.
- Running as root on Linux (containers) requires `--no-sandbox`. Normal users do not need it.
- `KICI_USER_DATA_DIR=/some/dir` moves settings and the leaderboard of the desktop app.

### Hosting a LAN game from the desktop app

Menu > ONLINE > host a LAN game. The app starts the same dedicated server in-process on port 6767
(or a free port when 6767 is taken) and shows this machine's addresses. Friends either open
`http://<address>:<port>` in a browser or type the address in their own app. The server stops when
you stop hosting or close the window. Allow the app through the OS firewall when asked.
The leaderboard of hosted games is saved in the app's user data folder:
`~/Library/Application Support/Kici-Shooter 67` (macOS), `%APPDATA%\Kici-Shooter 67` (Windows),
`~/.config/Kici-Shooter 67` (Linux).

### Icons

`npm run icons` redraws the app icon (`tools/make-icons.mjs`, needs Playwright with Chromium) and
writes `build/icon.png`, `build/icon.icns`, `build/icon.ico`, `build/icons/*.png` and
`electron/icon.png`. The results are committed, so a normal build does not need Playwright.

## GitHub Actions release flow

`.github/workflows/build.yml` runs on tags `v*` and on manual dispatch:

```bash
npm version patch    # bumps package.json and creates the tag
git push --follow-tags
```

Three runners (macOS, Windows, Ubuntu) build, test and package the desktop app; a fourth job packs
`dist/` + `dist-server/` as `kici-shooter-67-web-server.tar.gz`. Download the artifacts from the
workflow run and attach them to a GitHub release. Nothing is published automatically.

## Signing

No signing identity is configured. macOS builds get an ad-hoc signature (`identity: "-"`, required
for Apple Silicon to launch an app at all), Windows builds are unsigned.

To ship signed builds keep the secrets in the environment, never in the repository:

- macOS: `CSC_LINK` (path or base64 of the Developer ID `.p12`), `CSC_KEY_PASSWORD`, and for
  notarisation `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`. Then:
  `npx electron-builder --mac --publish never -c.mac.identity="Your Name (TEAMID)" -c.mac.hardenedRuntime=true -c.mac.notarize=true`
- Windows: `CSC_LINK` + `CSC_KEY_PASSWORD` (or `WIN_CSC_LINK` + `WIN_CSC_KEY_PASSWORD`) with a code signing certificate.

In GitHub Actions add them as repository secrets and pass them through `env:` on the packaging step.

## Opening the unsigned app

- **macOS (Gatekeeper):** the first time, right-click the app > Open > Open. On recent macOS versions:
  try to open it once, then System Settings > Privacy & Security > "Open Anyway". If macOS says the app
  "is damaged" (downloaded builds carry a quarantine flag), run:
  `xattr -cr "/Applications/Kici-Shooter 67.app"`
- **Windows (SmartScreen):** "More info" > "Run anyway".
- **Linux:** `chmod +x Kici-Shooter-67-*.AppImage`, then run it.

## Performance tips for integrated GPUs

The game targets 60 fps on an Intel Iris Plus laptop.

- Settings > Graphics: start with Auto. If it stutters pick Low, lower the render scale, and turn
  off shadows and outlines.
- Play plugged in: on battery, integrated GPUs are throttled hard.
- Prefer the desktop app on older laptops: it ignores the GPU blocklist (no silent fallback to
  software WebGL), asks for the faster GPU on dual-GPU machines and keeps vsync on.
- In a browser, check that hardware acceleration is on (`chrome://gpu` should say "WebGL2: Hardware accelerated").
- Fullscreen helps; so does closing video calls and other heavy tabs.
- Hosting a 12-cat LAN game costs some CPU. On a weak machine let the strongest computer host, or
  run the dedicated server (`npm start` or Docker) on another box.

## Online server with accounts (Render)

`render.yaml` describes the public server: one free web service (game server + web client) and a free
Postgres database. Open https://render.com/deploy?repo=https://github.com/T3chnoMaciej/kici-shooter-new-fable
and press Apply.

- Accounts turn on when `DATABASE_URL` is set (or `KICI_ACCOUNTS=1` with file storage in `KICI_DATA_DIR`).
  Registration closes after 10 accounts (`MAX_ACCOUNTS` in `src/server/index.ts`).
- `HCAPTCHA_SITEKEY` + `HCAPTCHA_SECRET` (https://dashboard.hcaptcha.com) put a captcha on registration.
  Without them registration works with no captcha. The desktop app cannot show the captcha (file:// page):
  it sends players to the website to register, login works in the app.
- Render's free Postgres expires 30 days after creation. `DATABASE_URL` can point at any Postgres
  (for example Neon) to keep accounts longer.
- The desktop apps connect to `PUBLIC_SERVER_URL` in `src/client/net/auth.ts`.

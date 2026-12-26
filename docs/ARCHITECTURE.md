# Kici-Shooter 67 - architecture & creative brief

> A fast 3D arena shooter that looks like an innocent Polish picture book for toddlers
> and plays like a twitchy competitive FPS drowning in internet memes.
> An inside joke for parents who have read "that cat book" a thousand times.

## 1. Creative direction (read this first)

**The joke** is the collision of two worlds:

1. **Storybook innocence.** Flat pastel colours, thick ink outlines, cream paper backgrounds,
   round friendly fonts, tiny bipedal cats with huge round heads, dot eyes and simple clothes.
   A calm narrator who speaks in very short declarative sentences, exactly like a book for
   two-year-olds: *"To jest Psotka. Psotka ma karabin. Psotka nie lubi się dzielić."*
   Every match ends with a **moral** ("Morał: dzielimy się zabawkami. Ale nie Rybomiotem.").
   Map loading screens are book pages titled like the series' volumes:
   *"Kici-Shooter w kuchni"*, *"Kici-Shooter mówi: PIF-PAF!"*, *"Kici-Shooter leci w kosmos"*.
2. **Counter-Strike gunplay + meme chaos.** Spray patterns, headshots, strafing, 60 Hz ticks,
   kill feed, MLG hit markers, air horns, comic "wow such frag" popups, deal-with-it shades,
   "skibidi kuweta", sigma cats, OIIA spinning, and above all: **after EVERY kill the cat
   screams "SIX SEVEN!" and does the 6-7 dance** (both forearms up, palms up, alternately
   bobbing up and down like weighing two things). Kill #6 followed by kill #7 without dying
   is a **TRUE SIX SEVEN**: global meme meltdown.

**Originality rules (important):** all characters, names, art, music and text are ORIGINAL.
We parody the *genre* (naive toddler picture books) and its narration style. Never use the
names of existing book characters, never copy existing illustrations, never use existing meme
images, songs or sound recordings. Meme references are textual / gestural and drawn or
synthesized by us (e.g. our own pixel sunglasses, our own procedural "air horn").
No blood or gore: hits produce fur puffs and little stars, dead cats flop over with X eyes and
"są smutne" (are sad), then respawn.

**Languages:** Polish is primary, English secondary. Every user-visible string goes through
`t()` / `tr()` from `src/client/i18n.ts` (or is an `L10n` object in shared data). Use correct
Polish diacritics. Never use the long dash character in any text or code comment; use "-".

**Numbers are a running gag:** match length 6:07 (367 s), port 6767, a frag is worth 67 points,
max level 67, TRUE SIX SEVEN = 670 points.

## 2. Tech stack

- TypeScript everywhere, ES modules. **Three.js** renderer, **Vite** bundler, DOM/CSS UI (no framework).
- `src/shared/**` is pure TS with **no DOM / Node / three.js imports**: it runs in the browser
  (offline mode + prediction) and in Node (dedicated server).
- Server: Node + `ws`, bundled with esbuild to `dist-server/server.cjs`; it also serves the built
  client from `dist/`. Default port **6767**.
- Desktop: Electron shell (macOS primary, Windows, Linux) loading the same client, able to host a LAN server.
- Audio: WebAudio. All SFX + music synthesized procedurally at runtime; voice lines pre-rendered
  with espeak-ng + sox/ffmpeg into `public/audio/` by `tools/gen-voices.sh`.
- Tests: vitest (`tests/**/*.test.ts`), headless Playwright screenshots via `tools/shot.mjs`.

**One simulation, two transports.** `GameSim` (shared) is the authoritative world. `RoomCore`
(shared) wraps a sim, bots, snapshots and map rotation behind a message interface (`ClientMsg` /
`ServerMsg`). The dedicated server feeds RoomCore from WebSockets; **offline play runs the very same
RoomCore in-process** through a loopback. The client therefore has ONE code path: send `InputCmd`s,
predict the local player with the shared `stepPlayer()`, interpolate everyone else from snapshots.

## 3. Contracts (source of truth - do not change signatures)

| File | Contents |
| --- | --- |
| `src/shared/types.ts` | every cross-module data type: InputCmd, PlayerCore, Snapshot, GameEvent, MapDef, protocol messages |
| `src/shared/constants.ts` | tick rate, physics, match and scoring constants |
| `src/shared/defs.ts` | WEAPONS, CLASSES, PICKUP_INFO (balance data) |
| `src/shared/progression.ts` | XP, ranks, unlocks |
| `src/shared/gunsmith.ts` | gun levels + attachments: kit codes, `tunedWeapon(id, code)`. Code that simulates or shows a weapon a player holds uses `weaponInSlot(core, slot)`, not `WEAPONS[id]` |
| `src/shared/api.ts` | interfaces of shared modules: CollisionWorld, NavGraph, IGameSim, IBotManager, IRoomCore |
| `src/client/contracts.ts` | interfaces of client modules: IGameClient, ICatModel, IViewModel, IMapScene, IEffects, IEntityRenderer, IAudio, IMenus, IHud |
| `src/client/store.ts` | Profile + Settings persistence, default key bindings |
| `src/client/i18n.ts` | `registerStrings`, `t`, `tr`, `setLang` |
| `src/client/render/toon.ts` | shared toon materials + ink outlines + palette (all 3D must use these) |
| `src/client/ui/theme.css` | CSS variables (colours, fonts) shared by menus + HUD |

If a contract is genuinely wrong or missing something you need, you may ADD optional fields or new
exports (never rename / remove), and you must mention the addition in your final report.

## 4. Module map and ownership

```
src/shared/collision.ts, movement.ts, nav.ts          physics agent
src/shared/weapon-step.ts, player-step.ts, sim.ts     sim agent
src/shared/bots.ts                                    bots agent
src/shared/room.ts, protocol.ts                       net agent
src/shared/maps/*.ts                                  map agents (one file per map + index.ts)
src/shared/texts.ts                                   content agent (narrator, kill feed, bot names + chat, morals)
src/server/**                                         net agent
src/client/net/**                                     net agent
src/client/render/cat.ts (+ cat-*.ts)                 cat agent
src/client/render/weapons.ts (+ viewmodel.ts)         weapons agent
src/client/render/map-scene.ts, memes.ts, surfaces.ts map-scene agent
src/client/render/effects.ts, entities.ts             effects agent
src/client/audio/**, tools/gen-voices.sh, public/audio audio agent
src/client/ui/menus*.ts|css, ui/screens/**            menus agent
src/client/ui/hud*.ts|css, ui/hud/**                  hud agent
src/client/main.ts, game.ts, input.ts, engine.ts, camera.ts   integrator (lead)
electron/**, .github/**, Dockerfile, README.md        packaging agent
```

**Rules for every agent**

- Only create / edit files you own. Other agents are working in the same directory at the same
  time: never reformat, move or "fix" their files. If you need something from another module, code
  against its contract; if the implementation has not landed yet, guard or wait - do not write it yourself.
- Do NOT run git commands that change state (no add / commit / checkout / stash / reset). The lead commits.
- `npx tsc --noEmit` type-checks the whole project and may show errors in files that other agents
  are still writing. You are responsible for **zero errors in your own files**.
- No placeholders, no TODOs, no "coming soon". Everything you ship must work.
- Keep the game fast on an Intel Iris Plus laptop GPU (see budgets below).
- Put scratch files in your own subfolder of `/tmp/claude-0/s/334765596697/scratchpad/`, never in the repo.
- Dev harness pages go in `dev/<name>.html` (served by `npx vite --port <port>`; use a port that is
  unique to you and kill the server by PID when done). `node tools/shot.mjs <url> <out.png> --wait=6000`
  takes a headless screenshot (software WebGL works); then look at the PNG with the Read tool and
  critique your own work like an art director. Iterate until it looks genuinely good.

## 5. Performance budgets (integrated Iris Plus, 1440x900, 60 fps target)

- Whole frame: **< 250 draw calls, < 250k triangles**, no post-processing passes by default.
- Static map geometry is merged per material (target: < 40 draw calls per map incl. decor).
- One directional light (+ optional single 1024-2048 shadow map on medium/high) + one hemisphere light.
  No point lights per effect; fake glows with additive sprites.
- A cat: < 2.5k triangles, <= 12 draw calls incl. outlines. 12 cats on screen max.
- Particles: pooled, one draw call per particle type (instanced or Points). No per-frame allocations
  in hot paths (reuse vectors).
- Textures are drawn on canvases at load time (<= 512 px, most 256 px). No image downloads.
- `quality` is 'low' | 'medium' | 'high': low = no shadow map, fewer particles, no outlines on map
  geometry; high = everything.

## 6. Gameplay summary

- Free-for-all deathmatch, 2-12 cats, bots fill empty seats. Phases: `warmup` (countdown) ->
  `live` (6:07 or frag limit) -> `end` (podium, winner dances) -> `vote` (pick next map from 3) -> new map.
- Seven classes (see `CLASSES`), each: primary weapon, Psik water pistol, Ogórek (cucumber melee),
  explosive herrings (grenades), poop mines, one cooldown ability, one passive.
- Movement is Source-flavoured: ground friction + acceleration, air strafing, bunny hops, crouch,
  walk (silent + accurate), double jump for some classes, jump pads, teleporters.
- Gunplay is CS-flavoured: per-weapon spray patterns (deterministic, learnable), first-shot accuracy,
  spread penalty while moving / airborne, headshot multipliers, armor, damage falloff.
- Pickups: milk / tuna / cream (health), kibble (ammo), cardboard armor, catnip powerups
  (ZOOMIES, TRYB 67, CHONK) and the Rainbow Cannon super weapon.
- Every kill: +67 points, heal, "SIX SEVEN!" scream, 67 dance overlay (does not block shooting).

## 7. View / presentation conventions

- World units are metres; cats are ~1.5 m tall "toddlers" in a world of giant toys.
- Camera: first person by default, V toggles third person (over-the-shoulder with collision).
  While a full-body emote plays, the camera temporarily goes third person.
- Name tags + health bars over visible enemies are DOM elements positioned by the HUD.
- The narrator kill feed is the heart of the humour: write it like a toddler book.

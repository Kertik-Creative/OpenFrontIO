# Self-hosting this fork (Airfield + Railgun)

This fork of OpenFront adds two structures:

- **Airfield** (500k) launches **Bomber** sorties (250k each): a straight line of 6 conventional bombs, shot down by SAM launchers, no fallout, no land change.
- **Railgun** (1M) fires **Railgun Shots** (50k each): after a 30-tick charge an instant, SAM-proof shot destroys structures and ships within 8 tiles. Range 200 tiles, 600-tick reload.

Numbers live in `packages/engine-lib/src/configuration/Config.ts` and `packages/engine/src/configuration/EngineConfig.ts`.

## Requirements

Node >= 24.15 < 25 and npm >= 12.1 < 13. Install dependencies with `npm run inst` (not `npm install`).

## Quick run (dev, same machine / LAN)

```bash
npm run inst
npm run dev          # client + server on http://localhost:9000
npm run dev:host     # same, reachable from your LAN
```

`ECONNREFUSED "Error polling lobby"` lines are normal: the closed-source API is not part of the repo.

## Production build

```bash
npm run build-prod
npm run start:server
```

Or build the image from the included `Dockerfile` (`docker build -t openfront-fork .`).
Static assets are served from `CDN_BASE`; leave it empty to serve from the same origin.

## Turning the new weapons on or off

They are on by default. A host disables them per lobby through the usual unit
toggles in the private-lobby / single-player settings (the "Airfield" and
"Railgun" entries), which fills `disabledUnits`. Disabling Airfield or Railgun
blocks building it and, with it, its Bomber or Railgun Shot.

## Using them

Build an Airfield or Railgun from the build menu. Then pick the **Bomber** or
**Railgun Shot** entry and click a target tile: the nearest ready Airfield/Railgun
in range fires. Bomber flight direction is airfield to target.

## Tournament note

No anti-cheat is attempted; the simulation runs on every client. Use it with
players you trust.

## Licence

OpenFront is AGPL-3.0. If you host a modified version, you must offer the
modified source to the people playing on it. Pointing players at your fork's
repository satisfies this.

## Verification status

Engine behavior is covered by tests (`tests/Bomber.test.ts`, `RailgunShot.test.ts`,
`AirfieldRailgunBuild.test.ts`, `StraightLine.test.ts`). The renderer reuses
existing sprites (silo, atom bomb, shell) for the new types. The in-game build
menu was not visually verified in a headless browser; check it once on your host.

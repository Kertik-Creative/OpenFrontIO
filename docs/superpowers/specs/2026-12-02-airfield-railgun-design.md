# Airfield (air bombardment) and Railgun — design

## Intent

Self-hosted OpenFront fork for a private tournament. Add two new structures that give
players a mid-tier alternative to nukes: an Airfield that launches bombing runs, and a
Railgun that fires instant long-range shots. Cheat-proofing is out of scope (private,
trusted players). Host must be able to switch the new weapons on or off per lobby.

## Goals

- Airfield: structure; owner picks a target line; a bomber flies it and drops a string of
  small conventional bombs (kill troops, destroy structures, no fallout, no mass land wipe).
  Cheaper and faster than an atom bomb. SAM launchers can shoot bombers down.
- Railgun: structure; owner picks a target tile in range; after a charge-up it fires an
  instant shot (not SAM-interceptable) that destroys structures and ships in a small radius.
  Long reload. Cannot capture land.
- Host toggle: the existing `disabledUnits` lobby setting already blocks any unit type, so the
  new types are on by default (private tournament fork) and the host disables them there.
- No new intent: like atom bombs, a strike is a `BuildUnitIntent` for `Bomber` / `RailgunShot`
  aimed at a tile, launched from the nearest ready Airfield / Railgun in range.
- Bomber strip orientation is the flight direction (airfield to target), so no second click.
- Engine stays deterministic (seeded PRNG, DetMath, no Date/Math.random), with tests.

## Non-goals / anti-goals

- No anti-cheat, no public-server hardening, no matchmaking work.
- No new art pipeline: reuse existing icons/sprites with tint where possible.
- Must not change vanilla behavior when the toggle is off (replays/tests stay golden).

## Constraints

- Sim runs on every client; new intents are Zod schemas in engine-api; new unit types must be
  added to the enum, packed wire table, costs, construction, snapshot registry, build menu, i18n.
- Node >=24.15 and npm 12 required (installed locally under /tmp/node24).
- AGPL: modified source must be offered to players of the hosted server.

## Approaches considered

1. Adapt the existing nuke-flight and SAM-targeting code (Airfield) and the silo
   cooldown/fire flow (Railgun). Least new engine surface, SAM counter comes nearly free. **Chosen.**
2. Brand-new bomber unit and projectile system. Cleaner but much more surface to test.
3. Server-side-only change. Not possible, the simulation runs on clients.

## Chosen parameters (builder's calls, tunable in EngineConfig)

- Airfield structure 500k; each Bomber sortie 250k (a third of an atom bomb, 750k).
  Railgun structure 1M (same as a Missile Silo); each RailgunShot 50k.
- Railgun: long range, long reload, small blast radius, hits structures and ships only.
- Bomber: fixed bomb count along the line, small blast each, shot down by SAM like a nuke.

## Left to the builder

Exact numbers, sprites/tints, sound, AI (nation) use of the new weapons (off by default).

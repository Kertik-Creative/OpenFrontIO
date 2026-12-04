# Airfield and Railgun Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two buildable structures to the OpenFront fork: an Airfield that launches conventional bombing runs, and a Railgun that fires instant long-range shots.

**Architecture:** Copy the atom-bomb pattern. A structure (`Airfield`, `Railgun`) plus a buildable attack (`Bomber`, `RailgunShot`) aimed at a tile through the existing `BuildUnitIntent`, launched from the nearest ready structure. No new intent. Bombers fly a straight trajectory so the existing SAM targeting can shoot them down; railgun shots are instant and un-interceptable.

**Tech Stack:** TypeScript, Vitest, Zod, Lit, custom WebGL2 renderer. Engine must stay deterministic.

**Spec:** `docs/superpowers/specs/2026-12-02-airfield-railgun-design.md`

## Global Constraints

- Run every command with Node 24 and npm 12 on PATH: `export PATH=/tmp/node24/node_modules/.bin:$PATH` (repo needs node >=24.15 <25, npm >=12.1 <13). Install deps with `npm run inst`, never `npm install`.
- Work in `/home/claude/openfrontio/openfrontio` on branch `feat/airfield-railgun`. Baseline `npm run typecheck` is clean; keep it clean.
- Engine code (`packages/engine*`): no `Math.random`/`Date.now`/`new Date`, no `Math.sin/pow/exp/log/atan2` (use `@openfront/engine-lib/DetMath`), no `**` except `** 2`. Every engine change ships with tests (Vitest, `setup()` from `tests/util/Setup.ts`, test real simulation not mocks).
- New `UnitType` values are appended to the END of `PACKED_UNIT_TYPES` (wire ints must not shift): Airfield=17, Railgun=18, Bomber=19, RailgunShot=20.
- Every new execution implements `snapshot`/`restoreSnapshot` via `execSnapshotType({ name, version: 1, schema, cls })` and is registered in `packages/engine/src/snapshot/ExecutionRegistry.ts`.
- User-visible text goes through `translateText()` with keys in `resources/lang/en.json` only (keys must stay sorted, `tests/EnJsonSorted.test.ts`). Never edit other language files.
- Host toggle is the existing `disabledUnits` game-config field; new types must be blockable through it.
- Commit messages end with these two trailer lines:
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01QcAWmhh9e9mREPTo8wwtKn`
- Tuning values (add as `Config` methods in `packages/engine-lib/src/configuration/Config.ts`, 10 ticks = 1 second):

| Method                     | Value                                           |
| -------------------------- | ----------------------------------------------- |
| `railgunRange()`           | 200 (tiles, euclidean)                          |
| `railgunChargeTicks()`     | 30                                              |
| `railgunCooldownTicks()`   | 600                                             |
| `railgunBlastRadius()`     | 8                                               |
| `airfieldCooldownTicks()`  | 300                                             |
| `bomberSpeed()`            | 8 (tiles/tick)                                  |
| `bomberBombCount()`        | 6                                               |
| `bomberBombSpacing()`      | 6 (tiles)                                       |
| `bomberBlastRadius()`      | 5                                               |
| `bomberTroopLossPercent()` | 4 (of the impact-tile owner's troops, per bomb) |

Costs in `EngineConfig.unitInfo`/cost switch (`costWrapper`): Airfield 500_000, Railgun 1_000_000, Bomber 250_000, RailgunShot 50_000. Construction: Airfield `8 * 10` ticks, Railgun `10 * 10` ticks, neither upgradable.

## Review Focus

- Strike aimed so the blast would hit a teammate's structure in a Team game: `canBuild` returns false (mirror `nukeSpawn`), no gold spent.
- Railgun or Airfield destroyed or captured while a shot is charging or a bomber is mid-flight: charging shot fizzles, bomber still completes its run or is deleted cleanly, no exception.
- Target out of railgun range, or no ready (cooldown / under construction) structure: `canBuild` false, gold unchanged.
- Bomber strip running off the map edge: trajectory clipped to map bounds, no out-of-range `TileRef`.
- Game snapshot taken mid-charge and mid-flight, then restored, continues identically (determinism).

---

### Task 1: Register the four unit types and make both structures buildable

**Files:**

- Modify: `packages/engine-api/src/game/GameTypes.ts` (enum ~line 203, `Structures` ~245, `BuildableAttacks` ~236)
- Modify: `packages/engine-lib/src/game/PackedUnitUpdates.ts` (`PACKED_UNIT_TYPES`)
- Modify: `packages/engine-lib/src/configuration/Config.ts` (`unitInfo` ~line 226, tuning methods)
- Modify: `packages/engine/src/configuration/EngineConfig.ts` (costs ~line 360-390)
- Modify: `packages/engine/src/game/PlayerImpl.ts` (`canSpawnUnitType` ~1624), `packages/engine/src/game/UnitImpl.ts` (timer-queue type lists ~760 and ~781)
- Create: `packages/engine/src/execution/AirfieldExecution.ts`, `packages/engine/src/execution/RailgunExecution.ts`
- Modify: `packages/engine/src/execution/ConstructionExecution.ts` (`structureExecution` ~40, `completeConstruction`, `isStructure`), `packages/engine/src/snapshot/ExecutionRegistry.ts`
- Test: `tests/AirfieldRailgunBuild.test.ts`

**Interfaces:**

- Produces: `UnitType.Airfield = "Airfield"`, `UnitType.Railgun = "Railgun"`, `UnitType.Bomber = "Bomber"`, `UnitType.RailgunShot = "Railgun Shot"`; `Structures` includes the first two, `BuildableAttacks` the last two; all ten tuning methods from Global Constraints on `Config`; `AirfieldExecution(structure: Unit)` and `RailgunExecution(structure: Unit)` that reload `structure.missileTimerQueue()` after `airfieldCooldownTicks()` / `railgunCooldownTicks()` (same shape as `MissileSiloExecution`); `Unit.launch()` / `isInCooldown()` work for both structures.

- [ ] **Step 1: Write failing tests** in `tests/AirfieldRailgunBuild.test.ts`, modelled on `tests/MissileSilo.test.ts` (`setup("plains", { infiniteGold: true, instantBuild: true })`, `constructionExecution` from `tests/util/utils`):
  - `"airfield can be built"`: `constructionExecution(game, attacker, 1, 1, UnitType.Airfield)`; after ticks `attacker.units(UnitType.Airfield)` has length 1.
  - `"railgun can be built"`: same for `UnitType.Railgun`.
  - `"structures enter and leave cooldown"`: call `.launch()` on the railgun, `isInCooldown()` is true; after `railgunCooldownTicks()` ticks it is false. Same for airfield with `airfieldCooldownTicks()`.
  - `"disabledUnits blocks building"`: setup with `disabledUnits: [UnitType.Railgun]`; `attacker.canBuild(UnitType.Railgun, tile)` is `false`.
  - `"costs match spec"`: with `infiniteGold` off, `game.config().unitInfo(UnitType.Airfield).cost(game, attacker)` equals `500_000n`; Railgun `1_000_000n`; Bomber `250_000n`; RailgunShot `50_000n`.
  - `"packed unit types round trip"`: `intToUnitType(unitTypeToInt(t)) === t` for all four, and `unitTypeToInt(UnitType.Airfield) === 17`, Railgun 18, Bomber 19, RailgunShot 20.

- [ ] **Step 2: Run** `npx vitest tests/AirfieldRailgunBuild.test.ts --run`. Expected: FAIL (types undefined).

- [ ] **Step 3: Add the enum values, group memberships, packed entries, config methods, costs, construction info.** Then run `npm run typecheck` and fix every `assertNever`/exhaustiveness error it reports (these mark each switch that must learn the new types). `Bomber`/`RailgunShot` get `info = {}` in `unitInfo` like the nukes. `canSpawnUnitType`: Airfield/Railgun go with the other `landBasedStructureSpawn` cases; Bomber/RailgunShot call `bomberSpawn`/`railgunSpawn` which Tasks 2 and 3 define (stub them to `return false` here with a `// Task 2/3` comment so typecheck passes). In `UnitImpl` add Airfield and Railgun to both `[UnitType.MissileSilo, UnitType.SAMLauncher]` lists.

- [ ] **Step 4: Implement `AirfieldExecution` and `RailgunExecution`** as copies of `MissileSiloExecution` using the new cooldown config methods; register their snapshot types in `ExecutionRegistry`; wire `structureExecution`, `completeConstruction` and `isStructure` in `ConstructionExecution`.

- [ ] **Step 5: Run** the new test file and `npm run typecheck`. Expected: all PASS, typecheck clean.

- [ ] **Step 6: Commit** `feat: register Airfield, Railgun, Bomber, RailgunShot unit types`.

---

### Task 2: Railgun shots

**Files:**

- Create: `packages/engine/src/execution/RailgunShotExecution.ts`
- Modify: `packages/engine/src/game/PlayerImpl.ts` (`railgunSpawn`), `packages/engine/src/execution/ConstructionExecution.ts` (`completeConstruction` case `RailgunShot`), `packages/engine/src/snapshot/ExecutionRegistry.ts`
- Test: `tests/RailgunShot.test.ts`

**Interfaces:**

- Consumes: Task 1 types, config methods, `RailgunExecution`.
- Produces: `PlayerImpl.railgunSpawn(tile: TileRef): TileRef | false` returns the tile of the nearest Railgun that is active, not under construction, not in cooldown and within `railgunRange()` of `tile`, else `false`; also `false` during spawn immunity and for impassable tiles. `RailgunShotExecution(player: Player, dst: TileRef)`.

- [ ] **Step 1: Write failing tests** in `tests/RailgunShot.test.ts` (setup like Task 1, two players on `big_plains`, attacker has a Railgun, defender owns a City and a Warship/TransportShip inside the blast):
  - `"shot destroys structures and ships in blast radius after charge"`: add `RailgunShotExecution(attacker, target)`; after `railgunChargeTicks() + 2` ticks the defender City within `railgunBlastRadius()` of the target is inactive; a City just outside it is still active.
  - `"shot does not change territory or kill troops"`: defender tile count and `troops()` unchanged.
  - `"railgun goes on cooldown and cannot refire"`: right after the first shot starts, a second `RailgunShotExecution` produces no `RailgunShot` unit.
  - `"out of range is rejected"`: target farther than `railgunRange()`: `attacker.canBuild(UnitType.RailgunShot, far)` is `false`.
  - `"railgun destroyed during charge fizzles"`: `railgun.delete()` mid-charge; the defender City survives and no exception is thrown.
  - `"team structure in blast blocks the shot"`: Team game, teammate City within radius: `canBuild` is `false`.
  - `"snapshot mid-charge restores"`: take a game snapshot mid-charge (use the pattern in existing snapshot tests, grep `tests/` for `restoreSnapshot` or `ExecutionRegistry`), restore, run to completion, same City destroyed.

- [ ] **Step 2: Run** `npx vitest tests/RailgunShot.test.ts --run`. Expected: FAIL.

- [ ] **Step 3: Implement `railgunSpawn`**, mirroring `nukeSpawn` (spawn immunity, impassable, teammate-structure check using `railgunBlastRadius()`, ready-structure sort by `manhattanDist`).

- [ ] **Step 4: Implement `RailgunShotExecution`.** First tick: `player.canBuild(UnitType.RailgunShot, dst)`; on `false` deactivate. Otherwise build a `RailgunShot` unit at the railgun's tile with `targetTile: dst` and call `railgun.launch()` immediately (starts cooldown). Wait `railgunChargeTicks()`; if the railgun is no longer active, delete the shot unit and finish without damage. On fire: for every unit of `mg.units()` that is in `Structures` or is `Warship`/`TransportShip`/`TradeShip`, and within `railgunBlastRadius()` of `dst` (use `mg.euclideanDistSquared`), call `unit.delete(true, friendly ? undefined : this.player)` with `friendly = this.player.isFriendly(unit.owner(), true)`, exactly as `NukeExecution.detonate` does. Then delete the shot unit. Add snapshot support. Wire the `RailgunShot` case in `completeConstruction`.

- [ ] **Step 5: Run** `npx vitest tests/RailgunShot.test.ts tests/AirfieldRailgunBuild.test.ts --run` and `npm run typecheck`. Expected: PASS.

- [ ] **Step 6: Commit** `feat: railgun shots`.

---

### Task 3: Bombers and SAM interception

**Files:**

- Create: `packages/engine/src/execution/BomberExecution.ts`, `packages/engine/src/execution/StraightLine.ts`
- Modify: `packages/engine/src/game/PlayerImpl.ts` (`bomberSpawn`), `packages/engine/src/execution/ConstructionExecution.ts`, `packages/engine/src/snapshot/ExecutionRegistry.ts`
- Modify: `packages/engine/src/execution/SAMLauncherExecution.ts` (nuke type list in `getValidTargets` ~line 262; the "no nuke in flight" early-out ~line 440), `packages/engine/src/execution/SAMMissileExecution.ts` (`nukesWhitelist` ~line 63, `INTERCEPTED_UNIT_TRANSLATION_KEYS` ~26; stats call ~106 must not record a non-nuke type)
- Test: `tests/Bomber.test.ts`, `tests/StraightLine.test.ts`

**Interfaces:**

- Consumes: Task 1 types and config.
- Produces: `straightLine(mg: Game, from: TileRef, to: TileRef, extraBeyond: number): TileRef[]` in `StraightLine.ts`: integer Bresenham tiles from `from` through `to` and continuing `extraBeyond` tiles further along the same heading, clipped to map bounds, deterministic, excluding `from`. `PlayerImpl.bomberSpawn(tile: TileRef): TileRef | false`: nearest ready Airfield, no range limit, same refusal rules as `railgunSpawn` using `bomberBlastRadius()` and the full strip. `BomberExecution(player: Player, dst: TileRef)`.

- [ ] **Step 1: Write failing tests.** `tests/StraightLine.test.ts`: `"line is contiguous and ends beyond target"` (each step moves at most 1 tile in x and y; contains `to`; length is distance plus `extraBeyond`); `"line is clipped at the map edge"` (all refs valid, none out of bounds when aimed at an edge tile). `tests/Bomber.test.ts` (two players, attacker Airfield, defender City, Port, and troops near the target):
  - `"bomber drops bombs along the strip and destroys structures"`: after the flight finishes, defender structures within `bomberBlastRadius()` of any bomb drop point are inactive; one far from the strip survives.
  - `"each bomb removes bomberTroopLossPercent of impact-owner troops, no territory change, no fallout"`: troops drop; `numTilesOwned()` unchanged; no tile converted to water.
  - `"airfield cooldown prevents a second sortie"`: a second `BomberExecution` right away creates no `Bomber` unit.
  - `"SAM shoots down a bomber before it bombs"`: defender builds a `SAMLauncher` near the flight path; after enough ticks the `Bomber` unit is inactive and a structure beside the strip survives.
  - `"airfield destroyed mid-flight does not crash and the run completes"`.
  - `"team structure within strip blocks the sortie"`: Team game, `canBuild(UnitType.Bomber, tile)` is `false`.
  - `"gold is not spent when refused"`: with no ready Airfield, gold unchanged.
  - `"snapshot mid-flight restores"`: same technique as Task 2.

- [ ] **Step 2: Run** `npx vitest tests/StraightLine.test.ts tests/Bomber.test.ts --run`. Expected: FAIL.

- [ ] **Step 3: Implement `straightLine`** (integer Bresenham, no floats beyond integer division, clip by `mg.isValidCoord`/bounds check).

- [ ] **Step 4: Implement `bomberSpawn` and `BomberExecution`.** First tick: `canBuild`, then `player.buildUnit(UnitType.Bomber, airfieldTile, { targetTile: dst, trajectory })` where `trajectory = [airfieldTile, ...straightLine(mg, airfieldTile, dst, ceil(count/2) * spacing)]`, then `airfield.launch()`. Advance `bomberSpeed()` trajectory steps per tick with `unit.move(tile)` and `unit.setTrajectoryIndex(i)`, so SAM interpolation works. Bomb `i` (0..`bomberBombCount()-1`) drops when the index reaches `max(1, indexOf(dst) - floor(count/2) * spacing) + i * spacing`. A drop: for each unit in `mg.units()` that is not a missile/nuke type (same exclusion list as `NukeExecution.detonate`) and within `bomberBlastRadius()` of the drop tile, delete it with the same friendly rule as the railgun; and if the drop tile has a player owner, `removeTroops(floor(troops * bomberTroopLossPercent() / 100))` (integer arithmetic). At the end of the trajectory delete the bomber unit. If the bomber is deleted early (shot down) deactivate. Add snapshot support and wire `completeConstruction`.

- [ ] **Step 5: Teach SAMs about bombers.** Add `UnitType.Bomber` to the `nearbyUnits` type list in `SAMTargetingSystem.getValidTargets`, to the early-out count check in `SAMLauncherExecution.tick` (add `this.mg.unitCount(UnitType.Bomber) === 0`), to `nukesWhitelist`, and to `INTERCEPTED_UNIT_TRANSLATION_KEYS` (`"unit_type.bomber"`). Only call `stats().bombIntercept(...)` when the target is a real nuke type.

- [ ] **Step 6: Run** the two new test files plus `npx vitest tests/NukeSpeed.test.ts tests/NationNukeSamOverwhelm.test.ts tests/MissileSilo.test.ts --run` (SAM and nuke behaviour must be unchanged) and `npm run typecheck`. Expected: PASS.

- [ ] **Step 7: Commit** `feat: airfield bombing runs with SAM interception`.

---

### Task 4: Client — build menu, strings, icons, rendering

**Files:**

- Modify: `src/client/hud/layers/BuildMenu.ts` (`buildTable` ~line 46), `resources/lang/en.json`
- Create: `resources/images/AirfieldIconWhite.svg`, `RailgunIconWhite.svg`, `BomberIconWhite.svg`, `RailgunShotIconWhite.svg` (simple monochrome icons in the style of `MissileSiloIconWhite.svg`)
- Modify: `src/client/render/types/UnitType.ts` and the passes that key sprites by unit type (`StructurePass.ts`, `StructureLevelPass.ts`, `BarPass.ts`, `PointLightPass.ts`), `src/client/controllers/BuildPreviewController.ts`, `StructureHighlightController.ts`, `src/client/view/UnitView.ts`, the disabled-units picker used by `disabledUnitsBox` in `src/client/components/GameConfigSettings.ts`
- Test: `tests/client/AirRailBuildMenu.test.ts`

**Interfaces:**

- Consumes: Tasks 1-3 unit types.
- Produces: build-menu entries for all four types; the renderer draws Airfield and Railgun (reuse the Missile Silo sprite and light them with a distinct tint) and Bomber (reuse the atom-bomb sprite, smaller) and RailgunShot (a line/tracer from the railgun to its target, or reuse a shell sprite); the lobby disabled-units picker lists all four.

- [ ] **Step 1: Discover.** Read `src/client/render/types/UnitType.ts`, `StructurePass.ts` and `BuildMenu.ts`; list every place that enumerates unit types (grep `UT_MISSILE_SILO`, `UnitType.MissileSilo`, `UnitType.AtomBomb` under `src/client`). Note the findings in the commit message.

- [ ] **Step 2: Write failing test** `tests/client/AirRailBuildMenu.test.ts` (jsdom): the build table exposes all four `UnitType`s, each with a translation key present in `resources/lang/en.json`; and `disabledUnits` picker options include them. Run it, expect FAIL.

- [ ] **Step 3: Implement** build-menu entries (`countable: true` for structures, `false` for Bomber/RailgunShot, as the atom bomb is), en.json keys (`unit_type.airfield|railgun|bomber|railgun_shot`, `build_menu.desc.airfield|railgun|bomber|railgun_shot`, kept alphabetically sorted), the four icons, and the render mirror entries so structures and projectiles draw instead of being skipped or throwing.

- [ ] **Step 4: Run** `npx vitest tests/client/AirRailBuildMenu.test.ts tests/EnJsonSorted.test.ts tests/BuildAssetHashes.test.ts --run` and `npm run typecheck`. Expected: PASS. Then `npm run lint` and `npm run format:check`; fix findings.

- [ ] **Step 5: Commit** `feat: client UI and rendering for airfield and railgun`.

---

### Task 5: Self-host run, smoke test and tournament notes

**Files:**

- Create: `docs/SELFHOST.md`
- Test: none new (manual verification below); `npm test` for the whole suite

**Interfaces:**

- Consumes: everything above.
- Produces: a documented, working way to run the server for a tournament, and a screenshot proving the new build entries appear.

- [ ] **Step 1: Run the full suite** `npm test` and `npm run typecheck`. Expected: green. Investigate any failure with superpowers:systematic-debugging; do not skip tests.

- [ ] **Step 2: Start the dev server** `npm run dev` (or `npm run start:server-dev` plus `npm run start:client`) in the background and confirm it answers: `curl -sf http://localhost:3000/ | head` (check the printed port). If it needs the closed-source API for lobbies or login, find what the dev mode stubs and record exactly what works and what does not.

- [ ] **Step 3: Smoke test in the browser** with the pre-installed Playwright Chromium: start a singleplayer game with `instantBuild` and infinite gold, open the build menu, take a screenshot (`deviceScaleFactor: 1`), and confirm Airfield and Railgun appear and can be placed. If WebGL2 is unavailable headless, say so and rely on the unit tests.

- [ ] **Step 4: Write `docs/SELFHOST.md`**: Node 24/npm 12 requirement, install, `npm run build-prod` and `npm run start:server` (or Docker via the repo `Dockerfile`), how a host creates a private lobby and disables the new units via the disabled-units setting, and the AGPL note that players must be offered the modified source (link to this fork).

- [ ] **Step 5: Commit** `docs: self-hosting guide`.

---

## Self-review

- **Spec coverage:** Airfield + bomber with SAM counter (Task 3); railgun, instant and un-interceptable, structures and ships only, long reload (Task 2); host toggle via `disabledUnits` (Task 1 test, Task 4 picker); deterministic engine with tests and snapshots (every task); no new intent (Tasks 2-3 use `BuildUnitIntent` via `completeConstruction`); costs from the spec (Global Constraints, Task 1 test); AGPL note and self-host (Task 5). Nations/AI do not use the weapons: no task needed, left unchanged.
- **Type consistency:** `railgunSpawn`/`bomberSpawn` stubs in Task 1 are defined in Tasks 2-3; `RailgunShotExecution(player, dst)` and `BomberExecution(player, dst)` match the `completeConstruction` wiring; tuning method names match the Global Constraints table.
- **Known unknowns, flagged not hidden:** the renderer sprite plumbing (Task 4 starts with discovery) and what the dev server needs from the closed API (Task 5 Step 2).

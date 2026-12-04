import {
  GameMode,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { AirfieldExecution } from "@openfront/engine/execution/AirfieldExecution";
import { AllianceRequestExecution } from "@openfront/engine/execution/alliance/AllianceRequestExecution";
import { BomberExecution } from "@openfront/engine/execution/BomberExecution";
import { SAMLauncherExecution } from "@openfront/engine/execution/SAMLauncherExecution";
import { bomberPlan } from "@openfront/engine/game/BomberPlan";
import { Game, Player, Unit } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { expectSnapshotRoundTrip } from "./util/Snapshot";
import { executeTicks } from "./util/utils";

const MAP = "big_plains";
const FLIGHT_TICKS = 30;

function conquerRect(
  game: Game,
  player: Player,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  for (let x = x0; x < x1; x++) {
    for (let y = y0; y < y1; y++) {
      player.conquer(game.ref(x, y));
    }
  }
}

interface Duel {
  game: Game;
  attacker: Player;
  defender: Player;
  airfield: Unit | null;
}

/** Attacker owns the top-left corner (with an airfield unless told otherwise); defender a block near the middle. */
async function duel({
  airfield = true,
  config = {},
}: {
  airfield?: boolean;
  config?: Parameters<typeof setup>[1];
} = {}): Promise<Duel> {
  const game = await setup(
    MAP,
    { infiniteGold: true, instantBuild: true, ...config },
    [
      new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
      new PlayerInfo("defender", PlayerType.Human, null, "defender"),
    ],
  );
  const attacker = game.player("attacker");
  const defender = game.player("defender");
  conquerRect(game, attacker, 2, 2, 30, 30);
  conquerRect(game, defender, 100, 100, 131, 131);
  const unit = airfield
    ? attacker.buildUnit(UnitType.Airfield, game.ref(10, 10), {})
    : null;
  return { game, attacker, defender, airfield: unit };
}

describe("bomberPlan", () => {
  test("trajectory has one point per tick and the drops are spaced along the target", async () => {
    const game = await setup(MAP);
    const from = game.ref(10, 10);
    const dst = game.ref(110, 110);
    const cfg = game.config();
    const plan = bomberPlan(game, from, dst);

    expect(plan.full[0]).toBe(from);
    expect(plan.trajectory[0]).toBe(from);
    expect(plan.trajectory).toHaveLength(
      Math.ceil((plan.full.length - 1) / cfg.bomberSpeed()) + 1,
    );
    expect(plan.trajectory[plan.trajectory.length - 1]).toBe(
      plan.full[plan.full.length - 1],
    );

    // 100 tiles to the target; 6 bombs, 6 apart, starting 3 spacings before it.
    expect(plan.drops).toEqual([82, 88, 94, 100, 106, 112]);
    expect(plan.full[plan.drops[3]]).toBe(dst);
  });

  test("drops past the map edge are dropped from the plan", async () => {
    const game = await setup(MAP);
    const plan = bomberPlan(game, game.ref(10, 10), game.ref(190, 190));
    for (const d of plan.drops) {
      expect(d).toBeLessThan(plan.full.length);
    }
    expect(plan.drops.length).toBeGreaterThan(0);
  });
});

describe("Bomber", () => {
  test("bombs along a strip destroy structures near each drop and spare the rest", async () => {
    const { game, attacker, defender } = await duel();
    // Drops fall at (92,92) (98,98) (104,104) (110,110) (116,116) (122,122).
    const hit = defender.buildUnit(UnitType.City, game.ref(104, 104), {});
    const hitToo = defender.buildUnit(UnitType.City, game.ref(110, 113), {});
    const spared = defender.buildUnit(UnitType.City, game.ref(125, 100), {});
    game.addExecution(new BomberExecution(attacker, game.ref(110, 110)));
    executeTicks(game, FLIGHT_TICKS);
    expect(hit.isActive()).toBe(false);
    expect(hitToo.isActive()).toBe(false);
    expect(spared.isActive()).toBe(true);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(0);
  });

  test("bombs cost the impact owner troops but change no territory", async () => {
    const bombed = await duel();
    const control = await duel();
    const tilesBefore = bombed.defender.numTilesOwned();
    bombed.game.addExecution(
      new BomberExecution(bombed.attacker, bombed.game.ref(110, 110)),
    );
    executeTicks(bombed.game, FLIGHT_TICKS);
    executeTicks(control.game, FLIGHT_TICKS);

    expect(bombed.defender.numTilesOwned()).toBe(tilesBefore);
    // Four bombs land on defender land: about 0.96^4 = 85% of the control's troops.
    expect(bombed.defender.troops()).toBeLessThan(
      control.defender.troops() * 0.9,
    );
  });

  test("the airfield goes on cooldown and cannot launch a second sortie", async () => {
    const { game, attacker, airfield } = await duel();
    const dst = game.ref(110, 110);
    game.addExecution(new BomberExecution(attacker, dst));
    executeTicks(game, 3);
    expect(airfield!.isInCooldown()).toBe(true);
    expect(attacker.canBuild(UnitType.Bomber, dst)).toBe(false);

    game.addExecution(new BomberExecution(attacker, dst));
    executeTicks(game, 3);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(1);
  });

  test("a SAM beside the airfield shoots the bomber down before it bombs", async () => {
    const { game, attacker, defender } = await duel();
    const city = defender.buildUnit(UnitType.City, game.ref(104, 104), {});
    // The test config lets a SAM engage only within 20 tiles of the launch or
    // target tile, so it sits just off the airfield at (10,10).
    conquerRect(game, defender, 13, 9, 17, 13);
    const sam = defender.buildUnit(UnitType.SAMLauncher, game.ref(14, 10), {});
    game.addExecution(new SAMLauncherExecution(defender, null, sam));
    game.addExecution(new BomberExecution(attacker, game.ref(110, 110)));
    executeTicks(game, FLIGHT_TICKS);
    expect(city.isActive()).toBe(true);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(0);
    // The same sortie without the SAM does destroy the city (see the strip test).
  });

  test("an airfield destroyed mid-flight does not stop the run or throw", async () => {
    const { game, attacker, defender, airfield } = await duel();
    const city = defender.buildUnit(UnitType.City, game.ref(104, 104), {});
    game.addExecution(new BomberExecution(attacker, game.ref(110, 110)));
    executeTicks(game, 3);
    airfield!.delete();
    expect(() => executeTicks(game, FLIGHT_TICKS)).not.toThrow();
    expect(city.isActive()).toBe(false);
  });

  test("a teammate's structure under the strip blocks the sortie", async () => {
    const game = await setup(
      MAP,
      {
        gameMode: GameMode.Team,
        playerTeams: 2,
        infiniteGold: true,
        instantBuild: true,
      },
      [
        new PlayerInfo("p1", PlayerType.Human, "c1", "p1", false, null, [], 0),
        new PlayerInfo("p2", PlayerType.Human, "c2", "p2", false, null, [], 0),
      ],
    );
    const p1 = game.player("p1");
    const p2 = game.player("p2");
    expect(p1.isOnSameTeam(p2)).toBe(true);
    conquerRect(game, p1, 2, 2, 30, 30);
    conquerRect(game, p2, 100, 100, 131, 131);
    p1.buildUnit(UnitType.Airfield, game.ref(10, 10), {});
    const dst = game.ref(110, 110);

    expect(p1.canBuild(UnitType.Bomber, dst)).not.toBe(false); // control
    p2.buildUnit(UnitType.City, game.ref(104, 104), {});
    expect(p1.canBuild(UnitType.Bomber, dst)).toBe(false);
  });

  test("a refused sortie spends no gold", async () => {
    const { game, attacker } = await duel({
      airfield: false,
      config: { infiniteGold: false },
    });
    attacker.addGold(10_000_000n);
    const before = attacker.gold();
    game.addExecution(new BomberExecution(attacker, game.ref(110, 110)));
    executeTicks(game, 5);
    expect(attacker.gold()).toBeGreaterThanOrEqual(before);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(0);
  });

  test("a strip running off the map edge still completes", async () => {
    const { game, attacker, defender } = await duel();
    conquerRect(game, defender, 180, 180, 200, 200);
    const city = defender.buildUnit(UnitType.City, game.ref(190, 190), {});
    game.addExecution(new BomberExecution(attacker, game.ref(190, 190)));
    expect(() => executeTicks(game, 50)).not.toThrow();
    expect(city.isActive()).toBe(false);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(0);
  });

  test("bombing an ally's land breaks the alliance", async () => {
    const { game, attacker, defender } = await duel();
    game.addExecution(new AllianceRequestExecution(attacker, defender.id()));
    game.addExecution(new AllianceRequestExecution(defender, attacker.id()));
    executeTicks(game, 5);
    expect(attacker.isAlliedWith(defender)).toBe(true);

    game.addExecution(new BomberExecution(attacker, game.ref(110, 110)));
    executeTicks(game, FLIGHT_TICKS);
    expect(attacker.isAlliedWith(defender)).toBe(false);
  });

  test("a snapshot taken mid-flight restores and bombs identically", async () => {
    const { game, attacker, defender } = await duel();
    const near = defender.buildUnit(UnitType.City, game.ref(104, 104), {});
    defender.buildUnit(UnitType.City, game.ref(125, 100), {});
    game.addExecution(new BomberExecution(attacker, game.ref(110, 110)));
    executeTicks(game, 6);
    const restored = await expectSnapshotRoundTrip(game, MAP, FLIGHT_TICKS);
    expect(near.isActive()).toBe(false);
    const survivors = restored
      .player("defender")
      .units(UnitType.City)
      .map((u) => game.x(u.tile()));
    expect(survivors).toEqual([125]);
  });

  test("the airfield reloads through AirfieldExecution", async () => {
    const { game, attacker, airfield } = await duel();
    game.addExecution(new AirfieldExecution(airfield!));
    game.addExecution(new BomberExecution(attacker, game.ref(110, 110)));
    executeTicks(game, 3);
    expect(airfield!.isInCooldown()).toBe(true);
    executeTicks(game, game.config().airfieldCooldownTicks() + 5);
    expect(airfield!.isInCooldown()).toBe(false);
  });
});

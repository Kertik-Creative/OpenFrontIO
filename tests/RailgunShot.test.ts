import {
  GameMode,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { RailgunShotExecution } from "@openfront/engine/execution/RailgunShotExecution";
import { Game, Player, Unit } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { expectSnapshotRoundTrip } from "./util/Snapshot";
import { executeTicks } from "./util/utils";

const MAP = "big_plains";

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
  railgun: Unit;
}

/** Attacker owns the top-left corner with a railgun; defender owns a block near the middle. */
async function duel(map = MAP): Promise<Duel> {
  const game = await setup(map, { infiniteGold: true, instantBuild: true }, [
    new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
    new PlayerInfo("defender", PlayerType.Human, null, "defender"),
  ]);
  const attacker = game.player("attacker");
  const defender = game.player("defender");
  conquerRect(game, attacker, 2, 2, 30, 30);
  conquerRect(game, defender, 100, 100, 131, 131);
  const railgun = attacker.buildUnit(UnitType.Railgun, game.ref(10, 10), {});
  return { game, attacker, defender, railgun };
}

const chargeAndFire = (game: Game) => game.config().railgunChargeTicks() + 3;

describe("RailgunShot", () => {
  test("shot destroys structures in the blast radius after the charge, not outside it", async () => {
    const { game, attacker, defender } = await duel();
    const target = game.ref(110, 110);
    const near = defender.buildUnit(UnitType.City, game.ref(110, 112), {});
    const far = defender.buildUnit(UnitType.City, game.ref(125, 125), {});
    game.addExecution(new RailgunShotExecution(attacker, target));

    // Still charging: nothing is destroyed yet.
    executeTicks(game, 5);
    expect(near.isActive()).toBe(true);

    executeTicks(game, chargeAndFire(game));
    expect(near.isActive()).toBe(false);
    expect(far.isActive()).toBe(true);
  });

  test("shot does not change territory or kill troops", async () => {
    const { game, attacker, defender } = await duel();
    defender.buildUnit(UnitType.City, game.ref(110, 110), {});
    const tilesBefore = defender.numTilesOwned();
    const troopsBefore = defender.troops();
    game.addExecution(new RailgunShotExecution(attacker, game.ref(110, 110)));
    executeTicks(game, chargeAndFire(game));
    expect(defender.numTilesOwned()).toBe(tilesBefore);
    expect(defender.troops()).toBeGreaterThanOrEqual(troopsBefore);
  });

  test("railgun goes on cooldown at launch and cannot fire again", async () => {
    const { game, attacker, railgun } = await duel();
    const target = game.ref(110, 110);
    expect(railgun.isInCooldown()).toBe(false);
    game.addExecution(new RailgunShotExecution(attacker, target));
    executeTicks(game, 3);
    expect(railgun.isInCooldown()).toBe(true);
    expect(attacker.canBuild(UnitType.RailgunShot, target)).toBe(false);

    game.addExecution(new RailgunShotExecution(attacker, target));
    executeTicks(game, 3);
    expect(attacker.units(UnitType.RailgunShot)).toHaveLength(1);
  });

  test("a target out of range is refused, one in range is not", async () => {
    const { game, attacker } = await duel();
    expect(game.config().railgunRange()).toBe(200);
    // (190,190) is about 254 tiles from the railgun at (10,10).
    expect(attacker.canBuild(UnitType.RailgunShot, game.ref(190, 190))).toBe(
      false,
    );
    expect(
      attacker.canBuild(UnitType.RailgunShot, game.ref(110, 110)),
    ).not.toBe(false);
  });

  test("a railgun still under construction is not ready", async () => {
    const { game, attacker, railgun } = await duel();
    railgun.setUnderConstruction(true);
    expect(attacker.canBuild(UnitType.RailgunShot, game.ref(110, 110))).toBe(
      false,
    );
  });

  test("a railgun destroyed during the charge fizzles without error", async () => {
    const { game, attacker, defender, railgun } = await duel();
    const city = defender.buildUnit(UnitType.City, game.ref(110, 110), {});
    game.addExecution(new RailgunShotExecution(attacker, game.ref(110, 110)));
    executeTicks(game, 5);
    railgun.delete();
    expect(() => executeTicks(game, chargeAndFire(game))).not.toThrow();
    expect(city.isActive()).toBe(true);
    expect(attacker.units(UnitType.RailgunShot)).toHaveLength(0);
  });

  test("a teammate's structure in the blast blocks the shot", async () => {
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
    p1.buildUnit(UnitType.Railgun, game.ref(10, 10), {});

    // Control: no teammate structure near the target yet.
    expect(p1.canBuild(UnitType.RailgunShot, game.ref(110, 110))).not.toBe(
      false,
    );
    p2.buildUnit(UnitType.City, game.ref(110, 112), {});
    expect(p1.canBuild(UnitType.RailgunShot, game.ref(110, 110))).toBe(false);
  });

  test("shot destroys a warship at sea", async () => {
    // A 16x16 map: too small for duel()'s blocks, so set it up directly.
    const game = await setup(
      "half_land_half_ocean",
      { infiniteGold: true, instantBuild: true },
      [
        new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
        new PlayerInfo("defender", PlayerType.Human, null, "defender"),
      ],
    );
    const attacker = game.player("attacker");
    const defender = game.player("defender");
    let land: number | null = null;
    let water: number | null = null;
    for (let x = 0; x < game.width(); x++) {
      for (let y = 0; y < game.height(); y++) {
        const t = game.ref(x, y);
        if (land === null && game.isLand(t)) land = t;
        if (water === null && game.isWater(t)) water = t;
      }
    }
    expect(land).not.toBeNull();
    expect(water).not.toBeNull();
    attacker.conquer(land!);
    attacker.buildUnit(UnitType.Railgun, land!, {});
    const ship = defender.buildUnit(UnitType.Warship, water!, {
      patrolTile: water!,
    });
    game.addExecution(new RailgunShotExecution(attacker, water!));
    executeTicks(game, chargeAndFire(game));
    expect(ship.isActive()).toBe(false);
  });

  test("a snapshot taken mid-charge restores and fires identically", async () => {
    const { game, attacker, defender } = await duel();
    const near = defender.buildUnit(UnitType.City, game.ref(110, 112), {});
    defender.buildUnit(UnitType.City, game.ref(125, 125), {});
    game.addExecution(new RailgunShotExecution(attacker, game.ref(110, 110)));
    executeTicks(game, 8);
    const restored = await expectSnapshotRoundTrip(
      game,
      MAP,
      chargeAndFire(game),
    );
    expect(near.isActive()).toBe(false);
    const survivors = restored
      .player("defender")
      .units(UnitType.City)
      .map((u) => game.x(u.tile()));
    expect(survivors).toEqual([125]);
  });
});

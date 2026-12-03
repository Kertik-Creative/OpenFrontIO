import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameID } from "@openfront/engine-api/Schemas";
import {
  intToUnitType,
  unitTypeToInt,
} from "@openfront/engine-lib/game/PackedUnitUpdates";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { constructionExecution, executeTicks } from "./util/utils";

const gameID: GameID = "game_id";
let game: Game;
let attacker: Player;

async function newGame(config: Parameters<typeof setup>[1]) {
  game = await setup("plains", config);
  const info = new PlayerInfo(
    "attacker_id",
    PlayerType.Human,
    null,
    "attacker_id",
  );
  game.addPlayer(info);
  game.addExecution(
    new SpawnExecution(gameID, game.player(info.id).info(), game.ref(1, 1)),
  );
  attacker = game.player("attacker_id");
}

describe("Airfield and Railgun structures", () => {
  beforeEach(async () => {
    await newGame({ infiniteGold: true, instantBuild: true });
  });

  test("airfield can be built", () => {
    constructionExecution(game, attacker, 1, 1, UnitType.Airfield);
    expect(attacker.units(UnitType.Airfield)).toHaveLength(1);
  });

  test("railgun can be built", () => {
    constructionExecution(game, attacker, 1, 1, UnitType.Railgun);
    expect(attacker.units(UnitType.Railgun)).toHaveLength(1);
  });

  test("railgun enters and leaves cooldown", () => {
    constructionExecution(game, attacker, 1, 1, UnitType.Railgun);
    const railgun = attacker.units(UnitType.Railgun)[0];
    expect(railgun.isInCooldown()).toBe(false);
    railgun.launch();
    expect(railgun.isInCooldown()).toBe(true);
    executeTicks(game, game.config().railgunCooldownTicks() + 2);
    expect(railgun.isInCooldown()).toBe(false);
  });

  test("airfield enters and leaves cooldown", () => {
    constructionExecution(game, attacker, 1, 1, UnitType.Airfield);
    const airfield = attacker.units(UnitType.Airfield)[0];
    expect(airfield.isInCooldown()).toBe(false);
    airfield.launch();
    expect(airfield.isInCooldown()).toBe(true);
    executeTicks(game, game.config().airfieldCooldownTicks() + 2);
    expect(airfield.isInCooldown()).toBe(false);
  });
});

describe("Airfield and Railgun rules", () => {
  test("disabledUnits blocks building a railgun but not an airfield", async () => {
    // Control: with nothing disabled the railgun is buildable once spawned.
    await newGame({ infiniteGold: true, instantBuild: true });
    executeTicks(game, 3);
    expect(attacker.canBuild(UnitType.Railgun, game.ref(1, 1))).not.toBe(false);

    await newGame({
      infiniteGold: true,
      instantBuild: true,
      disabledUnits: [UnitType.Railgun],
    });
    executeTicks(game, 3);
    expect(attacker.canBuild(UnitType.Railgun, game.ref(1, 1))).toBe(false);
    expect(attacker.canBuild(UnitType.Airfield, game.ref(1, 1))).not.toBe(
      false,
    );
  });

  test("costs match the spec", async () => {
    await newGame({ infiniteGold: false, instantBuild: true });
    const cost = (t: UnitType) =>
      game.config().unitInfo(t).cost(game, attacker);
    expect(cost(UnitType.Airfield)).toBe(500_000n);
    expect(cost(UnitType.Railgun)).toBe(1_000_000n);
    expect(cost(UnitType.Bomber)).toBe(250_000n);
    expect(cost(UnitType.RailgunShot)).toBe(50_000n);
  });

  test("packed unit types keep stable wire ints", () => {
    const expected: [UnitType, number][] = [
      [UnitType.Airfield, 17],
      [UnitType.Railgun, 18],
      [UnitType.Bomber, 19],
      [UnitType.RailgunShot, 20],
    ];
    for (const [type, int] of expected) {
      expect(unitTypeToInt(type)).toBe(int);
      expect(intToUnitType(int)).toBe(type);
    }
    // Existing ints must not shift.
    expect(unitTypeToInt(UnitType.Factory)).toBe(16);
  });
});

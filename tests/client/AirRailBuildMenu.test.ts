import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  ALL_UNIT_TYPES,
  SPRITE_ALIAS,
  STRUCTURE_TYPES,
} from "../../src/client/render/types/UnitType";

describe("renderer knows the airfield and railgun types", () => {
  test("every new engine unit type name is in the renderer's unit list", () => {
    for (const t of [
      UnitType.Airfield,
      UnitType.Railgun,
      UnitType.Bomber,
      UnitType.RailgunShot,
    ]) {
      expect(ALL_UNIT_TYPES as readonly string[]).toContain(t);
    }
  });

  test("airfield and railgun are structures, bomber and shot are not", () => {
    expect(STRUCTURE_TYPES.has(UnitType.Airfield)).toBe(true);
    expect(STRUCTURE_TYPES.has(UnitType.Railgun)).toBe(true);
    expect(STRUCTURE_TYPES.has(UnitType.Bomber)).toBe(false);
    expect(STRUCTURE_TYPES.has(UnitType.RailgunShot)).toBe(false);
  });

  test("each new type draws with an existing sprite", () => {
    for (const t of [
      UnitType.Airfield,
      UnitType.Railgun,
      UnitType.Bomber,
      UnitType.RailgunShot,
    ]) {
      expect(ALL_UNIT_TYPES as readonly string[]).toContain(SPRITE_ALIAS[t]);
    }
  });
});

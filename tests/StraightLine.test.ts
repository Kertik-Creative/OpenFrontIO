import { straightLine } from "@openfront/engine/game/StraightLine";
import { setup } from "./util/Setup";

describe("straightLine", () => {
  test("is contiguous, passes through the target and continues beyond it", async () => {
    const game = await setup("big_plains");
    const from = game.ref(10, 10);
    const to = game.ref(110, 60);
    const line = straightLine(game, from, to, 18);

    // 100 steps to the target (the major axis) plus 18 beyond.
    expect(line).toHaveLength(118);
    expect(line).toContain(to);
    expect(line).not.toContain(from);
    let prev = from;
    for (const t of line) {
      expect(Math.abs(game.x(t) - game.x(prev))).toBeLessThanOrEqual(1);
      expect(Math.abs(game.y(t) - game.y(prev))).toBeLessThanOrEqual(1);
      prev = t;
    }
  });

  test("is clipped at the map edge", async () => {
    const game = await setup("big_plains");
    const line = straightLine(game, game.ref(10, 10), game.ref(190, 10), 18);
    // The map is 200 wide: the line stops at x = 199.
    expect(line).toHaveLength(189);
    for (const t of line) {
      expect(game.isValidCoord(game.x(t), game.y(t))).toBe(true);
    }
    expect(game.x(line[line.length - 1])).toBe(199);
  });

  test("a target on the start tile heads east instead of throwing", async () => {
    const game = await setup("big_plains");
    const from = game.ref(10, 10);
    const line = straightLine(game, from, from, 5);
    expect(line).toHaveLength(5);
    expect(game.x(line[0])).toBe(11);
    expect(game.y(line[0])).toBe(10);
  });

  test("is deterministic", async () => {
    const game = await setup("big_plains");
    const a = straightLine(game, game.ref(3, 90), game.ref(150, 7), 12);
    const b = straightLine(game, game.ref(3, 90), game.ref(150, 7), 12);
    expect(a).toEqual(b);
  });
});

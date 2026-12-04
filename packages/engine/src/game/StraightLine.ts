import { TileRef } from "@openfront/engine-api/game/GameMap";
import type { Game } from "./Game";

/**
 * Integer Bresenham line from `from` through `to`, continuing `extraBeyond`
 * tiles further along the same heading. Excludes `from`, stops at the map edge,
 * and is fully deterministic. If `to` is `from` there is no heading, so it runs
 * east for `extraBeyond` tiles.
 */
export function straightLine(
  mg: Game,
  from: TileRef,
  to: TileRef,
  extraBeyond: number,
): TileRef[] {
  const x0 = mg.x(from);
  const y0 = mg.y(from);
  let x1 = mg.x(to);
  const y1 = mg.y(to);
  const degenerate = x0 === x1 && y0 === y1;
  if (degenerate) x1 = x0 + 1;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  // Every iteration advances the major axis by exactly one tile.
  const steps = (degenerate ? 0 : Math.max(dx, dy)) + extraBeyond;

  const line: TileRef[] = [];
  let x = x0;
  let y = y0;
  let err = dx - dy;
  for (let i = 0; i < steps; i++) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
    if (!mg.isValidCoord(x, y)) break;
    line.push(mg.ref(x, y));
  }
  return line;
}

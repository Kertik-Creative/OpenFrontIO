import { TileRef } from "@openfront/engine-api/game/GameMap";
import type { Game } from "./Game";
import { straightLine } from "./StraightLine";

export interface BomberPlan {
  /** Every tile of the flight, starting at the airfield. */
  full: TileRef[];
  /** One point per tick (every bomberSpeed() tiles of `full`): SAM targeting reads indices as ticks. */
  trajectory: TileRef[];
  /** Indices into `full` where a bomb falls, ascending, all inside the map. */
  drops: number[];
}

/**
 * The flight of one sortie: a straight line from the airfield through the target
 * and past it, with bomberBombCount() bombs bomberBombSpacing() tiles apart,
 * centred on the target.
 */
export function bomberPlan(mg: Game, from: TileRef, dst: TileRef): BomberPlan {
  const cfg = mg.config();
  const count = cfg.bomberBombCount();
  const spacing = cfg.bomberBombSpacing();
  const speed = cfg.bomberSpeed();

  const full = [
    from,
    ...straightLine(mg, from, dst, Math.ceil(count / 2) * spacing),
  ];
  const dstIndex = Math.max(0, full.indexOf(dst));
  const first = Math.max(1, dstIndex - Math.floor(count / 2) * spacing);
  const drops: number[] = [];
  for (let i = 0; i < count; i++) {
    const d = first + i * spacing;
    if (d < full.length) drops.push(d);
  }

  const trajectory: TileRef[] = [];
  for (let i = 0; ; i++) {
    const idx = Math.min(i * speed, full.length - 1);
    trajectory.push(full[idx]);
    if (idx === full.length - 1) break;
  }
  return { full, trajectory, drops };
}

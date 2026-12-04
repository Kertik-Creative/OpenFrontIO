import { TileRef } from "@openfront/engine-api/game/GameMap";
import { Structures, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  zInt,
  zPlayerRef,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/**
 * One railgun shot: claims the nearest ready Railgun (cooldown starts at once),
 * charges for railgunChargeTicks(), then instantly destroys structures and ships
 * within railgunBlastRadius() of the target. It changes no territory, kills no
 * troops and cannot be intercepted. If the railgun is destroyed or captured
 * during the charge, the shot fizzles.
 */
export class RailgunShotExecution implements Execution {
  private active = true;
  private mg: Game;
  private shot: Unit | null = null;
  private railgun: Unit | null = null;
  private ticksLeft = 0;

  constructor(
    private player: Player,
    private dst: TileRef,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    this.ticksLeft = mg.config().railgunChargeTicks();
  }

  tick(ticks: number): void {
    if (this.shot === null) {
      const spawn = this.player.canBuild(UnitType.RailgunShot, this.dst);
      if (spawn === false) {
        console.warn("cannot fire railgun shot");
        this.active = false;
        return;
      }
      this.railgun =
        this.player.units(UnitType.Railgun).find((r) => r.tile() === spawn) ??
        null;
      this.shot = this.player.buildUnit(UnitType.RailgunShot, spawn, {
        targetTile: this.dst,
      });
      this.railgun?.launch();
      return;
    }

    if (!this.shot.isActive()) {
      this.active = false;
      return;
    }
    if (
      this.railgun === null ||
      !this.railgun.isActive() ||
      this.railgun.owner() !== this.player
    ) {
      this.shot.delete(false);
      this.active = false;
      return;
    }
    if (this.ticksLeft > 0) {
      this.ticksLeft--;
      return;
    }
    this.fire();
    this.shot.delete(false);
    this.active = false;
  }

  private fire(): void {
    const mg = this.mg;
    const radius = mg.config().railgunBlastRadius();
    const radiusSq = radius * radius;
    for (const unit of mg.units()) {
      const type = unit.type();
      const hittable =
        Structures.has(type) ||
        type === UnitType.Warship ||
        type === UnitType.TransportShip ||
        type === UnitType.TradeShip;
      if (!hittable) continue;
      if (mg.euclideanDistSquared(this.dst, unit.tile()) >= radiusSq) continue;
      // As with nukes, a friendly's unit dies without crediting the shooter.
      const friendly = this.player.isFriendly(unit.owner(), true);
      unit.delete(true, friendly ? undefined : this.player);
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return RailgunShotExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      dst: this.dst,
      shot: w.unitOrNull(this.shot),
      railgun: w.unitOrNull(this.railgun),
      ticksLeft: this.ticksLeft,
    });
  }

  restoreSnapshot(s: RailgunShotState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.shot = r.unitOrNull(s.shot);
    this.railgun = r.unitOrNull(s.railgun);
    this.ticksLeft = s.ticksLeft;
  }
}

const RailgunShotStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  shot: zRef().nullable(),
  railgun: zRef().nullable(),
  ticksLeft: zInt(),
});
type RailgunShotState = z.infer<typeof RailgunShotStateSchema>;

export const RailgunShotExecutionSnapshot = execSnapshotType({
  name: "RailgunShot",
  version: 1,
  schema: RailgunShotStateSchema,
  cls: () => RailgunShotExecution,
});

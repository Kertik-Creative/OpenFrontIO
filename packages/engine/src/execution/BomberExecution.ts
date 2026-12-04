import { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  zInt,
  zPlayerRef,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { BomberPlan, bomberPlan } from "../game/BomberPlan";
import { Execution, Game, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

// Things in the air, and missiles, are not hit by bombs.
const NOT_BOMBED: ReadonlySet<UnitType> = new Set([
  UnitType.AtomBomb,
  UnitType.HydrogenBomb,
  UnitType.MIRVWarhead,
  UnitType.MIRV,
  UnitType.SAMMissile,
  UnitType.Bomber,
  UnitType.RailgunShot,
]);

/**
 * One bombing sortie from the nearest ready Airfield (its cooldown starts at
 * launch). The bomber flies a straight line through the target and drops its
 * bombs along it; each bomb destroys units near it and costs the owner of the
 * land it falls on a share of their troops, without changing territory. SAM
 * launchers can shoot the bomber down. Bombing an ally's land breaks the
 * alliance. Losing the airfield mid-flight does not stop the run.
 */
export class BomberExecution implements Execution {
  private active = true;
  private mg: Game;
  private bomber: Unit | null = null;
  private src: TileRef | null = null;
  private plan: BomberPlan | null = null;
  private index = 0;

  constructor(
    private player: Player,
    private dst: TileRef,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.bomber === null) {
      const spawn = this.player.canBuild(UnitType.Bomber, this.dst);
      if (spawn === false) {
        console.warn("cannot launch bomber");
        this.active = false;
        return;
      }
      this.src = spawn;
      this.plan = bomberPlan(this.mg, spawn, this.dst);
      this.bomber = this.player.buildUnit(UnitType.Bomber, spawn, {
        targetTile: this.dst,
        // A copy: the unit owns its trajectory, the plan is ours.
        trajectory: [...this.plan.trajectory],
      });
      this.player
        .units(UnitType.Airfield)
        .find((a) => a.tile() === spawn)
        ?.launch();
      return;
    }

    // Shot down (or otherwise removed).
    if (!this.bomber.isActive()) {
      this.active = false;
      return;
    }

    // Set at launch, and rebuilt from the launch tile by restoreSnapshot.
    const plan = this.plan!;
    const speed = this.mg.config().bomberSpeed();

    const next = this.index + 1;
    this.index = next;
    this.bomber.move(plan.trajectory[next]);
    this.bomber.setTrajectoryIndex(next);
    // Everything the bomber flew over this tick, in order.
    for (const d of plan.drops) {
      if (d > (next - 1) * speed && d <= next * speed) {
        this.drop(plan.full[d]);
      }
    }
    if (next >= plan.trajectory.length - 1) {
      this.bomber.delete(false);
      this.active = false;
    }
  }

  private drop(tile: TileRef): void {
    const mg = this.mg;
    const cfg = mg.config();
    const owner = mg.owner(tile);
    if (owner.isPlayer() && owner !== this.player) {
      const alliance = this.player.allianceWith(owner);
      if (alliance !== null) {
        this.player.breakAlliance(alliance);
      }
      owner.updateRelation(this.player, -100);
      if (!this.player.isOnSameTeam(owner)) {
        owner.removeTroops(
          Math.floor((owner.troops() * cfg.bomberTroopLossPercent()) / 100),
        );
      }
    }

    const radius = cfg.bomberBlastRadius();
    const radiusSq = radius * radius;
    for (const unit of mg.units()) {
      if (NOT_BOMBED.has(unit.type())) continue;
      if (mg.euclideanDistSquared(tile, unit.tile()) >= radiusSq) continue;
      // As with nukes, a friendly's unit dies without crediting the bomber.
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
    return BomberExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      dst: this.dst,
      src: this.src,
      bomber: w.unitOrNull(this.bomber),
      index: this.index,
    });
  }

  restoreSnapshot(s: BomberState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.src = s.src;
    this.plan = s.src === null ? null : bomberPlan(r.game, s.src, s.dst);
    this.bomber = r.unitOrNull(s.bomber);
    this.index = s.index;
  }
}

const BomberStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  src: zInt().nullable(),
  bomber: zRef().nullable(),
  index: zInt(),
});
type BomberState = z.infer<typeof BomberStateSchema>;

export const BomberExecutionSnapshot = execSnapshotType({
  name: "Bomber",
  version: 1,
  schema: BomberStateSchema,
  cls: () => BomberExecution,
});

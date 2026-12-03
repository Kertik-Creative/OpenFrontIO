import { zRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

export class RailgunExecution implements Execution {
  private active = true;
  private mg: Game;
  private railgun: Unit;

  constructor(railgun: Unit) {
    this.railgun = railgun;
  }

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.railgun.isUnderConstruction()) {
      return;
    }

    if (!this.railgun.isActive()) {
      this.active = false;
      return;
    }

    // frontTime is the time the earliest missile fired.
    const frontTime = this.railgun.missileTimerQueue()[0];
    if (frontTime === undefined) {
      return;
    }

    const cooldown =
      this.mg.config().railgunCooldownTicks() - (this.mg.ticks() - frontTime);

    if (cooldown <= 0) {
      this.railgun.reloadMissile();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return RailgunExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      railgun: w.unit(this.railgun),
    });
  }

  restoreSnapshot(s: RailgunState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.railgun = r.unit(s.railgun);
  }
}

const RailgunStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  railgun: zRef(),
});
type RailgunState = z.infer<typeof RailgunStateSchema>;

export const RailgunExecutionSnapshot = execSnapshotType({
  name: "Railgun",
  version: 1,
  schema: RailgunStateSchema,
  cls: () => RailgunExecution,
});

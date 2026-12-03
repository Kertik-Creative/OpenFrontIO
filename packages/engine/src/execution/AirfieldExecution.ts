import { zRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

export class AirfieldExecution implements Execution {
  private active = true;
  private mg: Game;
  private airfield: Unit;

  constructor(airfield: Unit) {
    this.airfield = airfield;
  }

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.airfield.isUnderConstruction()) {
      return;
    }

    if (!this.airfield.isActive()) {
      this.active = false;
      return;
    }

    // frontTime is the time the earliest missile fired.
    const frontTime = this.airfield.missileTimerQueue()[0];
    if (frontTime === undefined) {
      return;
    }

    const cooldown =
      this.mg.config().airfieldCooldownTicks() - (this.mg.ticks() - frontTime);

    if (cooldown <= 0) {
      this.airfield.reloadMissile();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return AirfieldExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      airfield: w.unit(this.airfield),
    });
  }

  restoreSnapshot(s: AirfieldState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.airfield = r.unit(s.airfield);
  }
}

const AirfieldStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  airfield: zRef(),
});
type AirfieldState = z.infer<typeof AirfieldStateSchema>;

export const AirfieldExecutionSnapshot = execSnapshotType({
  name: "Airfield",
  version: 1,
  schema: AirfieldStateSchema,
  cls: () => AirfieldExecution,
});

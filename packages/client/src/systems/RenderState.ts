import {
  advanceFlight,
  clamp,
  getPlane,
  lerp,
  lerpAngle,
  lerpVec3,
  type BulletState,
  type PlayerState,
  type Snapshot,
  type Vec3
} from '@classroom-arena/shared';

export interface DisplayPlayer extends PlayerState {
  input: { throttle: number; pitch: number; yaw: number; roll: number };
}

const JITTER_DELAY_MS = 80;
const MAX_BUFFER = 24;

/** 快照抖动缓冲 + 本机短时外推/远端插值。 */
export class RenderStateSystem {
  private buffer: Snapshot[] = [];
  private localId = '';
  private latest: Snapshot | null = null;
  private display = new Map<string, DisplayPlayer>();
  private lastInput: { throttle: number; pitch: number; yaw: number; roll: number } = {
    throttle: 0, pitch: 0, yaw: 0, roll: 0
  };

  configureLocal(playerId: string): void {
    this.localId = playerId;
    this.reset();
  }

  reset(): void {
    this.buffer = [];
    this.latest = null;
    this.display.clear();
  }

  setLocalInput(input: { throttle: number; pitch: number; yaw: number; roll: number }): void {
    this.lastInput = input;
  }

  push(snapshot: Snapshot): void {
    this.latest = snapshot;
    this.buffer.push(snapshot);
    if (this.buffer.length > MAX_BUFFER) this.buffer.shift();
  }

  take(serverNow: number): Snapshot | null {
    const target = serverNow - JITTER_DELAY_MS;
    let ready: Snapshot | null = null;
    while (this.buffer.length > 0 && this.buffer[0].serverTime <= target) {
      ready = this.buffer.shift()!;
    }
    if (!ready && this.buffer.length > 2) {
      ready = this.buffer.shift()!;
    }
    return ready;
  }

  update(dt: number): void {
    const snapshot = this.latest;
    if (!snapshot) return;
    const seen = new Set<string>();
    for (const state of snapshot.players) {
      seen.add(state.id);
      const current = this.display.get(state.id);
      if (!current) {
        this.display.set(state.id, { ...state, input: { ...this.lastInput } });
        continue;
      }
      const isLocal = state.id === this.localId;
      const t = clamp(dt * (isLocal ? 18 : 12), 0, 1);
      const position = lerpVec3(current.position, state.position, t);
      const rotation: Vec3 = [
        lerpAngle(current.rotation[0], state.rotation[0], t),
        lerpAngle(current.rotation[1], state.rotation[1], t),
        lerpAngle(current.rotation[2], state.rotation[2], t)
      ];
      const speed = lerp(current.speed, state.speed, t);
      const hp = lerp(current.hp, state.hp, t);
      const merged: DisplayPlayer = {
        ...state, position, rotation, speed, hp,
        input: isLocal ? { ...this.lastInput } : current.input
      };
      if (isLocal && !state.parked && state.alive) {
        const body = {
          position: [...position] as Vec3,
          rotation: [...rotation] as Vec3,
          velocity: [...state.velocity] as Vec3,
          speed,
          parked: false
        };
        advanceFlight(body, merged.input, getPlane('sparrow'), Math.min(dt, 0.03));
        // 预测仅用于平滑视觉，限制偏移避免与权威位置脱节
        const drift: Vec3 = [
          body.position[0] - state.position[0],
          body.position[1] - state.position[1],
          body.position[2] - state.position[2]
        ];
        const driftLen = Math.hypot(...drift);
        if (driftLen < 1.4) {
          merged.position = [
            lerp(state.position[0], body.position[0], 0.35),
            lerp(state.position[1], body.position[1], 0.35),
            lerp(state.position[2], body.position[2], 0.35)
          ];
          merged.rotation = body.rotation;
        }
      }
      this.display.set(state.id, merged);
    }
    for (const id of this.display.keys()) {
      if (!seen.has(id)) this.display.delete(id);
    }
  }

  getPlayers(): DisplayPlayer[] {
    return [...this.display.values()];
  }

  getBullets(): BulletState[] {
    return this.latest?.bullets ?? [];
  }
}

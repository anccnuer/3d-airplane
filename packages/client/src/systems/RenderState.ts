import {
  advanceFlight,
  clamp,
  createFlightBody,
  forwardFromQuat,
  getPlane,
  lerp,
  lerpVec3,
  quatNormalize,
  quatSlerp,
  type BulletState,
  type FlightBody,
  type PlayerState,
  type Quat,
  type Snapshot,
  type Vec3
} from '@classroom-arena/shared';

export interface DisplayPlayer extends PlayerState {
  input: { throttle: number; pitch: number; yaw: number; roll: number };
  /** 由四元数导出的派生朝向（渲染用）。 */
  forward: Vec3;
}

const JITTER_DELAY_MS = 80;
const MAX_BUFFER = 24;
/** 本机预测的最大漂移（m）：超过则放弃预测回弹到权威位置。 */
const MAX_PREDICTION_DRIFT = 1.4;

interface PredictionState extends FlightBody {
  /** 用于与服务器对账的历史预测位置。 */
  tick: number;
}

/** 快照抖动缓冲 + 本机短时外推/远端插值。 */
export class RenderStateSystem {
  private buffer: Snapshot[] = [];
  private localId = '';
  private localPlaneId = 'sparrow';
  private latest: Snapshot | null = null;
  private display = new Map<string, DisplayPlayer>();
  private lastInput: { throttle: number; pitch: number; yaw: number; roll: number } = {
    throttle: 0, pitch: 0, yaw: 0, roll: 0
  };
  private localPrediction: PredictionState | null = null;
  private lastSnapshotKey = '';

  configureLocal(playerId: string, planeId = 'sparrow'): void {
    this.localId = playerId;
    this.localPlaneId = planeId;
    this.reset();
  }

  reset(): void {
    this.buffer = [];
    this.latest = null;
    this.display.clear();
    this.localPrediction = null;
  }

  setLocalInput(input: { throttle: number; pitch: number; yaw: number; roll: number }): void {
    this.lastInput = input;
  }

  push(snapshot: Snapshot): void {
    this.latest = snapshot;
    this.buffer.push(snapshot);
    if (this.buffer.length > MAX_BUFFER) this.buffer.shift();
  }

  /** 返回最新的可用快照（不消费插值缓冲，避免破坏远端插值所需的历史帧）。 */
  take(_serverNow: number): Snapshot | null {
    return this.latest;
  }

  /** 渲染时刻（服务器时间）对应的插值延迟：留足抖动余量，远端玩家取两帧之间的插值。 */
  private renderTime(serverNow: number): number {
    return serverNow - JITTER_DELAY_MS;
  }

  /** 在缓冲中找到包裹 renderT 的前后两个快照，返回插值权重（0..1）。 */
  private bracket(renderT: number): { from: Snapshot; to: Snapshot; alpha: number } | null {
    if (this.buffer.length === 0) return null;
    // 只使用已经到达的样本；若渲染时间早于最早样本，则钳到最早样本
    if (renderT <= this.buffer[0].serverTime) return { from: this.buffer[0], to: this.buffer[0], alpha: 0 };
    for (let i = 0; i < this.buffer.length - 1; i += 1) {
      const a = this.buffer[i];
      const b = this.buffer[i + 1];
      if (renderT >= a.serverTime && renderT <= b.serverTime) {
        const span = Math.max(1, b.serverTime - a.serverTime);
        return { from: a, to: b, alpha: clamp((renderT - a.serverTime) / span, 0, 1) };
      }
    }
    const last = this.buffer[this.buffer.length - 1];
    return { from: last, to: last, alpha: 0 };
  }

  update(dt: number, serverNow?: number): void {
    const snapshot = this.latest;
    if (!snapshot) return;
    // 清理过期缓冲：保留渲染时刻前 1 秒起的样本
    const now = serverNow ?? snapshot.serverTime;
    const renderT = this.renderTime(now);
    while (this.buffer.length > 4 && this.buffer[0].serverTime < renderT - 1000) this.buffer.shift();
    const pair = this.bracket(renderT);

    const seen = new Set<string>();
    for (const state of snapshot.players) {
      seen.add(state.id);
      const current = this.display.get(state.id);
      if (!current) {
        this.display.set(state.id, this.toDisplay(state, state.position, state.orientation, state.speed, state.hp, { ...this.lastInput }));
        continue;
      }
      const isLocal = state.id === this.localId;
      if (isLocal && !state.parked && state.alive) {
        const predicted = this.predictLocal(state, dt);
        if (predicted) {
          this.display.set(state.id, predicted);
          continue;
        }
      }
      // 远端：在两个相邻快照间按时间插值；本机退回预测时也走同一路径但用更高响应
      const from = pair?.from.players.find((p) => p.id === state.id) ?? state;
      const to = pair?.to.players.find((p) => p.id === state.id) ?? state;
      const alpha = pair?.alpha ?? 0;
      const lerpAlpha = pair ? alpha : clamp(dt * 14, 0, 1);
      const position = lerpVec3(from.position, to.position, lerpAlpha);
      const orientation = quatSlerp(from.orientation, to.orientation, lerpAlpha);
      const speed = lerp(from.speed, to.speed, lerpAlpha);
      const hp = lerp(state.hp, current.hp, 0.3);
      this.display.set(state.id, this.toDisplay(state, position, orientation, speed, hp,
        isLocal ? { ...this.lastInput } : current.input));
    }
    for (const id of this.display.keys()) {
      if (!seen.has(id)) this.display.delete(id);
    }
  }

  private toDisplay(
    state: PlayerState,
    position: Vec3,
    orientation: Quat,
    speed: number,
    hp: number,
    input: DisplayPlayer['input']
  ): DisplayPlayer {
    const q = quatNormalize(orientation);
    return {
      ...state,
      position, orientation: q, speed, hp, input,
      forward: forwardFromQuat(q)
    };
  }

  /**
   * 本机预测：用服务器快照作为种子，按真实机型推进 dt 的飞行模型，并平滑贴近权威位置。
   * 预测仅用于视觉平滑：偏移过大时放弃预测，直接跟随服务器状态。
   */
  private predictLocal(state: PlayerState, dt: number): DisplayPlayer | null {
    const plane = getPlane(this.localPlaneId);
    if (!this.localPrediction) {
      this.localPrediction = {
        ...createFlightBody(state.position, [0, 0, 0], false),
        orientation: quatNormalize(state.orientation),
        velocity: [...state.velocity] as Vec3,
        speed: state.speed,
        throttle: state.throttle,
        tick: state.respawnAt
      };
    }
    const pred = this.localPrediction;
    // 每个新快照才重新锚定一次，避免同快照重复推进
    const key = `${state.position[0].toFixed(3)},${state.position[1].toFixed(3)},${state.position[2].toFixed(3)},${state.speed.toFixed(3)}`;
    if (key !== this.lastSnapshotKey) {
      this.lastSnapshotKey = key;
      pred.orientation = quatNormalize(state.orientation);
    }

    // 以权威位置为锚点向前推进；误差通过漂移限制处理
    pred.position = [...state.position] as Vec3;
    pred.velocity = [...state.velocity] as Vec3;
    pred.speed = state.speed;
    pred.throttle = state.throttle;
    advanceFlight(pred, this.lastInput, plane, Math.min(dt, 0.03));
    const drift: Vec3 = [
      pred.position[0] - state.position[0],
      pred.position[1] - state.position[1],
      pred.position[2] - state.position[2]
    ];
    const driftLen = Math.hypot(...drift);
    if (driftLen > MAX_PREDICTION_DRIFT) {
      this.localPrediction = null;
      return null;
    }
    const blended: Vec3 = [
      lerp(state.position[0], pred.position[0], 0.35),
      lerp(state.position[1], pred.position[1], 0.35),
      lerp(state.position[2], pred.position[2], 0.35)
    ];
    return this.toDisplay(state, blended, pred.orientation, pred.speed, state.hp, { ...this.lastInput });
  }

  getPlayers(): DisplayPlayer[] {
    return [...this.display.values()];
  }

  getBullets(): BulletState[] {
    return this.latest?.bullets ?? [];
  }
}

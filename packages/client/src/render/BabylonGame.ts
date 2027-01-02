import {
  CAMPUS,
  CAMERA_SOLIDS,
  CLASSROOM_ROOM,
  PLAYER_COLORS,
  TICK_RATE,
  WINDOW_OPENING,
  clamp,
  getPlane,
  lerp,
  quatRotateVec,
  rollFromQuat,
  upFromQuat,
  type Aabb,
  type GameEvent,
  type PlayerState,
  type RoomInfo,
  type Snapshot,
  type Vec3
} from '@classroom-arena/shared';
import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { InputSystem } from '../systems/Input';
import { RenderStateSystem, type DisplayPlayer } from '../systems/RenderState';
import { Assets, spinPropellers, type PlaneInstance } from './Assets';
import { Effects } from './Effects';
import { applyDaylight, attachPostProcess } from './SceneBuilder';
import type { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import type { GameMode } from './Engine';
import { audio } from '../systems/Audio';

export interface HudState {
  hp: number;
  maxHp: number;
  speed: number;
  altitude: number;
  score: number;
  kills: number;
  alive: boolean;
  respawnIn: number;
  invulnerable: boolean;
  parked: boolean;
  timeLeft: number;
  /** 油门 0..1 */
  throttle: number;
  /** 俯仰角（度，机头向上为正） */
  pitchDeg: number;
  /** 滚转角（度，右滚为正） */
  rollDeg: number;
  /** 本机朝向（用于旋转雷达） */
  yawDeg: number;
  /** 失速提示 */
  stalled: boolean;
}

export interface TargetHint {
  screenX: number;
  screenY: number;
  distance: number;
  leadX: number;
  leadY: number;
  onScreen: boolean;
}

export interface BabylonGameCallbacks {
  sendInput: (input: Omit<import('@classroom-arena/shared').InputCommand, 'type'>) => void;
  onHud: (hud: HudState) => void;
  serverNow: () => number;
}

/** 目标最大锁定距离（m）。 */
const LOCK_RANGE = 70;
/** 锁定目标偏离准星的最大角度余弦值（约 28°）。 */
const LOCK_COS = Math.cos(28 * Math.PI / 180);

const CAMERA_RADIUS = 0.35;
/** 相机在机尾后上方的偏移（机体坐标系，米）。 */
const CAMERA_OFFSET_OUTDOOR = new Vector3(0, 1.7, -4.2);
const CAMERA_OFFSET_ROOM = new Vector3(0, 1.1, -2.6);
/** 速度带来 FOV 变化：低速 62°，高速 74°。 */
const FOV_IDLE = 64;
const FOV_FAST = 76;
const FOV_SPEED_REF = 22;

interface PlaneView {
  instance: PlaneInstance;
  planeId: string;
  color: string;
  state: DisplayPlayer;
}

function rayAabbDistance(origin: Vec3, target: Vector3, box: Aabb): number | null {
  const dx = target.x - origin[0];
  const dy = target.y - origin[1];
  const dz = target.z - origin[2];
  const length = Math.hypot(dx, dy, dz);
  if (length < 1e-6) return null;
  const direction: Vec3 = [dx / length, dy / length, dz / length];
  const axes: Array<[number, number, number, number]> = [
    [origin[0], direction[0], box.min[0], box.max[0]],
    [origin[1], direction[1], box.min[1], box.max[1]],
    [origin[2], direction[2], box.min[2], box.max[2]]
  ];
  let near = 0;
  let far = length;
  for (const [start, step, min, max] of axes) {
    if (Math.abs(step) < 1e-8) {
      if (start < min || start > max) return null;
      continue;
    }
    let enter = (min - start) / step;
    let exit = (max - start) / step;
    if (enter > exit) [enter, exit] = [exit, enter];
    if (enter > near) near = enter;
    if (exit < far) far = exit;
    if (near > far) return null;
  }
  return near;
}

export class BabylonGame implements GameMode {
  private readonly scene: Scene;
  private readonly camera: FreeCamera;
  private readonly input: InputSystem;
  private readonly renderState = new RenderStateSystem();
  private readonly effects: Effects;
  private readonly planes = new Map<string, PlaneView>();
  private readonly metadata = new Map<string, { planeId: string; color: string }>();
  roomInfo: RoomInfo | null = null;
  private localId = '';
  private hudAccumulator = 0;
  private inputAccumulator = 0;
  private inputTick = 0;
  private lastLocalState: PlayerState | null = null;
  private readonly cameraLookTarget = new Vector3();
  private readonly cameraUp = new Vector3(0, 1, 0);
  private cameraFov = FOV_IDLE;
  private readonly pipeline: DefaultRenderingPipeline;

  constructor(
    canvas: HTMLCanvasElement,
    scene: Scene,
    private readonly assets: Assets,
    private readonly callbacks: BabylonGameCallbacks
  ) {
    this.scene = scene;
    applyDaylight(scene);
    this.camera = new FreeCamera('game-camera', new Vector3(0, 5, 14), this.scene);
    this.camera.fov = 68 * Math.PI / 180;
    this.camera.minZ = 0.05;
    this.camera.maxZ = 400;
    this.scene.activeCamera = this.camera;
    this.pipeline = attachPostProcess(scene, this.camera);
    this.effects = new Effects(assets);
    this.input = new InputSystem(canvas);
  }

  setLocalPlayer(playerId: string): void {
    if (this.localId === playerId) return;
    this.localId = playerId;
    this.renderState.configureLocal(playerId, this.localPlaneId());
    this.input.resetMotion();
    this.lastLocalState = null;
  }

  private localPlaneId(): string {
    return this.roomInfo?.players.find((player) => player.id === this.localId)?.planeId ?? 'sparrow';
  }

  setRoomInfo(room: RoomInfo): void {
    this.roomInfo = room;
    room.players.forEach((player, index) => {
      this.metadata.set(player.id, {
        planeId: player.planeId,
        color: PLAYER_COLORS[index % PLAYER_COLORS.length]
      });
    });
    if (this.localId) this.renderState.configureLocal(this.localId, this.localPlaneId());
  }

  applySnapshot(snapshot: Snapshot): void {
    this.renderState.push(snapshot);
  }

  /** 本机机型（用于预测与 HUD 最大血量）。 */
  setLocalPlane(planeId: string): void {
    this.renderState.configureLocal(this.localId, planeId);
  }

  handleEvents(events: GameEvent[]): void {
    this.effects.handleEvents(events);
    for (const event of events) {
      if (event.type === 'hit') audio.hit();
      else if (event.type === 'kill') audio.kill();
      else if (event.type === 'collision') audio.collision();
    }
  }

  /** 输入系统（供暂停/设置使用）。 */
  get inputSystem(): InputSystem {
    return this.input;
  }

  /** 每帧由 AppEngine 调用：发送输入、推进渲染状态、同步场景与 HUD。 */
  update(dt: number): void {
    this.inputAccumulator += dt;
    const interval = 1 / TICK_RATE;
    while (this.inputAccumulator >= interval) {
      this.inputAccumulator -= interval;
      this.inputTick += 1;
      const input = this.input.sample(this.inputTick, this.inputTick, interval);
      this.renderState.setLocalInput(input);
      this.callbacks.sendInput(input);
      if (input.fire && this.inputTick % 6 === 0) audio.fire();
    }

    const serverNow = this.callbacks.serverNow();
    const ready = this.renderState.take(serverNow);
    if (ready) this.effects.syncBullets(ready.bullets);
    this.renderState.update(dt, serverNow);
    this.syncPlanes(dt);
    this.effects.update(dt);
    this.updateCamera(dt);

    const localState = this.renderState.getPlayers().find((player) => player.id === this.localId);
    if (localState) {
      const plane = getPlane(this.localPlaneId());
      audio.setEngine(localState.speed / plane.maxSpeed, localState.alive && !localState.parked);
    }

    this.hudAccumulator += dt;
    if (this.hudAccumulator >= 0.1) {
      this.hudAccumulator = 0;
      this.callbacks.onHud(this.buildHud());
    }
  }

  private syncPlanes(dt: number): void {
    const players = this.renderState.getPlayers();
    const seen = new Set<string>();
    const now = this.callbacks.serverNow();
    for (const state of players) {
      seen.add(state.id);
      const meta = this.metadata.get(state.id);
      const planeId = meta?.planeId ?? 'sparrow';
      const color = meta?.color ?? PLAYER_COLORS[0];
      let view = this.planes.get(state.id);
      if (!view || view.planeId !== planeId) {
        view?.instance.dispose();
        const instance = this.assets.createPlane(planeId);
        if (!instance) continue;
        view = { instance, planeId, color, state };
        this.planes.set(state.id, view);
      }
      view.state = state;
      const invulnerable = now < state.invulnerableUntil;
      view.instance.root.setEnabled(state.alive && (!invulnerable || Math.floor(now / 140) % 2 === 0));
      view.instance.root.position.set(...state.position);
      const root = view.instance.root;
      if (!root.rotationQuaternion) root.rotationQuaternion = new Quaternion();
      const q = state.orientation;
      root.rotationQuaternion.set(q[0], q[1], q[2], q[3]);
      if (state.alive) {
        spinPropellers(view.instance.propellers, dt * (8 + state.speed * 0.8));
      }
    }
    for (const [id, view] of this.planes) {
      if (seen.has(id)) continue;
      view.instance.dispose();
      this.planes.delete(id);
    }
  }

  /** 追尾视角：相机位于机尾后上方并跟随滚转；速度与加速时拉近 FOV。 */
  private updateCamera(dt: number): void {
    const local = this.planes.get(this.localId) ?? this.planes.values().next().value as PlaneView | undefined;
    if (!local) return;
    const state = local.state;
    const forward = state.forward;
    const [room] = [CLASSROOM_ROOM];
    const insideRoom = state.position[0] > room.min[0] && state.position[0] < room.max[0] &&
      state.position[1] > room.min[1] && state.position[1] < room.max[1] &&
      state.position[2] > room.min[2] && state.position[2] < room.max[2];
    // 起飞走廊：刚穿出南墙窗洞的 0.8m 内仍按室内相机处理，避免切换瞬间相机扫过窗框。
    // 只有「在教室内」或「正在穿窗」才使用室内约束；飞到窗外任何其他地方都必须用室外追尾相机，
    // 否则相机被钉在教室里而飞机飞远（放风筝）。
    const inExitCorridor = forward[2] > 0.2 &&
      state.position[0] >= WINDOW_OPENING.xMin && state.position[0] <= WINDOW_OPENING.xMax &&
      state.position[1] >= WINDOW_OPENING.yMin && state.position[1] <= WINDOW_OPENING.yMax &&
      state.position[2] > WINDOW_OPENING.zMax && state.position[2] <= WINDOW_OPENING.zMax + 0.8;
    const roomPhase = insideRoom || inExitCorridor;
    const outdoor = !roomPhase;

    const q = state.orientation;
    const right = quatRotateVec(q, [1, 0, 0]);
    const up = upFromQuat(q);
    const offset = outdoor ? CAMERA_OFFSET_OUTDOOR : CAMERA_OFFSET_ROOM;
    // 追尾偏移在机体坐标系中计算，再由相机滚转进一步跟随
    const desired = new Vector3(
      clamp(state.position[0] - forward[0] * offset.z * -1 + right[0] * offset.x + up[0] * offset.y, -CAMPUS.width / 2 + 1, CAMPUS.width / 2 - 1),
      clamp(state.position[1] - forward[1] * offset.z * -1 + right[1] * offset.x + up[1] * offset.y, 1, CAMPUS.height - 1),
      clamp(state.position[2] - forward[2] * offset.z * -1 + right[2] * offset.x + up[2] * offset.y, -CAMPUS.depth / 2 + 1, CAMPUS.depth / 2 - 1)
    );
    if (roomPhase) {
      desired.x = clamp(desired.x, room.min[0] + 0.6, room.max[0] - 0.6);
      desired.y = clamp(desired.y, room.min[1] + 0.6, room.max[1] - 0.55);
      desired.z = clamp(desired.z, room.min[2] + 0.6, room.max[2] - 0.95);
    }
    const look = new Vector3(
      state.position[0] + forward[0] * 6,
      state.position[1] + forward[1] * 6 + 0.5,
      state.position[2] + forward[2] * 6
    );
    const resolved = this.resolveCamera(state.position, desired);
    const follow = 1 - Math.exp(-dt * 20);
    Vector3.LerpToRef(this.camera.position, resolved, follow, this.camera.position);
    // 平滑插值后再约束一次，防止相机扫过墙体或窗框
    const constrained = this.resolveCamera(state.position, this.camera.position);
    this.camera.position.copyFrom(constrained);
    if (this.cameraLookTarget.lengthSquared() === 0) {
      this.cameraLookTarget.copyFrom(look);
    } else {
      Vector3.LerpToRef(this.cameraLookTarget, look, follow, this.cameraLookTarget);
    }
    // 相机上向量：按比例跟随机体滚转（默认 0.85），既看得出侧倾又不至于眩晕
    const bank = 0.85;
    this.cameraUp.set(
      lerp(this.cameraUp.x, lerp(0, up[0], bank) + (1 - bank) * 0, Math.min(1, dt * 10)),
      lerp(this.cameraUp.y, lerp(1, up[1], bank), Math.min(1, dt * 10)),
      lerp(this.cameraUp.z, lerp(0, up[2], bank), Math.min(1, dt * 10))
    );
    this.cameraUp.normalize();
    this.camera.upVector.copyFrom(this.cameraUp);
    this.camera.setTarget(this.cameraLookTarget);
    // 速度 FOV：高速时视野拉大，增强速度感
    const targetFov = lerp(FOV_IDLE, FOV_FAST, clamp(state.speed / FOV_SPEED_REF, 0, 1));
    this.cameraFov = lerp(this.cameraFov, targetFov, Math.min(1, dt * 3));
    this.camera.fov = (this.cameraFov * Math.PI) / 180;
  }

  private resolveCamera(origin: Vec3, desired: Vector3): Vector3 {
    const dx = desired.x - origin[0];
    const dy = desired.y - origin[1];
    const dz = desired.z - origin[2];
    const distance = Math.hypot(dx, dy, dz);
    if (distance < 0.001) return desired;
    let nearest = distance;
    for (const box of CAMERA_SOLIDS) {
      const hit = rayAabbDistance(origin, desired, box);
      if (hit !== null && hit < nearest) nearest = hit;
    }
    if (nearest >= distance) return desired;
    // 相机与机体至少保留 0.9 m，避免拉近后穿入机翼/尾翼
    const scale = Math.min(1, Math.max(0.9, nearest - CAMERA_RADIUS) / distance);
    return new Vector3(origin[0] + dx * scale, origin[1] + dy * scale, origin[2] + dz * scale);
  }

  /**
   * 目标锁定与机炮前置量：
   * 取准星方向 ±28° 内最近的存活敌人为目标，按「拦截时间」解算提前量：
   * 子弹飞行距离 = 目标速度 × 子弹速度下的相遇点。
   */
  private buildTargetHint(): TargetHint | null {
    const players = this.renderState.getPlayers();
    const local = players.find((player) => player.id === this.localId);
    if (!local || !local.alive || local.parked) return null;
    const plane = getPlane(this.localPlaneId());
    let best: DisplayPlayer | null = null;
    let bestDist = LOCK_RANGE;
    for (const other of players) {
      if (other.id === this.localId || !other.alive) continue;
      const rel: Vec3 = [
        other.position[0] - local.position[0],
        other.position[1] - local.position[1],
        other.position[2] - local.position[2]
      ];
      const dist = Math.hypot(rel[0], rel[1], rel[2]);
      if (dist > bestDist || dist < 0.1) continue;
      const dot = (rel[0] * local.forward[0] + rel[1] * local.forward[1] + rel[2] * local.forward[2]) / dist;
      // 放宽到目标较远时的屏幕外指示：距离越远角度越大
      if (dot < LOCK_COS && dist > 25) continue;
      best = other;
      bestDist = dist;
    }
    if (!best) return null;
    // 解算前置量：|P + V*t - L| = S*t（S 为子弹速度）
    const relT: Vec3 = [
      best.position[0] - local.position[0],
      best.position[1] - local.position[1],
      best.position[2] - local.position[2]
    ];
    const tv = best.velocity;
    const s = plane.bulletSpeed;
    const a = tv[0] * tv[0] + tv[1] * tv[1] + tv[2] * tv[2] - s * s;
    const b = 2 * (relT[0] * tv[0] + relT[1] * tv[1] + relT[2] * tv[2]);
    const c = relT[0] * relT[0] + relT[1] * relT[1] + relT[2] * relT[2];
    let t = 0;
    const disc = b * b - 4 * a * c;
    if (Math.abs(a) < 1e-6) {
      t = -c / b;
    } else if (disc >= 0) {
      const sqrt = Math.sqrt(disc);
      const t1 = (-b - sqrt) / (2 * a);
      const t2 = (-b + sqrt) / (2 * a);
      t = t1 > 0 && t2 > 0 ? Math.min(t1, t2) : Math.max(t1, t2);
    }
    t = clamp(t, 0, 3);
    const leadPoint: Vec3 = [
      best.position[0] + tv[0] * t,
      best.position[1] + tv[1] * t,
      best.position[2] + tv[2] * t
    ];
    const size = this.scene.getEngine().getRenderWidth() > 0
      ? { width: this.scene.getEngine().getRenderWidth(), height: this.scene.getEngine().getRenderHeight() }
      : { width: window.innerWidth, height: window.innerHeight };
    const toScreen = (p: Vec3): { x: number; y: number; on: boolean } => {
      const projected = Vector3.Project(
        new Vector3(p[0], p[1], p[2]),
        Matrix.Identity(),
        this.scene.getTransformMatrix(),
        this.camera.viewport.toGlobal(size.width, size.height)
      );
      // Projected.z 在 [0,1] 之间；相机后方或远处不显示
      const inFront = projected.z >= 0 && projected.z <= 1;
      return { x: projected.x, y: projected.y, on: inFront && projected.x >= 0 && projected.x <= size.width && projected.y >= 0 && projected.y <= size.height };
    };
    const target = toScreen(best.position);
    const lead = toScreen(leadPoint);
    return {
      screenX: target.x,
      screenY: target.y,
      distance: Math.hypot(relT[0], relT[1], relT[2]),
      leadX: lead.x,
      leadY: lead.y,
      onScreen: target.on
    };
  }

  /** 当前要对 HUD 显示的目标指示。 */
  targetHint(): TargetHint | null {
    return this.buildTargetHint();
  }

  private buildHud(): HudState {
    const local = this.renderState.getPlayers().find((player) => player.id === this.localId)
      ?? this.renderState.getPlayers()[0];
    if (local) this.lastLocalState = local;
    const source = local ?? this.lastLocalState;
    const meta = this.roomInfo?.players.find((player) => player.id === this.localId);
    const maxHp = getPlane(meta?.planeId ?? 'sparrow').hp;
    const now = this.callbacks.serverNow();
    const respawnAt = source?.respawnAt ?? 0;
    const alive = !source || source.alive || respawnAt <= now;
    const forward = source?.forward ?? [0, 0, 1];
    const pitchDeg = Math.round(Math.asin(clamp(forward[1], -1, 1)) * 180 / Math.PI);
    const rollDeg = source ? Math.round(rollFromQuat(source.orientation) * 180 / Math.PI) : 0;
    const yawDeg = Math.round(Math.atan2(forward[0], forward[2]) * 180 / Math.PI);
    const plane = getPlane(meta?.planeId ?? 'sparrow');
    return {
      hp: Math.max(0, Math.round(source?.hp ?? 0)),
      maxHp,
      speed: Math.round((source?.speed ?? 0) * 3.6),
      altitude: Math.max(0, Math.round(source?.position[1] ?? 0)),
      score: meta?.score ?? 0,
      kills: meta?.kills ?? 0,
      alive,
      respawnIn: alive ? 0 : Math.max(0, (respawnAt - now) / 1000),
      invulnerable: (source?.invulnerableUntil ?? 0) > now,
      parked: source?.parked ?? false,
      timeLeft: Math.max(0, Math.round(((this.roomInfo?.endsAt ?? now) - now) / 1000)),
      throttle: source?.throttle ?? 0,
      pitchDeg,
      rollDeg,
      yawDeg,
      stalled: Boolean(source && !source.parked && source.alive && source.speed < plane.stallSpeed)
    };
  }

  dispose(): void {
    this.pipeline.dispose();
    audio.setEngine(0, false);
    this.input.dispose();
    for (const view of this.planes.values()) view.instance.dispose();
    this.planes.clear();
    this.effects.dispose();
    this.camera.dispose();
  }
}

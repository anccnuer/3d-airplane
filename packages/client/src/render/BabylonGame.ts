import {
  CAMPUS,
  CAMERA_SOLIDS,
  CLASSROOM_ROOM,
  PLAYER_COLORS,
  TICK_RATE,
  WINDOW_OPENING,
  clamp,
  forwardFromRotation,
  getPlane,
  type Aabb,
  type GameEvent,
  type PlayerState,
  type RoomInfo,
  type Snapshot,
  type Vec3
} from '@classroom-arena/shared';
import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { InputSystem } from '../systems/Input';
import { RenderStateSystem, type DisplayPlayer } from '../systems/RenderState';
import { Assets, spinPropellers, type PlaneInstance } from './Assets';
import { Effects } from './Effects';
import { applyDaylight } from './SceneBuilder';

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
}

export interface BabylonGameCallbacks {
  sendInput: (input: Omit<import('@classroom-arena/shared').InputCommand, 'type'>) => void;
  onHud: (hud: HudState) => void;
  serverNow: () => number;
}

const CAMERA_RADIUS = 0.35;
/** 仅跟随少量滚转，地平线基本保持水平，便于直观掌控飞行姿态。 */
const CHASE_BANK_FACTOR = 0.18;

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

export class BabylonGame {
  private readonly scene: Scene;
  private readonly camera: FreeCamera;
  private readonly input: InputSystem;
  private readonly renderState = new RenderStateSystem();
  private readonly effects: Effects;
  private readonly planes = new Map<string, PlaneView>();
  private readonly metadata = new Map<string, { planeId: string; color: string }>();
  roomInfo: RoomInfo | null = null;
  private localId = '';
  private running = false;
  private lastFrame = 0;
  private hudAccumulator = 0;
  private inputAccumulator = 0;
  private inputTick = 0;
  private lastLocalState: PlayerState | null = null;
  private readonly cameraLookTarget = new Vector3();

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
    this.effects = new Effects(assets);
    this.input = new InputSystem(canvas);
  }

  setLocalPlayer(playerId: string): void {
    if (this.localId === playerId) return;
    this.localId = playerId;
    this.renderState.configureLocal(playerId);
    this.input.resetMotion();
    this.lastLocalState = null;
  }

  setRoomInfo(room: RoomInfo): void {
    this.roomInfo = room;
    room.players.forEach((player, index) => {
      this.metadata.set(player.id, {
        planeId: player.planeId,
        color: PLAYER_COLORS[index % PLAYER_COLORS.length]
      });
    });
  }

  applySnapshot(snapshot: Snapshot): void {
    this.renderState.push(snapshot);
  }

  handleEvents(events: GameEvent[]): void {
    this.effects.handleEvents(events);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    this.frame(performance.now());
  }

  stop(): void {
    this.running = false;
  }

  private frame = (nowMs: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const dt = Math.min((nowMs - this.lastFrame) / 1000, 0.05);
    this.lastFrame = nowMs;

    this.inputAccumulator += dt;
    const interval = 1 / TICK_RATE;
    while (this.inputAccumulator >= interval) {
      this.inputAccumulator -= interval;
      this.inputTick += 1;
      const input = this.input.sample(this.inputTick, this.inputTick, interval);
      this.renderState.setLocalInput(input);
      this.callbacks.sendInput(input);
    }

    const ready = this.renderState.take(this.callbacks.serverNow());
    if (ready) this.effects.syncBullets(ready.bullets);
    this.renderState.update(dt);
    this.syncPlanes(dt);
    this.effects.update(dt);
    this.updateCamera(dt);

    this.hudAccumulator += dt;
    if (this.hudAccumulator >= 0.1) {
      this.hudAccumulator = 0;
      this.callbacks.onHud(this.buildHud());
    }
  };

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
      view.instance.root.rotation.set(-state.rotation[1], state.rotation[0], state.rotation[2]);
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

  /** 追尾视角：相机位于机尾后上方，朝机头前方看，兼顾完整机身与开阔视野。 */
  private updateCamera(dt: number): void {
    const local = this.planes.get(this.localId) ?? this.planes.values().next().value as PlaneView | undefined;
    if (!local) return;
    const state = local.state;
    const forward = forwardFromRotation(state.rotation);
    const [room] = [CLASSROOM_ROOM];
    // 机身完全越过南立面起飞窗后再切到室外追尾距离，避免插值扫过窗框
    const insideRoom = state.position[0] > room.min[0] && state.position[0] < room.max[0] &&
      state.position[1] > room.min[1] && state.position[1] < room.max[1] &&
      state.position[2] > room.min[2] && state.position[2] < room.max[2];
    const clearedWindow = state.position[2] > WINDOW_OPENING.zMax + 0.8;
    const outdoor = clearedWindow && !insideRoom;
    const distance = outdoor ? 4.2 : 2.6;
    const lift = outdoor ? 1.7 : 1.2;
    const desired = new Vector3(
      clamp(state.position[0] - forward[0] * distance, -CAMPUS.width / 2 + 1, CAMPUS.width / 2 - 1),
      clamp(state.position[1] - forward[1] * distance + lift, 1, CAMPUS.height - 1),
      clamp(state.position[2] - forward[2] * distance, -CAMPUS.depth / 2 + 1, CAMPUS.depth / 2 - 1)
    );
    if (!clearedWindow && (insideRoom || desired.z < WINDOW_OPENING.zMax)) {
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
    this.camera.setTarget(this.cameraLookTarget);
    this.camera.rotation.z = state.rotation[2] * CHASE_BANK_FACTOR;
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
      timeLeft: Math.max(0, Math.round(((this.roomInfo?.endsAt ?? now) - now) / 1000))
    };
  }

  dispose(): void {
    this.stop();
    this.input.dispose();
    for (const view of this.planes.values()) view.instance.dispose();
    this.planes.clear();
    this.effects.dispose();
    this.camera.dispose();
  }
}

import { SPAWN_POINTS, type Aabb, type Vec3 } from './constants';
import type { PlaneConfig } from './planes';
import type { InputCommand } from './protocol';

export interface FlightBody {
  position: Vec3;
  /** 姿态：旋转四元数 [x, y, z, w]（右手系，单位四元数）。 */
  orientation: [number, number, number, number];
  /** 世界系角速度（rad/s，右手系）。 */
  angularVelocity: Vec3;
  velocity: Vec3;
  speed: number;
  /** 当前油门位置 0..1（带响应时间常数）。 */
  throttle: number;
  parked: boolean;
}

export interface CollisionResult {
  position: Vec3;
  normal: Vec3;
  hit: boolean;
}

export type Quat = [number, number, number, number];

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export function wrapAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  return ((angle + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
}

export function lerpAngle(from: number, to: number, amount: number): number {
  return wrapAngle(from + wrapAngle(to - from) * amount);
}

export function lerpVec3(from: Vec3, to: Vec3, amount: number): Vec3 {
  return [
    lerp(from[0], to[0], amount),
    lerp(from[1], to[1], amount),
    lerp(from[2], to[2], amount)
  ];
}

export function normalizeVec3(vector: Vec3): Vec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

/* ------------------------------ 四元数 ------------------------------ */

export function quatIdentity(): Quat {
  return [0, 0, 0, 1];
}

export function quatNormalize(q: Quat): Quat {
  const length = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / length, q[1] / length, q[2] / length, q[3] / length];
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz
  ];
}

export function quatConjugate(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

/** 旋转向量 v：q * v * q^-1。 */
export function quatRotateVec(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const vx = v[0];
  const vy = v[1];
  const vz = v[2];
  // t = 2 * cross(q.xyz, v)
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx)
  ];
}

/** 由欧拉角（yaw 绕 +Y、pitch 绕 +X、roll 绕 +Z）构造四元数，与 Babylon rotation (x,y,z) 一致。 */
export function quatFromYawPitchRoll(yaw: number, pitch: number, roll: number): Quat {
  // Babylon 俯仰：rotation.x 为正时机头下俯，因此四元数中取 -pitch
  const hpIn = -pitch;
  const hy = yaw / 2;
  const hp = hpIn / 2;
  const hr = roll / 2;
  const cy = Math.cos(hy);
  const sy = Math.sin(hy);
  const cp = Math.cos(hp);
  const sp = Math.sin(hp);
  const cr = Math.cos(hr);
  const sr = Math.sin(hr);
  return quatNormalize([
    cy * sp * cr + sy * cp * sr,
    sy * cp * cr - cy * sp * sr,
    cy * cp * sr - sy * sp * cr,
    cy * cp * cr + sy * sp * sr
  ]);
}

/** 四元数积分：orientation' = normalize(exp(ω*dt) * orientation)。 */
export function quatIntegrate(q: Quat, angularVelocity: Vec3, dt: number): Quat {
  const [wx, wy, wz] = angularVelocity;
  const speed = Math.hypot(wx, wy, wz);
  if (speed < 1e-9) return q;
  const half = (speed * dt) / 2;
  const s = Math.sin(half) / speed;
  const delta: Quat = [wx * s, wy * s, wz * s, Math.cos(half)];
  return quatNormalize(quatMultiply(delta, q));
}

export function quatSlerp(from: Quat, to: Quat, amount: number): Quat {
  let [bx, by, bz, bw] = to;
  let dot = from[0] * bx + from[1] * by + from[2] * bz + from[3] * bw;
  if (dot < 0) {
    bx = -bx; by = -by; bz = -bz; bw = -bw;
    dot = -dot;
  }
  if (dot > 0.9995) {
    return quatNormalize([
      lerp(from[0], bx, amount), lerp(from[1], by, amount),
      lerp(from[2], bz, amount), lerp(from[3], bw, amount)
    ]);
  }
  const theta = Math.acos(clamp(dot, -1, 1));
  const sinTheta = Math.sin(theta);
  const wa = Math.sin((1 - amount) * theta) / sinTheta;
  const wb = Math.sin(amount * theta) / sinTheta;
  return quatNormalize([
    from[0] * wa + bx * wb, from[1] * wa + by * wb,
    from[2] * wa + bz * wb, from[3] * wa + bw * wb
  ]);
}

export function forwardFromQuat(q: Quat): Vec3 {
  return quatRotateVec(q, [0, 0, 1]);
}

export function upFromQuat(q: Quat): Vec3 {
  return quatRotateVec(q, [0, 1, 0]);
}

export function rightFromQuat(q: Quat): Vec3 {
  return quatRotateVec(q, [1, 0, 0]);
}

/** 兼容旧版欧拉角接口的朝向函数（yaw, pitch, roll）。 */
export function forwardFromRotation(rotation: Vec3): Vec3 {
  const [yaw, pitch] = rotation;
  const horizontal = Math.cos(pitch);
  return [Math.sin(yaw) * horizontal, Math.sin(pitch), Math.cos(yaw) * horizontal];
}

export function forwardFromEuler(rotation: Vec3): Vec3 {
  return forwardFromQuat(quatFromYawPitchRoll(rotation[0], rotation[1], rotation[2]));
}

export function spawnPosition(index: number): Vec3 {
  return [...SPAWN_POINTS[index % SPAWN_POINTS.length]] as Vec3;
}

/* ------------------------------ 飞行模型 ------------------------------ */

const GRAVITY = 9.81;
/** 俯冲/爬升对速度的耦合强度。 */
const GRAVITY_SPEED_FACTOR = 1.2;
/** 低于失速速度时升力/操纵效率衰减的宽度（m/s）。 */
const STALL_BLEND = 2.0;
/** 自动回正：松开滚转后机身向水平滚转收敛的速率（1/s）。 */
const LEVEL_ASSIST = 1.6;
/** 侧滑:偏航与速度方向的对齐（消除横向速度）的时间常数。 */
const ALIGN_RATE = 5.0;
/** 俯仰角度稳定系数与最大俯仰角。 */
const MAX_PITCH_ANGLE = 1.15;
/** 无俯仰/偏航输入时的自动配平阻尼：在 3 秒内把角速度收回到对应角度设定值。 */
const AUTO_TRIM_PITCH = 1.0;

/** 起飞/低速爬升前倾：低于巡航速度时自动抬头，帮助起飞与失速改出。 */
const LAUNCH_PITCH = 0.28;
const LAUNCH_SPEED_RATIO = 0.8;

export function createFlightBody(position: Vec3, rotation: Vec3, parked: boolean): FlightBody {
  return {
    position: [...position] as Vec3,
    orientation: quatFromYawPitchRoll(rotation[0], rotation[1], rotation[2]),
    angularVelocity: [0, 0, 0],
    velocity: [0, 0, 0],
    speed: 0,
    throttle: 0,
    parked
  };
}

/** 失速因子 0..1：低于失速速度时升力迅速衰减。 */
export function liftFactor(speed: number, stallSpeed: number): number {
  const t = clamp((speed - (stallSpeed - STALL_BLEND)) / STALL_BLEND, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * 三维姿态 + 能量飞行模型：
 * - 输入为摇杆量（-1..1），产生机体轴角加速度并以阻尼收敛到各轴角速度上限；
 * - 滚转耦合转向：滚转后拉起即以新的上方向转弯，形成标准狗斗机动；
 * - 速度由油门推力、阻力与重力分量决定，爬升掉速、俯冲增速，低于失速速度操纵面失效。
 * 服务端（Go sim/flight.go）与客户端预测使用同一套方程，改动需同步。
 */
export function advanceFlight(
  body: FlightBody,
  input: Pick<InputCommand, 'throttle' | 'pitch' | 'yaw' | 'roll'>,
  plane: PlaneConfig,
  dt: number
): void {
  if (body.parked) {
    if (input.throttle <= 0) {
      body.velocity = [0, 0, 0];
      body.speed = 0;
      body.angularVelocity = [0, 0, 0];
      body.throttle = 0;
      return;
    }
    body.parked = false;
    body.speed = plane.stallSpeed * 1.5;
    body.velocity = [forwardFromQuat(body.orientation)[0] * body.speed, forwardFromQuat(body.orientation)[1] * body.speed, forwardFromQuat(body.orientation)[2] * body.speed];
    // 起飞加速较慢：油门从 0 线性爬升到输入值
    body.throttle = clamp(input.throttle * 0.2, 0, 1);
  }

  const throttleTarget = clamp((input.throttle + 1) / 2, 0, 1);
  body.throttle = lerp(body.throttle, throttleTarget, clamp(dt / Math.max(0.05, plane.throttleResponse), 0, 1));

  const forward = forwardFromQuat(body.orientation);
  const up = upFromQuat(body.orientation);
  const right = rightFromQuat(body.orientation);

  // 失速时操纵面效率衰减
  const lift = liftFactor(body.speed, plane.stallSpeed);
  const control = 0.2 + 0.8 * lift;

  // 机体轴角加速度（机体轴世界向量）
  const pitchW = clamp(input.pitch, -1, 1);
  const rollW = clamp(input.roll, -1, 1);
  const yawW = clamp(input.yaw, -1, 1);
  // 俯仰：向上拉杆绕 +right 轴正转（机头上仰），配合 Babylon rotation.x = -pitch
  const pitchAccel = pitchW * plane.pitchAccel * control;
  const rollAccel = rollW * plane.rollAccel * control;
  const yawAccel = yawW * plane.yawAccel * control;

  // 机体轴角速度分量（俯仰按「抬头为正」取绕 -right 的分量；偏航按「右转为正」取绕 -up 的分量）
  const omegaRight = -dot(body.angularVelocity, right);
  const omegaUp = -dot(body.angularVelocity, up);
  const omegaForward = dot(body.angularVelocity, forward);

  // 目标俯仰角：拉起/推杆设置；无输入时为 0（平飞）；失速时额外下压
  const fwdNow0 = forwardFromQuat(body.orientation);
  let pitchTarget = 0;
  if (Math.abs(pitchW) > 0.05 && lift > 0.05) {
    // 低速时可用爬升角更小：按速度比例缩放最大俯仰角
    const climbScale = clamp((body.speed - plane.stallSpeed * 1.2) / (plane.maxSpeed - plane.stallSpeed), 0, 1);
    pitchTarget = pitchW * MAX_PITCH_ANGLE * (pitchW > 0 ? climbScale : 1);
  }
  if (body.speed < plane.stallSpeed * 0.7) {
    pitchTarget -= ((plane.stallSpeed * 0.7 - body.speed) / (plane.stallSpeed * 0.7)) * 0.6;
  }
  let omegaRightIn = omegaRight + pitchAccel * 0.22;
  if (Math.abs(pitchW) < 0.05) {
    // 自动配平：把实际俯仰角拉回 pitchTarget；低速时叠加起飞抬头
    const pitchNow0 = Math.asin(clamp(fwdNow0[1], -1, 1));
    const launch = LAUNCH_PITCH * (1 - clamp(body.speed / (plane.maxSpeed * LAUNCH_SPEED_RATIO), 0, 1));
    omegaRightIn = (pitchTarget + launch - pitchNow0) * AUTO_TRIM_PITCH;
  } else {
    // 手动拉杆：输入直接产生绕机横轴的角速度
    omegaRightIn = omegaRight + pitchAccel * 0.22;
  }
  let omegaUpIn = omegaUp + yawAccel * 0.22;
  if (Math.abs(yawW) < 0.05) omegaUpIn = 0;
  const pitchRate = integrateRate(omegaRightIn, 0, plane.pitchRate, dt);
  const yawRate = integrateRate(omegaUpIn, 0, plane.yawRate, dt);
  let rollRate = integrateRate(omegaForward, rollAccel, plane.rollRate, dt);

  // 自动回正：无滚转输入时，绕机头轴的回转收敛回水平滚转
  if (Math.abs(rollW) < 0.05 && lift > 0.2) {
    const rollNow = rollFromQuat(body.orientation);
    rollRate = lerp(rollRate, -rollNow * plane.rollRate * 0.9, clamp(dt * LEVEL_ASSIST, 0, 1));
  }

  const omega: Vec3 = [
    -right[0] * pitchRate - up[0] * yawRate + forward[0] * rollRate,
    -right[1] * pitchRate - up[1] * yawRate + forward[1] * rollRate,
    -right[2] * pitchRate - up[2] * yawRate + forward[2] * rollRate
  ];
  body.angularVelocity = omega;
  body.orientation = quatIntegrate(body.orientation, omega, dt);

  // 能量与速度
  const forwardNow = forwardFromQuat(body.orientation);
  // 油门推力：向目标速度（满油门 maxSpeed、零油门 stallSpeed）收敛
  const targetSpeed = lerp(plane.stallSpeed, plane.maxSpeed, body.throttle);
  const speedAccel = (targetSpeed - body.speed) * plane.thrust / Math.max(0.5, plane.inertia);
  const gravityTerm = -forwardNow[1] * GRAVITY * GRAVITY_SPEED_FACTOR;
  // 失速时额外损失速度
  const stallDrag = body.speed < plane.stallSpeed ? (plane.stallSpeed - body.speed) * 1.5 : 0;
  const nextSpeed = body.speed + (speedAccel + gravityTerm - stallDrag) * dt;
  body.speed = clamp(nextSpeed, 0, plane.maxSpeed * 1.6);

  // 速度方向向机头方向对齐（侧滑阻尼）；速度标量取速度向量长度，保持能量一致
  const speedVec: Vec3 = [forwardNow[0] * body.speed, forwardNow[1] * body.speed, forwardNow[2] * body.speed];
  const align = clamp(dt * ALIGN_RATE, 0, 1);
  body.velocity = [
    lerp(body.velocity[0], speedVec[0], align),
    lerp(body.velocity[1], speedVec[1], align),
    lerp(body.velocity[2], speedVec[2], align)
  ];
  body.speed = Math.hypot(body.velocity[0], body.velocity[1], body.velocity[2]);
  body.position[0] += body.velocity[0] * dt;
  body.position[1] += body.velocity[1] * dt;
  body.position[2] += body.velocity[2] * dt;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** 角速度积分：向「输入 × 上限」指数收敛，输入回零时快速停转（阻尼 14/s）。 */
function integrateRate(current: number, accel: number, maxRate: number, dt: number): number {
  const target = clamp(current + accel * 0.22, -maxRate, maxRate);
  const k = clamp(dt * 14, 0, 1);
  return current + (target - current) * k;
}

/** 由姿态计算当前滚转角（绕机头轴，[-PI, PI]）。 */
export function rollFromQuat(q: Quat): number {
  const right = rightFromQuat(q);
  // roll = atan2(right.y, up.y) 等价于绕 Z 的滚转
  const up = upFromQuat(q);
  return Math.atan2(right[1], up[1]);
}

export function resolveSphereAabb(position: Vec3, radius: number, box: Aabb): CollisionResult {
  const closest: Vec3 = [
    clamp(position[0], box.min[0], box.max[0]),
    clamp(position[1], box.min[1], box.max[1]),
    clamp(position[2], box.min[2], box.max[2])
  ];
  const delta: Vec3 = [position[0] - closest[0], position[1] - closest[1], position[2] - closest[2]];
  const distanceSq = delta[0] ** 2 + delta[1] ** 2 + delta[2] ** 2;

  if (distanceSq > radius * radius) {
    return { position: [...position] as Vec3, normal: [0, 0, 0], hit: false };
  }

  if (distanceSq > 1e-8) {
    const distance = Math.sqrt(distanceSq);
    const normal: Vec3 = [delta[0] / distance, delta[1] / distance, delta[2] / distance];
    const push = radius - distance;
    return {
      position: [
        position[0] + normal[0] * push,
        position[1] + normal[1] * push,
        position[2] + normal[2] * push
      ],
      normal,
      hit: true
    };
  }

  const faces = [
    { distance: position[0] - box.min[0], normal: [-1, 0, 0] as Vec3 },
    { distance: box.max[0] - position[0], normal: [1, 0, 0] as Vec3 },
    { distance: position[1] - box.min[1], normal: [0, -1, 0] as Vec3 },
    { distance: box.max[1] - position[1], normal: [0, 1, 0] as Vec3 },
    { distance: position[2] - box.min[2], normal: [0, 0, -1] as Vec3 },
    { distance: box.max[2] - position[2], normal: [0, 0, 1] as Vec3 }
  ];
  const nearest = faces.reduce((best, face) => (face.distance < best.distance ? face : best), faces[0]);
  const push = nearest.distance + radius;

  return {
    position: [
      position[0] + nearest.normal[0] * push,
      position[1] + nearest.normal[1] * push,
      position[2] + nearest.normal[2] * push
    ],
    normal: nearest.normal,
    hit: true
  };
}

export function clampToWorld(position: Vec3, radius = 0.62 * 0.5): CollisionResult {
  const result: CollisionResult = { position: [...position] as Vec3, normal: [0, 0, 0], hit: false };
  const minX = -94 + radius;
  const maxX = 94 - radius;
  const minZ = -93 + radius;
  const maxZ = 93 - radius;
  const minY = 0.7;
  const maxY = 60 - radius;

  if (result.position[0] < minX) {
    result.position[0] = minX;
    result.normal = [1, 0, 0];
    result.hit = true;
  } else if (result.position[0] > maxX) {
    result.position[0] = maxX;
    result.normal = [-1, 0, 0];
    result.hit = true;
  }

  if (result.position[1] < minY) {
    result.position[1] = minY;
    result.normal = [0, 1, 0];
    result.hit = true;
  } else if (result.position[1] > maxY) {
    result.position[1] = maxY;
    result.normal = [0, -1, 0];
    result.hit = true;
  }

  if (result.position[2] < minZ) {
    result.position[2] = minZ;
    result.normal = [0, 0, 1];
    result.hit = true;
  } else if (result.position[2] > maxZ) {
    result.position[2] = maxZ;
    result.normal = [0, 0, -1];
    result.hit = true;
  }

  return result;
}

export function pointInsideAabb(point: Vec3, box: Aabb, padding = 0): boolean {
  return (
    point[0] >= box.min[0] - padding &&
    point[0] <= box.max[0] + padding &&
    point[1] >= box.min[1] - padding &&
    point[1] <= box.max[1] + padding &&
    point[2] >= box.min[2] - padding &&
    point[2] <= box.max[2] + padding
  );
}

export function distanceSq(a: Vec3, b: Vec3): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

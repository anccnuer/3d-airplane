export type PlaneModelKind = 'biplane' | 'swept' | 'heavy' | 'twinboom' | 'delta';

export interface PlaneConfig {
  id: string;
  name: string;
  role: string;
  description: string;
  color: string;
  model: PlaneModelKind;
  /** 起飞/失速速度（m/s）：低于此速度升力不足。 */
  stallSpeed: number;
  /** 巡航油门下的平飞速度（m/s）。 */
  cruiseSpeed: number;
  /** 满油门平飞速度（m/s）。 */
  maxSpeed: number;
  /** 油门响应时间常数（秒）。 */
  throttleResponse: number;
  /** 进气/推力系数：油门增加时速度趋于上限的速率（1/s）。 */
  thrust: number;
  /** 俯仰力矩加速度（rad/s^2）。 */
  pitchAccel: number;
  /** 俯仰角速度上限（rad/s）。 */
  pitchRate: number;
  /** 滚转力矩加速度（rad/s^2）。 */
  rollAccel: number;
  /** 滚转角速度上限（rad/s）。 */
  rollRate: number;
  /** 偏航力矩加速度（rad/s^2）。 */
  yawAccel: number;
  /** 偏航角速度上限（rad/s）。 */
  yawRate: number;
  /** 机身能量/惯性系数：越大越难改变速度。 */
  inertia: number;
  hp: number;
  damage: number;
  fireRate: number;
  bulletSpeed: number;
  wingspan: number;
}

/**
 * 五机型差异化数值：每种机型有明确的定位与取舍（速度、机动、火力、生存）。
 * 修改这些数值后需要运行 `npm run export:game-data` 与 `npm run export:blender-layout`。
 */
export const PLANES: PlaneConfig[] = [
  {
    id: 'sparrow',
    name: '纸翼燕',
    role: '双翼格斗机',
    description: '双翼提供极佳的滚转与低速操控，适合贴身缠斗，但火力与极速最弱。',
    color: '#22D3EE',
    model: 'biplane',
    stallSpeed: 5.5,
    cruiseSpeed: 11,
    maxSpeed: 15,
    throttleResponse: 1.9,
    thrust: 8.5,
    pitchAccel: 7.5,
    pitchRate: 2.3,
    rollAccel: 12,
    rollRate: 4.2,
    yawAccel: 4.5,
    yawRate: 1.6,
    inertia: 1.0,
    hp: 70,
    damage: 8,
    fireRate: 8,
    bulletSpeed: 44,
    wingspan: 2.5
  },
  {
    id: 'falcon',
    name: '赤隼',
    role: '后掠翼战斗机',
    description: '各项性能均衡的经典战斗机，没有明显短板的入门首选。',
    color: '#F59E0B',
    model: 'swept',
    stallSpeed: 7,
    cruiseSpeed: 14,
    maxSpeed: 19,
    throttleResponse: 0.5,
    thrust: 9.0,
    pitchAccel: 6.0,
    pitchRate: 1.9,
    rollAccel: 9.5,
    rollRate: 3.4,
    yawAccel: 3.5,
    yawRate: 1.3,
    inertia: 1.1,
    hp: 80,
    damage: 9,
    fireRate: 8,
    bulletSpeed: 46,
    wingspan: 2.9
  },
  {
    id: 'anvil',
    name: '铁砧',
    role: '双发重型攻击机',
    description: '重甲重炮，火力最猛、血量最高，但转弯迟钝、爬升与加速缓慢。',
    color: '#A78BFA',
    model: 'heavy',
    stallSpeed: 8.5,
    cruiseSpeed: 13,
    maxSpeed: 17,
    throttleResponse: 0.7,
    thrust: 6.0,
    pitchAccel: 4.2,
    pitchRate: 1.35,
    rollAccel: 6.0,
    rollRate: 2.2,
    yawAccel: 2.4,
    yawRate: 0.85,
    inertia: 1.6,
    hp: 120,
    damage: 13,
    fireRate: 5.5,
    bulletSpeed: 40,
    wingspan: 3.4
  },
  {
    id: 'dragonfly',
    name: '蜻蜓',
    role: '双尾撑高速侦察机',
    description: '速度与爬升出色，适合一击脱离与侦查；装甲薄弱，忌缠斗。',
    color: '#34D399',
    model: 'twinboom',
    stallSpeed: 7.5,
    cruiseSpeed: 16,
    maxSpeed: 22,
    throttleResponse: 0.45,
    thrust: 11.0,
    pitchAccel: 5.0,
    pitchRate: 1.5,
    rollAccel: 8.5,
    rollRate: 3.0,
    yawAccel: 3.0,
    yawRate: 1.1,
    inertia: 0.9,
    hp: 65,
    damage: 8,
    fireRate: 9,
    bulletSpeed: 48,
    wingspan: 2.6
  },
  {
    id: 'comet',
    name: '流星',
    role: '三角翼截击机',
    description: '极速与瞬时盘旋能力最强，但低速失速快、操纵容错低。',
    color: '#FB7185',
    model: 'delta',
    stallSpeed: 9,
    cruiseSpeed: 17,
    maxSpeed: 24,
    throttleResponse: 0.4,
    thrust: 12.0,
    pitchAccel: 7.0,
    pitchRate: 1.8,
    rollAccel: 10,
    rollRate: 3.6,
    yawAccel: 3.2,
    yawRate: 1.2,
    inertia: 0.85,
    hp: 72,
    damage: 11,
    fireRate: 6.5,
    bulletSpeed: 50,
    wingspan: 2.7
  }
];

export function getPlane(planeId: string): PlaneConfig {
  return PLANES.find((plane) => plane.id === planeId) ?? PLANES[0];
}

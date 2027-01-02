export type Vec3 = [number, number, number];

export interface Aabb {
  min: Vec3;
  max: Vec3;
}

export const TICK_RATE = 60;
export const TICK_DT = 1 / TICK_RATE;
export const MAX_PLAYERS = 4;
export const ROOM_CODE_LENGTH = 5;
export const MATCH_SECONDS = 180;
export const RESPAWN_SECONDS = 2.5;
export const SPAWN_INVULNERABLE_SECONDS = 1.5;
export const DISCONNECT_GRACE_SECONDS = 10;

export const CLASSROOM_SCALE = 1.0;
export const PLANE_SCALE = 0.5;

export const WORLD = {
  width: 16,
  depth: 10,
  height: 3.6,
  wallThickness: 0.3
} as const;

/** 平面图像素标定（与 layout.ts 的 pxToWorld 共用同一基准）。 */
export const PLAN_ORIGIN_PX: readonly [number, number] = [626.5, 727.5];
export const PLAN_SCALE = 0.18;

/** 起始教室中心：对齐教学西南段南立面第 5 列白窗带，南墙外表面与教学楼齐平。 */
export const CLASSROOM_ORIGIN_PX: readonly [number, number] = [373, 723.4];
export const CLASSROOM_OFFSET: readonly [number, number] = [
  (CLASSROOM_ORIGIN_PX[0] - PLAN_ORIGIN_PX[0]) * PLAN_SCALE,
  (CLASSROOM_ORIGIN_PX[1] - PLAN_ORIGIN_PX[1]) * PLAN_SCALE
] as const;
/** 二楼楼板高度（教学楼每层 4 m）。 */
export const CLASSROOM_FLOOR_Y = 4.0;

/** 出口窗：教学西南段南立面原有中间白窗带（px 373, 752）的二楼窗。 */
export const CLASSROOM_EXIT_PX: readonly [number, number] = [373, 752];
export const CLASSROOM_EXIT_WINDOW = {
  x: (CLASSROOM_EXIT_PX[0] - PLAN_ORIGIN_PX[0]) * PLAN_SCALE,
  y: CLASSROOM_FLOOR_Y + 1.8,
  z: (CLASSROOM_EXIT_PX[1] - PLAN_ORIGIN_PX[1]) * PLAN_SCALE,
  width: 1.8,
  height: 2.4
} as const;

/** 校园总空域：覆盖燕京小学平面图黑框（含西侧燕京南北街与南侧南新西道）。 */
export const CAMPUS = {
  width: 188,
  depth: 186,
  height: 60
} as const;

export const MIN_FLIGHT_HEIGHT = 0.7 * CLASSROOM_SCALE;
export const PLAYER_RADIUS = 0.62 * PLANE_SCALE;
export const BULLET_RADIUS = 0.12;
export const COLLISION_DAMAGE = 4;
export const COLLISION_COOLDOWN_MS = 650;

function createDeskColliders(): Aabb[] {
  // 黑板位于西墙，学生朝西（-X）：3 列沿 X、4 排沿 Z（由南向北），桌面长边沿 Z
  const desks: Aabb[] = [];
  const columns = 3;
  const rows = 4;
  const spacingX = 3.0;
  const spacingZ = 2.6;
  const startX = -((columns - 1) * spacingX) / 2;
  const startZ = ((rows - 1) * spacingZ) / 2;
  const halfWidth = 0.3;
  const halfDepth = 0.55;
  const deskBottom = 0.05;
  const deskTop = 0.75;

  for (let row = 0; row < rows; row += 1) {
    const z = startZ - row * spacingZ;
    for (let column = 0; column < columns; column += 1) {
      const x = startX + column * spacingX;
      desks.push({
        min: [x - halfWidth, deskBottom, z - halfDepth],
        max: [x + halfWidth, deskTop, z + halfDepth]
      });
    }
  }

  return desks;
}

export const DESK_COLLIDERS: Aabb[] = createDeskColliders();

/** 出生点：位于靠南窗两排课桌上方，机头按各出生点对准原二楼窗中心。 */
export const SPAWN_DESK_INDICES = [3, 4, 5, 7] as const;

export const SPAWN_POINTS: Vec3[] = SPAWN_DESK_INDICES.map((index) => {
  const desk = DESK_COLLIDERS[index];
  return [
    (desk.min[0] + desk.max[0]) / 2 + CLASSROOM_OFFSET[0],
    CLASSROOM_FLOOR_Y + 1.35,
    (desk.min[2] + desk.max[2]) / 2 + CLASSROOM_OFFSET[1]
  ];
});

export const SPAWN_ROTATIONS: Vec3[] = SPAWN_POINTS.map(([x, , z]) => [
  Math.atan2(CLASSROOM_EXIT_WINDOW.x - x, CLASSROOM_EXIT_WINDOW.z - z),
  0,
  0
]);
export const SPAWN_ROTATION: Vec3 = SPAWN_ROTATIONS[0];

/** 室外重生点：操场南北两端与教学楼南侧篮球场上空，机头指向校园中心。 */
export const AIR_SPAWN_POINTS: Vec3[] = [
  [51.39, 30, 49.05],
  [51.39, 30, -76.95],
  [-11.97, 26, 40.05],
  [9.63, 26, 40.05]
];
export const AIR_SPAWN_ROTATIONS: Vec3[] = AIR_SPAWN_POINTS.map(([x, , z]) => [
  Math.atan2(-x, -z),
  0,
  0
]);

export const PLAYER_COLORS = ['#22D3EE', '#F59E0B', '#A78BFA', '#34D399'];

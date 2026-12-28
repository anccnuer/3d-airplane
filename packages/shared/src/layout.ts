import {
  CAMPUS,
  CLASSROOM_EXIT_WINDOW,
  CLASSROOM_FLOOR_Y,
  CLASSROOM_OFFSET,
  PLAN_ORIGIN_PX,
  PLAN_SCALE,
  WORLD,
  type Aabb,
  type Vec3
} from './constants';

export { PLAN_ORIGIN_PX, PLAN_SCALE };

/* ------------------------------------------------------------------ */
/* 燕京小学平面图像素标定（北 -Z，东 +X）                                */
/*                                                                     */
/* 参考图 校园平面图.jpg 尺寸 1280x1344；黑框中心 (626.5, 727.5)，       */
/* 统一比例 0.18 m/px，使黑框 (105..1148, 210..1245) 映射为             */
/* 188 x 186 m 的校园空域（含西侧燕京南北街与南侧南新西道）。             */
/* 所有建筑、场地、校门、街道均从像素矩形转换，禁止单独硬编码米制坐标。    */
/* ------------------------------------------------------------------ */

export const PLAN_IMAGE = { width: 1280, height: 1344 } as const;

export function pxToWorld(px: number, py: number): { x: number; z: number } {
  return {
    x: (px - PLAN_ORIGIN_PX[0]) * PLAN_SCALE,
    z: (py - PLAN_ORIGIN_PX[1]) * PLAN_SCALE
  };
}

export interface CampusRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlanPixelRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function pxRect(rect: PlanPixelRect): CampusRect {
  const topLeft = pxToWorld(rect.minX, rect.minY);
  const bottomRight = pxToWorld(rect.maxX, rect.maxY);
  return {
    minX: topLeft.x,
    maxX: bottomRight.x,
    minZ: topLeft.z,
    maxZ: bottomRight.z
  };
}

/* ------------------------------------------------------------------ */
/* 出口窗：直接采用教学西南段南立面原有第 5 列白窗带的二楼窗              */
/* ------------------------------------------------------------------ */

const [OFFSET_X, OFFSET_Z] = CLASSROOM_OFFSET;
/** 教学西南段南立面（py 752），教室南墙外表面与之齐平。 */
const TEACHING_WEST_SOUTH_Z = pxToWorld(0, 752).z;
const windowX = CLASSROOM_EXIT_WINDOW.x;
const windowY = CLASSROOM_EXIT_WINDOW.y;
const windowZ = TEACHING_WEST_SOUTH_Z;
const windowWidth = CLASSROOM_EXIT_WINDOW.width;
const windowHeight = CLASSROOM_EXIT_WINDOW.height;

export const WINDOW_OPENING = {
  index: 5,
  side: 'south' as const,
  sideSign: 1,
  x: windowX,
  z: windowZ,
  y: windowY,
  width: windowWidth,
  height: windowHeight,
  xMin: windowX - windowWidth / 2,
  xMax: windowX + windowWidth / 2,
  zMin: windowZ - WORLD.wallThickness,
  zMax: windowZ,
  yMin: windowY - windowHeight / 2,
  yMax: windowY + windowHeight / 2
} as const;

/* ------------------------------------------------------------------ */
/* 教室壳体：教学楼西段二楼内嵌房间，视觉墙段与碰撞体完全同源              */
/* ------------------------------------------------------------------ */

export interface RoomWallSegment {
  min: Vec3;
  max: Vec3;
  axis: 'x' | 'z';
}

/** 起始教室外墙包络 AABB（二楼），与教学楼空腔拆分共用。 */
export const CLASSROOM_ROOM: Aabb = {
  min: [OFFSET_X - WORLD.width / 2 - WORLD.wallThickness / 2,
    CLASSROOM_FLOOR_Y, OFFSET_Z - WORLD.depth / 2 - WORLD.wallThickness / 2],
  max: [OFFSET_X + WORLD.width / 2 + WORLD.wallThickness / 2,
    CLASSROOM_FLOOR_Y + WORLD.height, TEACHING_WEST_SOUTH_Z]
};

export function buildRoomWallSegments(): RoomWallSegment[] {
  const halfWidth = WORLD.width / 2;
  const halfDepth = WORLD.depth / 2;
  const halfThickness = WORLD.wallThickness / 2;
  const floorY = CLASSROOM_FLOOR_Y;
  const ceilingY = floorY + WORLD.height;
  const opening = WINDOW_OPENING;
  const southWallCenter = TEACHING_WEST_SOUTH_Z - halfThickness - OFFSET_Z;

  const seg = (min: Vec3, max: Vec3, axis: 'x' | 'z'): RoomWallSegment => ({
    min: [min[0] + OFFSET_X, min[1], min[2] + OFFSET_Z],
    max: [max[0] + OFFSET_X, max[1], max[2] + OFFSET_Z],
    axis
  });

  const winLeft = opening.xMin - OFFSET_X;
  const winRight = opening.xMax - OFFSET_X;
  const southMin = southWallCenter - halfThickness;
  const southMax = southWallCenter + halfThickness;
  return [
    seg([-halfWidth, floorY, -halfDepth - halfThickness], [halfWidth, ceilingY, -halfDepth + halfThickness], 'z'),
    seg([-halfWidth, floorY, southMin], [halfWidth, opening.yMin, southMax], 'z'),
    seg([-halfWidth, opening.yMax, southMin], [halfWidth, ceilingY, southMax], 'z'),
    seg([-halfWidth, opening.yMin, southMin], [winLeft, opening.yMax, southMax], 'z'),
    seg([winRight, opening.yMin, southMin], [halfWidth, opening.yMax, southMax], 'z'),
    seg([-halfWidth - halfThickness, floorY, -halfDepth], [-halfWidth + halfThickness, ceilingY, southMin], 'x'),
    seg([halfWidth - halfThickness, floorY, -halfDepth], [halfWidth + halfThickness, ceilingY, southMin], 'x')
  ];
}

export const ROOM_WALL_SEGMENTS: RoomWallSegment[] = buildRoomWallSegments();

export const ROOM_SOLIDS: Aabb[] = ROOM_WALL_SEGMENTS.map((segment) => ({
  min: [...segment.min],
  max: [...segment.max]
}));

/* ------------------------------------------------------------------ */
/* 校园建筑与场地：全部由平面图像素矩形转换                               */
/* ------------------------------------------------------------------ */

export type CampusSide = 'north' | 'south' | 'east' | 'west';

/** 建筑统一采用照片中的红墙、白窗带、深红屋顶。 */
export const CAMPUS_FACADE = {
  wall: '#a44739',
  roof: '#7e3429',
  trim: '#c65a45',
  window: '#e6e2d8',
  door: '#4b4f52'
} as const;

/** 操场与校园地面配色（与校园平面图色值对齐）。 */
export const CAMPUS_GROUND_PALETTE = {
  paving: '#f7d895',
  rubber: '#e99072',
  rubberDark: '#da8872',
  grassDark: '#467842',
  grassLight: '#9fcc86',
  line: '#ffffff'
} as const;

export interface CampusDoor {
  side: CampusSide;
  /** 沿立面方向相对中心的偏移（米），0 表示正中。 */
  offset: number;
}

/** 立面凸出的楼梯间塔楼（如智慧楼东西两端的楼梯）。 */
export interface CampusStairwell {
  side: CampusSide;
  /** 沿立面方向相对楼体中心的偏移（米）。 */
  offset: number;
  width: number;
  /** 向立面外侧凸出的深度（米）。 */
  protrusion: number;
}

export interface CampusBuilding extends CampusRect {
  id: string;
  name: string;
  height: number;
  floors?: number;
  wall: string;
  roof: string;
  labelSide: CampusSide;
  doorSide?: CampusSide;
  doors?: CampusDoor[];
  showLabel?: boolean;
  complexId?: string;
  attachedSides?: CampusSide[];
  trim?: string;
  doorColor?: string;
  windowStyle?: 'band' | 'small';
  bandSpacing?: number;
  bandWidth?: number;
  stairwells?: CampusStairwell[];
  signOnStairwell?: boolean;
}

type BuildingSpec = Omit<CampusBuilding, keyof CampusRect> & { px: PlanPixelRect };

const BUILDING_SPECS: BuildingSpec[] = [
  {
    id: 'warehouse', name: '库房', px: { minX: 255, maxX: 490, minY: 255, maxY: 310 },
    height: 6, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'north'
  },
  {
    id: 'north-small', name: '北小楼', px: { minX: 545, maxX: 770, minY: 255, maxY: 340 },
    height: 10, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south'
  },
  {
    id: 'small-class', name: '教室', px: { minX: 245, maxX: 345, minY: 350, maxY: 425 },
    height: 8, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south'
  },
  {
    id: 'multimedia', name: '多媒体教室', px: { minX: 355, maxX: 520, minY: 350, maxY: 440 },
    height: 9, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south'
  },
  {
    id: 'teaching-north', name: '教学楼', px: { minX: 462, maxX: 762, minY: 448, maxY: 590 },
    height: 16, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'east', doorSide: 'east', complexId: 'main', attachedSides: ['south']
  },
  {
    id: 'teaching-west', name: '教学楼', px: { minX: 226, maxX: 520, minY: 581, maxY: 752 },
    height: 16, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'west', doorSide: 'west', complexId: 'main', attachedSides: ['north', 'east']
  },
  {
    id: 'office', name: '办公楼', px: { minX: 479, maxX: 695, minY: 744, maxY: 865 },
    height: 12, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south', complexId: 'main', attachedSides: ['north', 'west']
  },
  {
    id: 'toilet', name: '厕所', px: { minX: 1060, maxX: 1110, minY: 550, maxY: 1055 },
    height: 3.4, floors: 1, wall: '#f1ece1', roof: '#e8dcaa', trim: '#ded3b0',
    doorColor: '#2c5f9e', windowStyle: 'small',
    labelSide: 'west', doorSide: 'west', showLabel: false
  },
  {
    id: 'guard', name: '传达室', px: { minX: 200, maxX: 265, minY: 880, maxY: 1015 },
    height: 4, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'east', trim: CAMPUS_FACADE.trim
  },
  {
    id: 'wisdom', name: '智慧楼', px: { minX: 150, maxX: 1135, minY: 1060, maxY: 1180 },
    height: 12, floors: 3, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'north', bandSpacing: 22, bandWidth: 4.0,
    doors: [{ side: 'north', offset: -78 }, { side: 'north', offset: 78 }],
    stairwells: [
      { side: 'north', offset: -78, width: 9, protrusion: 5 },
      { side: 'north', offset: 78, width: 9, protrusion: 5 }
    ],
    signOnStairwell: true,
    trim: CAMPUS_FACADE.trim
  }
];

export const CAMPUS_BUILDINGS: CampusBuilding[] = BUILDING_SPECS.map(({ px, ...rest }) => ({
  ...rest,
  ...pxRect(px)
}));

/** 操场红色橡胶铺装区（含椭圆形跑道与南侧矩形活动区，px 772..1052, 290..1012）。 */
export const CAMPUS_TRACK_RECT: CampusRect = pxRect({ minX: 772, maxX: 1052, minY: 290, maxY: 1012 });
export const CAMPUS_TRACK = {
  centerX: (CAMPUS_TRACK_RECT.minX + CAMPUS_TRACK_RECT.maxX) / 2,
  centerZ: (CAMPUS_TRACK_RECT.minZ + CAMPUS_TRACK_RECT.maxZ) / 2,
  width: CAMPUS_TRACK_RECT.maxX - CAMPUS_TRACK_RECT.minX,
  depth: CAMPUS_TRACK_RECT.maxZ - CAMPUS_TRACK_RECT.minZ
} as const;

/** 跑道胶囊外轮廓（直段 py 430..810，上下半圆半径 140px）。 */
export const CAMPUS_TRACK_OVAL = {
  centerX: pxToWorld(912, 0).x,
  radius: 140 * PLAN_SCALE,
  straightMinZ: pxToWorld(0, 430).z,
  straightMaxZ: pxToWorld(0, 810).z,
  laneInsets: [10, 21, 32].map((px) => px * PLAN_SCALE)
} as const;

/** 跑道内圈草坪胶囊（直段 py 430..799，两端半圆半径 101px）。 */
export const CAMPUS_TRACK_FIELD = {
  centerX: pxToWorld(912, 0).x,
  radius: 101 * PLAN_SCALE,
  straightMinZ: pxToWorld(0, 430).z,
  straightMaxZ: pxToWorld(0, 799).z
} as const;

/** 跑道内圈条纹足球场（白线完整落在草坪内，不压跑道）。 */
export const CAMPUS_PITCH: CampusRect = pxRect({ minX: 820, maxX: 1006, minY: 425, maxY: 798 });
export const CAMPUS_PITCH_MARKINGS = {
  lineWidth: 0.28,
  centerCircleRadius: 5.9,
  penaltyBoxHalfWidth: 11.5,
  penaltyBoxDepth: 11.7,
  goalBoxHalfWidth: 5.85,
  goalBoxDepth: 3.6,
  penaltyArcRadius: 5.9
} as const;

/** 两片并排篮球场（蓝色），中间分界在 px 612。 */
export const CAMPUS_COURTS: CampusRect = pxRect({ minX: 500, maxX: 740, minY: 900, maxY: 1015 });
export const CAMPUS_COURT_SPLIT_X = pxToWorld(612, 0).x;

/** 跑道南侧红橡胶上的三列两行练习区（平面图中白色网格）。 */
export const CAMPUS_SAND_PIT: CampusRect = pxRect({ minX: 794, maxX: 920, minY: 950, maxY: 1005 });
export const CAMPUS_SAND_PIT_GRID = {
  columns: [837, 874].map((px) => pxToWorld(px, 0).x),
  rows: [pxToWorld(0, 980).z]
} as const;

/** 校园内部铺装区（浅黄色，平面图中的主地面）。 */
export const CAMPUS_PAVING: CampusRect = pxRect({ minX: 190, maxX: 1112, minY: 255, maxY: 1180 });

/** 街道与人行道（西侧燕京南北街、南侧南新西道）。 */
export const CAMPUS_WEST_STREET: CampusRect = pxRect({ minX: 105, maxX: 190, minY: 210, maxY: 1245 });
export const CAMPUS_SOUTH_STREET: CampusRect = pxRect({ minX: 105, maxX: 1148, minY: 1180, maxY: 1245 });

/** 四周绿化带（绿色区域）。 */
export const CAMPUS_GREEN_BELT: CampusRect[] = [
  pxRect({ minX: 105, maxX: 190, minY: 210, maxY: 1245 }),
  pxRect({ minX: 105, maxX: 1148, minY: 1180, maxY: 1245 }),
  pxRect({ minX: 770, maxX: 1112, minY: 255, maxY: 290 }),
  pxRect({ minX: 1112, maxX: 1148, minY: 255, maxY: 480 }),
  pxRect({ minX: 1112, maxX: 1148, minY: 540, maxY: 1060 }),
  pxRect({ minX: 190, maxX: 1112, minY: 210, maxY: 255 })
];

/** 围墙内侧绿篱，东西门处断开；视觉体量，不参与碰撞。 */
export const CAMPUS_HEDGES: Aabb[] = [
  { min: [-78.4, 0, -84.9], max: [87.2, 0.8, -83.7] },
  { min: [-78.4, 0, 80.1], max: [87.2, 0.8, 81.3] },
  { min: [-78.4, 0, -83.7], max: [-77.2, 0.8, 13.1] },
  { min: [-78.4, 0, 27.5], max: [-77.2, 0.8, 80.1] },
  { min: [86.0, 0, -83.7], max: [87.2, 0.8, -44.6] },
  { min: [86.0, 0, -33.8], max: [87.2, 0.8, 59.9] }
];

/** 花坛绿篱（仅保留庭院内侧，不侵入教学楼与跑道之间的间隙）。 */
export const CAMPUS_PLANTERS: Aabb[] = [];

/** 参考图中篮球场四角的圆形树冠。 */
export const CAMPUS_TREES: { x: number; z: number; scale: number }[] = [
  { ...pxToWorld(450, 920), scale: 1.1 },
  { ...pxToWorld(460, 1000), scale: 1.0 },
  { ...pxToWorld(750, 920), scale: 1.15 },
  { ...pxToWorld(755, 1000), scale: 1.05 }
];

export interface CampusFenceSegment {
  min: Vec3;
  max: Vec3;
}

const FENCE_HALF_THICKNESS = 0.4;
const FENCE_HEIGHT = 2.4;
const WEST_X = pxToWorld(190, 0).x;
const EAST_X = pxToWorld(1112, 0).x;
const NORTH_Z = pxToWorld(0, 255).z;
const SOUTH_Z = pxToWorld(0, 1180).z;
const WEST_GATE_MIN_Z = pxToWorld(0, 800).z;
const WEST_GATE_MAX_Z = pxToWorld(0, 880).z;
const EAST_GATE_MIN_Z = pxToWorld(0, 480).z;
const EAST_GATE_MAX_Z = pxToWorld(0, 540).z;

export const CAMPUS_FENCE: CampusFenceSegment[] = [
  { min: [-CAMPUS.width / 2, 0, NORTH_Z - FENCE_HALF_THICKNESS], max: [CAMPUS.width / 2, FENCE_HEIGHT, NORTH_Z + FENCE_HALF_THICKNESS] },
  { min: [-CAMPUS.width / 2, 0, SOUTH_Z - FENCE_HALF_THICKNESS], max: [CAMPUS.width / 2, FENCE_HEIGHT, SOUTH_Z + FENCE_HALF_THICKNESS] },
  { min: [WEST_X - FENCE_HALF_THICKNESS, 0, NORTH_Z], max: [WEST_X + FENCE_HALF_THICKNESS, FENCE_HEIGHT, WEST_GATE_MIN_Z] },
  { min: [WEST_X - FENCE_HALF_THICKNESS, 0, WEST_GATE_MAX_Z], max: [WEST_X + FENCE_HALF_THICKNESS, FENCE_HEIGHT, SOUTH_Z] },
  { min: [EAST_X - FENCE_HALF_THICKNESS, 0, NORTH_Z], max: [EAST_X + FENCE_HALF_THICKNESS, FENCE_HEIGHT, EAST_GATE_MIN_Z] },
  { min: [EAST_X - FENCE_HALF_THICKNESS, 0, EAST_GATE_MAX_Z], max: [EAST_X + FENCE_HALF_THICKNESS, FENCE_HEIGHT, SOUTH_Z] }
];

export const CAMPUS_GATE_POSTS: Aabb[] = [
  { min: [WEST_X - 0.6, 0, WEST_GATE_MIN_Z - 1], max: [WEST_X + 0.6, 3.2, WEST_GATE_MIN_Z] },
  { min: [WEST_X - 0.6, 0, WEST_GATE_MAX_Z], max: [WEST_X + 0.6, 3.2, WEST_GATE_MAX_Z + 1] },
  { min: [EAST_X - 0.6, 0, EAST_GATE_MIN_Z - 1], max: [EAST_X + 0.6, 3.2, EAST_GATE_MIN_Z] },
  { min: [EAST_X - 0.6, 0, EAST_GATE_MAX_Z], max: [EAST_X + 0.6, 3.2, EAST_GATE_MAX_Z + 1] }
];

export const CAMPUS_GATE_BEAMS = [
  { x: WEST_X, z: (WEST_GATE_MIN_Z + WEST_GATE_MAX_Z) / 2, length: WEST_GATE_MAX_Z - WEST_GATE_MIN_Z + 2 },
  { x: EAST_X, z: (EAST_GATE_MIN_Z + EAST_GATE_MAX_Z) / 2, length: EAST_GATE_MAX_Z - EAST_GATE_MIN_Z + 2 }
] as const;

export const CAMPUS_GATE_SIGNS = [
  { text: '西门', x: WEST_X + 0.46, z: (WEST_GATE_MIN_Z + WEST_GATE_MAX_Z) / 2, rotationY: Math.PI / 2 },
  { text: '东门', x: EAST_X - 0.46, z: (EAST_GATE_MIN_Z + EAST_GATE_MAX_Z) / 2, rotationY: -Math.PI / 2 }
] as const;

export const CAMPUS_SCHOOL_STONE = { x: pxToWorld(225, 1000).x, z: pxToWorld(225, 1000).z } as const;
export const CAMPUS_STREET_SIGN = { x: pxToWorld(190, 1180).x, z: pxToWorld(190, 1180).z } as const;

/** 教学西南段二楼内嵌教室：拆成楼板与三面墙，南墙由教室墙段（含窗洞）承担。 */
function buildingSolidsWithClassroom(building: CampusBuilding): Aabb[] {
  const pad = 0.7;
  const [rx0, ry0, rz0] = CLASSROOM_ROOM.min;
  const [rx1, ry1] = CLASSROOM_ROOM.max;
  const box = (min: Vec3, max: Vec3): Aabb => ({ min, max });
  return [
    box([building.minX - pad, 0, building.minZ - pad],
      [building.maxX + pad, ry0, building.maxZ + pad]),
    box([building.minX - pad, ry1, building.minZ - pad],
      [building.maxX + pad, building.height + 0.9, building.maxZ + pad]),
    box([building.minX - pad, ry0, building.minZ - pad],
      [building.maxX + pad, ry1, rz0]),
    box([building.minX - pad, ry0, rz0],
      [rx0, ry1, building.maxZ + pad]),
    box([rx1, ry0, rz0],
      [building.maxX + pad, ry1, building.maxZ + pad])
  ];
}

/**  Blender 生成器用：教学楼内嵌教室与开窗信息。 */
export const CLASSROOM_CAVITY = {
  buildingId: 'teaching-west',
  room: CLASSROOM_ROOM,
  window: WINDOW_OPENING
} as const;

const CAMPUS_BUILDING_SOLIDS: Aabb[] = CAMPUS_BUILDINGS.flatMap((building) => {
  const boxes: Aabb[] = building.id === CLASSROOM_CAVITY.buildingId
    ? buildingSolidsWithClassroom(building)
    : [{
      min: [building.minX - 0.7, 0, building.minZ - 0.7],
      max: [building.maxX + 0.7, building.height + 0.9, building.maxZ + 0.7]
    }];
  const cx = (building.minX + building.maxX) / 2;
  for (const stair of building.stairwells ?? []) {
    const sx = cx + stair.offset;
    const halfW = stair.width / 2 + 0.7;
    if (stair.side === 'north') {
      boxes.push({
        min: [sx - halfW, 0, building.minZ - stair.protrusion - 0.7],
        max: [sx + halfW, building.height + 1.35, building.minZ + 0.7]
      });
    } else if (stair.side === 'south') {
      boxes.push({
        min: [sx - halfW, 0, building.maxZ - 0.7],
        max: [sx + halfW, building.height + 1.35, building.maxZ + stair.protrusion + 0.7]
      });
    }
  }
  return boxes;
});

export function buildCampusSolids(): Aabb[] {
  return [...CAMPUS_BUILDING_SOLIDS, ...CAMPUS_FENCE];
}

export const CAMPUS_SOLIDS: Aabb[] = buildCampusSolids();

/** 服务端需要的全部实体碰撞体：教室壳体 + 校园建筑/围墙。 */
export const SOLID_COLLIDERS: Aabb[] = [...ROOM_SOLIDS, ...CAMPUS_SOLIDS];

/** 相机防穿墙只使用教室壳体与建筑，避免在围墙附近过度拉近。 */
export const CAMERA_SOLIDS: Aabb[] = [...ROOM_SOLIDS, ...CAMPUS_BUILDING_SOLIDS];

/* ------------------------------------------------------------------ */
/* 校园远景（确定性，Blender 生成器直接消费）                             */
/* ------------------------------------------------------------------ */

function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export interface CampusSkylineBlock extends CampusRect {
  height: number;
  tone: number;
}

function buildSkyline(): CampusSkylineBlock[] {
  const random = makeRandom(0xc0ffee);
  const blocks: CampusSkylineBlock[] = [];
  for (let index = 0; index < 24; index += 1) {
    const angle = (index / 24) * Math.PI * 2;
    const radius = 135 + random() * 58;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.9;
    const width = 10 + random() * 16;
    const depth = 10 + random() * 16;
    blocks.push({
      minX: x - width / 2,
      maxX: x + width / 2,
      minZ: z - depth / 2,
      maxZ: z + depth / 2,
      height: 16 + random() * 30,
      tone: random()
    });
  }
  return blocks;
}

export const CAMPUS_SKYLINE = buildSkyline();

export interface CampusHill {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export const CAMPUS_HILLS: CampusHill[] = [
  { x: -250, z: -70, radius: 70, height: 34 },
  { x: 70, z: -270, radius: 90, height: 42 },
  { x: 260, z: 45, radius: 76, height: 30 },
  { x: -45, z: 280, radius: 84, height: 26 }
];

export interface CampusCloud {
  x: number;
  y: number;
  z: number;
  scale: number;
}

function buildClouds(): CampusCloud[] {
  const random = makeRandom(0xc10d5);
  return Array.from({ length: 12 }, () => ({
    x: (random() - 0.5) * 260,
    y: 44 + random() * 12,
    z: (random() - 0.5) * 230,
    scale: 6 + random() * 8
  }));
}

export const CAMPUS_CLOUDS = buildClouds();

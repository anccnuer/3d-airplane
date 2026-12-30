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

/** 建筑统一采用实拍中的砖红墙、白色檐口/竖窗带、深蓝门、金色校训。 */
export const CAMPUS_FACADE = {
  wall: '#b8483c',
  roof: '#8d3b31',
  trim: '#d76a55',
  cornice: '#f2f0ea',
  window: '#f2f0ea',
  glass: '#3b4b5a',
  door: '#2b4257',
  gold: '#d9b45a',
  picket: '#f2f0ea'
} as const;

/** 操场与校园地面配色（以实拍视频为准：灰砖、旧红胶、深绿条纹草皮）。 */
export const CAMPUS_GROUND_PALETTE = {
  paving: '#9d9d9a',
  rubber: '#a4504a',
  rubberDark: '#8e4742',
  grassDark: '#2f6b36',
  grassLight: '#4e8a46',
  line: '#f2f2ea'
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
  windowStyle?: 'band' | 'small' | 'annex';
  bandSpacing?: number;
  bandWidth?: number;
  stairwells?: CampusStairwell[];
  signOnStairwell?: boolean;
}

type BuildingSpec = Omit<CampusBuilding, keyof CampusRect> & { px: PlanPixelRect };

const BUILDING_SPECS: BuildingSpec[] = [
  {
    id: 'warehouse', name: '库房', px: { minX: 255, maxX: 490, minY: 255, maxY: 310 },
    height: 5.4, floors: 1, windowStyle: 'annex',
    wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south'
  },
  {
    id: 'north-small', name: '北小楼', px: { minX: 545, maxX: 770, minY: 255, maxY: 340 },
    height: 12, floors: 3, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', trim: CAMPUS_FACADE.cornice,
    // 北小楼中间无大门，从东西两侧楼梯上楼
    stairwells: [
      { side: 'west', offset: 0, width: 6.0, protrusion: 3.0 },
      { side: 'east', offset: -4.3, width: 5.8, protrusion: 3.0 }
    ],
    doors: [
      { side: 'west', offset: 0 },
      { side: 'east', offset: -4.3 }
    ]
  },
  {
    id: 'small-class', name: '教室', px: { minX: 245, maxX: 345, minY: 350, maxY: 425 },
    height: 4.8, floors: 1, windowStyle: 'annex',
    wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south'
  },
  {
    id: 'multimedia', name: '多媒体教室', px: { minX: 355, maxX: 520, minY: 350, maxY: 440 },
    height: 4.8, floors: 1, windowStyle: 'annex',
    wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south'
  },
  {
    id: 'teaching-north', name: '教学楼', px: { minX: 462, maxX: 762, minY: 448, maxY: 590 },
    height: 12, floors: 3, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'east', doorSide: 'east', complexId: 'main', showLabel: false,
    trim: CAMPUS_FACADE.cornice
  },
  {
    id: 'teaching-west', name: '教学楼', px: { minX: 226, maxX: 520, minY: 581, maxY: 752 },
    height: 12, floors: 3, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'west', doorSide: 'west', complexId: 'main', showLabel: false,
    trim: CAMPUS_FACADE.cornice
  },
  {
    id: 'office', name: '办公楼', px: { minX: 479, maxX: 695, minY: 744, maxY: 865 },
    height: 12, floors: 3, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'south', complexId: 'main', showLabel: false,
    trim: CAMPUS_FACADE.cornice
  },
  {
    id: 'toilet', name: '厕所', px: { minX: 1060, maxX: 1110, minY: 550, maxY: 1055 },
    height: 3.4, floors: 1, wall: '#5ca8c9', roof: '#e8e2c8', trim: '#e8e2c8',
    doorColor: '#2c5f9e', windowStyle: 'small',
    labelSide: 'west', doorSide: 'west', showLabel: false
  },
  {
    id: 'guard', name: '传达室', px: { minX: 200, maxX: 265, minY: 880, maxY: 1015 },
    height: 4.2, floors: 1, windowStyle: 'annex',
    wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'south', doorSide: 'east', trim: CAMPUS_FACADE.trim
  },
  {
    id: 'wisdom', name: '智慧楼', px: { minX: 150, maxX: 1135, minY: 1060, maxY: 1180 },
    height: 12, floors: 3, wall: CAMPUS_FACADE.wall, roof: CAMPUS_FACADE.roof,
    labelSide: 'north', bandSpacing: 8.5, bandWidth: 2.8, trim: CAMPUS_FACADE.cornice,
    doors: [{ side: 'north', offset: -78 }, { side: 'north', offset: 78 }],
    stairwells: [
      { side: 'north', offset: -78, width: 9, protrusion: 5 },
      { side: 'north', offset: 78, width: 9, protrusion: 5 }
    ],
    signOnStairwell: true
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

/** 实拍为冬季落叶树：跑道东侧高杨树、庭院与花坛小树，均无绿色球冠。 */
export interface CampusTree {
  x: number;
  z: number;
  scale: number;
  kind: 'poplar' | 'ornamental';
}

export const CAMPUS_TREES: CampusTree[] = [
  // 跑道东侧厕所北段与跑道边一排高杨树
  ...[340, 420, 500].map((py) => ({
    ...pxToWorld(1085, py), scale: 1.35, kind: 'poplar' as const
  })),
  ...[600, 700, 800, 900, 980].map((py) => ({
    ...pxToWorld(1055, py), scale: 1.2, kind: 'poplar' as const
  })),
  // 篮球场四角与西门广场的观赏树
  { ...pxToWorld(450, 920), scale: 1.05, kind: 'ornamental' },
  { ...pxToWorld(460, 1000), scale: 1.0, kind: 'ornamental' },
  { ...pxToWorld(750, 920), scale: 1.1, kind: 'ornamental' },
  { ...pxToWorld(755, 1000), scale: 1.0, kind: 'ornamental' },
  ...[300, 395, 490, 585, 680, 775].map((py) => ({
    ...pxToWorld(205, py), scale: 1.15, kind: 'poplar' as const
  })),
  { ...pxToWorld(360, 810), scale: 0.9, kind: 'ornamental' }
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
  const cz = (building.minZ + building.maxZ) / 2;
  for (const stair of building.stairwells ?? []) {
    const halfW = stair.width / 2 + 0.7;
    if (stair.side === 'north' || stair.side === 'south') {
      const sx = cx + stair.offset;
      if (stair.side === 'north') {
        boxes.push({
          min: [sx - halfW, 0, building.minZ - stair.protrusion - 0.7],
          max: [sx + halfW, building.height + 1.35, building.minZ + 0.7]
        });
      } else {
        boxes.push({
          min: [sx - halfW, 0, building.maxZ - 0.7],
          max: [sx + halfW, building.height + 1.35, building.maxZ + stair.protrusion + 0.7]
        });
      }
    } else {
      const sz = cz + stair.offset;
      if (stair.side === 'west') {
        boxes.push({
          min: [building.minX - stair.protrusion - 0.7, 0, sz - halfW],
          max: [building.minX + 0.7, building.height + 1.35, sz + halfW]
        });
      } else {
        boxes.push({
          min: [building.maxX - 0.7, 0, sz - halfW],
          max: [building.maxX + stair.protrusion + 0.7, building.height + 1.35, sz + halfW]
        });
      }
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
/* 实拍细节：入口、校训、设施、彩绘墙、连廊与城市背景                       */
/* ------------------------------------------------------------------ */

export interface CampusEntrance {
  buildingId: string;
  side: CampusSide;
  /** 沿立面方向相对楼体中心的偏移（米）。 */
  offset: number;
  number?: string;
  canopy: boolean;
  steps: number;
  ramp?: boolean;
  width?: number;
}

/** 与立面白窗带避让的门位；教学西楼南立面正中（x=-45.63）为起飞窗，禁止设门。 */
export const CAMPUS_ENTRANCES: CampusEntrance[] = [
  // 平面图红圈标注的六个门位：主楼东西立面及庭院、办公楼两侧立面正中
  { buildingId: 'teaching-north', side: 'west', offset: 0, canopy: true, steps: 2, width: 2.6 },
  { buildingId: 'teaching-north', side: 'east', offset: 0, number: '3', canopy: true, steps: 2, width: 2.6 },
  { buildingId: 'teaching-north', side: 'south', offset: 0, canopy: true, steps: 2, width: 2.8 },
  { buildingId: 'teaching-west', side: 'west', offset: 0, number: '1', canopy: true, steps: 3, width: 2.6 },
  { buildingId: 'teaching-west', side: 'east', offset: 0, canopy: true, steps: 2, width: 2.4 },
  { buildingId: 'teaching-west', side: 'south', offset: 12, canopy: true, steps: 2, width: 2.2 },
  { buildingId: 'office', side: 'west', offset: 0, canopy: true, steps: 2, width: 2.6 },
  { buildingId: 'office', side: 'east', offset: 0, canopy: true, steps: 2, width: 2.4 },
  { buildingId: 'office', side: 'south', offset: 0, number: '2', canopy: true, steps: 3, ramp: true, width: 2.8 },
  { buildingId: 'north-small', side: 'west', offset: 0, canopy: true, steps: 2, width: 2.0 },
  { buildingId: 'north-small', side: 'east', offset: -4.3, canopy: true, steps: 2, width: 2.0 },
  { buildingId: 'multimedia', side: 'south', offset: 0, canopy: true, steps: 1, width: 2.0 },
  { buildingId: 'small-class', side: 'south', offset: 0, canopy: true, steps: 1, width: 2.0 },
  { buildingId: 'warehouse', side: 'south', offset: -10, canopy: false, steps: 1, width: 2.0 },
  { buildingId: 'guard', side: 'east', offset: 0, canopy: false, steps: 1, width: 1.6 }
];

export interface CampusMottoSign {
  buildingId: string;
  side: CampusSide;
  offset: number;
  y: number;
  lines: string[];
  color: 'gold' | 'blue' | 'white' | 'red';
  charHeight: number;
  emblem?: 'leaf' | 'sun';
}

/** 金色竖排校训与蓝色个性标语（实拍墙面）。 */
export const CAMPUS_MOTTO_SIGNS: CampusMottoSign[] = [
  { buildingId: 'office', side: 'west', offset: 0, y: 7.8, lines: ['品正', '学实', '体健', '志高'], color: 'gold', charHeight: 1.25, emblem: 'leaf' },
  { buildingId: 'teaching-west', side: 'west', offset: 8, y: 7.0, lines: ['品正', '学实', '体健', '志高'], color: 'gold', charHeight: 1.2, emblem: 'leaf' },
  { buildingId: 'teaching-north', side: 'east', offset: -7, y: 7.0, lines: ['勤奋', '团结', '诚实', '勇敢'], color: 'gold', charHeight: 1.15 },
  { buildingId: 'wisdom', side: 'north', offset: 0, y: 7.0, lines: ['保护', '个性', '尊重', '个性'], color: 'blue', charHeight: 1.1, emblem: 'sun' }
];

export type CampusPropKind =
  | 'bulletin' | 'displayStand' | 'led' | 'notice' | 'bin' | 'mailbox'
  | 'booth' | 'planter' | 'bench' | 'picket' | 'shrub' | 'snow'
  | 'courtHoop' | 'bollard' | 'flagpole';

export interface CampusProp {
  kind: CampusPropKind;
  x: number;
  z: number;
  y?: number;
  rotationY?: number;
  width?: number;
  depth?: number;
  height?: number;
}

const WEST_WALK_X = pxToWorld(205, 0).x;
const WEST_WALL_X = pxToWorld(216, 0).x;
const COURT_CENTER_Z = (CAMPUS_COURTS.minZ + CAMPUS_COURTS.maxZ) / 2;

export const CAMPUS_PROPS: CampusProp[] = [
  // 西侧通道带弧形顶的玻璃宣传栏
  ...[330, 385, 440, 495, 550].map((py) => ({
    kind: 'bulletin' as const, ...pxToWorld(204, py), rotationY: Math.PI / 2
  })),
  // 教学西楼西墙南侧宣传栏
  ...[630, 690].map((py) => ({
    kind: 'bulletin' as const, ...pxToWorld(217, py), rotationY: -Math.PI / 2
  })),
  // 教学西楼南立面窗下斜置展示台（避让起飞窗与南侧门）
  ...[260, 290, 320, 350, 410, 440, 470, 500].map((px) => ({
    kind: 'displayStand' as const, ...pxToWorld(px, 766), rotationY: 0
  })),
  // 办公楼与教学楼转角的大屏、公示牌、信箱、电话亭、桌椅
  { kind: 'led', ...pxToWorld(472, 782), rotationY: 0, width: 5.2, height: 3.0 },
  { kind: 'led', ...pxToWorld(446, 760), rotationY: -Math.PI / 2, width: 4.0, height: 2.6 },
  { kind: 'notice', ...pxToWorld(490, 770), rotationY: 0, width: 2.6, height: 1.6 },
  { kind: 'notice', ...pxToWorld(240, 795), rotationY: 0, width: 2.4, height: 1.4 },
  { kind: 'booth', ...pxToWorld(470, 838), rotationY: 0 },
  { kind: 'mailbox', ...pxToWorld(482, 780), rotationY: 0 },
  { kind: 'bin', ...pxToWorld(460, 785) },
  { kind: 'bin', ...pxToWorld(486, 785) },
  { kind: 'bin', ...pxToWorld(214, 600) },
  { kind: 'bin', ...pxToWorld(222, 600) },
  { kind: 'bench', ...pxToWorld(455, 845) },
  { kind: 'planter', ...pxToWorld(1030, 890), height: 0.85 },
  { kind: 'planter', ...pxToWorld(790, 600), height: 0.85 },
  { kind: 'flagpole', ...pxToWorld(925, 1070), height: 11 },
  // 南侧深灰球场四架蓝底座篮架
  { kind: 'courtHoop', x: CAMPUS_COURTS.minX - 0.8, z: COURT_CENTER_Z, rotationY: Math.PI / 2 },
  { kind: 'courtHoop', x: CAMPUS_COURT_SPLIT_X - 0.5, z: COURT_CENTER_Z, rotationY: -Math.PI / 2 },
  { kind: 'courtHoop', x: CAMPUS_COURT_SPLIT_X + 0.5, z: COURT_CENTER_Z, rotationY: Math.PI / 2 },
  { kind: 'courtHoop', x: CAMPUS_COURTS.maxX + 0.8, z: COURT_CENTER_Z, rotationY: -Math.PI / 2 },
  // 西门广场警示桩
  { kind: 'bollard', x: -79.5, z: 12.4 },
  { kind: 'bollard', x: -79.5, z: 28.1 }
];

/** 彩绘矮墙与体育横幅围栏：相邻校园围墙内侧，不新增碰撞体。 */
export interface CampusWallArt {
  min: Vec3;
  max: Vec3;
  facing: CampusSide;
  style: 'sportsMural' | 'sportsBanner';
}

export const CAMPUS_WALL_ART: CampusWallArt[] = [
  // 彩绘直接覆盖厕所西立面（实拍中的高位小窗、蓝紫拱门与儿童运动壁画）
  {
    min: [pxToWorld(1058, 0).x, 0, pxToWorld(0, 560).z],
    max: [pxToWorld(1060, 0).x, 2.2, pxToWorld(0, 1040).z],
    facing: 'west', style: 'sportsMural'
  },
  {
    min: [pxToWorld(1051, 0).x, 0, pxToWorld(0, 360).z],
    max: [pxToWorld(1053, 0).x, 2.0, pxToWorld(0, 980).z],
    facing: 'west', style: 'sportsBanner'
  }
];

/* ------------------------------------------------------------------ */
/* 校园远景：确定性城市住宅与高层（以实拍为准，无山丘云朵）                 */
/* ------------------------------------------------------------------ */

function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export interface CampusNeighborBlock extends CampusRect {
  height: number;
  tone: number;
  style: 'apartment' | 'tower';
  roof: 'red' | 'flat';
}

function buildNeighborhood(): CampusNeighborBlock[] {
  const random = makeRandom(0x5c00b);
  const near: PlanPixelRect[] = [
    // 西侧（燕京南北街外）5-6 层老旧红/米色住宅
    { minX: -160, maxX: -112, minY: -88, maxY: -18 },
    { minX: -162, maxX: -115, minY: 8, maxY: 78 },
    // 北侧住宅
    { minX: -92, maxX: -22, minY: -166, maxY: -120 },
    { minX: 4, maxX: 74, minY: -168, maxY: -122 },
    { minX: 92, maxX: 156, minY: -162, maxY: -118 },
    // 东侧住宅
    { minX: 116, maxX: 164, minY: -88, maxY: -8 },
    { minX: 118, maxX: 166, minY: 14, maxY: 84 },
    // 南侧住宅
    { minX: -92, maxX: -18, minY: 118, maxY: 162 },
    { minX: 12, maxX: 82, minY: 120, maxY: 164 }
  ];
  const blocks: CampusNeighborBlock[] = near.map((rect) => ({
    ...pxRect(rect),
    height: 17 + random() * 7,
    tone: random(),
    style: 'apartment',
    roof: 'red'
  }));
  // 更远处的 18-26 层灰白/橙色高层塔楼
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2 + 0.12;
    const radius = 185 + random() * 70;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.92;
    const width = 14 + random() * 12;
    const depth = 12 + random() * 10;
    blocks.push({
      minX: x - width / 2,
      maxX: x + width / 2,
      minZ: z - depth / 2,
      maxZ: z + depth / 2,
      height: 48 + random() * 32,
      tone: random(),
      style: 'tower',
      roof: 'flat'
    });
  }
  return blocks;
}

export const CAMPUS_NEIGHBORHOOD = buildNeighborhood();

/** 庭院与西路上空的架空线（实拍可见）。 */
export const CAMPUS_WIRES: { from: Vec3; to: Vec3 }[] = [
  { from: [WEST_WALK_X, 10.5, -52], to: [WEST_WALL_X + 4, 10.2, -20] },
  { from: [WEST_WALK_X, 11.4, -52.4], to: [WEST_WALL_X + 4, 11.0, -20.4] },
  { from: [-70, 11.0, 18], to: [-26, 10.6, 26] }
];

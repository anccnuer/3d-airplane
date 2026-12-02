import { CAMPUS, CLASSROOM_SCALE, WORLD, type Aabb, type Vec3 } from './constants';

const S = CLASSROOM_SCALE;

/* ------------------------------------------------------------------ */
/* 窗户开口：东墙 index 1，面向操场                                     */
/* ------------------------------------------------------------------ */

const WINDOW_INDEX = 1;
const WINDOW_SIDE_SIGN = 1;
const windowZ = (-8 + WINDOW_INDEX * 5.4) * S;
const windowY = 4.7 * S;
const windowWidth = 4.4 * S;
const windowHeight = 3.1 * S;

export const WINDOW_OPENING = {
  index: WINDOW_INDEX,
  side: 'east' as const,
  sideSign: WINDOW_SIDE_SIGN,
  x: WINDOW_SIDE_SIGN * (WORLD.width / 2),
  z: windowZ,
  y: windowY,
  width: windowWidth,
  height: windowHeight,
  zMin: windowZ - windowWidth / 2,
  zMax: windowZ + windowWidth / 2,
  yMin: windowY - windowHeight / 2,
  yMax: windowY + windowHeight / 2
} as const;

/* ------------------------------------------------------------------ */
/* 教室壳体：视觉墙段与碰撞体同源                                      */
/* ------------------------------------------------------------------ */

export interface RoomWallSegment {
  min: Vec3;
  max: Vec3;
  /** 墙体厚度所在的轴，碰撞体沿该轴加厚。 */
  axis: 'x' | 'z';
}

/** 碰撞体相对视觉墙体的额外厚度（总厚 1.0m，避免子弹 0.63m/tick 穿墙）。 */
const SOLID_PAD = 0.2;

export function buildRoomWallSegments(): RoomWallSegment[] {
  const halfWidth = WORLD.width / 2;
  const halfDepth = WORLD.depth / 2;
  const halfThickness = WORLD.wallThickness / 2;
  const height = WORLD.height;
  const opening = WINDOW_OPENING;
  const sign = WINDOW_OPENING.sideSign;
  const windowWallX = sign * halfWidth;
  const oppositeWallX = -sign * halfWidth;

  return [
    // 黑板侧（北）与后墙（南）
    {
      min: [-halfWidth, 0, -halfDepth - halfThickness],
      max: [halfWidth, height, -halfDepth + halfThickness],
      axis: 'z'
    },
    {
      min: [-halfWidth, 0, halfDepth - halfThickness],
      max: [halfWidth, height, halfDepth + halfThickness],
      axis: 'z'
    },
    // 无开口的一侧整墙
    {
      min: [oppositeWallX - halfThickness, 0, -halfDepth],
      max: [oppositeWallX + halfThickness, height, halfDepth],
      axis: 'x'
    },
    // 开窗一侧：窗洞左侧（z < zMin）
    {
      min: [windowWallX - halfThickness, 0, -halfDepth],
      max: [windowWallX + halfThickness, height, opening.zMin],
      axis: 'x'
    },
    // 开窗一侧：窗洞右侧（z > zMax）
    {
      min: [windowWallX - halfThickness, 0, opening.zMax],
      max: [windowWallX + halfThickness, height, halfDepth],
      axis: 'x'
    },
    // 开窗一侧：窗台以下
    {
      min: [windowWallX - halfThickness, 0, opening.zMin],
      max: [windowWallX + halfThickness, opening.yMin, opening.zMax],
      axis: 'x'
    },
    // 开窗一侧：窗楣以上
    {
      min: [windowWallX - halfThickness, opening.yMax, opening.zMin],
      max: [windowWallX + halfThickness, height, opening.zMax],
      axis: 'x'
    }
  ];
}

/** 屋顶实体（同时用于渲染与碰撞），略微外挑形成檐口。 */
export const ROOM_ROOF: Aabb = {
  min: [-WORLD.width / 2 - 0.4 * S, WORLD.height, -WORLD.depth / 2 - 0.4 * S],
  max: [WORLD.width / 2 + 0.4 * S, WORLD.height + 1, WORLD.depth / 2 + 0.4 * S]
};

export const ROOM_WALL_SEGMENTS: RoomWallSegment[] = buildRoomWallSegments();

export function buildRoomSolids(): Aabb[] {
  const solids: Aabb[] = ROOM_WALL_SEGMENTS.map((segment) => {
    const min: Vec3 = [...segment.min];
    const max: Vec3 = [...segment.max];
    if (segment.axis === 'x') {
      min[0] -= SOLID_PAD;
      max[0] += SOLID_PAD;
    } else {
      min[2] -= SOLID_PAD;
      max[2] += SOLID_PAD;
    }
    return { min, max };
  });
  solids.push(ROOM_ROOF);
  return solids;
}

export const ROOM_SOLIDS: Aabb[] = buildRoomSolids();

/* ------------------------------------------------------------------ */
/* 校园布局：参考燕京小学平面图（北 -Z，东 +X）                         */
/* ------------------------------------------------------------------ */

export interface CampusRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type CampusSide = 'north' | 'south' | 'east' | 'west';

export interface CampusBuilding extends CampusRect {
  id: string;
  name: string;
  height: number;
  wall: string;
  roof: string;
  labelSide: CampusSide;
  doorSide?: CampusSide;
  showLabel?: boolean;
  /** 同一栋楼的各翼共享 complexId；客户端据此连成一体、不生成内侧立面。 */
  complexId?: string;
  /** 与其它楼体或教室外壳贴合的边：跳过该侧窗户与檐口外挑。 */
  attachedSides?: CampusSide[];
  /** 檐口/腰线强调色，用于智慧楼、传达室。 */
  trim?: string;
}

export const CAMPUS_BUILDINGS: CampusBuilding[] = [
  {
    id: 'teaching-north',
    name: '教学楼',
    minX: -37,
    maxX: 21,
    minZ: -47,
    maxZ: -21,
    height: 16,
    wall: '#8c939b',
    roof: '#5b626a',
    labelSide: 'east',
    doorSide: 'east',
    complexId: 'main',
    attachedSides: ['south']
  },
  {
    id: 'teaching-west',
    name: '教学楼',
    minX: -84,
    maxX: -27,
    minZ: -21,
    maxZ: 5,
    height: 16,
    wall: '#8c939b',
    roof: '#5b626a',
    labelSide: 'west',
    doorSide: 'west',
    complexId: 'main',
    attachedSides: ['east', 'north']
  },
  {
    id: 'office',
    name: '办公楼',
    minX: -34,
    maxX: 8,
    minZ: 21,
    maxZ: 38,
    height: 12,
    wall: '#8c939b',
    roof: '#5b626a',
    labelSide: 'south',
    doorSide: 'south',
    complexId: 'main',
    attachedSides: ['north']
  },
  {
    id: 'warehouse',
    name: '库房',
    minX: -88,
    maxX: -32,
    minZ: -74,
    maxZ: -66,
    height: 6,
    wall: '#5b93c4',
    roof: '#2f5d86',
    labelSide: 'south',
    doorSide: 'north'
  },
  {
    id: 'small-class',
    name: '教室',
    minX: -80,
    maxX: -60,
    minZ: -58,
    maxZ: -48,
    height: 8,
    wall: '#5b93c4',
    roof: '#2f5d86',
    labelSide: 'south',
    doorSide: 'south'
  },
  {
    id: 'multimedia',
    name: '多媒体教室',
    minX: -58,
    maxX: -27,
    minZ: -58,
    maxZ: -47,
    height: 9,
    wall: '#8c939b',
    roof: '#5b626a',
    labelSide: 'south',
    doorSide: 'south'
  },
  {
    id: 'north-small',
    name: '北小楼',
    minX: -21,
    maxX: 23,
    minZ: -74,
    maxZ: -62,
    height: 10,
    wall: '#5b93c4',
    roof: '#2f5d86',
    labelSide: 'south',
    doorSide: 'south'
  },
  {
    id: 'toilet',
    name: '厕所',
    minX: 82,
    maxX: 88,
    minZ: -25,
    maxZ: 47,
    height: 6,
    wall: '#e9e5db',
    roof: '#b8b1a4',
    labelSide: 'west',
    doorSide: 'east'
  },
  {
    id: 'guard',
    name: '传达室',
    minX: -88,
    maxX: -77,
    minZ: 26,
    maxZ: 38,
    height: 4,
    wall: '#efece4',
    roof: '#d9822b',
    labelSide: 'south',
    doorSide: 'east',
    trim: '#d9822b'
  },
  {
    id: 'wisdom',
    name: '智慧楼',
    minX: -96,
    maxX: 96,
    minZ: 58,
    maxZ: 72,
    height: 8,
    wall: '#ece9e1',
    roof: '#d9822b',
    labelSide: 'north',
    doorSide: 'north',
    trim: '#d9822b'
  }
];

export const CAMPUS_TRACK = {
  centerX: 50,
  centerZ: -11,
  width: 53,
  depth: 116
} as const;

export const CAMPUS_TRACK_RECT: CampusRect = {
  minX: CAMPUS_TRACK.centerX - CAMPUS_TRACK.width / 2,
  maxX: CAMPUS_TRACK.centerX + CAMPUS_TRACK.width / 2,
  minZ: CAMPUS_TRACK.centerZ - CAMPUS_TRACK.depth / 2,
  maxZ: CAMPUS_TRACK.centerZ + CAMPUS_TRACK.depth / 2
};

/** 跑道内部的足球场，位于跑道北半段。 */
export const CAMPUS_PITCH: CampusRect = {
  minX: 31,
  maxX: 68,
  minZ: -59,
  maxZ: 10
};

/** 两片并排篮球场的并集，中间分界在 x = -7。 */
export const CAMPUS_COURTS: CampusRect = {
  minX: -29,
  maxX: 15,
  minZ: 42,
  maxZ: 58
};

export const CAMPUS_COURT_SPLIT_X = -7;

export const CAMPUS_SAND_PIT: CampusRect = {
  minX: 38,
  maxX: 58,
  minZ: 34,
  maxZ: 42
};

export const CAMPUS_GREEN_BELT: CampusRect[] = [
  { minX: -CAMPUS.width / 2, maxX: CAMPUS.width / 2, minZ: -CAMPUS.depth / 2, maxZ: -70 },
  { minX: -CAMPUS.width / 2, maxX: CAMPUS.width / 2, minZ: 70, maxZ: CAMPUS.depth / 2 },
  { minX: -CAMPUS.width / 2, maxX: -85, minZ: -CAMPUS.depth / 2, maxZ: CAMPUS.depth / 2 },
  { minX: 85, maxX: CAMPUS.width / 2, minZ: -CAMPUS.depth / 2, maxZ: CAMPUS.depth / 2 }
];

/** 围墙内侧绿篱，东西门处断开；全部为视觉体量，不参与碰撞。 */
export const CAMPUS_HEDGES: Aabb[] = [
  { min: [-85, 0, -70.6], max: [85, 0.8, -69.4] },
  { min: [-85, 0, 69.4], max: [85, 0.8, 70.6] },
  { min: [-85.6, 0, -75], max: [-84.4, 0.8, 16] },
  { min: [-85.6, 0, 38], max: [-84.4, 0.8, 75] },
  { min: [84.4, 0, -75], max: [85.6, 0.8, -38] },
  { min: [84.4, 0, -28], max: [85.6, 0.8, -25] },
  { min: [84.4, 0, 47], max: [85.6, 0.8, 75] }
];

/** 主体建筑上翼与跑道之间的绿篱带。 */
export const CAMPUS_PLANTERS: Aabb[] = [
  { min: [21.4, 0, -45], max: [26.6, 0.7, -43.4] }
];

export const CAMPUS_TREES: { x: number; z: number; scale: number }[] = [
  { x: -50, z: 44, scale: 1.1 },
  { x: -50, z: 56, scale: 1.0 },
  { x: 20, z: 44, scale: 1.15 },
  { x: 20, z: 52, scale: 1.05 },
  { x: -38, z: 48, scale: 0.95 },
  { x: -64, z: 52, scale: 0.9 },
  { x: -80, z: 48, scale: 1.0 },
  { x: -62, z: 40, scale: 0.9 }
];

export interface CampusFenceSegment {
  min: Vec3;
  max: Vec3;
}

const FENCE_HALF_THICKNESS = 0.4;
const FENCE_HEIGHT = 2.4;

export const CAMPUS_FENCE: CampusFenceSegment[] = [
  {
    min: [-CAMPUS.width / 2, 0, -CAMPUS.depth / 2 - FENCE_HALF_THICKNESS],
    max: [CAMPUS.width / 2, FENCE_HEIGHT, -CAMPUS.depth / 2 + FENCE_HALF_THICKNESS]
  },
  {
    min: [-CAMPUS.width / 2, 0, CAMPUS.depth / 2 - FENCE_HALF_THICKNESS],
    max: [CAMPUS.width / 2, FENCE_HEIGHT, CAMPUS.depth / 2 + FENCE_HALF_THICKNESS]
  },
  // 西墙：门洞 z 16~26
  {
    min: [-CAMPUS.width / 2 - FENCE_HALF_THICKNESS, 0, -CAMPUS.depth / 2],
    max: [-CAMPUS.width / 2 + FENCE_HALF_THICKNESS, FENCE_HEIGHT, 16]
  },
  {
    min: [-CAMPUS.width / 2 - FENCE_HALF_THICKNESS, 0, 26],
    max: [-CAMPUS.width / 2 + FENCE_HALF_THICKNESS, FENCE_HEIGHT, CAMPUS.depth / 2]
  },
  // 东墙：门洞 z -38~-28
  {
    min: [CAMPUS.width / 2 - FENCE_HALF_THICKNESS, 0, -CAMPUS.depth / 2],
    max: [CAMPUS.width / 2 + FENCE_HALF_THICKNESS, FENCE_HEIGHT, -38]
  },
  {
    min: [CAMPUS.width / 2 - FENCE_HALF_THICKNESS, 0, -28],
    max: [CAMPUS.width / 2 + FENCE_HALF_THICKNESS, FENCE_HEIGHT, CAMPUS.depth / 2]
  }
];

export const CAMPUS_GATE_POSTS: Aabb[] = [
  { min: [-90.6, 0, 15], max: [-89.4, 3.2, 16] },
  { min: [-90.6, 0, 26], max: [-89.4, 3.2, 27] },
  { min: [89.4, 0, -39], max: [90.6, 3.2, -38] },
  { min: [89.4, 0, -28], max: [90.6, 3.2, -27] }
];

const CAMPUS_BUILDING_SOLIDS: Aabb[] = CAMPUS_BUILDINGS.map((building) => ({
  min: [building.minX - 0.7, 0, building.minZ - 0.7],
  max: [building.maxX + 0.7, building.height + 0.9, building.maxZ + 0.7]
}));

export function buildCampusSolids(): Aabb[] {
  return [...CAMPUS_BUILDING_SOLIDS, ...CAMPUS_FENCE];
}

export const CAMPUS_SOLIDS: Aabb[] = buildCampusSolids();

/** 服务端需要的全部实体碰撞体：教室壳体 + 校园建筑/围墙。 */
export const SOLID_COLLIDERS: Aabb[] = [...ROOM_SOLIDS, ...CAMPUS_SOLIDS];

/** 相机防穿墙只使用教室壳体与建筑，避免在围墙附近过度拉近。 */
export const CAMERA_SOLIDS: Aabb[] = [...ROOM_SOLIDS, ...CAMPUS_BUILDING_SOLIDS];

/* ------------------------------------------------------------------ */
/* 校园远景（确定性，客户端直接渲染）                                  */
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
    const radius = 122 + random() * 58;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.82;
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
  { x: -230, z: -60, radius: 70, height: 34 },
  { x: 60, z: -250, radius: 90, height: 42 },
  { x: 240, z: 40, radius: 76, height: 30 },
  { x: -40, z: 260, radius: 84, height: 26 }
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
    x: (random() - 0.5) * 240,
    y: 42 + random() * 12,
    z: (random() - 0.5) * 210,
    scale: 6 + random() * 8
  }));
}

export const CAMPUS_CLOUDS = buildClouds();

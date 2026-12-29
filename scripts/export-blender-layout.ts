import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CAMERA_SOLIDS,
  CAMPUS,
  CAMPUS_BUILDINGS,
  CAMPUS_COURTS,
  CAMPUS_COURT_SPLIT_X,
  CAMPUS_ENTRANCES,
  CAMPUS_FACADE,
  CAMPUS_FENCE,
  CAMPUS_GATE_BEAMS,
  CAMPUS_GATE_POSTS,
  CAMPUS_GATE_SIGNS,
  CAMPUS_GROUND_PALETTE,
  CAMPUS_GREEN_BELT,
  CAMPUS_HEDGES,
  CAMPUS_MOTTO_SIGNS,
  CAMPUS_NEIGHBORHOOD,
  CAMPUS_PAVING,
  CAMPUS_PITCH,
  CAMPUS_PITCH_MARKINGS,
  CAMPUS_PLANTERS,
  CAMPUS_PROPS,
  CAMPUS_SAND_PIT,
  CAMPUS_SAND_PIT_GRID,
  CAMPUS_SCHOOL_STONE,
  CAMPUS_SOUTH_STREET,
  CAMPUS_STREET_SIGN,
  CAMPUS_TRACK_FIELD,
  CAMPUS_TRACK_OVAL,
  CAMPUS_TRACK_RECT,
  CAMPUS_TREES,
  CAMPUS_WALL_ART,
  CAMPUS_WEST_STREET,
  CAMPUS_WIRES,
  CLASSROOM_CAVITY,
  CLASSROOM_FLOOR_Y,
  CLASSROOM_OFFSET,
  CLASSROOM_ORIGIN_PX,
  CLASSROOM_SCALE,
  DESK_COLLIDERS,
  PLAN_IMAGE,
  PLAN_ORIGIN_PX,
  PLAN_SCALE,
  PLANE_SCALE,
  PLANES,
  PLAYER_COLORS,
  ROOM_WALL_SEGMENTS,
  SOLID_COLLIDERS,
  SPAWN_POINTS,
  WINDOW_OPENING,
  WORLD
} from '../packages/shared/src/index';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(root, 'assets/blender/layout.json');

export function buildBlenderLayout() {
  return {
    plan: { image: PLAN_IMAGE, originPx: PLAN_ORIGIN_PX, scale: PLAN_SCALE },
    world: WORLD,
    campus: CAMPUS,
    classroomScale: CLASSROOM_SCALE,
    classroomOriginPx: CLASSROOM_ORIGIN_PX,
    classroomOffset: CLASSROOM_OFFSET,
    classroomFloorY: CLASSROOM_FLOOR_Y,
    classroomCavity: CLASSROOM_CAVITY,
    planeScale: PLANE_SCALE,
    windowOpening: WINDOW_OPENING,
    roomWallSegments: ROOM_WALL_SEGMENTS,
    deskColliders: DESK_COLLIDERS,
    spawnPoints: SPAWN_POINTS,
    facade: CAMPUS_FACADE,
    buildings: CAMPUS_BUILDINGS,
    groundPalette: CAMPUS_GROUND_PALETTE,
    trackRect: CAMPUS_TRACK_RECT,
    trackOval: CAMPUS_TRACK_OVAL,
    trackField: CAMPUS_TRACK_FIELD,
    pitch: CAMPUS_PITCH,
    pitchMarkings: CAMPUS_PITCH_MARKINGS,
    courts: CAMPUS_COURTS,
    courtSplitX: CAMPUS_COURT_SPLIT_X,
    sandPit: CAMPUS_SAND_PIT,
    sandPitGrid: CAMPUS_SAND_PIT_GRID,
    paving: CAMPUS_PAVING,
    westStreet: CAMPUS_WEST_STREET,
    southStreet: CAMPUS_SOUTH_STREET,
    greenBelts: CAMPUS_GREEN_BELT,
    hedges: CAMPUS_HEDGES,
    planters: CAMPUS_PLANTERS,
    trees: CAMPUS_TREES,
    fence: CAMPUS_FENCE,
    gatePosts: CAMPUS_GATE_POSTS,
    gateBeams: CAMPUS_GATE_BEAMS,
    gateSigns: CAMPUS_GATE_SIGNS,
    schoolStone: CAMPUS_SCHOOL_STONE,
    streetSign: CAMPUS_STREET_SIGN,
    entrances: CAMPUS_ENTRANCES,
    mottoSigns: CAMPUS_MOTTO_SIGNS,
    props: CAMPUS_PROPS,
    wallArt: CAMPUS_WALL_ART,
    neighborhood: CAMPUS_NEIGHBORHOOD,
    wires: CAMPUS_WIRES,
    solidColliders: SOLID_COLLIDERS,
    cameraSolids: CAMERA_SOLIDS,
    planes: PLANES,
    playerColors: PLAYER_COLORS
  };
}

const expected = `${JSON.stringify(buildBlenderLayout(), null, 2)}\n`;

if (process.argv.includes('--check')) {
  const actual = readFileSync(target, 'utf8');
  if (actual !== expected) {
    console.error(`${target} is stale, run npm run export:blender-layout`);
    process.exit(1);
  }
  console.log(`${target} is in sync`);
} else {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, expected);
  console.log(`wrote ${target}`);
}

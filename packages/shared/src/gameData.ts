import {
  AIR_SPAWN_POINTS,
  AIR_SPAWN_ROTATIONS,
  BULLET_RADIUS,
  CAMPUS,
  CLASSROOM_FLOOR_Y,
  CLASSROOM_OFFSET,
  COLLISION_COOLDOWN_MS,
  COLLISION_DAMAGE,
  DESK_COLLIDERS,
  DISCONNECT_GRACE_SECONDS,
  MATCH_SECONDS,
  MAX_PLAYERS,
  MIN_FLIGHT_HEIGHT,
  PLAYER_COLORS,
  PLAYER_RADIUS,
  RESPAWN_SECONDS,
  ROOM_CODE_LENGTH,
  SPAWN_INVULNERABLE_SECONDS,
  SPAWN_POINTS,
  SPAWN_ROTATIONS,
  SPAWN_ROTATION,
  TICK_RATE,
  WORLD,
  type Aabb,
  type Vec3
} from './constants';
import { SOLID_COLLIDERS, WINDOW_OPENING } from './layout';
import { PLANES, type PlaneConfig } from './planes';

export interface GameData {
  tickRate: number;
  matchSeconds: number;
  respawnSeconds: number;
  spawnInvulnerableSeconds: number;
  disconnectGraceSeconds: number;
  maxPlayers: number;
  roomCodeLength: number;
  world: {
    width: number;
    depth: number;
    height: number;
    wallThickness: number;
  };
  campus: {
    width: number;
    depth: number;
    height: number;
  };
  minFlightHeight: number;
  playerRadius: number;
  bulletRadius: number;
  collisionDamage: number;
  collisionCooldownMs: number;
  spawnRotation: Vec3;
  spawnRotations: Vec3[];
  windowOpening: {
    side: string;
    x: number;
    z: number;
    y: number;
    width: number;
    height: number;
    xMin: number;
    xMax: number;
    zMin: number;
    zMax: number;
    yMin: number;
    yMax: number;
  };
  spawnPoints: Vec3[];
  airSpawnPoints: Vec3[];
  airSpawnRotations: Vec3[];
  deskColliders: Aabb[];
  solidColliders: Aabb[];
  planes: PlaneConfig[];
  playerColors: string[];
}

export function buildGameData(): GameData {
  return {
    tickRate: TICK_RATE,
    matchSeconds: MATCH_SECONDS,
    respawnSeconds: RESPAWN_SECONDS,
    spawnInvulnerableSeconds: SPAWN_INVULNERABLE_SECONDS,
    disconnectGraceSeconds: DISCONNECT_GRACE_SECONDS,
    maxPlayers: MAX_PLAYERS,
    roomCodeLength: ROOM_CODE_LENGTH,
    world: { ...WORLD },
    campus: { ...CAMPUS },
    minFlightHeight: MIN_FLIGHT_HEIGHT,
    playerRadius: PLAYER_RADIUS,
    bulletRadius: BULLET_RADIUS,
    collisionDamage: COLLISION_DAMAGE,
    collisionCooldownMs: COLLISION_COOLDOWN_MS,
    spawnRotation: [...SPAWN_ROTATION],
    spawnRotations: SPAWN_ROTATIONS.map((rotation) => [...rotation]),
    windowOpening: { ...WINDOW_OPENING },
    spawnPoints: SPAWN_POINTS.map((point) => [...point]),
    airSpawnPoints: AIR_SPAWN_POINTS.map((point) => [...point]),
    airSpawnRotations: AIR_SPAWN_ROTATIONS.map((rotation) => [...rotation]),
    deskColliders: DESK_COLLIDERS.map((box) => ({
      min: [box.min[0] + CLASSROOM_OFFSET[0], box.min[1] + CLASSROOM_FLOOR_Y,
        box.min[2] + CLASSROOM_OFFSET[1]],
      max: [box.max[0] + CLASSROOM_OFFSET[0], box.max[1] + CLASSROOM_FLOOR_Y,
        box.max[2] + CLASSROOM_OFFSET[1]]
    })),
    solidColliders: SOLID_COLLIDERS.map((box) => ({
      min: [...box.min],
      max: [...box.max]
    })),
    planes: PLANES.map((plane) => ({ ...plane })),
    playerColors: [...PLAYER_COLORS]
  };
}

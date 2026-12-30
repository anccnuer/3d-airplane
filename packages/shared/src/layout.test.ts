import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAMPUS_BUILDINGS,
  CAMPUS_COURTS,
  CAMPUS_ENTRANCES,
  CAMPUS_FACADE,
  CAMPUS_FENCE,
  CAMPUS_MOTTO_SIGNS,
  CAMPUS_NEIGHBORHOOD,
  CAMPUS_PITCH,
  CAMPUS_PROPS,
  CAMPUS_SAND_PIT,
  CAMPUS_SOLIDS,
  CAMPUS_TRACK_FIELD,
  CAMPUS_WALL_ART,
  CAMPUS_TRACK_OVAL,
  CAMPUS_TRACK_RECT,
  CLASSROOM_EXIT_WINDOW,
  CLASSROOM_FLOOR_Y,
  CLASSROOM_OFFSET,
  CLASSROOM_ROOM,
  DESK_COLLIDERS,
  PLAYER_RADIUS,
  SOLID_COLLIDERS,
  SPAWN_POINTS,
  SPAWN_ROTATIONS,
  WINDOW_OPENING,
  WORLD,
  pxRect,
  type CampusBuilding
} from './index';

const MAIN_WING_IDS = ['teaching-north', 'teaching-west', 'office'] as const;

function wing(id: string): CampusBuilding {
  const building = CAMPUS_BUILDINGS.find((item) => item.id === id);
  assert.ok(building, `missing building ${id}`);
  return building;
}

test('teaching building and office form one connected main complex', () => {
  const wings = CAMPUS_BUILDINGS.filter((building) => building.complexId === 'main');
  assert.deepEqual(wings.map((building) => building.id).sort(), [...MAIN_WING_IDS].sort());
  assert.deepEqual(wings.map((building) => building.name), ['教学楼', '教学楼', '办公楼']);
  const north = wing('teaching-north');
  const west = wing('teaching-west');
  const office = wing('office');
  assert.ok(north.minX < west.maxX && north.minZ <= west.maxZ,
    'teaching-north must connect to teaching-west');
  assert.ok(office.minX < west.maxX && office.minZ < west.maxZ,
    'office must connect to teaching-west');
  const westPx = pxRect({ minX: 226, maxX: 520, minY: 581, maxY: 752 });
  assert.deepEqual([west.minX, west.maxX, west.minZ, west.maxZ],
    [westPx.minX, westPx.maxX, westPx.minZ, westPx.maxZ]);
});

test('multimedia classroom stays separate from the teaching building', () => {
  const multimedia = wing('multimedia');
  const north = wing('teaching-north');
  assert.ok(multimedia.maxZ < north.minZ, 'multimedia overlaps teaching-north');
  const roofOverhang = 0.7;
  assert.ok(multimedia.maxZ + roofOverhang < north.minZ - roofOverhang,
    'multimedia roof touches teaching-north roof');
});

test('starting classroom is a second-floor room aligned with the original facade window band', () => {
  const west = wing('teaching-west');
  assert.equal(WINDOW_OPENING.side, 'south');
  assert.ok(CLASSROOM_ROOM.min[0] > west.minX && CLASSROOM_ROOM.max[0] < west.maxX);
  assert.ok(CLASSROOM_ROOM.min[2] > west.minZ);
  assert.ok(Math.abs(CLASSROOM_ROOM.max[2] - west.maxZ) < 0.01,
    'classroom south wall must be flush with the teaching building facade');
  assert.ok(CLASSROOM_ROOM.min[1] >= 4 && CLASSROOM_ROOM.max[1] <= west.height);
  assert.ok(WINDOW_OPENING.xMin > CLASSROOM_ROOM.min[0] &&
    WINDOW_OPENING.xMax < CLASSROOM_ROOM.max[0]);
  assert.ok(WINDOW_OPENING.yMin > CLASSROOM_ROOM.min[1] &&
    WINDOW_OPENING.yMax < CLASSROOM_ROOM.max[1]);
  // 南立面 11 列白窗带，第 5 列（index 5）偏移为 0，即楼体中心 x
  const facadeCenterX = (west.minX + west.maxX) / 2;
  assert.ok(Math.abs(WINDOW_OPENING.x - facadeCenterX) < 0.01,
    'exit window should be the central original facade window band');
  assert.ok(Math.abs(WINDOW_OPENING.x - CLASSROOM_EXIT_WINDOW.x) < 0.01);
  assert.ok(Math.abs(WINDOW_OPENING.z - west.maxZ) < 0.01);
  assert.ok(WINDOW_OPENING.width <= 1.8 + 0.01, 'exit window must stay within the white band');
  assert.ok(WINDOW_OPENING.yMin >= 4 && WINDOW_OPENING.yMax <= 8,
    'exit window must stay within the second floor');
});

test('no solid collider blocks the classroom window or spawn points', () => {
  const hits = (p: [number, number, number]) => SOLID_COLLIDERS.filter((box) =>
    p[0] >= box.min[0] && p[0] <= box.max[0] &&
    p[1] >= box.min[1] && p[1] <= box.max[1] &&
    p[2] >= box.min[2] && p[2] <= box.max[2]);
  assert.deepEqual(hits([WINDOW_OPENING.x, WINDOW_OPENING.y, WINDOW_OPENING.z]), [],
    'exit window center is blocked');
  // 矩形窗洞四角（留 PLAYER_RADIUS 余量）均应畅通
  for (const x of [WINDOW_OPENING.xMin + PLAYER_RADIUS, WINDOW_OPENING.xMax - PLAYER_RADIUS]) {
    for (const y of [WINDOW_OPENING.yMin + PLAYER_RADIUS, WINDOW_OPENING.yMax - PLAYER_RADIUS]) {
      for (const z of [WINDOW_OPENING.zMin, WINDOW_OPENING.zMax]) {
        assert.deepEqual(hits([x, y, z]), [], `window aperture corner ${x},${y},${z} is blocked`);
      }
    }
  }
  assert.equal(SPAWN_POINTS.length, SPAWN_ROTATIONS.length);
  for (const point of SPAWN_POINTS) {
    assert.deepEqual(hits(point), [], `spawn point ${point} is inside a solid collider`);
  }
  // 每个出生点沿初始朝向直行都应穿过窗中心
  for (let i = 0; i < SPAWN_POINTS.length; i += 1) {
    const [x, , z] = SPAWN_POINTS[i];
    const [yaw] = SPAWN_ROTATIONS[i];
    const t = (WINDOW_OPENING.z - z) / Math.cos(yaw);
    const hitX = x + Math.sin(yaw) * t;
    assert.ok(Math.abs(hitX - WINDOW_OPENING.x) < 0.01,
      `spawn ${i} straight trajectory misses the window center`);
    assert.ok(SPAWN_POINTS[i][1] - PLAYER_RADIUS > WINDOW_OPENING.yMin &&
      SPAWN_POINTS[i][1] + PLAYER_RADIUS < WINDOW_OPENING.yMax,
      `spawn ${i} altitude does not clear the window`);
  }
});

test('sports fields stay clear of buildings', () => {
  for (const building of CAMPUS_BUILDINGS) {
    for (const [name, field] of [
      ['basketball courts', CAMPUS_COURTS],
      ['football pitch', CAMPUS_PITCH]
    ] as const) {
      const overlaps =
        building.minX < field.maxX &&
        building.maxX > field.minX &&
        building.minZ < field.maxZ &&
        building.maxZ > field.minZ;
      assert.equal(overlaps, false, `${building.id} overlaps ${name}`);
    }
  }
});

test('wisdom building has three floors and two end doors on the north facade', () => {
  const wisdom = wing('wisdom');
  assert.equal(wisdom.floors, 3);
  assert.equal(wisdom.height, 12);
  assert.deepEqual(wisdom.doors, [
    { side: 'north', offset: -78 },
    { side: 'north', offset: 78 }
  ]);
  assert.ok(wisdom.doors!.every((door) => Math.abs(door.offset) > 40));
});

test('toilet is a single-story building with small windows and a door', () => {
  const toilet = wing('toilet');
  assert.equal(toilet.floors, 1);
  assert.ok(toilet.height <= 3.6, 'toilet should be single-story, not two floors');
  assert.equal(toilet.windowStyle, 'small');
  assert.ok(toilet.doorColor);
});

test('wisdom building has east and west entrance stairwells', () => {
  const wisdom = wing('wisdom');
  const stairs = wisdom.stairwells ?? [];
  assert.equal(stairs.length, 2);
  assert.ok(stairs.some((stair) => stair.offset < 0));
  assert.ok(stairs.some((stair) => stair.offset > 0));
  for (const stair of stairs) {
    assert.ok(stair.protrusion > 0);
    assert.ok(wisdom.doors?.some((door) =>
      door.side === stair.side && Math.abs(door.offset - stair.offset) < 0.1),
    'each stairwell needs an entrance door');
  }
});

test('red campus buildings share one facade palette, toilet has its own', () => {
  for (const building of CAMPUS_BUILDINGS) {
    if (building.id === 'toilet') continue;
    assert.equal(building.wall, CAMPUS_FACADE.wall);
    assert.equal(building.roof, CAMPUS_FACADE.roof);
  }
});

test('campus layout matches the calibrated reference rectangles', () => {
  assert.deepEqual(CAMPUS_TRACK_RECT, pxRect({ minX: 772, maxX: 1052, minY: 290, maxY: 1012 }));
  assert.deepEqual(CAMPUS_PITCH, pxRect({ minX: 820, maxX: 1006, minY: 425, maxY: 798 }));
  assert.deepEqual(CAMPUS_SAND_PIT, pxRect({ minX: 794, maxX: 920, minY: 950, maxY: 1005 }));
  assert.deepEqual(CAMPUS_COURTS, pxRect({ minX: 500, maxX: 740, minY: 900, maxY: 1015 }));
  assert.ok(CAMPUS_SOLIDS.length > CAMPUS_BUILDINGS.length + CAMPUS_FENCE.length);
});

test('football pitch lines stay inside the inner grass capsule, off the running track', () => {
  const field = CAMPUS_TRACK_FIELD;
  for (const x of [CAMPUS_PITCH.minX, CAMPUS_PITCH.maxX]) {
    const dx = Math.abs(x - field.centerX);
    assert.ok(dx < field.radius, `pitch sideline x=${x} exceeds inner grass radius`);
    const capOffset = Math.sqrt(field.radius ** 2 - dx ** 2);
    assert.ok(CAMPUS_PITCH.minZ >= field.straightMinZ - capOffset,
      'north pitch line would overlap the track');
    assert.ok(CAMPUS_PITCH.maxZ <= field.straightMaxZ + capOffset,
      'south pitch line would overlap the track');
  }
  assert.ok(CAMPUS_TRACK_OVAL.radius > field.radius);
  assert.ok(CAMPUS_SAND_PIT.minX >= CAMPUS_TRACK_RECT.minX &&
    CAMPUS_SAND_PIT.maxX <= CAMPUS_TRACK_RECT.maxX &&
    CAMPUS_SAND_PIT.minZ >= CAMPUS_TRACK_RECT.minZ &&
    CAMPUS_SAND_PIT.maxZ <= CAMPUS_TRACK_RECT.maxZ,
  'gridded practice area must sit on the red rubber apron');
});

test('track rubber apron stays clear of teaching building and toilet roofs', () => {
  const roofOverhang = 0.7;
  const north = wing('teaching-north');
  const toilet = wing('toilet');
  assert.ok(north.maxX + roofOverhang < CAMPUS_TRACK_RECT.minX,
    'teaching-north roof overlaps the track apron on the west');
  assert.ok(toilet.minX - roofOverhang > CAMPUS_TRACK_RECT.maxX,
    'toilet roof overlaps the track apron on the east');
});

test('desks and spawn points sit inside the classroom shell at second-floor height', () => {
  assert.equal(DESK_COLLIDERS.length, 12);
  for (const desk of DESK_COLLIDERS) {
    assert.ok(desk.min[0] > -WORLD.width / 2 && desk.max[0] < WORLD.width / 2);
    assert.ok(desk.min[2] > -WORLD.depth / 2 && desk.max[2] < WORLD.depth / 2);
    assert.ok(desk.min[1] >= 0 && desk.max[1] <= WORLD.height);
    assert.ok(desk.max[1] - desk.min[1] < 1.0, 'desk should be realistic classroom height');
  }
  assert.equal(SPAWN_POINTS.length, 4);
  for (const point of SPAWN_POINTS) {
    assert.ok(point[0] > CLASSROOM_OFFSET[0] - WORLD.width / 2 &&
      point[0] < CLASSROOM_OFFSET[0] + WORLD.width / 2);
    assert.ok(point[1] > CLASSROOM_FLOOR_Y && point[1] < CLASSROOM_ROOM.max[1]);
    assert.ok(point[2] > CLASSROOM_OFFSET[1] - WORLD.depth / 2 &&
      point[2] < CLASSROOM_OFFSET[1] + WORLD.depth / 2);
  }
});

test('main teaching wings are three stories and keep the second-floor exit window clear', () => {
  for (const id of MAIN_WING_IDS) {
    const building = wing(id);
    assert.equal(building.floors, 3, `${id} should have three floors`);
    assert.equal(building.height, 12, `${id} should be 12 m tall`);
  }
  const west = wing('teaching-west');
  const centerX = (west.minX + west.maxX) / 2;
  for (const entrance of CAMPUS_ENTRANCES) {
    if (entrance.buildingId !== 'teaching-west' || entrance.side !== 'south') continue;
    const doorX = centerX + entrance.offset;
    assert.ok(Math.abs(doorX - WINDOW_OPENING.x) > (entrance.width ?? 2.2) / 2 + WINDOW_OPENING.width / 2,
      'an entrance must not cover the classroom exit window');
  }
});

test('six floor-plan circled doors exist at the main complex facade centers', () => {
  const expected: [string, string][] = [
    ['teaching-north', 'west'],
    ['teaching-north', 'east'],
    ['teaching-west', 'west'],
    ['teaching-west', 'east'],
    ['office', 'west'],
    ['office', 'east']
  ];
  for (const [buildingId, side] of expected) {
    const door = CAMPUS_ENTRANCES.find((entry) =>
      entry.buildingId === buildingId && entry.side === side);
    assert.ok(door, `missing floor-plan door on ${buildingId} ${side} facade`);
    assert.ok(Math.abs(door.offset) <= 0.5,
      `${buildingId} ${side} door should be centered on the circled facade`);
    assert.ok((door.width ?? 2.2) >= 2.2);
  }
});

test('video details and urban neighborhood are exported', () => {
  assert.ok(CAMPUS_ENTRANCES.length >= 8);
  assert.ok(CAMPUS_MOTTO_SIGNS.some((sign) => sign.lines.join('') === '品正学实体健志高'));
  assert.ok(CAMPUS_NEIGHBORHOOD.some((block) => block.style === 'apartment'));
  assert.ok(CAMPUS_NEIGHBORHOOD.some((block) => block.style === 'tower'));
  assert.ok(CAMPUS_NEIGHBORHOOD.every((block) => block.height > 12));
});

test('green field is football-only while south court keeps its hoops', () => {
  const field = CAMPUS_TRACK_FIELD;
  const onField = CAMPUS_PROPS.filter((prop) =>
    prop.kind === 'courtHoop' &&
    Math.abs(prop.x - field.centerX) <= field.radius &&
    prop.z >= field.straightMinZ - field.radius &&
    prop.z <= field.straightMaxZ + field.radius);
  assert.equal(onField.length, 0, 'no basketball hoop should sit on the football field');
  assert.equal(CAMPUS_PROPS.filter((prop) => prop.kind === 'courtHoop').length, 4);
});

test('north-small has east and west staircases and no central south door', () => {
  const building = wing('north-small');
  assert.equal(building.stairwells?.length, 2);
  assert.ok(building.stairwells?.some((stair) => stair.side === 'west'));
  assert.ok(building.stairwells?.some((stair) => stair.side === 'east'));
  assert.ok(!CAMPUS_ENTRANCES.some((entry) => entry.buildingId === 'north-small' && entry.side === 'south'));
  assert.ok(CAMPUS_ENTRANCES.some((entry) => entry.buildingId === 'north-small' && entry.side === 'west'));
  assert.ok(CAMPUS_ENTRANCES.some((entry) => entry.buildingId === 'north-small' && entry.side === 'east'));
});

test('toilet is the painted mural wall and no standalone south mural remains', () => {
  const toilet = wing('toilet');
  assert.equal(toilet.wall, '#5ca8c9');
  assert.equal(CAMPUS_WALL_ART.filter((art) => art.style === 'sportsMural').length, 1);
  assert.equal(CAMPUS_WALL_ART[0].facing, 'west');
});

test('desks face the west blackboard and keep the south exit window clear', () => {
  for (const desk of DESK_COLLIDERS) {
    const width = desk.max[0] - desk.min[0];
    const depth = desk.max[2] - desk.min[2];
    assert.ok(depth > width, 'desk long side should run north-south so students face west');
  }
  const xs = new Set(DESK_COLLIDERS.map((desk) => (desk.min[0] + desk.max[0]) / 2));
  const zs = new Set(DESK_COLLIDERS.map((desk) => (desk.min[2] + desk.max[2]) / 2));
  assert.equal(xs.size, 3);
  assert.equal(zs.size, 4);
});

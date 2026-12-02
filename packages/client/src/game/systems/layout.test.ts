import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAMPUS_BUILDINGS,
  CAMPUS_COURTS,
  CAMPUS_FENCE,
  CAMPUS_PITCH,
  CAMPUS_SOLIDS,
  CAMPUS_TRACK_RECT,
  WINDOW_OPENING,
  WORLD,
  type CampusBuilding
} from '@classroom-arena/shared';

const MAIN_WING_IDS = ['teaching-north', 'teaching-west', 'office'] as const;

function wing(id: string): CampusBuilding {
  const building = CAMPUS_BUILDINGS.find((item) => item.id === id);
  assert.ok(building, `missing building ${id}`);
  return building;
}

test('central wings form one building attached to the classroom shell', () => {
  const wings = CAMPUS_BUILDINGS.filter((building) => building.complexId === 'main');
  assert.deepEqual(
    wings.map((building) => building.id).sort(),
    [...MAIN_WING_IDS].sort()
  );
  assert.deepEqual(wings.map((building) => building.name), ['教学楼', '教学楼', '办公楼']);

  // 教室外壳尺寸：宽 54、深 42，中心在世界原点。
  assert.ok(Math.abs(wing('teaching-north').maxZ - -WORLD.depth / 2) <= 0.5);
  assert.ok(Math.abs(wing('teaching-west').maxX - -WORLD.width / 2) <= 0.5);
  assert.ok(Math.abs(wing('office').minZ - WORLD.depth / 2) <= 0.5);
});

test('no campus building blocks the classroom window', () => {
  const windowBox = {
    minX: WINDOW_OPENING.x,
    maxX: WINDOW_OPENING.x,
    minY: WINDOW_OPENING.yMin,
    maxY: WINDOW_OPENING.yMax,
    minZ: WINDOW_OPENING.zMin,
    maxZ: WINDOW_OPENING.zMax
  };
  for (const building of CAMPUS_BUILDINGS) {
    const intersects =
      building.minX <= windowBox.maxX &&
      building.maxX >= windowBox.minX &&
      building.minZ <= windowBox.maxZ &&
      building.maxZ >= windowBox.minZ &&
      0 <= windowBox.maxY &&
      building.height >= windowBox.minY;
    assert.equal(intersects, false, `${building.id} blocks the classroom window`);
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

test('campus layout matches the calibrated reference rectangles', () => {
  assert.deepEqual(CAMPUS_TRACK_RECT, { minX: 23.5, maxX: 76.5, minZ: -69, maxZ: 47 });
  assert.deepEqual(CAMPUS_COURTS, { minX: -29, maxX: 15, minZ: 42, maxZ: 58 });
  assert.equal(CAMPUS_SOLIDS.length, CAMPUS_BUILDINGS.length + CAMPUS_FENCE.length);
});

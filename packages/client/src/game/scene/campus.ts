import * as THREE from 'three';
import {
  CAMPUS,
  CAMPUS_BUILDINGS,
  CAMPUS_CLOUDS,
  CAMPUS_COURTS,
  CAMPUS_COURT_SPLIT_X,
  CAMPUS_FENCE,
  CAMPUS_GATE_POSTS,
  CAMPUS_GREEN_BELT,
  CAMPUS_HEDGES,
  CAMPUS_HILLS,
  CAMPUS_PITCH,
  CAMPUS_PLANTERS,
  CAMPUS_SAND_PIT,
  CAMPUS_SKYLINE,
  CAMPUS_TRACK_RECT,
  CAMPUS_TREES,
  type CampusBuilding,
  type CampusRect,
  type CampusSide
} from '@classroom-arena/shared';
import { disposeObject3D } from './disposal';
import { createTextTexture } from './text';

export interface CampusOptions {
  /** 大厅复用校园时关闭天空穹顶，沿用大厅自己的暮色背景。 */
  skyDome?: boolean;
}

export interface CampusScene {
  group: THREE.Group;
  dispose: () => void;
}

const dummy = new THREE.Object3D();

/* ------------------------------------------------------------------ */
/* 校园平面地面：一张 canvas 画完铺装、绿化带、跑道、足球场、篮球场     */
/* ------------------------------------------------------------------ */

function createGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 1280;
  const context = canvas.getContext('2d');

  if (context) {
    const px = (x: number): number => ((x + CAMPUS.width / 2) / CAMPUS.width) * canvas.width;
    const pz = (z: number): number => ((z + CAMPUS.depth / 2) / CAMPUS.depth) * canvas.height;
    const pw = (value: number): number => (value / CAMPUS.width) * canvas.width;
    const ph = (value: number): number => (value / CAMPUS.depth) * canvas.height;

    const fillRect = (rect: CampusRect, color: string): void => {
      context.fillStyle = color;
      context.fillRect(px(rect.minX), pz(rect.minZ), pw(rect.maxX - rect.minX), ph(rect.maxZ - rect.minZ));
    };
    const strokeRect = (rect: CampusRect, color: string, lineWidth = 2): void => {
      context.strokeStyle = color;
      context.lineWidth = lineWidth;
      context.strokeRect(
        px(rect.minX),
        pz(rect.minZ),
        pw(rect.maxX - rect.minX),
        ph(rect.maxZ - rect.minZ)
      );
    };
    const roundedPath = (rect: CampusRect, radius: number): void => {
      const x = px(rect.minX);
      const y = pz(rect.minZ);
      const width = pw(rect.maxX - rect.minX);
      const height = ph(rect.maxZ - rect.minZ);
      const r = Math.min(pw(radius), width / 2, height / 2);
      context.beginPath();
      context.moveTo(x + r, y);
      context.lineTo(x + width - r, y);
      context.quadraticCurveTo(x + width, y, x + width, y + r);
      context.lineTo(x + width, y + height - r);
      context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
      context.lineTo(x + r, y + height);
      context.quadraticCurveTo(x, y + height, x, y + height - r);
      context.lineTo(x, y + r);
      context.quadraticCurveTo(x, y, x + r, y);
      context.closePath();
    };
    const fillRounded = (rect: CampusRect, radius: number, color: string): void => {
      roundedPath(rect, radius);
      context.fillStyle = color;
      context.fill();
    };
    const strokeRounded = (rect: CampusRect, radius: number, color: string, lineWidth: number): void => {
      roundedPath(rect, radius);
      context.strokeStyle = color;
      context.lineWidth = lineWidth;
      context.stroke();
    };
    const line = (x1: number, z1: number, x2: number, z2: number): void => {
      context.beginPath();
      context.moveTo(px(x1), pz(z1));
      context.lineTo(px(x2), pz(z2));
      context.stroke();
    };
    const circle = (x: number, z: number, radius: number): void => {
      context.beginPath();
      context.arc(px(x), pz(z), pw(radius), 0, Math.PI * 2);
      context.stroke();
    };

    // 铺装场地与四周绿化带
    fillRect({ minX: -90, maxX: 90, minZ: -75, maxZ: 75 }, '#d3d0c8');
    for (const belt of CAMPUS_GREEN_BELT) fillRect(belt, '#7fa96a');

    // 主体建筑与跑道之间的绿篱带
    for (const planter of CAMPUS_PLANTERS) {
      fillRect(
        { minX: planter.min[0], maxX: planter.max[0], minZ: planter.min[2], maxZ: planter.max[2] },
        '#7fa96a'
      );
    }

    // 跑道缓冲绿带 + 红色椭圆跑道
    const track = CAMPUS_TRACK_RECT;
    const trackRadius = (track.maxX - track.minX) / 2;
    fillRounded(
      { minX: track.minX - 3, maxX: track.maxX + 3, minZ: track.minZ - 3, maxZ: track.maxZ + 3 },
      trackRadius + 3,
      '#8fbf72'
    );
    fillRounded(track, trackRadius, '#c07863');

    // 跑道分道线
    for (let lane = 1; lane <= 4; lane += 1) {
      const inset = lane * 1.15;
      strokeRounded(
        { minX: track.minX + inset, maxX: track.maxX - inset, minZ: track.minZ + inset, maxZ: track.maxZ - inset },
        trackRadius - inset,
        'rgba(255,255,255,0.55)',
        1.4
      );
    }

    // 跑道内侧草地
    fillRounded(
      { minX: track.minX + 6, maxX: track.maxX - 6, minZ: track.minZ + 6, maxZ: track.maxZ - 6 },
      trackRadius - 6,
      '#6fa65c'
    );

    // 足球场条纹
    const pitch = CAMPUS_PITCH;
    context.save();
    context.beginPath();
    context.rect(px(pitch.minX), pz(pitch.minZ), pw(pitch.maxX - pitch.minX), ph(pitch.maxZ - pitch.minZ));
    context.clip();
    const stripe = 6.2;
    for (let index = 0; index < 12; index += 1) {
      const z = pitch.minZ + index * stripe;
      context.fillStyle = index % 2 === 0 ? '#6da65b' : '#79b166';
      context.fillRect(px(pitch.minX), pz(z), pw(pitch.maxX - pitch.minX), ph(stripe));
    }
    context.restore();

    // 足球场白线
    const pitchCenterX = (pitch.minX + pitch.maxX) / 2;
    const pitchCenterZ = (pitch.minZ + pitch.maxZ) / 2;
    context.strokeStyle = 'rgba(255,255,255,0.86)';
    context.lineWidth = 1.8;
    strokeRect(pitch, 'rgba(255,255,255,0.86)', 1.8);
    line(pitch.minX, pitchCenterZ, pitch.maxX, pitchCenterZ);
    circle(pitchCenterX, pitchCenterZ, 6.5);
    strokeRect(
      { minX: pitchCenterX - 9, maxX: pitchCenterX + 9, minZ: pitch.minZ, maxZ: pitch.minZ + 9 },
      'rgba(255,255,255,0.86)',
      1.6
    );
    strokeRect(
      { minX: pitchCenterX - 9, maxX: pitchCenterX + 9, minZ: pitch.maxZ - 9, maxZ: pitch.maxZ },
      'rgba(255,255,255,0.86)',
      1.6
    );
    strokeRect(
      { minX: pitchCenterX - 6, maxX: pitchCenterX + 6, minZ: pitch.minZ, maxZ: pitch.minZ + 3 },
      'rgba(255,255,255,0.86)',
      1.4
    );
    strokeRect(
      { minX: pitchCenterX - 6, maxX: pitchCenterX + 6, minZ: pitch.maxZ - 3, maxZ: pitch.maxZ },
      'rgba(255,255,255,0.86)',
      1.4
    );

    // 两片篮球场
    const courts = CAMPUS_COURTS;
    fillRect(courts, '#63b7c9');
    context.strokeStyle = 'rgba(255,255,255,0.9)';
    context.lineWidth = 1.8;
    strokeRect(courts, 'rgba(255,255,255,0.9)', 1.8);
    line(CAMPUS_COURT_SPLIT_X, courts.minZ, CAMPUS_COURT_SPLIT_X, courts.maxZ);

    const courtSections: Array<[number, number]> = [
      [courts.minX, CAMPUS_COURT_SPLIT_X],
      [CAMPUS_COURT_SPLIT_X, courts.maxX]
    ];
    const courtCenterZ = (courts.minZ + courts.maxZ) / 2;
    for (const [left, right] of courtSections) {
      const center = (left + right) / 2;
      line(center, courts.minZ, center, courts.maxZ);
      circle(center, courtCenterZ, 3);
      context.fillStyle = 'rgba(194,91,81,0.92)';
      context.fillRect(px(left + 0.4), pz(courts.minZ + 4), pw(5.2), ph(8));
      context.fillRect(px(right - 5.6), pz(courts.minZ + 4), pw(5.2), ph(8));
      circle(left + 5.6, courtCenterZ, 2.4);
      circle(right - 5.6, courtCenterZ, 2.4);
    }

    // 沙坑/跳远区
    const sandPit = CAMPUS_SAND_PIT;
    fillRect(sandPit, '#d9b276');
    strokeRect(sandPit, 'rgba(255,255,255,0.85)', 1.6);
    for (let lane = 1; lane <= 3; lane += 1) {
      const z = sandPit.minZ + ((sandPit.maxZ - sandPit.minZ) * lane) / 4;
      line(sandPit.minX, z, sandPit.maxX, z);
    }

    // 建筑落位的轻微投影，增加纸片模型层次
    for (const building of CAMPUS_BUILDINGS) {
      context.fillStyle = 'rgba(45,50,55,0.07)';
      context.fillRect(
        px(building.minX + 1.6),
        pz(building.minZ + 2.4),
        pw(building.maxX - building.minX),
        ph(building.maxZ - building.minZ)
      );
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createSkyDome(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 256;
  const context = canvas.getContext('2d');

  if (context) {
    const gradient = context.createLinearGradient(0, canvas.height, 0, 0);
    gradient.addColorStop(0, '#dfeaf0');
    gradient.addColorStop(0.32, '#cfe4f1');
    gradient.addColorStop(1, '#8fc5e8');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), material);
  dome.name = 'campus-sky';
  return dome;
}

function sidePlacement(
  side: CampusSide,
  centerX: number,
  centerZ: number,
  halfWidth: number,
  halfDepth: number,
  offset: number
): { position: THREE.Vector3; rotationY: number } {
  switch (side) {
    case 'north':
      return { position: new THREE.Vector3(centerX, 0, centerZ - halfDepth - offset), rotationY: Math.PI };
    case 'west':
      return { position: new THREE.Vector3(centerX - halfWidth - offset, 0, centerZ), rotationY: -Math.PI / 2 };
    case 'east':
      return { position: new THREE.Vector3(centerX + halfWidth + offset, 0, centerZ), rotationY: Math.PI / 2 };
    default:
      return { position: new THREE.Vector3(centerX, 0, centerZ + halfDepth + offset), rotationY: 0 };
  }
}

function createBuilding(
  building: CampusBuilding,
  group: THREE.Group,
  windowMatrices: THREE.Matrix4[],
  doorMatrices: THREE.Matrix4[]
): void {
  const width = building.maxX - building.minX;
  const depth = building.maxZ - building.minZ;
  const centerX = (building.minX + building.maxX) / 2;
  const centerZ = (building.minZ + building.maxZ) / 2;

  const bodyMaterial = new THREE.MeshStandardMaterial({ color: building.wall, roughness: 0.88 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, building.height, depth), bodyMaterial);
  body.position.set(centerX, building.height / 2, centerZ);
  group.add(body);

  const attached = new Set<CampusSide>(building.attachedSides ?? []);
  const overhang = (side: CampusSide): number => (attached.has(side) ? 0.1 : 0.7);
  const westOverhang = overhang('west');
  const eastOverhang = overhang('east');
  const northOverhang = overhang('north');
  const southOverhang = overhang('south');

  const roofMaterial = new THREE.MeshStandardMaterial({ color: building.roof, roughness: 0.82 });
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(
      width + westOverhang + eastOverhang,
      0.9,
      depth + northOverhang + southOverhang
    ),
    roofMaterial
  );
  roof.position.set(
    centerX + (eastOverhang - westOverhang) / 2,
    building.height + 0.45,
    centerZ + (southOverhang - northOverhang) / 2
  );
  group.add(roof);

  if (building.trim) {
    const trimMaterial = new THREE.MeshStandardMaterial({ color: building.trim, roughness: 0.8 });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(width + 1.2, 0.4, depth + 1.2), trimMaterial);
    trim.position.set(centerX, building.height - 0.1, centerZ);
    group.add(trim);
  }

  // 立面窗户
  const addFacade = (x: number, z: number, rotationY: number, length: number): void => {
    const columns = Math.max(2, Math.floor(length / 4.5));
    for (let y = 4; y <= building.height - 2; y += 4) {
      for (let column = 0; column < columns; column += 1) {
        const offset = -length / 2 + ((column + 0.5) / columns) * length;
        const alongX = rotationY === 0 || Math.abs(rotationY) === Math.PI;
        dummy.position.set(x + (alongX ? offset : 0), y, z + (alongX ? 0 : offset));
        dummy.rotation.set(0, rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        windowMatrices.push(dummy.matrix.clone());
      }
    }
  };

  if (!attached.has('north')) addFacade(centerX, building.minZ - 0.03, Math.PI, width);
  if (!attached.has('south')) addFacade(centerX, building.maxZ + 0.03, 0, width);
  if (!attached.has('west')) addFacade(building.minX - 0.03, centerZ, -Math.PI / 2, depth);
  if (!attached.has('east')) addFacade(building.maxX + 0.03, centerZ, Math.PI / 2, depth);

  // 入口门
  const doorSide = building.doorSide ?? 'south';
  const doorLength = doorSide === 'north' || doorSide === 'south' ? width : depth;
  const doorWidth = Math.min(4, doorLength * 0.35);
  const doorHeight = Math.min(3.4, Math.max(2.2, building.height * 0.5));
  const doorPlacement = sidePlacement(doorSide, centerX, centerZ, width / 2, depth / 2, 0.16);
  dummy.position.set(doorPlacement.position.x, doorHeight / 2, doorPlacement.position.z);
  dummy.rotation.set(0, doorPlacement.rotationY, 0);
  dummy.scale.set(doorWidth, doorHeight, 0.3);
  dummy.updateMatrix();
  doorMatrices.push(dummy.matrix.clone());

  // 楼名标牌
  if (building.showLabel !== false) {
    const labelWidth = Math.min(10, Math.max(3.4, building.name.length * 1.7 + 1.2));
    const labelHeight = labelWidth / 4;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(labelWidth, labelHeight),
      new THREE.MeshBasicMaterial({
        map: createTextTexture(building.name, {
          color: '#253a4d',
          fontSize: 92,
          width: 512,
          height: 128,
          outlineColor: 'rgba(255,255,255,0.92)'
        }),
        transparent: true,
        depthWrite: false
      })
    );
    const placement = sidePlacement(building.labelSide, centerX, centerZ, width / 2, depth / 2, 0.07);
    label.position.set(
      placement.position.x,
      Math.max(1.9, building.height - 0.8 - labelHeight / 2),
      placement.position.z
    );
    label.rotation.y = placement.rotationY;
    group.add(label);
  }
}

export function createCampus(options: CampusOptions = {}): CampusScene {
  const group = new THREE.Group();
  group.name = 'campus';

  const grassMaterial = new THREE.MeshStandardMaterial({ color: '#94b879', roughness: 1 });
  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#f0ede5', roughness: 0.9 });
  const hedgeMaterial = new THREE.MeshStandardMaterial({ color: '#5f8f52', roughness: 0.95 });
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#7a5a3d', roughness: 0.92 });
  const canopyMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.94,
    flatShading: true
  });
  const windowMaterial = new THREE.MeshStandardMaterial({ color: '#4f6d83', roughness: 0.4, metalness: 0.15 });
  const doorMaterial = new THREE.MeshStandardMaterial({ color: '#6b4f38', roughness: 0.8 });
  const roadMaterial = new THREE.MeshStandardMaterial({ color: '#9b9891', roughness: 1 });
  const sidewalkMaterial = new THREE.MeshStandardMaterial({ color: '#c9c5bc', roughness: 1 });

  // 校园外的草地
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), grassMaterial);
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.08;
  group.add(grass);

  // 校园地面：一张贴图覆盖铺装、绿化带、跑道、足球场、篮球场
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(CAMPUS.width, CAMPUS.depth),
    new THREE.MeshStandardMaterial({ map: createGroundTexture(), roughness: 0.96 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  group.add(ground);

  // 西侧/南侧街道、人行道与虚线
  const westRoad = new THREE.Mesh(new THREE.PlaneGeometry(20, 150), roadMaterial);
  westRoad.rotation.x = -Math.PI / 2;
  westRoad.position.set(-102, -0.05, 0);
  group.add(westRoad);

  const southRoad = new THREE.Mesh(new THREE.PlaneGeometry(224, 20), roadMaterial);
  southRoad.rotation.x = -Math.PI / 2;
  southRoad.position.set(0, -0.05, 87);
  group.add(southRoad);

  const westSidewalk = new THREE.Mesh(new THREE.PlaneGeometry(2, 150), sidewalkMaterial);
  westSidewalk.rotation.x = -Math.PI / 2;
  westSidewalk.position.set(-91, -0.03, 0);
  group.add(westSidewalk);

  const southSidewalk = new THREE.Mesh(new THREE.PlaneGeometry(220, 2), sidewalkMaterial);
  southSidewalk.rotation.x = -Math.PI / 2;
  southSidewalk.position.set(0, -0.03, 76);
  group.add(southSidewalk);

  const dashSpecs: Array<{ x: number; z: number; sx: number; sz: number }> = [];
  for (let z = -72; z <= 72; z += 8) dashSpecs.push({ x: -102, z, sx: 0.3, sz: 3.5 });
  for (let x = -108; x <= 108; x += 8) dashSpecs.push({ x, z: 87, sx: 3.5, sz: 0.3 });
  const dashes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#f4f1e9', roughness: 0.9 }),
    dashSpecs.length
  );
  dashSpecs.forEach((dash, index) => {
    dummy.position.set(dash.x, -0.04, dash.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(dash.sx, 0.02, dash.sz);
    dummy.updateMatrix();
    dashes.setMatrixAt(index, dummy.matrix);
  });
  dashes.instanceMatrix.needsUpdate = true;
  dashes.computeBoundingSphere();
  group.add(dashes);

  // 建筑
  const windowMatrices: THREE.Matrix4[] = [];
  const doorMatrices: THREE.Matrix4[] = [];
  for (const building of CAMPUS_BUILDINGS) {
    createBuilding(building, group, windowMatrices, doorMatrices);
  }

  const windows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.5, 1.9),
    windowMaterial,
    windowMatrices.length
  );
  windowMatrices.forEach((matrix, index) => windows.setMatrixAt(index, matrix));
  windows.instanceMatrix.needsUpdate = true;
  windows.computeBoundingSphere();
  group.add(windows);

  const doors = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), doorMaterial, doorMatrices.length);
  doorMatrices.forEach((matrix, index) => doors.setMatrixAt(index, matrix));
  doors.instanceMatrix.needsUpdate = true;
  doors.computeBoundingSphere();
  group.add(doors);

  // 围墙
  for (const segment of CAMPUS_FENCE) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(
        segment.max[0] - segment.min[0],
        segment.max[1] - segment.min[1],
        segment.max[2] - segment.min[2]
      ),
      wallMaterial
    );
    mesh.position.set(
      (segment.min[0] + segment.max[0]) / 2,
      (segment.min[1] + segment.max[1]) / 2,
      (segment.min[2] + segment.max[2]) / 2
    );
    group.add(mesh);
  }

  // 门柱与门楣
  const gatePostGeometry = new THREE.BoxGeometry(1, 1, 1);
  for (const post of CAMPUS_GATE_POSTS) {
    const mesh = new THREE.Mesh(gatePostGeometry, wallMaterial);
    mesh.position.set(
      (post.min[0] + post.max[0]) / 2,
      (post.min[1] + post.max[1]) / 2,
      (post.min[2] + post.max[2]) / 2
    );
    mesh.scale.set(post.max[0] - post.min[0], post.max[1] - post.min[1], post.max[2] - post.min[2]);
    group.add(mesh);
  }

  const gateBeams = [
    { x: -90, z: 21, rotationY: 0 },
    { x: 90, z: -33, rotationY: 0 }
  ];
  for (const beam of gateBeams) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 10.4), wallMaterial);
    mesh.position.set(beam.x, 2.7, beam.z);
    group.add(mesh);
  }

  const gateSigns = [
    { text: '西门', x: -89.54, z: 21, rotationY: Math.PI / 2 },
    { text: '东门', x: 89.54, z: -33, rotationY: -Math.PI / 2 }
  ];
  for (const sign of gateSigns) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1),
      new THREE.MeshBasicMaterial({
        map: createTextTexture(sign.text, {
          color: '#ffffff',
          width: 512,
          height: 160,
          fontSize: 150,
          background: '#8a3b34',
          backgroundRadius: 24,
          outlineColor: 'rgba(70,25,20,0.8)'
        }),
        transparent: true,
        depthWrite: false
      })
    );
    mesh.position.set(sign.x, 2.7, sign.z);
    mesh.rotation.y = sign.rotationY;
    group.add(mesh);
  }

  // 绿篱与庭院花坛
  const hedgeBoxes = [...CAMPUS_HEDGES, ...CAMPUS_PLANTERS];
  const hedges = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hedgeMaterial, hedgeBoxes.length);
  hedgeBoxes.forEach((box, index) => {
    dummy.position.set(
      (box.min[0] + box.max[0]) / 2,
      (box.min[1] + box.max[1]) / 2,
      (box.min[2] + box.max[2]) / 2
    );
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]);
    dummy.updateMatrix();
    hedges.setMatrixAt(index, dummy.matrix);
  });
  hedges.instanceMatrix.needsUpdate = true;
  hedges.computeBoundingSphere();
  group.add(hedges);

  // 树
  const trunkGeometry = new THREE.CylinderGeometry(0.22, 0.3, 1, 5);
  trunkGeometry.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, CAMPUS_TREES.length);
  const canopyGeometry = new THREE.IcosahedronGeometry(1, 0);
  const canopies = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, CAMPUS_TREES.length * 2);
  const canopyColors = [new THREE.Color('#5f9d57'), new THREE.Color('#7cb46a'), new THREE.Color('#4f8d4b')];
  let canopyIndex = 0;

  CAMPUS_TREES.forEach((tree, index) => {
    const height = 3.4 * tree.scale;
    dummy.position.set(tree.x, 0, tree.z);
    dummy.rotation.set(0, index * 1.618, 0);
    dummy.scale.set(tree.scale, height, tree.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(index, dummy.matrix);

    for (let layer = 0; layer < 2; layer += 1) {
      const size = (2.5 - layer * 0.7) * tree.scale;
      dummy.position.set(
        tree.x + (layer === 0 ? -0.3 : 0.35) * tree.scale,
        height + layer * 1.5 * tree.scale,
        tree.z + (layer === 0 ? 0.2 : -0.3) * tree.scale
      );
      dummy.rotation.set(0, index + layer * 0.9, 0);
      dummy.scale.set(size, size * 0.92, size);
      dummy.updateMatrix();
      canopies.setMatrixAt(canopyIndex, dummy.matrix);
      canopies.setColorAt(canopyIndex, canopyColors[(index + layer) % canopyColors.length]);
      canopyIndex += 1;
    }
  });

  trunks.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  canopies.computeBoundingSphere();
  group.add(trunks, canopies);

  // 篮球架
  const courtCenterZ = (CAMPUS_COURTS.minZ + CAMPUS_COURTS.maxZ) / 2;
  const hoops = [
    { x: CAMPUS_COURTS.minX - 0.4, z: courtCenterZ, face: 1 },
    { x: CAMPUS_COURT_SPLIT_X - 0.6, z: courtCenterZ, face: -1 },
    { x: CAMPUS_COURT_SPLIT_X + 0.6, z: courtCenterZ, face: 1 },
    { x: CAMPUS_COURTS.maxX + 0.4, z: courtCenterZ, face: -1 }
  ];
  const hoopMaterial = new THREE.MeshStandardMaterial({ color: '#f4f1e9', roughness: 0.8 });
  const rimMaterial = new THREE.MeshStandardMaterial({ color: '#d9822b', roughness: 0.6, metalness: 0.2 });
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 3.6, 0.16), hoopMaterial, hoops.length);
  const boards = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.05, 0.08), hoopMaterial, hoops.length);
  const rims = new THREE.InstancedMesh(new THREE.TorusGeometry(0.35, 0.05, 6, 12), rimMaterial, hoops.length);

  hoops.forEach((hoop, index) => {
    dummy.position.set(hoop.x - hoop.face * 0.4, 1.8, hoop.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(index, dummy.matrix);

    dummy.position.set(hoop.x, 3.15, hoop.z);
    dummy.rotation.set(0, (hoop.face * Math.PI) / 2, 0);
    dummy.updateMatrix();
    boards.setMatrixAt(index, dummy.matrix);

    dummy.position.set(hoop.x + hoop.face * 0.45, 3.05, hoop.z);
    dummy.rotation.set(Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    rims.setMatrixAt(index, dummy.matrix);
  });
  for (const mesh of [poles, boards, rims]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  // 校名石
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: '#cbb99c', roughness: 0.9 });
  const stone = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.2, 0.6), stoneMaterial);
  stone.position.set(-82, 0.6, 30);
  group.add(stone);

  const stoneLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.6),
    new THREE.MeshBasicMaterial({
      map: createTextTexture('燕京小学', {
        color: '#8b2e2e',
        width: 512,
        height: 128,
        fontSize: 140,
        outlineColor: 'rgba(255,255,255,0.65)'
      }),
      transparent: true,
      depthWrite: false
    })
  );
  stoneLabel.position.set(-80.54, 0.75, 30);
  stoneLabel.rotation.y = Math.PI / 2;
  group.add(stoneLabel);

  // 街道名牌
  const signPostMaterial = new THREE.MeshStandardMaterial({ color: '#6f7a80', roughness: 0.8 });
  const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.8, 0.16), signPostMaterial);
  signPost.position.set(-91, 1.4, 76);
  group.add(signPost);

  const streetSigns = [
    { text: '燕京南北街', y: 2.35, rotationY: Math.PI / 2 },
    { text: '南新西道', y: 1.45, rotationY: Math.PI }
  ];
  for (const sign of streetSigns) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 0.8),
      new THREE.MeshBasicMaterial({
        map: createTextTexture(sign.text, {
          color: '#ffffff',
          width: 512,
          height: 112,
          fontSize: 96,
          background: '#2f5d86',
          backgroundRadius: 16,
          outlineColor: 'rgba(20,45,70,0.7)'
        }),
        transparent: true,
        depthWrite: false
      })
    );
    mesh.position.set(-91, sign.y, 76);
    mesh.rotation.y = sign.rotationY;
    group.add(mesh);
  }

  // 远景天际线、山丘、云
  const skylineMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.96 });
  const skyline = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    skylineMaterial,
    CAMPUS_SKYLINE.length
  );
  CAMPUS_SKYLINE.forEach((block, index) => {
    dummy.position.set((block.minX + block.maxX) / 2, block.height / 2, (block.minZ + block.maxZ) / 2);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(block.maxX - block.minX, block.height, block.maxZ - block.minZ);
    dummy.updateMatrix();
    skyline.setMatrixAt(index, dummy.matrix);
    skyline.setColorAt(index, new THREE.Color().setHSL(0.58, 0.07, 0.6 + block.tone * 0.1));
  });
  skyline.instanceMatrix.needsUpdate = true;
  if (skyline.instanceColor) skyline.instanceColor.needsUpdate = true;
  skyline.computeBoundingSphere();
  group.add(skyline);

  const hillGeometry = new THREE.ConeGeometry(1, 1, 6);
  hillGeometry.translate(0, 0.5, 0);
  const hillMaterial = new THREE.MeshStandardMaterial({ color: '#6f9a6a', roughness: 1, flatShading: true });
  const hills = new THREE.InstancedMesh(hillGeometry, hillMaterial, CAMPUS_HILLS.length);
  CAMPUS_HILLS.forEach((hill, index) => {
    dummy.position.set(hill.x, 0, hill.z);
    dummy.rotation.set(0, index * 0.8, 0);
    dummy.scale.set(hill.radius, hill.height, hill.radius);
    dummy.updateMatrix();
    hills.setMatrixAt(index, dummy.matrix);
  });
  hills.instanceMatrix.needsUpdate = true;
  hills.computeBoundingSphere();
  group.add(hills);

  const cloudGeometry = new THREE.IcosahedronGeometry(1, 0);
  const cloudMaterial = new THREE.MeshStandardMaterial({
    color: '#fbfdff',
    roughness: 1,
    flatShading: true
  });
  const clouds = new THREE.InstancedMesh(cloudGeometry, cloudMaterial, CAMPUS_CLOUDS.length * 3);
  let cloudIndex = 0;
  CAMPUS_CLOUDS.forEach((cloud) => {
    for (let part = 0; part < 3; part += 1) {
      dummy.position.set(
        cloud.x + (part - 1) * cloud.scale * 0.55,
        cloud.y + (part === 1 ? cloud.scale * 0.2 : 0),
        cloud.z + (part === 2 ? cloud.scale * 0.25 : 0)
      );
      dummy.rotation.set(0, part * 1.1, 0);
      dummy.scale.set(cloud.scale, cloud.scale * 0.34, cloud.scale * 0.72);
      dummy.updateMatrix();
      clouds.setMatrixAt(cloudIndex, dummy.matrix);
      cloudIndex += 1;
    }
  });
  clouds.instanceMatrix.needsUpdate = true;
  clouds.computeBoundingSphere();
  group.add(clouds);

  if (options.skyDome !== false) {
    group.add(createSkyDome());
  }

  return {
    group,
    dispose: () => disposeObject3D(group)
  };
}

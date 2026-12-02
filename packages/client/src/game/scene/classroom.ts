import * as THREE from 'three';
import {
  CLASSROOM_SCALE,
  ROOM_ROOF,
  ROOM_WALL_SEGMENTS,
  WINDOW_OPENING,
  WORLD
} from '@classroom-arena/shared';
import { disposeObject3D } from './disposal';
import { createFurniture } from './furniture';
import { createTextTexture } from './text';

export interface ClassroomScene {
  group: THREE.Group;
  dispose: () => void;
}

function createBlackboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext('2d');

  if (context) {
    context.fillStyle = '#173f35';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = 'rgba(255,255,255,0.14)';
    context.lineWidth = 4;
    context.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
    context.fillStyle = '#eaf8f2';
    context.font = 'bold 50px sans-serif';
    context.fillText('大家一起打飞机', 27, 63);
    context.fillStyle = '#67e8f9';
    context.font = '16px sans-serif';
    context.fillText('W 起飞/油门   Q/E 滚转   鼠标转向/俯仰   左键开火', 29, 134);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createClassroom(): ClassroomScene {
  const group = new THREE.Group();
  group.name = 'classroom';

  const floorMaterial = new THREE.MeshStandardMaterial({ color: '#cbb692', roughness: 0.92 });
  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#e8eef7', roughness: 0.86 });
  const ceilingMaterial = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 1,
    side: THREE.DoubleSide
  });
  const woodMaterial = new THREE.MeshStandardMaterial({ color: '#9a6b46', roughness: 0.72 });
  const metalMaterial = new THREE.MeshStandardMaterial({ color: '#516273', roughness: 0.48, metalness: 0.3 });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    emissive: '#7dd3fc',
    emissiveIntensity: 0.35,
    roughness: 0.2,
    transparent: true,
    opacity: 0.72
  });
  const wainscotMaterial = new THREE.MeshStandardMaterial({ color: '#d7e3d6', roughness: 0.9 });
  const trimMaterial = new THREE.MeshStandardMaterial({ color: '#a9b8a5', roughness: 0.75 });
  const baseboardMaterial = new THREE.MeshStandardMaterial({ color: '#7d6248', roughness: 0.8 });
  const sillMaterial = new THREE.MeshStandardMaterial({ color: '#d8c3a0', roughness: 0.72 });
  const curtainMaterial = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.95 });
  const curtainFoldMaterial = new THREE.MeshStandardMaterial({ color: '#9aa9bd', roughness: 0.95 });
  const highlightMaterial = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.22,
    depthWrite: false
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.width, WORLD.depth), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.width, WORLD.depth), ceilingMaterial);
  ceiling.rotation.x = Math.PI / 2;
  // 比屋顶实体低 2cm，避免与屋顶底面共面闪烁。
  ceiling.position.y = WORLD.height - 0.02;
  group.add(ceiling);

  for (const segment of ROOM_WALL_SEGMENTS) {
    const width = segment.max[0] - segment.min[0];
    const height = segment.max[1] - segment.min[1];
    const depth = segment.max[2] - segment.min[2];
    const wall = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMaterial);
    wall.position.set(
      (segment.min[0] + segment.max[0]) / 2,
      (segment.min[1] + segment.max[1]) / 2,
      (segment.min[2] + segment.max[2]) / 2
    );
    group.add(wall);
  }

  const roofMaterial = new THREE.MeshStandardMaterial({ color: '#c2b6a4', roughness: 0.9 });
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(
      ROOM_ROOF.max[0] - ROOM_ROOF.min[0],
      ROOM_ROOF.max[1] - ROOM_ROOF.min[1],
      ROOM_ROOF.max[2] - ROOM_ROOF.min[2]
    ),
    roofMaterial
  );
  roof.position.set(
    (ROOM_ROOF.min[0] + ROOM_ROOF.max[0]) / 2,
    (ROOM_ROOF.min[1] + ROOM_ROOF.max[1]) / 2,
    (ROOM_ROOF.min[2] + ROOM_ROOF.max[2]) / 2
  );
  group.add(roof);

  const fascia = new THREE.Mesh(
    new THREE.BoxGeometry(
      ROOM_ROOF.max[0] - ROOM_ROOF.min[0] + 0.08,
      0.22,
      ROOM_ROOF.max[2] - ROOM_ROOF.min[2] + 0.08
    ),
    trimMaterial
  );
  fascia.position.set(
    (ROOM_ROOF.min[0] + ROOM_ROOF.max[0]) / 2,
    ROOM_ROOF.min[1] + 0.11,
    (ROOM_ROOF.min[2] + ROOM_ROOF.max[2]) / 2
  );
  group.add(fascia);

  const halfWall = WORLD.wallThickness / 2;
  const wallTrimSpecs = [
    { x: 0, z: -WORLD.depth / 2, width: WORLD.width - WORLD.wallThickness, nx: 0, nz: 1, rotationY: 0 },
    { x: 0, z: WORLD.depth / 2, width: WORLD.width - WORLD.wallThickness, nx: 0, nz: -1, rotationY: 0 },
    { x: -WORLD.width / 2, z: 0, width: WORLD.depth - WORLD.wallThickness, nx: 1, nz: 0, rotationY: Math.PI / 2 },
    { x: WORLD.width / 2, z: 0, width: WORLD.depth - WORLD.wallThickness, nx: -1, nz: 0, rotationY: Math.PI / 2 }
  ];
  for (const spec of wallTrimSpecs) {
    const surface = (depth: number): [number, number] => [
      spec.x + spec.nx * (halfWall + depth),
      spec.z + spec.nz * (halfWall + depth)
    ];

    const wainscot = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width, 1.4 * CLASSROOM_SCALE, 0.06 * CLASSROOM_SCALE),
      wainscotMaterial
    );
    const wainscotBase = surface(0.03 * CLASSROOM_SCALE);
    wainscot.position.set(wainscotBase[0], 0.74 * CLASSROOM_SCALE, wainscotBase[1]);
    wainscot.rotation.y = spec.rotationY;
    group.add(wainscot);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width, 0.08 * CLASSROOM_SCALE, 0.09 * CLASSROOM_SCALE),
      trimMaterial
    );
    const trimBase = surface(0.05 * CLASSROOM_SCALE);
    trim.position.set(trimBase[0], 1.47 * CLASSROOM_SCALE, trimBase[1]);
    trim.rotation.y = spec.rotationY;
    group.add(trim);

    const baseboard = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width, 0.3 * CLASSROOM_SCALE, 0.12 * CLASSROOM_SCALE),
      baseboardMaterial
    );
    const baseboardBase = surface(0.06 * CLASSROOM_SCALE);
    baseboard.position.set(baseboardBase[0], 0.15 * CLASSROOM_SCALE, baseboardBase[1]);
    baseboard.rotation.y = spec.rotationY;
    group.add(baseboard);
  }

  interface WindowPartSpec {
    size: [number, number, number];
    position: [number, number, number];
    material: THREE.Material;
  }
  const windowParts: WindowPartSpec[] = [];
  const addWindowPart = (
    size: [number, number, number],
    position: [number, number, number],
    material: THREE.Material
  ): void => {
    windowParts.push({ size, position, material });
  };

  for (let side = -1; side <= 1; side += 2) {
    for (let index = 0; index < 4; index += 1) {
      const z = (-8 + index * 5.4) * CLASSROOM_SCALE;
      const y = 4.7 * CLASSROOM_SCALE;
      const width = 4.4 * CLASSROOM_SCALE;
      const height = 3.1 * CLASSROOM_SCALE;
      const bar = 0.1 * CLASSROOM_SCALE;
      const glassX = side * (WORLD.width / 2 - 0.25 * CLASSROOM_SCALE);
      const frameX = side * (WORLD.width / 2 - 0.3 * CLASSROOM_SCALE);
      const isOpen = side === WINDOW_OPENING.sideSign && index === WINDOW_OPENING.index;

      if (!isOpen) {
        addWindowPart([0.12 * CLASSROOM_SCALE, height, width], [glassX, y, z], glassMaterial);
      }

      addWindowPart([bar, bar, width + 2 * bar], [frameX, y + height / 2 + bar / 2, z], metalMaterial);
      addWindowPart([bar, bar, width + 2 * bar], [frameX, y - height / 2 - bar / 2, z], metalMaterial);
      addWindowPart([bar, height, bar], [frameX, y, z + width / 2 + bar / 2], metalMaterial);
      addWindowPart([bar, height, bar], [frameX, y, z - width / 2 - bar / 2], metalMaterial);

      if (!isOpen) {
        addWindowPart([bar, height, 0.07 * CLASSROOM_SCALE], [frameX, y, z], metalMaterial);
        for (const offsetY of [-0.8 * CLASSROOM_SCALE, 0.8 * CLASSROOM_SCALE]) {
          addWindowPart([bar, 0.07 * CLASSROOM_SCALE, width], [frameX, y + offsetY, z], metalMaterial);
        }
      }

      addWindowPart(
        [0.45 * CLASSROOM_SCALE, 0.1 * CLASSROOM_SCALE, width + 0.5 * CLASSROOM_SCALE],
        [side * (WORLD.width / 2 - 0.45 * CLASSROOM_SCALE), y - height / 2 - 0.1 * CLASSROOM_SCALE, z],
        sillMaterial
      );

      if (isOpen) continue;

      for (const offsetZ of [-width / 2 + 0.45 * CLASSROOM_SCALE, width / 2 - 0.45 * CLASSROOM_SCALE]) {
        addWindowPart(
          [0.04 * CLASSROOM_SCALE, height * 0.86, 0.7 * CLASSROOM_SCALE],
          [frameX - side * 0.08 * CLASSROOM_SCALE, y, z + offsetZ],
          curtainMaterial
        );
        addWindowPart(
          [0.05 * CLASSROOM_SCALE, height * 0.86, 0.08 * CLASSROOM_SCALE],
          [frameX - side * 0.11 * CLASSROOM_SCALE, y, z + offsetZ + 0.22 * CLASSROOM_SCALE],
          curtainFoldMaterial
        );
      }

      addWindowPart(
        [0.02 * CLASSROOM_SCALE, 0.16 * CLASSROOM_SCALE, width * 0.65],
        [frameX - side * 0.03 * CLASSROOM_SCALE, y + 0.85 * CLASSROOM_SCALE, z],
        highlightMaterial
      );
    }
  }

  // 开窗一侧保留空窗洞，两扇窗扉向外打开，作为飞行动线的视觉提示。
  const casementWidth = WINDOW_OPENING.width / 2 - 0.12;
  const casementHeight = WINDOW_OPENING.height - 0.12;
  const casementSide = WINDOW_OPENING.sideSign;
  const casementPivotX = casementSide * (WORLD.width / 2 - 0.3 * CLASSROOM_SCALE);
  const addCasement = (hingeZ: number, direction: 1 | -1, angle: number): void => {
    const pivot = new THREE.Group();
    pivot.position.set(casementPivotX, WINDOW_OPENING.y, hingeZ);
    pivot.rotation.y = angle;

    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, casementHeight, casementWidth),
      glassMaterial
    );
    pane.position.z = (direction * casementWidth) / 2;
    pivot.add(pane);

    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.07, casementHeight, 0.08), metalMaterial);
    edge.position.z = direction * (casementWidth - 0.04);
    pivot.add(edge);

    group.add(pivot);
  };

  addCasement(WINDOW_OPENING.zMin + 0.12, 1, casementSide * 1.72);
  addCasement(WINDOW_OPENING.zMax - 0.12, -1, -casementSide * 1.72);

  // 东墙外立面“教学楼”标牌，面向操场。
  const classroomLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 1.35),
    new THREE.MeshBasicMaterial({
      map: createTextTexture('教学楼', {
        color: '#2d4a63',
        fontSize: 150,
        width: 512,
        height: 128,
        outlineColor: 'rgba(255,255,255,0.92)'
      }),
      transparent: true,
      depthWrite: false
    })
  );
  classroomLabel.position.set(
    WORLD.width / 2 + WORLD.wallThickness / 2 + 0.06,
    11.6,
    0
  );
  classroomLabel.rotation.y = Math.PI / 2;
  group.add(classroomLabel);

  const groupedParts = new Map<string, WindowPartSpec[]>();
  for (const part of windowParts) {
    const key = `${part.material.uuid}:${part.size.join(',')}`;
    const bucket = groupedParts.get(key) ?? [];
    bucket.push(part);
    groupedParts.set(key, bucket);
  }
  const matrix = new THREE.Matrix4();
  for (const parts of groupedParts.values()) {
    const first = parts[0];
    const instanced = new THREE.InstancedMesh(new THREE.BoxGeometry(...first.size), first.material, parts.length);
    parts.forEach((part, index) => {
      matrix.makeTranslation(part.position[0], part.position[1], part.position[2]);
      instanced.setMatrixAt(index, matrix);
    });
    instanced.instanceMatrix.needsUpdate = true;
    group.add(instanced);
  }

  const boardFrame = new THREE.Mesh(
    new THREE.BoxGeometry(15 * CLASSROOM_SCALE, 4.9 * CLASSROOM_SCALE, 0.22 * CLASSROOM_SCALE),
    metalMaterial
  );
  boardFrame.position.set(0, 4.4 * CLASSROOM_SCALE, -WORLD.depth / 2 + 0.35 * CLASSROOM_SCALE);
  group.add(boardFrame);

  const boardTexture = createBlackboardTexture();
  const boardMaterial = new THREE.MeshBasicMaterial({ map: boardTexture });
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(14.4 * CLASSROOM_SCALE, 4.3 * CLASSROOM_SCALE),
    boardMaterial
  );
  board.position.set(0, 4.4 * CLASSROOM_SCALE, -WORLD.depth / 2 + 0.48 * CLASSROOM_SCALE);
  group.add(board);

  const topSlogan = new THREE.Mesh(
    new THREE.PlaneGeometry(9.5 * CLASSROOM_SCALE, 1.15 * CLASSROOM_SCALE),
    new THREE.MeshBasicMaterial({
      map: createTextTexture('好好学习 天天向上', {
        color: '#c62828',
        fontSize: 112,
        outlineColor: 'rgba(120,20,20,0.35)'
      }),
      transparent: true,
      depthWrite: false
    })
  );
  topSlogan.position.set(0, 7.75 * CLASSROOM_SCALE, -WORLD.depth / 2 + 0.3 * CLASSROOM_SCALE);
  group.add(topSlogan);

  const sideSlogans = [
    { side: -1, text: '团结 勤奋 求实 创新', color: '#1e3a5f' },
    { side: 1, text: '书籍是人类进步的阶梯', color: '#b91c1c' }
  ];
  for (const slogan of sideSlogans) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6 * CLASSROOM_SCALE, 0.9 * CLASSROOM_SCALE),
      new THREE.MeshBasicMaterial({
        map: createTextTexture(slogan.text, { color: slogan.color, fontSize: 92 }),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    mesh.position.set(
      slogan.side * (WORLD.width / 2 - WORLD.wallThickness / 2 - 0.04 * CLASSROOM_SCALE),
      7.0 * CLASSROOM_SCALE,
      0
    );
    mesh.rotation.y = slogan.side < 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(mesh);
  }

  group.add(createFurniture());

  const platform = new THREE.Mesh(
    new THREE.BoxGeometry(17 * CLASSROOM_SCALE, 0.35 * CLASSROOM_SCALE, 2.4 * CLASSROOM_SCALE),
    woodMaterial
  );
  platform.position.set(0, 0.18 * CLASSROOM_SCALE, -WORLD.depth / 2 + 2.2 * CLASSROOM_SCALE);
  group.add(platform);

  const lightMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fef3c7',
    emissiveIntensity: 0.8
  });
  for (const x of [-10, 0, 10]) {
    for (const z of [-7, 7]) {
      const light = new THREE.Mesh(
        new THREE.BoxGeometry(3.4 * CLASSROOM_SCALE, 0.16 * CLASSROOM_SCALE, 1.1 * CLASSROOM_SCALE),
        lightMaterial
      );
      light.position.set(x * CLASSROOM_SCALE, WORLD.height - 0.18 * CLASSROOM_SCALE, z * CLASSROOM_SCALE);
      group.add(light);
    }
  }

  return {
    group,
    dispose: () => disposeObject3D(group)
  };
}

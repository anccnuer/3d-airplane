import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Space } from '@babylonjs/core/Maths/math.axis';
import type { Node } from '@babylonjs/core/node';

export interface PlaneInstance {
  root: TransformNode;
  propellers: Node[];
  dispose: () => void;
}

const MODEL_BASE = '/models/';

/** 预加载全部 Blender 导出的 GLB，统一右手坐标系。 */
export class Assets {
  readonly containers = new Map<string, AssetContainer>();

  constructor(private readonly scene: Scene) {}

  async loadAll(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    const names = [
      'classroom', 'campus', 'effects',
      'plane-sparrow', 'plane-falcon', 'plane-anvil', 'plane-dragonfly', 'plane-comet'
    ];
    let loaded = 0;
    await Promise.all(names.map(async (name) => {
      const url = `${MODEL_BASE}${name}.glb`;
      const container = await LoadAssetContainerAsync(url, this.scene, {
        onProgress: (event) => {
          if (event.total) onProgress?.(loaded + event.loaded / event.total, names.length);
        }
      });
      this.containers.set(name, container);
      loaded += 1;
      onProgress?.(loaded, names.length);
    }));
  }

  /** 把教室与校园 GLB 的模型加入场景（只执行一次）。 */
  addWorld(): void {
    for (const name of ['classroom', 'campus']) {
      this.containers.get(name)?.addAllToScene();
    }
  }

  /** 从 GLB 克隆一架飞机，返回可整体移动/旋转的根节点与螺旋桨节点。 */
  createPlane(planeId: string): PlaneInstance | null {
    const container = this.containers.get(`plane-${planeId}`);
    if (!container) return null;
    const instance = container.instantiateModelsToScene(undefined, false, { doNotInstantiate: true });
    const root = new TransformNode(`plane_root_${planeId}`, this.scene);
    for (const node of instance.rootNodes) {
      node.parent = root;
    }
    const propellers = root.getDescendants(false, (node) => node.name.startsWith('Propeller_'));
    return {
      root,
      propellers,
      dispose: () => {
        root.dispose();
      }
    };
  }

  /** 克隆一个特效网格，供对象池使用。 */
  createEffectMesh(name: 'Fx_Bullet' | 'Fx_Spark'): import('@babylonjs/core/Meshes/abstractMesh').AbstractMesh | null {
    const container = this.containers.get('effects');
    if (!container) return null;
    const source = container.meshes.find((mesh) => mesh.name === name);
    if (!source) return null;
    const clone = source.clone(name + '_instance', null);
    if (!clone) return null;
    clone.setEnabled(false);
    return clone;
  }
}

export function spinPropellers(propellers: Node[], radians: number): void {
  for (const node of propellers) {
    if (node instanceof TransformNode) {
      node.rotate(Vector3.Forward(), radians, Space.LOCAL);
    }
  }
}

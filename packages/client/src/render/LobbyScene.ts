import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { applyDusk } from './SceneBuilder';
import { spinPropellers, type Assets, type PlaneInstance } from './Assets';

const ORBIT_CENTER = new Vector3(0, 4, -2);
const ORBIT_RADIUS = 17.5;
const ORBIT_HEIGHT = 6.5;
const ORBIT_PERIOD = 80;

interface Patrol {
  instance: PlaneInstance;
  radiusX: number;
  radiusZ: number;
  speed: number;
  offset: number;
}

/** 大厅暮色环绕镜头 + 巡游战机，复用同一套 GLB 场景。 */
export class LobbyScene {
  private readonly camera: FreeCamera;
  private readonly assets: Assets;
  private readonly patrols: Patrol[] = [];
  private preview: PlaneInstance | null = null;
  private previewMode = false;
  private readonly reducedMotion: boolean;
  private frameId = 0;
  private lastFrame = 0;
  private elapsed = 0;
  private running = false;
  private visible = true;
  private readonly handleVisibility = (): void => {
    this.visible = !document.hidden;
    if (this.visible && this.running) this.lastFrame = performance.now();
  };

  constructor(scene: Scene, assets: Assets) {
    this.assets = assets;
    applyDusk(scene);
    this.camera = new FreeCamera('lobby-camera', new Vector3(0, 10, 17), scene);
    this.camera.fov = 62 * Math.PI / 180;
    this.camera.minZ = 0.1;
    this.camera.maxZ = 500;
    scene.activeCamera = this.camera;

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const spec of [
      { planeId: 'sparrow', radiusX: 13, radiusZ: 9, speed: 0.28, offset: 0 },
      { planeId: 'falcon', radiusX: 10, radiusZ: 12, speed: -0.22, offset: Math.PI }
    ]) {
      const instance = assets.createPlane(spec.planeId);
      if (instance) this.patrols.push({ instance, ...spec });
    }
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.positionCamera(0);
  }

  /** 机库预览：固定机位展示所选机型的 Blender GLB。 */
  setPreview(planeId: string | null): void {
    this.preview?.dispose();
    this.preview = null;
    this.previewMode = Boolean(planeId);
    if (planeId) {
      this.preview = this.assets.createPlane(planeId);
      if (this.preview) {
        this.preview.root.position.set(0, 6, 0);
        this.preview.root.scaling.setAll(2.2);
      }
      this.camera.position.set(2.8, 7.2, 5.6);
      this.camera.setTarget(new Vector3(0, 6, 0));
    }
  }

  start(render: () => void): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    if (this.reducedMotion) {
      render();
      return;
    }
    this.frameId = requestAnimationFrame((now) => this.animate(now, render));
  }

  private animate(nowMs: number, render: () => void): void {
    if (!this.running) return;
    this.frameId = requestAnimationFrame((next) => this.animate(next, render));
    if (!this.visible) return;
    const dt = Math.min((nowMs - this.lastFrame) / 1000, 0.05);
    this.lastFrame = nowMs;
    this.elapsed += dt;
    if (this.previewMode && this.preview) {
      this.preview.root.rotation.y += dt * 0.5;
      spinPropellers(this.preview.propellers, dt * 6);
    } else {
      this.positionCamera(this.elapsed);
      this.updatePatrols(dt);
    }
    render();
  }

  private positionCamera(elapsed: number): void {
    const angle = (elapsed / ORBIT_PERIOD) * Math.PI * 2;
    const breathe = 1 + Math.sin(elapsed * 0.12) * 0.06;
    this.camera.position.set(
      ORBIT_CENTER.x + Math.sin(angle) * ORBIT_RADIUS * breathe,
      ORBIT_CENTER.y + ORBIT_HEIGHT + Math.sin(elapsed * 0.35) * 0.4,
      ORBIT_CENTER.z + Math.cos(angle) * ORBIT_RADIUS * breathe
    );
    this.camera.setTarget(ORBIT_CENTER);
  }

  private updatePatrols(dt: number): void {
    for (const patrol of this.patrols) {
      const t = this.elapsed * patrol.speed + patrol.offset;
      const x = Math.cos(t) * patrol.radiusX;
      const z = Math.sin(t) * patrol.radiusZ;
      const dx = -Math.sin(t) * patrol.radiusX;
      const dz = Math.cos(t) * patrol.radiusZ;
      patrol.instance.root.position.set(x, 6 + Math.sin(t * 2) * 0.6, z);
      patrol.instance.root.rotation.set(0, Math.atan2(dx, dz), Math.sin(t * 2) * 0.18);
      spinPropellers(patrol.instance.propellers, dt * 6);
    }
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    for (const patrol of this.patrols) patrol.instance.dispose();
    this.patrols.length = 0;
    this.preview?.dispose();
    this.preview = null;
  }
}

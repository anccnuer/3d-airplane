import { Engine } from '@babylonjs/core/Engines/engine';
import '@babylonjs/loaders/glTF';

/** 场景模式接口：大厅、对局都由统一的帧循环驱动。 */
export interface GameMode {
  /** 每帧调用，dt 为秒。 */
  update(dt: number): void;
  dispose(): void;
}

/**
 * 单例 Babylon 引擎与唯一的帧循环。
 * 避免大厅与对局切换时重复创建 WebGL 上下文，也避免多个 rAF 循环叠加。
 */
export class AppEngine {
  readonly engine: Engine;
  private mode: GameMode | null = null;
  private lastFrame = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
      antialias: true
    }, true);
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));
    window.addEventListener('resize', this.resize);
  }

  resize = (): void => {
    this.engine.resize();
  };

  /** 运行全局渲染循环；场景渲染由调用方在 loop 内完成。 */
  run(loop: () => void): void {
    this.lastFrame = performance.now();
    this.engine.runRenderLoop(() => {
      const now = performance.now();
      const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
      this.lastFrame = now;
      this.mode?.update(dt);
      loop();
    });
  }

  /** 切换当前模式：旧模式会被 dispose，新模式立即接管下一帧。 */
  setMode(mode: GameMode | null): void {
    if (this.mode === mode) return;
    this.mode?.dispose();
    this.mode = mode;
  }

  stop(): void {
    this.engine.stopRenderLoop();
  }

  dispose(): void {
    this.mode?.dispose();
    this.mode = null;
    window.removeEventListener('resize', this.resize);
    this.engine.dispose();
  }
}

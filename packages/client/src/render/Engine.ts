import { Engine } from '@babylonjs/core/Engines/engine';
import '@babylonjs/loaders/glTF';

/** 单例 Babylon 引擎，避免大厅与对局切换时重复创建 WebGL 上下文。 */
export class AppEngine {
  readonly engine: Engine;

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

  run(loop: () => void): void {
    this.engine.runRenderLoop(loop);
  }

  stop(): void {
    this.engine.stopRenderLoop();
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    this.engine.dispose();
  }
}

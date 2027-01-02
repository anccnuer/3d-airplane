import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import type { Engine } from '@babylonjs/core/Engines/engine';
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Assets } from './Assets';

export interface WorldScene {
  scene: Scene;
  assets: Assets;
}

const DAY_COLOR = new Color4(0.62, 0.72, 0.80, 1);
const DUSK_COLOR = new Color4(0.298, 0.290, 0.275, 1);

export function applyDaylight(scene: Scene): void {
  scene.clearColor = DAY_COLOR;
  scene.fogColor = new Color3(DAY_COLOR.r, DAY_COLOR.g, DAY_COLOR.b);
  scene.fogStart = 90;
  scene.fogEnd = 380;
  scene.ambientColor = new Color3(0.3, 0.3, 0.3);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 0.9;
  const hemi = scene.getLightByName('hemi') as HemisphericLight | null;
  const sun = scene.getLightByName('sun') as DirectionalLight | null;
  if (hemi) hemi.intensity = 0.8;
  if (sun) sun.intensity = 1.15;
}

export function applyDusk(scene: Scene): void {
  scene.clearColor = DUSK_COLOR;
  scene.fogColor = new Color3(DUSK_COLOR.r, DUSK_COLOR.g, DUSK_COLOR.b);
  scene.fogStart = 40;
  scene.fogEnd = 220;
  const hemi = scene.getLightByName('hemi') as HemisphericLight | null;
  const sun = scene.getLightByName('sun') as DirectionalLight | null;
  if (hemi) hemi.intensity = 0.75;
  if (sun) sun.intensity = 0.9;
}

/** 创建与 glTF / shared 布局完全同坐标系的右手系场景。 */
export function createWorldScene(engine: Engine): WorldScene {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = DAY_COLOR;
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = new Color3(DAY_COLOR.r, DAY_COLOR.g, DAY_COLOR.b);
  scene.fogStart = 90;
  scene.fogEnd = 380;
  scene.ambientColor = new Color3(0.3, 0.3, 0.3);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 0.9;

  const hemisphere = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
  hemisphere.intensity = 0.8;
  hemisphere.diffuse = new Color3(1, 0.97, 0.93);
  hemisphere.groundColor = new Color3(0.55, 0.47, 0.36);

  const sun = new DirectionalLight('sun', new Vector3(0.45, -0.85, -0.35), scene);
  sun.position = new Vector3(-30, 60, 30);
  sun.intensity = 1.15;
  sun.diffuse = new Color3(1, 0.95, 0.84);

  return { scene, assets: new Assets(scene) };
}

/**
 * 为对局相机附加后处理管线：Bloom（让太阳/火花/弹道发光）、FXAA 抗锯齿与轻微暗角。
 * 每个对局相机各建一条，相机销毁时一并释放。
 */
export function attachPostProcess(scene: Scene, camera: FreeCamera): DefaultRenderingPipeline {
  const pipeline = new DefaultRenderingPipeline('game-post', true, scene, [camera]);
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.72;
  pipeline.bloomWeight = 0.28;
  pipeline.bloomKernel = 48;
  pipeline.bloomScale = 0.5;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.vignetteEnabled = true;
  pipeline.imageProcessing.vignetteWeight = 1.6;
  pipeline.imageProcessing.vignetteStretch = 0.6;
  pipeline.imageProcessing.vignetteColor = new Color4(0.05, 0.07, 0.1, 1);
  return pipeline;
}

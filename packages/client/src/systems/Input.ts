import type { InputCommand } from '@classroom-arena/shared';

/** 键鼠飞行输入：鼠标位移速率控制偏航/俯仰，停止移动即停止转向。 */
export class InputSystem {
  private keys = new Set<string>();
  private yawRate = 0;
  private pitchRate = 0;
  private mouseDown = false;
  private pointerLocked = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    canvas.addEventListener('click', this.handleClick);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('pointerlockchange', this.handlePointerLock);
  }

  private handleClick = (): void => {
    if (!this.pointerLocked && document.pointerLockElement !== this.canvas) {
      this.canvas.requestPointerLock?.();
    }
  };

  private handlePointerLock = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked) {
      this.mouseDown = false;
      this.resetMotion();
    }
  };

  private handleMouseMove = (event: MouseEvent): void => {
    if (!this.pointerLocked) return;
    this.yawRate = clamp(this.yawRate + event.movementX * 0.0048, -1, 1);
    this.pitchRate = clamp(this.pitchRate - event.movementY * 0.0048, -1, 1);
  };

  private handleMouseDown = (event: MouseEvent): void => {
    if (event.button === 0 && this.pointerLocked) this.mouseDown = true;
  };

  private handleMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.mouseDown = false;
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
    if (['KeyW', 'KeyS', 'KeyQ', 'KeyE', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  resetMotion(): void {
    this.yawRate = 0;
    this.pitchRate = 0;
  }

  get locked(): boolean {
    return this.pointerLocked;
  }

  sample(seq: number, tick: number, dt: number): Omit<InputCommand, 'type'> {
    const throttle = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const roll = (this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);
    const input: Omit<InputCommand, 'type'> = {
      seq,
      tick,
      throttle,
      pitch: clamp(this.pitchRate, -1, 1),
      yaw: clamp(this.yawRate, -1, 1),
      roll,
      fire: this.mouseDown
    };
    const decay = Math.exp(-dt * 9);
    this.yawRate *= decay;
    this.pitchRate *= decay;
    return input;
  }

  dispose(): void {
    this.canvas.removeEventListener('click', this.handleClick);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    document.removeEventListener('pointerlockchange', this.handlePointerLock);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

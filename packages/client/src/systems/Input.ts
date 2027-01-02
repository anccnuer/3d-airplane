import type { InputCommand } from '@classroom-arena/shared';

export interface InputSettings {
  /** 鼠标灵敏度（转角/像素）。 */
  sensitivity: number;
  /** 反转俯仰（Y 轴）。 */
  invertPitch: boolean;
  /** 反转滚转（Q/E 方向）。 */
  invertRoll: boolean;
}

const DEFAULT_SETTINGS: InputSettings = {
  sensitivity: 0.0048,
  invertPitch: false,
  invertRoll: false
};

const SETTINGS_KEY = 'classroom-sky-input-settings';

/** 键鼠飞行输入：鼠标位移产生相对杆量，停止移动后自动回中；Shift 为精细模式。 */
export class InputSystem {
  private keys = new Set<string>();
  private yawRate = 0;
  private pitchRate = 0;
  private mouseDown = false;
  private pointerLocked = false;
  private settings: InputSettings = { ...DEFAULT_SETTINGS };
  private readonly pauseListeners = new Set<() => void>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.loadSettings();
    canvas.addEventListener('click', this.handleClick);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('pointerlockchange', this.handlePointerLock);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  get locked(): boolean {
    return this.pointerLocked;
  }

  setSettings(partial: Partial<InputSettings>): void {
    this.settings = { ...this.settings, ...partial };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  getSettings(): InputSettings {
    return { ...this.settings };
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
  }

  /** 请求锁定指针（点击画面或恢复游戏时调用）。 */
  requestLock(): void {
    if (!this.pointerLocked && document.pointerLockElement !== this.canvas) {
      this.canvas.requestPointerLock?.();
    }
  }

  /** Esc 暂停：释放指针并通知 UI。 */
  releaseLock(): void {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }

  onPause(listener: () => void): () => void {
    this.pauseListeners.add(listener);
    return () => this.pauseListeners.delete(listener);
  }

  private handleClick = (): void => {
    if (!this.pointerLocked && document.pointerLockElement !== this.canvas) {
      this.canvas.requestPointerLock?.();
    }
  };

  private handleContextMenu = (event: Event): void => {
    event.preventDefault();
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
    const scale = this.settings.sensitivity * (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.35 : 1);
    this.yawRate = clamp(this.yawRate + event.movementX * scale, -1, 1);
    // 鼠标上移（movementY<0）→ 抬头（pitch 为正）；invertPitch 则反向。
    const dy = event.movementY * scale * (this.settings.invertPitch ? 1 : -1);
    this.pitchRate = clamp(this.pitchRate + dy, -1, 1);
  };

  private handleMouseDown = (event: MouseEvent): void => {
    if (event.button === 0 && this.pointerLocked) this.mouseDown = true;
  };

  private handleMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.mouseDown = false;
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape' && this.pointerLocked) {
      this.releaseLock();
      this.pauseListeners.forEach((listener) => listener());
      return;
    }
    this.keys.add(event.code);
    if (['KeyW', 'KeyS', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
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

  sample(seq: number, tick: number, dt: number): Omit<InputCommand, 'type'> {
    const throttle = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const rollSign = this.settings.invertRoll ? -1 : 1;
    const roll = ((this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0)) * rollSign;
    const input: Omit<InputCommand, 'type'> = {
      seq,
      tick,
      throttle,
      pitch: clamp(this.pitchRate, -1, 1),
      yaw: clamp(this.yawRate, -1, 1),
      roll,
      fire: this.mouseDown
    };
    // 自动回中：停止移动鼠标后杆量快速衰减到 0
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
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

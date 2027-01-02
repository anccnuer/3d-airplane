import { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';
import { Control } from '@babylonjs/gui/2D/controls/control';
import { Ellipse } from '@babylonjs/gui/2D/controls/ellipse';
import { Rectangle } from '@babylonjs/gui/2D/controls/rectangle';
import { StackPanel } from '@babylonjs/gui/2D/controls/stackPanel';
import { TextBlock } from '@babylonjs/gui/2D/controls/textBlock';
import type { Scene } from '@babylonjs/core/scene';
import type { HudState } from '../render/BabylonGame';

/** 目标指示：屏幕坐标（像素），由准星处绘制锁定框与前置量环。 */
export interface TargetHint {
  /** 目标在屏幕上的像素位置（已投影到当前相机）。 */
  screenX: number;
  screenY: number;
  /** 距本机距离（m）。 */
  distance: number;
  /** 前置量（机炮提前量）在屏幕上的像素位置。 */
  leadX: number;
  leadY: number;
  /** 是否在屏幕内。 */
  onScreen: boolean;
}

export interface RadarDot {
  x: number;
  z: number;
  y: number;
  color: string;
  alive: boolean;
  isLocal?: boolean;
}

/** Babylon GUI 绘制的局内 HUD：准星、血量/速度/高度、计时、击坠播报与雷达。 */
export class Hud {
  readonly texture: AdvancedDynamicTexture;
  private readonly hpText: TextBlock;
  private readonly hpFill: Rectangle;
  private readonly speedText: TextBlock;
  private readonly altText: TextBlock;
  private readonly timerText: TextBlock;
  private readonly scoreText: TextBlock;
  private readonly hintText: TextBlock;
  private readonly feedPanel: StackPanel;
  private readonly radarDots: Ellipse[] = [];
  private readonly radarSelf: Ellipse;
  private readonly throttleFill: Rectangle;
  private readonly attitudeText: TextBlock;
  private readonly stallText: TextBlock;
  private readonly radarRangeMeters = 94;
  private readonly targetBox: Rectangle;
  private readonly leadRing: Ellipse;
  private readonly targetText: TextBlock;
  private readonly leadText: TextBlock;
  private lastFeed = '';

  constructor(scene: Scene) {
    this.texture = AdvancedDynamicTexture.CreateFullscreenUI('game-hud', true, scene);

    // 目标锁定框与机炮前置量环（由 updateTargets 定位）
    this.targetBox = new Rectangle('target-box');
    this.targetBox.width = '46px';
    this.targetBox.height = '46px';
    this.targetBox.thickness = 2;
    this.targetBox.color = '#f87171';
    this.targetBox.background = 'transparent';
    this.targetBox.isVisible = false;
    this.targetBox.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    this.targetBox.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this.texture.addControl(this.targetBox);
    this.leadRing = new Ellipse('lead-ring');
    this.leadRing.width = '22px';
    this.leadRing.height = '22px';
    this.leadRing.thickness = 2;
    this.leadRing.color = '#fbbf24';
    this.leadRing.background = 'transparent';
    this.leadRing.isVisible = false;
    this.leadRing.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    this.leadRing.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this.texture.addControl(this.leadRing);
    this.targetText = this.makeText('target-info', '', '12px', '#fecaca');
    this.targetText.width = '160px';
    this.targetText.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    this.targetText.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this.targetText.isVisible = false;
    this.texture.addControl(this.targetText);
    this.leadText = this.makeText('lead-info', '前置', '11px', '#fde68a');
    this.leadText.width = '48px';
    this.leadText.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    this.leadText.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this.leadText.isVisible = false;
    this.texture.addControl(this.leadText);

    const crosshair = new Ellipse('crosshair');
    crosshair.width = '18px';
    crosshair.height = '18px';
    crosshair.thickness = 2;
    crosshair.color = '#eaf8f2';
    crosshair.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    crosshair.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    this.texture.addControl(crosshair);

    const top = new Rectangle('hud-top');
    top.height = '76px';
    top.width = '620px';
    top.cornerRadius = 12;
    top.thickness = 1;
    top.color = 'rgba(255,255,255,0.25)';
    top.background = 'rgba(20,32,40,0.72)';
    top.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    top.paddingTop = '16px';
    this.texture.addControl(top);

    const row = new StackPanel('hud-row');
    row.isVertical = false;
    row.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    row.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    row.paddingLeft = '14px';
    row.paddingRight = '14px';
    top.addControl(row);

    this.timerText = this.makeText('timer', '03:00', '20px bold', '#f8fafc');
    this.timerText.width = '90px';
    row.addControl(this.timerText);

    const hpBox = new Rectangle('hp-box');
    hpBox.width = '210px';
    hpBox.height = '24px';
    hpBox.thickness = 1;
    hpBox.color = 'rgba(255,255,255,0.4)';
    hpBox.background = 'rgba(0,0,0,0.35)';
    hpBox.cornerRadius = 6;
    row.addControl(hpBox);
    this.hpFill = new Rectangle('hp-fill');
    this.hpFill.width = '100%';
    this.hpFill.height = '100%';
    this.hpFill.thickness = 0;
    this.hpFill.background = '#34d399';
    hpBox.addControl(this.hpFill);
    this.hpText = this.makeText('hp-text', '80 / 80', '13px bold', '#ffffff');
    hpBox.addControl(this.hpText);

    this.speedText = this.makeText('speed', '0 km/h', '14px', '#bae6fd');
    this.speedText.width = '100px';
    row.addControl(this.speedText);
    this.altText = this.makeText('alt', '0 m', '14px', '#bae6fd');
    this.altText.width = '80px';
    row.addControl(this.altText);
    this.scoreText = this.makeText('score', '0 分', '14px bold', '#fbbf24');
    this.scoreText.width = '80px';
    row.addControl(this.scoreText);

    this.feedPanel = new StackPanel('kill-feed');
    this.feedPanel.isVertical = true;
    this.feedPanel.width = '380px';
    this.feedPanel.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    this.feedPanel.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this.feedPanel.paddingTop = '106px';
    this.feedPanel.paddingRight = '18px';
    this.texture.addControl(this.feedPanel);

    const throttleBox = new Rectangle('throttle-box');
    throttleBox.width = '16px';
    throttleBox.height = '160px';
    throttleBox.thickness = 1;
    throttleBox.color = 'rgba(255,255,255,0.35)';
    throttleBox.background = 'rgba(0,0,0,0.4)';
    throttleBox.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    throttleBox.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    throttleBox.paddingRight = '28px';
    throttleBox.paddingBottom = '28px';
    this.texture.addControl(throttleBox);
    this.throttleFill = new Rectangle('throttle-fill');
    this.throttleFill.width = '100%';
    this.throttleFill.height = '0%';
    this.throttleFill.thickness = 0;
    this.throttleFill.background = '#f59e0b';
    this.throttleFill.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    throttleBox.addControl(this.throttleFill);

    this.attitudeText = this.makeText('attitude', '俯仰 0° · 滚转 0°', '13px', '#bae6fd');
    this.attitudeText.width = '220px';
    this.attitudeText.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    this.attitudeText.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this.attitudeText.paddingTop = '100px';
    this.texture.addControl(this.attitudeText);

    this.stallText = this.makeText('stall', '失速！', '22px bold', '#f87171');
    this.stallText.width = '160px';
    this.stallText.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    this.stallText.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    this.stallText.paddingTop = '70px';
    this.stallText.isVisible = false;
    this.texture.addControl(this.stallText);

    const radar = new Rectangle('radar');
    radar.width = '140px';
    radar.height = '140px';
    radar.cornerRadius = 70;
    radar.thickness = 2;
    radar.color = 'rgba(255,255,255,0.45)';
    radar.background = 'rgba(16,28,36,0.65)';
    radar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    radar.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    radar.paddingLeft = '18px';
    radar.paddingBottom = '18px';
    this.texture.addControl(radar);
    this.radarSelf = new Ellipse('radar-self');
    this.radarSelf.width = '10px';
    this.radarSelf.height = '10px';
    this.radarSelf.thickness = 0;
    this.radarSelf.background = '#f59e0b';
    this.radarSelf.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    this.radarSelf.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    radar.addControl(this.radarSelf);
    for (let i = 0; i < 8; i++) {
      const dot = new Ellipse('radar-dot-' + i);
      dot.width = '9px';
      dot.height = '9px';
      dot.thickness = 0;
      dot.isVisible = false;
      radar.addControl(dot);
      this.radarDots.push(dot);
    }

    this.hintText = this.makeText('hint', 'W/S 油门 · 鼠标转向/俯仰 · Q/E 滚转 · 左键开火 · Shift 精细 · Esc 暂停', '14px', '#eaf8f2');
    this.hintText.height = '36px';
    this.hintText.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    this.hintText.paddingBottom = '12px';
    this.texture.addControl(this.hintText);
  }

  private makeText(name: string, value: string, size: string, color: string): TextBlock {
    const text = new TextBlock(name, value);
    text.color = color;
    text.fontSize = size;
    text.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    text.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    return text;
  }

  update(hud: HudState, radar: RadarDot[], feed: string[], target: TargetHint | null = null): void {
    this.updateTargets(hud, target);
    const seconds = Math.max(0, hud.timeLeft);
    this.timerText.text = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    this.hpText.text = `${hud.hp} / ${hud.maxHp}`;
    this.hpFill.width = `${Math.max(0, Math.min(100, hud.hp / Math.max(1, hud.maxHp) * 100))}%`;
    this.hpFill.background = hud.hp > hud.maxHp * 0.35 ? '#34d399' : '#fb7185';
    this.speedText.text = `${hud.speed} km/h`;
    this.altText.text = `${hud.altitude} m`;
    this.scoreText.text = `${hud.score} 分`;
    this.throttleFill.height = `${Math.round(hud.throttle * 100)}%`;
    this.attitudeText.text = `俯仰 ${hud.pitchDeg}° · 滚转 ${hud.rollDeg}°`;
    this.stallText.isVisible = hud.stalled && hud.alive && !hud.parked && !hud.invulnerable;

    if (hud.parked) {
      this.hintText.text = '按 W 从课桌起飞 · 保持平飞穿过南墙窗洞飞向操场';
    } else if (!hud.alive) {
      this.hintText.text = `被击坠，${hud.respawnIn.toFixed(1)} 秒后在安全的校外空域重生`;
    } else {
      this.hintText.text = 'W/S 油门 · 鼠标转向/俯仰 · Q/E 滚转 · 左键开火 · Shift 精细 · Esc 暂停';
    }

    const feedValue = feed.slice(0, 4).join('|');
    if (feedValue !== this.lastFeed) {
      this.lastFeed = feedValue;
      this.feedPanel.clearControls();
      for (const line of feed.slice(0, 4)) {
        const text = this.makeText('feed-line', line, '13px', '#fff7ed');
        text.height = '26px';
        this.feedPanel.addControl(text);
      }
    }

    // 旋转雷达：以本机朝向为上（屏幕上方 = 机头方向），显示半径 94m 内的目标
    const yaw = (hud.yawDeg * Math.PI) / 180;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const self = radar.find((p) => p.isLocal);
    const selfX = self?.x ?? 0;
    const selfZ = self?.z ?? 0;
    for (let i = 0; i < this.radarDots.length; i++) {
      const dot = this.radarDots[i];
      const player = radar[i];
      if (!player || !player.alive || player.isLocal) {
        dot.isVisible = false;
        continue;
      }
      let dx = player.x - selfX;
      let dz = player.z - selfZ;
      // 转到本机朝向坐标系：机头 = 屏幕上方，右翼 = 屏幕右侧
      const forward = dx * sin + dz * cos;
      const right = dx * cos - dz * sin;
      dx = clampTo(forward / this.radarRangeMeters, -1, 1);
      dz = clampTo(right / this.radarRangeMeters, -1, 1);
      dot.isVisible = true;
      dot.background = player.color;
      dot.left = `${50 + dz * 44}%`;
      dot.top = `${50 - dx * 44}%`;
    }
  }

  /** 目标锁定框与前置量环的屏幕定位。 */
  private updateTargets(hud: HudState, target: TargetHint | null): void {
    const visible = Boolean(target && target.onScreen && hud.alive && !hud.parked);
    this.targetBox.isVisible = visible;
    this.leadRing.isVisible = visible;
    this.targetText.isVisible = visible;
    this.leadText.isVisible = visible;
    if (!visible || !target) return;
    // 左/上对齐：用 left/top（像素）定位，减去控件自身尺寸的一半使其中心对准目标
    this.targetBox.left = `${Math.round(target.screenX - 23)}px`;
    this.targetBox.top = `${Math.round(target.screenY - 23)}px`;
    this.leadRing.left = `${Math.round(target.leadX - 11)}px`;
    this.leadRing.top = `${Math.round(target.leadY - 11)}px`;
    this.targetText.text = `${Math.round(target.distance)} m`;
    this.targetText.left = `${Math.round(target.screenX + 28)}px`;
    this.targetText.top = `${Math.round(target.screenY - 26)}px`;
    this.leadText.left = `${Math.round(target.leadX + 16)}px`;
    this.leadText.top = `${Math.round(target.leadY + 8)}px`;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

function clampTo(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

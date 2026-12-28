import { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';
import { Control } from '@babylonjs/gui/2D/controls/control';
import { Ellipse } from '@babylonjs/gui/2D/controls/ellipse';
import { Rectangle } from '@babylonjs/gui/2D/controls/rectangle';
import { StackPanel } from '@babylonjs/gui/2D/controls/stackPanel';
import { TextBlock } from '@babylonjs/gui/2D/controls/textBlock';
import type { Scene } from '@babylonjs/core/scene';
import type { HudState } from '../render/BabylonGame';

export interface RadarDot {
  x: number;
  z: number;
  color: string;
  alive: boolean;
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
  private lastFeed = '';

  constructor(scene: Scene) {
    this.texture = AdvancedDynamicTexture.CreateFullscreenUI('game-hud', true, scene);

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
    for (let i = 0; i < 4; i++) {
      const dot = new Ellipse('radar-dot-' + i);
      dot.width = '9px';
      dot.height = '9px';
      dot.thickness = 0;
      dot.isVisible = false;
      radar.addControl(dot);
      this.radarDots.push(dot);
    }

    this.hintText = this.makeText('hint', 'W 起飞/油门 · 鼠标转向/俯仰 · Q/E 滚转 · 左键开火', '14px', '#eaf8f2');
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

  update(hud: HudState, radar: RadarDot[], feed: string[]): void {
    const seconds = Math.max(0, hud.timeLeft);
    this.timerText.text = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    this.hpText.text = `${hud.hp} / ${hud.maxHp}`;
    this.hpFill.width = `${Math.max(0, Math.min(100, hud.hp / Math.max(1, hud.maxHp) * 100))}%`;
    this.hpFill.background = hud.hp > hud.maxHp * 0.35 ? '#34d399' : '#fb7185';
    this.speedText.text = `${hud.speed} km/h`;
    this.altText.text = `${hud.altitude} m`;
    this.scoreText.text = `${hud.score} 分`;

    if (hud.parked) {
      this.hintText.text = '按 W 从课桌起飞 · 爬升穿过东墙开窗飞向操场';
    } else if (!hud.alive) {
      this.hintText.text = `被击坠，${hud.respawnIn.toFixed(1)} 秒后在课桌复活`;
    } else {
      this.hintText.text = 'W/S 油门 · 鼠标转向/俯仰 · Q/E 滚转 · 左键开火';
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

    for (let i = 0; i < this.radarDots.length; i++) {
      const dot = this.radarDots[i];
      const player = radar[i];
      if (!player || !player.alive) {
        dot.isVisible = false;
        continue;
      }
      dot.isVisible = true;
      dot.background = player.color;
      dot.left = `${(player.x / 94) * 52}%`;
      dot.top = `${(player.z / 93) * 52}%`;
    }
  }

  dispose(): void {
    this.texture.dispose();
  }
}

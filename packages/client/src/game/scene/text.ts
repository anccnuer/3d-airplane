import * as THREE from 'three';

export interface TextTextureOptions {
  color: string;
  width?: number;
  height?: number;
  fontSize?: number;
  outlineColor?: string;
  /** 可选底板颜色，用于校名石、门牌、路牌。 */
  background?: string;
  backgroundRadius?: number;
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

/** 生成透明（或带底板）文字贴图，供黑板标语、楼名、校名石、门牌共用。 */
export function createTextTexture(text: string, options: TextTextureOptions): THREE.CanvasTexture {
  const width = options.width ?? 512;
  const height = options.height ?? 80;
  const fontSize = options.fontSize ?? 48;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');

  if (context) {
    if (options.background) {
      context.fillStyle = options.background;
      roundedRect(
        context,
        2,
        2,
        width - 4,
        height - 4,
        options.backgroundRadius ?? Math.min(width, height) * 0.14
      );
      context.fill();
    }

    context.font = `bold ${Math.round(fontSize / 2)}px sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    const outline = options.outlineColor ?? 'rgba(255,255,255,0.85)';
    context.lineWidth = Math.max(3, fontSize * 0.07);
    context.strokeStyle = outline;
    context.strokeText(text, width / 2, height / 2);
    context.fillStyle = options.color;
    context.fillText(text, width / 2, height / 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

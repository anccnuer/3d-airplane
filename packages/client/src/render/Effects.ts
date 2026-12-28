import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { BulletState, GameEvent, Vec3 } from '@classroom-arena/shared';
import type { Assets } from './Assets';

interface BulletView {
  mesh: AbstractMesh;
  id: number | null;
}

interface Particle {
  mesh: AbstractMesh;
  velocity: Vec3;
  life: number;
  maxLife: number;
  size: number;
}

const BULLET_CAPACITY = 96;
const PARTICLE_CAPACITY = 96;
const FORWARD = Vector3.Forward();

/** 子弹与火花粒子池，网格均来自 Blender 导出的 effects.glb。 */
export class Effects {
  private readonly bullets: BulletView[] = [];
  private readonly bulletSlots = new Map<number, number>();
  private readonly particles: Particle[] = [];
  private readonly scratch = new Vector3();
  private readonly quat = new Quaternion();
  private lastEventId = 0;

  constructor(assets: Assets) {
    for (let i = 0; i < BULLET_CAPACITY; i++) {
      const mesh = assets.createEffectMesh('Fx_Bullet');
      if (!mesh) continue;
      this.bullets.push({ mesh, id: null });
    }
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      const mesh = assets.createEffectMesh('Fx_Spark');
      if (!mesh) continue;
      mesh.material = mesh.material?.clone('Fx_Spark_' + i) ?? mesh.material;
      this.particles.push({ mesh, velocity: [0, 0, 0], life: 0, maxLife: 1, size: 1 });
    }
  }

  syncBullets(bullets: BulletState[]): void {
    const seen = new Set<number>();
    for (const bullet of bullets) {
      let slot = this.bulletSlots.get(bullet.id);
      if (slot === undefined) {
        slot = this.bullets.findIndex((view) => view.id === null);
        if (slot < 0) break;
        this.bulletSlots.set(bullet.id, slot);
        this.bullets[slot].id = bullet.id;
      }
      seen.add(bullet.id);
      const view = this.bullets[slot];
      view.mesh.setEnabled(true);
      view.mesh.position.set(...bullet.position);
      this.scratch.set(...bullet.direction).normalize();
      Quaternion.FromUnitVectorsToRef(FORWARD, this.scratch, this.quat);
      view.mesh.rotationQuaternion = this.quat.clone();
    }
    for (const [id, slot] of this.bulletSlots) {
      if (seen.has(id)) continue;
      this.bullets[slot].id = null;
      this.bullets[slot].mesh.setEnabled(false);
      this.bulletSlots.delete(id);
    }
  }

  handleEvents(events: GameEvent[]): void {
    for (const event of events) {
      if (event.id <= this.lastEventId || !event.position) continue;
      this.lastEventId = event.id;
      if (event.type === 'hit') this.spawnBurst(event.position, 5, '#67e8f9', 0.8);
      if (event.type === 'collision') this.spawnBurst(event.position, 6, '#fbbf24', 0.9);
      if (event.type === 'kill') this.spawnBurst(event.position, 18, '#fb923c', 1.8);
      if (event.type === 'respawn') this.spawnBurst(event.position, 10, '#34d399', 1.2);
    }
  }

  private spawnBurst(position: Vec3, count: number, color: string, size: number): void {
    const rgb = Color3.FromHexString(color);
    let spawned = 0;
    for (const particle of this.particles) {
      if (particle.life > 0) continue;
      const angle = Math.random() * Math.PI * 2;
      const elevation = (Math.random() - 0.35) * 1.4;
      const speed = 2 + Math.random() * 5;
      particle.life = 0.45 + Math.random() * 0.45;
      particle.maxLife = particle.life;
      particle.size = size * (0.55 + Math.random() * 0.65);
      particle.velocity = [
        Math.cos(angle) * Math.cos(elevation) * speed,
        Math.sin(elevation) * speed,
        Math.sin(angle) * Math.cos(elevation) * speed
      ];
      particle.mesh.position.set(...position);
      particle.mesh.scaling.setAll(particle.size);
      if (particle.mesh.material && 'diffuseColor' in particle.mesh.material) {
        (particle.mesh.material as { diffuseColor: Color3 }).diffuseColor = rgb;
      }
      particle.mesh.setEnabled(true);
      spawned++;
      if (spawned >= count) break;
    }
  }

  update(dt: number): void {
    for (const particle of this.particles) {
      if (particle.life <= 0) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.mesh.setEnabled(false);
        continue;
      }
      particle.mesh.position.x += particle.velocity[0] * dt;
      particle.mesh.position.y += particle.velocity[1] * dt;
      particle.mesh.position.z += particle.velocity[2] * dt;
      particle.velocity[1] -= 4.5 * dt;
      particle.mesh.scaling.setAll(particle.size * (0.5 + 0.5 * particle.life / particle.maxLife));
    }
  }

  dispose(): void {
    for (const view of this.bullets) view.mesh.dispose();
    for (const particle of this.particles) particle.mesh.dispose();
    this.bullets.length = 0;
    this.particles.length = 0;
    this.bulletSlots.clear();
  }
}

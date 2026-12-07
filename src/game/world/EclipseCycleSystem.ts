import * as THREE from 'three';
import { clampNumber, smoothstep, terrainHeightAt } from '../math';
import type { ProceduralTextureSet } from '../engine/TextureFactory';

export type EclipsePhaseId = 'dusk' | 'eclipse_total' | 'dawn';

export interface EclipseSnapshot {
  cycleTime: number;
  phase: EclipsePhaseId;
  phaseLabel: string;
  intensity: number; // 0 = dusk, 1 = peak total eclipse
  isTotalEclipse: boolean;
  aggressionMultiplier: number;
}

export const ECLIPSE_CYCLE_DURATION = 95; // seconds per full continuous cycle

export function evaluateEclipsePhase(cycleTime: number): EclipseSnapshot {
  const t = ((cycleTime % ECLIPSE_CYCLE_DURATION) + ECLIPSE_CYCLE_DURATION) % ECLIPSE_CYCLE_DURATION;
  if (t < 50) {
    const ramp = t > 40 ? smoothstep(40, 50, t) * 0.35 : 0;
    return {
      cycleTime: t,
      phase: 'dusk',
      phaseLabel: 'Crepúsculo Lunar',
      intensity: ramp,
      isTotalEclipse: false,
      aggressionMultiplier: 1.0,
    };
  }
  if (t < 78) {
    const enter = smoothstep(50, 55, t);
    const exit = 1 - smoothstep(73, 78, t);
    const intensity = clampNumber(0.35 + Math.min(enter, exit) * 0.65, 0.35, 1.0);
    return {
      cycleTime: t,
      phase: 'eclipse_total',
      phaseLabel: 'Eclipse Total',
      intensity,
      isTotalEclipse: true,
      aggressionMultiplier: 1.24,
    };
  }
  const fade = 1 - smoothstep(78, 92, t);
  return {
    cycleTime: t,
    phase: 'dawn',
    phaseLabel: 'Alvorada Pálida',
    intensity: fade * 0.35,
    isTotalEclipse: false,
    aggressionMultiplier: 1.0,
  };
}

/**
 * Unique spirit guardian enemy ("Espectro do Eclipse") that manifests on the Western Moorland
 * during Total Eclipse until defeated once (non-duplicating).
 */
export class EclipseSpecter {
  readonly group = new THREE.Group();
  readonly homeX = -14.0;
  readonly homeZ = 8.0;
  x = -14.0;
  z = 8.0;
  yaw = Math.PI * 0.5;
  hp = 155;
  maxHp = 155;
  readonly radius = 0.9;
  defeated = false;
  activeInWorld = false;

  private actionState: 'idle' | 'chase' | 'windup' | 'strike' | 'cooldown' = 'idle';
  private timer = 0;
  private hasStruckThisSwing = false;
  private hitFlashTimer = 0;

  private readonly bodyMesh: THREE.Mesh;
  private readonly haloRing: THREE.Mesh;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly haloMat: THREE.MeshBasicMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'EspectroDoEclipse';

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x261224,
      emissive: 0xc82b2b,
      emissiveIntensity: 1.35,
      map: textures.barkAlbedo,
      roughness: 0.45,
      metalness: 0.35,
    });
    this.haloMat = new THREE.MeshBasicMaterial({
      color: 0xff5438,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const torsoGeo = new THREE.ConeGeometry(0.62, 2.35, 7);
    const headGeo = new THREE.OctahedronGeometry(0.32, 0);
    const haloGeo = new THREE.TorusGeometry(0.68, 0.06, 8, 24);
    this.geometries.push(torsoGeo, headGeo, haloGeo);
    this.materials.push(this.bodyMat, this.haloMat);

    this.bodyMesh = new THREE.Mesh(torsoGeo, this.bodyMat);
    this.bodyMesh.position.y = 1.35;
    this.bodyMesh.castShadow = true;

    const head = new THREE.Mesh(headGeo, this.bodyMat);
    head.position.y = 2.55;

    this.haloRing = new THREE.Mesh(haloGeo, this.haloMat);
    this.haloRing.position.set(0, 2.45, -0.15);

    this.group.add(this.bodyMesh, head, this.haloRing);
    this.group.visible = false;
  }

  resetEncounter(alreadyDefeated: boolean): void {
    this.defeated = alreadyDefeated;
    this.x = this.homeX;
    this.z = this.homeZ;
    this.hp = this.maxHp;
    this.actionState = 'idle';
    this.timer = 0;
    this.hasStruckThisSwing = false;
    this.hitFlashTimer = 0;
    this.activeInWorld = false;
    this.group.visible = false;
  }

  takeDamage(amount: number): { applied: boolean; killed: boolean } {
    if (!this.activeInWorld || this.defeated) {
      return { applied: false, killed: false };
    }
    this.hp = clampNumber(this.hp - amount, 0, this.maxHp);
    this.hitFlashTimer = 0.14;
    if (this.hp <= 0) {
      this.defeated = true;
      this.activeInWorld = false;
      this.group.visible = false;
      return { applied: true, killed: true };
    }
    return { applied: true, killed: false };
  }

  update(
    dt: number,
    elapsedTime: number,
    isTotalEclipse: boolean,
    playerX: number,
    playerZ: number,
    playerDead: boolean,
  ): { attackImpactDamage: number } {
    if (this.defeated || !isTotalEclipse) {
      this.activeInWorld = false;
      this.group.visible = false;
      return { attackImpactDamage: 0 };
    }

    this.activeInWorld = true;
    this.group.visible = true;

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.bodyMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xffc878 : 0xc82b2b);
      this.bodyMat.emissiveIntensity = this.hitFlashTimer > 0 ? 2.6 : 1.35;
    }

    const dx = playerX - this.x;
    const dz = playerZ - this.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = Math.atan2(dx, dz);
    let impactDamage = 0;

    if (playerDead || dist > 18) {
      this.actionState = 'idle';
      this.timer = 0;
    } else if (this.actionState === 'idle') {
      if (dist <= 13.5) {
        this.actionState = 'chase';
      }
    } else if (this.actionState === 'chase') {
      this.yaw = targetYaw;
      if (dist <= 2.65) {
        this.actionState = 'windup';
        this.timer = 0;
        this.hasStruckThisSwing = false;
      } else {
        const move = Math.min(dist, 3.65 * dt);
        this.x += (dx / dist) * move;
        this.z += (dz / dist) * move;
      }
    } else if (this.actionState === 'windup') {
      this.yaw = targetYaw;
      this.timer += dt;
      if (this.timer >= 0.62) {
        this.actionState = 'strike';
        this.timer = 0;
      }
    } else if (this.actionState === 'strike') {
      this.timer += dt;
      if (!this.hasStruckThisSwing && this.timer >= 0.14) {
        this.hasStruckThisSwing = true;
        if (dist <= 3.1) {
          impactDamage = 26;
        }
      }
      if (this.timer >= 0.34) {
        this.actionState = 'cooldown';
        this.timer = 0;
      }
    } else if (this.actionState === 'cooldown') {
      this.timer += dt;
      if (this.timer >= 0.88) {
        this.actionState = 'chase';
        this.timer = 0;
      }
    }

    const groundY = terrainHeightAt(this.x, this.z);
    const hover = Math.sin(elapsedTime * 3.4) * 0.16;
    this.group.position.set(this.x, groundY + hover, this.z);
    this.group.rotation.y = this.yaw;
    this.haloRing.rotation.z = elapsedTime * 2.2;
    this.haloRing.scale.setScalar(
      this.actionState === 'windup' ? 1.32 : this.actionState === 'strike' ? 1.55 : 1.0,
    );

    return { attackImpactDamage: impactDamage };
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

import * as THREE from 'three';
import { clampNumber, smoothstep, terrainHeightAt } from '../math';
import type { ProceduralTextureSet } from '../engine/TextureFactory';
import {
  getSpecterSpriteTexture,
  orientBillboardY,
  resolveBillboardDirection,
} from '../engine/PixelSpriteFactory';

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

  private readonly spriteMesh: THREE.Mesh;
  private readonly spriteMat: THREE.MeshStandardMaterial;
  private animFrame: 0 | 1 = 0;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(_textures: ProceduralTextureSet) {
    this.group.name = 'EspectroDoEclipse';

    this.spriteMat = new THREE.MeshStandardMaterial({
      map: getSpecterSpriteTexture('front', 'idle', 0),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      emissive: 0x5c1118,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      metalness: 0.15,
    });

    const spriteGeo = new THREE.PlaneGeometry(2.55, 2.55);
    this.geometries.push(spriteGeo);
    this.materials.push(this.spriteMat);

    this.spriteMesh = new THREE.Mesh(spriteGeo, this.spriteMat);
    this.spriteMesh.position.y = 1.45;

    this.group.add(this.spriteMesh);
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
      this.spriteMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xffc878 : 0x5c1118);
      this.spriteMat.emissiveIntensity = this.hitFlashTimer > 0 ? 1.8 : 0.45;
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
    this.animFrame = Math.floor(elapsedTime * 3.2) % 2 === 0 ? 0 : 1;
    const scaleBoost =
      this.actionState === 'windup' ? 1.12 : this.actionState === 'strike' ? 1.22 : 1.0;
    this.spriteMesh.scale.set(
      (this.spriteMesh.scale.x < 0 ? -1 : 1) * scaleBoost,
      scaleBoost,
      1,
    );

    return { attackImpactDamage: impactDamage };
  }

  updateBillboard(cameraPos: THREE.Vector3): void {
    if (!this.group.visible) return;
    const { dir, flipX } = resolveBillboardDirection(
      this.yaw,
      this.x,
      this.z,
      cameraPos.x,
      cameraPos.z,
    );
    const tex = getSpecterSpriteTexture(dir, this.actionState, this.animFrame);
    if (this.spriteMat.map !== tex) {
      this.spriteMat.map = tex;
      this.spriteMat.needsUpdate = true;
    }
    const s = Math.abs(this.spriteMesh.scale.y);
    orientBillboardY(this.spriteMesh, cameraPos, flipX, s);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

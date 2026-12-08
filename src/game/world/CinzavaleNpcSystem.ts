import * as THREE from 'three';
import { dampAngle, terrainHeightAt } from '../math';
import {
  getCitizenSpriteTexture,
  orientBillboardY,
  resolveBillboardDirection,
} from '../engine/PixelSpriteFactory';

export type CitizenRole =
  | 'guard_patrol'
  | 'guard_gate'
  | 'blacksmith'
  | 'merchant'
  | 'innkeeper'
  | 'patron'
  | 'instructor'
  | 'citizen'
  | 'worker';

interface CitizenInstance {
  id: string;
  role: CitizenRole;
  group: THREE.Group;
  spriteMesh: THREE.Mesh;
  spriteMat: THREE.MeshStandardMaterial;
  animFrame: 0 | 1;
  homeX: number;
  homeZ: number;
  patrolRadius: number;
  patrolSpeed: number;
  phase: number;
  baseYaw: number;
  curX: number;
  curZ: number;
  seated: boolean;
}

export class CinzavaleNpcSystem {
  readonly group = new THREE.Group();
  readonly citizens: CitizenInstance[] = [];

  private readonly spriteGeo = new THREE.PlaneGeometry(1.9, 1.9);
  private readonly shadowGeo = new THREE.CircleGeometry(0.42, 10);
  private readonly shadowMat = new THREE.MeshBasicMaterial({
    color: 0x05060a,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  constructor() {
    this.spawnAllCitizens();
  }

  private spawnCitizen(
    id: string,
    role: CitizenRole,
    x: number,
    z: number,
    patrolRadius: number,
    patrolSpeed: number,
    baseYaw = 0,
    seated = false,
  ): void {
    const g = new THREE.Group();
    const y = terrainHeightAt(x, z);
    g.position.set(x, y, z);
    g.rotation.y = baseYaw;

    const spriteMat = new THREE.MeshStandardMaterial({
      map: getCitizenSpriteTexture(role, 'front', 0, seated),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.06,
    });
    const spriteMesh = new THREE.Mesh(this.spriteGeo, spriteMat);
    spriteMesh.position.y = seated ? 0.78 : 0.94;

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;

    g.add(shadow, spriteMesh);

    this.group.add(g);
    this.citizens.push({
      id,
      role,
      group: g,
      spriteMesh,
      spriteMat,
      animFrame: 0,
      homeX: x,
      homeZ: z,
      patrolRadius,
      patrolSpeed,
      phase: this.citizens.length * 1.17,
      baseYaw,
      curX: x,
      curZ: z,
      seated,
    });
  }

  private spawnAllCitizens(): void {
    // 1. Gatehouse & Wall Guards (4)
    this.spawnCitizen('guard-gate-l', 'guard_gate', -3.6, 48.2, 0, 0, Math.PI);
    this.spawnCitizen('guard-gate-r', 'guard_gate', 3.6, 48.2, 0, 0, Math.PI);
    this.spawnCitizen('guard-patrol-west', 'guard_patrol', -26, 66, 9.5, 1.35, 0);
    this.spawnCitizen('guard-patrol-south', 'guard_patrol', 4, 114, 8.5, 1.3, 0);

    // 2. Blacksmith inside Forja Real
    this.spawnCitizen('npc-thorin', 'blacksmith', -30.8, 95.5, 0, 0, Math.PI * 0.5);

    // 3. 5 Market Merchants
    this.spawnCitizen('merch-armeiro', 'merchant', 26, 87.2, 0, 0, -Math.PI * 0.5);
    this.spawnCitizen('merch-armaduras', 'merchant', 26, 99.2, 0, 0, -Math.PI * 0.5);
    this.spawnCitizen('merch-alquimista', 'merchant', 26, 111.2, 0, 0, -Math.PI * 0.5);
    this.spawnCitizen('merch-materiais', 'merchant', 42, 92.2, 0, 0, -Math.PI * 0.5);
    this.spawnCitizen('merch-reliquias', 'merchant', 42, 107.2, 0, 0, -Math.PI * 0.5);

    // 4. Tavern Innkeeper + 3 Seated Patrons
    this.spawnCitizen('npc-innkeeper', 'innkeeper', -20.2, 136.2, 0, 0, Math.PI);
    this.spawnCitizen('patron-1', 'patron', -15.8, 132.2, 0, 0, 0, true);
    this.spawnCitizen('patron-2', 'patron', -15.8, 135.8, 0, 0, Math.PI, true);
    this.spawnCitizen('patron-3', 'patron', -14.2, 133.5, 0, 0, -Math.PI * 0.5, true);

    // 5. Barracks Instructor
    this.spawnCitizen('npc-vaelen', 'instructor', 18.5, 66.0, 0, 0, Math.PI * 0.5);

    // 6. Workers & Citizens strolling districts (7)
    this.spawnCitizen('worker-warehouse', 'worker', -29, 68, 3.2, 1.0, 0);
    this.spawnCitizen('worker-smithy', 'worker', -22, 95, 2.6, 0.9, Math.PI * 0.5);
    this.spawnCitizen('cit-plaza-1', 'citizen', -6.5, 97, 4.2, 1.05, 0.6);
    this.spawnCitizen('cit-plaza-2', 'citizen', 7.2, 104, 4.0, 1.1, -1.2);
    this.spawnCitizen('cit-market-1', 'citizen', 18.5, 95, 5.0, 1.15, 0);
    this.spawnCitizen('cit-res-1', 'citizen', -30, 124, 5.5, 1.05, 1.5);
    this.spawnCitizen('cit-res-2', 'citizen', 16, 124, 4.5, 1.1, -0.8);
  }

  update(
    dt: number,
    elapsedTime: number,
    playerX: number,
    playerZ: number,
    lookNorthInAlarm = false,
  ): void {
    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      const distSq = (c.curX - playerX) * (c.curX - playerX) + (c.curZ - playerZ) * (c.curZ - playerZ);
      if (distSq > 72 * 72) {
        c.group.visible = false;
        continue;
      }
      c.group.visible = true;

      if (c.role === 'blacksmith') {
        c.animFrame = Math.sin(elapsedTime * 5.2 + c.phase) > 0.1 ? 1 : 0;
      } else if (c.patrolRadius > 0.2 && !lookNorthInAlarm) {
        const ang = elapsedTime * (c.patrolSpeed / Math.max(2, c.patrolRadius)) + c.phase;
        const targetX = c.homeX + Math.cos(ang) * c.patrolRadius;
        const targetZ = c.homeZ + Math.sin(ang) * (c.patrolRadius * 0.45);
        const vx = targetX - c.curX;
        const vz = targetZ - c.curZ;
        c.curX = targetX;
        c.curZ = targetZ;
        c.group.position.set(c.curX, terrainHeightAt(c.curX, c.curZ), c.curZ);
        if (Math.hypot(vx, vz) > 0.001) {
          c.group.rotation.y = dampAngle(c.group.rotation.y, Math.atan2(vx, vz), 8, dt);
        }
        c.animFrame = Math.floor((elapsedTime * 3.8 + c.phase) % 2) === 0 ? 0 : 1;
      } else {
        c.animFrame = Math.floor((elapsedTime * 1.4 + c.phase) % 2) === 0 ? 0 : 1;
        if (lookNorthInAlarm) {
          c.group.rotation.y = dampAngle(c.group.rotation.y, Math.PI, 4, dt);
        }
      }
    }
  }

  updateBillboards(cameraPos: THREE.Vector3): void {
    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      if (!c.group.visible) continue;
      const { dir, flipX } = resolveBillboardDirection(
        c.group.rotation.y,
        c.curX,
        c.curZ,
        cameraPos.x,
        cameraPos.z,
      );
      const tex = getCitizenSpriteTexture(c.role, dir, c.animFrame, c.seated);
      if (c.spriteMat.map !== tex) {
        c.spriteMat.map = tex;
        c.spriteMat.needsUpdate = true;
      }
      orientBillboardY(c.spriteMesh, cameraPos, flipX, 1);
    }
  }
}

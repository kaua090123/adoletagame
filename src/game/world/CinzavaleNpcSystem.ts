import * as THREE from 'three';
import { clampNumber, dampAngle, terrainHeightAt } from '../math';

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
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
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

  private readonly bodyGeo = new THREE.BoxGeometry(0.46, 0.74, 0.28);
  private readonly headGeo = new THREE.BoxGeometry(0.32, 0.34, 0.32);
  private readonly limbGeo = new THREE.BoxGeometry(0.15, 0.56, 0.16);
  private readonly helmetGeo = new THREE.ConeGeometry(0.24, 0.28, 6);
  private readonly skinMat = new THREE.MeshStandardMaterial({ color: 0xb5957b, roughness: 0.75 });
  private readonly steelMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.45, metalness: 0.7 });

  private readonly roleMats: Record<CitizenRole, THREE.MeshStandardMaterial> = {
    guard_patrol: new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.6, metalness: 0.45 }),
    guard_gate: new THREE.MeshStandardMaterial({ color: 0x4b5361, roughness: 0.55, metalness: 0.55 }),
    blacksmith: new THREE.MeshStandardMaterial({ color: 0x45281c, roughness: 0.85 }),
    merchant: new THREE.MeshStandardMaterial({ color: 0x5b3b28, roughness: 0.85 }),
    innkeeper: new THREE.MeshStandardMaterial({ color: 0x5e282d, roughness: 0.85 }),
    patron: new THREE.MeshStandardMaterial({ color: 0x353c46, roughness: 0.88 }),
    instructor: new THREE.MeshStandardMaterial({ color: 0x622626, roughness: 0.65, metalness: 0.35 }),
    citizen: new THREE.MeshStandardMaterial({ color: 0x414842, roughness: 0.9 }),
    worker: new THREE.MeshStandardMaterial({ color: 0x4d4332, roughness: 0.88 }),
  };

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

    const torso = new THREE.Mesh(this.bodyGeo, this.roleMats[role]);
    torso.position.y = seated ? 0.78 : 1.02;
    torso.castShadow = true;

    const head = new THREE.Mesh(this.headGeo, this.skinMat);
    head.position.y = seated ? 1.35 : 1.59;
    head.castShadow = true;

    const leftArm = new THREE.Mesh(this.limbGeo, this.roleMats[role]);
    leftArm.position.set(-0.32, seated ? 0.8 : 1.02, 0);
    const rightArm = new THREE.Mesh(this.limbGeo, this.roleMats[role]);
    rightArm.position.set(0.32, seated ? 0.8 : 1.02, 0);

    const leftLeg = new THREE.Mesh(this.limbGeo, this.roleMats[role]);
    leftLeg.position.set(-0.12, seated ? 0.42 : 0.36, seated ? 0.22 : 0);
    if (seated) leftLeg.rotation.x = -Math.PI * 0.45;
    const rightLeg = new THREE.Mesh(this.limbGeo, this.roleMats[role]);
    rightLeg.position.set(0.12, seated ? 0.42 : 0.36, seated ? 0.22 : 0);
    if (seated) rightLeg.rotation.x = -Math.PI * 0.45;

    g.add(torso, head, leftArm, rightArm, leftLeg, rightLeg);

    if (role === 'guard_patrol' || role === 'guard_gate' || role === 'instructor') {
      const helm = new THREE.Mesh(this.helmetGeo, this.steelMat);
      helm.position.y = seated ? 1.58 : 1.82;
      const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 6), this.steelMat);
      spear.position.set(0.36, 1.15, 0.14);
      g.add(helm, spear);
    } else if (role === 'blacksmith') {
      const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.22), this.steelMat);
      hammer.position.set(0.36, 0.72, 0.25);
      g.add(hammer);
    }

    this.group.add(g);
    this.citizens.push({
      id,
      role,
      group: g,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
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
      // Distance culling beyond 68m for crisp city framerate
      if (distSq > 68 * 68) {
        c.group.visible = false;
        continue;
      }
      c.group.visible = true;

      if (c.role === 'blacksmith') {
        // Rhythmic hammering over the anvil
        const strike = Math.max(0, Math.sin(elapsedTime * 5.2 + c.phase));
        c.rightArm.rotation.x = -0.35 - strike * 1.15;
        c.leftArm.rotation.x = -0.25;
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
        const stride = Math.sin(elapsedTime * 5.6 + c.phase) * 0.42;
        c.leftLeg.rotation.x = stride;
        c.rightLeg.rotation.x = -stride;
        c.leftArm.rotation.x = -stride * 0.7;
        c.rightArm.rotation.x = stride * 0.7;
      } else {
        const idleSway = Math.sin(elapsedTime * 1.6 + c.phase) * 0.05;
        c.leftArm.rotation.x = idleSway;
        c.rightArm.rotation.x = -idleSway;
        if (lookNorthInAlarm) {
          c.group.rotation.y = dampAngle(c.group.rotation.y, Math.PI, 4, dt);
        } else {
          c.group.rotation.y = clampNumber(c.group.rotation.y, -Math.PI * 2, Math.PI * 2);
        }
      }
    }
  }
}

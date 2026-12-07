import * as THREE from 'three';
import type { ProceduralTextureSet } from '../engine/TextureFactory';
import type { RitualSystem } from '../combat/RitualSystem';
import { clampNumber, lerpNumber, smoothstep, terrainHeightAt } from '../math';

interface SentinelMeshRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  stoneMat: THREE.MeshStandardMaterial;
  telegraphRing: THREE.Mesh;
}

interface SoulMeshRig {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
}

/**
 * Renders the 3 small Stone Sentinels guarding the ritual approach,
 * the collectible Nature Soul pickups, and the Ancient Ritual Altar basin.
 */
export class StoneGuardianRenderer {
  readonly group = new THREE.Group();

  private readonly sentinelRigs: SentinelMeshRig[] = [];
  private readonly soulRigs: SoulMeshRig[] = [];
  private readonly altarGroup = new THREE.Group();
  private readonly altarSoulOrbs: THREE.Mesh[] = [];
  private readonly altarCircleRing: THREE.Mesh;
  private readonly altarBeamMesh: THREE.Mesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'StoneSentinelsAndRitualAltar';

    const altarStoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.08,
    });

    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x2a3f28,
      roughness: 0.94,
      metalness: 0.02,
    });

    const soulMat = new THREE.MeshStandardMaterial({
      color: 0xa2f5b4,
      emissive: 0x3ecb70,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.1,
    });

    const altarRingMat = new THREE.MeshBasicMaterial({
      color: 0x45c874,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x62f295,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.materials.push(altarStoneMat, mossMat, soulMat, altarRingMat, beamMat);

    // 1. Ancient Ritual Altar at (0, -15.8)
    const pedestalGeo = new THREE.CylinderGeometry(0.68, 0.94, 1.05, 8);
    const basinGeo = new THREE.CylinderGeometry(0.86, 0.62, 0.28, 8);
    const rootWrapGeo = new THREE.TorusGeometry(0.72, 0.1, 7, 16);
    const orbGeo = new THREE.OctahedronGeometry(0.16, 1);
    const ringGeo = new THREE.RingGeometry(1.15, 1.48, 32);
    const beamGeo = new THREE.CylinderGeometry(0.28, 0.82, 9.5, 16, 1, true);
    this.geometries.push(pedestalGeo, basinGeo, rootWrapGeo, orbGeo, ringGeo, beamGeo);

    const altarY = terrainHeightAt(0, -15.8);
    this.altarGroup.position.set(0, altarY, -15.8);

    const pedestal = new THREE.Mesh(pedestalGeo, altarStoneMat);
    pedestal.position.y = 0.52;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;

    const basin = new THREE.Mesh(basinGeo, altarStoneMat);
    basin.position.y = 1.08;
    basin.castShadow = true;

    const rootWrap = new THREE.Mesh(rootWrapGeo, mossMat);
    rootWrap.rotation.x = Math.PI / 2;
    rootWrap.position.y = 0.25;

    this.altarCircleRing = new THREE.Mesh(ringGeo, altarRingMat);
    this.altarCircleRing.rotation.x = -Math.PI / 2;
    this.altarCircleRing.position.y = 0.04;

    this.altarBeamMesh = new THREE.Mesh(beamGeo, beamMat);
    this.altarBeamMesh.position.y = 5.4;
    this.altarBeamMesh.visible = false;

    this.altarGroup.add(pedestal, basin, rootWrap, this.altarCircleRing, this.altarBeamMesh);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const orb = new THREE.Mesh(orbGeo, soulMat);
      orb.position.set(Math.cos(a) * 0.42, 1.42, Math.sin(a) * 0.42);
      orb.visible = false;
      this.altarGroup.add(orb);
      this.altarSoulOrbs.push(orb);
    }

    this.group.add(this.altarGroup);

    // 2. Three Small Stone Sentinel Rigs
    const torsoGeo = new THREE.DodecahedronGeometry(0.46, 0);
    const headGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const armGeo = new THREE.BoxGeometry(0.2, 0.72, 0.22);
    const legGeo = new THREE.BoxGeometry(0.2, 0.42, 0.22);
    const coreGeo = new THREE.OctahedronGeometry(0.17, 0);
    const tRingGeo = new THREE.RingGeometry(1.1, 1.55, 24);
    this.geometries.push(torsoGeo, headGeo, armGeo, legGeo, coreGeo, tRingGeo);

    for (let i = 0; i < 3; i++) {
      const stoneMat = altarStoneMat.clone();
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x92f0a8,
        emissive: 0x3ec96e,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe66a2e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.materials.push(stoneMat, coreMat, ringMat);

      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      const leftLeg = new THREE.Mesh(legGeo, stoneMat);
      leftLeg.position.set(-0.22, 0.22, 0);
      leftLeg.castShadow = true;

      const rightLeg = new THREE.Mesh(legGeo, stoneMat);
      rightLeg.position.set(0.22, 0.22, 0);
      rightLeg.castShadow = true;

      const torso = new THREE.Mesh(torsoGeo, stoneMat);
      torso.position.y = 0.78;
      torso.scale.set(1.05, 1.15, 0.85);
      torso.castShadow = true;

      const mossCap = new THREE.Mesh(headGeo, mossMat);
      mossCap.position.set(-0.18, 1.16, -0.05);
      mossCap.scale.set(1.2, 0.55, 1.1);

      const head = new THREE.Mesh(headGeo, stoneMat);
      head.position.set(0, 1.28, 0.08);
      head.castShadow = true;

      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(0, 0.86, 0.34);

      const leftArmPivot = new THREE.Group();
      leftArmPivot.position.set(-0.52, 0.96, 0);
      const lArm = new THREE.Mesh(armGeo, stoneMat);
      lArm.position.y = -0.32;
      lArm.castShadow = true;
      leftArmPivot.add(lArm);

      const rightArmPivot = new THREE.Group();
      rightArmPivot.position.set(0.52, 0.96, 0);
      const rArm = new THREE.Mesh(armGeo, stoneMat);
      rArm.position.y = -0.32;
      rArm.castShadow = true;
      rightArmPivot.add(rArm);

      const telegraphRing = new THREE.Mesh(tRingGeo, ringMat);
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.set(0, 0.05, 1.35);
      telegraphRing.visible = false;

      bodyPivot.add(leftLeg, rightLeg, torso, mossCap, head, core, leftArmPivot, rightArmPivot);
      root.add(telegraphRing);
      this.group.add(root);

      this.sentinelRigs.push({
        root,
        bodyPivot,
        leftArmPivot,
        rightArmPivot,
        coreMat,
        stoneMat,
        telegraphRing,
      });
    }

    // 3. Nature Soul Pickup Pool (max 3)
    const haloGeo = new THREE.RingGeometry(0.24, 0.34, 20);
    this.geometries.push(haloGeo);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.visible = false;

      const core = new THREE.Mesh(orbGeo, soulMat);
      core.scale.setScalar(1.35);
      const halo = new THREE.Mesh(haloGeo, altarRingMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.55;

      g.add(core, halo);
      this.group.add(g);
      this.soulRigs.push({ group: g, core, halo });
    }
  }

  sync(ritual: RitualSystem, elapsedTime: number, ruptureProgress: number): void {
    // 1. Altar & soul sockets (sinks beneath earth during Vorgrath ground rupture!)
    const baseAltarY = terrainHeightAt(ritual.altarX, ritual.altarZ);
    const sinkOffset = ruptureProgress * 2.4;
    this.altarGroup.position.set(ritual.altarX, baseAltarY - sinkOffset, ritual.altarZ);
    this.altarGroup.visible = sinkOffset < 2.25;

    for (let i = 0; i < 3; i++) {
      const orb = this.altarSoulOrbs[i];
      const lit = i < ritual.soulsCollected;
      orb.visible = lit;
      if (lit) {
        const a = (i / 3) * Math.PI * 2 + elapsedTime * 1.4;
        const r = ritual.isChanneling ? lerpNumber(0.42, 0.08, ritual.channelProgress) : 0.42;
        orb.position.set(
          Math.cos(a) * r,
          1.42 + Math.sin(elapsedTime * 3 + i) * 0.08 + ritual.channelProgress * 1.1,
          Math.sin(a) * r,
        );
        orb.rotation.y = elapsedTime * 2.5;
      }
    }

    const ringMat = this.altarCircleRing.material as THREE.MeshBasicMaterial;
    if (ritual.soulsCollected >= ritual.totalSouls && !ritual.ritualCompleted) {
      ringMat.opacity = 0.52 + Math.sin(elapsedTime * 4.5) * 0.22;
      this.altarCircleRing.scale.setScalar(1.0 + Math.sin(elapsedTime * 3.0) * 0.08);
    } else {
      ringMat.opacity = ritual.ritualCompleted ? 0 : 0.22;
      this.altarCircleRing.scale.setScalar(1.0);
    }

    if (ritual.isChanneling) {
      this.altarBeamMesh.visible = true;
      (this.altarBeamMesh.material as THREE.MeshBasicMaterial).opacity =
        0.55 * Math.sin(ritual.channelProgress * Math.PI);
    } else {
      this.altarBeamMesh.visible = false;
    }

    // 2. Stone Sentinels
    for (let i = 0; i < ritual.sentinels.length; i++) {
      const s = ritual.sentinels[i];
      const rig = this.sentinelRigs[i];
      if (!rig) continue;

      const sy = terrainHeightAt(s.x, s.z);
      rig.root.position.set(s.x, sy, s.z);
      rig.root.rotation.y = s.yaw;

      if (s.hitFlashTimer > 0) {
        rig.stoneMat.emissive.setHex(0xd45628);
        rig.stoneMat.emissiveIntensity = 0.85;
      } else {
        rig.stoneMat.emissive.setHex(0x000000);
        rig.stoneMat.emissiveIntensity = 0;
      }

      if (s.state === 'dead') {
        const deathT = clampNumber(s.stateTimer / Math.max(0.1, s.stateDuration), 0, 1);
        rig.root.visible = deathT < 0.98;
        rig.bodyPivot.position.y = -deathT * 0.95;
        rig.bodyPivot.rotation.x = deathT * 1.1;
        rig.coreMat.emissiveIntensity = lerpNumber(1.5, 0, deathT);
        rig.telegraphRing.visible = false;
        continue;
      }

      rig.root.visible = true;
      rig.bodyPivot.position.y = Math.sin(elapsedTime * 2.2 + i) * 0.04;
      rig.bodyPivot.rotation.set(0, 0, 0);
      rig.coreMat.emissiveIntensity = s.state === 'telegraph' ? 2.8 : 1.4;

      if (s.state === 'pursue') {
        const waddle = Math.sin(elapsedTime * 8 + i) * 0.25;
        rig.leftArmPivot.rotation.x = waddle;
        rig.rightArmPivot.rotation.x = -waddle;
        rig.telegraphRing.visible = false;
      } else if (s.state === 'telegraph') {
        const p = clampNumber(s.stateTimer / Math.max(0.05, s.stateDuration), 0, 1);
        const lift = smoothstep(0, 1, p);
        rig.leftArmPivot.rotation.x = lerpNumber(0, -2.35, lift);
        rig.rightArmPivot.rotation.x = lerpNumber(0, -2.35, lift);
        rig.bodyPivot.rotation.x = lerpNumber(0, -0.22, lift);
        rig.telegraphRing.visible = true;
        (rig.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0.25 + p * 0.55;
      } else if (s.state === 'slam') {
        const p = clampNumber(s.stateTimer / Math.max(0.05, s.stateDuration), 0, 1);
        const strike = smoothstep(0, 0.4, p);
        rig.leftArmPivot.rotation.x = lerpNumber(-2.35, 0.6, strike);
        rig.rightArmPivot.rotation.x = lerpNumber(-2.35, 0.6, strike);
        rig.bodyPivot.rotation.x = lerpNumber(-0.22, 0.35, strike);
        rig.telegraphRing.visible = true;
        (rig.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0.72 * (1 - p);
      } else if (s.state === 'hurt') {
        rig.bodyPivot.rotation.x = -0.35;
        rig.leftArmPivot.rotation.z = -0.45;
        rig.rightArmPivot.rotation.z = 0.45;
        rig.telegraphRing.visible = false;
      } else {
        rig.leftArmPivot.rotation.set(0, 0, 0);
        rig.rightArmPivot.rotation.set(0, 0, 0);
        rig.telegraphRing.visible = false;
      }
    }

    // 3. Dropped Nature Souls
    for (let i = 0; i < this.soulRigs.length; i++) {
      const sData = ritual.souls[i];
      const sRig = this.soulRigs[i];
      if (!sData || sData.collected) {
        sRig.group.visible = false;
        continue;
      }
      sRig.group.visible = true;
      const gy = terrainHeightAt(sData.x, sData.z);
      const bob = Math.sin(elapsedTime * 3.4 + sData.bobPhase) * 0.16;
      sRig.group.position.set(sData.x, gy + 0.9 + bob, sData.z);
      sRig.core.rotation.y = elapsedTime * 2.2;
      sRig.halo.position.y = -(0.85 + bob);
    }
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
  }
}

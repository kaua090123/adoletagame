import * as THREE from 'three';
import type { ProceduralTextureSet } from '../engine/TextureFactory';
import type { RitualSystem } from '../combat/RitualSystem';
import { clampNumber, lerpNumber, smoothstep, terrainHeightAt } from '../math';
import {
  getOrbSpriteTexture,
  getSentinelSpriteTexture,
  orientBillboardY,
  resolveBillboardDirection,
  syncSpriteShadowMaterial,
  type SentinelSpritePose,
} from '../engine/PixelSpriteFactory';

interface SentinelMeshRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  stoneMat: THREE.MeshStandardMaterial;
  telegraphRing: THREE.Mesh;
  spriteMesh: THREE.Mesh;
  spriteMat: THREE.MeshStandardMaterial;
  currentPose: SentinelSpritePose;
  prevState: string;
  prevFlash: number;
}

interface SoulMeshRig {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  spriteMesh: THREE.Mesh;
}

interface ChipParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  scale: number;
  active: boolean;
}

const CHIP_COUNT = 48;

/**
 * Renders the upgraded Stone Ruin Sentinels (carved stone armor, articulated hips/knees,
 * elbow joints, stone pauldrons, rune visor/core, pooled stone-chip debris, and grounded crumble)
 * as well as optional ritual altar & soul pickups when ritual mode is active.
 */
export class StoneGuardianRenderer {
  readonly group = new THREE.Group();

  private readonly sentinelRigs: SentinelMeshRig[] = [];
  private readonly soulRigs: SoulMeshRig[] = [];
  readonly altarGroup = new THREE.Group();
  private readonly altarSoulOrbs: THREE.Mesh[] = [];
  private readonly altarCircleRing: THREE.Mesh;
  private readonly altarBeamMesh: THREE.Mesh;

  private readonly chipInstanced: THREE.InstancedMesh;
  private readonly chips: ChipParticle[] = [];
  private readonly _dummy = new THREE.Object3D();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'StoneSentinelsAndRitualAltar';

    const altarStoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.08,
    });

    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x2a3f28,
      roughness: 0.94,
      metalness: 0.02,
    });

    const darkBasaltMat = new THREE.MeshStandardMaterial({
      color: 0x262930,
      bumpMap: textures.stoneBump,
      bumpScale: 0.06,
      roughness: 0.9,
      metalness: 0.12,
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

    const chipMat = new THREE.MeshStandardMaterial({
      color: 0x525760,
      roughness: 0.92,
      metalness: 0.05,
    });

    this.materials.push(
      altarStoneMat,
      mossMat,
      darkBasaltMat,
      soulMat,
      altarRingMat,
      beamMat,
      chipMat,
    );

    // 1. Ancient Ritual Altar at (0, -15.8) — hidden automatically in patrolOnlyMode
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

    // 2. Upgraded Sculpted Stone Sentinel Rigs (no plain BoxGeometry limbs!)
    const pelvisGeo = new THREE.CylinderGeometry(0.32, 0.26, 0.22, 8);
    const torsoGeo = new THREE.CylinderGeometry(0.52, 0.32, 0.72, 8);
    const chestPlateGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const pauldronGeo = new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const headGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.34, 7);
    const crestGeo = new THREE.ConeGeometry(0.11, 0.32, 5);
    const visorGeo = new THREE.BoxGeometry(0.24, 0.045, 0.08);
    const upperArmGeo = new THREE.CylinderGeometry(0.14, 0.11, 0.42, 7);
    const forearmGeo = new THREE.CylinderGeometry(0.13, 0.19, 0.46, 7);
    const fistGeo = new THREE.DodecahedronGeometry(0.2, 0);
    const thighGeo = new THREE.CylinderGeometry(0.16, 0.12, 0.34, 7);
    const shinGeo = new THREE.CylinderGeometry(0.13, 0.18, 0.34, 7);
    const coreGeo = new THREE.OctahedronGeometry(0.18, 0);
    const tRingGeo = new THREE.RingGeometry(1.1, 1.58, 24);
    const chipGeo = new THREE.DodecahedronGeometry(0.09, 0);

    this.geometries.push(
      pelvisGeo,
      torsoGeo,
      chestPlateGeo,
      pauldronGeo,
      headGeo,
      crestGeo,
      visorGeo,
      upperArmGeo,
      forearmGeo,
      fistGeo,
      thighGeo,
      shinGeo,
      coreGeo,
      tRingGeo,
      chipGeo,
    );

    const sentinelSpriteGeo = new THREE.PlaneGeometry(2.35, 2.35);
    sentinelSpriteGeo.translate(0, 1.18, 0);
    const soulSpriteGeo = new THREE.PlaneGeometry(1.12, 1.12);
    this.geometries.push(sentinelSpriteGeo, soulSpriteGeo);

    for (let i = 0; i < 3; i++) {
      const stoneMat = altarStoneMat.clone();
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xffb36b,
        emissive: 0xd9561e,
        emissiveIntensity: 1.6,
        roughness: 0.22,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe66a2e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const spriteMat = new THREE.MeshStandardMaterial({
        map: getSentinelSpriteTexture('front', 'idle'),
        transparent: true,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.04,
      });
      this.materials.push(stoneMat, coreMat, ringMat, spriteMat);

      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      const pelvis = new THREE.Mesh(pelvisGeo, darkBasaltMat);
      pelvis.position.y = 0.56;
      pelvis.castShadow = true;

      const leftLegPivot = new THREE.Group();
      leftLegPivot.position.set(-0.24, 0.52, 0);
      const lThigh = new THREE.Mesh(thighGeo, stoneMat);
      lThigh.position.y = -0.15;
      lThigh.castShadow = true;
      const lShin = new THREE.Mesh(shinGeo, darkBasaltMat);
      lShin.position.set(0, -0.36, 0.03);
      lShin.castShadow = true;
      leftLegPivot.add(lThigh, lShin);

      const rightLegPivot = new THREE.Group();
      rightLegPivot.position.set(0.24, 0.52, 0);
      const rThigh = new THREE.Mesh(thighGeo, stoneMat);
      rThigh.position.y = -0.15;
      rThigh.castShadow = true;
      const rShin = new THREE.Mesh(shinGeo, darkBasaltMat);
      rShin.position.set(0, -0.36, 0.03);
      rShin.castShadow = true;
      rightLegPivot.add(rThigh, rShin);

      const torsoPivot = new THREE.Group();
      torsoPivot.position.set(0, 0.64, 0);

      const torso = new THREE.Mesh(torsoGeo, stoneMat);
      torso.position.y = 0.36;
      torso.scale.set(1.06, 1.0, 0.82);
      torso.castShadow = true;
      torso.receiveShadow = true;

      const chestArmor = new THREE.Mesh(chestPlateGeo, darkBasaltMat);
      chestArmor.position.set(0, 0.42, 0.16);
      chestArmor.scale.set(1.12, 0.92, 0.68);
      chestArmor.castShadow = true;

      const mossShoulder = new THREE.Mesh(pauldronGeo, mossMat);
      mossShoulder.position.set(-0.34, 0.68, -0.05);
      mossShoulder.scale.set(1.3, 0.55, 1.15);

      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.position.set(0, 0.42, 0.42);

      const headPivot = new THREE.Group();
      headPivot.position.set(0, 0.78, 0.06);
      const head = new THREE.Mesh(headGeo, stoneMat);
      head.position.y = 0.12;
      head.castShadow = true;
      const crest = new THREE.Mesh(crestGeo, darkBasaltMat);
      crest.position.set(0, 0.34, -0.04);
      const visor = new THREE.Mesh(visorGeo, coreMat);
      visor.position.set(0, 0.12, 0.22);
      headPivot.add(head, crest, visor);

      // Articulated Left & Right Arms with Pauldron -> Upper Arm -> Elbow -> Forearm -> Heavy Stone Fist
      const buildSentinelArm = (
        armPivot: THREE.Group,
        forearmPivot: THREE.Group,
        side: -1 | 1,
      ) => {
        armPivot.position.set(side * 0.56, 0.64, 0);
        const pauldron = new THREE.Mesh(pauldronGeo, darkBasaltMat);
        pauldron.position.set(side * 0.04, 0.05, 0);
        pauldron.rotation.z = -side * 0.32;
        pauldron.scale.set(1.18, 0.9, 1.12);
        pauldron.castShadow = true;

        const upper = new THREE.Mesh(upperArmGeo, stoneMat);
        upper.position.y = -0.22;
        upper.castShadow = true;

        forearmPivot.position.set(0, -0.42, 0);
        const fore = new THREE.Mesh(forearmGeo, darkBasaltMat);
        fore.position.y = -0.22;
        fore.castShadow = true;
        const fist = new THREE.Mesh(fistGeo, stoneMat);
        fist.position.set(0, -0.48, 0.04);
        fist.scale.set(1.15, 1.0, 1.15);
        fist.castShadow = true;

        forearmPivot.add(fore, fist);
        armPivot.add(pauldron, upper, forearmPivot);
      };

      const leftArmPivot = new THREE.Group();
      const leftForearmPivot = new THREE.Group();
      buildSentinelArm(leftArmPivot, leftForearmPivot, -1);

      const rightArmPivot = new THREE.Group();
      const rightForearmPivot = new THREE.Group();
      buildSentinelArm(rightArmPivot, rightForearmPivot, 1);

      torsoPivot.add(
        torso,
        chestArmor,
        mossShoulder,
        coreMesh,
        headPivot,
        leftArmPivot,
        rightArmPivot,
      );

      const telegraphRing = new THREE.Mesh(tRingGeo, ringMat);
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.set(0, 0.05, 1.35);
      telegraphRing.visible = false;

      bodyPivot.add(pelvis, leftLegPivot, rightLegPivot, torsoPivot);
      bodyPivot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.layers.set(2);
        }
      });

      const spriteMesh = new THREE.Mesh(sentinelSpriteGeo, spriteMat);
      spriteMesh.castShadow = true;
      syncSpriteShadowMaterial(spriteMesh, spriteMat.map!);

      root.add(telegraphRing, spriteMesh);
      this.group.add(root);

      this.sentinelRigs.push({
        root,
        bodyPivot,
        torsoPivot,
        headPivot,
        leftLegPivot,
        rightLegPivot,
        leftArmPivot,
        leftForearmPivot,
        rightArmPivot,
        rightForearmPivot,
        coreMesh,
        coreMat,
        stoneMat,
        telegraphRing,
        spriteMesh,
        spriteMat,
        currentPose: 'idle',
        prevState: 'idle',
        prevFlash: 0,
      });
    }

    // 3. Nature Soul Pickup Pool (max 3 — unused in patrolOnlyMode)
    const haloGeo = new THREE.RingGeometry(0.24, 0.34, 20);
    this.geometries.push(haloGeo);
    const soulSpriteMat = new THREE.MeshBasicMaterial({
      map: getOrbSpriteTexture('nature_soul'),
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.materials.push(soulSpriteMat);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.visible = false;

      const core = new THREE.Mesh(orbGeo, soulMat);
      core.scale.setScalar(1.35);
      core.layers.set(2);
      const spriteMesh = new THREE.Mesh(soulSpriteGeo, soulSpriteMat);
      const halo = new THREE.Mesh(haloGeo, altarRingMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.55;

      g.add(core, spriteMesh, halo);
      this.group.add(g);
      this.soulRigs.push({ group: g, core, halo, spriteMesh });
    }

    // 4. Pooled Stone Chip Debris InstancedMesh
    this.chipInstanced = new THREE.InstancedMesh(chipGeo, chipMat, CHIP_COUNT);
    this.chipInstanced.frustumCulled = false;
    for (let i = 0; i < CHIP_COUNT; i++) {
      this.chips.push({
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        scale: 0,
        active: false,
      });
      this._dummy.position.set(0, -50, 0);
      this._dummy.scale.setScalar(0);
      this._dummy.updateMatrix();
      this.chipInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.chipInstanced.instanceMatrix.needsUpdate = true;
    this.group.add(this.chipInstanced);
  }

  private spawnStoneChips(originX: number, originY: number, originZ: number, count: number): void {
    let spawned = 0;
    for (let i = 0; i < CHIP_COUNT && spawned < count; i++) {
      const c = this.chips[i];
      if (!c.active) {
        const a = Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 3.8;
        c.x = originX + (Math.random() - 0.5) * 0.45;
        c.y = originY + Math.random() * 0.5;
        c.z = originZ + (Math.random() - 0.5) * 0.45;
        c.vx = Math.cos(a) * speed;
        c.vy = 2.4 + Math.random() * 3.8;
        c.vz = Math.sin(a) * speed;
        c.rx = Math.random() * 6;
        c.ry = Math.random() * 6;
        c.scale = 0.55 + Math.random() * 0.9;
        c.active = true;
        spawned++;
      }
    }
  }

  private updateChips(simDt: number): void {
    let changed = false;
    for (let i = 0; i < CHIP_COUNT; i++) {
      const c = this.chips[i];
      if (!c.active) continue;
      changed = true;
      c.vy -= 14.5 * simDt;
      c.x += c.vx * simDt;
      c.y += c.vy * simDt;
      c.z += c.vz * simDt;
      c.rx += simDt * 7;
      c.ry += simDt * 6;

      if (c.y < terrainHeightAt(c.x, c.z) - 0.25) {
        c.active = false;
        this._dummy.position.set(0, -50, 0);
        this._dummy.scale.setScalar(0);
      } else {
        this._dummy.position.set(c.x, c.y, c.z);
        this._dummy.rotation.set(c.rx, c.ry, 0);
        this._dummy.scale.setScalar(c.scale);
      }
      this._dummy.updateMatrix();
      this.chipInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    if (changed) {
      this.chipInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  sync(ritual: RitualSystem, elapsedTime: number, ruptureProgress: number, simDt = 1 / 60): void {
    this.updateChips(simDt);

    // 1. Altar & soul sockets (hidden in patrolOnlyMode, sinks during Vorgrath emergence otherwise)
    if (ritual.patrolOnlyMode) {
      this.altarGroup.visible = false;
    } else {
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
    }

    // 2. Upgraded Ruin / Stone Sentinels
    for (let i = 0; i < this.sentinelRigs.length; i++) {
      const s = ritual.sentinels[i];
      const rig = this.sentinelRigs[i];
      if (!s) {
        rig.root.visible = false;
        continue;
      }

      const sy = terrainHeightAt(s.x, s.z);
      rig.root.position.set(s.x, sy, s.z);
      rig.root.rotation.y = s.yaw;

      if (s.hitFlashTimer > 0 && rig.prevFlash <= 0) {
        this.spawnStoneChips(s.x, sy + 0.9, s.z, 10);
      }
      rig.prevFlash = s.hitFlashTimer;

      if (s.state !== rig.prevState) {
        if (s.state === 'slam') {
          this.spawnStoneChips(s.x + Math.sin(s.yaw) * 1.25, sy + 0.2, s.z + Math.cos(s.yaw) * 1.25, 14);
        } else if (s.state === 'dead') {
          this.spawnStoneChips(s.x, sy + 0.75, s.z, 18);
        }
        rig.prevState = s.state;
      }

      if (s.hitFlashTimer > 0) {
        rig.stoneMat.emissive.setHex(0xd45628);
        rig.stoneMat.emissiveIntensity = 0.85;
        rig.spriteMat.emissive.setHex(0xd45628);
        rig.spriteMat.emissiveIntensity = 0.95;
      } else {
        rig.stoneMat.emissive.setHex(0x000000);
        rig.stoneMat.emissiveIntensity = 0;
        rig.spriteMat.emissive.setHex(0x000000);
        rig.spriteMat.emissiveIntensity = 0;
      }

      const nextPose: SentinelSpritePose =
        s.state === 'dead'
          ? 'dead'
          : s.state === 'hurt'
            ? 'hurt'
            : s.state === 'telegraph'
              ? 'telegraph'
              : s.state === 'slam'
                ? 'slam'
                : s.state === 'pursue'
                  ? Math.floor(elapsedTime * 5 + i) % 2 === 0
                    ? 'walk0'
                    : 'walk1'
                  : 'idle';

      if (nextPose !== rig.currentPose) {
        rig.currentPose = nextPose;
      }

      if (s.state === 'dead') {
        // Grounded crumble collapse onto ruin stones (stays visibly resting on floor!)
        const deathT = clampNumber(s.stateTimer / Math.max(0.1, s.stateDuration), 0, 1);
        const crumble = smoothstep(0, 1, deathT);
        rig.root.visible = true;
        rig.bodyPivot.position.y = lerpNumber(0, -0.34, crumble);
        rig.bodyPivot.rotation.x = lerpNumber(0, 1.32, crumble);
        rig.leftLegPivot.rotation.x = -0.85 * crumble;
        rig.rightLegPivot.rotation.x = -0.68 * crumble;
        rig.leftArmPivot.rotation.set(-0.9 * crumble, 0, -0.45 * crumble);
        rig.rightArmPivot.rotation.set(-0.82 * crumble, 0, 0.48 * crumble);
        rig.coreMat.emissiveIntensity = lerpNumber(1.6, 0, crumble);
        rig.telegraphRing.visible = false;
        continue;
      }

      rig.root.visible = true;
      rig.coreMesh.rotation.y = elapsedTime * 2.2;
      rig.coreMat.emissiveIntensity =
        s.state === 'telegraph' ? 3.2 : 1.4 + Math.sin(elapsedTime * 3.1 + i) * 0.25;

      if (s.state === 'pursue') {
        const stride = Math.sin(elapsedTime * 7.2 + i);
        rig.bodyPivot.position.y = Math.abs(stride) * 0.06;
        rig.bodyPivot.rotation.set(0.12, stride * 0.08, -stride * 0.04);
        rig.torsoPivot.rotation.set(0.08, stride * 0.1, 0);
        rig.headPivot.rotation.set(-0.08, -stride * 0.08, 0);
        rig.leftLegPivot.rotation.x = stride * 0.45;
        rig.rightLegPivot.rotation.x = -stride * 0.45;
        rig.leftArmPivot.rotation.set(-stride * 0.36 - 0.16, 0, -0.14);
        rig.rightArmPivot.rotation.set(stride * 0.36 - 0.16, 0, 0.14);
        rig.leftForearmPivot.rotation.x = -0.38;
        rig.rightForearmPivot.rotation.x = -0.38;
        rig.telegraphRing.visible = false;
      } else if (s.state === 'telegraph') {
        const p = clampNumber(s.stateTimer / Math.max(0.05, s.stateDuration), 0, 1);
        const lift = smoothstep(0, 1, p);
        rig.bodyPivot.position.y = lerpNumber(0, 0.08, lift);
        rig.bodyPivot.rotation.set(lerpNumber(0, -0.18, lift), 0, 0);
        rig.torsoPivot.rotation.set(lerpNumber(0, -0.14, lift), 0, 0);
        rig.leftLegPivot.rotation.x = -0.18 * lift;
        rig.rightLegPivot.rotation.x = 0.22 * lift;
        rig.leftArmPivot.rotation.set(lerpNumber(-0.15, -2.42, lift), 0, -0.24 * lift);
        rig.rightArmPivot.rotation.set(lerpNumber(-0.15, -2.42, lift), 0, 0.24 * lift);
        rig.leftForearmPivot.rotation.x = lerpNumber(-0.35, -0.22, lift);
        rig.rightForearmPivot.rotation.x = lerpNumber(-0.35, -0.22, lift);
        rig.telegraphRing.visible = true;
        (rig.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0.25 + p * 0.55;
      } else if (s.state === 'slam') {
        const p = clampNumber(s.stateTimer / Math.max(0.05, s.stateDuration), 0, 1);
        const strike = smoothstep(0, 0.4, p);
        rig.bodyPivot.position.y = lerpNumber(0.08, -0.18, strike);
        rig.bodyPivot.rotation.set(lerpNumber(-0.18, 0.38, strike), 0, 0);
        rig.torsoPivot.rotation.set(lerpNumber(-0.14, 0.22, strike), 0, 0);
        rig.leftLegPivot.rotation.x = -0.36 * strike;
        rig.rightLegPivot.rotation.x = 0.28 * strike;
        rig.leftArmPivot.rotation.set(lerpNumber(-2.42, 0.55, strike), 0, -0.12);
        rig.rightArmPivot.rotation.set(lerpNumber(-2.42, 0.55, strike), 0, 0.12);
        rig.leftForearmPivot.rotation.x = -0.24;
        rig.rightForearmPivot.rotation.x = -0.24;
        rig.telegraphRing.visible = true;
        (rig.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0.72 * (1 - p);
      } else if (s.state === 'hurt') {
        const flinch = Math.sin(clampNumber(s.stateTimer / Math.max(0.05, s.stateDuration), 0, 1) * Math.PI);
        rig.bodyPivot.position.y = -0.06 * flinch;
        rig.bodyPivot.rotation.set(-0.36 * flinch, 0.18 * flinch, 0);
        rig.torsoPivot.rotation.set(-0.22 * flinch, 0, 0);
        rig.leftArmPivot.rotation.set(-0.25, 0, -0.52 * flinch);
        rig.rightArmPivot.rotation.set(-0.25, 0, 0.52 * flinch);
        rig.telegraphRing.visible = false;
      } else {
        // Idle sentry vigilance: stone breathing + slow lookout head turn
        const breath = Math.sin(elapsedTime * 2.1 + i);
        rig.bodyPivot.position.y = breath * 0.03;
        rig.bodyPivot.rotation.set(0, 0, 0);
        rig.torsoPivot.rotation.set(breath * 0.03, 0, 0);
        rig.headPivot.rotation.set(0, Math.sin(elapsedTime * 0.9 + i * 2) * 0.28, 0);
        rig.leftLegPivot.rotation.set(0, 0, 0);
        rig.rightLegPivot.rotation.set(0, 0, 0);
        rig.leftArmPivot.rotation.set(-0.12 + breath * 0.04, 0, -0.14);
        rig.rightArmPivot.rotation.set(-0.12 + breath * 0.04, 0, 0.14);
        rig.leftForearmPivot.rotation.x = -0.35;
        rig.rightForearmPivot.rotation.x = -0.35;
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

  updateBillboards(cameraPos: THREE.Vector3): void {
    for (let i = 0; i < this.sentinelRigs.length; i++) {
      const rig = this.sentinelRigs[i];
      if (rig.root.visible) {
        const { dir, flipX } = resolveBillboardDirection(
          rig.root.rotation.y,
          rig.root.position.x,
          rig.root.position.z,
          cameraPos.x,
          cameraPos.z,
        );
        const tex = getSentinelSpriteTexture(dir, rig.currentPose);
        if (rig.spriteMat.map !== tex) {
          rig.spriteMat.map = tex;
          rig.spriteMat.needsUpdate = true;
          syncSpriteShadowMaterial(rig.spriteMesh, tex);
        }
        orientBillboardY(rig.spriteMesh, cameraPos, flipX, 1);
      }
    }
    for (let i = 0; i < this.soulRigs.length; i++) {
      const sRig = this.soulRigs[i];
      if (sRig.group.visible) {
        orientBillboardY(sRig.spriteMesh, cameraPos);
      }
    }
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
    for (const rig of this.sentinelRigs) {
      if (rig.spriteMesh.customDepthMaterial instanceof THREE.Material) {
        rig.spriteMesh.customDepthMaterial.dispose();
      }
    }
  }
}

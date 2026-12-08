import * as THREE from 'three';
import type { ProceduralTextureSet } from '../engine/TextureFactory';
import type { CutsceneFrameState } from '../cutscene/VorgrathCutscene';
import type { VorgrathAIController } from '../boss/VorgrathAI';
import { clampNumber, lerpNumber, smoothstep } from '../math';
import {
  getSaplingSpriteTexture,
  getVorgrathBossSpriteTexture,
  getVorgrathHazardSpriteTexture,
  orientBillboardY,
  resolveBillboardDirection,
  syncSpriteShadowMaterial,
  type VorgrathSpritePose,
} from '../engine/PixelSpriteFactory';

const DEBRIS_COUNT = 180;
const HAZARD_POOL_SIZE = 14;
const PROJ_POOL_SIZE = 12;
const WAVE_POOL_SIZE = 3;

interface HazardVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  spikeGroup: THREE.Group;
  trunkMesh: THREE.Mesh;
}

/**
 * Deterministic organic vertex gnarling helper: twists & displaces geometry
 * so Vorgrath looks sculpted out of ancient, twisted, unnatural living wood.
 */
function gnarlGeometry(
  geo: THREE.BufferGeometry,
  amp: number,
  twist: number,
  seed: number,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);

    const tw = y * twist;
    const cosT = Math.cos(tw);
    const sinT = Math.sin(tw);
    const rx = x * cosT - z * sinT;
    const rz = x * sinT + z * cosT;
    x = rx;
    z = rz;

    const ripple =
      Math.sin(x * 3.4 + y * 2.3 + seed) * 0.55 +
      Math.cos(z * 4.1 - y * 2.9 + seed * 1.7) * 0.45;
    const radialScale = 1 + ripple * amp;
    pos.setXYZ(
      i,
      x * radialScale,
      y + Math.sin(x * 2.7 + z * 2.4) * (amp * 0.25),
      z * radialScale,
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Vorgrath — O Deus Enraizado, O Invencível:
 * - Radically asymmetric, hunched, grotesque living-wood abomination (zero ordinary-tree silhouette):
 *   * Sculpted S-curved canted spine + towering asymmetric dorsal hump & massive right shoulder ridge
 *   * Hollowed dark chest rift with curved root-ribs, pulsing crimson sap fissures, burls, thorns & moss
 *   * Non-human split-bark skull fused directly into upper chest collar (deep asymmetrical eye cavities,
 *     jagged double-rowed timber teeth, snapped & twisted dead-wood antler horns)
 *   * Extreme asymmetrical limbs: grotesquely elongated right crushing arm almost dragging the ground vs
 *     shorter deformed tangle of braided roots, bark-plates & branch-spurs on the left arm
 *   * Disproportionate crooked legs + trailing ground-anchoring roots
 * - Pre-cutscene: 100% ordinary small forest tree flush on ground (hidden eyes & arms, closed bark).
 * - Cena 2 (sapling_awakens): bark splits, crimson eyes ignite inside, branch-arms unfold, lunges.
 * - Cena 4 -> Combat: remains physically tethered to Vorgrath's left upper torso via umbilical root.
 */
export class VorgrathModel {
  readonly root = new THREE.Group();
  readonly worldEffectsGroup = new THREE.Group();

  readonly giantBodyPivot = new THREE.Group();
  readonly pelvisPivot = new THREE.Group();
  readonly torsoPivot = new THREE.Group();
  readonly headPivot = new THREE.Group();
  readonly jawPivot = new THREE.Group();

  // The Small Tree physically mounted to torsoPivot via saplingAnchor
  readonly saplingAnchor = new THREE.Group();
  readonly saplingTrunkPivot = new THREE.Group();
  readonly saplingHeadPivot = new THREE.Group();
  readonly saplingLeftArmPivot = new THREE.Group();
  readonly saplingRightArmPivot = new THREE.Group();
  readonly saplingEyesGroup = new THREE.Group();
  private readonly saplingBarkShutterL = new THREE.Group();
  private readonly saplingBarkShutterR = new THREE.Group();
  private readonly saplingSurfaceRoots: THREE.Mesh[] = [];
  private readonly saplingTetherMesh: THREE.Mesh;

  readonly leftShoulderPivot = new THREE.Group();
  readonly leftElbowPivot = new THREE.Group();
  readonly rightShoulderPivot = new THREE.Group();
  readonly rightElbowPivot = new THREE.Group();
  private readonly rightClubHead: THREE.Mesh;
  readonly leftLegPivot = new THREE.Group();
  readonly rightLegPivot = new THREE.Group();

  private readonly leftFingers: THREE.Mesh[] = [];
  private readonly rightFingers: THREE.Mesh[] = [];
  private readonly crownBranches: Array<{ group: THREE.Group; baseRotZ: number }> = [];
  private readonly writhingRoots: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  private readonly emergingRoots: THREE.Mesh[] = [];
  private readonly soilPlates: Array<{
    mesh: THREE.Mesh;
    baseX: number;
    baseZ: number;
    angle: number;
    tiltAxisX: number;
    tiltAxisZ: number;
  }> = [];

  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly saplingEyeMat: THREE.MeshStandardMaterial;
  private readonly fissureMat: THREE.MeshStandardMaterial;
  private readonly barkMat: THREE.MeshStandardMaterial;
  private readonly shockwaveRing: THREE.Mesh;

  // Pooled 11-attack world visuals
  private readonly hazardPool: HazardVisual[] = [];
  private readonly projectilePool: THREE.Mesh[] = [];
  private readonly wavePool: THREE.Group[] = [];
  private readonly sweepArcMesh: THREE.Mesh;

  // Pooled Boulder Throw visuals (stone boulder + soil extraction crater + target/impact ring)
  readonly boulderGroup = new THREE.Group();
  private readonly boulderMesh: THREE.Mesh;
  private readonly boulderCraterGroup = new THREE.Group();
  private readonly boulderCraterClods: Array<{ mesh: THREE.Mesh; angle: number }> = [];
  private readonly boulderTargetRing: THREE.Mesh;
  private readonly boulderImpactRing: THREE.Mesh;
  private lastBoulderStage: string = 'inactive';

  // Pooled debris particles
  private readonly debrisInstanced: THREE.InstancedMesh;
  private readonly debrisState: Array<{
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
  }> = [];
  private readonly _dummy = new THREE.Object3D();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly saplingSpriteMesh: THREE.Mesh;
  private readonly saplingSpriteMat: THREE.MeshStandardMaterial;
  private readonly bossSpriteMesh: THREE.Mesh;
  private readonly bossSpriteMat: THREE.MeshStandardMaterial;
  private readonly bossSporeAuraMesh: THREE.Mesh;
  private readonly bossSporeAuraMat: THREE.MeshBasicMaterial;
  private readonly projectileSpriteMat: THREE.MeshBasicMaterial;
  private readonly rootSpikeSpriteMat: THREE.MeshStandardMaterial;
  private readonly earthWaveSpriteMat: THREE.MeshStandardMaterial;
  private readonly boulderSpriteMesh: THREE.Mesh;
  private readonly boulderSpriteMat: THREE.MeshStandardMaterial;
  private currentSaplingKey = 'normal:0';
  private currentBossPose: VorgrathSpritePose = 'idle0';
  private currentBossPhase: 1 | 2 | 3 = 1;
  private sporeAuraElapsed = 0;

  private hitFlashTimer = 0;
  private shockwaveLife = 0;
  private boulderImpactLife = 0;
  private collapseDebrisTimer = 0;
  private collapseSlamFired = false;

  constructor(textures: ProceduralTextureSet) {
    this.root.name = 'VorgrathBoss';
    this.worldEffectsGroup.name = 'VorgrathWorldHazards';

    this.barkMat = new THREE.MeshStandardMaterial({
      color: 0x9e9388,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.16,
      roughness: 0.94,
      metalness: 0.03,
      envMapIntensity: 0.4,
    });

    const rootWoodMat = new THREE.MeshStandardMaterial({
      color: 0x625649,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.14,
      roughness: 0.96,
      metalness: 0.03,
      envMapIntensity: 0.35,
    });

    const charredWoodMat = new THREE.MeshStandardMaterial({
      color: 0x2c2420,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.15,
      roughness: 0.97,
      metalness: 0.04,
    });

    const cavityMat = new THREE.MeshStandardMaterial({
      color: 0x0d0908,
      roughness: 0.99,
      metalness: 0.02,
    });

    const sapMat = new THREE.MeshStandardMaterial({
      color: 0x220806,
      emissive: 0x3b0804,
      emissiveIntensity: 0.24,
      roughness: 0.16,
      metalness: 0.12,
    });

    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x22361d,
      roughness: 0.96,
      metalness: 0.01,
    });

    const dryLeafMat = new THREE.MeshStandardMaterial({
      color: 0x2d1d14,
      roughness: 0.94,
      metalness: 0.02,
    });

    const saplingLeafMat = new THREE.MeshStandardMaterial({
      color: 0x22281e,
      roughness: 0.94,
      metalness: 0.02,
    });

    const soilMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.earthAlbedo,
      bumpMap: textures.earthBump,
      bumpScale: 0.08,
      roughness: 0.96,
      metalness: 0.02,
    });

    this.fissureMat = new THREE.MeshStandardMaterial({
      color: 0x200504,
      emissive: 0x8f180d,
      emissiveIntensity: 0.22,
      roughness: 0.38,
      metalness: 0.08,
    });

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0x160302,
      emissive: 0xd91f12,
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.05,
    });

    this.saplingEyeMat = new THREE.MeshStandardMaterial({
      color: 0x160403,
      emissive: 0xd91d12,
      emissiveIntensity: 0,
      roughness: 0.2,
    });

    const slamRingTex = getVorgrathHazardSpriteTexture('slam_ring', 0);
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xffbf7a,
      map: slamRingTex,
      transparent: true,
      alphaTest: 0.08,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0x34271d,
      roughness: 0.92,
      metalness: 0.04,
    });

    const hazardRingMat = new THREE.MeshBasicMaterial({
      color: 0xe64125,
      map: slamRingTex,
      transparent: true,
      alphaTest: 0.08,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const thornMat = new THREE.MeshStandardMaterial({
      color: 0x3b1a14,
      emissive: 0x7d140c,
      emissiveIntensity: 0.55,
      roughness: 0.55,
    });

    this.materials.push(
      this.barkMat,
      rootWoodMat,
      charredWoodMat,
      cavityMat,
      sapMat,
      mossMat,
      dryLeafMat,
      saplingLeafMat,
      soilMat,
      this.fissureMat,
      this.eyeMat,
      this.saplingEyeMat,
      shockMat,
      debrisMat,
      hazardRingMat,
      thornMat,
    );

    // 1. Fractured Clearing Soil Plates
    const plateGeo = new THREE.CylinderGeometry(1.45, 1.75, 0.28, 7);
    this.geometries.push(plateGeo);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const dist = i < 4 ? 1.5 : 3.2;
      const bx = Math.cos(a) * dist;
      const bz = Math.sin(a) * dist;
      const plate = new THREE.Mesh(plateGeo, soilMat);
      plate.position.set(bx, -0.09, bz);
      plate.rotation.y = a * 1.3;
      plate.scale.set(1 + (i % 3) * 0.2, 1, 0.85 + (i % 2) * 0.3);
      plate.receiveShadow = true;
      plate.castShadow = true;
      this.root.add(plate);
      this.soilPlates.push({
        mesh: plate,
        baseX: bx,
        baseZ: bz,
        angle: a,
        tiltAxisX: -Math.sin(a),
        tiltAxisZ: Math.cos(a),
      });
    }

    // 2. Subterranean Emerging Roots radiating around the clearing
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.25;
      const rLen = 3.2 + (i % 3) * 1.15;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.65, -2.5, Math.sin(a) * 0.65),
        new THREE.Vector3(
          Math.cos(a) * (rLen * 0.48),
          1.45 + (i % 2) * 0.5,
          Math.sin(a) * (rLen * 0.48),
        ),
        new THREE.Vector3(Math.cos(a) * rLen, -0.5, Math.sin(a) * rLen),
      ]);
      const rootGeo = new THREE.TubeGeometry(curve, 14, 0.25 - (i % 2) * 0.04, 7, false);
      this.geometries.push(rootGeo);
      const rMesh = new THREE.Mesh(rootGeo, rootWoodMat);
      rMesh.castShadow = true;
      rMesh.receiveShadow = true;
      rMesh.position.y = -3.8;
      rMesh.visible = false;
      this.root.add(rMesh);
      this.emergingRoots.push(rMesh);
    }

    // 3. Vorgrath Colossal Body Hierarchy
    this.root.add(this.giantBodyPivot);
    this.giantBodyPivot.add(this.pelvisPivot);

    // 3a. Disproportionate Asymmetrical Root-Legs & Ground-Anchoring Trailing Roots
    const heavyThighGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.68, 0.48, 2.2, 9, 4),
      0.22,
      0.42,
      1.3,
    );
    const leanThighGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.46, 0.34, 2.0, 8, 4),
      0.2,
      -0.38,
      2.1,
    );
    const shinGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.42, 0.84, 2.15, 9, 4),
      0.22,
      -0.45,
      2.7,
    );
    const spurGeo = new THREE.ConeGeometry(0.26, 1.05, 5);
    const footRootGeo = gnarlGeometry(new THREE.ConeGeometry(0.95, 0.85, 7), 0.18, 0.25, 4.1);
    const toeRootGeo = new THREE.ConeGeometry(0.22, 1.2, 5);
    this.geometries.push(heavyThighGeo, leanThighGeo, shinGeo, spurGeo, footRootGeo, toeRootGeo);

    const buildAsymLeg = (
      pivot: THREE.Group,
      x: number,
      y: number,
      isLeft: boolean,
    ) => {
      pivot.position.set(x, y, isLeft ? 0.08 : -0.14);
      const thigh = new THREE.Mesh(isLeft ? heavyThighGeo : leanThighGeo, this.barkMat);
      thigh.position.set(isLeft ? -0.12 : 0.08, -0.78, isLeft ? -0.22 : -0.08);
      thigh.rotation.x = isLeft ? 0.28 : 0.36;
      thigh.rotation.z = isLeft ? 0.14 : -0.16;
      thigh.scale.set(isLeft ? 1.18 : 0.92, isLeft ? 1.04 : 0.96, 1.14);
      thigh.castShadow = true;

      const shin = new THREE.Mesh(shinGeo, rootWoodMat);
      shin.position.set(isLeft ? -0.1 : 0.12, -1.78, isLeft ? 0.18 : 0.24);
      shin.rotation.x = isLeft ? -0.22 : -0.28;
      shin.scale.set(isLeft ? 1.15 : 0.86, 1.0, 1.1);
      shin.castShadow = true;

      const kneeSpur = new THREE.Mesh(spurGeo, charredWoodMat);
      kneeSpur.position.set(isLeft ? -0.12 : 0.15, -1.0, 0.58);
      kneeSpur.rotation.x = Math.PI * 0.24;
      kneeSpur.castShadow = true;

      const foot = new THREE.Mesh(footRootGeo, rootWoodMat);
      foot.position.set(isLeft ? -0.08 : 0.12, -2.38, 0.28);
      foot.scale.set(isLeft ? 1.18 : 0.9, 1, 1.15);
      foot.castShadow = true;

      pivot.add(thigh, shin, kneeSpur, foot);

      for (let t = -1; t <= 1; t++) {
        const toe = new THREE.Mesh(toeRootGeo, this.barkMat);
        toe.position.set((isLeft ? -0.08 : 0.12) + t * 0.38, -2.52, 0.72);
        toe.rotation.x = Math.PI * 0.46;
        toe.rotation.z = -t * 0.32;
        toe.castShadow = true;
        pivot.add(toe);
      }

      // Trailing anchor root behind heel
      const trailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -1.8, -0.1),
        new THREE.Vector3(isLeft ? -0.35 : 0.4, -2.35, -0.95),
        new THREE.Vector3(isLeft ? -0.6 : 0.75, -2.55, -2.1),
      ]);
      const trailGeo = new THREE.TubeGeometry(trailCurve, 9, isLeft ? 0.22 : 0.16, 6, false);
      this.geometries.push(trailGeo);
      const trailMesh = new THREE.Mesh(trailGeo, rootWoodMat);
      trailMesh.castShadow = true;
      pivot.add(trailMesh);

      this.pelvisPivot.add(pivot);
    };

    buildAsymLeg(this.leftLegPivot, -1.24, 2.65, true);
    buildAsymLeg(this.rightLegPivot, 1.02, 2.52, false);

    // Pelvis: crooked gnarled mass with spreading buttress roots
    const pelvisGeo = gnarlGeometry(new THREE.DodecahedronGeometry(1.22, 1), 0.22, 0.32, 7.7);
    this.geometries.push(pelvisGeo);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, rootWoodMat);
    pelvisMesh.position.set(0.06, 2.62, -0.08);
    pelvisMesh.rotation.z = -0.09;
    pelvisMesh.scale.set(1.38, 0.88, 1.12);
    pelvisMesh.castShadow = true;
    this.pelvisPivot.add(pelvisMesh);

    // 3b. Sculpted S-Curved Hunched Torso (breaks ordinary cylindrical tree silhouette completely!)
    this.torsoPivot.position.set(0.05, 3.05, -0.06);
    this.pelvisPivot.add(this.torsoPivot);

    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, -0.15, -0.1),
      new THREE.Vector3(0.24, 1.15, -0.42),
      new THREE.Vector3(-0.14, 2.38, -0.18),
      new THREE.Vector3(0.16, 3.12, 0.56),
    ]);
    const spineTrunkGeo = gnarlGeometry(
      new THREE.TubeGeometry(spineCurve, 18, 1.05, 10, false),
      0.2,
      0.38,
      9.1,
    );
    const backSpineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.15, 0.2, -0.45),
      new THREE.Vector3(0.35, 1.75, -1.12),
      new THREE.Vector3(0.12, 3.05, -0.42),
    ]);
    const backRidgeGeo = gnarlGeometry(
      new THREE.TubeGeometry(backSpineCurve, 14, 0.72, 8, false),
      0.22,
      -0.3,
      5.2,
    );
    const coreGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.76, 0.52, 2.35, 8, 4),
      0.16,
      0.42,
      3.3,
    );
    const cavityGeo = new THREE.DodecahedronGeometry(0.92, 1);
    const shoulderMassGeo = gnarlGeometry(
      new THREE.DodecahedronGeometry(1.26, 1),
      0.26,
      0.34,
      4.9,
    );
    const burlGeo = gnarlGeometry(new THREE.DodecahedronGeometry(0.52, 0), 0.26, 0.22, 8.2);
    const dorsalSpineGeo = new THREE.ConeGeometry(0.24, 1.45, 5);
    const sapStreakGeo = new THREE.CylinderGeometry(0.05, 0.11, 1.55, 5);
    this.geometries.push(
      spineTrunkGeo,
      backRidgeGeo,
      coreGeo,
      cavityGeo,
      shoulderMassGeo,
      burlGeo,
      dorsalSpineGeo,
      sapStreakGeo,
    );

    const torsoSpine = new THREE.Mesh(spineTrunkGeo, this.barkMat);
    torsoSpine.scale.set(1.18, 1.02, 0.92);
    torsoSpine.castShadow = true;
    torsoSpine.receiveShadow = true;

    const dorsalHump = new THREE.Mesh(backRidgeGeo, charredWoodMat);
    dorsalHump.scale.set(1.25, 1.05, 1.15);
    dorsalHump.castShadow = true;

    const chestCavity = new THREE.Mesh(cavityGeo, cavityMat);
    chestCavity.position.set(0.08, 1.48, 0.58);
    chestCavity.scale.set(0.96, 1.25, 0.65);

    const heartCore = new THREE.Mesh(coreGeo, this.fissureMat);
    heartCore.position.set(0.06, 1.44, 0.28);

    this.torsoPivot.add(torsoSpine, dorsalHump, heartCore, chestCavity);

    // Asymmetrical Curved Rib-Arches wrapping around the hollowed chest rift
    for (let r = 0; r < 6; r++) {
      const side = r % 2 === 0 ? -1 : 1;
      const tier = Math.floor(r / 2);
      const yBase = 0.72 + tier * 0.68 + (side > 0 ? 0.16 : -0.08);
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.45, yBase, -0.58),
        new THREE.Vector3(side * (1.28 + tier * 0.1), yBase + 0.15, 0.08),
        new THREE.Vector3(side * (0.58 + (tier % 2) * 0.14), yBase - 0.18, 0.92),
      ]);
      const ribGeo = gnarlGeometry(new THREE.TubeGeometry(ribCurve, 10, 0.17, 6, false), 0.15, 0.2, r * 1.4);
      this.geometries.push(ribGeo);
      const ribMesh = new THREE.Mesh(ribGeo, r % 3 === 0 ? charredWoodMat : rootWoodMat);
      ribMesh.castShadow = true;
      this.torsoPivot.add(ribMesh);
    }

    // Protruding bark burls, jagged dorsal thorns & crimson sap streaks
    const burlSpots: Array<[number, number, number, number]> = [
      [-1.18, 0.95, 0.62, 1.1],
      [1.24, 1.42, 0.45, 1.3],
      [0.42, 2.85, -1.25, 1.45],
      [-0.85, 2.15, -0.82, 0.95],
      [1.05, 0.62, -0.68, 1.05],
    ];
    for (let b = 0; b < burlSpots.length; b++) {
      const [bx, by, bz, bs] = burlSpots[b];
      const burl = new THREE.Mesh(burlGeo, b % 2 === 0 ? rootWoodMat : this.barkMat);
      burl.position.set(bx, by, bz);
      burl.scale.set(bs, bs * 0.85, bs * 1.15);
      burl.castShadow = true;
      this.torsoPivot.add(burl);
    }

    for (let s = 0; s < 8; s++) {
      const spine = new THREE.Mesh(dorsalSpineGeo, s % 2 === 0 ? charredWoodMat : this.barkMat);
      spine.position.set(
        (s % 2 === 0 ? 0.42 : -0.34) + Math.sin(s) * 0.18,
        0.65 + s * 0.36,
        -1.08 - (s % 3) * 0.2,
      );
      spine.rotation.x = -0.92 - (s % 3) * 0.16;
      spine.rotation.z = (s % 2 === 0 ? -1 : 1) * (0.25 + (s % 2) * 0.14);
      spine.scale.setScalar(0.85 + (s % 3) * 0.25);
      spine.castShadow = true;
      this.torsoPivot.add(spine);
    }

    for (let s = 0; s < 4; s++) {
      const sap = new THREE.Mesh(sapStreakGeo, sapMat);
      sap.position.set((s - 1.5) * 0.36 + 0.14, 1.42 - (s % 2) * 0.2, 0.86);
      sap.rotation.z = (s - 1.5) * 0.18;
      this.torsoPivot.add(sap);
    }

    // Extreme Asymmetrical Shoulder Massifs (right towering monstrous hump vs lower gnarled left shoulder)
    const rightShoulderHump = new THREE.Mesh(shoulderMassGeo, rootWoodMat);
    rightShoulderHump.position.set(1.52, 3.05, -0.12);
    rightShoulderHump.scale.set(1.38, 1.24, 1.18);
    rightShoulderHump.castShadow = true;

    const leftShoulderHump = new THREE.Mesh(shoulderMassGeo, this.barkMat);
    leftShoulderHump.position.set(-1.32, 2.28, -0.18);
    leftShoulderHump.scale.set(1.05, 0.82, 0.98);
    leftShoulderHump.castShadow = true;

    const backMoss = new THREE.Mesh(shoulderMassGeo, mossMat);
    backMoss.position.set(-0.28, 2.82, -1.12);
    backMoss.scale.set(1.32, 0.58, 0.72);

    const shoulderDryLeaves = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.52, 0),
      dryLeafMat,
    );
    this.geometries.push(shoulderDryLeaves.geometry);
    shoulderDryLeaves.position.set(1.18, 3.38, 0.38);
    shoulderDryLeaves.scale.set(1.35, 0.52, 0.88);

    this.torsoPivot.add(rightShoulderHump, leftShoulderHump, backMoss, shoulderDryLeaves);

    // Living writhing tendon-roots coiled diagonally around torso & shoulders
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      const tendrilCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.85, 0.05, Math.sin(a) * 0.8),
        new THREE.Vector3(
          Math.cos(a + 0.75) * 1.52,
          1.22 + (i % 2) * 0.5,
          Math.sin(a + 0.75) * 1.2,
        ),
        new THREE.Vector3(
          Math.cos(a + 1.35) * 1.78,
          2.35 + (i % 3) * 0.38,
          Math.sin(a + 1.35) * 1.04,
        ),
      ]);
      const tGeo = new THREE.TubeGeometry(tendrilCurve, 12, 0.13 + (i % 2) * 0.04, 6, false);
      this.geometries.push(tGeo);
      const tMesh = new THREE.Mesh(tGeo, i % 2 === 0 ? rootWoodMat : this.barkMat);
      tMesh.castShadow = true;
      this.torsoPivot.add(tMesh);
      this.writhingRoots.push({
        mesh: tMesh,
        phase: i * 0.9,
      });
    }

    // 4. EXTREME ASYMMETRICAL ARMS:
    // Left: shorter deformed mass of braided roots, bark armor plates & thorns
    // Right: grotesquely elongated arm almost dragging on the ground with 5 crooked branch-claws
    const upperArmLongGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.5, 0.34, 2.85, 8, 5),
      0.22,
      0.52,
      2.2,
    );
    const forearmLongGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.42, 0.68, 3.1, 8, 5),
      0.24,
      -0.55,
      5.5,
    );
    const upperArmStubGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.56, 0.42, 1.85, 8, 4),
      0.26,
      0.4,
      3.1,
    );
    const forearmStubGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.48, 0.58, 1.95, 8, 4),
      0.26,
      -0.45,
      6.9,
    );
    const fingerGeo = gnarlGeometry(
      new THREE.ConeGeometry(0.11, 1.35, 5, 3),
      0.18,
      0.38,
      8.8,
    );
    const clubHeadGeo = gnarlGeometry(
      new THREE.DodecahedronGeometry(0.96, 1),
      0.25,
      0.28,
      6.1,
    );
    const shieldBarkGeo = gnarlGeometry(
      new THREE.BoxGeometry(1.12, 2.1, 0.48, 2, 4, 2),
      0.2,
      0.18,
      3.9,
    );
    this.geometries.push(
      upperArmLongGeo,
      forearmLongGeo,
      upperArmStubGeo,
      forearmStubGeo,
      fingerGeo,
      clubHeadGeo,
      shieldBarkGeo,
    );

    // LEFT ARM (shorter deformed root-bundle & jagged bark shield-mass)
    this.leftShoulderPivot.position.set(-1.92, 2.18, 0.14);
    this.torsoPivot.add(this.leftShoulderPivot);
    const lShoulderBraid = new THREE.Mesh(clubHeadGeo, charredWoodMat);
    lShoulderBraid.scale.set(1.05, 0.88, 0.98);
    lShoulderBraid.castShadow = true;

    const lUpper = new THREE.Mesh(upperArmStubGeo, this.barkMat);
    lUpper.position.set(-0.12, -0.88, 0.08);
    lUpper.rotation.z = -0.2;
    lUpper.castShadow = true;

    // Extra braided root-mass wrapped over left bicep
    const lBraidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.25, -0.2, 0.28),
      new THREE.Vector3(-0.48, -0.92, -0.22),
      new THREE.Vector3(-0.15, -1.72, 0.35),
    ]);
    const lBraidGeo = new THREE.TubeGeometry(lBraidCurve, 10, 0.19, 6, false);
    this.geometries.push(lBraidGeo);
    const lBraid = new THREE.Mesh(lBraidGeo, rootWoodMat);
    lBraid.castShadow = true;

    this.leftElbowPivot.position.set(-0.24, -1.75, 0.16);
    this.leftShoulderPivot.add(lShoulderBraid, lUpper, lBraid, this.leftElbowPivot);

    const lLower = new THREE.Mesh(forearmStubGeo, rootWoodMat);
    lLower.position.y = -0.94;
    lLower.castShadow = true;
    const lBarkShield = new THREE.Mesh(shieldBarkGeo, charredWoodMat);
    lBarkShield.position.set(-0.42, -0.98, 0.18);
    lBarkShield.rotation.y = 0.28;
    lBarkShield.rotation.z = -0.12;
    lBarkShield.castShadow = true;
    this.leftElbowPivot.add(lLower, lBarkShield);

    for (let f = 0; f < 5; f++) {
      const finger = new THREE.Mesh(fingerGeo, f % 2 === 0 ? this.barkMat : rootWoodMat);
      const offset = (f - 2) * 0.18;
      finger.position.set(offset, -1.96, f === 0 ? 0.32 : 0.14 + (f % 2) * 0.08);
      finger.rotation.x = Math.PI + 0.32 + (f % 2) * 0.18;
      finger.rotation.z = offset * 0.45;
      finger.scale.set(0.95, 0.78 + (f % 3) * 0.14, 0.95);
      finger.castShadow = true;
      this.leftElbowPivot.add(finger);
      this.leftFingers.push(finger);
    }

    // RIGHT ARM (Grotesquely elongated crushing limb nearly dragging on the ground!)
    this.rightShoulderPivot.position.set(2.18, 2.94, 0.22);
    this.torsoPivot.add(this.rightShoulderPivot);
    const rShoulderBraid = new THREE.Mesh(clubHeadGeo, rootWoodMat);
    rShoulderBraid.scale.set(1.22, 1.12, 1.12);
    rShoulderBraid.castShadow = true;

    const rUpper = new THREE.Mesh(upperArmLongGeo, this.barkMat);
    rUpper.position.set(0.14, -1.42, 0.08);
    rUpper.rotation.z = 0.14;
    rUpper.scale.set(1.1, 1.16, 1.1);
    rUpper.castShadow = true;

    this.rightElbowPivot.position.set(0.28, -2.92, 0.18);
    this.rightShoulderPivot.add(rShoulderBraid, rUpper, this.rightElbowPivot);

    const rLower = new THREE.Mesh(forearmLongGeo, rootWoodMat);
    rLower.position.y = -1.52;
    rLower.scale.set(1.15, 1.14, 1.15);
    rLower.castShadow = true;

    this.rightClubHead = new THREE.Mesh(clubHeadGeo, charredWoodMat);
    this.rightClubHead.position.set(0.08, -3.05, 0.18);
    this.rightClubHead.scale.set(0.88, 1.38, 0.94);
    this.rightClubHead.castShadow = true;

    const rMoss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), mossMat);
    this.geometries.push(rMoss.geometry);
    rMoss.position.set(0.36, -1.95, -0.2);

    const rThorn1 = new THREE.Mesh(dorsalSpineGeo, this.barkMat);
    rThorn1.position.set(0.5, -1.45, 0.12);
    rThorn1.rotation.z = -1.18;
    const rThorn2 = new THREE.Mesh(dorsalSpineGeo, charredWoodMat);
    rThorn2.position.set(0.44, -2.35, -0.12);
    rThorn2.rotation.z = -0.95;

    this.rightElbowPivot.add(rLower, this.rightClubHead, rMoss, rThorn1, rThorn2);

    for (let f = 0; f < 5; f++) {
      const finger = new THREE.Mesh(fingerGeo, f % 2 === 0 ? rootWoodMat : this.barkMat);
      const offset = (f - 2) * 0.22;
      finger.position.set(offset, -3.54, f === 0 ? 0.4 : 0.2 + (f % 2) * 0.08);
      finger.rotation.x = Math.PI + 0.34 + (f % 2) * 0.16;
      finger.rotation.z = offset * 0.48;
      finger.scale.set(1.08, 1.24 + (f % 3) * 0.2, 1.08);
      finger.castShadow = true;
      this.rightElbowPivot.add(finger);
      this.rightFingers.push(finger);
    }

    // 5. FUSED NON-HUMAN HEAD (Sunk directly forward into upper chest/collar — NOT a head perched on top!)
    this.headPivot.position.set(0.14, 2.52, 0.98);
    this.headPivot.rotation.set(0.18, 0, -0.1);
    this.torsoPivot.add(this.headPivot);

    const skullGeo = gnarlGeometry(new THREE.DodecahedronGeometry(0.84, 1), 0.24, 0.35, 1.9);
    const browGeo = gnarlGeometry(new THREE.BoxGeometry(1.48, 0.38, 0.9, 2, 2, 2), 0.2, 0.22, 4.4);
    const socketGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const jawGeo = gnarlGeometry(new THREE.BoxGeometry(0.92, 0.46, 0.96, 2, 2, 2), 0.2, -0.18, 6.7);
    const toothGeo = new THREE.ConeGeometry(0.062, 0.32, 4);
    const eyeGeo = new THREE.SphereGeometry(0.1, 8, 8);
    const collarRootGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.92, 1.18, 1.15, 8, 3),
      0.24,
      0.4,
      3.8,
    );
    this.geometries.push(
      skullGeo,
      browGeo,
      socketGeo,
      jawGeo,
      toothGeo,
      eyeGeo,
      collarRootGeo,
    );

    const collarFlesh = new THREE.Mesh(collarRootGeo, rootWoodMat);
    collarFlesh.position.set(-0.08, -0.12, -0.58);
    collarFlesh.rotation.x = 0.72;
    collarFlesh.castShadow = true;

    const skull = new THREE.Mesh(skullGeo, this.barkMat);
    skull.scale.set(0.94, 0.88, 1.38);
    skull.castShadow = true;

    const brow = new THREE.Mesh(browGeo, charredWoodMat);
    brow.position.set(0.06, 0.28, 0.48);
    brow.rotation.set(0.32, 0, -0.16);
    brow.castShadow = true;

    // Deeply recessed asymmetrical eye cavities with faint crimson embers buried inside
    const leftSocket = new THREE.Mesh(socketGeo, cavityMat);
    leftSocket.position.set(-0.34, 0.02, 0.74);
    leftSocket.scale.set(0.85, 1.28, 0.75);
    leftSocket.rotation.z = 0.24;

    const rightSocket = new THREE.Mesh(socketGeo, cavityMat);
    rightSocket.position.set(0.32, 0.14, 0.76);
    rightSocket.scale.set(1.28, 0.76, 0.75);
    rightSocket.rotation.z = -0.18;

    const leftEye = new THREE.Mesh(eyeGeo, this.eyeMat);
    leftEye.position.set(-0.34, 0.02, 0.77);
    leftEye.scale.set(0.55, 0.92, 0.5);

    const rightEye = new THREE.Mesh(eyeGeo, this.eyeMat);
    rightEye.position.set(0.32, 0.14, 0.79);
    rightEye.scale.set(0.92, 0.58, 0.5);

    // Upper jagged timber fangs along split upper jaw
    for (let t = 0; t < 6; t++) {
      const tx = (t - 2.5) * 0.145;
      const upperTooth = new THREE.Mesh(toothGeo, charredWoodMat);
      upperTooth.position.set(tx, -0.2, 0.86 - Math.abs(t - 2.5) * 0.06);
      upperTooth.rotation.x = Math.PI + 0.12;
      upperTooth.scale.setScalar(0.8 + (t % 2) * 0.35);
      this.headPivot.add(upperTooth);
    }

    // Hinged Split-Timber Toothed Maw
    this.jawPivot.position.set(0.02, -0.28, 0.22);
    const jaw = new THREE.Mesh(jawGeo, rootWoodMat);
    jaw.position.set(0, -0.14, 0.34);
    jaw.castShadow = true;
    this.jawPivot.add(jaw);

    for (let t = 0; t < 5; t++) {
      const tx = (t - 2) * 0.16;
      const tooth = new THREE.Mesh(toothGeo, this.barkMat);
      tooth.position.set(tx, 0.06, 0.7 - Math.abs(t - 2) * 0.06);
      tooth.rotation.x = -0.18;
      tooth.scale.setScalar(0.85 + (t % 3) * 0.24);
      this.jawPivot.add(tooth);
    }

    this.headPivot.add(
      collarFlesh,
      skull,
      brow,
      leftSocket,
      rightSocket,
      this.jawPivot,
      leftEye,
      rightEye,
    );

    // Asymmetrical Sweeping Antler-Horns & Snapped Dead-Wood Branches (NOT symmetrical crown!)
    const hornSpecs: Array<{
      pts: THREE.Vector3[];
      radius: number;
      pos: [number, number, number];
      rot: [number, number, number];
      withLeaf: boolean;
    }> = [
      // Massive sweeping bifurcated left horn
      {
        pts: [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(-0.75, 0.95, -0.45),
          new THREE.Vector3(-1.45, 1.95, -0.15),
          new THREE.Vector3(-1.75, 2.75, 0.35),
        ],
        radius: 0.17,
        pos: [-0.36, 0.35, -0.15],
        rot: [-0.15, 0.15, 0.28],
        withLeaf: true,
      },
      // Left horn secondary tine
      {
        pts: [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(-0.52, 0.65, 0.12),
          new THREE.Vector3(-0.95, 1.15, 0.48),
        ],
        radius: 0.11,
        pos: [-0.72, 0.98, -0.35],
        rot: [0.1, 0.2, 0.35],
        withLeaf: false,
      },
      // Shorter snapped jagged right horn
      {
        pts: [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.55, 0.72, -0.32),
          new THREE.Vector3(0.88, 1.25, -0.58),
        ],
        radius: 0.16,
        pos: [0.34, 0.42, -0.1],
        rot: [-0.25, -0.18, -0.32],
        withLeaf: false,
      },
      // Curved dorsal antler tine sweeping behind skull
      {
        pts: [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.32, 0.85, -0.82),
          new THREE.Vector3(0.65, 1.48, -1.25),
        ],
        radius: 0.12,
        pos: [0.18, 0.38, -0.35],
        rot: [-0.35, 0, -0.12],
        withLeaf: true,
      },
      // Low twisted cheek-bough protruding from left side
      {
        pts: [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(-0.55, 0.28, -0.35),
          new THREE.Vector3(-1.05, 0.72, -0.62),
        ],
        radius: 0.1,
        pos: [-0.48, 0.12, -0.22],
        rot: [0, 0.1, 0.42],
        withLeaf: false,
      },
    ];

    for (let i = 0; i < hornSpecs.length; i++) {
      const hs = hornSpecs[i];
      const holder = new THREE.Group();
      holder.position.set(...hs.pos);
      holder.rotation.set(...hs.rot);
      const hCurve = new THREE.CatmullRomCurve3(hs.pts);
      const hGeo = new THREE.TubeGeometry(hCurve, 10, hs.radius, 6, false);
      this.geometries.push(hGeo);
      const hMesh = new THREE.Mesh(hGeo, i % 2 === 0 ? charredWoodMat : rootWoodMat);
      hMesh.castShadow = true;
      holder.add(hMesh);
      if (hs.withLeaf) {
        const lastPt = hs.pts[hs.pts.length - 1];
        const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), dryLeafMat);
        this.geometries.push(tuft.geometry);
        tuft.position.set(lastPt.x * 0.72, lastPt.y * 0.72, lastPt.z * 0.72);
        tuft.scale.set(1.3, 0.55, 1.1);
        holder.add(tuft);
      }
      this.headPivot.add(holder);
      this.crownBranches.push({ group: holder, baseRotZ: hs.rot[2] });
    }

    // 6. THE SMALL TREE (100% ordinary before Cena 2; splits/eyes/arms emerge in Cena 2; tethered forever!)
    this.torsoPivot.add(this.saplingAnchor);
    this.saplingTetherMesh = this.buildConnectedSapling(rootWoodMat, saplingLeafMat, mossMat);

    // 7. Pixel-art Shockwave Ring & Pooled 11-Attack World Visuals
    const shockGeo = new THREE.PlaneGeometry(2.9, 2.9);
    this.geometries.push(shockGeo);
    this.shockwaveRing = new THREE.Mesh(shockGeo, shockMat);
    this.shockwaveRing.rotation.x = -Math.PI / 2;
    this.shockwaveRing.position.y = 0.05;
    this.shockwaveRing.visible = false;
    this.root.add(this.shockwaveRing);

    const sweepGeo = new THREE.RingGeometry(1.6, 6.2, 28, 1, -Math.PI * 0.48, Math.PI * 0.96);
    this.geometries.push(sweepGeo);
    const sweepMat = new THREE.MeshBasicMaterial({
      color: 0xdd3620,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sweepArcMesh = new THREE.Mesh(sweepGeo, sweepMat);
    this.materials.push(sweepMat);
    this.sweepArcMesh.rotation.x = -Math.PI / 2;
    this.sweepArcMesh.visible = false;
    this.worldEffectsGroup.add(this.sweepArcMesh);

    const hRingGeo = new THREE.PlaneGeometry(2.08, 2.08);
    const spikePlaneGeo = new THREE.PlaneGeometry(1.45, 2.15);
    spikePlaneGeo.translate(0, 1.02, 0);
    const trunkLogGeo = gnarlGeometry(
      new THREE.CylinderGeometry(0.46, 0.56, 3.6, 8, 3),
      0.14,
      0.25,
      7.1,
    );
    const wavePlaneGeo = new THREE.PlaneGeometry(2.3, 1.6);
    wavePlaneGeo.translate(0, 0.74, 0);
    this.geometries.push(hRingGeo, spikePlaneGeo, trunkLogGeo, wavePlaneGeo);

    this.rootSpikeSpriteMat = new THREE.MeshStandardMaterial({
      map: getVorgrathHazardSpriteTexture('root_spike', 0),
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0.04,
    });
    this.earthWaveSpriteMat = new THREE.MeshStandardMaterial({
      map: getVorgrathHazardSpriteTexture('earth_wave', 0),
      transparent: true,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.materials.push(this.rootSpikeSpriteMat, this.earthWaveSpriteMat);

    for (let i = 0; i < HAZARD_POOL_SIZE; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const ringMat = hazardRingMat.clone();
      this.materials.push(ringMat);
      const ring = new THREE.Mesh(hRingGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;

      const spikeGroup = new THREE.Group();
      for (let s = 0; s < 3; s++) {
        const offsetX = s === 0 ? 0 : s === 1 ? -0.58 : 0.58;
        const offsetZ = s === 0 ? 0 : 0.22;
        const spike = new THREE.Mesh(spikePlaneGeo, this.rootSpikeSpriteMat);
        spike.position.set(offsetX, 0, offsetZ);
        const sScale = s === 0 ? 1.05 : 0.78;
        spike.scale.set(sScale, sScale, 1);
        spike.castShadow = true;
        syncSpriteShadowMaterial(spike, this.rootSpikeSpriteMat.map!);
        spikeGroup.add(spike);
      }
      spikeGroup.visible = false;

      const trunkMesh = new THREE.Mesh(trunkLogGeo, this.barkMat);
      trunkMesh.rotation.z = Math.PI * 0.45;
      trunkMesh.castShadow = true;
      trunkMesh.visible = false;

      group.add(ring, spikeGroup, trunkMesh);
      this.worldEffectsGroup.add(group);
      this.hazardPool.push({ group, ring, spikeGroup, trunkMesh });
    }

    const projBillboardGeo = new THREE.PlaneGeometry(1.28, 1.28);
    this.geometries.push(projBillboardGeo);
    this.projectileSpriteMat = new THREE.MeshBasicMaterial({
      map: getVorgrathHazardSpriteTexture('thorn_bolt', 0),
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.materials.push(this.projectileSpriteMat);

    for (let i = 0; i < PROJ_POOL_SIZE; i++) {
      const proj = new THREE.Mesh(projBillboardGeo, this.projectileSpriteMat);
      proj.visible = false;
      this.worldEffectsGroup.add(proj);
      this.projectilePool.push(proj);
    }

    for (let i = 0; i < WAVE_POOL_SIZE; i++) {
      const wg = new THREE.Group();
      wg.visible = false;
      for (let k = -1; k <= 1; k++) {
        const wavePlane = new THREE.Mesh(wavePlaneGeo, this.earthWaveSpriteMat);
        wavePlane.position.set(k * 1.65, 0, Math.abs(k) * -0.18);
        const wScale = k === 0 ? 1.12 : 0.92;
        wavePlane.scale.set(wScale, wScale, 1);
        wavePlane.castShadow = true;
        syncSpriteShadowMaterial(wavePlane, this.earthWaveSpriteMat.map!);
        wg.add(wavePlane);
      }
      this.worldEffectsGroup.add(wg);
      this.wavePool.push(wg);
    }

    // 7b. Pooled Pixel-Art Boulder, Extraction Crater, Telegraph Ring & Impact Ring
    const boulderStoneMat = new THREE.MeshStandardMaterial({
      color: 0x5c5750,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.14,
      roughness: 0.94,
      metalness: 0.04,
    });
    const craterPitMat = new THREE.MeshBasicMaterial({
      color: 0x0b0806,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const boulderRingMat = hazardRingMat.clone();
    const boulderImpactMat = shockMat.clone();
    this.boulderSpriteMat = new THREE.MeshStandardMaterial({
      map: getVorgrathHazardSpriteTexture('boulder_proj', 0),
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0.04,
    });
    this.materials.push(
      boulderStoneMat,
      craterPitMat,
      boulderRingMat,
      boulderImpactMat,
      this.boulderSpriteMat,
    );

    const boulderGeo = gnarlGeometry(new THREE.DodecahedronGeometry(1.06, 1), 0.22, 0.25, 11.4);
    const boulderSpriteGeo = new THREE.PlaneGeometry(2.65, 2.65);
    const veinGeo = gnarlGeometry(new THREE.DodecahedronGeometry(0.92, 0), 0.18, 0.35, 3.7);
    const pitGeo = new THREE.CircleGeometry(1.65, 20);
    const clodGeo = gnarlGeometry(new THREE.BoxGeometry(0.88, 0.32, 0.65, 2, 1, 2), 0.16, 0.1, 2.5);
    const targetRingGeo = new THREE.PlaneGeometry(2.08, 2.08);
    this.geometries.push(boulderGeo, boulderSpriteGeo, veinGeo, pitGeo, clodGeo, targetRingGeo);

    this.boulderMesh = new THREE.Mesh(boulderGeo, boulderStoneMat);
    this.boulderMesh.castShadow = true;
    this.boulderMesh.receiveShadow = true;
    this.boulderMesh.layers.set(2);
    const boulderVeins = new THREE.Mesh(veinGeo, this.fissureMat);
    boulderVeins.scale.set(1.03, 0.96, 1.03);
    boulderVeins.layers.set(2);
    const boulderRootWrap = new THREE.Mesh(clodGeo, rootWoodMat);
    boulderRootWrap.position.set(0.32, 0.28, -0.25);
    boulderRootWrap.rotation.set(0.5, 0.4, -0.6);
    boulderRootWrap.layers.set(2);
    this.boulderGroup.add(this.boulderMesh, boulderVeins, boulderRootWrap);
    this.boulderGroup.visible = false;
    this.worldEffectsGroup.add(this.boulderGroup);

    this.boulderSpriteMesh = new THREE.Mesh(boulderSpriteGeo, this.boulderSpriteMat);
    this.boulderSpriteMesh.castShadow = true;
    this.boulderSpriteMesh.visible = false;
    syncSpriteShadowMaterial(this.boulderSpriteMesh, this.boulderSpriteMat.map!);
    this.worldEffectsGroup.add(this.boulderSpriteMesh);

    const craterPit = new THREE.Mesh(pitGeo, craterPitMat);
    craterPit.rotation.x = -Math.PI / 2;
    craterPit.position.y = 0.03;
    this.boulderCraterGroup.add(craterPit);
    for (let c = 0; c < 6; c++) {
      const angle = (c / 6) * Math.PI * 2 + 0.25;
      const clod = new THREE.Mesh(clodGeo, soilMat);
      clod.position.set(Math.cos(angle) * 1.42, 0.1, Math.sin(angle) * 1.42);
      clod.rotation.y = -angle;
      clod.castShadow = true;
      clod.receiveShadow = true;
      this.boulderCraterGroup.add(clod);
      this.boulderCraterClods.push({ mesh: clod, angle });
    }
    this.boulderCraterGroup.visible = false;
    this.worldEffectsGroup.add(this.boulderCraterGroup);

    this.boulderTargetRing = new THREE.Mesh(targetRingGeo, boulderRingMat);
    this.boulderTargetRing.rotation.x = -Math.PI / 2;
    this.boulderTargetRing.position.y = 0.06;
    this.boulderTargetRing.visible = false;
    this.worldEffectsGroup.add(this.boulderTargetRing);

    this.boulderImpactRing = new THREE.Mesh(shockGeo, boulderImpactMat);
    this.boulderImpactRing.rotation.x = -Math.PI / 2;
    this.boulderImpactRing.position.y = 0.07;
    this.boulderImpactRing.visible = false;
    this.worldEffectsGroup.add(this.boulderImpactRing);

    // 8. Pooled Debris InstancedMesh
    const debrisGeo = new THREE.DodecahedronGeometry(0.16, 0);
    this.geometries.push(debrisGeo);
    this.debrisInstanced = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_COUNT);
    this.debrisInstanced.frustumCulled = false;
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      this.debrisState.push({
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
      this.debrisInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.debrisInstanced.instanceMatrix.needsUpdate = true;
    this.root.add(this.debrisInstanced);

    // Move legacy 3D skeletal meshes to render layer 2 so main camera draws crisp 32px 2D sprites
    // without touching .visible flags or torsoPivot.children invariants asserted by tests.
    this.pelvisPivot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.layers.set(2);
      }
    });

    const saplingSpriteGeo = new THREE.PlaneGeometry(2.4, 2.4);
    saplingSpriteGeo.translate(0, 1.2, 0);
    const bossSpriteGeo = new THREE.PlaneGeometry(10.6, 10.6);
    bossSpriteGeo.translate(0, 5.2, 0);
    this.geometries.push(saplingSpriteGeo, bossSpriteGeo);

    this.saplingSpriteMat = new THREE.MeshStandardMaterial({
      map: getSaplingSpriteTexture('normal', 0),
      transparent: true,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.bossSpriteMat = new THREE.MeshStandardMaterial({
      map: getVorgrathBossSpriteTexture('front', 'idle0', 1),
      transparent: true,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.04,
    });
    const sporeAuraGeo = new THREE.PlaneGeometry(11.4, 11.4);
    sporeAuraGeo.translate(0, 5.2, 0);
    this.bossSporeAuraMat = new THREE.MeshBasicMaterial({
      map: getVorgrathHazardSpriteTexture('spore_aura', 0),
      transparent: true,
      alphaTest: 0.35,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.geometries.push(sporeAuraGeo);
    this.materials.push(this.saplingSpriteMat, this.bossSpriteMat, this.bossSporeAuraMat);

    this.saplingSpriteMesh = new THREE.Mesh(saplingSpriteGeo, this.saplingSpriteMat);
    this.saplingSpriteMesh.castShadow = true;
    syncSpriteShadowMaterial(this.saplingSpriteMesh, this.saplingSpriteMat.map!);
    this.saplingTrunkPivot.add(this.saplingSpriteMesh);

    this.bossSporeAuraMesh = new THREE.Mesh(sporeAuraGeo, this.bossSporeAuraMat);
    this.bossSporeAuraMesh.visible = false;
    this.giantBodyPivot.add(this.bossSporeAuraMesh);

    this.bossSpriteMesh = new THREE.Mesh(bossSpriteGeo, this.bossSpriteMat);
    this.bossSpriteMesh.castShadow = true;
    this.bossSpriteMesh.visible = false;
    syncSpriteShadowMaterial(this.bossSpriteMesh, this.bossSpriteMat.map!);
    this.giantBodyPivot.add(this.bossSpriteMesh);

    this.setBuriedPose(0);
  }

  private buildConnectedSapling(
    rootWoodMat: THREE.Material,
    saplingLeafMat: THREE.Material,
    mossMat: THREE.Material,
  ): THREE.Mesh {
    const tetherCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -3.2, 0),
      new THREE.Vector3(0.14, -1.6, -0.08),
      new THREE.Vector3(-0.08, 0, 0.04),
      new THREE.Vector3(0.1, 0.85, -0.05),
      new THREE.Vector3(-0.03, 1.72, 0.04),
    ]);
    const sapTrunkGeo = new THREE.TubeGeometry(tetherCurve, 14, 0.16, 7, false);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.45, 0.22, 0.18),
      new THREE.Vector3(0.88, 0.02, 0.42),
    ]);
    const sapArmGeo = new THREE.TubeGeometry(armCurve, 8, 0.075, 6, false);
    const canopyGeo = new THREE.DodecahedronGeometry(0.36, 0);
    const twigGeo = new THREE.CylinderGeometry(0.025, 0.055, 0.58, 5);
    const shutterGeo = new THREE.CylinderGeometry(0.175, 0.185, 0.56, 6, 1, false, 0, Math.PI);
    const sapEyeGeo = new THREE.SphereGeometry(0.038, 6, 6);
    this.geometries.push(sapTrunkGeo, sapArmGeo, canopyGeo, twigGeo, shutterGeo, sapEyeGeo);

    this.saplingAnchor.add(this.saplingTrunkPivot);

    const trunkMesh = new THREE.Mesh(sapTrunkGeo, this.barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    this.saplingTrunkPivot.add(trunkMesh);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const rMini = new THREE.Mesh(sapArmGeo, rootWoodMat);
      rMini.position.set(0, 0.14, 0);
      rMini.rotation.set(0.35, a, -0.45);
      rMini.scale.setScalar(0.62);
      rMini.castShadow = true;
      this.saplingTrunkPivot.add(rMini);
      this.saplingSurfaceRoots.push(rMini);
    }

    this.saplingHeadPivot.position.set(-0.03, 1.72, 0.04);
    this.saplingTrunkPivot.add(this.saplingHeadPivot);

    const canopyMain = new THREE.Mesh(canopyGeo, saplingLeafMat);
    canopyMain.position.set(0, 0.34, 0);
    canopyMain.scale.set(1.95, 1.25, 1.88);
    canopyMain.castShadow = true;

    const canopySide = new THREE.Mesh(canopyGeo, mossMat);
    canopySide.position.set(-0.34, 0.2, 0.2);
    canopySide.scale.set(1.38, 0.96, 1.32);
    canopySide.castShadow = true;

    const canopyCrown = new THREE.Mesh(canopyGeo, mossMat);
    canopyCrown.position.set(0.28, 0.44, -0.18);
    canopyCrown.scale.set(1.18, 0.88, 1.15);
    canopyCrown.castShadow = true;

    const twig1 = new THREE.Mesh(twigGeo, rootWoodMat);
    twig1.position.set(0.18, 0.04, 0.08);
    twig1.rotation.z = -0.62;
    const twig2 = new THREE.Mesh(twigGeo, rootWoodMat);
    twig2.position.set(-0.2, 0.08, -0.06);
    twig2.rotation.z = 0.56;

    this.saplingHeadPivot.add(canopyMain, canopySide, canopyCrown, twig1, twig2);

    this.saplingBarkShutterL.position.set(0, 1.36, 0.06);
    const shutL = new THREE.Mesh(shutterGeo, this.barkMat);
    shutL.rotation.y = Math.PI * 0.5;
    this.saplingBarkShutterL.add(shutL);

    this.saplingBarkShutterR.position.set(0, 1.36, 0.06);
    const shutR = new THREE.Mesh(shutterGeo, this.barkMat);
    shutR.rotation.y = -Math.PI * 0.5;
    this.saplingBarkShutterR.add(shutR);

    this.saplingEyesGroup.position.set(0, 1.38, 0.19);
    const sEyeL = new THREE.Mesh(sapEyeGeo, this.saplingEyeMat);
    sEyeL.position.set(-0.065, 0, 0);
    const sEyeR = new THREE.Mesh(sapEyeGeo, this.saplingEyeMat);
    sEyeR.position.set(0.065, 0, 0);
    this.saplingEyesGroup.add(sEyeL, sEyeR);
    this.saplingEyesGroup.visible = false;

    this.saplingTrunkPivot.add(
      this.saplingBarkShutterL,
      this.saplingBarkShutterR,
      this.saplingEyesGroup,
    );

    this.saplingLeftArmPivot.position.set(-0.12, 1.15, 0.02);
    const leftArm = new THREE.Mesh(sapArmGeo, rootWoodMat);
    leftArm.scale.set(-1, 1, 1);
    leftArm.castShadow = true;
    this.saplingLeftArmPivot.add(leftArm);
    this.saplingLeftArmPivot.visible = false;
    this.saplingLeftArmPivot.scale.setScalar(0.001);

    this.saplingRightArmPivot.position.set(0.12, 1.18, 0.02);
    const rightArm = new THREE.Mesh(sapArmGeo, rootWoodMat);
    rightArm.castShadow = true;
    this.saplingRightArmPivot.add(rightArm);
    this.saplingRightArmPivot.visible = false;
    this.saplingRightArmPivot.scale.setScalar(0.001);

    this.saplingTrunkPivot.add(this.saplingLeftArmPivot, this.saplingRightArmPivot);

    return trunkMesh;
  }

  private setBuriedPose(emergence: number): void {
    const buriedDepth = -9.2;
    const currentY = lerpNumber(buriedDepth, 0, emergence);
    this.giantBodyPivot.position.y = currentY;

    const bodyVisible = emergence > 0.01;
    this.pelvisPivot.children.forEach((child) => {
      if (child !== this.torsoPivot) child.visible = bodyVisible;
    });
    this.torsoPivot.children.forEach((child) => {
      if (child !== this.saplingAnchor) child.visible = bodyVisible;
    });

    // Pre-trigger: disguised colossal ancient tree (~3.8x scaled = ~9.2m tall with full canopy & ground roots)
    // Smoothly morphs & fuses into Vorgrath's left shoulder tether without any abrupt pop-swap!
    const anchorTargetY = lerpNumber(6.15, 2.58, smoothstep(0.0, 1.0, emergence));
    const anchorTargetX = lerpNumber(-0.05, -1.16, smoothstep(0.2, 1.0, emergence));
    const anchorTargetZ = lerpNumber(0.06, -0.46, smoothstep(0.2, 1.0, emergence));
    const disguiseScale = lerpNumber(3.75, 1.0, smoothstep(0.06, 0.88, emergence));
    this.saplingAnchor.position.set(anchorTargetX, anchorTargetY, anchorTargetZ);
    this.saplingAnchor.rotation.z = lerpNumber(0, 0.36, smoothstep(0.25, 1.0, emergence));
    this.saplingAnchor.rotation.x = lerpNumber(0, -0.18, smoothstep(0.25, 1.0, emergence));
    this.saplingTrunkPivot.scale.setScalar(disguiseScale);
    this.saplingTetherMesh.visible = true;
    this.saplingSpriteMesh.visible = emergence < 0.36;
    this.bossSpriteMesh.visible = emergence > 0.14;
    if (!this.bossSpriteMesh.visible) {
      this.bossSporeAuraMesh.visible = false;
    }
  }

  spawnDebrisBurst(
    originX: number,
    originY: number,
    originZ: number,
    count: number,
    speed: number,
  ): void {
    let spawned = 0;
    for (let i = 0; i < DEBRIS_COUNT && spawned < count; i++) {
      const d = this.debrisState[i];
      if (!d.active) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 2.4;
        d.x = originX + Math.cos(a) * r;
        d.y = originY + Math.random() * 0.4;
        d.z = originZ + Math.sin(a) * r;
        d.vx = Math.cos(a) * (1.2 + Math.random() * speed);
        d.vy = 2.8 + Math.random() * (speed * 1.45);
        d.vz = Math.sin(a) * (1.2 + Math.random() * speed);
        d.rx = Math.random() * 6;
        d.ry = Math.random() * 6;
        d.scale = 0.45 + Math.random() * 1.15;
        d.active = true;
        spawned++;
      }
    }
  }

  updateDebris(simDt: number): void {
    let anyChanged = false;
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = this.debrisState[i];
      if (!d.active) continue;
      anyChanged = true;
      d.vy -= 13.5 * simDt;
      d.x += d.vx * simDt;
      d.y += d.vy * simDt;
      d.z += d.vz * simDt;
      d.rx += simDt * 5;
      d.ry += simDt * 4;

      if (d.y < -0.2) {
        d.active = false;
        this._dummy.position.set(0, -50, 0);
        this._dummy.scale.setScalar(0);
      } else {
        this._dummy.position.set(d.x, d.y, d.z);
        this._dummy.rotation.set(d.rx, d.ry, 0);
        this._dummy.scale.setScalar(d.scale);
      }
      this._dummy.updateMatrix();
      this.debrisInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    if (anyChanged) {
      this.debrisInstanced.instanceMatrix.needsUpdate = true;
    }

    if (this.shockwaveLife > 0) {
      this.shockwaveLife = Math.max(0, this.shockwaveLife - simDt * 1.35);
      const t = 1 - this.shockwaveLife;
      this.shockwaveRing.visible = this.shockwaveLife > 0;
      this.shockwaveRing.scale.setScalar(1 + t * 6.5);
      (this.shockwaveRing.material as THREE.MeshBasicMaterial).opacity = this.shockwaveLife * 0.72;
    }
  }

  triggerSlamShockwave(localX: number, localZ: number): void {
    this.shockwaveRing.position.set(localX, 0.06, localZ);
    this.shockwaveRing.scale.setScalar(1);
    this.shockwaveRing.visible = true;
    this.shockwaveLife = 1.0;
    this.spawnDebrisBurst(localX, 0.25, localZ, 56, 5.8);
  }

  private updateWrithingRoots(elapsedTime: number, intensity: number): void {
    const speed = 1.6 + intensity * 2.2;
    const amp = 0.045 + intensity * 0.065;
    for (let i = 0; i < this.writhingRoots.length; i++) {
      const wr = this.writhingRoots[i];
      wr.mesh.rotation.x = Math.sin(elapsedTime * speed + wr.phase) * amp;
      wr.mesh.rotation.z = Math.cos(elapsedTime * (speed * 0.85) + wr.phase) * amp;
    }
  }

  applyCutsceneFrame(frame: CutsceneFrameState, elapsedTime: number, simDt: number): void {
    this.updateDebris(simDt);
    this.updateWrithingRoots(elapsedTime, frame.roarIntensity + frame.barricadeChannel * 0.5);

    // 1. Small Tree pre-cutscene -> Cena 2 progressive awakening
    const barkOpen = frame.saplingBarkOpen;
    this.saplingBarkShutterL.rotation.y = -barkOpen * 1.15;
    this.saplingBarkShutterR.rotation.y = barkOpen * 1.15;
    this.saplingBarkShutterL.position.x = -barkOpen * 0.09;
    this.saplingBarkShutterR.position.x = barkOpen * 0.09;

    this.saplingEyesGroup.visible = frame.saplingEyesGlow > 0.02;
    this.saplingEyeMat.emissiveIntensity = frame.saplingEyesGlow * 2.8;

    const armGrow = frame.saplingArmGrow;
    if (armGrow > 0.01) {
      this.saplingLeftArmPivot.visible = true;
      this.saplingRightArmPivot.visible = true;
      this.saplingLeftArmPivot.scale.setScalar(armGrow);
      this.saplingRightArmPivot.scale.setScalar(armGrow);
      this.saplingLeftArmPivot.rotation.z = lerpNumber(
        0.95,
        -0.35 - frame.saplingLunge * 0.25,
        armGrow,
      );
      this.saplingRightArmPivot.rotation.z = lerpNumber(
        -0.95,
        0.35 + frame.saplingLunge * 0.25,
        armGrow,
      );
      this.saplingLeftArmPivot.rotation.x = lerpNumber(0, 0.52, armGrow);
      this.saplingRightArmPivot.rotation.x = lerpNumber(0, 0.52, armGrow);
    } else {
      this.saplingLeftArmPivot.visible = false;
      this.saplingRightArmPivot.visible = false;
      this.saplingLeftArmPivot.scale.setScalar(0.001);
      this.saplingRightArmPivot.scale.setScalar(0.001);
    }

    const tremble =
      frame.stage === 'sapling_awakens' || frame.stage === 'ground_rupture'
        ? Math.sin(elapsedTime * 38) * 0.04
        : frame.stage === 'forest_trees_bow'
          ? Math.sin(elapsedTime * 16) * 0.015
          : 0;
    const idleSway = frame.stage === 'idle' ? Math.sin(elapsedTime * 1.15) * 0.024 : 0;
    this.saplingTrunkPivot.position.x = tremble;
    this.saplingTrunkPivot.position.y =
      frame.stage === 'sapling_awakens' ? frame.saplingLunge * 0.26 : 0;
    this.saplingTrunkPivot.position.z =
      frame.stage === 'sapling_awakens' ? frame.saplingLunge * 0.38 : 0;
    this.saplingTrunkPivot.rotation.x =
      frame.stage === 'sapling_awakens' ? frame.saplingLunge * 0.28 : idleSway * 0.5;
    this.saplingTrunkPivot.rotation.z =
      frame.stage === 'sapling_awakens'
        ? Math.sin(elapsedTime * 7) * 0.11 * frame.saplingAwakenProgress
        : idleSway;
    this.saplingHeadPivot.rotation.x = frame.saplingLunge * 0.22 + idleSway;

    for (let i = 0; i < this.saplingSurfaceRoots.length; i++) {
      this.saplingSurfaceRoots[i].rotation.x =
        0.35 - frame.saplingLunge * 0.28 + (frame.stage === 'sapling_awakens' ? Math.sin(elapsedTime * 8 + i) * 0.12 : 0);
    }

    // 2. Soil plates heave & tilt (Cena 3 & 4)
    const rup = frame.ruptureProgress;
    for (let i = 0; i < this.soilPlates.length; i++) {
      const sp = this.soilPlates[i];
      const heave =
        Math.sin(clampNumber(rup * 1.25 - (i % 4) * 0.08, 0, 1) * Math.PI) * 0.85;
      const pushOut = rup * 1.15;
      sp.mesh.position.set(
        sp.baseX + Math.cos(sp.angle) * pushOut,
        -0.09 + heave * 0.9 + rup * 0.14,
        sp.baseZ + Math.sin(sp.angle) * pushOut,
      );
      sp.mesh.rotation.x = sp.tiltAxisX * (rup * 0.45 + heave * 0.35);
      sp.mesh.rotation.z = sp.tiltAxisZ * (rup * 0.45 + heave * 0.35);
    }

    // 3. Emerging subterranean roots surge up (Cena 3 -> Cena 4)
    const rootRise = smoothstep(0.2, 1.0, rup);
    for (let i = 0; i < this.emergingRoots.length; i++) {
      const rMesh = this.emergingRoots[i];
      rMesh.visible = rootRise > 0.02;
      rMesh.position.y = lerpNumber(-3.6, -0.1, rootRise);
    }

    // 4. Giant Emergence & Articulation (Cena 4)
    this.setBuriedPose(frame.emergenceProgress);

    if (frame.stage === 'ground_rupture' && Math.random() < 0.35) {
      this.spawnDebrisBurst(0, 0.1, 0, 4, 3.2);
    }

    if (frame.stage === 'giant_reveal') {
      const p = frame.stageProgress;
      this.torsoPivot.rotation.x = lerpNumber(0.62, 0.2, smoothstep(0.35, 0.95, p));
      this.leftShoulderPivot.rotation.x = lerpNumber(-1.42, -0.32, smoothstep(0.2, 0.9, p));
      this.rightShoulderPivot.rotation.x = lerpNumber(-1.42, -0.32, smoothstep(0.2, 0.9, p));
      this.leftElbowPivot.rotation.x = lerpNumber(-0.4, -0.75, p);
      this.rightElbowPivot.rotation.x = lerpNumber(-0.4, -0.75, p);
      if (Math.random() < 0.45) {
        this.spawnDebrisBurst(0, 0.3, 0.6, 5, 3.8);
      }
    }

    // 5. Recessed eye cavities & fissures flare, jaw opens, antler horns spread
    this.eyeMat.emissiveIntensity = frame.eyeGlow * 2.45;
    this.fissureMat.emissiveIntensity =
      0.22 + frame.eyeGlow * 0.72 + frame.roarIntensity * 0.65 + frame.barricadeChannel * 0.6;
    this.jawPivot.rotation.x = frame.roarIntensity * 0.52;

    const crownFlare = frame.roarIntensity * 0.22;
    for (let i = 0; i < this.crownBranches.length; i++) {
      const cb = this.crownBranches[i];
      cb.group.rotation.z = cb.baseRotZ + (cb.baseRotZ >= 0 ? 1 : -1) * crownFlare;
    }

    if (frame.stage === 'full_awakening') {
      const p = frame.stageProgress;
      this.headPivot.rotation.y = lerpNumber(-0.45, 0, smoothstep(0.15, 0.5, p));
      this.headPivot.rotation.x = lerpNumber(
        0.24,
        -0.24 * frame.roarIntensity,
        smoothstep(0.35, 0.7, p),
      );
      this.torsoPivot.rotation.x = lerpNumber(0.2, -0.14 * frame.roarIntensity, p);
      this.leftShoulderPivot.rotation.z = lerpNumber(-0.15, -0.85, frame.roarIntensity);
      this.rightShoulderPivot.rotation.z = lerpNumber(0.15, 0.85, frame.roarIntensity);
      this.leftShoulderPivot.rotation.x = lerpNumber(-0.35, -0.65, frame.roarIntensity);
      this.rightShoulderPivot.rotation.x = lerpNumber(-0.35, -0.65, frame.roarIntensity);
    }

    // 6. Stage C: Arena Closure — Vorgrath raises BOTH arms skyward, channels, and slams ground!
    if (frame.stage === 'arena_closure') {
      const p = frame.arenaClosureProgress;
      if (p < 0.31) {
        const lift = smoothstep(0, 0.31, p);
        this.leftShoulderPivot.rotation.x = lerpNumber(-0.35, -2.55, lift);
        this.rightShoulderPivot.rotation.x = lerpNumber(-0.35, -2.55, lift);
        this.leftShoulderPivot.rotation.z = lerpNumber(-0.15, -0.35, lift);
        this.rightShoulderPivot.rotation.z = lerpNumber(0.15, 0.35, lift);
        this.torsoPivot.rotation.x = lerpNumber(0.12, -0.22, lift);
        this.headPivot.rotation.x = lerpNumber(0.15, -0.18, lift);
      } else if (p < 0.44) {
        const slam = smoothstep(0.31, 0.44, p);
        this.leftShoulderPivot.rotation.x = lerpNumber(-2.55, 0.38, slam);
        this.rightShoulderPivot.rotation.x = lerpNumber(-2.55, 0.38, slam);
        this.torsoPivot.rotation.x = lerpNumber(-0.22, 0.44, slam);
        this.headPivot.rotation.x = lerpNumber(-0.18, 0.26, slam);
      } else {
        const recover = smoothstep(0.44, 1.0, p);
        this.leftShoulderPivot.rotation.x = lerpNumber(0.38, -0.35, recover);
        this.rightShoulderPivot.rotation.x = lerpNumber(0.38, -0.35, recover);
        this.torsoPivot.rotation.x = lerpNumber(0.44, 0.14, recover);
        this.headPivot.rotation.x = lerpNumber(0.26, 0.12, recover);
      }
    }

    // 7. Stage D: Cinematic Slam & Slow-Mo Hold -> Title Card
    if (frame.stage === 'cinematic_slam' || frame.stage === 'title_card') {
      const w = frame.slamWindup;
      this.rightClubHead.scale.set(0.95, 1.38, 0.98);
      if (w < 0.58) {
        const lift = smoothstep(0, 0.58, w);
        this.rightShoulderPivot.rotation.x = lerpNumber(-0.35, -2.55, lift);
        this.rightShoulderPivot.rotation.z = lerpNumber(0.2, 0.35, lift);
        this.rightElbowPivot.rotation.x = lerpNumber(-0.6, -0.25, lift);
        this.torsoPivot.rotation.x = lerpNumber(0.14, -0.2, lift);
        this.torsoPivot.rotation.y = lerpNumber(0, -0.32, lift);
      } else {
        const strike = smoothstep(0.58, 0.68, w);
        this.rightShoulderPivot.rotation.x = lerpNumber(-2.55, 0.42, strike);
        this.rightShoulderPivot.rotation.z = lerpNumber(0.35, -0.1, strike);
        this.rightElbowPivot.rotation.x = lerpNumber(-0.25, -0.15, strike);
        this.torsoPivot.rotation.x = lerpNumber(-0.2, 0.42, strike);
        this.torsoPivot.rotation.y = lerpNumber(-0.32, 0.25, strike);
        this.headPivot.rotation.x = lerpNumber(0.1, 0.24, strike);
      }
    } else if (frame.stage === 'return_to_player') {
      const p = frame.stageProgress;
      this.rightShoulderPivot.rotation.x = lerpNumber(0.42, -0.3, p);
      this.rightShoulderPivot.rotation.z = lerpNumber(-0.1, 0.14, p);
      this.torsoPivot.rotation.x = lerpNumber(0.42, 0.14, p);
      this.torsoPivot.rotation.y = lerpNumber(0.25, 0, p);
    }

    // Sync 32px 2D sprite frames during cutscene
    const sapMode: 'normal' | 'awakened' =
      frame.saplingEyesGlow > 0.02 || frame.saplingArmGrow > 0.02 ? 'awakened' : 'normal';
    const sapFrame: 0 | 1 = Math.floor(elapsedTime * 4) % 2 === 0 ? 0 : 1;
    const nextSapKey = `${sapMode}:${sapFrame}`;
    if (nextSapKey !== this.currentSaplingKey) {
      this.currentSaplingKey = nextSapKey;
      const sapTex = getSaplingSpriteTexture(sapMode, sapFrame);
      this.saplingSpriteMat.map = sapTex;
      this.saplingSpriteMat.needsUpdate = true;
      syncSpriteShadowMaterial(this.saplingSpriteMesh, sapTex);
    }

    let nextBossPose: VorgrathSpritePose = 'idle0';
    if (frame.roarIntensity > 0.25) {
      nextBossPose = 'roar';
    } else if (frame.stage === 'arena_closure') {
      nextBossPose = frame.arenaClosureProgress < 0.31 ? 'windup' : frame.arenaClosureProgress < 0.55 ? 'slam' : 'idle0';
    } else if (frame.stage === 'cinematic_slam' || frame.stage === 'title_card') {
      nextBossPose = frame.slamWindup < 0.58 ? 'windup' : 'slam';
    } else {
      nextBossPose = Math.floor(elapsedTime * 2) % 2 === 0 ? 'idle0' : 'idle1';
    }
    this.applyBossSpritePose(nextBossPose, 1);
    this.bossSpriteMat.emissive.setHex(0x8f180d);
    this.bossSpriteMat.emissiveIntensity = frame.roarIntensity * 0.4;
  }

  private applyBossSpritePose(pose: VorgrathSpritePose, phase: 1 | 2 | 3 = this.currentBossPhase): void {
    if (pose !== this.currentBossPose || phase !== this.currentBossPhase) {
      this.currentBossPose = pose;
      this.currentBossPhase = phase;
      const tex = getVorgrathBossSpriteTexture('front', pose, phase);
      this.bossSpriteMat.map = tex;
      this.bossSpriteMat.needsUpdate = true;
      syncSpriteShadowMaterial(this.bossSpriteMesh, tex);
    }
  }

  triggerHitFlash(): void {
    this.hitFlashTimer = 0.09;
    this.spawnDebrisBurst(0, 2.8, 0.8, 12, 3.4);
  }

  syncFromAI(
    ai: VorgrathAIController,
    groundY: number,
    elapsedTime: number,
    simDt: number,
  ): void {
    this.sporeAuraElapsed = elapsedTime;
    this.updateDebris(simDt);
    this.root.position.set(ai.x, groundY, ai.z);
    this.root.rotation.y = ai.yaw;
    this.setBuriedPose(1);

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - simDt);
    }
    this.barkMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xd94826 : 0x000000);
    this.barkMat.emissiveIntensity = this.hitFlashTimer > 0 ? 0.65 : 0;
    this.bossSpriteMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xd94826 : 0x000000);
    this.bossSpriteMat.emissiveIntensity = this.hitFlashTimer > 0 ? 0.85 : 0;

    const phaseScale =
      ai.state === 'defeated'
        ? Math.max(0, 1 - ai.stateTimer / 1.75) * 0.45
        : ai.phase === 1
          ? 0.45
          : ai.phase === 2
            ? 0.85
            : 1.3;
    this.updateWrithingRoots(elapsedTime, phaseScale);

    if (ai.state === 'defeated') {
      this.hideAllWorldHazards();
      this.stateCollapsePose(simDt, ai.stateTimer, elapsedTime);
      this.applyBossSpritePose(ai.stateTimer < 0.45 ? 'hurt' : 'dead', ai.phase);
      this.bossSporeAuraMesh.visible = false;
      return;
    }

    const baseFissure = ai.phase === 1 ? 0.72 : ai.phase === 2 ? 1.25 : 1.95;
    this.eyeMat.emissiveIntensity = ai.phase === 3 ? 3.2 : 2.45;
    this.fissureMat.emissiveIntensity =
      baseFissure + (ai.state === 'telegraph' ? ai.telegraphProgress * 1.1 : 0);

    // Subtle additive hit flinch on head & torso when struck
    const hitRecoil = this.hitFlashTimer > 0 ? Math.sin((this.hitFlashTimer / 0.09) * Math.PI) : 0;

    if (ai.state === 'pursue') {
      const stride = Math.sin(elapsedTime * (3.6 + ai.phase * 0.45));
      this.pelvisPivot.position.y = Math.abs(stride) * 0.08;
      this.pelvisPivot.rotation.set(0, stride * 0.05, -stride * 0.03);
      this.leftLegPivot.rotation.x = stride * 0.38;
      this.rightLegPivot.rotation.x = -stride * 0.38;
      this.torsoPivot.rotation.x = 0.18 + Math.abs(stride) * 0.07 - hitRecoil * 0.08;
      this.torsoPivot.rotation.y = stride * 0.08;
      this.torsoPivot.rotation.z = -stride * 0.05;
      this.headPivot.rotation.set(0.18 - hitRecoil * 0.18, -stride * 0.06, -0.1);
      this.leftShoulderPivot.rotation.set(-stride * 0.3 - 0.24, 0, -0.16);
      this.rightShoulderPivot.rotation.set(stride * 0.28 - 0.18, 0, 0.16);
      this.leftElbowPivot.rotation.x = -0.45;
      this.rightElbowPivot.rotation.x = -0.22;
      this.jawPivot.rotation.x = 0.06 + hitRecoil * 0.18;
    } else if (ai.state === 'phase_shift') {
      const p = clampNumber(ai.stateTimer / Math.max(0.1, ai.stateDuration), 0, 1);
      const pulse = Math.sin(p * Math.PI);
      if (ai.phase >= 3) {
        // Phase 3: violent convulsion, kneeling crunch then towering skyward scream
        const crouch = p < 0.35 ? smoothstep(0, 0.35, p) : 1 - smoothstep(0.35, 0.7, p);
        this.pelvisPivot.position.y = -0.55 * crouch;
        this.leftLegPivot.rotation.x = -0.42 * crouch;
        this.rightLegPivot.rotation.x = -0.42 * crouch;
        this.torsoPivot.rotation.x = lerpNumber(0.42 * crouch, -0.36, smoothstep(0.35, 0.75, p));
        this.torsoPivot.rotation.z = Math.sin(elapsedTime * 22) * 0.09 * pulse;
        this.headPivot.rotation.x = -0.36 * pulse;
        this.jawPivot.rotation.x = 0.68 * pulse;
        this.leftShoulderPivot.rotation.set(-1.35 * pulse, 0, -1.15 * pulse);
        this.rightShoulderPivot.rotation.set(-1.35 * pulse, 0, 1.15 * pulse);
      } else {
        // Phase 2: hunched chest-splitting roar & arm spread
        this.pelvisPivot.position.y = -0.18 * pulse;
        this.leftLegPivot.rotation.x = -0.16 * pulse;
        this.rightLegPivot.rotation.x = 0.14 * pulse;
        this.torsoPivot.rotation.x = -0.26 * pulse;
        this.torsoPivot.rotation.z = 0;
        this.headPivot.rotation.x = -0.28 * pulse;
        this.jawPivot.rotation.x = 0.58 * pulse;
        this.leftShoulderPivot.rotation.set(-0.65 * pulse, 0, -0.95 * pulse);
        this.rightShoulderPivot.rotation.set(-0.65 * pulse, 0, 0.95 * pulse);
      }
      this.fissureMat.emissiveIntensity = 2.8 * pulse + baseFissure;
    } else if (ai.state === 'telegraph' || ai.state === 'execute') {
      const isTelegraph = ai.state === 'telegraph';
      const p = isTelegraph ? ai.telegraphProgress : ai.executeProgress;
      this.applyAttackLimbPose(ai.currentAttack, isTelegraph, p, elapsedTime, ai.boulder.stage);
      if (hitRecoil > 0) {
        this.headPivot.rotation.x -= hitRecoil * 0.14;
        this.jawPivot.rotation.x = Math.max(this.jawPivot.rotation.x, hitRecoil * 0.22);
      }
    } else if (ai.state === 'recover') {
      const p = clampNumber(ai.stateTimer / Math.max(0.1, ai.stateDuration), 0, 1);
      const ease = clampNumber(simDt * 6.5 + p * 0.12, 0, 1);
      this.pelvisPivot.position.y = lerpNumber(this.pelvisPivot.position.y, 0, ease);
      this.pelvisPivot.rotation.x = lerpNumber(this.pelvisPivot.rotation.x, 0, ease);
      this.pelvisPivot.rotation.y = lerpNumber(this.pelvisPivot.rotation.y, 0, ease);
      this.leftLegPivot.rotation.x = lerpNumber(this.leftLegPivot.rotation.x, 0, ease);
      this.rightLegPivot.rotation.x = lerpNumber(this.rightLegPivot.rotation.x, 0, ease);
      this.torsoPivot.rotation.x = lerpNumber(this.torsoPivot.rotation.x, 0.16, ease);
      this.torsoPivot.rotation.y = lerpNumber(this.torsoPivot.rotation.y, 0, ease);
      this.torsoPivot.rotation.z = lerpNumber(this.torsoPivot.rotation.z, 0, ease);
      this.headPivot.rotation.x = lerpNumber(this.headPivot.rotation.x, 0.16 - hitRecoil * 0.14, ease);
      this.headPivot.rotation.y = lerpNumber(this.headPivot.rotation.y, 0, ease);
      this.leftShoulderPivot.rotation.x = lerpNumber(this.leftShoulderPivot.rotation.x, -0.25, ease);
      this.rightShoulderPivot.rotation.x = lerpNumber(this.rightShoulderPivot.rotation.x, -0.25, ease);
      this.leftShoulderPivot.rotation.z = lerpNumber(this.leftShoulderPivot.rotation.z, -0.14, ease);
      this.rightShoulderPivot.rotation.z = lerpNumber(this.rightShoulderPivot.rotation.z, 0.14, ease);
      this.leftElbowPivot.rotation.x = lerpNumber(this.leftElbowPivot.rotation.x, -0.42, ease);
      this.rightElbowPivot.rotation.x = lerpNumber(this.rightElbowPivot.rotation.x, -0.28, ease);
      this.jawPivot.rotation.x = lerpNumber(this.jawPivot.rotation.x, 0.08, ease);
    }

    const fingerCurl =
      ai.currentAttack === 'root_slam' ||
      ai.currentAttack === 'double_crush' ||
      (ai.currentAttack === 'boulder_throw' && ai.boulder.stage === 'lifting')
        ? Math.PI + 0.68
        : ai.currentAttack === 'root_grab' && ai.state === 'telegraph'
          ? Math.PI - 0.15
          : Math.PI + 0.25;
    for (const f of this.rightFingers) f.rotation.x = fingerCurl;
    for (const f of this.leftFingers) f.rotation.x = fingerCurl;

    let spritePose: VorgrathSpritePose = Math.floor(elapsedTime * 2.2) % 2 === 0 ? 'idle0' : 'idle1';
    if (this.hitFlashTimer > 0 && ai.state === 'pursue') {
      spritePose = 'hurt';
    } else if (ai.state === 'phase_shift') {
      spritePose = 'roar';
    } else if (ai.state === 'pursue') {
      spritePose = Math.floor(elapsedTime * 4.4) % 2 === 0 ? 'walk0' : 'walk1';
    } else if (ai.state === 'telegraph') {
      spritePose = ai.currentAttack === 'boulder_throw' && ai.telegraphProgress >= 0.65 ? 'throw' : 'windup';
    } else if (ai.state === 'execute') {
      spritePose =
        ai.currentAttack === 'boulder_throw'
          ? 'throw'
          : ai.currentAttack === 'thorn_rain' || ai.currentAttack === 'forest_prison' || ai.currentAttack === 'trunk_rain'
            ? 'roar'
            : 'slam';
    }
    this.applyBossSpritePose(spritePose, ai.phase);

    const showAura = ai.phase >= 2 && this.bossSpriteMesh.visible;
    this.bossSporeAuraMesh.visible = showAura;
    if (showAura) {
      const auraFrame: 0 | 1 = Math.floor(elapsedTime * 3.5) % 2 === 0 ? 0 : 1;
      const auraTex = getVorgrathHazardSpriteTexture('spore_aura', auraFrame);
      if (this.bossSporeAuraMat.map !== auraTex) {
        this.bossSporeAuraMat.map = auraTex;
        this.bossSporeAuraMat.needsUpdate = true;
      }
      this.bossSporeAuraMat.opacity = ai.phase === 3 ? 0.72 : 0.45;
    }

    const boltFrame: 0 | 1 = Math.floor(elapsedTime * 10) % 2 === 0 ? 0 : 1;
    const boltTex = getVorgrathHazardSpriteTexture('thorn_bolt', boltFrame);
    if (this.projectileSpriteMat.map !== boltTex) {
      this.projectileSpriteMat.map = boltTex;
      this.projectileSpriteMat.needsUpdate = true;
    }

    const waveFrame: 0 | 1 = Math.floor(elapsedTime * 8) % 2 === 0 ? 0 : 1;
    const waveTex = getVorgrathHazardSpriteTexture('earth_wave', waveFrame);
    if (this.earthWaveSpriteMat.map !== waveTex) {
      this.earthWaveSpriteMat.map = waveTex;
      this.earthWaveSpriteMat.needsUpdate = true;
    }

    const boulderFrame: 0 | 1 = ai.boulder.stage === 'airborne' && Math.floor(elapsedTime * 12) % 2 === 1 ? 1 : 0;
    const boulderTex = getVorgrathHazardSpriteTexture('boulder_proj', boulderFrame);
    if (this.boulderSpriteMat.map !== boulderTex) {
      this.boulderSpriteMat.map = boulderTex;
      this.boulderSpriteMat.needsUpdate = true;
      syncSpriteShadowMaterial(this.boulderSpriteMesh, boulderTex);
    }

    this.syncWorldHazards(ai, groundY, simDt);
  }

  updateBillboard(cameraPos: THREE.Vector3): void {
    if (this.saplingSpriteMesh.visible) {
      orientBillboardY(this.saplingSpriteMesh, cameraPos);
    }
    if (this.bossSpriteMesh.visible) {
      const { dir, flipX } = resolveBillboardDirection(
        this.root.rotation.y,
        this.root.position.x,
        this.root.position.z,
        cameraPos.x,
        cameraPos.z,
      );
      const tex = getVorgrathBossSpriteTexture(dir, this.currentBossPose, this.currentBossPhase);
      if (this.bossSpriteMat.map !== tex) {
        this.bossSpriteMat.map = tex;
        this.bossSpriteMat.needsUpdate = true;
        syncSpriteShadowMaterial(this.bossSpriteMesh, tex);
      }
      orientBillboardY(this.bossSpriteMesh, cameraPos, flipX, 1);
      if (this.bossSporeAuraMesh.visible) {
        orientBillboardY(this.bossSporeAuraMesh, cameraPos, Math.floor(this.sporeAuraElapsed * 2) % 2 === 1, 1);
      }
    }
    for (let i = 0; i < this.projectilePool.length; i++) {
      const pMesh = this.projectilePool[i];
      if (pMesh.visible) {
        orientBillboardY(pMesh, cameraPos);
      }
    }
    for (let i = 0; i < this.hazardPool.length; i++) {
      const vis = this.hazardPool[i];
      if (vis.group.visible && vis.spikeGroup.visible) {
        for (let c = 0; c < vis.spikeGroup.children.length; c++) {
          const spikePlane = vis.spikeGroup.children[c];
          orientBillboardY(spikePlane, cameraPos, c === 2, c === 0 ? 1.05 : 0.78);
        }
      }
    }
    for (let i = 0; i < this.wavePool.length; i++) {
      const wg = this.wavePool[i];
      if (wg.visible) {
        for (let c = 0; c < wg.children.length; c++) {
          const wavePlane = wg.children[c];
          orientBillboardY(wavePlane, cameraPos, c === 2, c === 1 ? 1.12 : 0.92);
        }
      }
    }
    if (this.boulderSpriteMesh.visible) {
      orientBillboardY(this.boulderSpriteMesh, cameraPos);
    }
  }

  private applyAttackLimbPose(
    attackId: VorgrathAIController['currentAttack'],
    isTelegraph: boolean,
    p: number,
    elapsedTime: number,
    boulderStage: VorgrathAIController['boulder']['stage'],
  ): void {
    // Baseline neutral stance defaults per frame so leftover tilts never bleed between distinct attacks
    this.pelvisPivot.position.y = 0;
    this.pelvisPivot.rotation.set(0, 0, 0);
    this.leftLegPivot.rotation.set(0, 0, 0);
    this.rightLegPivot.rotation.set(0, 0, 0);
    this.torsoPivot.rotation.z = 0;
    this.headPivot.rotation.set(0.18, 0, -0.1);

    switch (attackId) {
      case 'root_slam': {
        // 1. Heavy vertical overhead right-arm crushing slam with deep knee plant
        if (isTelegraph) {
          this.pelvisPivot.position.y = lerpNumber(0, 0.12, p);
          this.leftLegPivot.rotation.x = lerpNumber(0, -0.24, p);
          this.rightLegPivot.rotation.x = lerpNumber(0, 0.22, p);
          this.torsoPivot.rotation.x = lerpNumber(0.14, -0.26, p);
          this.torsoPivot.rotation.y = lerpNumber(0, -0.18, p);
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, -2.62, p), 0, lerpNumber(0.14, 0.28, p));
          this.rightElbowPivot.rotation.x = lerpNumber(-0.3, -0.14, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, 0.22, p), 0, -0.35);
          this.jawPivot.rotation.x = lerpNumber(0.05, 0.38, p);
        } else {
          const s = clampNumber(p * 1.9, 0, 1);
          this.pelvisPivot.position.y = lerpNumber(0.12, -0.42, s);
          this.leftLegPivot.rotation.x = -0.36 * s;
          this.rightLegPivot.rotation.x = 0.28 * s;
          this.torsoPivot.rotation.x = lerpNumber(-0.26, 0.56, s);
          this.torsoPivot.rotation.y = lerpNumber(-0.18, 0.15, s);
          this.rightShoulderPivot.rotation.set(lerpNumber(-2.62, 0.54, s), 0, lerpNumber(0.28, -0.08, s));
          this.rightElbowPivot.rotation.x = lerpNumber(-0.14, -0.26, s);
          this.leftShoulderPivot.rotation.set(0.32 * s, 0, -0.45);
          this.jawPivot.rotation.x = lerpNumber(0.38, 0.12, s);
        }
        break;
      }

      case 'colossal_sweep': {
        // 2. Wide horizontal backhand sweep across clearing
        if (isTelegraph) {
          this.pelvisPivot.position.y = -0.22 * p;
          this.leftLegPivot.rotation.x = 0.22 * p;
          this.rightLegPivot.rotation.x = -0.28 * p;
          this.torsoPivot.rotation.y = lerpNumber(0, 0.96, p);
          this.torsoPivot.rotation.x = lerpNumber(0.14, 0.28, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, -0.88, p), 0, lerpNumber(-0.14, -1.62, p));
          this.leftElbowPivot.rotation.x = lerpNumber(-0.4, -0.08, p);
          this.rightShoulderPivot.rotation.set(-0.15, 0, 0.52 * p);
          this.jawPivot.rotation.x = 0.24 * p;
        } else {
          this.pelvisPivot.position.y = -0.24;
          this.leftLegPivot.rotation.x = -0.25;
          this.rightLegPivot.rotation.x = 0.22;
          this.torsoPivot.rotation.y = lerpNumber(0.96, -1.18, p);
          this.torsoPivot.rotation.x = 0.34;
          this.leftShoulderPivot.rotation.set(-0.78, 0, lerpNumber(-1.62, 0.38, p));
          this.leftElbowPivot.rotation.x = lerpNumber(-0.08, -0.45, p);
          this.rightShoulderPivot.rotation.set(0.35 * p, 0, 0.45);
        }
        break;
      }

      case 'double_crush': {
        // 3. Alternating left smash -> heavy right overhead crush with hip weight shift
        if (isTelegraph) {
          this.torsoPivot.rotation.y = lerpNumber(0, 0.28, p);
          this.torsoPivot.rotation.x = lerpNumber(0.14, -0.22, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, -2.32, p), 0, -0.22);
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, -1.55, p), 0, 0.22);
          this.leftElbowPivot.rotation.x = -0.22;
          this.rightElbowPivot.rotation.x = -0.35;
        } else if (p < 0.5) {
          const b1 = p * 2;
          this.torsoPivot.rotation.y = lerpNumber(0.28, -0.34, b1);
          this.torsoPivot.rotation.x = lerpNumber(-0.22, 0.36, b1);
          this.leftShoulderPivot.rotation.set(lerpNumber(-2.32, 0.45, b1), 0, -0.1);
          this.rightShoulderPivot.rotation.set(lerpNumber(-1.55, -2.58, b1), 0, 0.26);
          this.leftLegPivot.rotation.x = -0.26 * b1;
        } else {
          const b2 = (p - 0.5) * 2;
          this.torsoPivot.rotation.y = lerpNumber(-0.34, 0.3, b2);
          this.torsoPivot.rotation.x = lerpNumber(0.36, 0.52, b2);
          this.leftShoulderPivot.rotation.set(lerpNumber(0.45, -0.25, b2), 0, -0.25);
          this.rightShoulderPivot.rotation.set(lerpNumber(-2.58, 0.52, b2), 0, 0.08);
          this.rightLegPivot.rotation.x = -0.32 * b2;
        }
        break;
      }

      case 'trunk_charge': {
        // 4. Low bull-like hunch, head lowered like a battering ram, arms swept back then driving gallop
        if (isTelegraph) {
          this.pelvisPivot.position.y = lerpNumber(0, -0.45, p);
          this.leftLegPivot.rotation.x = lerpNumber(0, -0.42, p);
          this.rightLegPivot.rotation.x = lerpNumber(0, 0.35, p);
          this.torsoPivot.rotation.x = lerpNumber(0.14, 0.62, p);
          this.headPivot.rotation.x = lerpNumber(0.15, -0.42, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, 0.72, p), 0, -0.42);
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, 0.72, p), 0, 0.42);
          this.jawPivot.rotation.x = 0.28 * p;
        } else {
          const rushStride = Math.sin(elapsedTime * 16);
          this.pelvisPivot.position.y = -0.38 + Math.abs(rushStride) * 0.14;
          this.torsoPivot.rotation.x = 0.66;
          this.torsoPivot.rotation.z = rushStride * 0.08;
          this.headPivot.rotation.x = -0.45;
          this.leftLegPivot.rotation.x = rushStride * 0.62;
          this.rightLegPivot.rotation.x = -rushStride * 0.62;
          this.leftShoulderPivot.rotation.set(-0.54 + rushStride * 0.22, 0, -0.45);
          this.rightShoulderPivot.rotation.set(-0.54 - rushStride * 0.22, 0, 0.45);
        }
        break;
      }

      case 'root_grab': {
        // 5. Predatory forward lunge with splayed root-claws snatching inward toward player
        if (isTelegraph) {
          this.pelvisPivot.position.y = -0.25 * p;
          this.leftLegPivot.rotation.x = -0.3 * p;
          this.rightLegPivot.rotation.x = 0.3 * p;
          this.torsoPivot.rotation.x = lerpNumber(0.14, 0.34, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, -1.25, p), 0, lerpNumber(-0.14, -0.92, p));
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, -1.25, p), 0, lerpNumber(0.14, 0.92, p));
          this.leftElbowPivot.rotation.x = lerpNumber(-0.4, -0.82, p);
          this.rightElbowPivot.rotation.x = lerpNumber(-0.25, -0.78, p);
          this.headPivot.rotation.x = 0.05;
          this.jawPivot.rotation.x = lerpNumber(0.08, 0.44, p);
        } else {
          const snap = clampNumber(p * 1.9, 0, 1);
          this.pelvisPivot.position.y = lerpNumber(-0.25, -0.08, snap);
          this.torsoPivot.rotation.x = lerpNumber(0.34, 0.52, snap);
          this.leftShoulderPivot.rotation.set(lerpNumber(-1.25, -0.68, snap), 0, lerpNumber(-0.92, 0.24, snap));
          this.rightShoulderPivot.rotation.set(lerpNumber(-1.25, -0.68, snap), 0, lerpNumber(0.92, -0.24, snap));
          this.leftElbowPivot.rotation.x = lerpNumber(-0.82, -1.08, snap);
          this.rightElbowPivot.rotation.x = lerpNumber(-0.78, -1.04, snap);
          this.jawPivot.rotation.x = lerpNumber(0.44, 0.05, snap);
        }
        break;
      }

      case 'boulder_throw': {
        // 6. Distinct 4-stage boulder animation: plunge & anchor -> rip from soil -> heavy shoulder heave -> torso twist throw
        if (isTelegraph) {
          if (p < 0.38) {
            // Stage A: Bend down & plunge giant right claw deep into soil, left arm braces ground
            const dig = smoothstep(0, 0.38, p);
            this.pelvisPivot.position.y = lerpNumber(0, -0.58, dig);
            this.leftLegPivot.rotation.x = lerpNumber(0, -0.45, dig);
            this.rightLegPivot.rotation.x = lerpNumber(0, 0.38, dig);
            this.torsoPivot.rotation.x = lerpNumber(0.16, 0.88, dig);
            this.torsoPivot.rotation.y = lerpNumber(0, -0.28, dig);
            this.rightShoulderPivot.rotation.set(lerpNumber(-0.2, -0.68, dig), 0, lerpNumber(0.14, 0.08, dig));
            this.rightElbowPivot.rotation.x = lerpNumber(-0.28, -0.14, dig);
            this.leftShoulderPivot.rotation.set(lerpNumber(-0.2, -0.42, dig), 0, lerpNumber(-0.14, -0.48, dig));
            this.headPivot.rotation.x = lerpNumber(0.18, 0.32, dig);
            this.jawPivot.rotation.x = lerpNumber(0.08, 0.24, dig);
          } else if (p < 0.68) {
            // Stage B: Anchor legs & strain to wrench the boulder up from earth
            const rip = smoothstep(0.38, 0.68, p);
            const strainShake = Math.sin(elapsedTime * 34) * 0.035;
            this.pelvisPivot.position.y = lerpNumber(-0.58, -0.32, rip);
            this.leftLegPivot.rotation.x = lerpNumber(-0.45, -0.32, rip);
            this.rightLegPivot.rotation.x = lerpNumber(0.38, 0.25, rip);
            this.torsoPivot.rotation.x = lerpNumber(0.88, 0.42, rip) + strainShake;
            this.torsoPivot.rotation.y = lerpNumber(-0.28, -0.42, rip);
            this.rightShoulderPivot.rotation.set(lerpNumber(-0.68, -1.35, rip), 0, lerpNumber(0.08, 0.36, rip));
            this.rightElbowPivot.rotation.x = lerpNumber(-0.14, -0.78, rip);
            this.leftShoulderPivot.rotation.set(-0.55, 0, -0.58);
            this.jawPivot.rotation.x = lerpNumber(0.24, 0.48, rip);
          } else {
            // Stage C: Heavy overhead/shoulder hoist showing boulder's crushing weight
            const heave = smoothstep(0.68, 1.0, p);
            this.pelvisPivot.position.y = lerpNumber(-0.32, -0.12, heave);
            this.leftLegPivot.rotation.x = lerpNumber(-0.32, -0.18, heave);
            this.rightLegPivot.rotation.x = lerpNumber(0.25, 0.28, heave);
            this.torsoPivot.rotation.x = lerpNumber(0.42, -0.14, heave);
            this.torsoPivot.rotation.y = lerpNumber(-0.42, -0.74, heave);
            this.torsoPivot.rotation.z = lerpNumber(0, -0.16, heave);
            this.rightShoulderPivot.rotation.set(lerpNumber(-1.35, -2.35, heave), 0, lerpNumber(0.36, 0.56, heave));
            this.rightElbowPivot.rotation.x = lerpNumber(-0.78, -0.64, heave);
            this.leftShoulderPivot.rotation.set(lerpNumber(-0.55, -0.95, heave), 0, lerpNumber(-0.58, -0.36, heave));
            this.headPivot.rotation.x = lerpNumber(0.26, -0.12, heave);
            this.jawPivot.rotation.x = 0.52;
          }
        } else if (p < 0.34) {
          // Stage D1: Explosive windup coil before release
          const w = smoothstep(0, 0.34, p);
          this.torsoPivot.rotation.x = lerpNumber(-0.14, -0.28, w);
          this.torsoPivot.rotation.y = lerpNumber(-0.74, -0.98, w);
          this.torsoPivot.rotation.z = -0.18;
          this.rightShoulderPivot.rotation.set(lerpNumber(-2.35, -2.62, w), 0, 0.62);
          this.rightElbowPivot.rotation.x = -0.52;
          this.leftShoulderPivot.rotation.set(-0.98, 0, -0.55);
          this.jawPivot.rotation.x = 0.56;
        } else {
          // Stage D2: Whip torso forward & hurl boulder -> follow-through brace
          const whip = smoothstep(0.34, 0.64, p);
          this.pelvisPivot.position.y = lerpNumber(-0.1, -0.3, whip);
          this.leftLegPivot.rotation.x = lerpNumber(-0.2, 0.34, whip);
          this.rightLegPivot.rotation.x = lerpNumber(0.28, -0.28, whip);
          this.torsoPivot.rotation.x = lerpNumber(-0.28, 0.44, whip);
          this.torsoPivot.rotation.y = lerpNumber(-0.98, 0.58, whip);
          this.torsoPivot.rotation.z = lerpNumber(-0.18, 0.14, whip);
          this.rightShoulderPivot.rotation.set(lerpNumber(-2.62, 0.48, whip), 0, lerpNumber(0.62, -0.22, whip));
          this.rightElbowPivot.rotation.x = lerpNumber(-0.52, -0.18, whip);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.98, 0.38, whip), 0, -0.45);
          this.jawPivot.rotation.x = lerpNumber(0.56, 0.18, whip);
          void boulderStage;
        }
        break;
      }

      case 'root_lance': {
        // 7. Wide braced squat plunging BOTH clenched fists downward into soil to drive sequential spikes forward
        if (isTelegraph) {
          this.pelvisPivot.position.y = lerpNumber(0, -0.35, p);
          this.leftLegPivot.rotation.x = -0.35 * p;
          this.rightLegPivot.rotation.x = 0.25 * p;
          this.torsoPivot.rotation.x = lerpNumber(0.14, -0.18, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, -1.78, p), 0, lerpNumber(-0.14, -0.52, p));
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, -1.78, p), 0, lerpNumber(0.14, 0.52, p));
          this.leftElbowPivot.rotation.x = -0.88 * p;
          this.rightElbowPivot.rotation.x = -0.88 * p;
          this.jawPivot.rotation.x = 0.26 * p;
        } else {
          const s = clampNumber(p * 2.2, 0, 1);
          const pulse = Math.sin(p * Math.PI * 4) * 0.08;
          this.pelvisPivot.position.y = -0.46;
          this.leftLegPivot.rotation.x = -0.42;
          this.rightLegPivot.rotation.x = 0.32;
          this.torsoPivot.rotation.x = lerpNumber(-0.18, 0.64, s) + pulse;
          this.leftShoulderPivot.rotation.set(lerpNumber(-1.78, 0.34, s), 0, -0.28);
          this.rightShoulderPivot.rotation.set(lerpNumber(-1.78, 0.34, s), 0, 0.28);
          this.leftElbowPivot.rotation.x = -0.35;
          this.rightElbowPivot.rotation.x = -0.35;
          this.headPivot.rotation.x = 0.34;
        }
        break;
      }

      case 'thorn_rain': {
        // 8. Arches spine backward, aims antler crown forward & fires rapid volley with shoulder convulsions
        if (isTelegraph) {
          this.torsoPivot.rotation.x = lerpNumber(0.14, -0.38, p);
          this.headPivot.rotation.x = lerpNumber(0.14, -0.48, p);
          this.jawPivot.rotation.x = lerpNumber(0.05, 0.58, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, 0.42, p), 0, lerpNumber(-0.14, -1.15, p));
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, 0.42, p), 0, lerpNumber(0.14, 1.15, p));
          this.leftElbowPivot.rotation.x = -0.95 * p;
          this.rightElbowPivot.rotation.x = -0.95 * p;
        } else {
          const snap = clampNumber(p * 2.4, 0, 1);
          const shake = Math.sin(elapsedTime * 32) * 0.14;
          this.torsoPivot.rotation.x = lerpNumber(-0.38, 0.28, snap);
          this.headPivot.rotation.set(lerpNumber(-0.48, 0.26, snap), shake, -0.1);
          this.jawPivot.rotation.x = 0.54;
          this.leftShoulderPivot.rotation.set(0.32, 0, -1.05 + shake * 0.5);
          this.rightShoulderPivot.rotation.set(0.32, 0, 1.05 - shake * 0.5);
        }
        break;
      }

      case 'forest_prison': {
        // 9. Plants legs, sweeps arms wide outward and pulls skyward to erupt prison root cages
        if (isTelegraph) {
          this.pelvisPivot.position.y = -0.28 * p;
          this.torsoPivot.rotation.x = lerpNumber(0.14, 0.36, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, -0.78, p), 0, lerpNumber(-0.14, -1.42, p));
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, -0.78, p), 0, lerpNumber(0.14, 1.42, p));
          this.leftElbowPivot.rotation.x = -0.45;
          this.rightElbowPivot.rotation.x = -0.45;
          this.jawPivot.rotation.x = 0.3 * p;
        } else {
          const erupt = smoothstep(0, 0.55, p);
          this.pelvisPivot.position.y = lerpNumber(-0.28, 0.08, erupt);
          this.torsoPivot.rotation.x = lerpNumber(0.36, -0.24, erupt);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.78, -2.35, erupt), 0, lerpNumber(-1.42, -0.42, erupt));
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.78, -2.35, erupt), 0, lerpNumber(1.42, 0.42, erupt));
          this.headPivot.rotation.x = -0.32 * erupt;
          this.jawPivot.rotation.x = 0.56 * erupt;
        }
        break;
      }

      case 'root_wave': {
        // 10. Low asymmetrical side-stance raking right club across the dirt to launch ground root-crest
        if (isTelegraph) {
          this.pelvisPivot.position.y = -0.34 * p;
          this.leftLegPivot.rotation.x = 0.32 * p;
          this.rightLegPivot.rotation.x = -0.34 * p;
          this.torsoPivot.rotation.x = lerpNumber(0.14, 0.32, p);
          this.torsoPivot.rotation.y = lerpNumber(0, -0.82, p);
          this.torsoPivot.rotation.z = -0.18 * p;
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, 0.38, p), 0, lerpNumber(0.14, 1.24, p));
          this.rightElbowPivot.rotation.x = -0.25;
          this.leftShoulderPivot.rotation.set(-0.55 * p, 0, -0.68 * p);
        } else {
          const rake = clampNumber(p * 1.65, 0, 1);
          this.pelvisPivot.position.y = -0.36;
          this.torsoPivot.rotation.x = 0.48;
          this.torsoPivot.rotation.y = lerpNumber(-0.82, 0.88, rake);
          this.torsoPivot.rotation.z = lerpNumber(-0.18, 0.18, rake);
          this.rightShoulderPivot.rotation.set(lerpNumber(0.38, -0.92, rake), 0, lerpNumber(1.24, -0.18, rake));
          this.rightElbowPivot.rotation.x = -0.18;
          this.leftShoulderPivot.rotation.set(-0.35, 0, -0.55);
        }
        break;
      }

      case 'trunk_rain': {
        // 11. Phase 3 skyward summoning channel: raises both arms to canopy & yanks logs down sequentially
        if (isTelegraph) {
          this.torsoPivot.rotation.x = lerpNumber(0.14, -0.32, p);
          this.headPivot.rotation.x = lerpNumber(0.14, -0.44, p);
          this.leftShoulderPivot.rotation.set(lerpNumber(-0.25, -2.58, p), 0, lerpNumber(-0.14, -0.38, p));
          this.rightShoulderPivot.rotation.set(lerpNumber(-0.25, -2.58, p), 0, lerpNumber(0.14, 0.38, p));
          this.leftElbowPivot.rotation.x = -0.22;
          this.rightElbowPivot.rotation.x = -0.22;
          this.jawPivot.rotation.x = lerpNumber(0.05, 0.62, p);
        } else {
          const cadence = Math.sin(p * Math.PI * 3);
          this.torsoPivot.rotation.x = -0.22 + cadence * 0.14;
          this.leftShoulderPivot.rotation.set(-2.2 + cadence * 0.72, 0, -0.45);
          this.rightShoulderPivot.rotation.set(-2.2 - cadence * 0.72, 0, 0.45);
          this.headPivot.rotation.x = -0.34;
          this.jawPivot.rotation.x = 0.56;
        }
        break;
      }

      default:
        break;
    }
  }

  private stateCollapsePose(simDt: number, stateTimer: number, elapsedTime = 0): void {
    // Phase 1 defeat: balance stagger -> desperate root/arm brace -> crack glow & debris -> heavy grounded collapse
    const t = clampNumber(stateTimer / 1.95, 0, 1);
    const staggerP = smoothstep(0.0, 0.36, t);
    const kneeBuckle = smoothstep(0.24, 0.72, t);
    const bodyFall = smoothstep(0.38, 0.94, t);
    const ease = clampNumber(simDt * 5.6, 0, 1);

    this.root.visible = true;

    // Periodic stone/bark/root debris bursts while his structure splinters
    if (t < 0.88) {
      this.collapseDebrisTimer += simDt;
      if (this.collapseDebrisTimer >= 0.24) {
        this.collapseDebrisTimer = 0;
        this.spawnDebrisBurst(0, 2.2 * (1 - bodyFall * 0.6), 0.35, 10, 4.4);
      }
    }

    // Ground slam particle shockwave when torso crashes into clearing floor
    if (!this.collapseSlamFired && t >= 0.76) {
      this.collapseSlamFired = true;
      this.triggerSlamShockwave(0, 1.35);
      this.spawnDebrisBurst(0, 0.45, 1.4, 28, 6.2);
    }

    // Sway & try to brace with heavy arms before collapsing forward cleanly without sinking below floor
    const staggerSway = (1 - bodyFall) * Math.sin(elapsedTime * 11.5) * 0.14 * staggerP;
    const braceArm = staggerP * (1 - smoothstep(0.45, 0.9, t));

    this.giantBodyPivot.position.y = lerpNumber(0, -0.68, bodyFall);
    this.pelvisPivot.position.y = lerpNumber(0, -0.62, kneeBuckle);
    this.leftLegPivot.rotation.x = lerpNumber(this.leftLegPivot.rotation.x, -1.18 * kneeBuckle, ease);
    this.rightLegPivot.rotation.x = lerpNumber(this.rightLegPivot.rotation.x, -1.04 * kneeBuckle, ease);
    this.torsoPivot.rotation.x = lerpNumber(
      this.torsoPivot.rotation.x,
      staggerP * 0.32 + 1.36 * bodyFall,
      ease,
    );
    this.torsoPivot.rotation.z = lerpNumber(
      this.torsoPivot.rotation.z,
      staggerSway + 0.16 * bodyFall,
      ease,
    );
    this.headPivot.rotation.x = lerpNumber(this.headPivot.rotation.x, 0.38 * bodyFall, ease);
    this.leftShoulderPivot.rotation.x = lerpNumber(
      this.leftShoulderPivot.rotation.x,
      -0.65 * braceArm - 1.15 * bodyFall,
      ease,
    );
    this.rightShoulderPivot.rotation.x = lerpNumber(
      this.rightShoulderPivot.rotation.x,
      -0.58 * braceArm - 1.32 * bodyFall,
      ease,
    );
    this.leftShoulderPivot.rotation.z = lerpNumber(
      this.leftShoulderPivot.rotation.z,
      -0.55 * braceArm - 0.48 * bodyFall,
      ease,
    );
    this.rightShoulderPivot.rotation.z = lerpNumber(
      this.rightShoulderPivot.rotation.z,
      0.55 * braceArm + 0.42 * bodyFall,
      ease,
    );
    this.jawPivot.rotation.x = lerpNumber(this.jawPivot.rotation.x, 0.28 * braceArm + 0.22 * bodyFall, ease);

    this.eyeMat.emissiveIntensity = lerpNumber(2.45, 0, t);
    // Cracks flare subtly during fracture before settling to ember glow
    const fractureFlare = Math.sin(t * Math.PI) * 1.15;
    this.fissureMat.emissiveIntensity = lerpNumber(1.2, 0.12, t) + fractureFlare;
  }

  applyPostVictoryCrackGlow(crackGlow: number): void {
    const g = clampNumber(crackGlow, 0, 1);
    this.root.visible = true;
    this.fissureMat.emissiveIntensity = 0.06 + g * 4.4;
    this.eyeMat.emissiveIntensity = g * 0.45;
  }

  private syncWorldHazards(ai: VorgrathAIController, groundY: number, simDt: number): void {
    // 1. Pooled Boulder Throw visuals (extraction crater -> rising rock -> spinning airborne -> target ring -> impact burst)
    const b = ai.boulder;
    if (b.stage !== this.lastBoulderStage) {
      if (b.stage === 'extracting') {
        this.spawnDebrisBurst(b.extractX - ai.x, 0.25, b.extractZ - ai.z, 18, 4.2);
      } else if (b.stage === 'impacted') {
        this.boulderImpactLife = 1.0;
        this.boulderImpactRing.position.set(b.x, groundY + 0.08, b.z);
        this.boulderImpactRing.scale.setScalar(1);
        this.boulderImpactRing.visible = true;
        this.spawnDebrisBurst(b.x - ai.x, 0.35, b.z - ai.z, 64, 7.6);
      }
      this.lastBoulderStage = b.stage;
    }

    if (b.active && b.stage !== 'impacted') {
      this.boulderGroup.visible = true;
      this.boulderGroup.position.set(b.x, b.y, b.z);
      this.boulderGroup.rotation.set(b.rotX, ai.lockedFacingYaw * 0.4, b.rotZ);
      const scalePop = b.stage === 'extracting' ? lerpNumber(0.68, 1.0, b.extractProgress) : 1.0;
      this.boulderGroup.scale.setScalar(scalePop);
      this.boulderSpriteMesh.visible = true;
      this.boulderSpriteMesh.position.set(b.x, b.y, b.z);
      this.boulderSpriteMesh.scale.setScalar(scalePop);
    } else {
      this.boulderGroup.visible = false;
      this.boulderSpriteMesh.visible = false;
    }

    if (b.active && (b.stage === 'extracting' || b.stage === 'lifting')) {
      this.boulderCraterGroup.visible = true;
      this.boulderCraterGroup.position.set(b.extractX, groundY + 0.02, b.extractZ);
      const clodPush = 0.25 + b.extractProgress * 0.75;
      for (let c = 0; c < this.boulderCraterClods.length; c++) {
        const cl = this.boulderCraterClods[c];
        cl.mesh.position.set(
          Math.cos(cl.angle) * (1.1 + clodPush * 0.55),
          0.08 + b.extractProgress * 0.12,
          Math.sin(cl.angle) * (1.1 + clodPush * 0.55),
        );
        cl.mesh.rotation.x = Math.sin(cl.angle) * (0.28 + b.extractProgress * 0.35);
      }
    } else {
      this.boulderCraterGroup.visible = false;
    }

    if (b.active && b.stage === 'airborne') {
      this.boulderTargetRing.visible = true;
      this.boulderTargetRing.position.set(b.targetX, groundY + 0.05, b.targetZ);
      this.boulderTargetRing.scale.setScalar(b.impactRadius);
      (this.boulderTargetRing.material as THREE.MeshBasicMaterial).opacity = 0.44;
    } else {
      this.boulderTargetRing.visible = false;
    }

    if (this.boulderImpactLife > 0) {
      this.boulderImpactLife = Math.max(0, this.boulderImpactLife - simDt * 1.45);
      const t = 1 - this.boulderImpactLife;
      this.boulderImpactRing.visible = this.boulderImpactLife > 0;
      this.boulderImpactRing.scale.setScalar(1.2 + t * 5.2);
      (this.boulderImpactRing.material as THREE.MeshBasicMaterial).opacity = this.boulderImpactLife * 0.78;
    } else {
      this.boulderImpactRing.visible = false;
    }

    if (ai.currentAttack === 'colossal_sweep' && (ai.state === 'telegraph' || ai.state === 'execute')) {
      this.sweepArcMesh.visible = true;
      this.sweepArcMesh.position.set(ai.x, groundY + 0.06, ai.z);
      this.sweepArcMesh.rotation.z = -ai.lockedFacingYaw + Math.PI * 0.5;
      const mat = this.sweepArcMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = ai.state === 'telegraph' ? 0.15 + ai.telegraphProgress * 0.42 : 0.65;
    } else {
      this.sweepArcMesh.visible = false;
    }

    for (let i = 0; i < this.hazardPool.length; i++) {
      const vis = this.hazardPool[i];
      const h = ai.hazards[i];
      if (!h) {
        vis.group.visible = false;
        continue;
      }
      vis.group.visible = true;
      vis.group.position.set(h.x, groundY, h.z);

      const ringMat = vis.ring.material as THREE.MeshBasicMaterial;
      vis.ring.scale.setScalar(h.radius);

      if (!h.triggered) {
        const wP = clampNumber(h.warningTimer / Math.max(0.05, h.warningDuration), 0, 1);
        ringMat.color.setHex(
          h.kind === 'root_snare' || h.kind === 'prison_ring' ? 0xe0522c : 0xd93822,
        );
        ringMat.opacity = 0.2 + wP * 0.52;
        vis.spikeGroup.visible = false;
        if (h.kind === 'falling_trunk') {
          vis.trunkMesh.visible = true;
          vis.trunkMesh.position.y = lerpNumber(13.5, 1.1, wP * wP);
        } else {
          vis.trunkMesh.visible = false;
        }
      } else {
        const aP = clampNumber(h.activeTimer / Math.max(0.05, h.activeDuration), 0, 1);
        ringMat.opacity = (1 - aP) * 0.45;
        if (h.kind === 'root_spike' || h.kind === 'root_snare' || h.kind === 'prison_ring') {
          vis.spikeGroup.visible = true;
          const rise = aP < 0.25 ? smoothstep(0, 0.25, aP) : 1 - smoothstep(0.6, 1.0, aP);
          vis.spikeGroup.scale.set(h.radius * 0.55, Math.max(0.05, rise * 1.15), h.radius * 0.55);
          vis.trunkMesh.visible = false;
        } else if (h.kind === 'falling_trunk') {
          vis.spikeGroup.visible = false;
          vis.trunkMesh.visible = true;
          vis.trunkMesh.position.y = 0.48;
        } else {
          vis.spikeGroup.visible = false;
          vis.trunkMesh.visible = false;
        }
      }
    }

    for (let i = 0; i < this.projectilePool.length; i++) {
      const pMesh = this.projectilePool[i];
      const pData = ai.projectiles[i];
      if (!pData) {
        pMesh.visible = false;
        continue;
      }
      pMesh.visible = true;
      pMesh.position.set(pData.x, groundY + pData.y, pData.z);
      pMesh.rotation.y = Math.atan2(pData.vx, pData.vz);
    }

    for (let i = 0; i < this.wavePool.length; i++) {
      const wGroup = this.wavePool[i];
      const wData = ai.waves[i];
      if (!wData) {
        wGroup.visible = false;
        continue;
      }
      wGroup.visible = true;
      wGroup.position.set(wData.x, groundY, wData.z);
      wGroup.rotation.y = Math.atan2(wData.dirX, wData.dirZ);
    }
  }

  hideAllWorldHazards(): void {
    this.sweepArcMesh.visible = false;
    this.boulderGroup.visible = false;
    this.boulderSpriteMesh.visible = false;
    this.boulderCraterGroup.visible = false;
    this.boulderTargetRing.visible = false;
    this.boulderImpactRing.visible = false;
    this.boulderImpactLife = 0;
    this.lastBoulderStage = 'inactive';
    for (const h of this.hazardPool) h.group.visible = false;
    for (const p of this.projectilePool) p.visible = false;
    for (const w of this.wavePool) w.visible = false;
  }

  resetEncounter(): void {
    this.hitFlashTimer = 0;
    this.shockwaveLife = 0;
    this.collapseDebrisTimer = 0;
    this.collapseSlamFired = false;
    this.shockwaveRing.visible = false;
    this.hideAllWorldHazards();
    this.root.visible = true;
    this.root.rotation.set(0, 0, 0);
    this.pelvisPivot.position.set(0, 0, 0);
    this.pelvisPivot.rotation.set(0, 0, 0);
    this.torsoPivot.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0.18, 0, -0.1);
    this.jawPivot.rotation.set(0, 0, 0);
    this.leftShoulderPivot.rotation.set(0, 0, 0);
    this.rightShoulderPivot.rotation.set(0, 0, 0);
    this.leftElbowPivot.rotation.set(0, 0, 0);
    this.rightElbowPivot.rotation.set(0, 0, 0);
    this.leftLegPivot.rotation.set(0, 0, 0);
    this.rightLegPivot.rotation.set(0, 0, 0);
    this.eyeMat.emissiveIntensity = 0;
    this.saplingEyeMat.emissiveIntensity = 0;
    this.fissureMat.emissiveIntensity = 0.22;
    this.saplingEyesGroup.visible = false;
    this.saplingLeftArmPivot.visible = false;
    this.saplingRightArmPivot.visible = false;
    this.saplingBarkShutterL.rotation.y = 0;
    this.saplingBarkShutterR.rotation.y = 0;
    this.saplingBarkShutterL.position.x = 0;
    this.saplingBarkShutterR.position.x = 0;
    this.saplingTrunkPivot.position.set(0, 0, 0);
    this.saplingTrunkPivot.rotation.set(0, 0, 0);
    this.applyBossSpritePose('idle0', 1);
    this.bossSporeAuraMesh.visible = false;
    this.bossSpriteMat.emissive.setHex(0x000000);
    this.bossSpriteMat.emissiveIntensity = 0;
    this.setBuriedPose(0);
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
    if (this.bossSpriteMesh.customDepthMaterial instanceof THREE.Material) {
      this.bossSpriteMesh.customDepthMaterial.dispose();
    }
    if (this.saplingSpriteMesh.customDepthMaterial instanceof THREE.Material) {
      this.saplingSpriteMesh.customDepthMaterial.dispose();
    }
    if (this.boulderSpriteMesh.customDepthMaterial instanceof THREE.Material) {
      this.boulderSpriteMesh.customDepthMaterial.dispose();
    }
  }
}

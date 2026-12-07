import * as THREE from 'three';
import type { ProceduralTextureSet } from '../engine/TextureFactory';
import type { CutsceneFrameState } from '../cutscene/VorgrathCutscene';
import type { VorgrathAIController } from '../boss/VorgrathAI';
import { clampNumber, lerpNumber, smoothstep } from '../math';

const DEBRIS_COUNT = 160;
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
 * Deterministic organic vertex gnarling helper: twists & displaces cylinder/polyhedron geometry
 * so Vorgrath looks sculpted out of ancient, twisted, unnatural living wood rather than clean primitives.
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
    pos.setXYZ(i, x * radialScale, y + Math.sin(x * 2.7 + z * 2.4) * (amp * 0.25), z * radialScale);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Vorgrath, O Deus Enraizado:
 * - Grotesque, unnatural living-wood abomination: hunched asymmetrical twisted trunk with exposed ribs,
 *   deep chest cavity with faint dark-crimson sap fissures, protruding bark thorns & burls, braided tendon roots,
 *   irregular monstrous legs with knee spurs, grotesquely long crooked multi-segment arms with gnarled branch-fingers,
 *   non-human asymmetrical bark-fused head with recessed shadowy eye cavities, split-timber toothed maw,
 *   and asymmetrical dead-wood antler horns draped in moss & dry leaves.
 * - Pre-cutscene: 100% ordinary small forest tree flush on ground (hidden eyes & arms, closed bark).
 * - Cena 2 (sapling_awakens): bark splits, red eyes ignite inside, branch-arms unfold, tilts & lunges.
 * - Cena 4 -> Combat: remains physically tethered to Vorgrath's left upper shoulder via umbilical root.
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

  private readonly leftShoulderPivot = new THREE.Group();
  private readonly leftElbowPivot = new THREE.Group();
  private readonly rightShoulderPivot = new THREE.Group();
  private readonly rightElbowPivot = new THREE.Group();
  private readonly rightClubHead: THREE.Mesh;
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();

  private readonly leftFingers: THREE.Mesh[] = [];
  private readonly rightFingers: THREE.Mesh[] = [];
  private readonly crownBranches: THREE.Group[] = [];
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

  // Pooled 10-attack world visuals
  private readonly hazardPool: HazardVisual[] = [];
  private readonly projectilePool: THREE.Mesh[] = [];
  private readonly wavePool: THREE.Group[] = [];
  private readonly sweepArcMesh: THREE.Mesh;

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

  private hitFlashTimer = 0;
  private shockwaveLife = 0;

  constructor(textures: ProceduralTextureSet) {
    this.root.name = 'VorgrathBoss';
    this.worldEffectsGroup.name = 'VorgrathWorldHazards';

    this.barkMat = new THREE.MeshStandardMaterial({
      color: 0xc8bfb4,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.14,
      roughness: 0.93,
      metalness: 0.03,
      envMapIntensity: 0.42,
    });

    const rootWoodMat = new THREE.MeshStandardMaterial({
      color: 0x7b6d5e,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.13,
      roughness: 0.95,
      metalness: 0.03,
      envMapIntensity: 0.38,
    });

    const cavityMat = new THREE.MeshStandardMaterial({
      color: 0x100c0b,
      roughness: 0.98,
      metalness: 0.02,
    });

    const sapMat = new THREE.MeshStandardMaterial({
      color: 0x1e0907,
      emissive: 0x2a0503,
      emissiveIntensity: 0.18,
      roughness: 0.18,
      metalness: 0.12,
    });

    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x263821,
      roughness: 0.96,
      metalness: 0.01,
    });

    const dryLeafMat = new THREE.MeshStandardMaterial({
      color: 0x2f2016,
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
      color: 0x1c0504,
      emissive: 0x7a120a,
      emissiveIntensity: 0.16,
      roughness: 0.42,
      metalness: 0.08,
    });

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0x140302,
      emissive: 0xb8180e,
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0.05,
    });

    this.saplingEyeMat = new THREE.MeshStandardMaterial({
      color: 0x160403,
      emissive: 0xd91d12,
      emissiveIntensity: 0,
      roughness: 0.2,
    });

    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xd8a86e,
      transparent: true,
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
      color: 0xdd3620,
      transparent: true,
      opacity: 0.55,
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
        new THREE.Vector3(Math.cos(a) * (rLen * 0.48), 1.45 + (i % 2) * 0.5, Math.sin(a) * (rLen * 0.48)),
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

    // Monstrous digitigrade-like irregular root legs with jagged knee spurs
    const thighGeo = gnarlGeometry(new THREE.CylinderGeometry(0.58, 0.42, 2.1, 9, 4), 0.16, 0.35, 1.3);
    const shinGeo = gnarlGeometry(new THREE.CylinderGeometry(0.44, 0.78, 2.05, 9, 4), 0.18, -0.4, 2.7);
    const spurGeo = new THREE.ConeGeometry(0.24, 0.92, 5);
    const footRootGeo = gnarlGeometry(new THREE.ConeGeometry(0.88, 0.8, 7), 0.14, 0.2, 4.1);
    const toeRootGeo = new THREE.ConeGeometry(0.21, 1.05, 5);
    this.geometries.push(thighGeo, shinGeo, spurGeo, footRootGeo, toeRootGeo);

    const buildGiantLeg = (pivot: THREE.Group, x: number, scaleMod: number, kneeCant: number) => {
      pivot.position.set(x, 2.65, 0);
      const thigh = new THREE.Mesh(thighGeo, this.barkMat);
      thigh.position.set(0, -0.82, -0.14);
      thigh.rotation.x = 0.22;
      thigh.rotation.z = kneeCant;
      thigh.scale.set(scaleMod, 1, 1.12);
      thigh.castShadow = true;

      const shin = new THREE.Mesh(shinGeo, rootWoodMat);
      shin.position.set(0, -1.82, 0.14);
      shin.rotation.x = -0.18;
      shin.castShadow = true;

      const kneeSpur = new THREE.Mesh(spurGeo, this.barkMat);
      kneeSpur.position.set(x * 0.08, -1.05, 0.56);
      kneeSpur.rotation.x = Math.PI * 0.22;
      kneeSpur.castShadow = true;

      const foot = new THREE.Mesh(footRootGeo, rootWoodMat);
      foot.position.set(0, -2.42, 0.24);
      foot.castShadow = true;

      pivot.add(thigh, shin, kneeSpur, foot);

      for (let t = -1; t <= 1; t++) {
        const toe = new THREE.Mesh(toeRootGeo, this.barkMat);
        toe.position.set(t * 0.36, -2.56, 0.68);
        toe.rotation.x = Math.PI * 0.45;
        toe.rotation.z = -t * 0.28;
        toe.castShadow = true;
        pivot.add(toe);
      }

      const kneeMoss = new THREE.Mesh(gnarlGeometry(new THREE.DodecahedronGeometry(0.36, 0), 0.18, 0.2, 5.2), mossMat);
      this.geometries.push(kneeMoss.geometry);
      kneeMoss.position.set(x * 0.15, -1.2, 0.44);
      kneeMoss.scale.set(1.1, 0.65, 0.72);
      pivot.add(kneeMoss);

      this.pelvisPivot.add(pivot);
    };
    buildGiantLeg(this.leftLegPivot, -1.08, 1.08, 0.08);
    buildGiantLeg(this.rightLegPivot, 1.04, 0.94, -0.1);

    // Pelvis & Twisted Asymmetrical Torso
    const pelvisGeo = gnarlGeometry(new THREE.DodecahedronGeometry(1.18, 1), 0.18, 0.25, 7.7);
    this.geometries.push(pelvisGeo);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, rootWoodMat);
    pelvisMesh.position.y = 2.7;
    pelvisMesh.scale.set(1.32, 0.9, 1.04);
    pelvisMesh.castShadow = true;
    this.pelvisPivot.add(pelvisMesh);

    this.torsoPivot.position.set(0, 3.25, 0);
    this.pelvisPivot.add(this.torsoPivot);

    // Gnarled trunk shell, deep hollowed chest cavity, exposed rib-slats, burls, dorsal spines & sap streaks
    const coreGeo = gnarlGeometry(new THREE.CylinderGeometry(0.84, 0.62, 2.65, 9, 4), 0.14, 0.4, 3.3);
    const trunkBarkGeo = gnarlGeometry(new THREE.CylinderGeometry(1.48, 1.02, 3.12, 11, 5), 0.2, 0.55, 9.1);
    const ribGeo = gnarlGeometry(new THREE.CylinderGeometry(0.28, 0.42, 3.15, 7, 4), 0.22, 0.35, 6.4);
    const shoulderMassGeo = gnarlGeometry(new THREE.DodecahedronGeometry(1.22, 1), 0.22, 0.3, 4.9);
    const burlGeo = gnarlGeometry(new THREE.DodecahedronGeometry(0.46, 0), 0.24, 0.2, 8.2);
    const dorsalSpineGeo = new THREE.ConeGeometry(0.22, 1.25, 5);
    const sapStreakGeo = new THREE.CylinderGeometry(0.06, 0.12, 1.65, 5);
    this.geometries.push(coreGeo, trunkBarkGeo, ribGeo, shoulderMassGeo, burlGeo, dorsalSpineGeo, sapStreakGeo);

    // Deep dark chest cavity + recessed crimson heartwood core inside splits
    const cavityGeo = new THREE.CylinderGeometry(0.76, 0.55, 1.85, 8);
    this.geometries.push(cavityGeo);
    const chestCavity = new THREE.Mesh(cavityGeo, cavityMat);
    chestCavity.position.set(0.06, 1.48, 0.58);
    chestCavity.scale.set(0.9, 1, 0.65);

    const heartCore = new THREE.Mesh(coreGeo, this.fissureMat);
    heartCore.position.set(0.02, 1.46, 0.24);

    // Hunched twisted outer trunk (noticeably canted & asymmetrical)
    const torsoBark = new THREE.Mesh(trunkBarkGeo, this.barkMat);
    torsoBark.position.set(0.12, 1.54, -0.08);
    torsoBark.scale.set(1.22, 1.04, 0.94);
    torsoBark.rotation.set(0.14, 0.32, -0.08);
    torsoBark.castShadow = true;
    torsoBark.receiveShadow = true;
    this.torsoPivot.add(heartCore, chestCavity, torsoBark);

    // Asymmetric jagged bark ribs framing chest cavity & back
    for (let r = 0; r < 7; r++) {
      const a = (r / 7) * Math.PI * 2 + 0.26;
      const rib = new THREE.Mesh(ribGeo, r % 2 === 0 ? this.barkMat : rootWoodMat);
      rib.position.set(Math.cos(a) * 1.18, 1.52, Math.sin(a) * 0.92);
      rib.rotation.y = -a + 0.15;
      rib.rotation.z = (r % 2 === 0 ? 1 : -1) * 0.18;
      rib.scale.set(0.85 + (r % 3) * 0.22, 0.96 + (r % 2) * 0.16, 0.92);
      rib.castShadow = true;
      this.torsoPivot.add(rib);
    }

    // Protruding bark burls, dorsal spines & dark glossy sap streaks
    for (let b = 0; b < 5; b++) {
      const a = b * 1.25 - 0.5;
      const burl = new THREE.Mesh(burlGeo, b % 2 === 0 ? rootWoodMat : this.barkMat);
      burl.position.set(Math.cos(a) * 1.26, 0.8 + b * 0.42, Math.sin(a) * 0.98);
      burl.scale.set(1.1, 0.85 + (b % 2) * 0.4, 1.2);
      burl.castShadow = true;
      this.torsoPivot.add(burl);
    }

    for (let s = 0; s < 6; s++) {
      const spine = new THREE.Mesh(dorsalSpineGeo, s % 2 === 0 ? this.barkMat : rootWoodMat);
      spine.position.set((s % 2 === 0 ? 0.35 : -0.28), 0.75 + s * 0.42, -0.95 - (s % 2) * 0.18);
      spine.rotation.x = -0.85 - (s % 3) * 0.15;
      spine.rotation.z = (s % 2 === 0 ? -1 : 1) * 0.28;
      spine.scale.setScalar(0.85 + (s % 3) * 0.22);
      spine.castShadow = true;
      this.torsoPivot.add(spine);
    }

    for (let s = 0; s < 3; s++) {
      const sap = new THREE.Mesh(sapStreakGeo, sapMat);
      sap.position.set((s - 1) * 0.45 + 0.12, 1.38 - s * 0.18, 0.94);
      sap.rotation.z = (s - 1) * 0.14;
      this.torsoPivot.add(sap);
    }

    // Grotesquely hunched asymmetrical shoulders (right towering high over left)
    const rightShoulderHump = new THREE.Mesh(shoulderMassGeo, rootWoodMat);
    rightShoulderHump.position.set(1.26, 2.95, -0.18);
    rightShoulderHump.scale.set(1.28, 1.15, 1.08);
    rightShoulderHump.castShadow = true;

    const leftShoulderHump = new THREE.Mesh(shoulderMassGeo, this.barkMat);
    leftShoulderHump.position.set(-1.18, 2.42, -0.22);
    leftShoulderHump.scale.set(1.06, 0.84, 0.98);
    leftShoulderHump.castShadow = true;

    const backMoss = new THREE.Mesh(shoulderMassGeo, mossMat);
    backMoss.position.set(-0.38, 2.68, -0.88);
    backMoss.scale.set(1.22, 0.56, 0.68);

    const chestDryLeaves = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), dryLeafMat);
    this.geometries.push(chestDryLeaves.geometry);
    chestDryLeaves.position.set(0.92, 3.05, 0.48);
    chestDryLeaves.scale.set(1.35, 0.55, 0.85);

    this.torsoPivot.add(rightShoulderHump, leftShoulderHump, backMoss, chestDryLeaves);

    // Living writhing tendon-roots coiled tightly around waist, chest, neck, and shoulders
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      const tendrilCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.9, 0.05, Math.sin(a) * 0.8),
        new THREE.Vector3(Math.cos(a + 0.65) * 1.48, 1.2 + (i % 2) * 0.48, Math.sin(a + 0.65) * 1.18),
        new THREE.Vector3(Math.cos(a + 1.25) * 1.7, 2.3 + (i % 3) * 0.36, Math.sin(a + 1.25) * 1.02),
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

    // 4. Disproportionately Long, Crooked Arms with Multi-Twig Articulated Branch-Fingers
    const upperArmGeo = gnarlGeometry(new THREE.CylinderGeometry(0.48, 0.34, 2.45, 8, 4), 0.18, 0.45, 2.2);
    const forearmGeo = gnarlGeometry(new THREE.CylinderGeometry(0.42, 0.62, 2.65, 8, 4), 0.2, -0.5, 5.5);
    const fingerGeo = gnarlGeometry(new THREE.ConeGeometry(0.11, 1.25, 5, 3), 0.16, 0.35, 8.8);
    const clubHeadGeo = gnarlGeometry(new THREE.DodecahedronGeometry(0.95, 1), 0.22, 0.25, 6.1);
    const shieldBarkGeo = gnarlGeometry(new THREE.BoxGeometry(0.98, 2.0, 0.42, 2, 4, 2), 0.15, 0.15, 3.9);
    this.geometries.push(upperArmGeo, forearmGeo, fingerGeo, clubHeadGeo, shieldBarkGeo);

    // LEFT ARM: Jagged bark-shield & 5 crooked taloned root-fingers
    this.leftShoulderPivot.position.set(-2.1, 2.42, 0.1);
    this.torsoPivot.add(this.leftShoulderPivot);
    const lShoulderBraid = new THREE.Mesh(clubHeadGeo, rootWoodMat);
    lShoulderBraid.scale.set(0.92, 0.85, 0.9);
    lShoulderBraid.castShadow = true;
    const lUpper = new THREE.Mesh(upperArmGeo, this.barkMat);
    lUpper.position.set(-0.08, -1.04, 0.05);
    lUpper.rotation.z = -0.14;
    lUpper.scale.set(1.04, 0.95, 1.06);
    lUpper.castShadow = true;
    this.leftElbowPivot.position.set(-0.18, -2.08, 0.12);
    this.leftShoulderPivot.add(lShoulderBraid, lUpper, this.leftElbowPivot);

    const lLower = new THREE.Mesh(forearmGeo, rootWoodMat);
    lLower.position.y = -1.08;
    lLower.scale.set(1.06, 0.94, 1.04);
    lLower.castShadow = true;
    const lBarkShield = new THREE.Mesh(shieldBarkGeo, this.barkMat);
    lBarkShield.position.set(-0.36, -1.04, 0.14);
    lBarkShield.rotation.y = 0.26;
    lBarkShield.castShadow = true;
    this.leftElbowPivot.add(lLower, lBarkShield);

    for (let f = 0; f < 5; f++) {
      const finger = new THREE.Mesh(fingerGeo, f % 2 === 0 ? this.barkMat : rootWoodMat);
      const offset = (f - 2) * 0.19;
      finger.position.set(offset, -2.3, f === 0 ? 0.34 : 0.14 + (f % 2) * 0.08);
      finger.rotation.x = Math.PI + 0.28 + (f % 2) * 0.18;
      finger.rotation.z = offset * 0.42;
      finger.scale.set(0.95, 0.92 + (f % 3) * 0.16, 0.95);
      finger.castShadow = true;
      this.leftElbowPivot.add(finger);
      this.leftFingers.push(finger);
    }

    // RIGHT ARM: Grotesquely elongated crushing limb extending down near ground with 5 long crooked twigs
    this.rightShoulderPivot.position.set(2.22, 2.86, 0.18);
    this.torsoPivot.add(this.rightShoulderPivot);
    const rShoulderBraid = new THREE.Mesh(clubHeadGeo, rootWoodMat);
    rShoulderBraid.scale.set(1.12, 1.02, 1.05);
    rShoulderBraid.castShadow = true;
    const rUpper = new THREE.Mesh(upperArmGeo, this.barkMat);
    rUpper.position.set(0.1, -1.26, 0.05);
    rUpper.rotation.z = 0.12;
    rUpper.scale.set(1.12, 1.24, 1.12);
    rUpper.castShadow = true;
    this.rightElbowPivot.position.set(0.2, -2.56, 0.14);
    this.rightShoulderPivot.add(rShoulderBraid, rUpper, this.rightElbowPivot);

    const rLower = new THREE.Mesh(forearmGeo, rootWoodMat);
    rLower.position.y = -1.32;
    rLower.scale.set(1.18, 1.22, 1.16);
    rLower.castShadow = true;
    this.rightClubHead = new THREE.Mesh(clubHeadGeo, this.barkMat);
    this.rightClubHead.position.set(0.06, -2.68, 0.14);
    this.rightClubHead.scale.set(0.86, 1.32, 0.9);
    this.rightClubHead.castShadow = true;
    const rMoss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 0), mossMat);
    this.geometries.push(rMoss.geometry);
    rMoss.position.set(0.35, -1.75, -0.18);
    const rThorn = new THREE.Mesh(dorsalSpineGeo, this.barkMat);
    rThorn.position.set(0.46, -2.05, 0.1);
    rThorn.rotation.z = -1.1;
    this.rightElbowPivot.add(rLower, this.rightClubHead, rMoss, rThorn);

    for (let f = 0; f < 5; f++) {
      const finger = new THREE.Mesh(fingerGeo, f % 2 === 0 ? rootWoodMat : this.barkMat);
      const offset = (f - 2) * 0.21;
      finger.position.set(offset, -3.12, f === 0 ? 0.36 : 0.18 + (f % 2) * 0.08);
      finger.rotation.x = Math.PI + 0.32 + (f % 2) * 0.15;
      finger.rotation.z = offset * 0.45;
      finger.scale.set(1.08, 1.18 + (f % 3) * 0.18, 1.08);
      finger.castShadow = true;
      this.rightElbowPivot.add(finger);
      this.rightFingers.push(finger);
    }

    // 5. Non-Human Bark-Fused Asymmetric Head, Recessed Eye Cavities, Split-Timber Maw & Antler Horns
    this.headPivot.position.set(-0.08, 3.08, 0.62);
    this.headPivot.rotation.z = 0.08;
    this.torsoPivot.add(this.headPivot);

    const skullGeo = gnarlGeometry(new THREE.DodecahedronGeometry(0.86, 1), 0.2, 0.3, 1.9);
    const browGeo = gnarlGeometry(new THREE.BoxGeometry(1.36, 0.38, 0.82, 2, 2, 2), 0.16, 0.18, 4.4);
    const socketGeo = new THREE.SphereGeometry(0.22, 8, 8);
    const jawGeo = gnarlGeometry(new THREE.BoxGeometry(0.86, 0.52, 0.78, 2, 2, 2), 0.16, -0.15, 6.7);
    const toothGeo = new THREE.ConeGeometry(0.065, 0.28, 4);
    const eyeGeo = new THREE.SphereGeometry(0.115, 8, 8);
    const neckRootGeo = gnarlGeometry(new THREE.CylinderGeometry(0.72, 0.98, 1.05, 8, 3), 0.18, 0.35, 3.8);
    this.geometries.push(skullGeo, browGeo, socketGeo, jawGeo, toothGeo, eyeGeo, neckRootGeo);

    const neckIntegration = new THREE.Mesh(neckRootGeo, rootWoodMat);
    neckIntegration.position.set(0.06, -0.35, -0.26);
    neckIntegration.rotation.x = 0.28;
    neckIntegration.castShadow = true;

    const skull = new THREE.Mesh(skullGeo, this.barkMat);
    skull.scale.set(0.95, 1.24, 1.12);
    skull.castShadow = true;

    const brow = new THREE.Mesh(browGeo, rootWoodMat);
    brow.position.set(0.04, 0.28, 0.44);
    brow.rotation.set(0.24, 0, -0.09);
    brow.castShadow = true;

    // Deep dark eye sockets concealing subtle recessed crimson eyes
    const leftSocket = new THREE.Mesh(socketGeo, cavityMat);
    leftSocket.position.set(-0.3, 0.02, 0.66);
    leftSocket.scale.set(1.05, 0.82, 0.8);
    const rightSocket = new THREE.Mesh(socketGeo, cavityMat);
    rightSocket.position.set(0.29, 0.11, 0.66);
    rightSocket.scale.set(1.22, 0.96, 0.8);

    const leftEye = new THREE.Mesh(eyeGeo, this.eyeMat);
    leftEye.position.set(-0.3, 0.02, 0.72);
    leftEye.scale.set(0.85, 0.7, 0.65);
    const rightEye = new THREE.Mesh(eyeGeo, this.eyeMat);
    rightEye.position.set(0.29, 0.11, 0.73);
    rightEye.scale.set(1.05, 0.88, 0.68);

    // Split-timber toothed maw
    this.jawPivot.position.set(0, -0.34, 0.16);
    const jaw = new THREE.Mesh(jawGeo, rootWoodMat);
    jaw.position.set(0, -0.15, 0.18);
    jaw.castShadow = true;
    this.jawPivot.add(jaw);

    for (let t = 0; t < 5; t++) {
      const tx = (t - 2) * 0.14;
      const tooth = new THREE.Mesh(toothGeo, this.barkMat);
      tooth.position.set(tx, 0.04, 0.48 - Math.abs(t - 2) * 0.05);
      tooth.rotation.x = -0.15;
      this.jawPivot.add(tooth);
    }

    this.headPivot.add(
      neckIntegration,
      skull,
      brow,
      leftSocket,
      rightSocket,
      this.jawPivot,
      leftEye,
      rightEye,
    );

    // 10 Multi-Directional Jagged Antler-Horn Branches + dry leaf clusters & moss
    const crownCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.36, 0.92, -0.2),
      new THREE.Vector3(0.76, 1.98, 0.24),
    ]);
    const crownGeo = new THREE.TubeGeometry(crownCurve, 10, 0.11, 6, false);
    this.geometries.push(crownGeo);

    for (let i = 0; i < 10; i++) {
      const branchHolder = new THREE.Group();
      const side = i < 5 ? -1 : 1;
      const tier = i % 5;
      branchHolder.position.set(side * (0.22 + tier * 0.13), 0.44 + (tier % 2) * 0.12, -0.2 + tier * 0.1);
      branchHolder.rotation.z = side * (0.28 + tier * 0.24);
      branchHolder.rotation.x = -0.28 + tier * 0.18;
      branchHolder.scale.set(side, 0.85 + tier * 0.18, 1);
      const bMesh = new THREE.Mesh(crownGeo, i % 2 === 0 ? rootWoodMat : this.barkMat);
      bMesh.castShadow = true;
      branchHolder.add(bMesh);
      if (tier % 2 === 1) {
        const leafTuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), dryLeafMat);
        this.geometries.push(leafTuft.geometry);
        leafTuft.position.set(0.45, 1.32, 0.06);
        leafTuft.scale.set(1.25, 0.55, 1.1);
        branchHolder.add(leafTuft);
      }
      this.headPivot.add(branchHolder);
      this.crownBranches.push(branchHolder);
    }

    // 6. THE SMALL TREE (100% ordinary before Cena 2; splits/eyes/arms emerge in Cena 2; tethered forever!)
    this.torsoPivot.add(this.saplingAnchor);
    this.saplingTetherMesh = this.buildConnectedSapling(rootWoodMat, saplingLeafMat, mossMat);

    // 7. Shockwave ring & Pooled 10-Attack World Visuals
    const shockGeo = new THREE.RingGeometry(0.6, 1.45, 32);
    this.geometries.push(shockGeo);
    this.shockwaveRing = new THREE.Mesh(shockGeo, shockMat);
    this.shockwaveRing.rotation.x = -Math.PI / 2;
    this.shockwaveRing.position.y = 0.05;
    this.shockwaveRing.visible = false;
    this.root.add(this.shockwaveRing);

    const sweepGeo = new THREE.RingGeometry(1.6, 6.2, 28, 1, -Math.PI * 0.48, Math.PI * 0.96);
    this.geometries.push(sweepGeo);
    this.sweepArcMesh = new THREE.Mesh(sweepGeo, hazardRingMat.clone());
    this.materials.push(this.sweepArcMesh.material as THREE.Material);
    this.sweepArcMesh.rotation.x = -Math.PI / 2;
    this.sweepArcMesh.visible = false;
    this.worldEffectsGroup.add(this.sweepArcMesh);

    const hRingGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    const spikeGeo = new THREE.ConeGeometry(0.32, 1.95, 6);
    const trunkLogGeo = gnarlGeometry(new THREE.CylinderGeometry(0.46, 0.56, 3.6, 8, 3), 0.14, 0.25, 7.1);
    const thornGeo = new THREE.ConeGeometry(0.18, 0.95, 5);
    const waveCrestGeo = new THREE.BoxGeometry(5.5, 1.2, 0.85);
    this.geometries.push(hRingGeo, spikeGeo, trunkLogGeo, thornGeo, waveCrestGeo);

    for (let i = 0; i < HAZARD_POOL_SIZE; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const ringMat = hazardRingMat.clone();
      this.materials.push(ringMat);
      const ring = new THREE.Mesh(hRingGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;

      const spikeGroup = new THREE.Group();
      for (let s = 0; s < 5; s++) {
        const a = (s / 5) * Math.PI * 2;
        const r = s === 0 ? 0 : 0.65;
        const spike = new THREE.Mesh(spikeGeo, s % 2 === 0 ? rootWoodMat : thornMat);
        spike.position.set(Math.cos(a) * r, 0.85, Math.sin(a) * r);
        spike.rotation.x = (s % 2 === 0 ? 1 : -1) * 0.18;
        spike.rotation.z = (s % 2 === 1 ? 1 : -1) * 0.16;
        spike.castShadow = true;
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

    for (let i = 0; i < PROJ_POOL_SIZE; i++) {
      const proj = new THREE.Mesh(thornGeo, thornMat);
      proj.rotation.x = Math.PI * 0.55;
      proj.castShadow = true;
      proj.visible = false;
      this.worldEffectsGroup.add(proj);
      this.projectilePool.push(proj);
    }

    for (let i = 0; i < WAVE_POOL_SIZE; i++) {
      const wg = new THREE.Group();
      wg.visible = false;
      const crest = new THREE.Mesh(waveCrestGeo, rootWoodMat);
      crest.position.y = 0.45;
      crest.castShadow = true;
      const glow = new THREE.Mesh(waveCrestGeo, thornMat);
      glow.position.y = 0.2;
      glow.scale.set(0.95, 0.55, 0.65);
      wg.add(crest, glow);
      this.worldEffectsGroup.add(wg);
      this.wavePool.push(wg);
    }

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
    canopyMain.position.set(0, 0.28, 0);
    canopyMain.scale.set(1.4, 0.92, 1.35);
    canopyMain.castShadow = true;

    const canopySide = new THREE.Mesh(canopyGeo, mossMat);
    canopySide.position.set(-0.24, 0.15, 0.14);
    canopySide.scale.set(0.95, 0.72, 0.9);
    canopySide.castShadow = true;

    const twig1 = new THREE.Mesh(twigGeo, rootWoodMat);
    twig1.position.set(0.14, 0.04, 0.06);
    twig1.rotation.z = -0.58;
    const twig2 = new THREE.Mesh(twigGeo, rootWoodMat);
    twig2.position.set(-0.15, 0.08, -0.04);
    twig2.rotation.z = 0.52;

    this.saplingHeadPivot.add(canopyMain, canopySide, twig1, twig2);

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

    const anchorTargetY = lerpNumber(5.95, 2.58, smoothstep(0.0, 1.0, emergence));
    const anchorTargetX = lerpNumber(0, -1.14, smoothstep(0.2, 1.0, emergence));
    const anchorTargetZ = lerpNumber(0, -0.46, smoothstep(0.2, 1.0, emergence));
    this.saplingAnchor.position.set(anchorTargetX, anchorTargetY, anchorTargetZ);
    this.saplingAnchor.rotation.z = lerpNumber(0, 0.34, smoothstep(0.25, 1.0, emergence));
    this.saplingAnchor.rotation.x = lerpNumber(0, -0.18, smoothstep(0.25, 1.0, emergence));
    this.saplingTetherMesh.visible = true;
  }

  spawnDebrisBurst(originX: number, originY: number, originZ: number, count: number, speed: number): void {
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
    this.spawnDebrisBurst(localX, 0.25, localZ, 52, 5.8);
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
      this.saplingLeftArmPivot.rotation.z = lerpNumber(0.95, -0.35 - frame.saplingLunge * 0.25, armGrow);
      this.saplingRightArmPivot.rotation.z = lerpNumber(-0.95, 0.35 + frame.saplingLunge * 0.25, armGrow);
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
        : 0;
    this.saplingTrunkPivot.position.x = tremble;
    this.saplingTrunkPivot.position.y =
      frame.stage === 'sapling_awakens' ? frame.saplingLunge * 0.26 : 0;
    this.saplingTrunkPivot.position.z =
      frame.stage === 'sapling_awakens' ? frame.saplingLunge * 0.38 : 0;
    this.saplingTrunkPivot.rotation.x =
      frame.stage === 'sapling_awakens' ? frame.saplingLunge * 0.28 : 0;
    this.saplingTrunkPivot.rotation.z =
      frame.stage === 'sapling_awakens' ? Math.sin(elapsedTime * 7) * 0.11 * frame.saplingAwakenProgress : 0;
    this.saplingHeadPivot.rotation.x = frame.saplingLunge * 0.22;

    for (let i = 0; i < this.saplingSurfaceRoots.length; i++) {
      this.saplingSurfaceRoots[i].rotation.x = 0.35 - frame.saplingLunge * 0.28;
    }

    // 2. Soil plates heave & tilt (Cena 3 & 4)
    const rup = frame.ruptureProgress;
    for (let i = 0; i < this.soilPlates.length; i++) {
      const sp = this.soilPlates[i];
      const heave = Math.sin(clampNumber(rup * 1.25 - (i % 4) * 0.08, 0, 1) * Math.PI) * 0.85;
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
      this.torsoPivot.rotation.x = lerpNumber(0.62, 0.14, smoothstep(0.35, 0.95, p));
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
      0.16 + frame.eyeGlow * 0.72 + frame.roarIntensity * 0.65 + frame.barricadeChannel * 0.6;
    this.jawPivot.rotation.x = frame.roarIntensity * 0.48;

    const crownFlare = frame.roarIntensity * 0.36;
    for (let i = 0; i < this.crownBranches.length; i++) {
      const side = i < 5 ? -1 : 1;
      const tier = i % 5;
      this.crownBranches[i].rotation.z = side * (0.28 + tier * 0.24 + crownFlare);
    }

    if (frame.stage === 'full_awakening') {
      const p = frame.stageProgress;
      this.headPivot.rotation.y = lerpNumber(-0.45, 0, smoothstep(0.15, 0.5, p));
      this.headPivot.rotation.x = lerpNumber(0.22, -0.28 * frame.roarIntensity, smoothstep(0.35, 0.7, p));
      this.torsoPivot.rotation.x = lerpNumber(0.14, -0.18 * frame.roarIntensity, p);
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
        this.torsoPivot.rotation.x = lerpNumber(0.05, -0.26, lift);
        this.headPivot.rotation.x = lerpNumber(0, -0.22, lift);
      } else if (p < 0.44) {
        const slam = smoothstep(0.31, 0.44, p);
        this.leftShoulderPivot.rotation.x = lerpNumber(-2.55, 0.38, slam);
        this.rightShoulderPivot.rotation.x = lerpNumber(-2.55, 0.38, slam);
        this.torsoPivot.rotation.x = lerpNumber(-0.26, 0.42, slam);
        this.headPivot.rotation.x = lerpNumber(-0.22, 0.25, slam);
      } else {
        const recover = smoothstep(0.44, 1.0, p);
        this.leftShoulderPivot.rotation.x = lerpNumber(0.38, -0.35, recover);
        this.rightShoulderPivot.rotation.x = lerpNumber(0.38, -0.35, recover);
        this.torsoPivot.rotation.x = lerpNumber(0.42, 0.08, recover);
        this.headPivot.rotation.x = lerpNumber(0.25, 0, recover);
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
        this.torsoPivot.rotation.x = lerpNumber(0, -0.22, lift);
        this.torsoPivot.rotation.y = lerpNumber(0, -0.32, lift);
      } else {
        const strike = smoothstep(0.58, 0.68, w);
        this.rightShoulderPivot.rotation.x = lerpNumber(-2.55, 0.42, strike);
        this.rightShoulderPivot.rotation.z = lerpNumber(0.35, -0.1, strike);
        this.rightElbowPivot.rotation.x = lerpNumber(-0.25, -0.15, strike);
        this.torsoPivot.rotation.x = lerpNumber(-0.22, 0.42, strike);
        this.torsoPivot.rotation.y = lerpNumber(-0.32, 0.25, strike);
        this.headPivot.rotation.x = lerpNumber(-0.1, 0.2, strike);
      }
    } else if (frame.stage === 'return_to_player') {
      const p = frame.stageProgress;
      this.rightShoulderPivot.rotation.x = lerpNumber(0.42, -0.3, p);
      this.rightShoulderPivot.rotation.z = lerpNumber(-0.1, 0.14, p);
      this.torsoPivot.rotation.x = lerpNumber(0.42, 0.08, p);
      this.torsoPivot.rotation.y = lerpNumber(0.25, 0, p);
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
    this.updateDebris(simDt);
    this.root.position.set(ai.x, groundY, ai.z);
    this.root.rotation.y = ai.yaw;
    this.setBuriedPose(1);

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - simDt);
    }
    this.barkMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xd94826 : 0x000000);
    this.barkMat.emissiveIntensity = this.hitFlashTimer > 0 ? 0.65 : 0;

    const phaseScale = ai.phase === 1 ? 0.45 : ai.phase === 2 ? 0.85 : 1.3;
    this.updateWrithingRoots(elapsedTime, phaseScale);

    if (ai.state === 'defeated') {
      this.hideAllWorldHazards();
      this.stateCollapsePose(simDt, ai.stateTimer);
      return;
    }

    const baseFissure = ai.phase === 1 ? 0.72 : ai.phase === 2 ? 1.25 : 1.95;
    this.eyeMat.emissiveIntensity = ai.phase === 3 ? 3.2 : 2.45;
    this.fissureMat.emissiveIntensity =
      baseFissure + (ai.state === 'telegraph' ? ai.telegraphProgress * 1.1 : 0);

    if (ai.state === 'pursue') {
      const stride = Math.sin(elapsedTime * (3.6 + ai.phase * 0.45));
      this.leftLegPivot.rotation.x = stride * 0.38;
      this.rightLegPivot.rotation.x = -stride * 0.38;
      this.torsoPivot.rotation.x = 0.14 + Math.abs(stride) * 0.07;
      this.torsoPivot.rotation.y = stride * 0.07;
      this.torsoPivot.rotation.z = -stride * 0.04;
      this.headPivot.rotation.set(0.06, -stride * 0.05, 0.08);
      this.leftShoulderPivot.rotation.set(-stride * 0.3 - 0.24, 0, -0.16);
      this.rightShoulderPivot.rotation.set(stride * 0.3 - 0.22, 0, 0.16);
      this.leftElbowPivot.rotation.x = -0.42;
      this.rightElbowPivot.rotation.x = -0.38;
      this.jawPivot.rotation.x = 0.05;
    } else if (ai.state === 'phase_shift') {
      const pulse = Math.sin(clampNumber(ai.stateTimer / Math.max(0.1, ai.stateDuration), 0, 1) * Math.PI);
      this.torsoPivot.rotation.x = -0.28 * pulse;
      this.headPivot.rotation.x = -0.34 * pulse;
      this.jawPivot.rotation.x = 0.55 * pulse;
      this.leftShoulderPivot.rotation.set(-0.65 * pulse, 0, -0.95 * pulse);
      this.rightShoulderPivot.rotation.set(-0.65 * pulse, 0, 0.95 * pulse);
      this.fissureMat.emissiveIntensity = 2.8 * pulse + baseFissure;
    } else if (ai.state === 'telegraph' || ai.state === 'execute') {
      const isTelegraph = ai.state === 'telegraph';
      const p = isTelegraph ? ai.telegraphProgress : ai.executeProgress;
      this.applyAttackLimbPose(ai.currentAttack, isTelegraph, p, elapsedTime);
    } else if (ai.state === 'recover') {
      const p = clampNumber(ai.stateTimer / Math.max(0.1, ai.stateDuration), 0, 1);
      this.torsoPivot.rotation.x = lerpNumber(this.torsoPivot.rotation.x, 0.12, p * 0.35);
      this.torsoPivot.rotation.y = lerpNumber(this.torsoPivot.rotation.y, 0, p * 0.35);
      this.leftShoulderPivot.rotation.x = lerpNumber(this.leftShoulderPivot.rotation.x, -0.25, p * 0.35);
      this.rightShoulderPivot.rotation.x = lerpNumber(this.rightShoulderPivot.rotation.x, -0.25, p * 0.35);
      this.leftShoulderPivot.rotation.z = lerpNumber(this.leftShoulderPivot.rotation.z, -0.14, p * 0.35);
      this.rightShoulderPivot.rotation.z = lerpNumber(this.rightShoulderPivot.rotation.z, 0.14, p * 0.35);
      this.leftElbowPivot.rotation.x = lerpNumber(this.leftElbowPivot.rotation.x, -0.4, p * 0.35);
      this.rightElbowPivot.rotation.x = lerpNumber(this.rightElbowPivot.rotation.x, -0.4, p * 0.35);
      this.jawPivot.rotation.x = 0.08;
    }

    // Articulated finger curl on slams vs splay on sweeps/roars
    const fingerCurl =
      ai.currentAttack === 'root_slam' || ai.currentAttack === 'double_crush'
        ? Math.PI + 0.65
        : Math.PI + 0.25;
    for (const f of this.rightFingers) f.rotation.x = fingerCurl;
    for (const f of this.leftFingers) f.rotation.x = fingerCurl;

    this.syncWorldHazards(ai, groundY);
  }

  private applyAttackLimbPose(
    attackId: VorgrathAIController['currentAttack'],
    isTelegraph: boolean,
    p: number,
    elapsedTime: number,
  ): void {
    switch (attackId) {
      case 'root_slam':
      case 'root_lance':
      case 'root_wave': {
        if (isTelegraph) {
          this.rightShoulderPivot.rotation.x = lerpNumber(-0.25, -2.5, p);
          this.rightElbowPivot.rotation.x = lerpNumber(-0.4, -0.15, p);
          this.torsoPivot.rotation.x = lerpNumber(0.1, -0.24, p);
          this.jawPivot.rotation.x = lerpNumber(0.05, 0.32, p);
        } else {
          const s = clampNumber(p * 1.8, 0, 1);
          this.rightShoulderPivot.rotation.x = lerpNumber(-2.5, 0.48, s);
          this.rightElbowPivot.rotation.x = lerpNumber(-0.15, -0.3, s);
          this.torsoPivot.rotation.x = lerpNumber(-0.24, 0.44, s);
        }
        break;
      }

      case 'colossal_sweep': {
        if (isTelegraph) {
          this.leftShoulderPivot.rotation.z = lerpNumber(-0.14, -1.55, p);
          this.leftShoulderPivot.rotation.x = lerpNumber(-0.25, -0.78, p);
          this.leftElbowPivot.rotation.x = lerpNumber(-0.4, -0.1, p);
          this.torsoPivot.rotation.y = lerpNumber(0, 0.9, p);
        } else {
          this.torsoPivot.rotation.y = lerpNumber(0.9, -1.12, p);
          this.leftShoulderPivot.rotation.z = lerpNumber(-1.55, 0.32, p);
          this.leftElbowPivot.rotation.x = lerpNumber(-0.1, -0.45, p);
        }
        break;
      }

      case 'double_crush': {
        if (isTelegraph) {
          this.leftShoulderPivot.rotation.x = lerpNumber(-0.25, -2.25, p);
          this.rightShoulderPivot.rotation.x = lerpNumber(-0.25, -1.65, p);
          this.torsoPivot.rotation.x = lerpNumber(0.1, -0.22, p);
        } else if (p < 0.5) {
          const b1 = p * 2;
          this.leftShoulderPivot.rotation.x = lerpNumber(-2.25, 0.42, b1);
          this.rightShoulderPivot.rotation.x = lerpNumber(-1.65, -2.55, b1);
        } else {
          const b2 = (p - 0.5) * 2;
          this.rightShoulderPivot.rotation.x = lerpNumber(-2.55, 0.5, b2);
          this.torsoPivot.rotation.x = lerpNumber(-0.15, 0.45, b2);
        }
        break;
      }

      case 'trunk_charge': {
        if (isTelegraph) {
          this.torsoPivot.rotation.x = lerpNumber(0.1, 0.52, p);
          this.headPivot.rotation.x = lerpNumber(0, -0.38, p);
          this.leftShoulderPivot.rotation.x = lerpNumber(-0.25, 0.55, p);
          this.rightShoulderPivot.rotation.x = lerpNumber(-0.25, 0.55, p);
        } else {
          const rushStride = Math.sin(elapsedTime * 16);
          this.torsoPivot.rotation.x = 0.55;
          this.leftLegPivot.rotation.x = rushStride * 0.55;
          this.rightLegPivot.rotation.x = -rushStride * 0.55;
          this.leftShoulderPivot.rotation.x = -0.58;
          this.rightShoulderPivot.rotation.x = -0.58;
        }
        break;
      }

      case 'root_grab':
      case 'forest_prison': {
        if (isTelegraph) {
          this.leftShoulderPivot.rotation.x = lerpNumber(-0.25, -1.72, p);
          this.rightShoulderPivot.rotation.x = lerpNumber(-0.25, -1.72, p);
          this.torsoPivot.rotation.x = lerpNumber(0.1, -0.2, p);
        } else {
          const s = clampNumber(p * 1.7, 0, 1);
          this.leftShoulderPivot.rotation.x = lerpNumber(-1.72, 0.38, s);
          this.rightShoulderPivot.rotation.x = lerpNumber(-1.72, 0.38, s);
          this.torsoPivot.rotation.x = lerpNumber(-0.2, 0.34, s);
        }
        break;
      }

      case 'thorn_rain':
      case 'trunk_rain': {
        if (isTelegraph) {
          this.headPivot.rotation.x = lerpNumber(0, -0.45, p);
          this.jawPivot.rotation.x = lerpNumber(0.05, 0.52, p);
          this.leftShoulderPivot.rotation.z = lerpNumber(-0.14, -0.9, p);
          this.rightShoulderPivot.rotation.z = lerpNumber(0.14, 0.9, p);
        } else {
          const shake = Math.sin(elapsedTime * 28) * 0.14;
          this.headPivot.rotation.y = shake;
          this.jawPivot.rotation.x = 0.48;
          this.torsoPivot.rotation.x = -0.2;
        }
        break;
      }

      default:
        break;
    }
  }

  private stateCollapsePose(simDt: number, stateTimer: number): void {
    const t = clampNumber(stateTimer / 1.5, 0, 1);
    this.giantBodyPivot.position.y = lerpNumber(0, -2.1, t);
    this.torsoPivot.rotation.x = lerpNumber(this.torsoPivot.rotation.x, 1.38, clampNumber(simDt * 4, 0, 1));
    this.eyeMat.emissiveIntensity = lerpNumber(2.45, 0, t);
    this.fissureMat.emissiveIntensity = lerpNumber(1.2, 0, t);
  }

  private syncWorldHazards(ai: VorgrathAIController, groundY: number): void {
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
        ringMat.color.setHex(h.kind === 'root_snare' || h.kind === 'prison_ring' ? 0xe0522c : 0xd93822);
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
    for (const h of this.hazardPool) h.group.visible = false;
    for (const p of this.projectilePool) p.visible = false;
    for (const w of this.wavePool) w.visible = false;
  }

  resetEncounter(): void {
    this.hitFlashTimer = 0;
    this.shockwaveLife = 0;
    this.shockwaveRing.visible = false;
    this.hideAllWorldHazards();
    this.root.rotation.set(0, 0, 0);
    this.torsoPivot.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, 0, 0.08);
    this.jawPivot.rotation.set(0, 0, 0);
    this.leftShoulderPivot.rotation.set(0, 0, 0);
    this.rightShoulderPivot.rotation.set(0, 0, 0);
    this.leftElbowPivot.rotation.set(0, 0, 0);
    this.rightElbowPivot.rotation.set(0, 0, 0);
    this.leftLegPivot.rotation.set(0, 0, 0);
    this.rightLegPivot.rotation.set(0, 0, 0);
    this.eyeMat.emissiveIntensity = 0;
    this.saplingEyeMat.emissiveIntensity = 0;
    this.fissureMat.emissiveIntensity = 0.16;
    this.saplingEyesGroup.visible = false;
    this.saplingLeftArmPivot.visible = false;
    this.saplingRightArmPivot.visible = false;
    this.saplingBarkShutterL.rotation.y = 0;
    this.saplingBarkShutterR.rotation.y = 0;
    this.saplingBarkShutterL.position.x = 0;
    this.saplingBarkShutterR.position.x = 0;
    this.saplingTrunkPivot.position.set(0, 0, 0);
    this.saplingTrunkPivot.rotation.set(0, 0, 0);
    this.setBuriedPose(0);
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

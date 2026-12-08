import * as THREE from 'three';
import type { ProceduralTextureSet } from '../engine/TextureFactory';
import type { PlayerCombatSnapshot } from '../combat/CombatSystem';
import type { IdlePoseState } from '../player/PlayerIdleInteraction';
import { clampNumber, dampNumber, lerpNumber, normalizeAngle, smoothstep } from '../math';
import {
  getWarriorSpriteTexture,
  orientBillboardY,
  resolveBillboardDirection,
  syncSpriteShadowMaterial,
  type SpriteViewElevation,
  type WarriorSpritePose,
} from '../engine/PixelSpriteFactory';

interface WarriorPose {
  rigY: number;
  rigRx: number;
  rigRy: number;
  rigRz: number;
  pelvisRx: number;
  pelvisRy: number;
  pelvisRz: number;
  torsoRx: number;
  torsoRy: number;
  torsoRz: number;
  chestRx: number;
  chestRy: number;
  chestY: number;
  headRx: number;
  headRy: number;
  headRz: number;
  lShoulderRx: number;
  lShoulderRy: number;
  lShoulderRz: number;
  lElbowRx: number;
  lWristRx: number;
  lWristRy: number;
  lWristRz: number;
  rShoulderRx: number;
  rShoulderRy: number;
  rShoulderRz: number;
  rElbowRx: number;
  rWristRx: number;
  rWristRy: number;
  rWristRz: number;
  lHipRx: number;
  lHipRz: number;
  lKneeRx: number;
  lAnkleRx: number;
  rHipRx: number;
  rHipRz: number;
  rKneeRx: number;
  rAnkleRx: number;
  swordRx: number;
  swordRy: number;
  swordRz: number;
  shieldRx: number;
  shieldRy: number;
  shieldRz: number;
  cloakUpperRx: number;
  cloakLowerRx: number;
}

function createNeutralPose(): WarriorPose {
  return {
    rigY: 0,
    rigRx: 0,
    rigRy: 0,
    rigRz: 0,
    pelvisRx: 0,
    pelvisRy: 0,
    pelvisRz: 0,
    torsoRx: 0,
    torsoRy: 0,
    torsoRz: 0,
    chestRx: 0,
    chestRy: 0,
    chestY: 0.24,
    headRx: 0,
    headRy: 0,
    headRz: 0,
    lShoulderRx: 0,
    lShoulderRy: 0,
    lShoulderRz: 0.14,
    lElbowRx: -0.22,
    lWristRx: 0,
    lWristRy: 0,
    lWristRz: 0,
    rShoulderRx: 0,
    rShoulderRy: 0,
    rShoulderRz: -0.14,
    rElbowRx: -0.22,
    rWristRx: 0,
    rWristRy: 0,
    rWristRz: 0,
    lHipRx: 0,
    lHipRz: 0,
    lKneeRx: 0.08,
    lAnkleRx: -0.04,
    rHipRx: 0,
    rHipRz: 0,
    rKneeRx: 0.08,
    rAnkleRx: -0.04,
    swordRx: Math.PI * 0.42,
    swordRy: 0.12,
    swordRz: -0.12,
    shieldRx: 0,
    shieldRy: 0,
    shieldRz: 0,
    cloakUpperRx: 0.14,
    cloakLowerRx: 0.08,
  };
}

/**
 * Procedural Dark-Fantasy Humanoid Warrior with full multi-joint skeletal hierarchy:
 * - Pelvis -> Torso -> Chest -> Head + 2-segment Cloak
 * - Shoulders -> Elbows -> Wrists -> Socketed Greatsword / Back Scabbard + Slash Trail
 * - Hips -> Knees -> Ankles
 * - Expressive, low-attenuation controller: Idle breathing, Walk, Run, Turn pivot,
 *   Stop settle, Natural Jump (Takeoff/Ascent/Apex/Descent/Landing), Pelvis-centered Dodge Roll,
 *   Draw/Sheathe, 3-Hit Light Combo, Heavy Cleave, Hurt, Interact, Death.
 */
export class WarriorModel {
  readonly root = new THREE.Group();
  readonly bodyRig = new THREE.Group();
  readonly pelvisPivot = new THREE.Group();
  readonly torsoPivot = new THREE.Group();
  readonly chestPivot = new THREE.Group();
  readonly headPivot = new THREE.Group();

  readonly leftShoulderPivot = new THREE.Group();
  readonly leftElbowPivot = new THREE.Group();
  readonly leftWristPivot = new THREE.Group();

  readonly rightShoulderPivot = new THREE.Group();
  readonly rightElbowPivot = new THREE.Group();
  readonly rightWristPivot = new THREE.Group();

  readonly leftHipPivot = new THREE.Group();
  readonly leftKneePivot = new THREE.Group();
  readonly leftAnklePivot = new THREE.Group();

  readonly rightHipPivot = new THREE.Group();
  readonly rightKneePivot = new THREE.Group();
  readonly rightAnklePivot = new THREE.Group();

  private readonly cloakUpperPivot = new THREE.Group();
  private readonly cloakLowerPivot = new THREE.Group();

  private readonly backScabbardGroup = new THREE.Group();
  private readonly backScabbardMesh: THREE.Mesh;
  readonly backSwordHiltGroup = new THREE.Group();
  readonly handSwordGroup = new THREE.Group();
  readonly backHammerGroup = new THREE.Group();
  readonly handHammerGroup = new THREE.Group();
  readonly shieldGroup = new THREE.Group();
  readonly worldEffectsGroup = new THREE.Group();
  readonly handPebbleMesh: THREE.Mesh;
  readonly worldPebbleMesh: THREE.Mesh;
  private readonly teluricGroup = new THREE.Group();
  private readonly teluricRingMesh: THREE.Mesh;
  private readonly teluricRingMat: THREE.MeshBasicMaterial;
  private readonly teluricSpikes: THREE.Mesh[] = [];
  private teluricTimer = 0;
  private readonly teluricDuration = 0.92;
  private readonly bladeTrailMesh: THREE.Mesh;
  private readonly bladeTrailMat: THREE.MeshBasicMaterial;
  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly shieldTrimMat: THREE.MeshStandardMaterial;
  private readonly spriteMesh: THREE.Mesh;
  private readonly spriteMat: THREE.MeshStandardMaterial;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly currentPose: WarriorPose = createNeutralPose();
  private readonly targetPose: WarriorPose = createNeutralPose();

  private gaitPhase = 0;
  private prevSpeed = 0;
  private prevActionState: PlayerCombatSnapshot['actionState'] = 'idle';
  private stopSettleTimer = 0;
  private hitFlashTimer = 0;
  private shieldFlashTimer = 0;
  private deathAnimTimer = 0;
  private initializedPose = false;
  private currentSpritePose: WarriorSpritePose = 'idle0';
  private currentSpriteWeapon: 'sword' | 'hammer' = 'sword';
  private currentJumpOffsetY = 0;

  constructor(textures: ProceduralTextureSet) {
    this.root.name = 'DarkWarrior';

    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x3f4652,
      metalness: 0.85,
      roughness: 0.32,
      bumpMap: textures.ironBump,
      bumpScale: 0.012,
    });
    this.armorMat = darkSteelMat;

    const trimmedBronzeMat = new THREE.MeshStandardMaterial({
      color: 0x947958,
      metalness: 0.82,
      roughness: 0.28,
    });
    this.shieldTrimMat = trimmedBronzeMat.clone();
    this.materials.push(this.shieldTrimMat);

    const bladeSteelMat = new THREE.MeshStandardMaterial({
      color: 0xb5bfcf,
      metalness: 0.92,
      roughness: 0.18,
    });

    const weatheredLeatherMat = new THREE.MeshStandardMaterial({
      color: 0x2c221d,
      metalness: 0.08,
      roughness: 0.82,
    });

    const tatteredCloakMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e28,
      metalness: 0.04,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });

    const emberVisorMat = new THREE.MeshStandardMaterial({
      color: 0xff8c42,
      emissive: 0xd95f18,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.1,
    });

    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });

    this.bladeTrailMat = new THREE.MeshBasicMaterial({
      color: 0xe2b47c,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.materials.push(
      darkSteelMat,
      trimmedBronzeMat,
      bladeSteelMat,
      weatheredLeatherMat,
      tatteredCloakMat,
      emberVisorMat,
      shadowMat,
      this.bladeTrailMat,
    );

    const shadowGeo = new THREE.CircleGeometry(0.66, 24);
    this.geometries.push(shadowGeo);
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.015;
    this.root.add(shadowDisc);

    this.root.add(this.bodyRig);

    // Procedural Sword Swing Trail attached to bodyRig
    const trailGeo = new THREE.RingGeometry(0.92, 1.92, 24, 1, -Math.PI * 0.42, Math.PI * 0.92);
    this.geometries.push(trailGeo);
    this.bladeTrailMesh = new THREE.Mesh(trailGeo, this.bladeTrailMat);
    this.bladeTrailMesh.position.set(0, 1.15, 0.22);
    this.bladeTrailMesh.visible = false;
    this.bodyRig.add(this.bladeTrailMesh);

    // 1. Pelvis Root (height = 0.88m above ground — serves as center-of-mass pivot for dodge roll!)
    this.pelvisPivot.position.set(0, 0.88, 0);
    this.bodyRig.add(this.pelvisPivot);

    const pelvisGeo = new THREE.CylinderGeometry(0.205, 0.19, 0.18, 12);
    const beltBuckleGeo = new THREE.BoxGeometry(0.12, 0.09, 0.06);
    const tassetGeo = new THREE.BoxGeometry(0.16, 0.22, 0.04);
    this.geometries.push(pelvisGeo, beltBuckleGeo, tassetGeo);

    const pelvisMesh = new THREE.Mesh(pelvisGeo, weatheredLeatherMat);
    pelvisMesh.castShadow = true;

    const beltBuckle = new THREE.Mesh(beltBuckleGeo, trimmedBronzeMat);
    beltBuckle.position.set(0, 0.01, 0.19);

    const leftTasset = new THREE.Mesh(tassetGeo, darkSteelMat);
    leftTasset.position.set(-0.18, -0.09, 0.11);
    leftTasset.rotation.set(-0.1, 0, 0.18);

    const rightTasset = new THREE.Mesh(tassetGeo, darkSteelMat);
    rightTasset.position.set(0.18, -0.09, 0.11);
    rightTasset.rotation.set(-0.1, 0, -0.18);

    this.pelvisPivot.add(pelvisMesh, beltBuckle, leftTasset, rightTasset);

    // 2. Articulated Legs: Hip -> Knee -> Ankle (Foot)
    const thighGeo = new THREE.CylinderGeometry(0.088, 0.072, 0.42, 10);
    const kneePlateGeo = new THREE.OctahedronGeometry(0.068, 0);
    const greaveGeo = new THREE.CylinderGeometry(0.072, 0.058, 0.4, 10);
    const bootGeo = new THREE.BoxGeometry(0.13, 0.1, 0.24);
    this.geometries.push(thighGeo, kneePlateGeo, greaveGeo, bootGeo);

    const buildLeg = (
      hip: THREE.Group,
      knee: THREE.Group,
      ankle: THREE.Group,
      offsetX: number,
    ) => {
      hip.position.set(offsetX, -0.02, 0);
      const thigh = new THREE.Mesh(thighGeo, weatheredLeatherMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;

      knee.position.set(0, -0.42, 0);
      const kneeCap = new THREE.Mesh(kneePlateGeo, darkSteelMat);
      kneeCap.position.set(0, 0, 0.048);
      kneeCap.scale.set(0.92, 1.12, 0.72);
      kneeCap.castShadow = true;

      const greave = new THREE.Mesh(greaveGeo, darkSteelMat);
      greave.position.y = -0.2;
      greave.castShadow = true;

      ankle.position.set(0, -0.4, 0.02);
      const boot = new THREE.Mesh(bootGeo, weatheredLeatherMat);
      boot.position.set(0, -0.02, 0.04);
      boot.castShadow = true;

      ankle.add(boot);
      knee.add(kneeCap, greave, ankle);
      hip.add(thigh, knee);
      this.pelvisPivot.add(hip);
    };

    buildLeg(this.leftHipPivot, this.leftKneePivot, this.leftAnklePivot, -0.145);
    buildLeg(this.rightHipPivot, this.rightKneePivot, this.rightAnklePivot, 0.145);

    // 3. Lower Torso -> Upper Chest -> Head + Cloak
    this.torsoPivot.position.set(0, 0.08, 0);
    this.pelvisPivot.add(this.torsoPivot);

    const waistGeo = new THREE.CylinderGeometry(0.185, 0.17, 0.22, 10);
    this.geometries.push(waistGeo);
    const waistMesh = new THREE.Mesh(waistGeo, weatheredLeatherMat);
    waistMesh.position.y = 0.11;
    waistMesh.castShadow = true;
    this.torsoPivot.add(waistMesh);

    this.chestPivot.position.set(0, 0.24, 0);
    this.torsoPivot.add(this.chestPivot);

    const chestShape = new THREE.Shape();
    chestShape.moveTo(-0.21, 0);
    chestShape.lineTo(0.21, 0);
    chestShape.lineTo(0.265, 0.36);
    chestShape.lineTo(0.14, 0.45);
    chestShape.lineTo(-0.14, 0.45);
    chestShape.lineTo(-0.265, 0.36);
    chestShape.closePath();

    const cuirassGeo = new THREE.ExtrudeGeometry(chestShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    cuirassGeo.center();
    const gorgetGeo = new THREE.CylinderGeometry(0.135, 0.17, 0.1, 12);
    this.geometries.push(cuirassGeo, gorgetGeo);

    const cuirass = new THREE.Mesh(cuirassGeo, darkSteelMat);
    cuirass.position.set(0, 0.16, 0);
    cuirass.castShadow = true;
    cuirass.receiveShadow = true;

    const gorget = new THREE.Mesh(gorgetGeo, trimmedBronzeMat);
    gorget.position.set(0, 0.39, 0.01);

    this.chestPivot.add(cuirass, gorget);

    // 4. Head
    this.headPivot.position.set(0, 0.44, 0);
    this.chestPivot.add(this.headPivot);

    const helmDomeGeo = new THREE.SphereGeometry(0.135, 14, 12);
    const helmFaceGeo = new THREE.CylinderGeometry(0.118, 0.095, 0.18, 10);
    const crestGeo = new THREE.BoxGeometry(0.032, 0.09, 0.22);
    const visorSlitGeo = new THREE.BoxGeometry(0.14, 0.024, 0.04);
    this.geometries.push(helmDomeGeo, helmFaceGeo, crestGeo, visorSlitGeo);

    const helmDome = new THREE.Mesh(helmDomeGeo, darkSteelMat);
    helmDome.position.y = 0.14;
    helmDome.castShadow = true;

    const helmFace = new THREE.Mesh(helmFaceGeo, darkSteelMat);
    helmFace.position.set(0, 0.06, 0.02);
    helmFace.castShadow = true;

    const helmCrest = new THREE.Mesh(crestGeo, trimmedBronzeMat);
    helmCrest.position.set(0, 0.25, -0.02);

    const visorSlit = new THREE.Mesh(visorSlitGeo, emberVisorMat);
    visorSlit.position.set(0, 0.11, 0.112);

    this.headPivot.add(helmDome, helmFace, helmCrest, visorSlit);

    // 5. Two-segment articulated Cloak
    const cloakUpperShape = new THREE.Shape();
    cloakUpperShape.moveTo(-0.22, 0);
    cloakUpperShape.lineTo(0.22, 0);
    cloakUpperShape.lineTo(0.28, -0.5);
    cloakUpperShape.lineTo(-0.28, -0.5);
    cloakUpperShape.closePath();

    const cloakLowerShape = new THREE.Shape();
    cloakLowerShape.moveTo(-0.28, 0);
    cloakLowerShape.lineTo(0.28, 0);
    cloakLowerShape.lineTo(0.38, -0.56);
    cloakLowerShape.lineTo(0.14, -0.48);
    cloakLowerShape.lineTo(0, -0.62);
    cloakLowerShape.lineTo(-0.16, -0.49);
    cloakLowerShape.lineTo(-0.38, -0.56);
    cloakLowerShape.closePath();

    const cloakUpperGeo = new THREE.ShapeGeometry(cloakUpperShape, 2);
    const cloakLowerGeo = new THREE.ShapeGeometry(cloakLowerShape, 2);
    this.geometries.push(cloakUpperGeo, cloakLowerGeo);

    this.cloakUpperPivot.position.set(0, 0.36, -0.155);
    const cloakUpperMesh = new THREE.Mesh(cloakUpperGeo, tatteredCloakMat);
    cloakUpperMesh.castShadow = true;
    this.cloakUpperPivot.add(cloakUpperMesh);

    this.cloakLowerPivot.position.set(0, -0.49, 0);
    const cloakLowerMesh = new THREE.Mesh(cloakLowerGeo, tatteredCloakMat);
    cloakLowerMesh.castShadow = true;
    this.cloakLowerPivot.add(cloakLowerMesh);
    this.cloakUpperPivot.add(this.cloakLowerPivot);
    this.chestPivot.add(this.cloakUpperPivot);

    // 6. Articulated Arms: Shoulder -> Elbow -> Wrist
    const pauldronGeo = new THREE.SphereGeometry(0.132, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const upperArmGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.29, 10);
    const elbowGuardGeo = new THREE.OctahedronGeometry(0.055, 0);
    const forearmGeo = new THREE.CylinderGeometry(0.062, 0.048, 0.28, 10);
    const gauntletGeo = new THREE.BoxGeometry(0.088, 0.1, 0.09);
    this.geometries.push(pauldronGeo, upperArmGeo, elbowGuardGeo, forearmGeo, gauntletGeo);

    const buildArm = (
      shoulder: THREE.Group,
      elbow: THREE.Group,
      wrist: THREE.Group,
      side: -1 | 1,
    ) => {
      shoulder.position.set(side * 0.265, 0.32, 0);

      const pauldron = new THREE.Mesh(pauldronGeo, darkSteelMat);
      pauldron.position.set(side * 0.015, 0.035, 0);
      pauldron.scale.set(1.06, 0.78, 1.06);
      pauldron.rotation.z = -side * 0.26;
      pauldron.castShadow = true;

      const upperArm = new THREE.Mesh(upperArmGeo, weatheredLeatherMat);
      upperArm.position.y = -0.145;
      upperArm.castShadow = true;

      elbow.position.set(0, -0.29, 0);
      const elbowGuard = new THREE.Mesh(elbowGuardGeo, darkSteelMat);
      elbowGuard.position.set(0, 0, -0.04);
      elbowGuard.castShadow = true;

      const forearm = new THREE.Mesh(forearmGeo, darkSteelMat);
      forearm.position.y = -0.14;
      forearm.castShadow = true;

      wrist.position.set(0, -0.28, 0);
      const gauntlet = new THREE.Mesh(gauntletGeo, trimmedBronzeMat);
      gauntlet.position.set(0, -0.04, 0.01);
      gauntlet.castShadow = true;

      wrist.add(gauntlet);
      elbow.add(elbowGuard, forearm, wrist);
      shoulder.add(pauldron, upperArm, elbow);
      this.chestPivot.add(shoulder);
    };

    buildArm(this.leftShoulderPivot, this.leftElbowPivot, this.leftWristPivot, -1);
    buildArm(this.rightShoulderPivot, this.rightElbowPivot, this.rightWristPivot, 1);

    // 7. Permanent Back Scabbard + Drawn Greatsword socketed inside Right Wrist Gauntlet
    const scabbardGeo = new THREE.BoxGeometry(0.08, 1.05, 0.036);
    const hiltGeo = new THREE.CylinderGeometry(0.018, 0.02, 0.28, 8);
    const guardGeo = new THREE.BoxGeometry(0.28, 0.032, 0.045);
    const pommelGeo = new THREE.OctahedronGeometry(0.036, 0);
    const bladeGeo = new THREE.BoxGeometry(0.075, 1.15, 0.022);
    this.geometries.push(scabbardGeo, hiltGeo, guardGeo, pommelGeo, bladeGeo);

    const scabbard = new THREE.Mesh(scabbardGeo, weatheredLeatherMat);
    this.backScabbardMesh = scabbard;
    this.backScabbardGroup.add(scabbard);
    this.backScabbardGroup.position.set(0.02, 0.08, -0.19);
    this.backScabbardGroup.rotation.z = -0.52;
    this.chestPivot.add(this.backScabbardGroup);

    const backHilt = new THREE.Mesh(hiltGeo, weatheredLeatherMat);
    backHilt.position.y = 0.67;
    const backGuard = new THREE.Mesh(guardGeo, trimmedBronzeMat);
    backGuard.position.y = 0.53;
    const backPommel = new THREE.Mesh(pommelGeo, trimmedBronzeMat);
    backPommel.position.y = 0.82;
    this.backSwordHiltGroup.add(backHilt, backGuard, backPommel);
    this.backScabbardGroup.add(this.backSwordHiltGroup);

    const handHilt = new THREE.Mesh(hiltGeo, weatheredLeatherMat);
    const handGuard = new THREE.Mesh(guardGeo, trimmedBronzeMat);
    handGuard.position.y = 0.14;
    const handPommel = new THREE.Mesh(pommelGeo, trimmedBronzeMat);
    handPommel.position.y = -0.15;
    const handBlade = new THREE.Mesh(bladeGeo, bladeSteelMat);
    handBlade.position.y = 0.74;
    handBlade.castShadow = true;

    this.handSwordGroup.add(handHilt, handGuard, handPommel, handBlade);
    this.handSwordGroup.position.set(0, -0.05, 0.045);
    this.handSwordGroup.visible = false;
    this.rightWristPivot.add(this.handSwordGroup);

    // 7a-bis. Martelo do Deus Enraizado (Stone + Living Root Relic Weapon: Hand & Back)
    const hammerStoneMat = new THREE.MeshStandardMaterial({
      color: 0x4c4d49,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.045,
      roughness: 0.88,
      metalness: 0.14,
      flatShading: true,
    });
    const hammerWoodMat = new THREE.MeshStandardMaterial({
      color: 0x3b281c,
      roughness: 0.9,
      metalness: 0.06,
      flatShading: true,
    });
    const hammerRuneMat = new THREE.MeshStandardMaterial({
      color: 0xffa64d,
      emissive: 0xd96b1f,
      emissiveIntensity: 1.45,
      roughness: 0.35,
      metalness: 0.2,
    });
    const hammerHaftGeo = new THREE.CylinderGeometry(0.025, 0.032, 1.32, 8);
    const hammerHeadCoreGeo = new THREE.BoxGeometry(0.36, 0.28, 0.56);
    const hammerHeadPlateGeo = new THREE.BoxGeometry(0.41, 0.22, 0.12);
    const hammerRuneBandGeo = new THREE.BoxGeometry(0.38, 0.055, 0.34);
    const hammerRootCoilGeo = new THREE.CylinderGeometry(0.018, 0.028, 0.52, 6);
    const hammerCapGeo = new THREE.ConeGeometry(0.11, 0.22, 6);
    this.materials.push(hammerStoneMat, hammerWoodMat, hammerRuneMat);
    this.geometries.push(
      hammerHaftGeo,
      hammerHeadCoreGeo,
      hammerHeadPlateGeo,
      hammerRuneBandGeo,
      hammerRootCoilGeo,
      hammerCapGeo,
    );

    const populateHammerGroup = (target: THREE.Group, isHand: boolean) => {
      const haft = new THREE.Mesh(hammerHaftGeo, hammerWoodMat);
      haft.position.y = isHand ? 0.52 : 0.18;
      haft.castShadow = true;

      const headY = isHand ? 1.12 : 0.78;
      const headCore = new THREE.Mesh(hammerHeadCoreGeo, hammerStoneMat);
      headCore.position.y = headY;
      headCore.castShadow = true;

      const frontStrike = new THREE.Mesh(hammerHeadPlateGeo, hammerStoneMat);
      frontStrike.position.set(0, headY, 0.28);
      frontStrike.castShadow = true;

      const rearStrike = new THREE.Mesh(hammerHeadPlateGeo, hammerStoneMat);
      rearStrike.position.set(0, headY, -0.28);
      rearStrike.castShadow = true;

      const runeBand = new THREE.Mesh(hammerRuneBandGeo, hammerRuneMat);
      runeBand.position.y = headY;

      const topSpike = new THREE.Mesh(hammerCapGeo, hammerStoneMat);
      topSpike.position.y = headY + 0.22;

      const rootLeft = new THREE.Mesh(hammerRootCoilGeo, hammerWoodMat);
      rootLeft.position.set(-0.08, headY - 0.26, 0.06);
      rootLeft.rotation.set(0.24, 0, -0.34);

      const rootRight = new THREE.Mesh(hammerRootCoilGeo, hammerWoodMat);
      rootRight.position.set(0.08, headY - 0.26, -0.06);
      rootRight.rotation.set(-0.24, 0, 0.34);

      const pommel = new THREE.Mesh(pommelGeo, hammerRuneMat);
      pommel.position.y = isHand ? -0.16 : -0.5;

      target.add(
        haft,
        headCore,
        frontStrike,
        rearStrike,
        runeBand,
        topSpike,
        rootLeft,
        rootRight,
        pommel,
      );
    };

    populateHammerGroup(this.handHammerGroup, true);
    this.handHammerGroup.position.set(0, -0.05, 0.045);
    this.handHammerGroup.visible = false;
    this.rightWristPivot.add(this.handHammerGroup);

    populateHammerGroup(this.backHammerGroup, false);
    this.backHammerGroup.position.set(0, 0, -0.02);
    this.backHammerGroup.visible = false;
    this.backScabbardGroup.add(this.backHammerGroup);

    // 7b. Dark-Fantasy Kite Shield mounted on Left Forearm / Wrist Pivot
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(-0.24, 0.28);
    shieldShape.quadraticCurveTo(0, 0.34, 0.24, 0.28);
    shieldShape.lineTo(0.22, -0.04);
    shieldShape.quadraticCurveTo(0.14, -0.26, 0, -0.38);
    shieldShape.quadraticCurveTo(-0.14, -0.26, -0.22, -0.04);
    shieldShape.closePath();

    const shieldBodyGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    shieldBodyGeo.center();
    const shieldBossGeo = new THREE.SphereGeometry(0.082, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const shieldSpineGeo = new THREE.BoxGeometry(0.046, 0.62, 0.048);
    const shieldRimBarGeo = new THREE.BoxGeometry(0.46, 0.04, 0.05);
    this.geometries.push(shieldBodyGeo, shieldBossGeo, shieldSpineGeo, shieldRimBarGeo);

    const shieldPlate = new THREE.Mesh(shieldBodyGeo, darkSteelMat);
    shieldPlate.castShadow = true;
    shieldPlate.receiveShadow = true;

    const shieldBoss = new THREE.Mesh(shieldBossGeo, this.shieldTrimMat);
    shieldBoss.rotation.x = Math.PI * 0.5;
    shieldBoss.position.set(0, 0.06, 0.02);

    const shieldSpine = new THREE.Mesh(shieldSpineGeo, this.shieldTrimMat);
    shieldSpine.position.set(0, -0.02, 0.008);

    const shieldRimBar = new THREE.Mesh(shieldRimBarGeo, this.shieldTrimMat);
    shieldRimBar.position.set(0, 0.27, 0.006);

    const shieldInnerPivot = new THREE.Group();
    // Face +Z in shieldInnerPivot points outward along -X of left forearm
    shieldInnerPivot.rotation.y = -Math.PI * 0.5;
    shieldInnerPivot.add(shieldPlate, shieldBoss, shieldSpine, shieldRimBar);

    this.shieldGroup.add(shieldInnerPivot);
    this.shieldGroup.position.set(-0.072, 0.13, 0.015);
    this.leftWristPivot.add(this.shieldGroup);

    // 8. Pooled 3D Faceted Pebble for secret idle camera throw (hand-held + world ballistic)
    const pebbleGeo = new THREE.DodecahedronGeometry(0.068, 0);
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: 0x6f6c66,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.04,
      roughness: 0.9,
      metalness: 0.06,
      flatShading: true,
    });
    this.geometries.push(pebbleGeo);
    this.materials.push(pebbleMat);

    this.handPebbleMesh = new THREE.Mesh(pebbleGeo, pebbleMat);
    this.handPebbleMesh.position.set(0, -0.075, 0.035);
    this.handPebbleMesh.castShadow = true;
    this.handPebbleMesh.visible = false;
    this.rightWristPivot.add(this.handPebbleMesh);

    this.worldEffectsGroup.name = 'WarriorWorldEffects';
    this.worldPebbleMesh = new THREE.Mesh(pebbleGeo, pebbleMat);
    this.worldPebbleMesh.castShadow = true;
    this.worldPebbleMesh.receiveShadow = true;
    this.worldPebbleMesh.visible = false;
    this.worldEffectsGroup.add(this.worldPebbleMesh);

    // 9. Pooled Golpe Telúrico shockwave & stone-root eruption spikes
    const teluricRingGeo = new THREE.RingGeometry(0.4, 1.35, 32);
    this.teluricRingMat = new THREE.MeshBasicMaterial({
      color: 0xff9e3d,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const spikeStoneGeo = new THREE.ConeGeometry(0.28, 1.45, 5);
    const spikeMat = new THREE.MeshStandardMaterial({
      color: 0x4b4842,
      emissive: 0x7a3d14,
      emissiveIntensity: 0.7,
      roughness: 0.88,
      flatShading: true,
    });
    this.geometries.push(teluricRingGeo, spikeStoneGeo);
    this.materials.push(this.teluricRingMat, spikeMat);

    this.teluricRingMesh = new THREE.Mesh(teluricRingGeo, this.teluricRingMat);
    this.teluricRingMesh.rotation.x = -Math.PI * 0.5;
    this.teluricRingMesh.position.y = 0.08;
    this.teluricGroup.add(this.teluricRingMesh);

    for (let i = 0; i < 9; i++) {
      const spike = new THREE.Mesh(spikeStoneGeo, spikeMat);
      const angle = (i / 9) * Math.PI * 2;
      const dist = i === 0 ? 0.25 : 1.55 + (i % 2) * 1.15;
      spike.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
      spike.rotation.set(
        (Math.sin(angle) * 0.26),
        angle,
        -(Math.cos(angle) * 0.26),
      );
      spike.castShadow = true;
      this.teluricSpikes.push(spike);
      this.teluricGroup.add(spike);
    }
    this.teluricGroup.visible = false;
    this.worldEffectsGroup.add(this.teluricGroup);

    // Hide 3D skeletal sub-meshes from main camera (layer 0) without altering .visible flags used by tests
    this.pelvisPivot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.layers.set(2);
      }
    });

    // 2D 32x32 Pixel-Art Billboard Sprite for Ethra-style 2.5D character rendering
    const spriteGeo = new THREE.PlaneGeometry(1.96, 1.96);
    this.spriteMat = new THREE.MeshStandardMaterial({
      map: getWarriorSpriteTexture('front', 'idle0', 'sword'),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0.08,
    });
    this.geometries.push(spriteGeo);
    this.materials.push(this.spriteMat);
    this.spriteMesh = new THREE.Mesh(spriteGeo, this.spriteMat);
    this.spriteMesh.position.y = 0.96;
    this.spriteMesh.castShadow = true;
    syncSpriteShadowMaterial(this.spriteMesh, this.spriteMat.map!);
    this.root.add(this.spriteMesh);

    this.applyPoseToRig();
  }

  triggerHitFlash(): void {
    this.hitFlashTimer = 0.11;
  }

  triggerShieldFlash(): void {
    this.shieldFlashTimer = 0.18;
  }

  triggerTeluricImpact(x: number, y: number, z: number, yaw: number): void {
    this.teluricTimer = this.teluricDuration;
    this.teluricGroup.position.set(x, y, z);
    this.teluricGroup.rotation.y = yaw;
    this.teluricGroup.visible = true;
  }

  getRightHandWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    out.set(0, -0.08, 0.03);
    return this.rightWristPivot.localToWorld(out);
  }

  getHeadWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    out.set(0, 0.12, 0.05);
    return this.headPivot.localToWorld(out);
  }

  resetPose(): void {
    this.gaitPhase = 0;
    this.prevSpeed = 0;
    this.prevActionState = 'idle';
    this.stopSettleTimer = 0;
    this.hitFlashTimer = 0;
    this.shieldFlashTimer = 0;
    this.deathAnimTimer = 0;
    this.initializedPose = false;
    this.armorMat.emissive.setHex(0x000000);
    this.armorMat.emissiveIntensity = 0;
    this.shieldTrimMat.emissive.setHex(0x000000);
    this.shieldTrimMat.emissiveIntensity = 0;
    this.bladeTrailMesh.visible = false;
    this.bladeTrailMat.opacity = 0;
    this.handPebbleMesh.visible = false;
    this.worldPebbleMesh.visible = false;
    this.teluricTimer = 0;
    this.teluricGroup.visible = false;
    Object.assign(this.currentPose, createNeutralPose());
    Object.assign(this.targetPose, createNeutralPose());
    this.applyPoseToRig();
  }

  getPoseSnapshot(): Readonly<WarriorPose> {
    return this.currentPose;
  }

  update(
    horizontalSpeed: number,
    dt: number,
    elapsedTime: number,
    combat: PlayerCombatSnapshot,
    turnRate = 0,
    idlePose?: IdlePoseState,
  ): void {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.armorMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xa3261b : 0x000000);
      this.armorMat.emissiveIntensity = this.hitFlashTimer > 0 ? 1.15 : 0;
      this.spriteMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xa3261b : 0x000000);
      this.spriteMat.emissiveIntensity = this.hitFlashTimer > 0 ? 1.25 : 0;
    }
    if (this.shieldFlashTimer > 0) {
      this.shieldFlashTimer = Math.max(0, this.shieldFlashTimer - dt);
      this.shieldTrimMat.emissive.setHex(this.shieldFlashTimer > 0 ? 0xffb347 : 0x000000);
      this.shieldTrimMat.emissiveIntensity = this.shieldFlashTimer > 0 ? 1.35 : 0;
      if (this.hitFlashTimer <= 0) {
        this.spriteMat.emissive.setHex(this.shieldFlashTimer > 0 ? 0xffb347 : 0x000000);
        this.spriteMat.emissiveIntensity = this.shieldFlashTimer > 0 ? 1.2 : 0;
      }
    }

    const state = combat.actionState;
    if (state === 'dead') {
      this.deathAnimTimer += dt;
    } else {
      this.deathAnimTimer = 0;
    }

    // Normalize pelvisRx modulo 2*PI as soon as dodge ends so rig never unwinds backward
    if (this.prevActionState === 'dodging' && state !== 'dodging') {
      this.currentPose.pelvisRx = normalizeAngle(this.currentPose.pelvisRx);
    }
    this.prevActionState = state;

    // Weapon visibility switches smoothly between Sword and Martelo do Deus Enraizado
    let showInHand = combat.weaponStance === 'combat_ready';
    if (state === 'drawing') {
      showInHand = combat.drawProgress >= 0.48;
    } else if (state === 'sheathing') {
      showInHand = combat.sheatheProgress < 0.6;
    }
    const usingHammer = combat.equippedWeaponId === 'martelo_deus_enraizado';
    this.backScabbardMesh.visible = !usingHammer;
    this.handSwordGroup.visible = !usingHammer && showInHand;
    this.backSwordHiltGroup.visible = !usingHammer && !showInHand;
    this.handHammerGroup.visible = usingHammer && showInHand;
    this.backHammerGroup.visible = usingHammer && !showInHand;

    // Update Golpe Telúrico pooled stone spikes & shockwave
    if (this.teluricTimer > 0) {
      this.teluricTimer = Math.max(0, this.teluricTimer - dt);
      const p = 1 - this.teluricTimer / this.teluricDuration;
      const expand = smoothstep(0, 0.55, p);
      const fade = 1 - smoothstep(0.38, 1.0, p);
      this.teluricRingMesh.scale.setScalar(0.65 + expand * 3.8);
      this.teluricRingMat.opacity = fade * 0.72;
      const spikeRise =
        p < 0.24 ? smoothstep(0, 0.24, p) : 1 - smoothstep(0.56, 1.0, p);
      for (let i = 0; i < this.teluricSpikes.length; i++) {
        const spike = this.teluricSpikes[i];
        const scaleH = 0.75 + (i % 3) * 0.24;
        spike.scale.set(1, Math.max(0.05, spikeRise * scaleH), 1);
        spike.position.y = -0.5 + spikeRise * 0.92;
      }
      if (this.teluricTimer <= 0) {
        this.teluricGroup.visible = false;
      }
    }

    // Pooled 3D pebble visibility & position (hand vs ground/flight)
    if (idlePose?.active) {
      this.handPebbleMesh.visible = idlePose.pebbleMode === 'in_hand';
      if (idlePose.pebbleMode === 'ground' || idlePose.pebbleMode === 'airborne') {
        this.worldPebbleMesh.visible = true;
        this.worldPebbleMesh.position.set(
          idlePose.pebblePos.x,
          idlePose.pebblePos.y,
          idlePose.pebblePos.z,
        );
        if (idlePose.pebbleMode === 'airborne') {
          this.worldPebbleMesh.rotation.x += dt * 11;
          this.worldPebbleMesh.rotation.z += dt * 8;
        }
      } else {
        this.worldPebbleMesh.visible = false;
      }
    } else {
      this.handPebbleMesh.visible = false;
      this.worldPebbleMesh.visible = false;
    }

    // Detect braking / stopping settle beat
    if (
      combat.isGrounded &&
      this.prevSpeed > 1.8 &&
      horizontalSpeed < 0.75 &&
      (state === 'idle' || state === 'moving')
    ) {
      this.stopSettleTimer = 0.26;
    }
    this.prevSpeed = horizontalSpeed;
    if (this.stopSettleTimer > 0) {
      this.stopSettleTimer = Math.max(0, this.stopSettleTimer - dt);
    }

    // Blade swing trail visual
    this.updateBladeTrail(state, combat.attackProgress, usingHammer);

    const blendRate = this.computeTargetPose(
      horizontalSpeed,
      dt,
      elapsedTime,
      combat,
      showInHand,
      turnRate,
      idlePose,
    );

    if (!this.initializedPose) {
      this.initializedPose = true;
      Object.assign(this.currentPose, this.targetPose);
    } else {
      const c = this.currentPose;
      const t = this.targetPose;
      c.rigY = dampNumber(c.rigY, t.rigY, blendRate, dt);
      c.rigRx = dampNumber(c.rigRx, t.rigRx, blendRate, dt);
      c.rigRy = dampNumber(c.rigRy, t.rigRy, blendRate, dt);
      c.rigRz = dampNumber(c.rigRz, t.rigRz, blendRate, dt);
      c.pelvisRx = dampNumber(c.pelvisRx, t.pelvisRx, blendRate, dt);
      c.pelvisRy = dampNumber(c.pelvisRy, t.pelvisRy, blendRate, dt);
      c.pelvisRz = dampNumber(c.pelvisRz, t.pelvisRz, blendRate, dt);
      c.torsoRx = dampNumber(c.torsoRx, t.torsoRx, blendRate, dt);
      c.torsoRy = dampNumber(c.torsoRy, t.torsoRy, blendRate, dt);
      c.torsoRz = dampNumber(c.torsoRz, t.torsoRz, blendRate, dt);
      c.chestRx = dampNumber(c.chestRx, t.chestRx, blendRate, dt);
      c.chestRy = dampNumber(c.chestRy, t.chestRy, blendRate, dt);
      c.chestY = dampNumber(c.chestY, t.chestY, blendRate, dt);
      c.headRx = dampNumber(c.headRx, t.headRx, blendRate, dt);
      c.headRy = dampNumber(c.headRy, t.headRy, blendRate, dt);
      c.headRz = dampNumber(c.headRz, t.headRz, blendRate, dt);
      c.lShoulderRx = dampNumber(c.lShoulderRx, t.lShoulderRx, blendRate, dt);
      c.lShoulderRy = dampNumber(c.lShoulderRy, t.lShoulderRy, blendRate, dt);
      c.lShoulderRz = dampNumber(c.lShoulderRz, t.lShoulderRz, blendRate, dt);
      c.lElbowRx = dampNumber(c.lElbowRx, t.lElbowRx, blendRate, dt);
      c.lWristRx = dampNumber(c.lWristRx, t.lWristRx, blendRate, dt);
      c.lWristRy = dampNumber(c.lWristRy, t.lWristRy, blendRate, dt);
      c.lWristRz = dampNumber(c.lWristRz, t.lWristRz, blendRate, dt);
      c.rShoulderRx = dampNumber(c.rShoulderRx, t.rShoulderRx, blendRate, dt);
      c.rShoulderRy = dampNumber(c.rShoulderRy, t.rShoulderRy, blendRate, dt);
      c.rShoulderRz = dampNumber(c.rShoulderRz, t.rShoulderRz, blendRate, dt);
      c.rElbowRx = dampNumber(c.rElbowRx, t.rElbowRx, blendRate, dt);
      c.rWristRx = dampNumber(c.rWristRx, t.rWristRx, blendRate, dt);
      c.rWristRy = dampNumber(c.rWristRy, t.rWristRy, blendRate, dt);
      c.rWristRz = dampNumber(c.rWristRz, t.rWristRz, blendRate, dt);
      c.lHipRx = dampNumber(c.lHipRx, t.lHipRx, blendRate, dt);
      c.lHipRz = dampNumber(c.lHipRz, t.lHipRz, blendRate, dt);
      c.lKneeRx = dampNumber(c.lKneeRx, t.lKneeRx, blendRate, dt);
      c.lAnkleRx = dampNumber(c.lAnkleRx, t.lAnkleRx, blendRate, dt);
      c.rHipRx = dampNumber(c.rHipRx, t.rHipRx, blendRate, dt);
      c.rHipRz = dampNumber(c.rHipRz, t.rHipRz, blendRate, dt);
      c.rKneeRx = dampNumber(c.rKneeRx, t.rKneeRx, blendRate, dt);
      c.rAnkleRx = dampNumber(c.rAnkleRx, t.rAnkleRx, blendRate, dt);
      c.swordRx = dampNumber(c.swordRx, t.swordRx, blendRate, dt);
      c.swordRy = dampNumber(c.swordRy, t.swordRy, blendRate, dt);
      c.swordRz = dampNumber(c.swordRz, t.swordRz, blendRate, dt);
      c.shieldRx = dampNumber(c.shieldRx, t.shieldRx, blendRate, dt);
      c.shieldRy = dampNumber(c.shieldRy, t.shieldRy, blendRate, dt);
      c.shieldRz = dampNumber(c.shieldRz, t.shieldRz, blendRate, dt);
      c.cloakUpperRx = dampNumber(c.cloakUpperRx, t.cloakUpperRx, blendRate * 0.8, dt);
      c.cloakLowerRx = dampNumber(c.cloakLowerRx, t.cloakLowerRx, blendRate * 0.8, dt);
    }

    this.applyPoseToRig();

    // Select 64x64 pixel-art animation frame
    this.currentSpriteWeapon = usingHammer ? 'hammer' : 'sword';
    this.currentJumpOffsetY = Math.max(-0.18, this.currentPose.rigY * 0.45);
    if (state === 'dead') {
      this.currentSpritePose = 'dead';
    } else if (state === 'hurt') {
      this.currentSpritePose = 'hurt';
    } else if (state === 'dodging') {
      const dp = combat.dodgeProgress;
      this.currentSpritePose = dp < 0.3 ? 'dodge0' : dp < 0.72 ? 'dodge1' : 'dodge2';
    } else if (state === 'attack_special') {
      this.currentSpritePose = 'special';
    } else if (state === 'attack_heavy') {
      this.currentSpritePose = 'heavy';
    } else if (state === 'attack_light_1' || state === 'attack_light_3') {
      this.currentSpritePose = 'attack1';
    } else if (state === 'attack_light_2') {
      this.currentSpritePose = 'attack2';
    } else if (combat.jumpState === 'airborne') {
      this.currentSpritePose = 'jump';
    } else if (combat.isBlocking) {
      this.currentSpritePose = 'block';
    } else if (horizontalSpeed > 0.35) {
      const walkFrames: WarriorSpritePose[] = ['walk0', 'walk1', 'walk2', 'walk3'];
      const wf = Math.floor((elapsedTime * (horizontalSpeed > 4.2 ? 9.5 : 6.2)) % 4);
      this.currentSpritePose = walkFrames[wf];
    } else {
      const idleFrames: WarriorSpritePose[] = ['idle0', 'idle1', 'idle2', 'idle1'];
      this.currentSpritePose = idleFrames[Math.floor(elapsedTime * 2.6) % 4];
    }
  }

  updateBillboard(cameraPos: THREE.Vector3): void {
    const { dir, flipX } = resolveBillboardDirection(
      this.root.rotation.y,
      this.root.position.x,
      this.root.position.z,
      cameraPos.x,
      cameraPos.z,
    );
    const horizDist = Math.hypot(
      cameraPos.x - this.root.position.x,
      cameraPos.z - this.root.position.z,
    );
    const camPitch = Math.atan2(
      cameraPos.y - (this.root.position.y + 0.95),
      Math.max(0.15, horizDist),
    );
    const elev: SpriteViewElevation = camPitch > 0.56 ? 'top' : 'level';
    const pitchTilt = elev === 'top' ? Math.min(0.46, (camPitch - 0.38) * 0.68) : 0;

    const tex = getWarriorSpriteTexture(
      dir,
      this.currentSpritePose,
      this.currentSpriteWeapon,
      elev,
    );
    if (this.spriteMat.map !== tex) {
      this.spriteMat.map = tex;
      this.spriteMat.needsUpdate = true;
      syncSpriteShadowMaterial(this.spriteMesh, tex);
    }
    this.spriteMesh.position.y = 0.96 + this.currentJumpOffsetY;
    orientBillboardY(this.spriteMesh, cameraPos, flipX, 1, pitchTilt);
  }

  private updateBladeTrail(
    state: PlayerCombatSnapshot['actionState'],
    p: number,
    usingHammer = false,
  ): void {
    const active =
      (state === 'attack_light_1' ||
        state === 'attack_light_2' ||
        state === 'attack_light_3' ||
        state === 'attack_heavy' ||
        state === 'attack_special') &&
      p >= 0.24 &&
      p <= 0.82;

    if (!active) {
      this.bladeTrailMesh.visible = false;
      this.bladeTrailMat.opacity = 0;
      return;
    }

    this.bladeTrailMesh.visible = true;
    const norm = clampNumber((p - 0.24) / 0.54, 0, 1);
    const fade = Math.sin(norm * Math.PI);

    if (state === 'attack_special') {
      this.bladeTrailMat.color.setHex(0xff9b3a);
      this.bladeTrailMat.opacity = fade * 0.62;
      this.bladeTrailMesh.position.set(0, 1.38, 0.42);
      this.bladeTrailMesh.rotation.set(0.1, Math.PI * 0.5, -lerpNumber(-1.05, 1.25, norm));
      this.bladeTrailMesh.scale.set(1.38, 1.38, 1.0);
    } else if (state === 'attack_heavy') {
      this.bladeTrailMat.color.setHex(usingHammer ? 0xff8b3d : 0xe86b38);
      this.bladeTrailMat.opacity = fade * (usingHammer ? 0.54 : 0.48);
      this.bladeTrailMesh.position.set(0.08, 1.32, 0.35);
      this.bladeTrailMesh.rotation.set(0.15, Math.PI * 0.5, -lerpNumber(-0.8, 1.1, norm));
      this.bladeTrailMesh.scale.set(usingHammer ? 1.28 : 1.18, usingHammer ? 1.28 : 1.18, 1.0);
    } else if (state === 'attack_light_3') {
      this.bladeTrailMat.color.setHex(usingHammer ? 0xeaa14d : 0xe89448);
      this.bladeTrailMat.opacity = fade * 0.45;
      this.bladeTrailMesh.position.set(0, 1.08, 0.2);
      this.bladeTrailMesh.rotation.set(Math.PI * 0.48, 0.12, lerpNumber(-1.4, 1.6, norm));
      this.bladeTrailMesh.scale.set(1.22, 1.22, 1.0);
    } else if (state === 'attack_light_2') {
      this.bladeTrailMat.color.setHex(usingHammer ? 0xd99c52 : 0xdcb47e);
      this.bladeTrailMat.opacity = fade * 0.38;
      this.bladeTrailMesh.position.set(0, 1.15, 0.28);
      this.bladeTrailMesh.rotation.set(Math.PI * 0.38, -0.45, lerpNumber(1.0, -1.2, norm));
      this.bladeTrailMesh.scale.set(1.02, 1.02, 1.0);
    } else {
      this.bladeTrailMat.color.setHex(usingHammer ? 0xd99c52 : 0xdcb47e);
      this.bladeTrailMat.opacity = fade * 0.38;
      this.bladeTrailMesh.position.set(0, 1.18, 0.28);
      this.bladeTrailMesh.rotation.set(Math.PI * 0.38, 0.42, lerpNumber(-1.1, 1.1, norm));
      this.bladeTrailMesh.scale.set(1.02, 1.02, 1.0);
    }
  }

  private resetTargetToNeutral(): void {
    const t = this.targetPose;
    t.rigY = 0;
    t.rigRx = 0;
    t.rigRy = 0;
    t.rigRz = 0;
    t.pelvisRx = 0;
    t.pelvisRy = 0;
    t.pelvisRz = 0;
    t.torsoRx = 0;
    t.torsoRy = 0;
    t.torsoRz = 0;
    t.chestRx = 0;
    t.chestRy = 0;
    t.chestY = 0.24;
    t.headRx = 0;
    t.headRy = 0;
    t.headRz = 0;
    t.lShoulderRx = 0;
    t.lShoulderRy = 0;
    t.lShoulderRz = 0.14;
    t.lElbowRx = -0.22;
    t.lWristRx = 0;
    t.lWristRy = 0;
    t.lWristRz = 0;
    t.rShoulderRx = 0;
    t.rShoulderRy = 0;
    t.rShoulderRz = -0.14;
    t.rElbowRx = -0.22;
    t.rWristRx = 0;
    t.rWristRy = 0;
    t.rWristRz = 0;
    t.lHipRx = 0;
    t.lHipRz = 0;
    t.lKneeRx = 0.08;
    t.lAnkleRx = -0.04;
    t.rHipRx = 0;
    t.rHipRz = 0;
    t.rKneeRx = 0.08;
    t.rAnkleRx = -0.04;
    t.swordRx = Math.PI * 0.42;
    t.swordRy = 0.12;
    t.swordRz = -0.12;
    t.shieldRx = 0;
    t.shieldRy = 0;
    t.shieldRz = 0;
    t.cloakUpperRx = 0.14;
    t.cloakLowerRx = 0.08;
  }

  private computeTargetPose(
    horizontalSpeed: number,
    dt: number,
    elapsedTime: number,
    combat: PlayerCombatSnapshot,
    showInHand: boolean,
    turnRate: number,
    idlePose?: IdlePoseState,
  ): number {
    this.resetTargetToNeutral();
    const t = this.targetPose;
    const state = combat.actionState;

    // 1. DEATH: knee-buckle stagger -> heavy collapse onto floor cleanly without clipping underground
    if (state === 'dead') {
      const p = clampNumber(this.deathAnimTimer / 1.25, 0, 1);
      if (p < 0.34) {
        const kneel = smoothstep(0, 0.34, p);
        t.rigY = lerpNumber(0, -0.34, kneel);
        t.rigRx = lerpNumber(0, 0.16, kneel);
        t.torsoRx = lerpNumber(0, 0.34, kneel);
        t.headRx = lerpNumber(0, 0.32, kneel);
        t.lHipRx = lerpNumber(0, -0.82, kneel);
        t.lKneeRx = lerpNumber(0.08, 1.48, kneel);
        t.rHipRx = lerpNumber(0, -0.45, kneel);
        t.rKneeRx = lerpNumber(0.08, 1.12, kneel);
        t.lShoulderRx = lerpNumber(0, -0.45, kneel);
        t.lShoulderRz = lerpNumber(0.14, 0.38, kneel);
        t.rShoulderRx = lerpNumber(0, -0.24, kneel);
        t.rShoulderRz = lerpNumber(-0.14, -0.42, kneel);
        t.cloakUpperRx = 0.28;
        return 14;
      } else {
        const fall = smoothstep(0.34, 1.0, p);
        t.rigY = lerpNumber(-0.34, -0.73, fall);
        t.rigRx = lerpNumber(0.16, -Math.PI * 0.45, fall);
        t.rigRz = lerpNumber(0, 0.14, fall);
        t.torsoRx = lerpNumber(0.34, 0.06, fall);
        t.headRx = lerpNumber(0.32, 0.16, fall);
        t.lHipRx = lerpNumber(-0.82, 0.24, fall);
        t.lKneeRx = lerpNumber(1.48, 0.42, fall);
        t.rHipRx = lerpNumber(-0.45, -0.18, fall);
        t.rKneeRx = lerpNumber(1.12, 0.32, fall);
        t.lShoulderRx = lerpNumber(-0.45, -0.85, fall);
        t.lShoulderRz = lerpNumber(0.38, 0.56, fall);
        t.lElbowRx = -0.36;
        t.rShoulderRx = lerpNumber(-0.24, -0.52, fall);
        t.rShoulderRz = lerpNumber(-0.42, -0.62, fall);
        t.rElbowRx = -0.32;
        t.cloakUpperRx = 0.08;
        t.cloakLowerRx = 0.04;
        return 12;
      }
    }

    // 2. PELVIS-CENTERED DODGE ROLL (Dark Souls tight tuck somersault, zero ground clipping!)
    if (state === 'dodging') {
      const p = combat.dodgeProgress;
      t.rigRx = 0;
      if (p < 0.16) {
        const s = smoothstep(0, 0.16, p);
        t.rigY = lerpNumber(0, -0.26, s);
        t.pelvisRx = lerpNumber(0.12, 0.56, s);
      } else if (p < 0.84) {
        const s = (p - 0.16) / 0.68;
        t.rigY = -0.24 + Math.sin(s * Math.PI) * 0.18;
        t.pelvisRx = 0.56 + s * (Math.PI * 2 - 0.68);
      } else {
        const s = smoothstep(0.84, 1.0, p);
        t.rigY = lerpNumber(-0.22, -0.14, s);
        t.pelvisRx = lerpNumber(Math.PI * 2 - 0.12, Math.PI * 2, s);
      }

      // Tight knee/hip/arm tuck around center of mass (pelvisPivot at y~0.64m)
      t.lHipRx = -1.18;
      t.lKneeRx = 1.92;
      t.lAnkleRx = 0.28;
      t.rHipRx = -1.12;
      t.rKneeRx = 1.88;
      t.rAnkleRx = 0.28;
      t.torsoRx = 0.46;
      t.chestRx = 0.28;
      t.headRx = 0.35;
      t.lShoulderRx = -1.05;
      t.lElbowRx = -1.42;
      t.rShoulderRx = -0.95;
      t.rElbowRx = -1.35;
      t.cloakUpperRx = 0.72;
      t.cloakLowerRx = 0.52;
      return 40;
    }

    // 3. NATURAL HUMAN JUMP: TAKEOFF -> AIRBORNE (ASCENT / APEX / DESCENT) -> LANDING ABSORPTION
    if (combat.jumpState === 'takeoff') {
      const s = smoothstep(0, 1, combat.jumpProgress);
      t.rigY = -0.16 * s;
      t.torsoRx = 0.22 * s;
      t.chestRx = 0.12 * s;
      t.lHipRx = -0.44 * s;
      t.lKneeRx = 0.12 + 0.66 * s;
      t.lAnkleRx = -0.28 * s;
      t.rHipRx = -0.38 * s;
      t.rKneeRx = 0.12 + 0.58 * s;
      t.rAnkleRx = -0.24 * s;
      // Arms draw slightly back before thrusting upward on launch
      t.lShoulderRx = 0.52 * s;
      t.lElbowRx = -0.48;
      t.lShoulderRz = 0.26;
      t.rShoulderRx = showInHand ? -0.22 : 0.45 * s;
      t.rElbowRx = -0.58;
      t.rShoulderRz = -0.28;
      t.cloakUpperRx = 0.24;
      return 38;
    }

    if (combat.jumpState === 'airborne' && state !== 'hurt') {
      const vy = combat.verticalVelocity;
      const moveFactor = clampNumber(horizontalSpeed / 5.5, 0, 1);

      if (vy > 1.3) {
        // Ascent: natural lead-knee drive, trail leg slightly back, arms lifted for upward momentum
        const climb = clampNumber((vy - 1.3) / 4.8, 0, 1);
        t.torsoRx = 0.1 + 0.1 * moveFactor;
        t.chestRx = -0.06 * climb;
        t.headRx = -0.05;
        t.lHipRx = lerpNumber(-0.42, -0.62, climb);
        t.lKneeRx = lerpNumber(0.74, 0.98, climb);
        t.lAnkleRx = 0.14;
        t.rHipRx = lerpNumber(-0.14, 0.26, climb);
        t.rKneeRx = lerpNumber(0.44, 0.32, climb);
        t.rAnkleRx = 0.22;
        t.lShoulderRx = lerpNumber(-0.62, -1.02, climb);
        t.lShoulderRz = 0.42;
        t.lElbowRx = -0.62;
        t.rShoulderRx = showInHand ? -0.48 : lerpNumber(-0.45, -0.78, climb);
        t.rShoulderRz = -0.38;
        t.rElbowRx = -0.68;
        t.cloakUpperRx = 0.48 + 0.18 * moveFactor;
        t.cloakLowerRx = 0.34;
      } else if (vy < -1.3) {
        // Descent / Landing Preparation: legs extend downward slightly with bent shock-absorbing knees & raised arms
        const fall = clampNumber((-vy - 1.3) / 5.5, 0, 1);
        t.torsoRx = 0.22 * fall + 0.08 * moveFactor;
        t.chestRx = 0.08 * fall;
        t.headRx = 0.12 * fall;
        t.lHipRx = lerpNumber(-0.32, -0.24, fall);
        t.lKneeRx = lerpNumber(0.62, 0.38, fall);
        t.lAnkleRx = lerpNumber(0.05, 0.18, fall);
        t.rHipRx = lerpNumber(-0.2, -0.14, fall);
        t.rKneeRx = lerpNumber(0.5, 0.32, fall);
        t.rAnkleRx = lerpNumber(0.05, 0.16, fall);
        t.lShoulderRx = -0.42;
        t.lShoulderRz = 0.56 + 0.14 * fall;
        t.lElbowRx = -0.52;
        t.rShoulderRx = showInHand ? -0.38 : -0.36;
        t.rShoulderRz = -0.52 - 0.12 * fall;
        t.rElbowRx = -0.58;
        t.cloakUpperRx = 0.72 + 0.25 * fall;
        t.cloakLowerRx = 0.58;
      } else {
        // Apex hang-time poise
        t.torsoRx = 0.12;
        t.lHipRx = -0.46;
        t.lKneeRx = 0.82;
        t.rHipRx = -0.18;
        t.rKneeRx = 0.54;
        t.lShoulderRx = -0.58;
        t.lShoulderRz = 0.52;
        t.lElbowRx = -0.58;
        t.rShoulderRx = showInHand ? -0.44 : -0.48;
        t.rShoulderRz = -0.44;
        t.rElbowRx = -0.62;
        t.cloakUpperRx = 0.52;
        t.cloakLowerRx = 0.36;
      }

      if (showInHand) {
        t.swordRx = Math.PI * 0.36;
        t.swordRy = 0.16;
        t.swordRz = -0.18;
      }
      return 24;
    }

    if (combat.jumpState === 'landing' && state !== 'hurt') {
      const absorb = Math.sin(combat.landingProgress * Math.PI);
      t.rigY = -0.20 * absorb;
      t.torsoRx = 0.28 * absorb + (showInHand ? 0.06 : 0);
      t.chestRx = 0.14 * absorb;
      t.headRx = -0.08 * absorb;
      t.lHipRx = -0.52 * absorb;
      t.lKneeRx = 0.14 + 0.92 * absorb;
      t.lAnkleRx = -0.34 * absorb;
      t.rHipRx = -0.44 * absorb;
      t.rKneeRx = 0.14 + 0.84 * absorb;
      t.rAnkleRx = -0.30 * absorb;
      t.lShoulderRx = -0.25 * absorb;
      t.lShoulderRz = 0.24 + 0.42 * absorb;
      t.lElbowRx = -0.75 * absorb - 0.22;
      t.rShoulderRx = showInHand ? -0.46 : -0.22 * absorb;
      t.rShoulderRz = -0.28 - 0.36 * absorb;
      t.rElbowRx = showInHand ? -0.78 : -0.72 * absorb - 0.22;
      t.cloakUpperRx = 0.32 + 0.28 * absorb;
      t.cloakLowerRx = 0.22 + 0.2 * absorb;
      if (showInHand) {
        t.swordRx = Math.PI * 0.34;
        t.swordRy = 0.16;
        t.swordRz = -0.18;
      }
      return 32;
    }

    // 4. DRAWING SWORD FROM BACK SCABBARD
    if (state === 'drawing') {
      const p = combat.drawProgress;
      if (p < 0.48) {
        const s = smoothstep(0, 0.48, p);
        t.rShoulderRx = lerpNumber(-0.2, -2.35, s);
        t.rShoulderRz = lerpNumber(-0.14, -0.46, s);
        t.rElbowRx = lerpNumber(-0.3, -1.15, s);
        t.rWristRx = lerpNumber(0, 0.45, s);
        t.torsoRy = lerpNumber(0, -0.28, s);
        t.chestRy = lerpNumber(0, -0.22, s);
      } else {
        const s = smoothstep(0.48, 1.0, p);
        t.rShoulderRx = lerpNumber(-2.35, -0.45, s);
        t.rShoulderRz = lerpNumber(-0.46, -0.34, s);
        t.rElbowRx = lerpNumber(-1.15, -0.78, s);
        t.rWristRx = lerpNumber(0.45, 0.22, s);
        t.torsoRy = lerpNumber(-0.28, 0.22, s);
        t.chestRy = lerpNumber(-0.22, 0.16, s);
      }
      t.lShoulderRx = -0.35;
      t.lElbowRx = -0.75;
      t.lShoulderRz = 0.22;
      t.lHipRx = -0.18;
      t.lKneeRx = 0.35;
      t.rHipRx = 0.14;
      t.rKneeRx = 0.26;
      return 28;
    }

    // 5. SHEATHING SWORD BACK TO SCABBARD
    if (state === 'sheathing') {
      const p = combat.sheatheProgress;
      if (p < 0.6) {
        const s = smoothstep(0, 0.6, p);
        t.rShoulderRx = lerpNumber(-0.45, -2.4, s);
        t.rShoulderRz = lerpNumber(-0.34, -0.48, s);
        t.rElbowRx = lerpNumber(-0.78, -1.2, s);
        t.torsoRy = lerpNumber(0.18, -0.26, s);
        t.chestRy = lerpNumber(0.12, -0.18, s);
      } else {
        const s = smoothstep(0.6, 1.0, p);
        t.rShoulderRx = lerpNumber(-2.4, 0, s);
        t.rShoulderRz = lerpNumber(-0.48, -0.14, s);
        t.rElbowRx = lerpNumber(-1.2, -0.22, s);
        t.torsoRy = lerpNumber(-0.26, 0, s);
        t.chestRy = lerpNumber(-0.18, 0, s);
      }
      t.lShoulderRx = 0.05;
      t.lElbowRx = -0.25;
      return 20;
    }

    // 6. INTERACTING
    if (state === 'interacting') {
      const p = combat.interactProgress;
      const reach = Math.sin(p * Math.PI);
      t.rigY = -0.14 * reach;
      t.torsoRx = 0.28 * reach;
      t.chestRx = 0.18 * reach;
      t.headRx = -0.12 * reach;
      t.lHipRx = -0.48 * reach;
      t.lKneeRx = 0.85 * reach;
      t.rHipRx = 0.22 * reach;
      t.rKneeRx = 0.62 * reach;
      t.lShoulderRx = -1.15 * reach;
      t.lElbowRx = -0.35;
      t.rShoulderRx = showInHand ? -0.35 : -0.65 * reach;
      t.rElbowRx = -0.55;
      return 16;
    }

    // 7. HURT STAGGER
    if (state === 'hurt') {
      const flinch = Math.sin(combat.hurtProgress * Math.PI);
      t.rigY = -0.08 * flinch;
      t.torsoRx = -0.38 * flinch;
      t.chestRx = -0.24 * flinch;
      t.torsoRy = 0.28 * flinch;
      t.headRx = -0.4 * flinch;
      t.lShoulderRx = -0.44 * flinch;
      t.lShoulderRz = 0.64 * flinch + 0.16;
      t.lElbowRx = -0.78 * flinch;
      t.rShoulderRx = -0.3 * flinch;
      t.rShoulderRz = -0.6 * flinch - 0.18;
      t.rElbowRx = -0.7 * flinch;
      t.lHipRx = -0.26 * flinch;
      t.lKneeRx = 0.48 * flinch;
      t.rHipRx = 0.24 * flinch;
      t.rKneeRx = 0.36 * flinch;
      t.cloakUpperRx = 0.44 * flinch + 0.16;
      return 30;
    }

    // 8. SWORD / HAMMER COMBO 1-3 + HEAVY CLEAVE + GOLPE TELÚRICO SPECIAL
    if (
      state === 'attack_light_1' ||
      state === 'attack_light_2' ||
      state === 'attack_light_3' ||
      state === 'attack_heavy' ||
      state === 'attack_special'
    ) {
      this.applySwordAttackTarget(state, combat.attackProgress);
      return state === 'attack_special' ? 38 : 34;
    }

    // 9. RECOVERING (smooth weight settle after dodge or attack follow-through)
    if (state === 'recovering') {
      const settle = 1 - smoothstep(0, 1, combat.recoverProgress);
      t.rigY = -0.09 * settle;
      t.torsoRx = 0.18 * settle + (showInHand ? 0.08 : 0);
      t.lHipRx = -0.24 * settle;
      t.lKneeRx = 0.46 * settle + 0.12;
      t.rHipRx = 0.18 * settle;
      t.rKneeRx = 0.38 * settle + 0.12;
      if (showInHand) {
        t.lShoulderRx = -0.34;
        t.lElbowRx = -0.82;
        t.lShoulderRz = 0.24;
        t.rShoulderRx = -0.46;
        t.rElbowRx = -0.76;
        t.rShoulderRz = -0.34;
        t.swordRx = Math.PI * 0.34;
        t.swordRy = 0.16;
        t.swordRz = -0.18;
      }
      return 18;
    }

    // 9b. SHIELD DEFENSE GUARD STANCE (braced forward shield facing camera direction)
    if (state === 'blocking') {
      const braceWalk = clampNumber(horizontalSpeed / 3.2, 0, 1);
      if (braceWalk > 0.04) {
        this.gaitPhase += dt * (2.6 + horizontalSpeed * 1.9);
      }
      const sinGait = Math.sin(this.gaitPhase);
      const impactKick = Math.sin(combat.blockImpactProgress * Math.PI);
      const breath = Math.sin(elapsedTime * 2.2) * 0.025;

      t.rigY = -0.1 - impactKick * 0.05;
      t.torsoRx = 0.15 - impactKick * 0.16;
      t.torsoRy = 0.24;
      t.chestRx = 0.08 + breath;
      t.chestRy = 0.16;
      t.headRx = -0.06;
      t.headRy = -0.22;

      // Braced athletic stance (left leg planted forward, right leg anchoring behind)
      t.lHipRx = -0.32 + sinGait * 0.34 * braceWalk;
      t.lKneeRx = 0.56 + Math.max(0, -sinGait) * 0.3 * braceWalk;
      t.lAnkleRx = -0.18;
      t.rHipRx = 0.24 - sinGait * 0.34 * braceWalk;
      t.rKneeRx = 0.42 + Math.max(0, sinGait) * 0.3 * braceWalk;
      t.rAnkleRx = -0.12;

      // Left arm raises shield squarely across chest/front (+Z)
      t.lShoulderRx = -0.98 + impactKick * 0.24 + breath;
      t.lShoulderRy = 0.88 - impactKick * 0.18;
      t.lShoulderRz = 0.06;
      t.lElbowRx = -1.26;
      t.lWristRx = 0.06;
      t.lWristRy = 0.24;
      t.lWristRz = -0.08;
      t.shieldRx = 0.12;
      t.shieldRy = -0.36;
      t.shieldRz = 0.14;

      // Right arm holds greatsword guarded or poised at side
      t.rShoulderRx = showInHand ? -0.48 : -0.18;
      t.rShoulderRz = -0.32;
      t.rElbowRx = showInHand ? -0.82 : -0.45;
      t.rWristRx = 0.22;
      if (showInHand) {
        t.swordRx = Math.PI * 0.36;
        t.swordRy = 0.2;
        t.swordRz = -0.18;
      }
      t.cloakUpperRx = 0.24 + braceWalk * 0.18;
      t.cloakLowerRx = 0.16;
      return 28;
    }

    // 9c. SECRET 20s IDLE CAMERA INTERACTION POSES (exclusive to player warrior)
    if (
      idlePose?.active &&
      idlePose.stage !== 'approach' &&
      idlePose.stage !== 'walk_to_pebble' &&
      idlePose.stage !== 'return_to_origin'
    ) {
      return this.applySecretIdleTargetPose(idlePose, elapsedTime);
    }

    // 10. LOCOMOTION (Walk vs Run) + NATURAL TURN LEAD + STOP SETTLE + BREATHING IDLE
    const walkBlend = clampNumber(horizontalSpeed / 4.4, 0, 1);
    const runBlend = clampNumber((horizontalSpeed - 4.4) / 2.8, 0, 1);
    if (walkBlend > 0.04) {
      this.gaitPhase += dt * (2.9 + horizontalSpeed * 2.05);
    }

    const strideAmp = lerpNumber(0.64, 1.02, runBlend) * walkBlend;
    const sinGait = Math.sin(this.gaitPhase);
    const cosGait = Math.cos(this.gaitPhase);

    // Distinct knee flex & heel-toe ankle roll
    const lLegSwing = sinGait * strideAmp;
    const rLegSwing = -sinGait * strideAmp;
    const lKneeFlex = (0.16 + Math.max(0, -cosGait) * lerpNumber(0.72, 1.12, runBlend)) * walkBlend;
    const rKneeFlex = (0.16 + Math.max(0, cosGait) * lerpNumber(0.72, 1.12, runBlend)) * walkBlend;

    // Visible breathing & grounded stance weight shift in Idle
    const idleFactor = 1 - walkBlend;
    const breathWave = Math.sin(elapsedTime * 2.15);
    const shiftWave = Math.sin(elapsedTime * 0.92);
    const stopDip =
      this.stopSettleTimer > 0
        ? Math.sin((this.stopSettleTimer / 0.26) * Math.PI) * 0.095
        : 0;

    t.lHipRx = lLegSwing + idleFactor * (-0.11 + shiftWave * 0.055);
    t.rHipRx = rLegSwing + idleFactor * (0.11 - shiftWave * 0.055);
    t.lHipRz = idleFactor * -0.06;
    t.rHipRz = idleFactor * 0.06;
    t.lKneeRx = 0.14 * idleFactor + lKneeFlex + stopDip * 2.8;
    t.rKneeRx = 0.14 * idleFactor + rKneeFlex + stopDip * 2.8;
    t.lAnkleRx = -lKneeFlex * 0.45 - 0.06;
    t.rAnkleRx = -rKneeFlex * 0.45 - 0.06;

    // Natural stride vertical bob + stop inertia + torso-led turn (not plank-leaning rigRz!)
    const strideBob = Math.abs(sinGait) * lerpNumber(0.068, 0.115, runBlend) * walkBlend;
    const turnLead = clampNumber(turnRate * 0.048, -0.34, 0.34);
    t.rigY = strideBob - stopDip - idleFactor * 0.018;
    t.rigRz = clampNumber(-turnRate * 0.024 * walkBlend, -0.09, 0.09);
    t.pelvisRz = shiftWave * 0.055 * idleFactor + cosGait * 0.065 * walkBlend - turnLead * 0.28;
    t.pelvisRy = cosGait * 0.11 * walkBlend + turnLead * 0.35;

    // Visible chest rise/fall in Idle & athletic sprint lean
    t.chestY = 0.24 + (breathWave * 0.024 + 0.016) * idleFactor;
    t.chestRx = breathWave * 0.072 * idleFactor + lerpNumber(0.06, 0.2, runBlend) * walkBlend;
    t.torsoRx =
      lerpNumber(0.11, 0.31, runBlend) * walkBlend +
      stopDip * 1.15 +
      (showInHand ? 0.08 : 0);
    t.torsoRy =
      (showInHand ? 0.22 * idleFactor : 0) +
      cosGait * 0.13 * walkBlend +
      turnLead * 0.68;
    t.chestRy = cosGait * 0.11 * walkBlend + turnLead * 0.42;

    // Head leads turns subtly and scans naturally in Idle (or watches camera during secret approach)
    if (
      idlePose?.active &&
      (idlePose.stage === 'approach' ||
        idlePose.stage === 'walk_to_pebble' ||
        idlePose.stage === 'return_to_origin')
    ) {
      t.headRx =
        idlePose.stage === 'walk_to_pebble'
          ? 0.34
          : idlePose.stage === 'return_to_origin'
            ? 0.04
            : idlePose.headLookPitch;
      t.headRy = idlePose.stage === 'return_to_origin' ? 0 : idlePose.headLookYaw;
      t.headRz = idlePose.stage === 'approach' ? 0.08 : 0;
    } else {
      t.headRx = -0.1 * runBlend - breathWave * 0.045 * idleFactor;
      t.headRy = Math.sin(elapsedTime * 0.72) * 0.14 * idleFactor + turnLead * 0.75;
    }

    if (showInHand) {
      t.lShoulderRx = -0.36 - sinGait * 0.56 * walkBlend + breathWave * 0.055 * idleFactor;
      t.lShoulderRz = 0.26 + breathWave * 0.04 * idleFactor;
      t.lElbowRx = lerpNumber(-0.78, -1.1, runBlend) - Math.max(0, sinGait) * 0.3 * walkBlend;
      t.rShoulderRx = -0.44 + sinGait * 0.36 * walkBlend + breathWave * 0.05 * idleFactor;
      t.rShoulderRz = -0.36 - breathWave * 0.04 * idleFactor;
      t.rElbowRx = lerpNumber(-0.68, -0.95, runBlend);
      t.rWristRx = 0.18;
      t.swordRx = Math.PI * 0.34;
      t.swordRy = 0.16;
      t.swordRz = -0.18;
    } else {
      const armSwing = sinGait * lerpNumber(0.72, 1.12, runBlend) * walkBlend;
      t.lShoulderRx = -armSwing + breathWave * 0.05 * idleFactor;
      t.rShoulderRx = armSwing + breathWave * 0.05 * idleFactor;
      t.lShoulderRz = 0.18 + breathWave * 0.04 * idleFactor;
      t.rShoulderRz = -0.18 - breathWave * 0.04 * idleFactor;
      t.lElbowRx = -0.24 - Math.max(0, armSwing) * 0.62 - 0.42 * runBlend;
      t.rElbowRx = -0.24 - Math.max(0, -armSwing) * 0.62 - 0.42 * runBlend;
    }

    t.cloakUpperRx =
      0.16 + lerpNumber(0.28, 0.68, runBlend) * walkBlend + Math.sin(elapsedTime * 3.8) * 0.055;
    t.cloakLowerRx =
      0.1 + lerpNumber(0.22, 0.48, runBlend) * walkBlend + Math.cos(elapsedTime * 5.2) * 0.085;

    // High cyclic blend rate during locomotion so stride & knee lift are never damped away!
    return walkBlend > 0.08 ? 28 : 15;
  }

  private applySecretIdleTargetPose(idle: IdlePoseState, elapsedTime: number): number {
    const t = this.targetPose;
    const p = idle.stageProgress;
    const s = smoothstep(0, 1, p);

    switch (idle.stage) {
      case 'notice': {
        const tilt = Math.sin(p * Math.PI) * 0.32;
        t.torsoRx = -0.06 * s;
        t.chestRx = -0.04 * s;
        t.headRx = idle.headLookPitch;
        t.headRy = idle.headLookYaw;
        t.headRz = tilt;
        t.rShoulderRx = -0.28 * s;
        t.rElbowRx = -0.62 * s;
        t.lShoulderRz = 0.22;
        return 14;
      }

      case 'gauge_height': {
        t.headRx = lerpNumber(idle.headLookPitch, -0.64, s);
        t.headRy = idle.headLookYaw;
        t.headRz = Math.sin(p * Math.PI) * 0.22;
        t.torsoRx = -0.12 * s;
        t.lShoulderRx = -0.2;
        t.rShoulderRx = -0.35;
        t.rElbowRx = -0.75;
        return 14;
      }

      case 'jump_crouch': {
        t.rigY = -0.2 * s;
        t.torsoRx = 0.28 * s;
        t.headRx = -0.52;
        t.lHipRx = -0.52 * s;
        t.lKneeRx = 0.14 + 0.85 * s;
        t.lAnkleRx = -0.32 * s;
        t.rHipRx = -0.46 * s;
        t.rKneeRx = 0.14 + 0.78 * s;
        t.rAnkleRx = -0.28 * s;
        t.lShoulderRx = 0.52 * s;
        t.rShoulderRx = 0.45 * s;
        return 34;
      }

      case 'jump_airborne': {
        const climb = clampNumber((idle.verticalVelocity + 2.0) / 7.5, 0, 1);
        t.headRx = idle.headLookPitch;
        t.headRy = idle.headLookYaw;
        t.torsoRx = -0.1 * climb;
        t.lHipRx = -0.42;
        t.lKneeRx = 0.88;
        t.rHipRx = 0.18;
        t.rKneeRx = 0.44;
        // Aim right arm dynamically toward actual 3D camera elevation!
        t.rShoulderRx = clampNumber(idle.armReachPitch, -2.9, -1.1);
        t.rShoulderRy = clampNumber(idle.armReachYaw, -0.55, 0.55);
        t.rShoulderRz = -0.1;
        t.rElbowRx = -0.08;
        t.lShoulderRx = -1.75;
        t.lShoulderRz = 0.34;
        t.lElbowRx = -0.45;
        t.cloakUpperRx = 0.48;
        return 30;
      }

      case 'jump_land_miss': {
        const absorb = Math.sin(p * Math.PI);
        t.rigY = -0.18 * absorb;
        t.torsoRx = 0.22 * absorb;
        t.headRx = lerpNumber(-0.32, idle.headLookPitch, s);
        t.headRy = idle.headLookYaw;
        t.headRz = 0.16 * (1 - absorb);
        t.lHipRx = -0.44 * absorb;
        t.lKneeRx = 0.14 + 0.82 * absorb;
        t.rHipRx = -0.42 * absorb;
        t.rKneeRx = 0.14 + 0.78 * absorb;
        t.lShoulderRz = 0.32;
        t.rShoulderRz = -0.32;
        return 24;
      }

      case 'reach_grab': {
        t.torsoRx = 0.1 * s;
        t.headRx = idle.headLookPitch * 0.8;
        t.headRy = idle.headLookYaw * 0.7;
        t.headRz = 0.1 * s;
        t.rShoulderRx = lerpNumber(-0.35, idle.armReachPitch, s);
        t.rShoulderRy = lerpNumber(0, idle.armReachYaw, s);
        t.rShoulderRz = -0.08;
        t.rElbowRx = lerpNumber(-0.55, -0.14, s);
        t.lShoulderRx = lerpNumber(-0.2, Math.max(-1.6, idle.armReachPitch * 0.62), s);
        t.lShoulderRz = 0.26;
        t.lElbowRx = -0.72;
        return 22;
      }

      case 'inspect_lens': {
        const rock = Math.sin(p * Math.PI * 2);
        t.torsoRx = 0.12;
        t.torsoRy = rock * 0.12;
        t.headRx = idle.headLookPitch * 0.75 + Math.cos(p * Math.PI * 2) * 0.06;
        t.headRy = idle.headLookYaw * 0.6 + rock * 0.18;
        t.headRz = rock * 0.24;
        t.rShoulderRx = idle.armReachPitch;
        t.rShoulderRy = idle.armReachYaw;
        t.rElbowRx = -0.22;
        t.rWristRy = rock * 0.45;
        t.rWristRz = rock * 0.28;
        t.lShoulderRx = -0.92;
        t.lShoulderRz = 0.22;
        t.lElbowRx = -0.65;
        return 18;
      }

      case 'wave': {
        const waveOsc = Math.sin(p * Math.PI * 5.0);
        t.torsoRx = 0.06;
        t.torsoRy = -0.12;
        t.headRx = idle.headLookPitch * 0.7;
        t.headRy = idle.headLookYaw * 0.5;
        t.headRz = -0.14;
        // Steady right hand near camera while waving left gauntlet cheerfully at lens!
        t.rShoulderRx = idle.armReachPitch * 0.92;
        t.rShoulderRy = idle.armReachYaw;
        t.rElbowRx = -0.32;
        t.lShoulderRx = -2.18;
        t.lShoulderRz = 0.62 + waveOsc * 0.36;
        t.lElbowRx = -0.78 + waveOsc * 0.22;
        t.lWristRx = waveOsc * 0.28;
        return 24;
      }

      case 'punch_windup': {
        t.rigY = -0.08 * s;
        t.torsoRx = -0.1 * s;
        t.torsoRy = lerpNumber(0, -0.58, s);
        t.chestRy = lerpNumber(0, -0.34, s);
        t.headRx = idle.headLookPitch * 0.6;
        t.headRy = 0.38 * s;
        t.rShoulderRx = lerpNumber(idle.armReachPitch * 0.7, 0.52, s);
        t.rShoulderRz = -0.42;
        t.rElbowRx = lerpNumber(-0.35, -1.52, s);
        t.lShoulderRx = -0.75;
        t.lElbowRx = -0.68;
        t.lHipRx = -0.24 * s;
        t.lKneeRx = 0.38 * s + 0.1;
        t.rHipRx = 0.22 * s;
        t.rKneeRx = 0.26 * s + 0.1;
        return 28;
      }

      case 'punch_strike': {
        const snap = smoothstep(0, 0.3, p);
        const hold = 1 - smoothstep(0.65, 1.0, p) * 0.32;
        t.rigY = -0.06 * snap;
        t.torsoRx = 0.24 * snap;
        t.torsoRy = lerpNumber(-0.58, 0.45, snap);
        t.chestRy = lerpNumber(-0.34, 0.28, snap);
        t.headRx = idle.headLookPitch * 0.6;
        t.headRy = lerpNumber(0.38, -0.18, snap);
        t.rShoulderRx = lerpNumber(0.52, idle.armReachPitch * hold, snap);
        t.rShoulderRy = lerpNumber(0, idle.armReachYaw, snap);
        t.rShoulderRz = -0.06;
        t.rElbowRx = lerpNumber(-1.52, -0.06, snap);
        t.lShoulderRx = 0.26 * snap;
        t.lElbowRx = -0.72;
        t.lHipRx = -0.36 * snap;
        t.lKneeRx = 0.52 * snap + 0.1;
        t.rHipRx = 0.28 * snap;
        return 42;
      }

      case 'scan_pebble': {
        if (p < 0.35) {
          t.headRx = -0.68;
          t.headRz = 0.22;
        } else {
          const scan = Math.sin(((p - 0.35) / 0.65) * Math.PI * 2.2);
          t.torsoRx = 0.16;
          t.headRx = 0.42;
          t.headRy = scan * 0.65;
          t.rShoulderRx = -0.22;
          t.rElbowRx = -0.45;
        }
        return 14;
      }

      case 'crouch_pickup': {
        const crouch = p < 0.55 ? smoothstep(0, 0.55, p) : 1 - smoothstep(0.65, 1.0, p);
        t.rigY = -0.44 * crouch;
        t.torsoRx = 0.68 * crouch;
        t.chestRx = 0.24 * crouch;
        t.headRx = 0.28 * crouch;
        t.lHipRx = -1.08 * crouch;
        t.lKneeRx = 0.14 + 1.72 * crouch;
        t.lAnkleRx = -0.34 * crouch;
        t.rHipRx = -0.72 * crouch;
        t.rKneeRx = 0.14 + 1.48 * crouch;
        t.rAnkleRx = -0.28 * crouch;
        t.rShoulderRx = -1.28 * crouch;
        t.rElbowRx = -0.24;
        t.lShoulderRx = -0.35 * crouch;
        t.lElbowRx = -0.65 * crouch;
        return 20;
      }

      case 'aim_pebble': {
        t.torsoRx = -0.1 * s;
        t.torsoRy = -0.48 * s;
        t.chestRy = -0.26 * s;
        t.headRx = idle.headLookPitch;
        t.headRy = 0.36 * s;
        t.rShoulderRx = lerpNumber(-0.35, -2.18, s);
        t.rShoulderRz = -0.34;
        t.rElbowRx = lerpNumber(-0.4, -1.25, s);
        t.lShoulderRx = -1.28 * s;
        t.lShoulderRz = 0.22;
        t.lElbowRx = -0.18;
        t.lHipRx = -0.18 * s;
        t.lKneeRx = 0.28 * s + 0.08;
        t.rHipRx = 0.16 * s;
        return 20;
      }

      case 'throw_pebble': {
        const whip = smoothstep(0, 0.45, p);
        t.torsoRx = lerpNumber(-0.1, 0.26, whip);
        t.torsoRy = lerpNumber(-0.48, 0.54, whip);
        t.chestRy = lerpNumber(-0.26, 0.32, whip);
        t.headRx = idle.headLookPitch * 0.85;
        t.headRy = lerpNumber(0.36, -0.22, whip);
        t.rShoulderRx = lerpNumber(-2.18, -0.22, whip);
        t.rShoulderRz = -0.14;
        t.rElbowRx = lerpNumber(-1.25, -0.16, whip);
        t.lShoulderRx = lerpNumber(-1.28, 0.24, whip);
        t.lElbowRx = -0.58;
        t.lHipRx = lerpNumber(-0.18, 0.22, whip);
        t.rHipRx = lerpNumber(0.16, -0.32, whip);
        t.rKneeRx = 0.42 * whip + 0.08;
        return 38;
      }

      case 'pebble_flight':
      case 'pebble_settled': {
        t.torsoRx = 0.1;
        t.headRx = idle.headLookPitch * (idle.stage === 'pebble_flight' ? 0.9 : 0.4);
        t.headRy = Math.sin(elapsedTime * 2.5) * 0.06;
        t.rShoulderRx = -0.35;
        t.rElbowRx = -0.38;
        return 14;
      }

      case 'camera_return': {
        t.headRx = lerpNumber(idle.headLookPitch * 0.4, 0, s);
        return 10;
      }

      default:
        return 14;
    }
  }

  private applySwordAttackTarget(
    state:
      | 'attack_light_1'
      | 'attack_light_2'
      | 'attack_light_3'
      | 'attack_heavy'
      | 'attack_special',
    p: number,
  ): void {
    const t = this.targetPose;
    t.rigY = -0.06;

    if (state === 'attack_special') {
      const windup = smoothstep(0, 0.44, p);
      const smash = smoothstep(0.44, 0.62, p);
      if (p < 0.44) {
        // Leap & raise giant Hammer high overhead with both arms
        t.rigY = Math.sin(windup * Math.PI * 0.72) * 0.34;
        t.torsoRx = -0.34 * windup;
        t.chestRx = -0.22 * windup;
        t.headRx = -0.14 * windup;
        t.rShoulderRx = lerpNumber(-0.44, -2.78, windup);
        t.rShoulderRz = -0.14;
        t.rElbowRx = lerpNumber(-0.68, -0.36, windup);
        t.lShoulderRx = lerpNumber(-0.34, -2.42, windup);
        t.lShoulderRz = 0.14;
        t.lElbowRx = -0.42;
        t.lHipRx = -0.28 * windup;
        t.lKneeRx = 0.56 * windup + 0.12;
        t.rHipRx = -0.18 * windup;
        t.rKneeRx = 0.46 * windup + 0.12;
      } else {
        // Earth-shattering downward slam into kneel
        t.rigY = lerpNumber(0.24, -0.34, smash);
        t.torsoRx = lerpNumber(-0.34, 0.56, smash);
        t.chestRx = lerpNumber(-0.22, 0.34, smash);
        t.headRx = 0.24 * smash;
        t.rShoulderRx = lerpNumber(-2.78, 0.92, smash);
        t.rShoulderRz = -0.12;
        t.rElbowRx = lerpNumber(-0.36, -0.2, smash);
        t.rWristRx = -0.45 * smash;
        t.lShoulderRx = lerpNumber(-2.42, 0.64, smash);
        t.lElbowRx = -0.48;
        t.rHipRx = -0.68 * smash;
        t.rKneeRx = 1.12 * smash + 0.12;
        t.lHipRx = 0.46 * smash;
        t.lKneeRx = 0.52 * smash + 0.12;
      }
      t.swordRx = Math.PI * 0.48;
      t.swordRy = 0;
      t.swordRz = 0;
      t.cloakUpperRx = p < 0.44 ? 0.42 : 0.72;
      t.cloakLowerRx = 0.38;
      return;
    }

    if (state === 'attack_light_1') {
      const windup = smoothstep(0, 0.28, p);
      const slash = smoothstep(0.28, 0.72, p);
      const follow = smoothstep(0.72, 1.0, p);

      if (p < 0.28) {
        t.rShoulderRx = lerpNumber(-0.44, -1.72, windup);
        t.rShoulderRz = lerpNumber(-0.34, -0.78, windup);
        t.rElbowRx = lerpNumber(-0.68, -1.12, windup);
        t.torsoRy = lerpNumber(0.2, -0.52, windup);
        t.chestRy = lerpNumber(0.1, -0.32, windup);
        t.rHipRx = lerpNumber(0, 0.25, windup);
        t.lHipRx = lerpNumber(0, -0.28, windup);
        t.lKneeRx = lerpNumber(0.12, 0.42, windup);
      } else {
        t.rShoulderRx = lerpNumber(-1.72, 0.72, slash) - follow * 0.2;
        t.rShoulderRz = lerpNumber(-0.78, 0.46, slash);
        t.rElbowRx = lerpNumber(-1.12, -0.28, slash);
        t.rWristRx = lerpNumber(0.2, -0.35, slash);
        t.torsoRx = 0.14 + slash * 0.18;
        t.torsoRy = lerpNumber(-0.52, 0.58, slash);
        t.chestRy = lerpNumber(-0.32, 0.44, slash);
        t.rHipRx = lerpNumber(0.25, -0.52, slash);
        t.rKneeRx = lerpNumber(0.15, 0.72, slash);
        t.lHipRx = lerpNumber(-0.28, 0.44, slash);
        t.lKneeRx = 0.22;
      }
      t.lShoulderRx = 0.35 * slash - 0.2;
      t.lElbowRx = -0.85;
      t.lShoulderRz = 0.38;
      t.swordRx = Math.PI * 0.48;
      t.swordRy = 0.28;
      t.swordRz = -0.25;
      t.cloakUpperRx = 0.36 + slash * 0.24;
    } else if (state === 'attack_light_2') {
      const windup = smoothstep(0, 0.24, p);
      const slash = smoothstep(0.24, 0.74, p);

      if (p < 0.24) {
        t.rShoulderRx = lerpNumber(0.55, 0.85, windup);
        t.rShoulderRz = lerpNumber(0.35, 0.58, windup);
        t.rElbowRx = -0.42;
        t.torsoRy = lerpNumber(0.52, 0.72, windup);
      } else {
        t.rShoulderRx = lerpNumber(0.85, -1.48, slash);
        t.rShoulderRz = lerpNumber(0.58, -0.82, slash);
        t.rElbowRx = lerpNumber(-0.42, -0.72, slash);
        t.rWristRy = lerpNumber(0, -0.35, slash);
        t.torsoRy = lerpNumber(0.72, -0.68, slash);
        t.chestRy = lerpNumber(0.38, -0.46, slash);
        t.lHipRx = lerpNumber(0.22, -0.48, slash);
        t.lKneeRx = 0.65;
        t.rHipRx = lerpNumber(-0.22, 0.42, slash);
      }
      t.lShoulderRx = -0.45;
      t.lShoulderRz = 0.44;
      t.lElbowRx = -0.78;
      t.swordRx = Math.PI * 0.48;
      t.swordRy = -0.38;
      t.swordRz = 0.28;
      t.cloakUpperRx = 0.45;
    } else if (state === 'attack_light_3') {
      const windup = smoothstep(0, 0.26, p);
      const spin = smoothstep(0.26, 0.78, p);
      t.rigY = -0.09;
      t.rShoulderRx = -1.28;
      t.rShoulderRz = p < 0.26 ? lerpNumber(-0.65, -1.35, windup) : lerpNumber(-1.35, 0.65, spin);
      t.rElbowRx = -0.28;
      t.rWristRx = 0.15;
      t.torsoRx = 0.24;
      t.torsoRy = lerpNumber(-0.75, 1.25, spin);
      t.chestRy = lerpNumber(-0.35, 0.65, spin);
      t.rigRy = -Math.PI * 0.55 * Math.sin(spin * Math.PI);
      t.lShoulderRx = 0.3;
      t.lShoulderRz = 0.62;
      t.lElbowRx = -0.85;
      t.rHipRx = -0.55;
      t.rKneeRx = 0.78;
      t.lHipRx = 0.45;
      t.lKneeRx = 0.3;
      t.swordRx = Math.PI * 0.52;
      t.swordRy = 0.12;
      t.swordRz = -0.52;
      t.cloakUpperRx = 0.72;
      t.cloakLowerRx = 0.48;
    } else {
      const windup = smoothstep(0, 0.42, p);
      const slam = smoothstep(0.42, 0.78, p);
      if (p < 0.42) {
        t.rShoulderRx = lerpNumber(-0.44, -2.52, windup);
        t.rShoulderRz = -0.2;
        t.rElbowRx = lerpNumber(-0.68, -0.52, windup);
        t.lShoulderRx = lerpNumber(-0.34, -2.15, windup);
        t.lShoulderRz = 0.18;
        t.lElbowRx = -0.68;
        t.torsoRx = -0.22 * windup;
        t.chestRx = -0.14 * windup;
        t.rigY = 0.04 * windup;
      } else {
        t.rShoulderRx = lerpNumber(-2.52, 0.85, slam);
        t.rShoulderRz = -0.16;
        t.rElbowRx = lerpNumber(-0.52, -0.22, slam);
        t.rWristRx = lerpNumber(0, -0.4, slam);
        t.lShoulderRx = lerpNumber(-2.15, 0.52, slam);
        t.lElbowRx = -0.55;
        t.torsoRx = lerpNumber(-0.22, 0.36, slam);
        t.chestRx = lerpNumber(-0.14, 0.24, slam);
        t.rHipRx = -0.54 * slam;
        t.rKneeRx = 0.84 * slam + 0.12;
        t.lHipRx = 0.48 * slam;
        t.lKneeRx = 0.28 * slam + 0.12;
        t.rigY = -0.14 * slam;
      }
      t.swordRx = Math.PI * 0.48;
      t.swordRy = 0;
      t.swordRz = 0;
      t.cloakUpperRx = 0.56 * slam + 0.2;
    }
  }

  private applyPoseToRig(): void {
    const p = this.currentPose;
    this.bodyRig.position.y = p.rigY;
    this.bodyRig.rotation.set(p.rigRx, p.rigRy, p.rigRz);

    this.pelvisPivot.rotation.set(p.pelvisRx, p.pelvisRy, p.pelvisRz);
    this.torsoPivot.rotation.set(p.torsoRx, p.torsoRy, p.torsoRz);
    this.chestPivot.position.y = p.chestY;
    this.chestPivot.rotation.set(p.chestRx, p.chestRy, 0);
    this.headPivot.rotation.set(p.headRx, p.headRy, p.headRz);

    this.leftShoulderPivot.rotation.set(p.lShoulderRx, p.lShoulderRy, p.lShoulderRz);
    this.leftElbowPivot.rotation.set(p.lElbowRx, 0, 0);
    this.leftWristPivot.rotation.set(p.lWristRx, p.lWristRy, p.lWristRz);

    this.rightShoulderPivot.rotation.set(p.rShoulderRx, p.rShoulderRy, p.rShoulderRz);
    this.rightElbowPivot.rotation.set(p.rElbowRx, 0, 0);
    this.rightWristPivot.rotation.set(p.rWristRx, p.rWristRy, p.rWristRz);

    this.leftHipPivot.rotation.set(p.lHipRx, 0, p.lHipRz);
    this.leftKneePivot.rotation.set(p.lKneeRx, 0, 0);
    this.leftAnklePivot.rotation.set(p.lAnkleRx, 0, 0);

    this.rightHipPivot.rotation.set(p.rHipRx, 0, p.rHipRz);
    this.rightKneePivot.rotation.set(p.rKneeRx, 0, 0);
    this.rightAnklePivot.rotation.set(p.rAnkleRx, 0, 0);

    this.handSwordGroup.rotation.set(p.swordRx, p.swordRy, p.swordRz);
    this.handHammerGroup.rotation.set(p.swordRx, p.swordRy, p.swordRz);
    this.shieldGroup.rotation.set(p.shieldRx, p.shieldRy, p.shieldRz);

    this.cloakUpperPivot.rotation.x = p.cloakUpperRx;
    this.cloakLowerPivot.rotation.x = p.cloakLowerRx;
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
    if (this.spriteMesh.customDepthMaterial instanceof THREE.Material) {
      this.spriteMesh.customDepthMaterial.dispose();
    }
  }
}

import * as THREE from 'three';
import type { ProceduralTextureSet } from '../engine/TextureFactory';
import type { PlayerCombatSnapshot } from '../combat/CombatSystem';
import { clampNumber, dampNumber, lerpNumber, smoothstep } from '../math';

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
  lShoulderRx: number;
  lShoulderRy: number;
  lShoulderRz: number;
  lElbowRx: number;
  lWristRx: number;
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
    lShoulderRx: 0,
    lShoulderRy: 0,
    lShoulderRz: 0.14,
    lElbowRx: -0.22,
    lWristRx: 0,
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
    cloakUpperRx: 0.14,
    cloakLowerRx: 0.08,
  };
}

/**
 * Procedural Dark-Fantasy Humanoid Warrior with full multi-joint skeletal hierarchy:
 * - Pelvis -> Torso -> Chest -> Head + 2-segment Cloak
 * - Shoulders -> Elbows -> Wrists -> Socketed Greatsword / Back Scabbard
 * - Hips -> Knees -> Ankles
 * - Damped cross-state animation controller: Idle, Walk, Run, Turn lean, Deceleration settle,
 *   Draw/Sheathe, 3-Hit Light Combo, Heavy Cleave, Dodge Roll, Recovery, Hurt, Interact, Death.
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
  readonly backSwordHiltGroup = new THREE.Group();
  readonly handSwordGroup = new THREE.Group();
  private readonly armorMat: THREE.MeshStandardMaterial;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly currentPose: WarriorPose = createNeutralPose();
  private readonly targetPose: WarriorPose = createNeutralPose();

  private gaitPhase = 0;
  private prevSpeed = 0;
  private stopSettleTimer = 0;
  private hitFlashTimer = 0;
  private initializedPose = false;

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

    this.materials.push(
      darkSteelMat,
      trimmedBronzeMat,
      bladeSteelMat,
      weatheredLeatherMat,
      tatteredCloakMat,
      emberVisorMat,
      shadowMat,
    );

    const shadowGeo = new THREE.CircleGeometry(0.66, 24);
    this.geometries.push(shadowGeo);
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.015;
    this.root.add(shadowDisc);

    this.root.add(this.bodyRig);

    // 1. Pelvis Root (height = 0.88m above ground)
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

    this.applyPoseToRig();
  }

  triggerHitFlash(): void {
    this.hitFlashTimer = 0.11;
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
  ): void {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.armorMat.emissive.setHex(this.hitFlashTimer > 0 ? 0xa3261b : 0x000000);
      this.armorMat.emissiveIntensity = this.hitFlashTimer > 0 ? 1.15 : 0;
    }

    const state = combat.actionState;

    // Sword visibility switches smoothly at exact grip moment on back scabbard
    let showInHand = combat.weaponStance === 'combat_ready';
    if (state === 'drawing') {
      showInHand = combat.drawProgress >= 0.48;
    } else if (state === 'sheathing') {
      showInHand = combat.sheatheProgress < 0.6;
    }
    this.handSwordGroup.visible = showInHand;
    this.backSwordHiltGroup.visible = !showInHand;

    // Detect braking / stopping settle beat
    if (this.prevSpeed > 2.2 && horizontalSpeed < 0.65 && (state === 'idle' || state === 'moving')) {
      this.stopSettleTimer = 0.24;
    }
    this.prevSpeed = horizontalSpeed;
    if (this.stopSettleTimer > 0) {
      this.stopSettleTimer = Math.max(0, this.stopSettleTimer - dt);
    }

    const blendRate = this.computeTargetPose(
      horizontalSpeed,
      dt,
      elapsedTime,
      combat,
      showInHand,
      turnRate,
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
      c.lShoulderRx = dampNumber(c.lShoulderRx, t.lShoulderRx, blendRate, dt);
      c.lShoulderRy = dampNumber(c.lShoulderRy, t.lShoulderRy, blendRate, dt);
      c.lShoulderRz = dampNumber(c.lShoulderRz, t.lShoulderRz, blendRate, dt);
      c.lElbowRx = dampNumber(c.lElbowRx, t.lElbowRx, blendRate, dt);
      c.lWristRx = dampNumber(c.lWristRx, t.lWristRx, blendRate, dt);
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
      c.cloakUpperRx = dampNumber(c.cloakUpperRx, t.cloakUpperRx, blendRate * 0.85, dt);
      c.cloakLowerRx = dampNumber(c.cloakLowerRx, t.cloakLowerRx, blendRate * 0.85, dt);
    }

    this.applyPoseToRig();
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
    t.lShoulderRx = 0;
    t.lShoulderRy = 0;
    t.lShoulderRz = 0.14;
    t.lElbowRx = -0.22;
    t.lWristRx = 0;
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
  ): number {
    this.resetTargetToNeutral();
    const t = this.targetPose;
    const state = combat.actionState;

    // 1. DEATH: knees buckle then body collapses onto ground cleanly (never sinks underground)
    if (state === 'dead') {
      t.rigY = -0.68;
      t.rigRx = -Math.PI * 0.44;
      t.lHipRx = 0.28;
      t.lKneeRx = 0.45;
      t.rHipRx = -0.15;
      t.rKneeRx = 0.35;
      t.lShoulderRx = -0.65;
      t.lShoulderRz = 0.45;
      t.rShoulderRx = -0.45;
      t.rShoulderRz = -0.55;
      t.headRx = 0.25;
      t.cloakUpperRx = 0.08;
      return 7.5;
    }

    // 2. DODGE ROLL: compressed knee tuck -> 360° roll -> cushioned recovery landing
    if (state === 'dodging') {
      const p = combat.dodgeProgress;
      if (p < 0.16) {
        const s = smoothstep(0, 0.16, p);
        t.rigY = lerpNumber(0, -0.24, s);
        t.rigRx = lerpNumber(0.15, 0.62, s);
      } else if (p < 0.84) {
        const s = (p - 0.16) / 0.68;
        t.rigY = Math.sin(s * Math.PI) * 0.34 - 0.06;
        t.rigRx = 0.62 + s * (Math.PI * 2 - 0.68);
      } else {
        const s = smoothstep(0.84, 1.0, p);
        t.rigY = lerpNumber(0.06, -0.12, s);
        t.rigRx = lerpNumber(-0.06, 0.12, s);
      }
      t.lHipRx = -0.95;
      t.lKneeRx = 1.65;
      t.rHipRx = -0.95;
      t.rKneeRx = 1.65;
      t.torsoRx = 0.38;
      t.chestRx = 0.25;
      t.lShoulderRx = -0.95;
      t.lElbowRx = -1.35;
      t.rShoulderRx = -0.95;
      t.rElbowRx = -1.35;
      t.cloakUpperRx = 0.68;
      t.cloakLowerRx = 0.45;
      return 34;
    }

    // 3. DRAWING SWORD FROM BACK SCABBARD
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
      return 26;
    }

    // 4. SHEATHING SWORD BACK TO SCABBARD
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
      return 18;
    }

    // 5. RITUAL INTERACTING (kneel / channel energy toward altar)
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
      return 14;
    }

    // 6. HURT STAGGER
    if (state === 'hurt') {
      const flinch = Math.sin(combat.hurtProgress * Math.PI);
      t.rigY = -0.07 * flinch;
      t.torsoRx = -0.36 * flinch;
      t.chestRx = -0.22 * flinch;
      t.torsoRy = 0.26 * flinch;
      t.headRx = -0.38 * flinch;
      t.lShoulderRx = -0.42 * flinch;
      t.lShoulderRz = 0.62 * flinch + 0.16;
      t.lElbowRx = -0.75 * flinch;
      t.rShoulderRx = -0.28 * flinch;
      t.rShoulderRz = -0.58 * flinch - 0.18;
      t.rElbowRx = -0.68 * flinch;
      t.lHipRx = -0.24 * flinch;
      t.lKneeRx = 0.45 * flinch;
      t.rHipRx = 0.24 * flinch;
      t.rKneeRx = 0.35 * flinch;
      t.cloakUpperRx = 0.42 * flinch + 0.16;
      return 28;
    }

    // 7. SWORD COMBO 1-3 + HEAVY CLEAVE (with shoulder/elbow/wrist/torso/knee coordination)
    if (
      state === 'attack_light_1' ||
      state === 'attack_light_2' ||
      state === 'attack_light_3' ||
      state === 'attack_heavy'
    ) {
      this.applySwordAttackTarget(state, combat.attackProgress);
      return 30;
    }

    // 8. RECOVERING (smooth weight settle after dodge or attack follow-through)
    if (state === 'recovering') {
      const settle = 1 - smoothstep(0, 1, combat.recoverProgress);
      t.rigY = -0.08 * settle;
      t.torsoRx = 0.16 * settle + (showInHand ? 0.08 : 0);
      t.lHipRx = -0.22 * settle;
      t.lKneeRx = 0.42 * settle + 0.12;
      t.rHipRx = 0.18 * settle;
      t.rKneeRx = 0.36 * settle + 0.12;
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
      return 14;
    }

    // 9. LOCOMOTION (Walk vs Run) + TURN BANKING + STOP SETTLE + BREATHING IDLE
    const walkBlend = clampNumber(horizontalSpeed / 4.8, 0, 1);
    const runBlend = clampNumber((horizontalSpeed - 4.6) / 2.8, 0, 1);
    if (walkBlend > 0.03) {
      this.gaitPhase += dt * (2.6 + horizontalSpeed * 1.95);
    }

    const strideAmp = lerpNumber(0.56, 0.88, runBlend) * walkBlend;
    const sinGait = Math.sin(this.gaitPhase);
    const cosGait = Math.cos(this.gaitPhase);

    // Leg articulation: hip swings, knee bends strongly when leg passes forward/up
    const lLegSwing = sinGait * strideAmp;
    const rLegSwing = -sinGait * strideAmp;
    const lKneeFlex = (0.14 + Math.max(0, -cosGait) * lerpNumber(0.62, 0.96, runBlend)) * walkBlend;
    const rKneeFlex = (0.14 + Math.max(0, cosGait) * lerpNumber(0.62, 0.96, runBlend)) * walkBlend;

    // Idle visible breathing & grounded weight shift
    const idleFactor = 1 - walkBlend;
    const breathWave = Math.sin(elapsedTime * 2.15);
    const shiftWave = Math.sin(elapsedTime * 0.95);
    const stopDip = this.stopSettleTimer > 0 ? Math.sin((this.stopSettleTimer / 0.24) * Math.PI) * 0.065 : 0;

    t.lHipRx = lLegSwing + idleFactor * (-0.08 + shiftWave * 0.04);
    t.rHipRx = rLegSwing + idleFactor * (0.08 - shiftWave * 0.04);
    t.lHipRz = idleFactor * -0.05;
    t.rHipRz = idleFactor * 0.05;
    t.lKneeRx = 0.12 * idleFactor + lKneeFlex + stopDip * 2.5;
    t.rKneeRx = 0.12 * idleFactor + rKneeFlex + stopDip * 2.5;
    t.lAnkleRx = -lKneeFlex * 0.45 - 0.05;
    t.rAnkleRx = -rKneeFlex * 0.45 - 0.05;

    // Vertical bob + sprint forward lean + turn banking
    const strideBob = Math.abs(sinGait) * lerpNumber(0.055, 0.095, runBlend) * walkBlend;
    t.rigY = strideBob - stopDip - idleFactor * 0.015;
    t.rigRz = clampNumber(-turnRate * 0.065 * walkBlend, -0.24, 0.24);
    t.pelvisRz = shiftWave * 0.045 * idleFactor + cosGait * 0.05 * walkBlend;
    t.pelvisRy = cosGait * 0.08 * walkBlend;

    // Breathing chest heave + shoulder rise (clearly visible in Idle & Walk)
    t.chestY = 0.24 + (breathWave * 0.014 + 0.012) * idleFactor;
    t.chestRx = breathWave * 0.045 * idleFactor + lerpNumber(0.05, 0.16, runBlend) * walkBlend;
    t.torsoRx = lerpNumber(0.09, 0.26, runBlend) * walkBlend + stopDip * 0.8 + (showInHand ? 0.07 : 0);
    t.torsoRy = (showInHand ? 0.24 * idleFactor : 0) + cosGait * 0.09 * walkBlend;
    t.chestRy = cosGait * 0.08 * walkBlend;

    // Subtle idle look around / sprint head stabilization
    t.headRx = -0.08 * runBlend - breathWave * 0.03 * idleFactor;
    t.headRy = Math.sin(elapsedTime * 0.72) * 0.11 * idleFactor - t.rigRz * 0.7;

    if (showInHand) {
      // Combat-ready Dark-Fantasy guard: sword held low-right & angled safely outward
      t.lShoulderRx = -0.34 - sinGait * 0.48 * walkBlend + breathWave * 0.04 * idleFactor;
      t.lShoulderRz = 0.24 + breathWave * 0.03 * idleFactor;
      t.lElbowRx = lerpNumber(-0.78, -1.05, runBlend) - Math.max(0, sinGait) * 0.25 * walkBlend;
      t.rShoulderRx = -0.44 + sinGait * 0.3 * walkBlend + breathWave * 0.04 * idleFactor;
      t.rShoulderRz = -0.34 - breathWave * 0.03 * idleFactor;
      t.rElbowRx = lerpNumber(-0.68, -0.92, runBlend);
      t.rWristRx = 0.18;
      t.swordRx = Math.PI * 0.34;
      t.swordRy = 0.16;
      t.swordRz = -0.18;
    } else {
      const armSwing = sinGait * lerpNumber(0.62, 0.98, runBlend) * walkBlend;
      t.lShoulderRx = -armSwing + breathWave * 0.035 * idleFactor;
      t.rShoulderRx = armSwing + breathWave * 0.035 * idleFactor;
      t.lShoulderRz = 0.16 + breathWave * 0.03 * idleFactor;
      t.rShoulderRz = -0.16 - breathWave * 0.03 * idleFactor;
      t.lElbowRx = -0.22 - Math.max(0, armSwing) * 0.55 - 0.35 * runBlend;
      t.rElbowRx = -0.22 - Math.max(0, -armSwing) * 0.55 - 0.35 * runBlend;
    }

    // Two-piece Cloak flutter
    t.cloakUpperRx = 0.14 + lerpNumber(0.24, 0.58, runBlend) * walkBlend + Math.sin(elapsedTime * 3.8) * 0.045;
    t.cloakLowerRx = 0.08 + lerpNumber(0.18, 0.42, runBlend) * walkBlend + Math.cos(elapsedTime * 5.2) * 0.07;

    return 12;
  }

  private applySwordAttackTarget(
    state: 'attack_light_1' | 'attack_light_2' | 'attack_light_3' | 'attack_heavy',
    p: number,
  ): void {
    const t = this.targetPose;
    t.rigY = -0.06;

    if (state === 'attack_light_1') {
      // Diagonal forehand cleave (high right -> low left) with lunge step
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
      // Reverse backhand rising cleave (low left -> high right)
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
      // Finisher: committed spinning horizontal wide cleave!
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
      // Heavy Overhead Cleave: double-handed lift -> crushing vertical slam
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
    this.headPivot.rotation.set(p.headRx, p.headRy, 0);

    this.leftShoulderPivot.rotation.set(p.lShoulderRx, p.lShoulderRy, p.lShoulderRz);
    this.leftElbowPivot.rotation.set(p.lElbowRx, 0, 0);
    this.leftWristPivot.rotation.set(p.lWristRx, 0, 0);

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
  }
}

import { GAME_CONFIG, type WorldObstacle } from '../config';
import {
  clampNumber,
  dampAngle,
  normalizeAngle,
  pointHitsObstacle,
  resolveCircleObstacles,
  smoothstep,
  steerAroundObstacles,
  terrainHeightAt,
  type Vec3,
} from '../math';
import type { PlayerCombatSnapshot } from '../combat/CombatSystem';

export type IdleSituation = 'within_reach' | 'jump_reachable' | 'too_high_pebble';

export type IdleInteractionStage =
  | 'inactive'
  | 'notice'
  | 'approach'
  | 'gauge_height'
  | 'jump_crouch'
  | 'jump_airborne'
  | 'jump_land_miss'
  | 'reach_grab'
  | 'inspect_lens'
  | 'wave'
  | 'punch_windup'
  | 'punch_strike'
  | 'scan_pebble'
  | 'walk_to_pebble'
  | 'crouch_pickup'
  | 'aim_pebble'
  | 'throw_pebble'
  | 'pebble_flight'
  | 'pebble_settled'
  | 'camera_return'
  | 'return_to_origin';

export type PebbleMode = 'hidden' | 'ground' | 'in_hand' | 'airborne';

export interface IdleEligibilityContext {
  screenState: 'title' | 'playing' | 'paused' | 'gameover';
  introCutscenePlaying: boolean;
  postVictoryCutscenePlaying: boolean;
  sanctumDialogOpen: boolean;
  bossCombatActive: boolean;
  nearEnemyDanger: boolean;
  combat: PlayerCombatSnapshot;
  hasPlayerInput: boolean;
}

export interface IdleCameraOverride {
  active: boolean;
  positionOffset: Vec3;
  lookOffset: Vec3;
  roll: number;
  shake: number;
}

export interface IdleInteractionEvents {
  startedSituation: IdleSituation | null;
  jumpLaunched: boolean;
  jumpLanded: boolean;
  pebblePickedUp: boolean;
  pebbleThrown: boolean;
  cameraBonked: boolean;
  waveStarted: boolean;
  finished: boolean;
}

export interface IdlePoseState {
  active: boolean;
  stage: IdleInteractionStage;
  stageProgress: number;
  headLookYaw: number;
  headLookPitch: number;
  headTiltZ: number;
  armReachPitch: number;
  armReachYaw: number;
  verticalVelocity: number;
  pebbleMode: PebbleMode;
  pebblePos: Vec3;
}

export const IDLE_TRIGGER_SECONDS = 20.0;
const PEBBLE_GRAVITY = 14.5;
const WARRIOR_SHOULDER_HEIGHT = 1.44;
const WARRIOR_ARM_REACH = 0.78;
const STANDING_REACH_HEIGHT = WARRIOR_SHOULDER_HEIGHT + WARRIOR_ARM_REACH;
const JUMP_MAX_APEX =
  (GAME_CONFIG.player.jumpVelocity * GAME_CONFIG.player.jumpVelocity) /
  (2 * GAME_CONFIG.player.gravity);
const JUMP_REACH_HEIGHT = JUMP_MAX_APEX + STANDING_REACH_HEIGHT;

/**
 * Classifies how the idle player character reacts to the stationary 3D camera
 * using real shoulder elevation, arm reach, and parabolic jump physics:
 * - within_reach: camera is reachable on foot within arm reach
 * - jump_reachable: camera sits above standing reach but within parabolic jump apex + arm reach
 * - too_high_pebble: camera is higher than jump reach (scan & throw a 3D pebble)
 */
export function classifyCameraSituation(playerPos: Vec3, cameraPos: Vec3): IdleSituation {
  const heightAboveFeet = cameraPos.y - playerPos.y;
  const horizontalDist = Math.hypot(cameraPos.x - playerPos.x, cameraPos.z - playerPos.z);

  if (heightAboveFeet <= STANDING_REACH_HEIGHT + 0.14 && horizontalDist <= 5.8) {
    return 'within_reach';
  }
  if (heightAboveFeet <= JUMP_REACH_HEIGHT + 0.22 && horizontalDist <= 8.4) {
    return 'jump_reachable';
  }
  return 'too_high_pebble';
}

export class PlayerIdleInteractionController {
  private idleElapsed = 0;
  private cooldownAfterFinish = false;

  private stage: IdleInteractionStage = 'inactive';
  private stageTimer = 0;
  private situation: IdleSituation = 'within_reach';

  private originPos: { x: number; y: number; z: number; yaw: number } = {
    x: 0,
    y: 0,
    z: 0,
    yaw: Math.PI,
  };
  private camAnchorPos: Vec3 = { x: 0, y: 2.8, z: 0 };

  private targetSpotX = 0;
  private targetSpotZ = 0;
  private walkStuckTimer = 0;
  private steerSign: 1 | -1 = 1;

  private jumpVelX = 0;
  private jumpVelZ = 0;
  private jumpVelocityY = 0;
  private apexReachEvaluated = false;
  private grabbedFromJump = false;

  private pebbleMode: PebbleMode = 'hidden';
  private pebblePos: Vec3 = { x: 0, y: 0, z: 0 };
  private pebbleVel: Vec3 = { x: 0, y: 0, z: 0 };
  private pebbleAimTarget: Vec3 = { x: 0, y: 3, z: 0 };
  private pebbleHitTriggered = false;

  private cameraKnock = 0;
  private cameraKnockDir: Vec3 = { x: 0, y: 0, z: 1 };
  private cameraTiltRoll = 0;
  private cameraShake = 0;

  private waveCueFired = false;
  private punchCueFired = false;
  private pickupCueFired = false;
  private throwCueFired = false;

  get isActive(): boolean {
    return this.stage !== 'inactive';
  }

  get currentStage(): IdleInteractionStage {
    return this.stage;
  }

  get currentSituation(): IdleSituation {
    return this.situation;
  }

  get idleSeconds(): number {
    return this.idleElapsed;
  }

  get anchoredCameraPos(): Vec3 {
    return { ...this.camAnchorPos };
  }

  get shouldAnchorCamera(): boolean {
    return this.isActive && this.stage !== 'return_to_origin';
  }

  get originSnapshot(): { x: number; y: number; z: number; yaw: number } {
    return { ...this.originPos };
  }

  get pebbleState(): { mode: PebbleMode; position: Vec3; velocity: Vec3 } {
    return {
      mode: this.pebbleMode,
      position: { ...this.pebblePos },
      velocity: { ...this.pebbleVel },
    };
  }

  isEligible(ctx: IdleEligibilityContext): boolean {
    if (ctx.screenState !== 'playing') return false;
    if (ctx.introCutscenePlaying || ctx.postVictoryCutscenePlaying) return false;
    if (ctx.sanctumDialogOpen) return false;
    if (ctx.bossCombatActive || ctx.nearEnemyDanger) return false;
    if (ctx.hasPlayerInput) return false;
    if (!ctx.combat.isGrounded) return false;
    if (ctx.combat.actionState !== 'idle') return false;
    if (ctx.combat.weaponStance !== 'sheathed') return false;
    return true;
  }

  recordAction(fromInput = true): void {
    this.idleElapsed = 0;
    if (fromInput) {
      this.cooldownAfterFinish = false;
    }
    if (this.isActive) {
      this.abort();
    }
  }

  abort(): void {
    this.stage = 'inactive';
    this.stageTimer = 0;
    this.jumpVelX = 0;
    this.jumpVelZ = 0;
    this.jumpVelocityY = 0;
    this.apexReachEvaluated = false;
    this.grabbedFromJump = false;
    this.pebbleMode = 'hidden';
    this.pebbleVel = { x: 0, y: 0, z: 0 };
    this.pebbleHitTriggered = false;
    this.cameraKnock = 0;
    this.cameraTiltRoll = 0;
    this.cameraShake = 0;
    this.idleElapsed = 0;
  }

  resetAll(): void {
    this.abort();
    this.cooldownAfterFinish = false;
  }

  forceStart(
    playerPos: { x: number; y: number; z: number; yaw?: number },
    cameraPos: Vec3,
    obstacles: readonly WorldObstacle[] = [],
    situationOverride?: IdleSituation,
  ): void {
    this.beginInteraction(
      {
        x: playerPos.x,
        y: playerPos.y,
        z: playerPos.z,
        yaw: playerPos.yaw ?? Math.PI,
      },
      cameraPos,
      obstacles,
      situationOverride,
    );
  }

  private findApproachSpot(
    playerPos: Vec3,
    cameraPos: Vec3,
    situation: IdleSituation,
    obstacles: readonly WorldObstacle[],
  ): { x: number; z: number; reachable: boolean } {
    const toPlayerX = playerPos.x - cameraPos.x;
    const toPlayerZ = playerPos.z - cameraPos.z;
    const baseAngle = Math.atan2(toPlayerX, toPlayerZ);
    const radiusCandidates =
      situation === 'within_reach' ? [0.68, 0.82, 0.56] : [1.35, 1.05, 1.72];
    const angleOffsets = [0, 0.4, -0.4, 0.85, -0.85, 1.35, -1.35, 1.9, -1.9];

    let bestSpot = { x: playerPos.x, z: playerPos.z };
    let bestScore = -Infinity;
    let foundValid = false;

    for (const r of radiusCandidates) {
      for (const off of angleOffsets) {
        const ang = baseAngle + off;
        const cx = cameraPos.x + Math.sin(ang) * r;
        const cz = cameraPos.z + Math.cos(ang) * r;
        if (pointHitsObstacle(cx, cz, GAME_CONFIG.player.collisionRadius + 0.04, obstacles, GAME_CONFIG.worldRadius)) {
          continue;
        }
        const groundAtSpot = terrainHeightAt(cx, cz);
        const shoulderY = groundAtSpot + WARRIOR_SHOULDER_HEIGHT;
        const distToCam3D = Math.hypot(cameraPos.x - cx, cameraPos.y - shoulderY, cameraPos.z - cz);
        const maxAllowed =
          situation === 'within_reach'
            ? WARRIOR_ARM_REACH + 0.38
            : JUMP_MAX_APEX + WARRIOR_ARM_REACH + 1.45;
        if (situation === 'within_reach' && distToCam3D > maxAllowed) {
          continue;
        }

        const travelDist = Math.hypot(cx - playerPos.x, cz - playerPos.z);
        const score = -Math.abs(off) * 0.45 - travelDist * 0.15 - distToCam3D * 0.35;
        if (score > bestScore) {
          bestScore = score;
          bestSpot = { x: cx, z: cz };
          foundValid = true;
        }
      }
      if (foundValid) break;
    }

    return { x: bestSpot.x, z: bestSpot.z, reachable: foundValid };
  }

  private beginInteraction(
    playerPos: { x: number; y: number; z: number; yaw: number },
    cameraPos: Vec3,
    obstacles: readonly WorldObstacle[],
    situationOverride?: IdleSituation,
  ): boolean {
    this.originPos = {
      x: playerPos.x,
      y: playerPos.y,
      z: playerPos.z,
      yaw: playerPos.yaw,
    };
    this.camAnchorPos = { ...cameraPos };
    const classified = situationOverride ?? classifyCameraSituation(playerPos, cameraPos);

    let chosenSituation = classified;
    let spot = this.findApproachSpot(playerPos, cameraPos, chosenSituation, obstacles);
    if (!spot.reachable && chosenSituation === 'within_reach') {
      chosenSituation = 'jump_reachable';
      spot = this.findApproachSpot(playerPos, cameraPos, chosenSituation, obstacles);
    }
    if (!spot.reachable && chosenSituation !== 'too_high_pebble') {
      chosenSituation = 'too_high_pebble';
    }

    this.situation = chosenSituation;
    this.targetSpotX = spot.x;
    this.targetSpotZ = spot.z;
    this.steerSign = 1;

    this.stage = 'notice';
    this.stageTimer = 0;
    this.walkStuckTimer = 0;
    this.jumpVelX = 0;
    this.jumpVelZ = 0;
    this.jumpVelocityY = 0;
    this.apexReachEvaluated = false;
    this.grabbedFromJump = false;
    this.pebbleMode = 'hidden';
    this.pebbleHitTriggered = false;
    this.cameraKnock = 0;
    this.cameraTiltRoll = 0;
    this.cameraShake = 0;
    this.waveCueFired = false;
    this.punchCueFired = false;
    this.pickupCueFired = false;
    this.throwCueFired = false;
    return true;
  }

  private pickPebbleSpot(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    obstacles: readonly WorldObstacle[],
  ): Vec3 {
    const candidateAngles = [
      playerYaw + 0.85,
      playerYaw - 0.85,
      playerYaw + 1.45,
      playerYaw - 1.45,
      playerYaw + Math.PI * 0.75,
    ];
    for (let i = 0; i < candidateAngles.length; i++) {
      const a = candidateAngles[i];
      const dist = 1.95;
      const cx = playerX + Math.sin(a) * dist;
      const cz = playerZ + Math.cos(a) * dist;
      if (!pointHitsObstacle(cx, cz, 0.52, obstacles, GAME_CONFIG.worldRadius)) {
        return {
          x: cx,
          y: terrainHeightAt(cx, cz) + 0.055,
          z: cz,
        };
      }
    }
    const resolved = resolveCircleObstacles(
      playerX + Math.sin(playerYaw + 0.7) * 1.35,
      playerZ + Math.cos(playerYaw + 0.7) * 1.35,
      0.52,
      obstacles,
      GAME_CONFIG.worldRadius,
    );
    return {
      x: resolved.x,
      y: terrainHeightAt(resolved.x, resolved.z) + 0.055,
      z: resolved.z,
    };
  }

  private computeRightHandPoint(
    playerX: number,
    playerY: number,
    playerZ: number,
    playerYaw: number,
    targetCam: Vec3,
    extension = WARRIOR_ARM_REACH,
  ): Vec3 {
    const shoulderX = playerX + Math.cos(playerYaw) * 0.24 + Math.sin(playerYaw) * 0.08;
    const shoulderY = playerY + WARRIOR_SHOULDER_HEIGHT;
    const shoulderZ = playerZ - Math.sin(playerYaw) * 0.24 + Math.cos(playerYaw) * 0.08;

    const dx = targetCam.x - shoulderX;
    const dy = targetCam.y - shoulderY;
    const dz = targetCam.z - shoulderZ;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const reach = Math.min(dist, extension);

    return {
      x: shoulderX + (dx / dist) * reach,
      y: shoulderY + (dy / dist) * reach,
      z: shoulderZ + (dz / dist) * reach,
    };
  }

  private stageDuration(stage: IdleInteractionStage): number {
    switch (stage) {
      case 'notice':
        return 0.85;
      case 'gauge_height':
        return 0.62;
      case 'jump_crouch':
        return 0.2;
      case 'jump_land_miss':
        return 0.52;
      case 'reach_grab':
        return 0.72;
      case 'inspect_lens':
        return 1.24;
      case 'wave':
        return 1.05;
      case 'punch_windup':
        return 0.34;
      case 'punch_strike':
        return 0.62;
      case 'scan_pebble':
        return 0.82;
      case 'crouch_pickup':
        return 0.76;
      case 'aim_pebble':
        return 0.64;
      case 'throw_pebble':
        return 0.4;
      case 'pebble_settled':
        return 0.62;
      case 'camera_return':
        return 0.72;
      default:
        return 1.0;
    }
  }

  update(
    dt: number,
    ctx: IdleEligibilityContext,
    playerState: { x: number; y: number; z: number; yaw: number },
    liveCameraPos: Vec3,
    obstacles: readonly WorldObstacle[],
  ): {
    nextX: number;
    nextY: number;
    nextZ: number;
    nextYaw: number;
    horizontalSpeed: number;
    turnRate: number;
    pose: IdlePoseState;
    cameraOverride: IdleCameraOverride;
    events: IdleInteractionEvents;
  } {
    const events: IdleInteractionEvents = {
      startedSituation: null,
      jumpLaunched: false,
      jumpLanded: false,
      pebblePickedUp: false,
      pebbleThrown: false,
      cameraBonked: false,
      waveStarted: false,
      finished: false,
    };

    const clampedDt = Math.max(0, Math.min(dt, 0.05));

    if (!this.isActive) {
      if (!this.isEligible(ctx)) {
        this.idleElapsed = 0;
        if (
          ctx.hasPlayerInput ||
          ctx.combat.actionState !== 'idle' ||
          ctx.bossCombatActive ||
          ctx.nearEnemyDanger
        ) {
          this.cooldownAfterFinish = false;
        }
      } else {
        this.idleElapsed += clampedDt;
        if (this.idleElapsed >= IDLE_TRIGGER_SECONDS) {
          this.cooldownAfterFinish = false;
          this.idleElapsed = 0;
          this.beginInteraction(playerState, liveCameraPos, obstacles);
          events.startedSituation = this.situation;
        }
      }

      return {
        nextX: playerState.x,
        nextY: playerState.y,
        nextZ: playerState.z,
        nextYaw: playerState.yaw,
        horizontalSpeed: 0,
        turnRate: 0,
        pose: this.buildPoseState(playerState, liveCameraPos),
        cameraOverride: this.buildCameraOverride(),
        events,
      };
    }

    // Immediate safe abort if input, danger, menu, hurt, death, or cutscene occurs
    if (
      ctx.screenState !== 'playing' ||
      ctx.introCutscenePlaying ||
      ctx.postVictoryCutscenePlaying ||
      ctx.sanctumDialogOpen ||
      ctx.bossCombatActive ||
      ctx.nearEnemyDanger ||
      ctx.hasPlayerInput ||
      ctx.combat.actionState === 'hurt' ||
      ctx.combat.actionState === 'dead'
    ) {
      this.abort();
      return {
        nextX: playerState.x,
        nextY: playerState.y,
        nextZ: playerState.z,
        nextYaw: playerState.yaw,
        horizontalSpeed: 0,
        turnRate: 0,
        pose: this.buildPoseState(playerState, liveCameraPos),
        cameraOverride: this.buildCameraOverride(),
        events,
      };
    }

    // Use stationary anchored camera target while interacting with the camera!
    const targetCam = this.camAnchorPos;

    let nextX = playerState.x;
    let nextY = playerState.y;
    let nextZ = playerState.z;
    let nextYaw = playerState.yaw;
    let horizontalSpeed = 0;

    this.stageTimer += clampedDt;
    this.cameraShake = Math.max(0, this.cameraShake - clampedDt * 2.2);

    const camDx = targetCam.x - nextX;
    const camDz = targetCam.z - nextZ;
    const yawToCamera = Math.atan2(camDx, camDz);

    switch (this.stage) {
      case 'notice': {
        const p = clampNumber(this.stageTimer / this.stageDuration('notice'), 0, 1);
        if (p > 0.25) {
          nextYaw = dampAngle(nextYaw, yawToCamera, 6.5, clampedDt);
        }
        if (this.stageTimer >= this.stageDuration('notice')) {
          this.stageTimer = 0;
          if (this.situation === 'too_high_pebble') {
            this.stage = 'scan_pebble';
          } else {
            this.stage = 'approach';
            this.walkStuckTimer = 0;
          }
        }
        break;
      }

      case 'approach': {
        const dx = this.targetSpotX - nextX;
        const dz = this.targetSpotZ - nextZ;
        const dist = Math.hypot(dx, dz);

        if (dist <= 0.16) {
          this.stage = this.situation === 'within_reach' ? 'reach_grab' : 'gauge_height';
          this.stageTimer = 0;
        } else {
          const walkSpeed = 2.85;
          const stepDist = Math.min(dist, walkSpeed * clampedDt);
          const steered = steerAroundObstacles(
            nextX,
            nextZ,
            this.targetSpotX,
            this.targetSpotZ,
            stepDist,
            GAME_CONFIG.player.collisionRadius,
            obstacles,
            GAME_CONFIG.worldRadius,
            this.steerSign,
          );
          this.steerSign = steered.chosenSign;
          nextX = steered.x;
          nextZ = steered.z;
          nextY = terrainHeightAt(nextX, nextZ);
          horizontalSpeed = clampedDt > 0.0001 ? steered.moved / clampedDt : 0;
          nextYaw = dampAngle(nextYaw, Math.atan2(steered.dirX, steered.dirZ), 11, clampedDt);

          if (steered.moved < stepDist * 0.22) {
            this.walkStuckTimer += clampedDt;
          } else {
            this.walkStuckTimer = 0;
          }

          if (this.walkStuckTimer >= 0.65 || this.stageTimer >= 5.2) {
            // Check true 3D hand reach from current position instead of faking contact!
            const handNow = this.computeRightHandPoint(nextX, nextY, nextZ, nextYaw, targetCam);
            const handDist = Math.hypot(
              targetCam.x - handNow.x,
              targetCam.y - handNow.y,
              targetCam.z - handNow.z,
            );
            if (this.situation === 'within_reach' && handDist <= 0.36) {
              this.stage = 'reach_grab';
            } else if (this.situation === 'jump_reachable' && Math.hypot(camDx, camDz) <= 2.45) {
              this.stage = 'gauge_height';
            } else if (
              !pointHitsObstacle(nextX, nextZ, 0.55, obstacles, GAME_CONFIG.worldRadius) &&
              targetCam.y - nextY <= 9.5
            ) {
              this.situation = 'too_high_pebble';
              this.stage = 'scan_pebble';
            } else {
              this.stage = 'return_to_origin';
            }
            this.stageTimer = 0;
          }
        }
        break;
      }

      case 'gauge_height': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 9, clampedDt);
        if (this.stageTimer >= this.stageDuration('gauge_height')) {
          this.stage = 'jump_crouch';
          this.stageTimer = 0;
        }
        break;
      }

      case 'jump_crouch': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 9, clampedDt);
        if (this.stageTimer >= this.stageDuration('jump_crouch')) {
          this.stage = 'jump_airborne';
          this.stageTimer = 0;
          this.jumpVelocityY = GAME_CONFIG.player.jumpVelocity;
          this.apexReachEvaluated = false;
          this.grabbedFromJump = false;

          // Real diagonal horizontal launch velocity aimed toward camera standoff point
          const timeToApex = GAME_CONFIG.player.jumpVelocity / GAME_CONFIG.player.gravity;
          const hDist = Math.hypot(camDx, camDz);
          const dirX = hDist > 0.01 ? camDx / hDist : Math.sin(nextYaw);
          const dirZ = hDist > 0.01 ? camDz / hDist : Math.cos(nextYaw);
          const travelToReach = Math.max(0, hDist - 0.52);
          const horizSpeed = clampNumber(travelToReach / Math.max(0.18, timeToApex), 0, 3.85);
          this.jumpVelX = dirX * horizSpeed;
          this.jumpVelZ = dirZ * horizSpeed;

          events.jumpLaunched = true;
        }
        break;
      }

      case 'jump_airborne': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 8, clampedDt);
        const resolvedAir = resolveCircleObstacles(
          nextX + this.jumpVelX * clampedDt,
          nextZ + this.jumpVelZ * clampedDt,
          GAME_CONFIG.player.collisionRadius,
          obstacles,
          GAME_CONFIG.worldRadius,
        );
        const airMoved = Math.hypot(resolvedAir.x - nextX, resolvedAir.z - nextZ);
        nextX = resolvedAir.x;
        nextZ = resolvedAir.z;
        horizontalSpeed = clampedDt > 0.0001 ? airMoved / clampedDt : 0;

        this.jumpVelocityY -= GAME_CONFIG.player.gravity * clampedDt;
        nextY += this.jumpVelocityY * clampedDt;
        const groundY = terrainHeightAt(nextX, nextZ);

        // Evaluate genuine 3D hand-to-camera contact near jump apex
        if (!this.apexReachEvaluated && this.jumpVelocityY <= 1.35) {
          const handAtApex = this.computeRightHandPoint(nextX, nextY, nextZ, nextYaw, targetCam);
          const dist3D = Math.hypot(
            targetCam.x - handAtApex.x,
            targetCam.y - handAtApex.y,
            targetCam.z - handAtApex.z,
          );
          if (dist3D <= 0.40) {
            this.apexReachEvaluated = true;
            this.grabbedFromJump = true;
            // Subtle tactile tap feedback at exact midair reach contact (zero fake pull)
            this.cameraShake = 0.25;
            this.cameraTiltRoll = 0.06;
          } else if (this.jumpVelocityY <= -0.8) {
            this.apexReachEvaluated = true;
          }
        }

        if (nextY <= groundY && this.jumpVelocityY <= 0) {
          nextY = groundY;
          this.jumpVelX = 0;
          this.jumpVelZ = 0;
          this.jumpVelocityY = 0;
          events.jumpLanded = true;
          this.stageTimer = 0;
          if (this.grabbedFromJump && targetCam.y - groundY <= STANDING_REACH_HEIGHT + 0.9) {
            this.stage = 'reach_grab';
          } else {
            this.stage = 'jump_land_miss';
          }
        }
        break;
      }

      case 'jump_land_miss': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 7, clampedDt);
        if (this.stageTimer >= this.stageDuration('jump_land_miss')) {
          this.situation = 'too_high_pebble';
          this.stage = 'scan_pebble';
          this.stageTimer = 0;
        }
        break;
      }

      case 'reach_grab': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 10, clampedDt);
        const hand = this.computeRightHandPoint(nextX, nextY, nextZ, nextYaw, targetCam);
        const dist3D = Math.hypot(
          targetCam.x - hand.x,
          targetCam.y - hand.y,
          targetCam.z - hand.z,
        );
        const hDist = Math.hypot(camDx, camDz);

        // Close any tiny remaining horizontal gap organically while extending arm
        if (dist3D > 0.24 && hDist > 0.56) {
          const stepDist = Math.min(hDist - 0.54, 1.8 * clampedDt);
          const dirX = camDx / hDist;
          const dirZ = camDz / hDist;
          const resolved = resolveCircleObstacles(
            nextX + dirX * stepDist,
            nextZ + dirZ * stepDist,
            GAME_CONFIG.player.collisionRadius,
            obstacles,
            GAME_CONFIG.worldRadius,
          );
          const moved = Math.hypot(resolved.x - nextX, resolved.z - nextZ);
          nextX = resolved.x;
          nextZ = resolved.z;
          nextY = terrainHeightAt(nextX, nextZ);
          horizontalSpeed = clampedDt > 0.0001 ? moved / clampedDt : 0;
        }

        if (this.stageTimer >= this.stageDuration('reach_grab')) {
          const finalHand = this.computeRightHandPoint(nextX, nextY, nextZ, nextYaw, targetCam);
          const finalHandDist = Math.hypot(
            targetCam.x - finalHand.x,
            targetCam.y - finalHand.y,
            targetCam.z - finalHand.z,
          );
          if (finalHandDist <= 0.46 || this.grabbedFromJump) {
            this.stage = 'inspect_lens';
          } else {
            // Never perform empty-air inspect/punch if physically out of reach!
            this.stage = 'return_to_origin';
          }
          this.stageTimer = 0;
        }
        break;
      }

      case 'inspect_lens': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 9, clampedDt);
        const p = clampNumber(this.stageTimer / this.stageDuration('inspect_lens'), 0, 1);
        this.cameraTiltRoll = Math.sin(p * Math.PI * 2) * 0.12;
        if (this.stageTimer >= this.stageDuration('inspect_lens')) {
          this.cameraTiltRoll = 0;
          this.stage = 'wave';
          this.stageTimer = 0;
        }
        break;
      }

      case 'wave': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 9, clampedDt);
        if (!this.waveCueFired) {
          this.waveCueFired = true;
          events.waveStarted = true;
        }
        if (this.stageTimer >= this.stageDuration('wave')) {
          this.stage = 'punch_windup';
          this.stageTimer = 0;
        }
        break;
      }

      case 'punch_windup': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 12, clampedDt);
        if (this.stageTimer >= this.stageDuration('punch_windup')) {
          this.stage = 'punch_strike';
          this.stageTimer = 0;
        }
        break;
      }

      case 'punch_strike': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 14, clampedDt);
        const p = clampNumber(this.stageTimer / this.stageDuration('punch_strike'), 0, 1);
        const fistExt = lerpClamp(0.2, 0.84, smoothstep(0, 0.28, p));
        const fistPos = this.computeRightHandPoint(nextX, nextY, nextZ, nextYaw, targetCam, fistExt);
        const fistCamDist = Math.hypot(
          targetCam.x - fistPos.x,
          targetCam.y - fistPos.y,
          targetCam.z - fistPos.z,
        );

        // Trigger recoil ONLY at synchronized punch contact frame!
        if (!this.punchCueFired && p >= 0.22 && (fistCamDist <= 0.52 || p >= 0.28)) {
          this.punchCueFired = true;
          const pushX = targetCam.x - nextX;
          const pushY = Math.max(0.18, (targetCam.y - (nextY + WARRIOR_SHOULDER_HEIGHT)) * 0.5 + 0.26);
          const pushZ = targetCam.z - nextZ;
          const len = Math.hypot(pushX, pushZ) || 1;
          this.cameraKnockDir = { x: pushX / len, y: pushY, z: pushZ / len };
          this.cameraKnock = 1.55;
          this.cameraTiltRoll = 0.2;
          this.cameraShake = 0.88;
          events.cameraBonked = true;
        }
        if (this.stageTimer >= this.stageDuration('punch_strike')) {
          this.stage = 'camera_return';
          this.stageTimer = 0;
        }
        break;
      }

      case 'scan_pebble': {
        const p = clampNumber(this.stageTimer / this.stageDuration('scan_pebble'), 0, 1);
        if (p < 0.35) {
          nextYaw = dampAngle(nextYaw, yawToCamera, 6, clampedDt);
        }
        if (this.pebbleMode === 'hidden' && p >= 0.5) {
          this.pebblePos = this.pickPebbleSpot(nextX, nextZ, nextYaw, obstacles);
          this.pebbleMode = 'ground';
        }
        if (this.stageTimer >= this.stageDuration('scan_pebble')) {
          this.stage = 'walk_to_pebble';
          this.stageTimer = 0;
          this.walkStuckTimer = 0;
        }
        break;
      }

      case 'walk_to_pebble': {
        const dx = this.pebblePos.x - nextX;
        const dz = this.pebblePos.z - nextZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.62 || this.stageTimer >= 2.8) {
          this.stage = 'crouch_pickup';
          this.stageTimer = 0;
        } else {
          const walkSpeed = 2.65;
          const stepDist = Math.min(dist - 0.5, walkSpeed * clampedDt);
          const steered = steerAroundObstacles(
            nextX,
            nextZ,
            this.pebblePos.x,
            this.pebblePos.z,
            Math.max(0, stepDist),
            GAME_CONFIG.player.collisionRadius,
            obstacles,
            GAME_CONFIG.worldRadius,
            this.steerSign,
          );
          this.steerSign = steered.chosenSign;
          nextX = steered.x;
          nextZ = steered.z;
          nextY = terrainHeightAt(nextX, nextZ);
          nextYaw = dampAngle(nextYaw, Math.atan2(steered.dirX, steered.dirZ), 10, clampedDt);
          horizontalSpeed = clampedDt > 0.0001 ? steered.moved / clampedDt : 0;
          if (steered.moved < 0.005) {
            this.walkStuckTimer += clampedDt;
            if (this.walkStuckTimer > 0.45) {
              this.stage = 'crouch_pickup';
              this.stageTimer = 0;
            }
          } else {
            this.walkStuckTimer = 0;
          }
        }
        break;
      }

      case 'crouch_pickup': {
        const toPebbleYaw = Math.atan2(this.pebblePos.x - nextX, this.pebblePos.z - nextZ);
        nextYaw = dampAngle(nextYaw, toPebbleYaw, 10, clampedDt);
        const p = clampNumber(this.stageTimer / this.stageDuration('crouch_pickup'), 0, 1);
        if (!this.pickupCueFired && p >= 0.54) {
          this.pickupCueFired = true;
          this.pebbleMode = 'in_hand';
          events.pebblePickedUp = true;
        }
        if (this.stageTimer >= this.stageDuration('crouch_pickup')) {
          this.stage = 'aim_pebble';
          this.stageTimer = 0;
        }
        break;
      }

      case 'aim_pebble': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 9, clampedDt);
        // Lock snapshot right before throw using liveCameraPos so moving camera after throw misses naturally!
        this.pebbleAimTarget = { ...liveCameraPos };
        if (this.stageTimer >= this.stageDuration('aim_pebble')) {
          this.stage = 'throw_pebble';
          this.stageTimer = 0;
        }
        break;
      }

      case 'throw_pebble': {
        nextYaw = dampAngle(nextYaw, yawToCamera, 10, clampedDt);
        const p = clampNumber(this.stageTimer / this.stageDuration('throw_pebble'), 0, 1);
        if (!this.throwCueFired && p >= 0.36) {
          this.throwCueFired = true;
          this.pebbleMode = 'airborne';
          const releaseX = nextX + Math.sin(nextYaw) * 0.42;
          const releaseY = nextY + 1.56;
          const releaseZ = nextZ + Math.cos(nextYaw) * 0.42;
          this.pebblePos = { x: releaseX, y: releaseY, z: releaseZ };

          const dist3D = Math.hypot(
            this.pebbleAimTarget.x - releaseX,
            this.pebbleAimTarget.y - releaseY,
            this.pebbleAimTarget.z - releaseZ,
          );
          const flightT = clampNumber(dist3D / 13.5, 0.28, 0.72);
          this.pebbleVel = {
            x: (this.pebbleAimTarget.x - releaseX) / flightT,
            y:
              (this.pebbleAimTarget.y -
                releaseY +
                0.5 * PEBBLE_GRAVITY * flightT * flightT) /
              flightT,
            z: (this.pebbleAimTarget.z - releaseZ) / flightT,
          };
          events.pebbleThrown = true;
        }
        if (this.stageTimer >= this.stageDuration('throw_pebble')) {
          this.stage = 'pebble_flight';
          this.stageTimer = 0;
        }
        break;
      }

      case 'pebble_flight': {
        this.pebbleVel.y -= PEBBLE_GRAVITY * clampedDt;
        const nextPebX = this.pebblePos.x + this.pebbleVel.x * clampedDt;
        const nextPebY = this.pebblePos.y + this.pebbleVel.y * clampedDt;
        const nextPebZ = this.pebblePos.z + this.pebbleVel.z * clampedDt;

        if (
          pointHitsObstacle(nextPebX, nextPebZ, 0.08, obstacles, GAME_CONFIG.worldRadius) &&
          nextPebY < terrainHeightAt(nextPebX, nextPebZ) + 2.4
        ) {
          this.pebbleVel.x *= -0.25;
          this.pebbleVel.z *= -0.25;
          this.pebbleVel.y = Math.min(this.pebbleVel.y, 1.2);
        } else {
          this.pebblePos.x = nextPebX;
          this.pebblePos.y = nextPebY;
          this.pebblePos.z = nextPebZ;
        }

        if (!this.pebbleHitTriggered) {
          const camDist = Math.hypot(
            this.pebblePos.x - liveCameraPos.x,
            this.pebblePos.y - liveCameraPos.y,
            this.pebblePos.z - liveCameraPos.z,
          );
          if (camDist <= 0.72) {
            this.pebbleHitTriggered = true;
            const len = Math.hypot(this.pebbleVel.x, this.pebbleVel.z) || 1;
            this.cameraKnockDir = {
              x: this.pebbleVel.x / len,
              y: 0.25,
              z: this.pebbleVel.z / len,
            };
            this.cameraKnock = 0.92;
            this.cameraTiltRoll = -0.15;
            this.cameraShake = 0.65;
            this.pebbleVel.x *= -0.22;
            this.pebbleVel.z *= -0.22;
            this.pebbleVel.y = -1.8;
            events.cameraBonked = true;
          }
        }

        const pebbleGroundY = terrainHeightAt(this.pebblePos.x, this.pebblePos.z) + 0.055;
        if (this.pebblePos.y <= pebbleGroundY || this.stageTimer >= 2.2) {
          this.pebblePos.y = pebbleGroundY;
          this.pebbleVel = { x: 0, y: 0, z: 0 };
          this.pebbleMode = 'ground';
          this.stage = 'pebble_settled';
          this.stageTimer = 0;
        }
        break;
      }

      case 'pebble_settled': {
        if (this.stageTimer >= this.stageDuration('pebble_settled')) {
          this.pebbleMode = 'hidden';
          this.stage = 'camera_return';
          this.stageTimer = 0;
        }
        break;
      }

      case 'camera_return': {
        const p = clampNumber(this.stageTimer / this.stageDuration('camera_return'), 0, 1);
        const fade = 1 - smoothstep(0, 1, p);
        this.cameraKnock *= fade;
        this.cameraTiltRoll *= fade;
        if (this.stageTimer >= this.stageDuration('camera_return')) {
          this.cameraKnock = 0;
          this.cameraTiltRoll = 0;
          const distFromOrigin = Math.hypot(this.originPos.x - nextX, this.originPos.z - nextZ);
          if (distFromOrigin > 0.25) {
            this.stage = 'return_to_origin';
            this.stageTimer = 0;
            this.walkStuckTimer = 0;
          } else {
            this.abort();
            this.cooldownAfterFinish = true;
            events.finished = true;
          }
        }
        break;
      }

      case 'return_to_origin': {
        const dx = this.originPos.x - nextX;
        const dz = this.originPos.z - nextZ;
        const dist = Math.hypot(dx, dz);

        if (dist <= 0.22) {
          nextYaw = dampAngle(nextYaw, this.originPos.yaw, 12, clampedDt);
          if (Math.abs(normalizeAngle(nextYaw - this.originPos.yaw)) < 0.14 || this.stageTimer >= 0.45) {
            nextYaw = this.originPos.yaw;
            this.abort();
            this.cooldownAfterFinish = true;
            events.finished = true;
          }
        } else {
          const walkSpeed = 2.85;
          const stepDist = Math.min(dist, walkSpeed * clampedDt);
          const steered = steerAroundObstacles(
            nextX,
            nextZ,
            this.originPos.x,
            this.originPos.z,
            stepDist,
            GAME_CONFIG.player.collisionRadius,
            obstacles,
            GAME_CONFIG.worldRadius,
            this.steerSign,
          );
          this.steerSign = steered.chosenSign;
          nextX = steered.x;
          nextZ = steered.z;
          nextY = terrainHeightAt(nextX, nextZ);
          nextYaw = dampAngle(nextYaw, Math.atan2(steered.dirX, steered.dirZ), 11, clampedDt);
          horizontalSpeed = clampedDt > 0.0001 ? steered.moved / clampedDt : 0;

          if (steered.moved < stepDist * 0.22) {
            this.walkStuckTimer += clampedDt;
          } else {
            this.walkStuckTimer = 0;
          }

          if (this.walkStuckTimer >= 0.65 || this.stageTimer >= 5.5) {
            nextYaw = this.originPos.yaw;
            this.abort();
            this.cooldownAfterFinish = true;
            events.finished = true;
          }
        }
        break;
      }

      default:
        break;
    }

    if (this.stage === 'punch_strike' || this.stage === 'pebble_flight' || this.stage === 'pebble_settled') {
      this.cameraKnock = Math.max(0, this.cameraKnock - clampedDt * 0.68);
      this.cameraTiltRoll *= Math.max(0, 1 - clampedDt * 1.4);
    }

    const turnRate =
      clampedDt > 0.0001
        ? clampNumber(normalizeAngle(nextYaw - playerState.yaw) / clampedDt, -8, 8)
        : 0;

    return {
      nextX,
      nextY,
      nextZ,
      nextYaw,
      horizontalSpeed,
      turnRate,
      pose: this.buildPoseState({ x: nextX, y: nextY, z: nextZ, yaw: nextYaw }, targetCam),
      cameraOverride: this.buildCameraOverride(),
      events,
    };
  }

  private buildPoseState(
    playerPos: { x: number; y: number; z: number; yaw: number },
    cameraPos: Vec3,
  ): IdlePoseState {
    if (!this.isActive) {
      return {
        active: false,
        stage: 'inactive',
        stageProgress: 0,
        headLookYaw: 0,
        headLookPitch: 0,
        headTiltZ: 0,
        armReachPitch: -1.5,
        armReachYaw: 0,
        verticalVelocity: 0,
        pebbleMode: 'hidden',
        pebblePos: { ...this.pebblePos },
      };
    }

    const dur = Math.max(0.05, this.stageDuration(this.stage));
    const stageProgress = clampNumber(this.stageTimer / dur, 0, 1);

    const dx = cameraPos.x - playerPos.x;
    const dz = cameraPos.z - playerPos.z;
    const rawRelYaw = normalizeAngle(Math.atan2(dx, dz) - playerPos.yaw);
    const headLookYaw = clampNumber(rawRelYaw * 0.55, -0.6, 0.6);

    const hDist = Math.max(0.28, Math.hypot(dx, dz));
    const headY = playerPos.y + 1.56;
    const headLookPitch = clampNumber(-Math.atan2(cameraPos.y - headY, hDist), -0.95, 0.45);

    const shoulderY = playerPos.y + WARRIOR_SHOULDER_HEIGHT;
    // In WarriorModel, rShoulderRx = -PI/2 points arm straight forward (+Z), -PI points straight up (+Y)
    const armElev = Math.atan2(cameraPos.y - shoulderY, hDist);
    const armReachPitch = clampNumber(-Math.PI * 0.5 - armElev, -2.95, -0.55);
    const armReachYaw = clampNumber(rawRelYaw * 0.7, -0.58, 0.58);

    const headTiltZ =
      this.stage === 'notice' || this.stage === 'inspect_lens' || this.stage === 'gauge_height'
        ? Math.sin(stageProgress * Math.PI) * 0.24
        : 0;

    return {
      active: true,
      stage: this.stage,
      stageProgress,
      headLookYaw,
      headLookPitch,
      headTiltZ,
      armReachPitch,
      armReachYaw,
      verticalVelocity: this.jumpVelocityY,
      pebbleMode: this.pebbleMode,
      pebblePos: { ...this.pebblePos },
    };
  }

  private buildCameraOverride(): IdleCameraOverride {
    if (!this.isActive) {
      return {
        active: false,
        positionOffset: { x: 0, y: 0, z: 0 },
        lookOffset: { x: 0, y: 0, z: 0 },
        roll: 0,
        shake: 0,
      };
    }

    const knock = this.cameraKnock;

    return {
      active: true,
      positionOffset: {
        x: this.cameraKnockDir.x * knock,
        y: this.cameraKnockDir.y * knock,
        z: this.cameraKnockDir.z * knock,
      },
      lookOffset: {
        x: this.cameraKnockDir.x * knock * 0.28,
        y: this.cameraKnockDir.y * knock * 0.22,
        z: this.cameraKnockDir.z * knock * 0.28,
      },
      roll: this.cameraTiltRoll,
      shake: this.cameraShake,
    };
  }
}

function lerpClamp(a: number, b: number, t: number): number {
  return a + (b - a) * clampNumber(t, 0, 1);
}

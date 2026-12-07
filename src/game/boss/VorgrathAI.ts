import { GAME_CONFIG, type WorldObstacle } from '../config';
import {
  clampNumber,
  dampAngle,
  lerpNumber,
  normalizeAngle,
  resolveCircleObstacles,
  terrainHeightAt,
} from '../math';

export type BossPhase = 1 | 2 | 3;

export type BossAttackId =
  | 'root_slam'      // 1. Pancada vertical de raiz (close)
  | 'colossal_sweep' // 2. Varredura colossal (close wide arc, no tracking once started)
  | 'double_crush'   // 3. Esmagamento duplo (close two-beat slam)
  | 'trunk_charge'   // 4. Investida de tronco (close->mid dash respecting collisions)
  | 'root_grab'      // 5. Tentativa de agarrão com raízes (close/mid snare hazard)
  | 'boulder_throw'  // 6. Arrancar pedra do solo e arremessar (all phases, parabolic physics)
  | 'root_lance'     // 7. Lança-raízes (ranged sequential ground spikes)
  | 'thorn_rain'     // 8. Disparo de espinhos (ranged crown projectile volley)
  | 'forest_prison'  // 9. Prisão da floresta (ranged multi-zone rings with safe gaps)
  | 'root_wave'      // 10. Onda de raízes (ranged traveling ground crest)
  | 'trunk_rain';    // 11. Chuva de troncos (phase 3 falling logs with ground telegraphs)

export const ALL_BOSS_ATTACKS: readonly BossAttackId[] = [
  'root_slam',
  'colossal_sweep',
  'double_crush',
  'trunk_charge',
  'root_grab',
  'boulder_throw',
  'root_lance',
  'thorn_rain',
  'forest_prison',
  'root_wave',
  'trunk_rain',
];

export type BossAiState =
  | 'buried'
  | 'pursue'
  | 'telegraph'
  | 'execute'
  | 'recover'
  | 'phase_shift'
  | 'defeated';

export type BoulderStage = 'inactive' | 'extracting' | 'lifting' | 'airborne' | 'impacted';

export interface BossBoulder {
  active: boolean;
  stage: BoulderStage;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  extractX: number;
  extractZ: number;
  extractProgress: number;
  targetX: number;
  targetZ: number;
  radius: number;
  impactRadius: number;
  damage: number;
  hitPlayer: boolean;
  impactTimer: number;
  impactDuration: number;
  rotX: number;
  rotZ: number;
}

export interface BossGroundHazard {
  id: number;
  kind: 'slam_ring' | 'root_snare' | 'root_spike' | 'prison_ring' | 'falling_trunk';
  x: number;
  z: number;
  radius: number;
  warningTimer: number;
  warningDuration: number;
  activeTimer: number;
  activeDuration: number;
  damage: number;
  snareDuration: number;
  triggered: boolean;
  hitPlayer: boolean;
}

export interface BossProjectile {
  id: number;
  kind: 'thorn';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  damage: number;
  age: number;
  maxAge: number;
  hitPlayer: boolean;
}

export interface BossWaveHazard {
  id: number;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  speed: number;
  halfWidth: number;
  thickness: number;
  age: number;
  maxAge: number;
  damage: number;
  hitPlayer: boolean;
}

export interface BossAttackSpec {
  id: BossAttackId;
  category: 'close' | 'ranged';
  minPhase: BossPhase;
  minRange: number;
  maxRange: number;
  telegraphDuration: number;
  executeDuration: number;
  recoverDuration: number;
}

export const BOSS_ATTACK_SPECS: Record<BossAttackId, BossAttackSpec> = {
  root_slam: {
    id: 'root_slam',
    category: 'close',
    minPhase: 1,
    minRange: 0,
    maxRange: 5.8,
    telegraphDuration: 0.92,
    executeDuration: 0.42,
    recoverDuration: 0.85,
  },
  colossal_sweep: {
    id: 'colossal_sweep',
    category: 'close',
    minPhase: 1,
    minRange: 0,
    maxRange: 6.4,
    telegraphDuration: 1.05,
    executeDuration: 0.48,
    recoverDuration: 0.96,
  },
  double_crush: {
    id: 'double_crush',
    category: 'close',
    minPhase: 2,
    minRange: 0,
    maxRange: 6.2,
    telegraphDuration: 0.9,
    executeDuration: 0.95,
    recoverDuration: 1.05,
  },
  trunk_charge: {
    id: 'trunk_charge',
    category: 'close',
    minPhase: 1,
    minRange: 4.5,
    maxRange: 13.5,
    telegraphDuration: 1.05,
    executeDuration: 0.72,
    recoverDuration: 1.15,
  },
  root_grab: {
    id: 'root_grab',
    category: 'close',
    minPhase: 2,
    minRange: 2.0,
    maxRange: 9.5,
    telegraphDuration: 1.05,
    executeDuration: 0.45,
    recoverDuration: 0.88,
  },
  boulder_throw: {
    id: 'boulder_throw',
    category: 'ranged',
    minPhase: 1,
    minRange: 4.8,
    maxRange: 21.0,
    telegraphDuration: 1.56,
    executeDuration: 0.72,
    recoverDuration: 1.08,
  },
  root_lance: {
    id: 'root_lance',
    category: 'ranged',
    minPhase: 1,
    minRange: 5.0,
    maxRange: 18.0,
    telegraphDuration: 0.88,
    executeDuration: 0.68,
    recoverDuration: 0.88,
  },
  thorn_rain: {
    id: 'thorn_rain',
    category: 'ranged',
    minPhase: 2,
    minRange: 5.5,
    maxRange: 20.0,
    telegraphDuration: 0.95,
    executeDuration: 0.65,
    recoverDuration: 0.85,
  },
  forest_prison: {
    id: 'forest_prison',
    category: 'ranged',
    minPhase: 2,
    minRange: 4.0,
    maxRange: 19.0,
    telegraphDuration: 1.15,
    executeDuration: 0.55,
    recoverDuration: 0.95,
  },
  root_wave: {
    id: 'root_wave',
    category: 'ranged',
    minPhase: 1,
    minRange: 4.5,
    maxRange: 18.0,
    telegraphDuration: 0.96,
    executeDuration: 0.48,
    recoverDuration: 0.9,
  },
  trunk_rain: {
    id: 'trunk_rain',
    category: 'ranged',
    minPhase: 3,
    minRange: 3.5,
    maxRange: 20.0,
    telegraphDuration: 1.18,
    executeDuration: 0.9,
    recoverDuration: 1.05,
  },
};

export interface BossAiEvents {
  phaseChangedTo: BossPhase | null;
  attackTelegraphStarted: BossAttackId | null;
  attackExecuted: BossAttackId | null;
  hazardErupted: BossGroundHazard['kind'] | null;
  boulderExtracted: boolean;
  boulderThrown: boolean;
  boulderImpacted: { x: number; y: number; z: number } | null;
}

export interface BossPlayerHitResult {
  damage: number;
  knockbackX: number;
  knockbackZ: number;
  snareDuration: number;
  sourceAttack: BossAttackId | 'hazard';
  originX: number;
  originZ: number;
}

const BOULDER_GRAVITY = 19.2;

export class VorgrathAIController {
  x = GAME_CONFIG.boss.arenaX;
  z = GAME_CONFIG.boss.arenaZ;
  yaw = 0;

  hp = GAME_CONFIG.boss.maxHp;
  maxHp = GAME_CONFIG.boss.maxHp;
  phase: BossPhase = 1;
  state: BossAiState = 'buried';

  currentAttack: BossAttackId | null = null;
  stateTimer = 0;
  stateDuration = 0;
  decisionCooldown = 0.6;

  // Locked target parameters set during telegraph / execution start (no mid-swing tracking!)
  lockedTargetX = 0;
  lockedTargetZ = 0;
  lockedFacingYaw = 0;

  hazards: BossGroundHazard[] = [];
  projectiles: BossProjectile[] = [];
  waves: BossWaveHazard[] = [];

  // Single pooled reusable 3D boulder state (never accumulates instances across throws)
  readonly boulder: BossBoulder = {
    active: false,
    stage: 'inactive',
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    extractX: 0,
    extractZ: 0,
    extractProgress: 0,
    targetX: 0,
    targetZ: 0,
    radius: 0.92,
    impactRadius: 2.85,
    damage: 25,
    hitPlayer: false,
    impactTimer: 0,
    impactDuration: 0.55,
    rotX: 0,
    rotZ: 0,
  };

  private nextEntityId = 1;
  private recentAttacks: BossAttackId[] = [];
  private attackRollCounter = 0;
  private sweepHitPlayer = false;
  private doubleBeat1Done = false;
  private doubleBeat2Done = false;
  private chargeHitPlayer = false;
  private lanceSpawnedCount = 0;
  private thornsFired = false;
  private waveFired = false;
  private boulderExtractedThisCast = false;
  private boulderReleasedThisCast = false;
  private boulderImpactWindowDone = false;
  private pendingPhaseEvent: BossPhase | null = null;

  private lastPlayerX = 0;
  private lastPlayerZ = GAME_CONFIG.boss.arenaZ + 14;
  private playerVelX = 0;
  private playerVelZ = 0;
  private hasPlayerSample = false;

  get isDead(): boolean {
    return this.state === 'defeated' || this.hp <= 0;
  }

  get phaseLabel(): string {
    if (this.phase === 1) return 'FASE I — DESPERTAR';
    if (this.phase === 2) return 'FASE II — FÚRIA DAS RAÍZES';
    return 'FASE III — O INVENCÍVEL';
  }

  get phaseNormalizedSpeed(): number {
    if (this.phase === 1) return 1.0;
    if (this.phase === 2) return 1.12;
    return 1.24;
  }

  get telegraphProgress(): number {
    if (this.state !== 'telegraph' || this.stateDuration <= 0) return 0;
    return clampNumber(this.stateTimer / this.stateDuration, 0, 1);
  }

  get executeProgress(): number {
    if (this.state !== 'execute' || this.stateDuration <= 0) return 0;
    return clampNumber(this.stateTimer / this.stateDuration, 0, 1);
  }

  reset(startBuried = true): void {
    this.x = GAME_CONFIG.boss.arenaX;
    this.z = GAME_CONFIG.boss.arenaZ;
    this.yaw = 0;
    this.hp = this.maxHp;
    this.phase = 1;
    this.state = startBuried ? 'buried' : 'pursue';
    this.currentAttack = null;
    this.stateTimer = 0;
    this.stateDuration = 0;
    this.decisionCooldown = 0.55;
    this.hazards = [];
    this.projectiles = [];
    this.waves = [];
    this.recentAttacks = [];
    this.attackRollCounter = 0;
    this.pendingPhaseEvent = null;
    this.hasPlayerSample = false;
    this.playerVelX = 0;
    this.playerVelZ = 0;
    this.resetBoulder();
    this.clearSwingFlags();
  }

  private resetBoulder(): void {
    this.boulder.active = false;
    this.boulder.stage = 'inactive';
    this.boulder.x = 0;
    this.boulder.y = -10;
    this.boulder.z = 0;
    this.boulder.vx = 0;
    this.boulder.vy = 0;
    this.boulder.vz = 0;
    this.boulder.extractProgress = 0;
    this.boulder.hitPlayer = false;
    this.boulder.impactTimer = 0;
    this.boulder.rotX = 0;
    this.boulder.rotZ = 0;
  }

  activateCombat(): void {
    if (this.hp <= 0) return;
    this.state = 'pursue';
    this.currentAttack = null;
    this.stateTimer = 0;
    this.decisionCooldown = 0.45;
  }

  applyDamage(amount: number): {
    applied: boolean;
    killed: boolean;
    phaseTriggered: BossPhase | null;
  } {
    if (this.isDead || this.state === 'buried') {
      return { applied: false, killed: false, phaseTriggered: null };
    }

    this.hp = clampNumber(this.hp - amount, 0, this.maxHp);
    if (this.hp <= 0) {
      this.state = 'defeated';
      this.currentAttack = null;
      this.stateTimer = 0;
      this.hazards = [];
      this.projectiles = [];
      this.waves = [];
      this.resetBoulder();
      return { applied: true, killed: true, phaseTriggered: null };
    }

    const ratio = this.hp / this.maxHp;
    let phaseTriggered: BossPhase | null = null;
    if (this.phase < 3 && ratio <= GAME_CONFIG.boss.phase3HpRatio) {
      this.phase = 3;
      phaseTriggered = 3;
    } else if (this.phase < 2 && ratio <= GAME_CONFIG.boss.phase2HpRatio) {
      this.phase = 2;
      phaseTriggered = 2;
    }

    if (phaseTriggered !== null && this.state !== 'phase_shift') {
      this.state = 'phase_shift';
      this.currentAttack = null;
      this.stateTimer = 0;
      this.stateDuration = phaseTriggered === 3 ? 1.45 : 1.25;
      this.pendingPhaseEvent = phaseTriggered;
      if (this.boulder.stage === 'extracting' || this.boulder.stage === 'lifting') {
        this.resetBoulder();
      }
      this.clearSwingFlags();
    }

    return { applied: true, killed: false, phaseTriggered };
  }

  /**
   * Forces a specific attack for deterministic testing or scripted sequences.
   */
  forceAttack(attackId: BossAttackId, targetX: number, targetZ: number): void {
    const spec = BOSS_ATTACK_SPECS[attackId];
    this.currentAttack = attackId;
    this.state = 'telegraph';
    this.stateTimer = 0;
    this.stateDuration = spec.telegraphDuration / this.phaseNormalizedSpeed;
    this.lockedTargetX = targetX;
    this.lockedTargetZ = targetZ;
    this.lockedFacingYaw = Math.atan2(targetX - this.x, targetZ - this.z);
    this.yaw = this.lockedFacingYaw;
    this.clearSwingFlags();

    if (attackId === 'boulder_throw') {
      this.beginBoulderExtraction();
    }
  }

  private beginBoulderExtraction(): void {
    const fwdX = Math.sin(this.lockedFacingYaw);
    const fwdZ = Math.cos(this.lockedFacingYaw);
    const rightX = Math.cos(this.lockedFacingYaw);
    const rightZ = -Math.sin(this.lockedFacingYaw);
    const ex = this.x + fwdX * 2.55 + rightX * 1.15;
    const ez = this.z + fwdZ * 2.55 + rightZ * 1.15;
    const groundY = terrainHeightAt(ex, ez);

    this.boulder.active = true;
    this.boulder.stage = 'extracting';
    this.boulder.extractX = ex;
    this.boulder.extractZ = ez;
    this.boulder.x = ex;
    this.boulder.y = groundY - 0.95;
    this.boulder.z = ez;
    this.boulder.vx = 0;
    this.boulder.vy = 0;
    this.boulder.vz = 0;
    this.boulder.extractProgress = 0;
    this.boulder.radius = this.phase >= 3 ? 1.05 : 0.92;
    this.boulder.impactRadius = this.phase >= 3 ? 3.2 : 2.85;
    this.boulder.damage = this.phase === 1 ? 25 : this.phase === 2 ? 30 : 34;
    this.boulder.hitPlayer = false;
    this.boulder.impactTimer = 0;
    this.boulder.rotX = 0;
    this.boulder.rotZ = 0;
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    obstacles: readonly WorldObstacle[],
  ): BossAiEvents {
    const events: BossAiEvents = {
      phaseChangedTo: this.pendingPhaseEvent,
      attackTelegraphStarted: null,
      attackExecuted: null,
      hazardErupted: null,
      boulderExtracted: false,
      boulderThrown: false,
      boulderImpacted: null,
    };
    this.pendingPhaseEvent = null;

    if (dt > 0.0001) {
      if (this.hasPlayerSample) {
        const rawVx = clampNumber((playerX - this.lastPlayerX) / dt, -14, 14);
        const rawVz = clampNumber((playerZ - this.lastPlayerZ) / dt, -14, 14);
        this.playerVelX = this.playerVelX * 0.55 + rawVx * 0.45;
        this.playerVelZ = this.playerVelZ * 0.55 + rawVz * 0.45;
      }
      this.lastPlayerX = playerX;
      this.lastPlayerZ = playerZ;
      this.hasPlayerSample = true;
    }

    if (this.state === 'defeated') {
      this.stateTimer += dt;
      return events;
    }

    if (this.state === 'buried') {
      return events;
    }

    this.updateHazards(dt, events);
    this.updateProjectiles(dt);
    this.updateWaves(dt);
    this.updateBoulder(dt, obstacles, events);

    const dx = playerX - this.x;
    const dz = playerZ - this.z;
    const dist = Math.hypot(dx, dz);
    const desiredYaw = dist > 0.05 ? Math.atan2(dx, dz) : this.yaw;

    if (this.state === 'phase_shift') {
      this.stateTimer += dt;
      this.yaw = dampAngle(this.yaw, desiredYaw, 5, dt);
      if (this.stateTimer >= this.stateDuration) {
        this.state = 'pursue';
        this.stateTimer = 0;
        this.decisionCooldown = 0.25;
        this.spawnGroundHazard({
          kind: 'slam_ring',
          x: this.x,
          z: this.z,
          radius: 4.4,
          warningDuration: 0.2,
          activeDuration: 0.35,
          damage: 16,
          snareDuration: 0,
        });
      }
      return events;
    }

    if (this.state === 'pursue') {
      this.yaw = dampAngle(this.yaw, desiredYaw, 5.2, dt);
      const speed = this.phase === 1 ? 2.55 : this.phase === 2 ? 2.9 : 3.2;

      if (dist > 4.2) {
        const moveStep = speed * dt;
        const nextX = this.x + (dx / dist) * moveStep;
        const nextZ = this.z + (dz / dist) * moveStep;
        const resolved = this.resolveBossPosition(nextX, nextZ, obstacles);
        this.x = resolved.x;
        this.z = resolved.z;
      }

      this.decisionCooldown -= dt;
      if (this.decisionCooldown <= 0) {
        const chosen = this.chooseNextAttack(dist);
        this.forceAttack(chosen, playerX, playerZ);
        events.attackTelegraphStarted = chosen;
      }
      return events;
    }

    if (this.state === 'telegraph') {
      this.stateTimer += dt;
      const p = this.telegraphProgress;

      if (this.currentAttack === 'boulder_throw') {
        // Early telegraph: track toward player while bending & digging, then lock facing before heave
        if (p < 0.36) {
          this.yaw = dampAngle(this.yaw, desiredYaw, 5.2, dt);
          this.lockedFacingYaw = this.yaw;
          const fwdX = Math.sin(this.lockedFacingYaw);
          const fwdZ = Math.cos(this.lockedFacingYaw);
          const rightX = Math.cos(this.lockedFacingYaw);
          const rightZ = -Math.sin(this.lockedFacingYaw);
          this.boulder.extractX = this.x + fwdX * 2.55 + rightX * 1.15;
          this.boulder.extractZ = this.z + fwdZ * 2.55 + rightZ * 1.15;
          this.boulder.x = this.boulder.extractX;
          this.boulder.z = this.boulder.extractZ;
        }
        const exGround = terrainHeightAt(this.boulder.extractX, this.boulder.extractZ);
        if (p < 0.35) {
          this.boulder.stage = 'extracting';
          this.boulder.extractProgress = 0;
          this.boulder.y = exGround - 0.95;
        } else if (p < 0.68) {
          const rip = clampNumber((p - 0.35) / 0.33, 0, 1);
          this.boulder.stage = 'extracting';
          this.boulder.extractProgress = rip;
          this.boulder.y = exGround - 0.95 + rip * 1.45;
          if (!this.boulderExtractedThisCast && p >= 0.44) {
            this.boulderExtractedThisCast = true;
            events.boulderExtracted = true;
          }
        } else {
          const lift = clampNumber((p - 0.68) / 0.32, 0, 1);
          this.boulder.stage = 'lifting';
          this.boulder.extractProgress = 1;
          const fwdX = Math.sin(this.lockedFacingYaw);
          const fwdZ = Math.cos(this.lockedFacingYaw);
          const rightX = Math.cos(this.lockedFacingYaw);
          const rightZ = -Math.sin(this.lockedFacingYaw);
          this.boulder.x = this.x + fwdX * (2.55 - lift * 0.75) + rightX * (1.15 + lift * 0.95);
          this.boulder.z = this.z + fwdZ * (2.55 - lift * 0.75) + rightZ * (1.15 + lift * 0.95);
          this.boulder.y = exGround + 0.5 + lift * 3.8;
        }
        // Snapshot predicted aim point continuously until release moment
        this.lockedTargetX = playerX;
        this.lockedTargetZ = playerZ;
      } else if (p < 0.55) {
        // Rotate only during early telegraph so player can read & circle behind late telegraph
        this.yaw = dampAngle(this.yaw, desiredYaw, 6.2, dt);
        this.lockedTargetX = playerX;
        this.lockedTargetZ = playerZ;
        this.lockedFacingYaw = this.yaw;
      }

      if (this.stateTimer >= this.stateDuration) {
        this.state = 'execute';
        this.stateTimer = 0;
        const spec = BOSS_ATTACK_SPECS[this.currentAttack!];
        this.stateDuration = spec.executeDuration / (this.phase === 3 ? 1.12 : 1.0);
        this.onExecutionBegin();
        events.attackExecuted = this.currentAttack;
      }
      return events;
    }

    if (this.state === 'execute') {
      this.stateTimer += dt;
      this.stepExecution(dt, playerX, playerZ, obstacles, events);

      if (this.stateTimer >= this.stateDuration) {
        const spec = BOSS_ATTACK_SPECS[this.currentAttack!];
        this.state = 'recover';
        this.stateTimer = 0;
        const recoverScale = this.phase === 1 ? 1.0 : this.phase === 2 ? 0.88 : 0.78;
        this.stateDuration = spec.recoverDuration * recoverScale;
      }
      return events;
    }

    if (this.state === 'recover') {
      this.stateTimer += dt;
      if (this.stateTimer >= this.stateDuration) {
        this.state = 'pursue';
        this.currentAttack = null;
        this.stateTimer = 0;
        this.decisionCooldown = this.phase === 1 ? 0.55 : this.phase === 2 ? 0.4 : 0.28;
      }
    }

    return events;
  }

  private chooseNextAttack(distToPlayer: number): BossAttackId {
    const candidates = ALL_BOSS_ATTACKS.filter((id) => {
      const spec = BOSS_ATTACK_SPECS[id];
      if (spec.minPhase > this.phase) return false;
      return distToPlayer >= spec.minRange && distToPlayer <= spec.maxRange;
    });

    const pool =
      candidates.length > 0
        ? candidates
        : ALL_BOSS_ATTACKS.filter((id) => BOSS_ATTACK_SPECS[id].minPhase <= this.phase);

    const freshPool = pool.filter((id) => !this.recentAttacks.includes(id));
    const finalPool = freshPool.length > 0 ? freshPool : pool;

    // Give boulder_throw higher likelihood at mid/long range across all 3 phases
    if (distToPlayer >= 6.8 && !this.recentAttacks.includes('boulder_throw') && this.attackRollCounter % 3 === 1) {
      this.attackRollCounter++;
      this.recordRecentAttack('boulder_throw');
      return 'boulder_throw';
    }

    const idx = (this.attackRollCounter + Math.floor(distToPlayer * 1.7)) % finalPool.length;
    this.attackRollCounter++;
    const chosen = finalPool[idx];
    this.recordRecentAttack(chosen);
    return chosen;
  }

  private recordRecentAttack(chosen: BossAttackId): void {
    this.recentAttacks.push(chosen);
    if (this.recentAttacks.length > 3) {
      this.recentAttacks.shift();
    }
  }

  private onExecutionBegin(): void {
    this.clearSwingFlags();
    const atk = this.currentAttack;
    if (!atk) return;

    const fwdX = Math.sin(this.lockedFacingYaw);
    const fwdZ = Math.cos(this.lockedFacingYaw);

    switch (atk) {
      case 'root_slam': {
        this.spawnGroundHazard({
          kind: 'slam_ring',
          x: this.x + fwdX * 3.4,
          z: this.z + fwdZ * 3.4,
          radius: 3.4,
          warningDuration: 0.14,
          activeDuration: 0.25,
          damage: 24,
          snareDuration: 0,
        });
        break;
      }
      case 'root_grab': {
        this.spawnGroundHazard({
          kind: 'root_snare',
          x: this.lockedTargetX,
          z: this.lockedTargetZ,
          radius: 2.45,
          warningDuration: 0.22,
          activeDuration: 0.55,
          damage: 18,
          snareDuration: 0.85,
        });
        break;
      }
      case 'forest_prison': {
        const count = this.phase >= 3 ? 4 : 3;
        for (let i = 0; i < count; i++) {
          const angle = this.lockedFacingYaw + (i - (count - 1) * 0.5) * 0.72;
          const ringDist = 4.6 + (i % 2) * 3.2;
          const rx = this.x + Math.sin(angle) * ringDist;
          const rz = this.z + Math.cos(angle) * ringDist;
          this.spawnGroundHazard({
            kind: 'prison_ring',
            x: rx,
            z: rz,
            radius: 2.1,
            warningDuration: 0.55,
            activeDuration: 0.45,
            damage: 22,
            snareDuration: 0.45,
          });
        }
        break;
      }
      case 'trunk_rain': {
        for (let i = 0; i < 4; i++) {
          const spreadAngle = (i / 4) * Math.PI * 2 + 0.4;
          const offsetR = i === 0 ? 0.6 : 4.2 + i * 0.9;
          const tx = i === 0 ? this.lockedTargetX : GAME_CONFIG.boss.arenaX + Math.cos(spreadAngle) * offsetR;
          const tz = i === 0 ? this.lockedTargetZ : GAME_CONFIG.boss.arenaZ + Math.sin(spreadAngle) * offsetR;
          this.spawnGroundHazard({
            kind: 'falling_trunk',
            x: tx,
            z: tz,
            radius: 2.25,
            warningDuration: 0.52 + i * 0.14,
            activeDuration: 0.32,
            damage: 26,
            snareDuration: 0,
          });
        }
        break;
      }
      default:
        break;
    }
  }

  private stepExecution(
    dt: number,
    playerX: number,
    playerZ: number,
    obstacles: readonly WorldObstacle[],
    events: BossAiEvents,
  ): void {
    const p = this.executeProgress;
    const fwdX = Math.sin(this.lockedFacingYaw);
    const fwdZ = Math.cos(this.lockedFacingYaw);

    switch (this.currentAttack) {
      case 'double_crush': {
        if (!this.doubleBeat1Done && p >= 0.2) {
          this.doubleBeat1Done = true;
          this.spawnGroundHazard({
            kind: 'slam_ring',
            x: this.x + fwdX * 3.1 - fwdZ * 1.1,
            z: this.z + fwdZ * 3.1 + fwdX * 1.1,
            radius: 2.8,
            warningDuration: 0.05,
            activeDuration: 0.22,
            damage: 18,
            snareDuration: 0,
          });
        }
        if (!this.doubleBeat2Done && p >= 0.66) {
          this.doubleBeat2Done = true;
          this.spawnGroundHazard({
            kind: 'slam_ring',
            x: this.x + fwdX * 3.8 + fwdZ * 0.9,
            z: this.z + fwdZ * 3.8 - fwdX * 0.9,
            radius: 3.6,
            warningDuration: 0.06,
            activeDuration: 0.26,
            damage: 25,
            snareDuration: 0,
          });
        }
        break;
      }

      case 'trunk_charge': {
        const chargeSpeed = this.phase >= 3 ? 14.8 : 13.2;
        const nextX = this.x + fwdX * chargeSpeed * dt;
        const nextZ = this.z + fwdZ * chargeSpeed * dt;
        const resolved = this.resolveBossPosition(nextX, nextZ, obstacles);
        this.x = resolved.x;
        this.z = resolved.z;
        break;
      }

      case 'boulder_throw': {
        if (!this.boulderReleasedThisCast) {
          const rightX = Math.cos(this.lockedFacingYaw);
          const rightZ = -Math.sin(this.lockedFacingYaw);
          const windup = clampNumber(p / 0.34, 0, 1);
          const bossY = terrainHeightAt(this.x, this.z);
          // Carry boulder around back-right shoulder windup -> forward release arc
          this.boulder.stage = 'lifting';
          this.boulder.x =
            this.x + fwdX * lerpNumber(1.8, -1.1, Math.sin(windup * Math.PI * 0.8)) + rightX * 2.25;
          this.boulder.z =
            this.z + fwdZ * lerpNumber(1.8, -1.1, Math.sin(windup * Math.PI * 0.8)) + rightZ * 2.25;
          this.boulder.y = bossY + lerpNumber(4.3, 5.15, windup);

          if (p >= 0.34) {
            this.boulderReleasedThisCast = true;
            this.launchBoulderAtPredictedTarget(playerX, playerZ);
            events.boulderThrown = true;
          }
        }
        break;
      }

      case 'root_lance': {
        const targetCount = 4;
        const desiredCount = Math.min(targetCount, Math.floor(p * targetCount) + 1);
        while (this.lanceSpawnedCount < desiredCount) {
          this.lanceSpawnedCount++;
          const stepDist = 2.8 + this.lanceSpawnedCount * 2.55;
          this.spawnGroundHazard({
            kind: 'root_spike',
            x: this.x + fwdX * stepDist,
            z: this.z + fwdZ * stepDist,
            radius: 1.55,
            warningDuration: 0.14,
            activeDuration: 0.42,
            damage: 20,
            snareDuration: 0,
          });
        }
        break;
      }

      case 'thorn_rain': {
        if (!this.thornsFired && p >= 0.25) {
          this.thornsFired = true;
          const count = this.phase >= 3 ? 7 : 5;
          for (let i = 0; i < count; i++) {
            const spread = (i - (count - 1) * 0.5) * 0.22;
            const angle = this.lockedFacingYaw + spread;
            const speed = 13.0;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: 'thorn',
              x: this.x + Math.sin(angle) * 1.4,
              y: 3.1,
              z: this.z + Math.cos(angle) * 1.4,
              vx: Math.sin(angle) * speed,
              vy: -1.65,
              vz: Math.cos(angle) * speed,
              radius: 0.72,
              damage: 15,
              age: 0,
              maxAge: 2.2,
              hitPlayer: false,
            });
          }
        }
        break;
      }

      case 'root_wave': {
        if (!this.waveFired && p >= 0.22) {
          this.waveFired = true;
          this.waves.push({
            id: this.nextEntityId++,
            x: this.x + fwdX * 2.5,
            z: this.z + fwdZ * 2.5,
            dirX: fwdX,
            dirZ: fwdZ,
            speed: this.phase >= 3 ? 12.6 : 11.2,
            halfWidth: 2.75,
            thickness: 1.25,
            age: 0,
            maxAge: 1.55,
            damage: 23,
            hitPlayer: false,
          });
        }
        break;
      }

      default:
        break;
    }
  }

  private launchBoulderAtPredictedTarget(playerX: number, playerZ: number): void {
    // Predict player's position at launch moment ONLY (clamped lead; zero infinite homing!)
    const leadSec = this.phase === 1 ? 0.34 : this.phase === 2 ? 0.44 : 0.5;
    let aimX = playerX + clampNumber(this.playerVelX * leadSec, -3.2, 3.2);
    let aimZ = playerZ + clampNumber(this.playerVelZ * leadSec, -3.2, 3.2);

    // Keep aim inside clearing / world bounds
    const toAimX = aimX - GAME_CONFIG.boss.arenaX;
    const toAimZ = aimZ - GAME_CONFIG.boss.arenaZ;
    const aimDist = Math.hypot(toAimX, toAimZ);
    const maxClearing = GAME_CONFIG.boss.arenaRadius + 2.0;
    if (aimDist > maxClearing) {
      aimX = GAME_CONFIG.boss.arenaX + (toAimX / aimDist) * maxClearing;
      aimZ = GAME_CONFIG.boss.arenaZ + (toAimZ / aimDist) * maxClearing;
    }

    const fwdX = Math.sin(this.lockedFacingYaw);
    const fwdZ = Math.cos(this.lockedFacingYaw);
    const startX = this.x + fwdX * 2.2;
    const startZ = this.z + fwdZ * 2.2;
    const startY = terrainHeightAt(this.x, this.z) + 4.4;
    const endY = terrainHeightAt(aimX, aimZ) + this.boulder.radius * 0.4;

    const dx = aimX - startX;
    const dz = aimZ - startZ;
    const horizDist = Math.max(2.5, Math.hypot(dx, dz));
    const horizSpeed = this.phase === 1 ? 15.8 : this.phase === 2 ? 18.2 : 20.6;
    const flightTime = clampNumber(horizDist / horizSpeed, 0.36, 1.35);

    this.boulder.active = true;
    this.boulder.stage = 'airborne';
    this.boulder.x = startX;
    this.boulder.y = startY;
    this.boulder.z = startZ;
    this.boulder.targetX = aimX;
    this.boulder.targetZ = aimZ;
    this.boulder.vx = dx / flightTime;
    this.boulder.vz = dz / flightTime;
    this.boulder.vy = (endY - startY + 0.5 * BOULDER_GRAVITY * flightTime * flightTime) / flightTime;
    this.boulder.hitPlayer = false;
    this.boulder.impactTimer = 0;
    this.boulderImpactWindowDone = false;
    this.yaw = Math.atan2(dx, dz);
  }

  private updateBoulder(
    dt: number,
    obstacles: readonly WorldObstacle[],
    events: BossAiEvents,
  ): void {
    const b = this.boulder;
    if (!b.active) return;

    if (b.stage === 'airborne') {
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.vy -= BOULDER_GRAVITY * dt;
      b.y += b.vy * dt;
      b.rotX += dt * 7.5;
      b.rotZ += dt * 4.2;

      const groundY = terrainHeightAt(b.x, b.z);
      let collidedObstacle = false;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        if (obs.id === 'vorgrath-boss') continue;
        if (obs.kind === 'circle') {
          const d = Math.hypot(b.x - obs.x, b.z - obs.z);
          if (d <= obs.radius + b.radius * 0.72 && b.y <= groundY + 3.8) {
            collidedObstacle = true;
            break;
          }
        } else {
          const cx = clampNumber(b.x, obs.x - obs.halfWidth, obs.x + obs.halfWidth);
          const cz = clampNumber(b.z, obs.z - obs.halfDepth, obs.z + obs.halfDepth);
          if (Math.hypot(b.x - cx, b.z - cz) <= b.radius * 0.7 && b.y <= groundY + 3.8) {
            collidedObstacle = true;
            break;
          }
        }
      }

      const arenaDist = Math.hypot(b.x - GAME_CONFIG.boss.arenaX, b.z - GAME_CONFIG.boss.arenaZ);
      const hitGround = b.y <= groundY + b.radius * 0.42;

      if (hitGround || collidedObstacle || arenaDist >= GAME_CONFIG.boss.arenaRadius + 4.0) {
        b.stage = 'impacted';
        b.y = Math.max(b.y, groundY + 0.12);
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.impactTimer = 0;
        this.boulderImpactWindowDone = false;
        events.boulderImpacted = { x: b.x, y: groundY, z: b.z };
      }
    } else if (b.stage === 'impacted') {
      b.impactTimer += dt;
      // AoE shock window only valid for the initial 0.16s burst (never lingers as invisible trap)
      if (b.impactTimer >= 0.16) {
        this.boulderImpactWindowDone = true;
      }
      if (b.impactTimer >= b.impactDuration) {
        this.resetBoulder();
      }
    }
  }

  /**
   * Checks active melee arcs, charge collision, ground hazards, thorn projectiles, boulder, and root waves against the player.
   */
  checkPlayerHits(
    playerX: number,
    playerZ: number,
    playerRadius: number,
    playerIsInvulnerable: boolean,
  ): BossPlayerHitResult | null {
    if (this.isDead || playerIsInvulnerable) return null;

    // 1. Direct Colossal Sweep arc check (only during middle execute frames, no tracking)
    if (
      this.state === 'execute' &&
      this.currentAttack === 'colossal_sweep' &&
      !this.sweepHitPlayer &&
      this.executeProgress >= 0.18 &&
      this.executeProgress <= 0.82
    ) {
      const dx = playerX - this.x;
      const dz = playerZ - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 6.2 + playerRadius) {
        const angleToPlayer = Math.atan2(dx, dz);
        const relAngle = Math.abs(normalizeAngle(angleToPlayer - this.lockedFacingYaw));
        if (relAngle <= Math.PI * 0.48) {
          this.sweepHitPlayer = true;
          const len = Math.max(0.1, dist);
          return {
            damage: 22,
            knockbackX: (dx / len) * 5.2,
            knockbackZ: (dz / len) * 5.2,
            snareDuration: 0,
            sourceAttack: 'colossal_sweep',
            originX: this.x,
            originZ: this.z,
          };
        }
      }
    }

    // 2. Direct Trunk Charge body collision
    if (
      this.state === 'execute' &&
      this.currentAttack === 'trunk_charge' &&
      !this.chargeHitPlayer
    ) {
      const dx = playerX - this.x;
      const dz = playerZ - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= GAME_CONFIG.boss.collisionRadius + playerRadius + 0.95) {
        this.chargeHitPlayer = true;
        const len = Math.max(0.1, dist);
        return {
          damage: 26,
          knockbackX: (dx / len) * 6.5,
          knockbackZ: (dz / len) * 6.5,
          snareDuration: 0,
          sourceAttack: 'trunk_charge',
          originX: this.x,
          originZ: this.z,
        };
      }
    }

    // 3. Airborne or freshly-impacted Boulder (single hit per throw!)
    const b = this.boulder;
    if (b.active && !b.hitPlayer) {
      const groundY = terrainHeightAt(b.x, b.z);
      if (b.stage === 'airborne' && b.y <= groundY + 2.05) {
        const dx = playerX - b.x;
        const dz = playerZ - b.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= b.radius + playerRadius + 0.35) {
          b.hitPlayer = true;
          const len = Math.max(0.1, dist);
          return {
            damage: b.damage,
            knockbackX: (dx / len) * 5.8,
            knockbackZ: (dz / len) * 5.8,
            snareDuration: 0,
            sourceAttack: 'boulder_throw',
            originX: b.x - b.vx * 0.1,
            originZ: b.z - b.vz * 0.1,
          };
        }
      } else if (b.stage === 'impacted' && !this.boulderImpactWindowDone) {
        const dx = playerX - b.x;
        const dz = playerZ - b.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= b.impactRadius + playerRadius * 0.75) {
          b.hitPlayer = true;
          const len = Math.max(0.1, dist);
          return {
            damage: b.damage,
            knockbackX: (dx / len) * 5.6,
            knockbackZ: (dz / len) * 5.6,
            snareDuration: 0,
            sourceAttack: 'boulder_throw',
            originX: dist > 0.25 ? b.x : this.x,
            originZ: dist > 0.25 ? b.z : this.z,
          };
        }
      }
    }

    // 4. Active Ground Hazards (slams, root grab, root lance spikes, forest prison, falling trunks)
    for (const h of this.hazards) {
      if (h.hitPlayer || !h.triggered || h.activeTimer > h.activeDuration) continue;
      const dx = playerX - h.x;
      const dz = playerZ - h.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= h.radius + playerRadius * 0.8) {
        h.hitPlayer = true;
        const len = Math.max(0.1, dist);
        return {
          damage: h.damage,
          knockbackX: (dx / len) * 4.0,
          knockbackZ: (dz / len) * 4.0,
          snareDuration: h.snareDuration,
          sourceAttack: 'hazard',
          originX: dist > 0.35 ? h.x : this.x,
          originZ: dist > 0.35 ? h.z : this.z,
        };
      }
    }

    // 5. Thorn Rain projectiles
    for (const proj of this.projectiles) {
      if (proj.hitPlayer || proj.y > 1.7) continue;
      const dx = playerX - proj.x;
      const dz = playerZ - proj.z;
      if (Math.hypot(dx, dz) <= proj.radius + playerRadius) {
        proj.hitPlayer = true;
        return {
          damage: proj.damage,
          knockbackX: proj.vx * 0.2,
          knockbackZ: proj.vz * 0.2,
          snareDuration: 0,
          sourceAttack: 'thorn_rain',
          originX: proj.x - proj.vx * 0.15,
          originZ: proj.z - proj.vz * 0.15,
        };
      }
    }

    // 6. Traveling Root Wave
    for (const wave of this.waves) {
      if (wave.hitPlayer) continue;
      const relX = playerX - wave.x;
      const relZ = playerZ - wave.z;
      const along = relX * wave.dirX + relZ * wave.dirZ;
      const perpX = -wave.dirZ;
      const perpZ = wave.dirX;
      const lateral = Math.abs(relX * perpX + relZ * perpZ);
      if (
        Math.abs(along) <= wave.thickness + playerRadius &&
        lateral <= wave.halfWidth + playerRadius * 0.7
      ) {
        wave.hitPlayer = true;
        return {
          damage: wave.damage,
          knockbackX: wave.dirX * 5.0,
          knockbackZ: wave.dirZ * 5.0,
          snareDuration: 0,
          sourceAttack: 'root_wave',
          originX: playerX - wave.dirX * 2.5,
          originZ: playerZ - wave.dirZ * 2.5,
        };
      }
    }

    return null;
  }

  private resolveBossPosition(
    nextX: number,
    nextZ: number,
    obstacles: readonly WorldObstacle[],
  ): { x: number; z: number } {
    const resolved = resolveCircleObstacles(
      nextX,
      nextZ,
      GAME_CONFIG.boss.collisionRadius,
      obstacles,
    );

    const dx = resolved.x - GAME_CONFIG.boss.arenaX;
    const dz = resolved.z - GAME_CONFIG.boss.arenaZ;
    const maxOffset = GAME_CONFIG.boss.arenaRadius - GAME_CONFIG.boss.collisionRadius - 0.6;
    const dist = Math.hypot(dx, dz);
    if (dist > maxOffset) {
      return {
        x: GAME_CONFIG.boss.arenaX + (dx / dist) * maxOffset,
        z: GAME_CONFIG.boss.arenaZ + (dz / dist) * maxOffset,
      };
    }
    return resolved;
  }

  private spawnGroundHazard(
    cfg: Omit<BossGroundHazard, 'id' | 'warningTimer' | 'activeTimer' | 'triggered' | 'hitPlayer'>,
  ): void {
    this.hazards.push({
      id: this.nextEntityId++,
      ...cfg,
      warningTimer: 0,
      activeTimer: 0,
      triggered: false,
      hitPlayer: false,
    });
  }

  private updateHazards(dt: number, events: BossAiEvents): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (!h.triggered) {
        h.warningTimer += dt;
        if (h.warningTimer >= h.warningDuration) {
          h.triggered = true;
          h.activeTimer = 0;
          events.hazardErupted = h.kind;
        }
      } else {
        h.activeTimer += dt;
        if (h.activeTimer >= h.activeDuration) {
          this.hazards.splice(i, 1);
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 4.2 * dt;
      if (p.age >= p.maxAge || p.y < -0.2 || p.hitPlayer) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateWaves(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      w.x += w.dirX * w.speed * dt;
      w.z += w.dirZ * w.speed * dt;
      const distFromArena = Math.hypot(
        w.x - GAME_CONFIG.boss.arenaX,
        w.z - GAME_CONFIG.boss.arenaZ,
      );
      if (w.age >= w.maxAge || distFromArena > GAME_CONFIG.boss.arenaRadius + 2.5) {
        this.waves.splice(i, 1);
      }
    }
  }

  private clearSwingFlags(): void {
    this.sweepHitPlayer = false;
    this.doubleBeat1Done = false;
    this.doubleBeat2Done = false;
    this.chargeHitPlayer = false;
    this.lanceSpawnedCount = 0;
    this.thornsFired = false;
    this.waveFired = false;
    this.boulderExtractedThisCast = false;
    this.boulderReleasedThisCast = false;
  }
}

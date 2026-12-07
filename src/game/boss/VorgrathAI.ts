import { GAME_CONFIG, type WorldObstacle } from '../config';
import { clampNumber, dampAngle, normalizeAngle, resolveCircleObstacles } from '../math';

export type BossPhase = 1 | 2 | 3;

export type BossAttackId =
  | 'root_slam'      // 1. Pancada de raiz (close)
  | 'colossal_sweep' // 2. Varredura colossal (close wide arc, no tracking once started)
  | 'double_crush'   // 3. Esmagamento duplo (close two-beat slam)
  | 'trunk_charge'   // 4. Investida de tronco (close->mid dash respecting collisions)
  | 'root_grab'      // 5. Agarrão de raízes (close/mid snare hazard)
  | 'root_lance'     // 6. Lança-raízes (ranged sequential ground spikes)
  | 'thorn_rain'     // 7. Chuva de espinhos (ranged crown projectile volley)
  | 'forest_prison'  // 8. Prisão da floresta (ranged multi-zone rings with safe gaps)
  | 'root_wave'      // 9. Onda de raízes (ranged traveling ground crest)
  | 'trunk_rain';    // 10. Chuva de troncos (phase 3 falling logs with ground telegraphs)

export const ALL_BOSS_ATTACKS: readonly BossAttackId[] = [
  'root_slam',
  'colossal_sweep',
  'double_crush',
  'trunk_charge',
  'root_grab',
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
}

export interface BossPlayerHitResult {
  damage: number;
  knockbackX: number;
  knockbackZ: number;
  snareDuration: number;
  sourceAttack: BossAttackId | 'hazard';
}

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
  private pendingPhaseEvent: BossPhase | null = null;

  get isDead(): boolean {
    return this.state === 'defeated' || this.hp <= 0;
  }

  get phaseLabel(): string {
    if (this.phase === 1) return 'FASE I — O GUARDIÃO DESPERTO';
    if (this.phase === 2) return 'FASE II — A FLORESTA FAMINTA';
    return 'FASE III — O DEUS ENRAIZADO';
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
    this.clearSwingFlags();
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
      this.hazards = [];
      this.projectiles = [];
      this.waves = [];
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
    this.clearSwingFlags();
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
    };
    this.pendingPhaseEvent = null;

    if (this.state === 'defeated' || this.state === 'buried') {
      return events;
    }

    this.updateHazards(dt, events);
    this.updateProjectiles(dt);
    this.updateWaves(dt);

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
        // Phase shift signature roar hazard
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
      // Rotate only during early telegraph so player can read & circle behind late telegraph!
      if (this.telegraphProgress < 0.55) {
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
      this.stepExecution(dt, obstacles);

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

    // Deterministic cycling combined with distance variation so all attacks occur naturally
    const idx = (this.attackRollCounter + Math.floor(distToPlayer * 1.7)) % finalPool.length;
    this.attackRollCounter++;
    const chosen = finalPool[idx];

    this.recentAttacks.push(chosen);
    if (this.recentAttacks.length > 3) {
      this.recentAttacks.shift();
    }
    return chosen;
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
          const tx = (i === 0 ? this.lockedTargetX : GAME_CONFIG.boss.arenaX + Math.cos(spreadAngle) * offsetR);
          const tz = (i === 0 ? this.lockedTargetZ : GAME_CONFIG.boss.arenaZ + Math.sin(spreadAngle) * offsetR);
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

  private stepExecution(dt: number, obstacles: readonly WorldObstacle[]): void {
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

  /**
   * Checks active melee arcs, charge collision, ground hazards, thorn projectiles, and root waves against the player.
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
        };
      }
    }

    // 3. Active Ground Hazards (slams, root grab, root lance spikes, forest prison, falling trunks)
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
        };
      }
    }

    // 4. Thorn Rain projectiles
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
        };
      }
    }

    // 5. Traveling Root Wave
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

    // Keep Vorgrath inside the forest clearing so he never clips out into outer woods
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
  }
}

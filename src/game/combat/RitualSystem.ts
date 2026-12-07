import type { WorldObstacle } from '../config';
import { clampNumber, dampAngle, resolveCircleObstacles } from '../math';

export type SentinelAiState =
  | 'idle'
  | 'pursue'
  | 'telegraph'
  | 'slam'
  | 'recover'
  | 'hurt'
  | 'dead';

export interface StoneSentinel {
  id: string;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  state: SentinelAiState;
  stateTimer: number;
  stateDuration: number;
  attackCooldown: number;
  hitFlashTimer: number;
  hitPlayerThisSwing: boolean;
  soulDropped: boolean;
  lockedYaw: number;
}

export interface NatureSoulPickup {
  id: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  bobPhase: number;
}

export interface RitualUpdateResult {
  soulPickedUp: number;
  sentinelKilled: number;
  sentinelAttackStarted: boolean;
  sentinelSlamLanded: boolean;
  playerHit: { damage: number; knockbackX: number; knockbackZ: number; originX: number; originZ: number } | null;
  ritualTriggered: boolean;
}

const SENTINEL_SPAWNS: ReadonlyArray<{ id: string; x: number; z: number; yaw: number }> = [
  { id: 'sentinel-west', x: -4.6, z: -15.4, yaw: 0.45 },
  { id: 'sentinel-east', x: 4.8, z: -16.6, yaw: -0.52 },
  { id: 'sentinel-north', x: 1.4, z: -20.4, yaw: -0.15 },
];

const PATROL_GUARDIAN_SPAWNS: ReadonlyArray<{ id: string; x: number; z: number; yaw: number }> = [
  { id: 'guardian-west', x: -2.2, z: -46.0, yaw: 0.42 },
  { id: 'guardian-east', x: 2.4, z: -74.0, yaw: -0.45 },
];

export class RitualSystem {
  readonly altarX = 0;
  readonly altarZ = -15.8;
  readonly altarRadius = 0.85;
  readonly totalSouls = 3;
  readonly channelDuration = 0.82;

  sentinels: StoneSentinel[] = [];
  souls: NatureSoulPickup[] = [];
  soulsCollected = 0;
  isChanneling = false;
  channelTimer = 0;
  ritualCompleted = false;
  patrolOnlyMode = false;

  constructor() {
    this.reset();
  }

  get channelProgress(): number {
    return this.isChanneling
      ? clampNumber(this.channelTimer / this.channelDuration, 0, 1)
      : 0;
  }

  get altarObstacle(): WorldObstacle | null {
    if (this.ritualCompleted) return null;
    return {
      kind: 'circle',
      id: 'ritual-altar',
      x: this.altarX,
      z: this.altarZ,
      radius: this.altarRadius,
    };
  }

  reset(): void {
    this.patrolOnlyMode = false;
    this.sentinels = SENTINEL_SPAWNS.map((s) => ({
      id: s.id,
      x: s.x,
      z: s.z,
      homeX: s.x,
      homeZ: s.z,
      yaw: s.yaw,
      hp: 50,
      maxHp: 50,
      radius: 0.68,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0,
      attackCooldown: 0.4,
      hitFlashTimer: 0,
      hitPlayerThisSwing: false,
      soulDropped: false,
      lockedYaw: s.yaw,
    }));
    this.souls = [];
    this.soulsCollected = 0;
    this.isChanneling = false;
    this.channelTimer = 0;
    this.ritualCompleted = false;
  }

  enableRuinPatrolMode(): void {
    this.patrolOnlyMode = true;
    this.ritualCompleted = true;
    this.isChanneling = false;
    this.channelTimer = 0;
    this.souls = [];
    this.soulsCollected = 0;
    this.sentinels = PATROL_GUARDIAN_SPAWNS.map((s) => ({
      id: s.id,
      x: s.x,
      z: s.z,
      homeX: s.x,
      homeZ: s.z,
      yaw: s.yaw,
      hp: 65,
      maxHp: 65,
      radius: 0.72,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0,
      attackCooldown: 0.45,
      hitFlashTimer: 0,
      hitPlayerThisSwing: false,
      soulDropped: true,
      lockedYaw: s.yaw,
    }));
  }

  isNearAltar(playerX: number, playerZ: number): boolean {
    return Math.hypot(playerX - this.altarX, playerZ - this.altarZ) <= 3.6;
  }

  canInteractAtAltar(playerX: number, playerZ: number): boolean {
    return (
      !this.ritualCompleted &&
      !this.isChanneling &&
      this.soulsCollected >= this.totalSouls &&
      Math.hypot(playerX - this.altarX, playerZ - this.altarZ) <= 3.35
    );
  }

  tryBeginRitual(playerX: number, playerZ: number): boolean {
    if (!this.canInteractAtAltar(playerX, playerZ)) {
      return false;
    }
    this.isChanneling = true;
    this.channelTimer = 0;
    return true;
  }

  /**
   * Evaluates player melee swing against all active stone sentinels.
   */
  applyPlayerSwing(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    range: number,
    damage: number,
    minDot = 0.28,
  ): { hitCount: number; killedCount: number } {
    let hitCount = 0;
    let killedCount = 0;
    const fwdX = Math.sin(playerYaw);
    const fwdZ = Math.cos(playerYaw);

    for (const s of this.sentinels) {
      if (s.state === 'dead') continue;
      const dx = s.x - playerX;
      const dz = s.z - playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist > range + s.radius) continue;

      if (dist > 0.12) {
        const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
        if (dot < minDot) continue;

        const bladeCenterDist = Math.min(dist, range * 0.78);
        const bladeX = playerX + fwdX * bladeCenterDist;
        const bladeZ = playerZ + fwdZ * bladeCenterDist;
        if (Math.hypot(s.x - bladeX, s.z - bladeZ) > s.radius + range * 0.52) {
          continue;
        }
      }

      hitCount++;
      s.hp = clampNumber(s.hp - damage, 0, s.maxHp);
      s.hitFlashTimer = 0.12;

      if (s.hp <= 0) {
        s.state = 'dead';
        s.stateTimer = 0;
        s.stateDuration = 0.65;
        killedCount++;
        if (!s.soulDropped) {
          s.soulDropped = true;
          this.souls.push({
            id: `soul-${s.id}`,
            x: s.x,
            y: 0.9,
            z: s.z,
            collected: false,
            bobPhase: this.souls.length * 1.8,
          });
        }
      } else if (s.state !== 'slam') {
        s.state = 'hurt';
        s.stateTimer = 0;
        s.stateDuration = 0.24;
      }
    }

    return { hitCount, killedCount };
  }

  getSentinelObstacles(): WorldObstacle[] {
    const out: WorldObstacle[] = [];
    for (const s of this.sentinels) {
      if (s.state === 'dead') continue;
      out.push({
        kind: 'circle',
        id: s.id,
        x: s.x,
        z: s.z,
        radius: s.radius,
      });
    }
    return out;
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerIsInvulnerable: boolean,
    obstacles: readonly WorldObstacle[],
  ): RitualUpdateResult {
    const result: RitualUpdateResult = {
      soulPickedUp: 0,
      sentinelKilled: 0,
      sentinelAttackStarted: false,
      sentinelSlamLanded: false,
      playerHit: null,
      ritualTriggered: false,
    };

    if (this.ritualCompleted && !this.patrolOnlyMode) {
      return result;
    }

    // 1. Ritual altar channeling countdown (skipped in patrolOnlyMode)
    if (!this.patrolOnlyMode && this.isChanneling) {
      this.channelTimer += dt;
      if (this.channelTimer >= this.channelDuration) {
        this.isChanneling = false;
        this.ritualCompleted = true;
        result.ritualTriggered = true;
        return result;
      }
    }

    // 2. Collect / attract dropped Nature Souls
    for (const soul of this.souls) {
      if (soul.collected) continue;
      const dx = playerX - soul.x;
      const dz = playerZ - soul.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 4.2 && dist > 0.05) {
        const pull = clampNumber((4.2 - dist) * 2.4, 1.5, 8.5) * dt;
        soul.x += (dx / dist) * pull;
        soul.z += (dz / dist) * pull;
      }
      if (dist <= 1.45) {
        soul.collected = true;
        this.soulsCollected = Math.min(this.totalSouls, this.soulsCollected + 1);
        result.soulPickedUp++;
      }
    }

    // 3. Stone Sentinel AI (telegraph -> slam -> recover)
    for (const s of this.sentinels) {
      if (s.hitFlashTimer > 0) {
        s.hitFlashTimer = Math.max(0, s.hitFlashTimer - dt);
      }

      if (s.state === 'dead') {
        s.stateTimer += dt;
        continue;
      }

      const dx = playerX - s.x;
      const dz = playerZ - s.z;
      const dist = Math.hypot(dx, dz);
      const desiredYaw = dist > 0.05 ? Math.atan2(dx, dz) : s.yaw;

      if (s.attackCooldown > 0) {
        s.attackCooldown = Math.max(0, s.attackCooldown - dt);
      }

      if (s.state === 'hurt') {
        s.stateTimer += dt;
        if (s.stateTimer >= s.stateDuration) {
          s.state = 'pursue';
          s.stateTimer = 0;
        }
        continue;
      }

      if (s.state === 'idle') {
        if (dist <= 11.5) {
          s.state = 'pursue';
          s.stateTimer = 0;
        }
        continue;
      }

      if (s.state === 'pursue') {
        if (dist > 16.5) {
          const hx = s.homeX - s.x;
          const hz = s.homeZ - s.z;
          const hDist = Math.hypot(hx, hz);
          if (hDist > 0.25) {
            s.yaw = dampAngle(s.yaw, Math.atan2(hx, hz), 5, dt);
            const next = resolveCircleObstacles(
              s.x + (hx / hDist) * 2.2 * dt,
              s.z + (hz / hDist) * 2.2 * dt,
              s.radius,
              obstacles,
            );
            s.x = next.x;
            s.z = next.z;
          } else {
            s.state = 'idle';
          }
          continue;
        }

        s.yaw = dampAngle(s.yaw, desiredYaw, 6.5, dt);
        if (dist > 2.05) {
          const speed = 2.65;
          const next = resolveCircleObstacles(
            s.x + (dx / dist) * speed * dt,
            s.z + (dz / dist) * speed * dt,
            s.radius,
            obstacles,
          );
          s.x = next.x;
          s.z = next.z;
        } else if (s.attackCooldown <= 0) {
          s.state = 'telegraph';
          s.stateTimer = 0;
          s.stateDuration = 0.68;
          s.lockedYaw = desiredYaw;
          s.hitPlayerThisSwing = false;
          result.sentinelAttackStarted = true;
        }
        continue;
      }

      if (s.state === 'telegraph') {
        s.stateTimer += dt;
        if (s.stateTimer < s.stateDuration * 0.45) {
          s.yaw = dampAngle(s.yaw, desiredYaw, 6, dt);
          s.lockedYaw = s.yaw;
        }
        if (s.stateTimer >= s.stateDuration) {
          s.state = 'slam';
          s.stateTimer = 0;
          s.stateDuration = 0.34;
          result.sentinelSlamLanded = true;
        }
        continue;
      }

      if (s.state === 'slam') {
        s.stateTimer += dt;
        const p = clampNumber(s.stateTimer / s.stateDuration, 0, 1);
        if (!s.hitPlayerThisSwing && !playerIsInvulnerable && p >= 0.2 && p <= 0.78) {
          const strikeX = s.x + Math.sin(s.lockedYaw) * 1.35;
          const strikeZ = s.z + Math.cos(s.lockedYaw) * 1.35;
          const hitDist = Math.hypot(playerX - strikeX, playerZ - strikeZ);
          if (hitDist <= 1.55) {
            s.hitPlayerThisSwing = true;
            const len = Math.max(0.1, dist);
            result.playerHit = {
              damage: 12,
              knockbackX: (dx / len) * 3.6,
              knockbackZ: (dz / len) * 3.6,
              originX: s.x,
              originZ: s.z,
            };
          }
        }
        if (s.stateTimer >= s.stateDuration) {
          s.state = 'recover';
          s.stateTimer = 0;
          s.stateDuration = 0.72;
        }
        continue;
      }

      if (s.state === 'recover') {
        s.stateTimer += dt;
        if (s.stateTimer >= s.stateDuration) {
          s.state = 'pursue';
          s.stateTimer = 0;
          s.attackCooldown = 0.75;
        }
      }
    }

    return result;
  }
}

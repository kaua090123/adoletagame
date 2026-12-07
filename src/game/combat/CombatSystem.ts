import { GAME_CONFIG } from '../config';
import { clampNumber } from '../math';

export type PlayerActionState =
  | 'idle'
  | 'moving'
  | 'running'
  | 'drawing'
  | 'attack_light_1'
  | 'attack_light_2'
  | 'attack_light_3'
  | 'attack_heavy'
  | 'dodging'
  | 'recovering'
  | 'hurt'
  | 'interacting'
  | 'sheathing'
  | 'dead';

export type WeaponStance = 'sheathed' | 'drawing' | 'combat_ready' | 'sheathing';

export interface PlayerCombatSnapshot {
  actionState: PlayerActionState;
  weaponStance: WeaponStance;
  comboStep: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  isInvulnerable: boolean;
  dodgeDirX: number;
  dodgeDirZ: number;
  dodgeProgress: number;
  attackProgress: number;
  drawProgress: number;
  sheatheProgress: number;
  hurtProgress: number;
  recoverProgress: number;
  interactProgress: number;
  hasHitThisSwing: boolean;
  swordInHand: boolean;
}

export function isAttackState(state: PlayerActionState): boolean {
  return (
    state === 'attack_light_1' ||
    state === 'attack_light_2' ||
    state === 'attack_light_3' ||
    state === 'attack_heavy'
  );
}

const SWING_DURATIONS: Record<
  'attack_light_1' | 'attack_light_2' | 'attack_light_3' | 'attack_heavy',
  number
> = {
  attack_light_1: 0.38,
  attack_light_2: 0.36,
  attack_light_3: 0.48,
  attack_heavy: 0.64,
};

export class PlayerCombatState {
  actionState: PlayerActionState = 'idle';
  weaponStance: WeaponStance = 'sheathed';
  hp = GAME_CONFIG.player.maxHp;
  maxHp = GAME_CONFIG.player.maxHp;
  stamina = GAME_CONFIG.player.maxStamina;
  maxStamina = GAME_CONFIG.player.maxStamina;

  private stateTimer = 0;
  private staminaRegenDelayTimer = 0;
  private combatStanceTimer = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = -1;
  private attackDuration = 0.38;
  private hurtDuration = 0.34;
  private interactDuration = 0.82;
  private snareTimer = 0;
  private hasHitThisSwing = false;
  private queuedAttackAfterDraw: 'light' | 'heavy' | null = null;
  private queuedComboType: 'light' | 'heavy' | null = null;

  get isInvulnerable(): boolean {
    if (this.actionState !== 'dodging') return false;
    return (
      this.stateTimer >= GAME_CONFIG.player.dodgeIFrameStart &&
      this.stateTimer <= GAME_CONFIG.player.dodgeIFrameEnd
    );
  }

  get isActionLocked(): boolean {
    return (
      this.actionState === 'drawing' ||
      this.actionState === 'dodging' ||
      isAttackState(this.actionState) ||
      this.actionState === 'recovering' ||
      this.actionState === 'hurt' ||
      this.actionState === 'interacting' ||
      this.actionState === 'dead'
    );
  }

  get isSnared(): boolean {
    return this.snareTimer > 0;
  }

  get swordInHand(): boolean {
    return (
      this.weaponStance === 'combat_ready' ||
      this.weaponStance === 'drawing' ||
      this.weaponStance === 'sheathing'
    );
  }

  get comboStep(): number {
    if (this.actionState === 'attack_light_1') return 1;
    if (this.actionState === 'attack_light_2') return 2;
    if (this.actionState === 'attack_light_3') return 3;
    if (this.actionState === 'attack_heavy') return 4;
    return 0;
  }

  reset(): void {
    this.actionState = 'idle';
    this.weaponStance = 'sheathed';
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.stateTimer = 0;
    this.staminaRegenDelayTimer = 0;
    this.combatStanceTimer = 0;
    this.snareTimer = 0;
    this.hasHitThisSwing = false;
    this.queuedAttackAfterDraw = null;
    this.queuedComboType = null;
  }

  applySnare(duration: number): void {
    if (this.isInvulnerable || this.actionState === 'dead') return;
    this.snareTimer = Math.max(this.snareTimer, duration);
  }

  tryStartInteract(): boolean {
    if (
      this.actionState === 'dead' ||
      this.actionState === 'dodging' ||
      this.actionState === 'hurt' ||
      this.actionState === 'interacting'
    ) {
      return false;
    }
    this.queuedAttackAfterDraw = null;
    this.queuedComboType = null;
    this.actionState = 'interacting';
    this.stateTimer = 0;
    return true;
  }

  tryStartDodge(dirX: number, dirZ: number): boolean {
    if (
      this.actionState === 'dead' ||
      this.actionState === 'dodging' ||
      this.actionState === 'hurt'
    ) {
      return false;
    }

    // Allow canceling drawing, sheathing, recovering, or late attack follow-through for responsive Dark Souls dodge
    if (isAttackState(this.actionState)) {
      const progress = this.stateTimer / this.attackDuration;
      if (progress < 0.68) return false;
    }

    if (this.stamina < GAME_CONFIG.player.dodgeStaminaCost) return false;

    const len = Math.hypot(dirX, dirZ);
    if (len > 1e-4) {
      this.dodgeDirX = dirX / len;
      this.dodgeDirZ = dirZ / len;
    }

    this.stamina = clampNumber(
      this.stamina - GAME_CONFIG.player.dodgeStaminaCost,
      0,
      this.maxStamina,
    );
    this.staminaRegenDelayTimer = GAME_CONFIG.player.staminaRegenDelay;
    this.queuedAttackAfterDraw = null;
    this.queuedComboType = null;
    if (this.weaponStance === 'sheathing' || this.weaponStance === 'drawing') {
      this.weaponStance = 'combat_ready';
      this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
    }
    this.actionState = 'dodging';
    this.stateTimer = 0;
    this.snareTimer = 0;
    return true;
  }

  tryStartAttack(type: 'light' | 'heavy'): { started: boolean; drewSword: boolean } {
    if (this.actionState === 'dead' || this.actionState === 'dodging' || this.actionState === 'hurt') {
      return { started: false, drewSword: false };
    }

    // Queue next combo step when mid-swing during combo window
    if (isAttackState(this.actionState)) {
      const progress = this.stateTimer / this.attackDuration;
      if (progress >= 0.36 && this.actionState !== 'attack_heavy' && this.actionState !== 'attack_light_3') {
        const nextCost =
          type === 'light'
            ? GAME_CONFIG.player.lightAttackCost
            : GAME_CONFIG.player.heavyAttackCost;
        if (this.stamina >= nextCost) {
          this.queuedComboType = type;
          return { started: true, drewSword: false };
        }
      }
      return { started: false, drewSword: false };
    }

    if (this.actionState === 'drawing') {
      this.queuedAttackAfterDraw = type;
      return { started: false, drewSword: false };
    }

    if (this.actionState === 'recovering') {
      if (this.stateTimer < GAME_CONFIG.player.dodgeRecovery * 0.55) {
        this.queuedComboType = type;
        return { started: false, drewSword: false };
      }
    }

    const cost =
      type === 'light'
        ? GAME_CONFIG.player.lightAttackCost
        : GAME_CONFIG.player.heavyAttackCost;
    if (this.stamina < cost) {
      return { started: false, drewSword: false };
    }

    // If sword is currently sheathed on the back, smoothly draw it first before swinging
    if (this.weaponStance === 'sheathed') {
      this.weaponStance = 'drawing';
      this.actionState = 'drawing';
      this.stateTimer = 0;
      this.queuedAttackAfterDraw = type;
      this.queuedComboType = null;
      return { started: true, drewSword: true };
    }

    // If mid-sheathing, cancel sheathing and attack right away
    this.weaponStance = 'combat_ready';
    const swingState = type === 'light' ? 'attack_light_1' : 'attack_heavy';
    return { started: this.beginSwing(swingState, cost), drewSword: false };
  }

  private beginSwing(
    swingState: 'attack_light_1' | 'attack_light_2' | 'attack_light_3' | 'attack_heavy',
    cost: number,
  ): boolean {
    if (this.stamina < cost) return false;
    this.stamina = clampNumber(this.stamina - cost, 0, this.maxStamina);
    this.staminaRegenDelayTimer = GAME_CONFIG.player.staminaRegenDelay;
    this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
    this.weaponStance = 'combat_ready';
    this.actionState = swingState;
    this.attackDuration = SWING_DURATIONS[swingState];
    this.stateTimer = 0;
    this.hasHitThisSwing = false;
    this.queuedComboType = null;
    return true;
  }

  /**
   * Returns active swing window parameters if mid-arc and hasn't dealt damage yet (used for multi-target sentinels).
   */
  getActiveSwingWindow(): { active: boolean; range: number; damage: number; comboStep: number } {
    if (this.hasHitThisSwing || !isAttackState(this.actionState)) {
      return { active: false, range: 0, damage: 0, comboStep: 0 };
    }
    const progress = this.stateTimer / this.attackDuration;
    if (progress < 0.24 || progress > 0.74) {
      return { active: false, range: 0, damage: 0, comboStep: 0 };
    }
    const range =
      this.actionState === 'attack_heavy'
        ? GAME_CONFIG.player.heavyAttackRange
        : this.actionState === 'attack_light_3'
          ? GAME_CONFIG.player.lightAttackRange + 0.35
          : GAME_CONFIG.player.lightAttackRange;

    let damage = GAME_CONFIG.player.lightAttackDamage;
    if (this.actionState === 'attack_light_3') {
      damage = GAME_CONFIG.player.comboFinisherDamage;
    } else if (this.actionState === 'attack_heavy') {
      damage = GAME_CONFIG.player.heavyAttackDamage;
    }
    return { active: true, range, damage, comboStep: this.comboStep };
  }

  markSwingHit(): void {
    this.hasHitThisSwing = true;
    this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
  }

  /**
   * Returns hit result if the current swing is in its active arc and hasn't dealt damage yet.
   */
  consumeActiveAttackHit(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    targetX: number,
    targetZ: number,
    targetRadius: number,
  ): { hit: boolean; damage: number; comboStep: number } {
    if (this.hasHitThisSwing || !isAttackState(this.actionState)) {
      return { hit: false, damage: 0, comboStep: 0 };
    }

    const progress = this.stateTimer / this.attackDuration;
    if (progress < 0.26 || progress > 0.72) {
      return { hit: false, damage: 0, comboStep: 0 };
    }

    const range =
      this.actionState === 'attack_heavy'
        ? GAME_CONFIG.player.heavyAttackRange
        : this.actionState === 'attack_light_3'
          ? GAME_CONFIG.player.lightAttackRange + 0.35
          : GAME_CONFIG.player.lightAttackRange;

    const dx = targetX - playerX;
    const dz = targetZ - playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist > range + targetRadius) {
      return { hit: false, damage: 0, comboStep: 0 };
    }

    if (dist > 0.1) {
      const fwdX = Math.sin(playerYaw);
      const fwdZ = Math.cos(playerYaw);
      const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
      const minDot = this.actionState === 'attack_light_2' ? 0.05 : 0.16;
      if (dot < minDot) {
        return { hit: false, damage: 0, comboStep: 0 };
      }
    }

    this.hasHitThisSwing = true;
    this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;

    let damage = GAME_CONFIG.player.lightAttackDamage;
    if (this.actionState === 'attack_light_3') {
      damage = GAME_CONFIG.player.comboFinisherDamage;
    } else if (this.actionState === 'attack_heavy') {
      damage = GAME_CONFIG.player.heavyAttackDamage;
    }

    return { hit: true, damage, comboStep: this.comboStep };
  }

  receiveDamage(amount: number, applyHurtStagger = true): { applied: boolean; killed: boolean } {
    if (this.actionState === 'dead' || this.isInvulnerable) {
      return { applied: false, killed: false };
    }
    this.hp = clampNumber(this.hp - amount, 0, this.maxHp);
    if (this.hp <= 0) {
      this.actionState = 'dead';
      this.stateTimer = 0;
      this.queuedComboType = null;
      this.queuedAttackAfterDraw = null;
      return { applied: true, killed: true };
    }

    if (applyHurtStagger) {
      this.actionState = 'hurt';
      this.stateTimer = 0;
      this.queuedComboType = null;
      this.queuedAttackAfterDraw = null;
      if (this.weaponStance === 'sheathing' || this.weaponStance === 'drawing') {
        this.weaponStance = 'combat_ready';
      }
      if (this.weaponStance === 'combat_ready') {
        this.combatStanceTimer = Math.max(this.combatStanceTimer, 2.5);
      }
    }

    return { applied: true, killed: false };
  }

  update(
    dt: number,
    hasMoveInput: boolean,
    wantsSprint: boolean,
    bossInThreatRange = false,
  ): {
    comboAdvanced: PlayerActionState | null;
    startedSheathing: boolean;
    finishedSheathing: boolean;
  } {
    let comboAdvanced: PlayerActionState | null = null;
    let startedSheathing = false;
    let finishedSheathing = false;

    if (this.actionState === 'dead') {
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    this.stateTimer += dt;
    if (this.snareTimer > 0) {
      this.snareTimer = Math.max(0, this.snareTimer - dt);
    }

    // Keep weapon combat-ready while enemy is close or actively engaged
    if (this.weaponStance === 'combat_ready') {
      if (bossInThreatRange) {
        this.combatStanceTimer = Math.max(this.combatStanceTimer, 1.5);
      } else if (
        this.actionState === 'idle' ||
        this.actionState === 'moving' ||
        this.actionState === 'running'
      ) {
        this.combatStanceTimer = Math.max(0, this.combatStanceTimer - dt);
      }
    }

    if (this.actionState === 'drawing') {
      if (this.stateTimer >= GAME_CONFIG.player.drawDuration) {
        this.weaponStance = 'combat_ready';
        this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
        const type = this.queuedAttackAfterDraw ?? 'light';
        this.queuedAttackAfterDraw = null;
        const cost =
          type === 'light'
            ? GAME_CONFIG.player.lightAttackCost
            : GAME_CONFIG.player.heavyAttackCost;
        const swing = type === 'light' ? 'attack_light_1' : 'attack_heavy';
        if (!this.beginSwing(swing, cost)) {
          this.actionState = hasMoveInput ? 'moving' : 'idle';
          this.stateTimer = 0;
        }
      }
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    if (this.actionState === 'dodging') {
      if (this.stateTimer >= GAME_CONFIG.player.dodgeDuration) {
        this.actionState = 'recovering';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    if (this.actionState === 'hurt') {
      if (this.stateTimer >= this.hurtDuration) {
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    if (this.actionState === 'interacting') {
      this.regenStamina(dt);
      if (this.stateTimer >= this.interactDuration) {
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    if (isAttackState(this.actionState)) {
      if (this.queuedComboType && this.stateTimer >= this.attackDuration * 0.84) {
        const queued = this.queuedComboType;
        this.queuedComboType = null;
        const cost =
          queued === 'light'
            ? GAME_CONFIG.player.lightAttackCost
            : GAME_CONFIG.player.heavyAttackCost;
        let nextSwing:
          | 'attack_light_1'
          | 'attack_light_2'
          | 'attack_light_3'
          | 'attack_heavy' = 'attack_heavy';
        if (queued === 'light') {
          nextSwing =
            this.actionState === 'attack_light_1'
              ? 'attack_light_2'
              : 'attack_light_3';
        }
        if (this.beginSwing(nextSwing, cost)) {
          comboAdvanced = nextSwing;
          return { comboAdvanced, startedSheathing, finishedSheathing };
        }
      }

      if (this.stateTimer >= this.attackDuration) {
        this.actionState = 'recovering';
        this.stateTimer = 0;
        this.queuedComboType = null;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    if (this.actionState === 'recovering') {
      if (this.stateTimer >= GAME_CONFIG.player.dodgeRecovery) {
        if (this.queuedComboType) {
          const queued = this.queuedComboType;
          this.queuedComboType = null;
          const cost =
            queued === 'light'
              ? GAME_CONFIG.player.lightAttackCost
              : GAME_CONFIG.player.heavyAttackCost;
          const swing = queued === 'light' ? 'attack_light_1' : 'attack_heavy';
          if (this.beginSwing(swing, cost)) {
            comboAdvanced = swing;
            return { comboAdvanced, startedSheathing, finishedSheathing };
          }
        }
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    if (this.actionState === 'sheathing') {
      // Allow immediate stamina regen while sheathing
      this.regenStamina(dt);
      if (this.stateTimer >= GAME_CONFIG.player.sheatheDuration) {
        this.weaponStance = 'sheathed';
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
        finishedSheathing = true;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    // Free locomotion states: sheath sword only after combat inactivity + boss not threatening
    if (
      this.weaponStance === 'combat_ready' &&
      this.combatStanceTimer <= 0 &&
      !bossInThreatRange
    ) {
      this.weaponStance = 'sheathing';
      this.actionState = 'sheathing';
      this.stateTimer = 0;
      startedSheathing = true;
      return { comboAdvanced, startedSheathing, finishedSheathing };
    }

    if (hasMoveInput && wantsSprint && this.stamina > 4 && !this.isSnared) {
      this.actionState = 'running';
      this.stamina = clampNumber(
        this.stamina - GAME_CONFIG.player.sprintStaminaPerSec * dt,
        0,
        this.maxStamina,
      );
      this.staminaRegenDelayTimer = GAME_CONFIG.player.staminaRegenDelay * 0.5;
    } else {
      this.actionState = hasMoveInput ? 'moving' : 'idle';
      this.regenStamina(dt);
    }

    return { comboAdvanced, startedSheathing, finishedSheathing };
  }

  private regenStamina(dt: number): void {
    if (this.staminaRegenDelayTimer > 0) {
      this.staminaRegenDelayTimer = Math.max(0, this.staminaRegenDelayTimer - dt);
    } else {
      this.stamina = clampNumber(
        this.stamina + GAME_CONFIG.player.staminaRegenPerSec * dt,
        0,
        this.maxStamina,
      );
    }
  }

  getSnapshot(): PlayerCombatSnapshot {
    return {
      actionState: this.actionState,
      weaponStance: this.weaponStance,
      comboStep: this.comboStep,
      hp: this.hp,
      maxHp: this.maxHp,
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      isInvulnerable: this.isInvulnerable,
      dodgeDirX: this.dodgeDirX,
      dodgeDirZ: this.dodgeDirZ,
      dodgeProgress:
        this.actionState === 'dodging'
          ? clampNumber(this.stateTimer / GAME_CONFIG.player.dodgeDuration, 0, 1)
          : 0,
      attackProgress: isAttackState(this.actionState)
        ? clampNumber(this.stateTimer / this.attackDuration, 0, 1)
        : 0,
      drawProgress:
        this.actionState === 'drawing'
          ? clampNumber(this.stateTimer / GAME_CONFIG.player.drawDuration, 0, 1)
          : 0,
      sheatheProgress:
        this.actionState === 'sheathing'
          ? clampNumber(this.stateTimer / GAME_CONFIG.player.sheatheDuration, 0, 1)
          : 0,
      hurtProgress:
        this.actionState === 'hurt'
          ? clampNumber(this.stateTimer / this.hurtDuration, 0, 1)
          : 0,
      recoverProgress:
        this.actionState === 'recovering'
          ? clampNumber(this.stateTimer / GAME_CONFIG.player.dodgeRecovery, 0, 1)
          : 0,
      interactProgress:
        this.actionState === 'interacting'
          ? clampNumber(this.stateTimer / this.interactDuration, 0, 1)
          : 0,
      hasHitThisSwing: this.hasHitThisSwing,
      swordInHand: this.swordInHand,
    };
  }
}

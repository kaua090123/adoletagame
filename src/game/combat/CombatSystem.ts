import { GAME_CONFIG } from '../config';
import { clampNumber, normalizeAngle } from '../math';
import { getWeaponSpec, type WeaponId } from './Weapons';

export type PlayerActionState =
  | 'idle'
  | 'moving'
  | 'running'
  | 'blocking'
  | 'jump_takeoff'
  | 'jumping'
  | 'landing'
  | 'drawing'
  | 'attack_light_1'
  | 'attack_light_2'
  | 'attack_light_3'
  | 'attack_heavy'
  | 'attack_special'
  | 'dodging'
  | 'recovering'
  | 'hurt'
  | 'interacting'
  | 'sheathing'
  | 'dead';

export type JumpState = 'grounded' | 'takeoff' | 'airborne' | 'landing';

export type WeaponStance = 'sheathed' | 'drawing' | 'combat_ready' | 'sheathing';

export interface PlayerCombatSnapshot {
  actionState: PlayerActionState;
  weaponStance: WeaponStance;
  jumpState: JumpState;
  isGrounded: boolean;
  verticalVelocity: number;
  comboStep: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  isInvulnerable: boolean;
  dodgeDirX: number;
  dodgeDirZ: number;
  dodgeProgress: number;
  jumpProgress: number;
  landingProgress: number;
  attackProgress: number;
  drawProgress: number;
  sheatheProgress: number;
  hurtProgress: number;
  recoverProgress: number;
  interactProgress: number;
  blockImpactProgress: number;
  isBlocking: boolean;
  hasHitThisSwing: boolean;
  swordInHand: boolean;
  equippedWeaponId: WeaponId;
  specialCooldown: number;
  specialMaxCooldown: number;
  specialShockwaveProgress: number;
}

export function isAttackState(state: PlayerActionState): boolean {
  return (
    state === 'attack_light_1' ||
    state === 'attack_light_2' ||
    state === 'attack_light_3' ||
    state === 'attack_heavy' ||
    state === 'attack_special'
  );
}

const SWING_DURATIONS: Record<
  'attack_light_1' | 'attack_light_2' | 'attack_light_3' | 'attack_heavy' | 'attack_special',
  number
> = {
  attack_light_1: 0.38,
  attack_light_2: 0.36,
  attack_light_3: 0.48,
  attack_heavy: 0.64,
  attack_special: 0.86,
};

export class PlayerCombatState {
  actionState: PlayerActionState = 'idle';
  weaponStance: WeaponStance = 'sheathed';
  jumpState: JumpState = 'grounded';
  hp = GAME_CONFIG.player.maxHp;
  maxHp = GAME_CONFIG.player.maxHp;
  maxHpBonus = 0;
  stamina = GAME_CONFIG.player.maxStamina;
  maxStamina = GAME_CONFIG.player.maxStamina;
  verticalVelocity = 0;
  equippedWeaponId: WeaponId = 'exiled_greatsword';

  private stateTimer = 0;
  private jumpTimer = 0;
  private staminaRegenDelayTimer = 0;
  private combatStanceTimer = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = -1;
  private attackDuration = 0.38;
  private hurtDuration = 0.34;
  private interactDuration = 0.82;
  private snareTimer = 0;
  private blockImpactTimer = 0;
  private blockImpactDuration = 0.22;
  private specialCooldownTimer = 0;
  private specialShockwaveTriggered = false;
  private weaponUpgradeLevel = 0;
  private armorTier = 0;
  private vigorBuffTimer = 0;
  private hasHitThisSwing = false;
  private queuedAttackAfterDraw: 'light' | 'heavy' | 'special' | null = null;
  private queuedComboType: 'light' | 'heavy' | null = null;
  targetAimYaw: number | null = null;

  get isBlocking(): boolean {
    return this.actionState === 'blocking';
  }

  get isGrounded(): boolean {
    return this.jumpState === 'grounded' || this.jumpState === 'takeoff' || this.jumpState === 'landing';
  }

  get isInvulnerable(): boolean {
    if (this.actionState !== 'dodging') return false;
    return (
      this.stateTimer >= GAME_CONFIG.player.dodgeIFrameStart &&
      this.stateTimer <= GAME_CONFIG.player.dodgeIFrameEnd
    );
  }

  get isActionLocked(): boolean {
    return (
      this.actionState === 'jump_takeoff' ||
      this.actionState === 'jumping' ||
      this.actionState === 'landing' ||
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
    if (this.actionState === 'attack_special') return 5;
    return 0;
  }

  setEquippedWeapon(weaponId: WeaponId): void {
    this.equippedWeaponId = weaponId;
  }

  setEquipmentModifiers(weaponUpgradeLevel: number, armorTier: number): void {
    this.weaponUpgradeLevel = Math.max(0, Math.min(5, Math.floor(weaponUpgradeLevel)));
    this.armorTier = Math.max(0, Math.min(3, Math.floor(armorTier)));
  }

  setMaxHpBonus(bonus: number): void {
    const clean = Math.max(0, Math.floor(bonus));
    const delta = clean - this.maxHpBonus;
    this.maxHpBonus = clean;
    this.maxHp = GAME_CONFIG.player.maxHp + clean;
    if (delta > 0 && this.actionState !== 'dead') {
      this.hp = clampNumber(this.hp + delta, 0, this.maxHp);
    } else {
      this.hp = clampNumber(this.hp, 0, this.maxHp);
    }
  }

  heal(amount: number): void {
    if (this.actionState === 'dead' || amount <= 0) return;
    this.hp = clampNumber(this.hp + amount, 0, this.maxHp);
  }

  useHealFlask(healAmount = 45, withElixir = false): boolean {
    if (this.actionState === 'dead') return false;
    if (this.hp >= this.maxHp && !withElixir) return false;
    this.hp = clampNumber(this.hp + healAmount, 0, this.maxHp);
    this.stamina = clampNumber(this.stamina + 24, 0, this.maxStamina);
    if (withElixir) {
      this.vigorBuffTimer = 25;
    }
    return true;
  }

  restoreFull(): void {
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
  }

  reset(): void {
    this.actionState = 'idle';
    this.weaponStance = 'sheathed';
    this.jumpState = 'grounded';
    this.maxHp = GAME_CONFIG.player.maxHp + this.maxHpBonus;
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.verticalVelocity = 0;
    this.stateTimer = 0;
    this.jumpTimer = 0;
    this.staminaRegenDelayTimer = 0;
    this.combatStanceTimer = 0;
    this.snareTimer = 0;
    this.blockImpactTimer = 0;
    this.specialCooldownTimer = 0;
    this.specialShockwaveTriggered = false;
    this.vigorBuffTimer = 0;
    this.hasHitThisSwing = false;
    this.queuedAttackAfterDraw = null;
    this.queuedComboType = null;
    this.targetAimYaw = null;
  }

  applySnare(duration: number): void {
    if (this.isInvulnerable || this.actionState === 'dead') return;
    this.snareTimer = Math.max(this.snareTimer, duration);
  }

  tryStartJump(): boolean {
    if (
      this.jumpState !== 'grounded' ||
      this.isSnared ||
      this.actionState === 'dead' ||
      this.actionState === 'dodging' ||
      this.actionState === 'hurt' ||
      this.actionState === 'interacting' ||
      this.actionState === 'drawing' ||
      this.actionState === 'recovering' ||
      isAttackState(this.actionState)
    ) {
      return false;
    }

    // Finish sheathing gracefully if jumping while putting sword away
    if (this.weaponStance === 'sheathing') {
      this.weaponStance = this.stateTimer >= GAME_CONFIG.player.sheatheDuration * 0.6 ? 'sheathed' : 'combat_ready';
    }
    this.blockImpactTimer = 0;

    this.jumpState = 'takeoff';
    this.jumpTimer = 0;
    this.actionState = 'jump_takeoff';
    this.stateTimer = 0;
    this.verticalVelocity = 0;
    return true;
  }

  notifyLanded(): void {
    if (this.jumpState !== 'airborne') return;
    this.jumpState = 'landing';
    this.jumpTimer = 0;
    this.verticalVelocity = 0;
    if (this.actionState !== 'dead' && this.actionState !== 'hurt') {
      this.actionState = 'landing';
      this.stateTimer = 0;
    }
  }

  tryStartInteract(): boolean {
    if (
      this.jumpState !== 'grounded' ||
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
      this.jumpState !== 'grounded' ||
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

    // Preserve exact physical sword location without teleporting between hand & scabbard
    if (this.weaponStance === 'drawing') {
      if (this.stateTimer >= GAME_CONFIG.player.drawDuration * 0.48) {
        this.weaponStance = 'combat_ready';
        this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
      } else {
        this.weaponStance = 'sheathed';
      }
    } else if (this.weaponStance === 'sheathing') {
      if (this.stateTimer >= GAME_CONFIG.player.sheatheDuration * 0.6) {
        this.weaponStance = 'sheathed';
      } else {
        this.weaponStance = 'combat_ready';
        this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
      }
    }

    this.actionState = 'dodging';
    this.stateTimer = 0;
    this.snareTimer = 0;
    return true;
  }

  setBlockDesired(desired: boolean, aimYaw?: number): boolean {
    if (
      this.jumpState !== 'grounded' ||
      this.actionState === 'dead' ||
      this.actionState === 'dodging' ||
      this.actionState === 'hurt' ||
      this.actionState === 'interacting' ||
      this.actionState === 'drawing' ||
      isAttackState(this.actionState) ||
      this.actionState === 'recovering'
    ) {
      return false;
    }

    if (desired) {
      const minRaise =
        this.actionState === 'blocking' ? 0.1 : GAME_CONFIG.player.shieldMinStaminaToRaise;
      if (this.stamina < minRaise) {
        if (this.actionState === 'blocking') {
          this.actionState = 'idle';
          this.stateTimer = 0;
        }
        return false;
      }
      if (this.weaponStance === 'sheathing') {
        this.weaponStance =
          this.stateTimer >= GAME_CONFIG.player.sheatheDuration * 0.6 ? 'sheathed' : 'combat_ready';
      }
      if (aimYaw !== undefined) {
        this.targetAimYaw = normalizeAngle(aimYaw);
      }
      if (this.actionState !== 'blocking') {
        this.actionState = 'blocking';
        this.stateTimer = 0;
      }
      return true;
    }

    if (this.actionState === 'blocking') {
      this.actionState = 'idle';
      this.stateTimer = 0;
    }
    return false;
  }

  tryStartAttack(type: 'light' | 'heavy', aimYaw?: number): { started: boolean; drewSword: boolean } {
    if (
      this.jumpState !== 'grounded' ||
      this.actionState === 'dead' ||
      this.actionState === 'dodging' ||
      this.actionState === 'hurt'
    ) {
      return { started: false, drewSword: false };
    }

    if (aimYaw !== undefined) {
      this.targetAimYaw = normalizeAngle(aimYaw);
    }

    const spec = getWeaponSpec(this.equippedWeaponId);

    // Queue next combo step when mid-swing during combo window
    if (isAttackState(this.actionState)) {
      const progress = this.stateTimer / this.attackDuration;
      if (
        progress >= 0.36 &&
        this.actionState !== 'attack_heavy' &&
        this.actionState !== 'attack_light_3' &&
        this.actionState !== 'attack_special'
      ) {
        const nextCost = type === 'light' ? spec.lightCost : spec.heavyCost;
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

    const cost = type === 'light' ? spec.lightCost : spec.heavyCost;
    if (this.stamina < cost) {
      return { started: false, drewSword: false };
    }

    if (this.actionState === 'recovering') {
      if (this.stateTimer < GAME_CONFIG.player.dodgeRecovery * 0.55) {
        this.queuedComboType = type;
        return { started: false, drewSword: false };
      }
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

    // If mid-sheathing: only cancel immediately if sword is still in hand; otherwise finish draw
    if (this.weaponStance === 'sheathing' && this.stateTimer >= GAME_CONFIG.player.sheatheDuration * 0.6) {
      this.weaponStance = 'drawing';
      this.actionState = 'drawing';
      this.stateTimer = 0;
      this.queuedAttackAfterDraw = type;
      this.queuedComboType = null;
      return { started: true, drewSword: true };
    }

    this.weaponStance = 'combat_ready';
    const swingState = type === 'light' ? 'attack_light_1' : 'attack_heavy';
    return { started: this.beginSwing(swingState, cost), drewSword: false };
  }

  tryStartSpecialSkill(aimYaw?: number): { started: boolean; drewSword: boolean } {
    const spec = getWeaponSpec(this.equippedWeaponId);
    if (!spec.hasSpecialSkill) {
      return { started: false, drewSword: false };
    }
    if (
      this.jumpState !== 'grounded' ||
      this.actionState === 'dead' ||
      this.actionState === 'dodging' ||
      this.actionState === 'hurt' ||
      isAttackState(this.actionState) ||
      this.actionState === 'drawing' ||
      this.specialCooldownTimer > 0 ||
      this.stamina < spec.specialSkillCost
    ) {
      return { started: false, drewSword: false };
    }

    if (aimYaw !== undefined) {
      this.targetAimYaw = normalizeAngle(aimYaw);
    }

    if (
      this.weaponStance === 'sheathed' ||
      (this.weaponStance === 'sheathing' && this.stateTimer >= GAME_CONFIG.player.sheatheDuration * 0.6)
    ) {
      this.weaponStance = 'drawing';
      this.actionState = 'drawing';
      this.stateTimer = 0;
      this.queuedAttackAfterDraw = 'special';
      this.queuedComboType = null;
      return { started: true, drewSword: true };
    }

    this.weaponStance = 'combat_ready';
    return { started: this.beginSwing('attack_special', spec.specialSkillCost), drewSword: false };
  }

  private beginSwing(
    swingState: 'attack_light_1' | 'attack_light_2' | 'attack_light_3' | 'attack_heavy' | 'attack_special',
    cost: number,
  ): boolean {
    if (this.stamina < cost) return false;
    const spec = getWeaponSpec(this.equippedWeaponId);
    this.stamina = clampNumber(this.stamina - cost, 0, this.maxStamina);
    this.staminaRegenDelayTimer = GAME_CONFIG.player.staminaRegenDelay;
    this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
    this.weaponStance = 'combat_ready';
    this.actionState = swingState;
    this.attackDuration =
      swingState === 'attack_special'
        ? SWING_DURATIONS.attack_special
        : SWING_DURATIONS[swingState] * spec.speedScale;
    if (swingState === 'attack_special') {
      this.specialCooldownTimer = spec.specialSkillCooldown;
      this.specialShockwaveTriggered = false;
    }
    this.stateTimer = 0;
    this.hasHitThisSwing = false;
    this.queuedComboType = null;
    return true;
  }

  private getDamageScale(): number {
    const upgradeMult = 1 + this.weaponUpgradeLevel * 0.12;
    const elixirMult = this.vigorBuffTimer > 0 ? 1.15 : 1.0;
    return upgradeMult * elixirMult;
  }

  private getSwingWindowSpec(): {
    minP: number;
    maxP: number;
    minDot: number;
    range: number;
    damage: number;
  } | null {
    const spec = getWeaponSpec(this.equippedWeaponId);
    const dmgScale = this.getDamageScale();
    switch (this.actionState) {
      case 'attack_light_1':
        return {
          minP: 0.28,
          maxP: 0.72,
          minDot: 0.34,
          range: spec.lightRange,
          damage: Math.round(spec.lightDamage * dmgScale),
        };
      case 'attack_light_2':
        return {
          minP: 0.24,
          maxP: 0.74,
          minDot: 0.25,
          range: spec.lightRange,
          damage: Math.round(spec.lightDamage * dmgScale),
        };
      case 'attack_light_3':
        return {
          minP: 0.26,
          maxP: 0.76,
          minDot: 0.16,
          range: spec.lightRange + 0.35,
          damage: Math.round(spec.comboFinisherDamage * dmgScale),
        };
      case 'attack_heavy':
        return {
          minP: 0.42,
          maxP: 0.78,
          minDot: 0.42,
          range: spec.heavyRange,
          damage: Math.round(spec.heavyDamage * dmgScale),
        };
      case 'attack_special':
        return {
          minP: 0.45,
          maxP: 0.86,
          minDot: -1,
          range: spec.specialSkillRange,
          damage: Math.round(spec.specialSkillDamage * dmgScale),
        };
      default:
        return null;
    }
  }

  consumeSpecialShockwaveOrigin(
    playerX: number,
    playerZ: number,
    playerYaw: number,
  ): { triggered: boolean; impactX: number; impactZ: number; radius: number; damage: number } {
    if (this.actionState !== 'attack_special' || this.specialShockwaveTriggered) {
      return { triggered: false, impactX: playerX, impactZ: playerZ, radius: 0, damage: 0 };
    }
    const progress = this.stateTimer / this.attackDuration;
    if (progress < 0.46) {
      return { triggered: false, impactX: playerX, impactZ: playerZ, radius: 0, damage: 0 };
    }
    this.specialShockwaveTriggered = true;
    const spec = getWeaponSpec(this.equippedWeaponId);
    const impactDist = 2.0;
    const impactX = playerX + Math.sin(playerYaw) * impactDist;
    const impactZ = playerZ + Math.cos(playerYaw) * impactDist;
    return {
      triggered: true,
      impactX,
      impactZ,
      radius: spec.specialSkillRange,
      damage: Math.round(spec.specialSkillDamage * this.getDamageScale()),
    };
  }

  getActiveSwingWindow(): {
    active: boolean;
    range: number;
    damage: number;
    comboStep: number;
    minDot: number;
  } {
    if (this.hasHitThisSwing) {
      return { active: false, range: 0, damage: 0, comboStep: 0, minDot: 0.3 };
    }
    const spec = this.getSwingWindowSpec();
    if (!spec) {
      return { active: false, range: 0, damage: 0, comboStep: 0, minDot: 0.3 };
    }
    const progress = this.stateTimer / this.attackDuration;
    if (progress < spec.minP || progress > spec.maxP) {
      return { active: false, range: 0, damage: 0, comboStep: 0, minDot: spec.minDot };
    }
    return {
      active: true,
      range: spec.range,
      damage: spec.damage,
      comboStep: this.comboStep,
      minDot: spec.minDot,
    };
  }

  markSwingHit(): void {
    this.hasHitThisSwing = true;
    this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
  }

  consumeActiveAttackHit(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    targetX: number,
    targetZ: number,
    targetRadius: number,
  ): { hit: boolean; damage: number; comboStep: number } {
    if (this.hasHitThisSwing) {
      return { hit: false, damage: 0, comboStep: 0 };
    }
    const spec = this.getSwingWindowSpec();
    if (!spec) {
      return { hit: false, damage: 0, comboStep: 0 };
    }

    const progress = this.stateTimer / this.attackDuration;
    if (progress < spec.minP || progress > spec.maxP) {
      return { hit: false, damage: 0, comboStep: 0 };
    }

    const dx = targetX - playerX;
    const dz = targetZ - playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist > spec.range + targetRadius) {
      return { hit: false, damage: 0, comboStep: 0 };
    }

    if (dist > 0.12) {
      const fwdX = Math.sin(playerYaw);
      const fwdZ = Math.cos(playerYaw);
      const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
      if (dot < spec.minDot) {
        return { hit: false, damage: 0, comboStep: 0 };
      }

      // Verify blade arc reach actually intersects the target's body volume
      const bladeCenterDist = Math.min(dist, spec.range * 0.78);
      const bladeX = playerX + fwdX * bladeCenterDist;
      const bladeZ = playerZ + fwdZ * bladeCenterDist;
      const bladeToTarget = Math.hypot(targetX - bladeX, targetZ - bladeZ);
      if (bladeToTarget > targetRadius + spec.range * 0.52) {
        return { hit: false, damage: 0, comboStep: 0 };
      }
    }

    this.hasHitThisSwing = true;
    this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;

    return { hit: true, damage: spec.damage, comboStep: this.comboStep };
  }

  evaluateIncomingHit(
    damage: number,
    originX: number,
    originZ: number,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    applyHurtStagger = true,
  ): {
    applied: boolean;
    blocked: boolean;
    guardBroken: boolean;
    killed: boolean;
    remainingDamage: number;
  } {
    if (this.actionState === 'dead' || this.isInvulnerable) {
      return {
        applied: false,
        blocked: false,
        guardBroken: false,
        killed: false,
        remainingDamage: 0,
      };
    }

    if (this.actionState === 'blocking') {
      const dx = originX - playerX;
      const dz = originZ - playerZ;
      const dist = Math.hypot(dx, dz);
      const fwdX = Math.sin(playerYaw);
      const fwdZ = Math.cos(playerYaw);
      const dot = dist > 0.05 ? (dx / dist) * fwdX + (dz / dist) * fwdZ : 1;

      if (dot >= GAME_CONFIG.player.shieldBlockArcCos) {
        const staminaDrain = damage * GAME_CONFIG.player.shieldStaminaDrainPerDamage;
        this.stamina = clampNumber(this.stamina - staminaDrain, 0, this.maxStamina);
        this.staminaRegenDelayTimer = GAME_CONFIG.player.staminaRegenDelay * 1.15;
        this.blockImpactTimer = this.blockImpactDuration;

        if (this.stamina <= 0.5) {
          const breakDamage = Math.max(1, Math.round(damage * 0.55));
          const res = this.receiveDamage(breakDamage, true);
          return {
            applied: res.applied,
            blocked: true,
            guardBroken: true,
            killed: res.killed,
            remainingDamage: breakDamage,
          };
        }

        const chipDamage =
          damage <= 6
            ? 0
            : Math.max(1, Math.round(damage * (1 - GAME_CONFIG.player.shieldDamageReduction)));
        if (chipDamage > 0) {
          const res = this.receiveDamage(chipDamage, false);
          return {
            applied: res.applied,
            blocked: true,
            guardBroken: false,
            killed: res.killed,
            remainingDamage: chipDamage,
          };
        }
        return {
          applied: false,
          blocked: true,
          guardBroken: false,
          killed: false,
          remainingDamage: 0,
        };
      }
    }

    const res = this.receiveDamage(damage, applyHurtStagger);
    return {
      applied: res.applied,
      blocked: false,
      guardBroken: false,
      killed: res.killed,
      remainingDamage: damage,
    };
  }

  receiveDamage(amount: number, applyHurtStagger = true): { applied: boolean; killed: boolean } {
    if (this.actionState === 'dead' || this.isInvulnerable) {
      return { applied: false, killed: false };
    }
    const mitigation = Math.min(0.24, this.armorTier * 0.08);
    const mitigated = Math.max(1, Math.round(amount * (1 - mitigation)));
    this.hp = clampNumber(this.hp - mitigated, 0, this.maxHp);
    if (this.hp <= 0) {
      this.actionState = 'dead';
      this.stateTimer = 0;
      this.blockImpactTimer = 0;
      this.queuedComboType = null;
      this.queuedAttackAfterDraw = null;
      return { applied: true, killed: true };
    }

    if (applyHurtStagger) {
      const prevTimer = this.stateTimer;
      this.actionState = 'hurt';
      this.stateTimer = 0;
      this.blockImpactTimer = 0;
      this.queuedComboType = null;
      this.queuedAttackAfterDraw = null;

      if (this.weaponStance === 'drawing') {
        this.weaponStance =
          prevTimer >= GAME_CONFIG.player.drawDuration * 0.48
            ? 'combat_ready'
            : 'sheathed';
      } else if (this.weaponStance === 'sheathing') {
        this.weaponStance =
          prevTimer >= GAME_CONFIG.player.sheatheDuration * 0.6
            ? 'sheathed'
            : 'combat_ready';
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
    jumpLaunched: boolean;
  } {
    let comboAdvanced: PlayerActionState | null = null;
    let startedSheathing = false;
    let finishedSheathing = false;
    let jumpLaunched = false;

    if (this.actionState === 'dead') {
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    this.stateTimer += dt;
    if (this.vigorBuffTimer > 0) {
      this.vigorBuffTimer = Math.max(0, this.vigorBuffTimer - dt);
    }
    if (this.specialCooldownTimer > 0) {
      this.specialCooldownTimer = Math.max(0, this.specialCooldownTimer - dt);
    }
    if (this.snareTimer > 0) {
      this.snareTimer = Math.max(0, this.snareTimer - dt);
    }
    if (this.blockImpactTimer > 0) {
      this.blockImpactTimer = Math.max(0, this.blockImpactTimer - dt);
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

    if (this.jumpState === 'takeoff') {
      this.jumpTimer += dt;
      this.regenStamina(dt);
      if (this.jumpTimer >= GAME_CONFIG.player.jumpTakeoffDuration) {
        this.jumpState = 'airborne';
        this.jumpTimer = 0;
        this.verticalVelocity = GAME_CONFIG.player.jumpVelocity;
        this.actionState = 'jumping';
        this.stateTimer = 0;
        jumpLaunched = true;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.jumpState === 'airborne') {
      this.jumpTimer += dt;
      this.regenStamina(dt);
      if (this.actionState !== 'hurt' || this.stateTimer >= this.hurtDuration) {
        this.actionState = 'jumping';
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.jumpState === 'landing') {
      this.jumpTimer += dt;
      this.regenStamina(dt);
      if (this.jumpTimer >= GAME_CONFIG.player.jumpLandingDuration) {
        this.jumpState = 'grounded';
        this.jumpTimer = 0;
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.actionState === 'drawing') {
      if (this.stateTimer >= GAME_CONFIG.player.drawDuration) {
        this.weaponStance = 'combat_ready';
        this.combatStanceTimer = GAME_CONFIG.player.weaponSheathDelay;
        const type = this.queuedAttackAfterDraw ?? 'light';
        this.queuedAttackAfterDraw = null;
        const spec = getWeaponSpec(this.equippedWeaponId);
        const cost =
          type === 'special'
            ? spec.specialSkillCost
            : type === 'light'
              ? spec.lightCost
              : spec.heavyCost;
        const swing =
          type === 'special'
            ? 'attack_special'
            : type === 'light'
              ? 'attack_light_1'
              : 'attack_heavy';
        if (!this.beginSwing(swing, cost)) {
          this.actionState = hasMoveInput ? 'moving' : 'idle';
          this.stateTimer = 0;
        }
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.actionState === 'dodging') {
      if (this.stateTimer >= GAME_CONFIG.player.dodgeDuration) {
        this.actionState = 'recovering';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.actionState === 'hurt') {
      if (this.stateTimer >= this.hurtDuration) {
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.actionState === 'interacting') {
      this.regenStamina(dt);
      if (this.stateTimer >= this.interactDuration) {
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (isAttackState(this.actionState)) {
      if (this.queuedComboType && this.stateTimer >= this.attackDuration * 0.84) {
        const queued = this.queuedComboType;
        this.queuedComboType = null;
        const spec = getWeaponSpec(this.equippedWeaponId);
        const cost = queued === 'light' ? spec.lightCost : spec.heavyCost;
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
          return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
        }
      }

      if (this.stateTimer >= this.attackDuration) {
        this.actionState = 'recovering';
        this.stateTimer = 0;
        this.queuedComboType = null;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.actionState === 'recovering') {
      if (this.stateTimer >= GAME_CONFIG.player.dodgeRecovery) {
        if (this.queuedComboType) {
          const queued = this.queuedComboType;
          this.queuedComboType = null;
          const spec = getWeaponSpec(this.equippedWeaponId);
          const cost = queued === 'light' ? spec.lightCost : spec.heavyCost;
          const swing = queued === 'light' ? 'attack_light_1' : 'attack_heavy';
          if (this.beginSwing(swing, cost)) {
            comboAdvanced = swing;
            return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
          }
        }
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.actionState === 'sheathing') {
      this.regenStamina(dt);
      if (this.stateTimer >= GAME_CONFIG.player.sheatheDuration) {
        this.weaponStance = 'sheathed';
        this.actionState = hasMoveInput ? 'moving' : 'idle';
        this.stateTimer = 0;
        finishedSheathing = true;
      }
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (
      this.weaponStance === 'combat_ready' &&
      this.combatStanceTimer <= 0 &&
      !bossInThreatRange
    ) {
      this.weaponStance = 'sheathing';
      this.actionState = 'sheathing';
      this.stateTimer = 0;
      startedSheathing = true;
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
    }

    if (this.actionState === 'blocking') {
      // Regenerate stamina slowly while bracing behind shield
      this.regenStamina(dt * 0.28);
      return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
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

    return { comboAdvanced, startedSheathing, finishedSheathing, jumpLaunched };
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
      jumpState: this.jumpState,
      isGrounded: this.isGrounded,
      verticalVelocity: this.verticalVelocity,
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
      jumpProgress:
        this.jumpState === 'takeoff'
          ? clampNumber(this.jumpTimer / GAME_CONFIG.player.jumpTakeoffDuration, 0, 1)
          : this.jumpState === 'airborne'
            ? clampNumber(this.jumpTimer / 0.65, 0, 1)
            : 0,
      landingProgress:
        this.jumpState === 'landing'
          ? clampNumber(this.jumpTimer / GAME_CONFIG.player.jumpLandingDuration, 0, 1)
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
      blockImpactProgress:
        this.blockImpactTimer > 0
          ? clampNumber(this.blockImpactTimer / this.blockImpactDuration, 0, 1)
          : 0,
      isBlocking: this.actionState === 'blocking',
      hasHitThisSwing: this.hasHitThisSwing,
      swordInHand: this.swordInHand,
      equippedWeaponId: this.equippedWeaponId,
      specialCooldown: this.specialCooldownTimer,
      specialMaxCooldown: getWeaponSpec(this.equippedWeaponId).specialSkillCooldown,
      specialShockwaveProgress:
        this.actionState === 'attack_special' && this.stateTimer / this.attackDuration >= 0.45
          ? clampNumber((this.stateTimer / this.attackDuration - 0.45) / 0.55, 0, 1)
          : 0,
    };
  }
}

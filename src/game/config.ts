export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export interface CircleObstacle {
  kind: 'circle';
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface BoxObstacle {
  kind: 'box';
  id: string;
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

export type WorldObstacle = CircleObstacle | BoxObstacle;

export interface GameConfig {
  readonly title: string;
  readonly subtitle: string;
  readonly regionName: string;
  readonly worldRadius: number;
  readonly player: {
    readonly walkSpeed: number;
    readonly runSpeed: number;
    readonly dodgeSpeed: number;
    readonly acceleration: number;
    readonly deceleration: number;
    readonly turnSpeed: number;
    readonly collisionRadius: number;
    readonly spawnX: number;
    readonly spawnZ: number;
    readonly spawnYaw: number;
    readonly maxHp: number;
    readonly maxStamina: number;
    readonly staminaRegenPerSec: number;
    readonly staminaRegenDelay: number;
    readonly sprintStaminaPerSec: number;
    readonly dodgeStaminaCost: number;
    readonly dodgeDuration: number;
    readonly dodgeIFrameStart: number;
    readonly dodgeIFrameEnd: number;
    readonly dodgeRecovery: number;
    readonly lightAttackCost: number;
    readonly lightAttackDamage: number;
    readonly lightAttackRange: number;
    readonly heavyAttackCost: number;
    readonly heavyAttackDamage: number;
    readonly heavyAttackRange: number;
    readonly comboFinisherDamage: number;
    readonly weaponSheathDelay: number;
    readonly weaponThreatHoldRange: number;
    readonly drawDuration: number;
    readonly sheatheDuration: number;
  };
  readonly camera: {
    readonly fov: number;
    readonly near: number;
    readonly far: number;
    readonly defaultYaw: number;
    readonly defaultPitch: number;
    readonly defaultDistance: number;
    readonly minDistance: number;
    readonly maxDistance: number;
    readonly minPitch: number;
    readonly maxPitch: number;
    readonly targetOffsetY: number;
    readonly followDamping: number;
    readonly orbitDamping: number;
    readonly zoomStep: number;
    readonly minSensitivity: number;
    readonly maxSensitivity: number;
    readonly defaultSensitivity: number;
    readonly minTerrainClearance: number;
  };
  readonly atmosphere: {
    readonly skyTopHex: number;
    readonly skyHorizonHex: number;
    readonly fogHex: number;
    readonly fogDensity: number;
    readonly keyLightHex: number;
    readonly keyLightIntensity: number;
    readonly hemiSkyHex: number;
    readonly hemiGroundHex: number;
    readonly hemiIntensity: number;
    readonly rimLightHex: number;
    readonly rimLightIntensity: number;
  };
  readonly boss: {
    readonly name: string;
    readonly title: string;
    readonly arenaX: number;
    readonly arenaZ: number;
    readonly arenaRadius: number;
    readonly triggerRadius: number;
    readonly maxHp: number;
    readonly collisionRadius: number;
    readonly phase2HpRatio: number;
    readonly phase3HpRatio: number;
  };
  readonly landmark: {
    readonly name: string;
    readonly x: number;
    readonly z: number;
  };
}

export const GAME_CONFIG: GameConfig = {
  title: 'ECLIPSE',
  subtitle: 'O Reino Sem Deus',
  regionName: 'A Marca da Cinza',
  worldRadius: 68,
  player: {
    walkSpeed: 4.8,
    runSpeed: 7.4,
    dodgeSpeed: 10.4,
    acceleration: 16,
    deceleration: 18,
    turnSpeed: 12,
    collisionRadius: 0.45,
    spawnX: 0,
    spawnZ: 10,
    spawnYaw: Math.PI,
    maxHp: 100,
    maxStamina: 100,
    staminaRegenPerSec: 28,
    staminaRegenDelay: 0.65,
    sprintStaminaPerSec: 16,
    dodgeStaminaCost: 26,
    dodgeDuration: 0.46,
    dodgeIFrameStart: 0.05,
    dodgeIFrameEnd: 0.30,
    dodgeRecovery: 0.14,
    lightAttackCost: 16,
    lightAttackDamage: 26,
    lightAttackRange: 3.1,
    heavyAttackCost: 34,
    heavyAttackDamage: 54,
    heavyAttackRange: 3.45,
    comboFinisherDamage: 38,
    weaponSheathDelay: 4.2,
    weaponThreatHoldRange: 10.5,
    drawDuration: 0.24,
    sheatheDuration: 0.44,
  },
  camera: {
    fov: 54,
    near: 0.1,
    far: 240,
    defaultYaw: 0,
    defaultPitch: 0.19,
    defaultDistance: 5.8,
    minDistance: 2.6,
    maxDistance: 13.5,
    minPitch: 0.06,
    maxPitch: 1.18,
    targetOffsetY: 1.52,
    followDamping: 10,
    orbitDamping: 16,
    zoomStep: 0.85,
    minSensitivity: 0.35,
    maxSensitivity: 2.5,
    defaultSensitivity: 1.0,
    minTerrainClearance: 0.65,
  },
  atmosphere: {
    skyTopHex: 0x0b0e18,
    skyHorizonHex: 0x1b2130,
    fogHex: 0x181d2b,
    fogDensity: 0.0125,
    keyLightHex: 0xd8c3a5,
    keyLightIntensity: 1.85,
    hemiSkyHex: 0x4b5c7d,
    hemiGroundHex: 0x1a1715,
    hemiIntensity: 1.05,
    rimLightHex: 0x8fa8d4,
    rimLightIntensity: 0.85,
  },
  boss: {
    name: 'VORGRATH',
    title: 'O DEUS ENRAIZADO',
    arenaX: 0,
    arenaZ: -26,
    arenaRadius: 15.5,
    triggerRadius: 13.0,
    maxHp: 560,
    collisionRadius: 2.25,
    phase2HpRatio: 0.65,
    phase3HpRatio: 0.30,
  },
  landmark: {
    name: 'Santuário do Eclipse',
    x: 0,
    z: -54,
  },
};

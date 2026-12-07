import { GAME_CONFIG } from '../config';
import { clampNumber, lerpNumber, smoothstep, type Vec3 } from '../math';

export type CutsceneStage =
  | 'idle'
  | 'forest_silence'
  | 'forest_trees_bow'
  | 'sapling_awakens'
  | 'ground_rupture'
  | 'giant_reveal'
  | 'full_awakening'
  | 'arena_closure'
  | 'cinematic_slam'
  | 'title_card'
  | 'return_to_player'
  | 'combat_active';

export const CUTSCENE_STAGE_ORDER: readonly CutsceneStage[] = [
  'idle',
  'forest_silence',
  'forest_trees_bow',
  'sapling_awakens',
  'ground_rupture',
  'giant_reveal',
  'full_awakening',
  'arena_closure',
  'cinematic_slam',
  'title_card',
  'return_to_player',
  'combat_active',
];

export const STAGE_DURATIONS: Record<Exclude<CutsceneStage, 'idle' | 'combat_active'>, number> = {
  forest_silence: 2.0,
  forest_trees_bow: 2.2,
  sapling_awakens: 3.4,
  ground_rupture: 2.4,
  giant_reveal: 4.5,
  full_awakening: 3.1,
  arena_closure: 3.3,
  cinematic_slam: 1.55,
  title_card: 3.45,
  return_to_player: 1.2,
};

export interface CutsceneFrameState {
  stage: CutsceneStage;
  stageProgress: number;
  isPlayingCutscene: boolean;
  controlsLocked: boolean;
  /** Real-time simulation multiplier (1.0 normal, ~0.14 during impact slow-mo) */
  timeScale: number;
  /** Camera trauma 0..1 */
  cameraShake: number;
  /** Ambient forest audio gain 0..1 */
  ambientGain: number;
  /** Subterranean rumble intensity 0..1 */
  rumbleIntensity: number;
  /** Whether Vorgrath's main colossal body is hidden underground (pre-reveal) */
  giantBuried: boolean;
  /** Emergence factor 0 (buried) -> 1 (risen) */
  emergenceProgress: number;
  /** Overall sapling awakening 0..1 */
  saplingAwakenProgress: number;
  /** Bark split opening on the small tree 0..1 */
  saplingBarkOpen: number;
  /** Glowing red eyes emergence inside small tree 0..1 */
  saplingEyesGlow: number;
  /** Progressive emergence of wooden branch-arms on the small tree 0..1 */
  saplingArmGrow: number;
  /** Forward lunge of awakened small tree toward player 0..1 */
  saplingLunge: number;
  /** Ground rupture slab heave 0..1 */
  ruptureProgress: number;
  /** Eye glow 0..1 */
  eyeGlow: number;
  /** Crown branch flare / roar 0..1 */
  roarIntensity: number;
  /** Tree sway strength from Vorgrath's roar */
  vegetationReaction: number;
  /** Phase 2 asymmetrical bowing of nearby clearing trees toward Vorgrath 0..1 */
  forestBowProgress: number;
  /** Arena closure sequence progress 0..1 */
  arenaClosureProgress: number;
  /** Vorgrath double-arm channel & ground slam during arena_closure 0..1 */
  barricadeChannel: number;
  /** Parabolic uproot & fall of perimeter barricade trees 0..1 */
  barricadeFallProgress: number;
  /** True once perimeter barricade trees have crashed across exits */
  barricadeLanded: boolean;
  /** Cinematic slam windup->impact progress (0..1) */
  slamWindup: number;
  slamImpactTriggered: boolean;
  /** Borderlands-inspired diagonal title overlay visibility & animation progress */
  titleCardVisible: boolean;
  titleCardProgress: number;
  /** Boss HUD bar visibility */
  bossHudVisible: boolean;
  /** Letterbox bar progress 0..1 */
  letterboxAmount: number;
}

export interface CutsceneCameraPose {
  position: Vec3;
  lookAt: Vec3;
  fov: number;
}

/**
 * Deterministic state machine for Vorgrath's Borderlands-2-inspired boss reveal cutscene.
 * Pure TypeScript (zero DOM/Three.js dependencies) so every stage and edge-case is unit-testable.
 */
export class VorgrathCutsceneController {
  private stage: CutsceneStage = 'idle';
  private stageElapsed = 0;
  private hasTriggeredOnce = false;
  private bossDefeated = false;
  private slamFiredThisRun = false;
  private roarFiredThisRun = false;
  private channelFiredThisRun = false;
  private barricadeSlamFiredThisRun = false;
  private barricadeLandedThisRun = false;
  private forestBowFiredThisRun = false;
  private titleBeat2Fired = false;
  private titleBeat3Fired = false;

  // Preserved gameplay camera reference for clean return
  private savedGameplayCamera: CutsceneCameraPose = {
    position: { x: 0, y: 3.5, z: -6 },
    lookAt: { x: 0, y: 1.5, z: -12 },
    fov: GAME_CONFIG.camera.fov,
  };

  get currentStage(): CutsceneStage {
    return this.stage;
  }

  get triggered(): boolean {
    return this.hasTriggeredOnce;
  }

  get isBossDefeated(): boolean {
    return this.bossDefeated;
  }

  /**
   * Checks whether player entered the clearing trigger zone (and completed the ritual) and starts cutscene once.
   * Returns true if cutscene transitioned from idle -> forest_silence.
   */
  tryTrigger(
    playerX: number,
    playerZ: number,
    currentGameplayCam?: CutsceneCameraPose,
    ritualCompleted = true,
  ): boolean {
    if (!ritualCompleted || this.hasTriggeredOnce || this.bossDefeated || this.stage !== 'idle') {
      return false;
    }

    const dx = playerX - GAME_CONFIG.boss.arenaX;
    const dz = playerZ - GAME_CONFIG.boss.arenaZ;
    const dist = Math.hypot(dx, dz);

    if (dist <= GAME_CONFIG.boss.triggerRadius) {
      return this.triggerFromRitual(currentGameplayCam);
    }

    return false;
  }

  /**
   * Immediately begins Vorgrath's awakening cutscene upon completing the Altar ritual.
   */
  triggerFromRitual(currentGameplayCam?: CutsceneCameraPose): boolean {
    if (this.hasTriggeredOnce || this.bossDefeated || this.stage !== 'idle') {
      return false;
    }
    if (currentGameplayCam) {
      this.savedGameplayCamera = {
        position: { ...currentGameplayCam.position },
        lookAt: { ...currentGameplayCam.lookAt },
        fov: currentGameplayCam.fov,
      };
    }
    this.hasTriggeredOnce = true;
    this.stage = 'forest_silence';
    this.stageElapsed = 0;
    this.slamFiredThisRun = false;
    this.roarFiredThisRun = false;
    this.channelFiredThisRun = false;
    this.barricadeSlamFiredThisRun = false;
    this.barricadeLandedThisRun = false;
    this.forestBowFiredThisRun = false;
    this.titleBeat2Fired = false;
    this.titleBeat3Fired = false;
    return true;
  }

  /**
   * Forces cutscene completion into combat_active (useful if boss is already awakened on respawn).
   */
  resumeCombatWithoutReplay(): void {
    if (this.bossDefeated) return;
    this.hasTriggeredOnce = true;
    this.barricadeLandedThisRun = true;
    this.stage = 'combat_active';
    this.stageElapsed = 0;
  }

  markBossDefeated(): void {
    this.bossDefeated = true;
    this.stage = 'combat_active';
  }

  /**
   * Resets boss state on player death/respawn:
   * - If boss was already revealed (`hasTriggeredOnce`), keeps encounter non-duplicated unless `replayCutscene = true`.
   */
  resetForRespawn(replayCutscene = false): void {
    this.bossDefeated = false;
    this.slamFiredThisRun = false;
    this.roarFiredThisRun = false;
    this.channelFiredThisRun = false;
    this.barricadeSlamFiredThisRun = false;
    this.forestBowFiredThisRun = false;
    this.titleBeat2Fired = false;
    this.titleBeat3Fired = false;
    this.stageElapsed = 0;
    if (replayCutscene) {
      this.hasTriggeredOnce = false;
      this.barricadeLandedThisRun = false;
      this.stage = 'idle';
    } else if (this.hasTriggeredOnce) {
      this.barricadeLandedThisRun = true;
      this.stage = 'combat_active';
    } else {
      this.barricadeLandedThisRun = false;
      this.stage = 'idle';
    }
  }

  /**
   * Advances cutscene state machine using raw (real-time) delta seconds.
   */
  update(rawDt: number): {
    frame: CutsceneFrameState;
    events: {
      enteredStage: CutsceneStage | null;
      forestBowCue: boolean;
      roarStarted: boolean;
      channelStarted: boolean;
      barricadeSlam: boolean;
      barricadeLanded: boolean;
      slamImpact: boolean;
      titleBeat2: boolean;
      titleBeat3: boolean;
      combatStarted: boolean;
    };
  } {
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    let enteredStage: CutsceneStage | null = null;
    let forestBowCue = false;
    let roarStarted = false;
    let channelStarted = false;
    let barricadeSlam = false;
    let barricadeLanded = false;
    let slamImpact = false;
    let titleBeat2 = false;
    let titleBeat3 = false;
    let combatStarted = false;

    if (this.stage !== 'idle' && this.stage !== 'combat_active') {
      const duration = STAGE_DURATIONS[this.stage];
      this.stageElapsed += dt;

      if (this.stage === 'forest_trees_bow' && !this.forestBowFiredThisRun && this.stageElapsed >= 0.18) {
        this.forestBowFiredThisRun = true;
        forestBowCue = true;
      }

      if (this.stage === 'full_awakening' && !this.roarFiredThisRun && this.stageElapsed >= 1.05) {
        this.roarFiredThisRun = true;
        roarStarted = true;
      }

      if (this.stage === 'arena_closure') {
        if (!this.channelFiredThisRun && this.stageElapsed >= 0.12) {
          this.channelFiredThisRun = true;
          channelStarted = true;
        }
        if (!this.barricadeSlamFiredThisRun && this.stageElapsed >= 1.08) {
          this.barricadeSlamFiredThisRun = true;
          barricadeSlam = true;
        }
        if (!this.barricadeLandedThisRun && this.stageElapsed >= 2.75) {
          this.barricadeLandedThisRun = true;
          barricadeLanded = true;
        }
      }

      if (this.stage === 'cinematic_slam' && !this.slamFiredThisRun && this.stageElapsed >= 0.92) {
        this.slamFiredThisRun = true;
        slamImpact = true;
      }

      if (this.stage === 'title_card') {
        const titleP = this.stageElapsed / duration;
        if (!this.titleBeat2Fired && titleP >= 0.24) {
          this.titleBeat2Fired = true;
          titleBeat2 = true;
        }
        if (!this.titleBeat3Fired && titleP >= 0.48) {
          this.titleBeat3Fired = true;
          titleBeat3 = true;
        }
      }

      if (this.stageElapsed >= duration) {
        this.stageElapsed -= duration;
        const nextIdx = CUTSCENE_STAGE_ORDER.indexOf(this.stage) + 1;
        this.stage = CUTSCENE_STAGE_ORDER[nextIdx] ?? 'combat_active';
        enteredStage = this.stage;
        if (this.stage === 'combat_active') {
          this.stageElapsed = 0;
          combatStarted = true;
        }
      }
    }

    return {
      frame: this.getFrameState(),
      events: {
        enteredStage,
        forestBowCue,
        roarStarted,
        channelStarted,
        barricadeSlam,
        barricadeLanded,
        slamImpact,
        titleBeat2,
        titleBeat3,
        combatStarted,
      },
    };
  }

  getFrameState(): CutsceneFrameState {
    const p =
      this.stage === 'idle' || this.stage === 'combat_active'
        ? 1
        : clampNumber(this.stageElapsed / STAGE_DURATIONS[this.stage], 0, 1);

    const isPlayingCutscene =
      this.stage !== 'idle' && this.stage !== 'combat_active';

    // 1. Time scale (slow motion starts at exact slam impact ~0.92s into cinematic_slam and holds during title_card)
    let timeScale = 1.0;
    if (this.stage === 'cinematic_slam') {
      timeScale = this.stageElapsed >= 0.92 ? 0.14 : 1.0;
    } else if (this.stage === 'title_card') {
      timeScale = p < 0.82 ? 0.14 : lerpNumber(0.14, 0.65, (p - 0.82) / 0.18);
    } else if (this.stage === 'return_to_player') {
      timeScale = lerpNumber(0.65, 1.0, smoothstep(0, 0.75, p));
    }

    // 2. Ambient forest silence
    let ambientGain = 1.0;
    if (this.stage === 'forest_silence') {
      ambientGain = 1.0 - smoothstep(0.15, 0.95, p);
    } else if (isPlayingCutscene || this.stage === 'combat_active') {
      ambientGain = 0.08;
    }

    // 3. Giant buried vs emerged
    const giantBuried =
      this.stage === 'idle' ||
      this.stage === 'forest_silence' ||
      this.stage === 'forest_trees_bow' ||
      this.stage === 'sapling_awakens';

    let emergenceProgress = 0;
    if (this.stage === 'ground_rupture') {
      emergenceProgress = smoothstep(0.38, 1.0, p) * 0.18;
    } else if (this.stage === 'giant_reveal') {
      emergenceProgress = lerpNumber(0.18, 1.0, smoothstep(0.05, 0.95, p));
    } else if (!giantBuried) {
      emergenceProgress = 1.0;
    }

    // 4. Disguised colossal tree awakening sub-stages (normal tree -> bark splits -> fissures/eyes -> arms -> continuous morph)
    let saplingAwakenProgress = 0;
    let saplingBarkOpen = 0;
    let saplingEyesGlow = 0;
    let saplingArmGrow = 0;
    let saplingLunge = 0;

    if (this.stage === 'sapling_awakens') {
      saplingAwakenProgress = smoothstep(0, 0.94, p);
      saplingBarkOpen = smoothstep(0.08, 0.36, p);
      saplingEyesGlow = smoothstep(0.24, 0.50, p);
      saplingArmGrow = smoothstep(0.36, 0.72, p);
      saplingLunge = smoothstep(0.68, 0.96, p);
    } else if (!giantBuried || this.stage === 'combat_active') {
      saplingAwakenProgress = 1.0;
      saplingBarkOpen = 1.0;
      saplingEyesGlow = 1.0;
      saplingArmGrow = 1.0;
      saplingLunge = 1.0;
    }

    // 5. Ground rupture
    let ruptureProgress = 0;
    if (this.stage === 'sapling_awakens') {
      ruptureProgress = smoothstep(0.58, 1.0, p) * 0.25;
    } else if (this.stage === 'ground_rupture') {
      ruptureProgress = lerpNumber(0.25, 1.0, smoothstep(0, 0.85, p));
    } else if (
      this.stage !== 'idle' &&
      this.stage !== 'forest_silence' &&
      this.stage !== 'forest_trees_bow'
    ) {
      ruptureProgress = 1.0;
    }

    // 5b. Phase 2 surrounding trees bowing asymmetrically inward toward Vorgrath
    let forestBowProgress = 0;
    if (this.stage === 'forest_trees_bow') {
      forestBowProgress = smoothstep(0.08, 0.92, p);
    } else if (
      this.stage === 'sapling_awakens' ||
      this.stage === 'ground_rupture' ||
      this.stage === 'giant_reveal' ||
      this.stage === 'full_awakening'
    ) {
      forestBowProgress = 1.0 - smoothstep(0.2, 0.95, this.stage === 'full_awakening' ? p : 0);
    }

    // 6. Arena closure (Stage C: Vorgrath raises arms, slams ground, perimeter trees uproot & crash across exits)
    let arenaClosureProgress = 0;
    let barricadeChannel = 0;
    let barricadeFallProgress = 0;
    const barricadeLanded = this.barricadeLandedThisRun && !this.bossDefeated;

    if (this.stage === 'arena_closure') {
      arenaClosureProgress = p;
      barricadeChannel = p;
      barricadeFallProgress = smoothstep(0.32, 0.82, p);
    } else if (
      this.stage === 'cinematic_slam' ||
      this.stage === 'title_card' ||
      this.stage === 'return_to_player' ||
      this.stage === 'combat_active'
    ) {
      arenaClosureProgress = 1.0;
      barricadeFallProgress = this.bossDefeated ? 0 : 1.0;
    }

    // 7. Camera shake & rumble
    let cameraShake = 0;
    let rumbleIntensity = 0;
    if (this.stage === 'forest_silence') {
      cameraShake = smoothstep(0.55, 1.0, p) * 0.06;
      rumbleIntensity = smoothstep(0.5, 1.0, p) * 0.14;
    } else if (this.stage === 'forest_trees_bow') {
      cameraShake = 0.07 + 0.06 * Math.sin(p * Math.PI);
      rumbleIntensity = 0.22;
    } else if (this.stage === 'sapling_awakens') {
      cameraShake = smoothstep(0.65, 1.0, p) * 0.16;
      rumbleIntensity = smoothstep(0.45, 1.0, p) * 0.35;
    } else if (this.stage === 'ground_rupture') {
      cameraShake = 0.35 + 0.35 * Math.sin(p * Math.PI);
      rumbleIntensity = 0.85;
    } else if (this.stage === 'giant_reveal') {
      cameraShake = 0.22;
      rumbleIntensity = 0.7;
    } else if (this.stage === 'full_awakening' && this.stageElapsed >= 1.05) {
      cameraShake = 0.42 * (1 - clampNumber((this.stageElapsed - 1.05) / 1.75, 0, 1));
      rumbleIntensity = 0.55;
    } else if (this.stage === 'arena_closure') {
      if (this.stageElapsed >= 1.05 && this.stageElapsed < 1.65) {
        cameraShake = 0.62 * (1 - (this.stageElapsed - 1.05) / 0.6);
      } else if (this.stageElapsed >= 2.65) {
        cameraShake = 0.72 * (1 - clampNumber((this.stageElapsed - 2.65) / 0.65, 0, 1));
      }
      rumbleIntensity = 0.78;
    } else if (this.stage === 'cinematic_slam' && this.stageElapsed >= 0.92) {
      cameraShake = 0.95;
      rumbleIntensity = 0.9;
    } else if (this.stage === 'title_card') {
      cameraShake = 0.28 * (1 - p);
      rumbleIntensity = 0.25 * (1 - p);
    }

    // 8. Eye glow & roar
    let eyeGlow = 0;
    let roarIntensity = 0;
    let vegetationReaction = 0;
    if (this.stage === 'full_awakening') {
      eyeGlow = smoothstep(0.05, 0.45, p);
      roarIntensity =
        this.stageElapsed >= 1.05
          ? Math.sin(clampNumber((this.stageElapsed - 1.05) / 1.75, 0, 1) * Math.PI)
          : 0;
      vegetationReaction = roarIntensity;
    } else if (
      this.stage === 'arena_closure' ||
      this.stage === 'cinematic_slam' ||
      this.stage === 'title_card' ||
      this.stage === 'return_to_player' ||
      this.stage === 'combat_active'
    ) {
      eyeGlow = 1.0;
      if (this.stage === 'arena_closure' && this.stageElapsed >= 1.08) {
        vegetationReaction = 0.65 * Math.sin(clampNumber((this.stageElapsed - 1.08) / 1.6, 0, 1) * Math.PI);
      }
    }

    // 9. Slam windup
    let slamWindup = 0;
    if (this.stage === 'cinematic_slam') {
      slamWindup = p;
    } else if (this.stage === 'title_card') {
      slamWindup = 1.0;
    }

    // 10. Letterbox
    let letterboxAmount = 0;
    if (this.stage === 'forest_silence') {
      letterboxAmount = smoothstep(0, 0.6, p);
    } else if (this.stage === 'return_to_player') {
      letterboxAmount = 1.0 - smoothstep(0.2, 1.0, p);
    } else if (isPlayingCutscene) {
      letterboxAmount = 1.0;
    }

    return {
      stage: this.stage,
      stageProgress: p,
      isPlayingCutscene,
      controlsLocked: isPlayingCutscene,
      timeScale,
      cameraShake,
      ambientGain,
      rumbleIntensity,
      giantBuried,
      emergenceProgress,
      saplingAwakenProgress,
      saplingBarkOpen,
      saplingEyesGlow,
      saplingArmGrow,
      saplingLunge,
      ruptureProgress,
      eyeGlow,
      roarIntensity,
      vegetationReaction,
      forestBowProgress,
      arenaClosureProgress,
      barricadeChannel,
      barricadeFallProgress,
      barricadeLanded,
      slamWindup,
      slamImpactTriggered:
        this.slamFiredThisRun && (this.stage === 'cinematic_slam' || this.stage === 'title_card'),
      titleCardVisible: this.stage === 'title_card',
      titleCardProgress: this.stage === 'title_card' ? p : 0,
      bossHudVisible: this.stage === 'combat_active' && !this.bossDefeated,
      letterboxAmount,
    };
  }

  /**
   * Computes choreographed multi-shot cutscene camera position, lookAt, and FOV.
   * Ensures smooth interpolation with zero sudden snapping and zero ground clipping.
   */
  computeCutsceneCamera(
    playerPos: Vec3,
    arenaGroundY: number,
  ): CutsceneCameraPose {
    const ax = GAME_CONFIG.boss.arenaX;
    const az = GAME_CONFIG.boss.arenaZ;
    const p =
      this.stage === 'idle' || this.stage === 'combat_active'
        ? 1
        : clampNumber(this.stageElapsed / STAGE_DURATIONS[this.stage], 0, 1);

    const s = smoothstep(0, 1, p);

    switch (this.stage) {
      case 'forest_silence': {
        // Phase 1: Glide toward the towering disguised ancient tree in dead hush
        const pos = {
          x: lerpNumber(this.savedGameplayCamera.position.x, ax + 4.4, s),
          y: lerpNumber(this.savedGameplayCamera.position.y, arenaGroundY + 2.8, s),
          z: lerpNumber(this.savedGameplayCamera.position.z, az + 14.5, s),
        };
        const look = {
          x: lerpNumber(this.savedGameplayCamera.lookAt.x, ax, s),
          y: lerpNumber(this.savedGameplayCamera.lookAt.y, arenaGroundY + 3.2, s),
          z: lerpNumber(this.savedGameplayCamera.lookAt.z, az, s),
        };
        return { position: pos, lookAt: look, fov: lerpNumber(54, 52, s) };
      }

      case 'forest_trees_bow': {
        // Phase 2: Pull wide & slightly high to frame surrounding clearing trees bowing asymmetrically toward center
        return {
          position: {
            x: lerpNumber(ax + 4.4, ax - 7.8, s),
            y: lerpNumber(arenaGroundY + 2.8, arenaGroundY + 4.6, s),
            z: lerpNumber(az + 14.5, az + 17.8, s),
          },
          lookAt: {
            x: ax,
            y: lerpNumber(arenaGroundY + 3.2, arenaGroundY + 3.6, s),
            z: az,
          },
          fov: lerpNumber(52, 62, s),
        };
      }

      case 'sapling_awakens': {
        // Phase 3a: Push into the colossal disguised tree as bark splits, sap glows, and roots break soil
        return {
          position: {
            x: lerpNumber(ax - 7.8, ax + 2.4, s),
            y: lerpNumber(arenaGroundY + 4.6, arenaGroundY + 2.6, s),
            z: lerpNumber(az + 17.8, az + 8.6, s),
          },
          lookAt: {
            x: ax,
            y: lerpNumber(arenaGroundY + 3.6, arenaGroundY + 2.9, s),
            z: az,
          },
          fov: lerpNumber(62, 46, s),
        };
      }

      case 'ground_rupture': {
        // Drop low & whip back slightly as roots burst out around the sapling
        return {
          position: {
            x: lerpNumber(ax + 1.65, ax - 4.4, s),
            y: lerpNumber(arenaGroundY + 1.48, arenaGroundY + 1.35, s),
            z: lerpNumber(az + 5.0, az + 9.8, s),
          },
          lookAt: {
            x: ax,
            y: lerpNumber(arenaGroundY + 1.32, arenaGroundY + 1.05, s),
            z: az,
          },
          fov: lerpNumber(41, 52, s),
        };
      }

      case 'giant_reveal': {
        if (p < 0.28) {
          const t = smoothstep(0, 0.28, p);
          return {
            position: {
              x: lerpNumber(ax - 4.4, ax - 6.8, t),
              y: lerpNumber(arenaGroundY + 1.35, arenaGroundY + 1.85, t),
              z: lerpNumber(az + 9.8, az + 12.2, t),
            },
            lookAt: {
              x: lerpNumber(ax, ax - 1.4, t),
              y: lerpNumber(arenaGroundY + 1.05, arenaGroundY + 2.8, t),
              z: az,
            },
            fov: lerpNumber(52, 58, t),
          };
        }
        if (p < 0.62) {
          const t = smoothstep(0.28, 0.62, p);
          return {
            position: {
              x: lerpNumber(ax - 6.8, ax + 6.4, t),
              y: lerpNumber(arenaGroundY + 1.85, arenaGroundY + 2.45, t),
              z: lerpNumber(az + 12.2, az + 14.5, t),
            },
            lookAt: {
              x: ax,
              y: lerpNumber(arenaGroundY + 2.8, arenaGroundY + 4.5, t),
              z: az,
            },
            fov: lerpNumber(58, 60, t),
          };
        }
        if (p < 0.84) {
          const t = smoothstep(0.62, 0.84, p);
          return {
            position: {
              x: lerpNumber(ax + 6.4, ax + 2.5, t),
              y: lerpNumber(arenaGroundY + 2.45, arenaGroundY + 1.45, t),
              z: lerpNumber(az + 14.5, az + 9.2, t),
            },
            lookAt: {
              x: ax,
              y: lerpNumber(arenaGroundY + 4.5, arenaGroundY + 6.9, t),
              z: az,
            },
            fov: lerpNumber(60, 50, t),
          };
        }
        const t = smoothstep(0.84, 1.0, p);
        return {
          position: {
            x: lerpNumber(ax + 2.5, playerPos.x - 2.4, t),
            y: lerpNumber(arenaGroundY + 1.45, playerPos.y + 1.85, t),
            z: lerpNumber(az + 9.2, playerPos.z + 3.6, t),
          },
          lookAt: {
            x: ax,
            y: lerpNumber(arenaGroundY + 6.9, arenaGroundY + 5.2, t),
            z: az,
          },
          fov: lerpNumber(50, 56, t),
        };
      }

      case 'full_awakening': {
        // Phase 5: Dramatic scale-reveal zoom-out highlighting Vorgrath's height beside monoliths & bowed trees
        return {
          position: {
            x: lerpNumber(playerPos.x - 2.4, ax - 5.6, s),
            y: lerpNumber(playerPos.y + 1.85, arenaGroundY + 2.35, s),
            z: lerpNumber(playerPos.z + 3.6, az + 17.5, s),
          },
          lookAt: {
            x: ax,
            y: lerpNumber(arenaGroundY + 5.2, arenaGroundY + 6.4, s),
            z: az,
          },
          fov: lerpNumber(56, 62, s),
        };
      }

      case 'arena_closure': {
        // 0..0.38: Vorgrath raises both arms & slams ground
        if (p < 0.38) {
          const t = smoothstep(0, 0.38, p);
          return {
            position: {
              x: lerpNumber(ax - 3.4, ax - 5.2, t),
              y: lerpNumber(arenaGroundY + 1.75, arenaGroundY + 2.7, t),
              z: lerpNumber(az + 12.8, az + 13.8, t),
            },
            lookAt: {
              x: ax,
              y: lerpNumber(arenaGroundY + 5.9, arenaGroundY + 3.6, t),
              z: az,
            },
            fov: lerpNumber(58, 62, t),
          };
        }
        // 0.38..0.82: Whip-pan to show the south exit perimeter trees uprooting and crashing down across the exit
        if (p < 0.82) {
          const t = smoothstep(0.38, 0.82, p);
          return {
            position: {
              x: lerpNumber(ax - 5.2, ax + 7.6, t),
              y: lerpNumber(arenaGroundY + 2.7, arenaGroundY + 4.8, t),
              z: lerpNumber(az + 13.8, az + 8.6, t),
            },
            lookAt: {
              x: ax,
              y: lerpNumber(arenaGroundY + 3.6, arenaGroundY + 1.8, t),
              z: lerpNumber(az, az + 15.2, t),
            },
            fov: lerpNumber(62, 66, t),
          };
        }
        // 0.82..1.00: Swing back to face Vorgrath preparing his final cinematic slam
        const t = smoothstep(0.82, 1.0, p);
        return {
          position: {
            x: lerpNumber(ax + 7.6, ax - 3.2, t),
            y: lerpNumber(arenaGroundY + 4.8, arenaGroundY + 1.85, t),
            z: lerpNumber(az + 8.6, az + 12.8, t),
          },
          lookAt: {
            x: ax,
            y: lerpNumber(arenaGroundY + 1.8, arenaGroundY + 5.6, t),
            z: lerpNumber(az + 15.2, az, t),
          },
          fov: lerpNumber(66, 56, t),
        };
      }

      case 'cinematic_slam': {
        if (p < 0.55) {
          const t = smoothstep(0, 0.55, p);
          return {
            position: {
              x: lerpNumber(ax - 3.2, ax + 5.4, t),
              y: lerpNumber(arenaGroundY + 1.85, arenaGroundY + 3.4, t),
              z: lerpNumber(az + 12.8, az + 11.2, t),
            },
            lookAt: {
              x: lerpNumber(ax, ax + 1.8, t),
              y: lerpNumber(arenaGroundY + 5.6, arenaGroundY + 5.4, t),
              z: az + 1.2,
            },
            fov: 54,
          };
        }
        const t = smoothstep(0.55, 0.85, p);
        return {
          position: {
            x: lerpNumber(ax + 5.4, ax + 4.8, t),
            y: lerpNumber(arenaGroundY + 3.4, arenaGroundY + 1.3, t),
            z: lerpNumber(az + 11.2, az + 12.4, t),
          },
          lookAt: {
            x: lerpNumber(ax + 1.8, ax + 1.6, t),
            y: lerpNumber(arenaGroundY + 5.4, arenaGroundY + 3.7, t),
            z: az + 2.4,
          },
          fov: lerpNumber(54, 62, t),
        };
      }

      case 'title_card': {
        return {
          position: {
            x: ax + 4.8 - s * 0.6,
            y: arenaGroundY + 1.3 + s * 0.25,
            z: az + 12.4 + s * 0.8,
          },
          lookAt: {
            x: ax + 1.6,
            y: arenaGroundY + 3.7 + s * 0.3,
            z: az + 2.4,
          },
          fov: 62 - s * 4,
        };
      }

      case 'return_to_player': {
        return {
          position: {
            x: lerpNumber(ax + 4.2, this.savedGameplayCamera.position.x, s),
            y: lerpNumber(arenaGroundY + 1.55, this.savedGameplayCamera.position.y, s),
            z: lerpNumber(az + 13.2, this.savedGameplayCamera.position.z, s),
          },
          lookAt: {
            x: lerpNumber(ax + 1.6, this.savedGameplayCamera.lookAt.x, s),
            y: lerpNumber(arenaGroundY + 4.0, this.savedGameplayCamera.lookAt.y, s),
            z: lerpNumber(az + 2.4, this.savedGameplayCamera.lookAt.z, s),
          },
          fov: lerpNumber(58, this.savedGameplayCamera.fov, s),
        };
      }

      default:
        return this.savedGameplayCamera;
    }
  }
}

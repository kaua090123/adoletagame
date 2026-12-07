import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GAME_CONFIG } from '../game/config';
import {
  VorgrathCutsceneController,
  type CutsceneStage,
} from '../game/cutscene/VorgrathCutscene';
import {
  BIOME_SHOWCASE_ANCHORS,
  PostVictoryCutsceneController,
  type PostVictoryStage,
} from '../game/cutscene/PostVictoryCutscene';
import {
  IDLE_TRIGGER_SECONDS,
  PlayerIdleInteractionController,
  classifyCameraSituation,
} from '../game/player/PlayerIdleInteraction';
import { BiomeShowcaseVistas } from '../game/world/BiomeShowcaseVistas';
import { PlayerCombatState } from '../game/combat/CombatSystem';
import { RitualSystem } from '../game/combat/RitualSystem';
import { StoneGuardianRenderer } from '../game/entities/StoneGuardianRenderer';
import { VorgrathModel } from '../game/entities/VorgrathModel';
import { WarriorModel } from '../game/entities/WarriorModel';
import { ALL_BOSS_ATTACKS, VorgrathAIController } from '../game/boss/VorgrathAI';
import { DarkFantasyWorld } from '../game/world/DarkFantasyWorld';
import {
  computeCameraAimYaw,
  dampAngle,
  pointHitsObstacle,
  resolveCircleObstacles,
  terrainHeightAt,
} from '../game/math';
import { InputState } from '../game/input/InputManager';
import type { ProceduralTextureSet } from '../game/engine/TextureFactory';

function createMockTextures(): ProceduralTextureSet {
  const tex = () => new THREE.CanvasTexture({} as HTMLCanvasElement);
  return {
    stoneAlbedo: tex(),
    stoneBump: tex(),
    earthAlbedo: tex(),
    earthBump: tex(),
    ironBump: tex(),
    barkAlbedo: tex(),
    barkBump: tex(),
    particleSoft: tex(),
    contactShadow: tex(),
    dispose: () => {},
  };
}

describe('ECLIPSE — Vorgrath Cutscene Trigger, Normal Pre-Cutscene Tree & Arena Closure', () => {
  it('only triggers inside the forest clearing radius and never duplicates', () => {
    const ctrl = new VorgrathCutsceneController();
    expect(ctrl.currentStage).toBe('idle');

    // Far away at Cinzavale spawn plaza (0, 118) -> should NOT trigger
    expect(ctrl.tryTrigger(0, 118)).toBe(false);
    expect(ctrl.currentStage).toBe('idle');

    // Just outside triggerRadius (z = -110, dist = 24 > 17) -> should NOT trigger
    expect(ctrl.tryTrigger(0, -110)).toBe(false);
    expect(ctrl.currentStage).toBe('idle');

    // Inside clearing entrance (z = -120, dist = 14 <= 17) -> triggers Cena 1!
    const savedCam = {
      position: { x: 0, y: 3.1, z: -114.2 },
      lookAt: { x: 0, y: 1.9, z: -120 },
      fov: 54,
    };
    expect(ctrl.tryTrigger(0, -120, savedCam)).toBe(true);
    expect(ctrl.currentStage).toBe('forest_silence');
    expect(ctrl.triggered).toBe(true);

    // Calling tryTrigger again never restarts or duplicates
    expect(ctrl.tryTrigger(0, -128)).toBe(false);
  });

  it('keeps the small clearing tree 100% normal pre-cutscene, transforms it in Cena 2, and tethers it to Vorgrath', () => {
    const vorgrath = new VorgrathModel(createMockTextures());

    // Pre-cutscene: small tree is mounted on torsoPivot, sits flush at y=0, and has NO eyes or arms visible
    expect(vorgrath.saplingAnchor.parent).toBe(vorgrath.torsoPivot);
    expect(vorgrath.giantBodyPivot.position.y).toBeLessThan(-8);
    expect(vorgrath.saplingEyesGroup.visible).toBe(false);
    expect(vorgrath.saplingLeftArmPivot.visible).toBe(false);
    expect(vorgrath.saplingRightArmPivot.visible).toBe(false);

    const saplingAtGround =
      vorgrath.giantBodyPivot.position.y +
      vorgrath.pelvisPivot.position.y +
      vorgrath.torsoPivot.position.y +
      vorgrath.saplingAnchor.position.y;
    expect(saplingAtGround).toBeCloseTo(0, 3);

    for (const child of vorgrath.torsoPivot.children) {
      if (child !== vorgrath.saplingAnchor) {
        expect(child.visible).toBe(false);
      } else {
        expect(child.visible).toBe(true);
      }
    }

    // Cena 2 ('sapling_awakens'): bark splits, red eyes ignite, branch-arms grow, giant remains buried
    const ctrl = new VorgrathCutsceneController();
    ctrl.tryTrigger(0, -120);
    let sawSaplingTransform = false;
    for (let i = 0; i < 200; i++) {
      const { frame } = ctrl.update(0.04);
      vorgrath.applyCutsceneFrame(frame, i * 0.04, 0.04);
      if (frame.stage === 'sapling_awakens' && frame.stageProgress > 0.8) {
        expect(frame.giantBuried).toBe(true);
        expect(vorgrath.saplingEyesGroup.visible).toBe(true);
        expect(vorgrath.saplingLeftArmPivot.visible).toBe(true);
        expect(vorgrath.saplingRightArmPivot.visible).toBe(true);
        expect(vorgrath.saplingTrunkPivot.position.z).toBeGreaterThan(0.1);
        sawSaplingTransform = true;
        break;
      }
    }
    expect(sawSaplingTransform).toBe(true);

    // Combat emergence via VorgrathAIController: giant rises to y=0 and keeps sapling tethered on torsoPivot shoulder
    const ai = new VorgrathAIController();
    ai.reset(false);
    ai.activateCombat();
    vorgrath.syncFromAI(ai, 0, 1.0, 0.016);
    expect(vorgrath.giantBodyPivot.position.y).toBeCloseTo(0, 5);
    expect(vorgrath.saplingAnchor.parent).toBe(vorgrath.torsoPivot);
    expect(vorgrath.saplingAnchor.position.y).toBeCloseTo(2.58, 2);

    for (const child of vorgrath.torsoPivot.children) {
      expect(child.visible).toBe(true);
    }
    vorgrath.dispose();
  });

  it('executes all cutscene stages including arena_closure, slow-motion title card, and restores camera', () => {
    const ctrl = new VorgrathCutsceneController();
    const savedCam = {
      position: { x: 0.4, y: 3.4, z: -114.5 },
      lookAt: { x: 0, y: 2.1, z: -120.0 },
      fov: 54,
    };
    ctrl.tryTrigger(0, -120.0, savedCam);

    const visitedStages: CutsceneStage[] = [ctrl.currentStage];
    let roarEvents = 0;
    let channelEvents = 0;
    let barricadeSlamEvents = 0;
    let barricadeLandedEvents = 0;
    let slamEvents = 0;
    let titleBeat2Events = 0;
    let titleBeat3Events = 0;
    let combatEvents = 0;
    let sawSilenceDrop = false;
    let sawBuriedDuringSapling = false;
    let sawSlowMoTitleCard = false;
    let sawVegetationReaction = false;

    for (let step = 0; step < 900; step++) {
      const { frame, events } = ctrl.update(0.04);
      if (events.enteredStage && visitedStages[visitedStages.length - 1] !== events.enteredStage) {
        visitedStages.push(events.enteredStage);
      }
      if (events.roarStarted) roarEvents++;
      if (events.channelStarted) channelEvents++;
      if (events.barricadeSlam) barricadeSlamEvents++;
      if (events.barricadeLanded) barricadeLandedEvents++;
      if (events.slamImpact) slamEvents++;
      if (events.titleBeat2) titleBeat2Events++;
      if (events.titleBeat3) titleBeat3Events++;
      if (events.combatStarted) combatEvents++;

      if (frame.stage === 'forest_silence' && frame.ambientGain < 0.25) {
        sawSilenceDrop = true;
      }
      if (frame.stage === 'sapling_awakens') {
        expect(frame.giantBuried).toBe(true);
        sawBuriedDuringSapling = true;
      }
      if (frame.stage === 'full_awakening' && frame.vegetationReaction > 0.5) {
        sawVegetationReaction = true;
      }
      if (frame.stage === 'title_card') {
        expect(frame.titleCardVisible).toBe(true);
        if (frame.timeScale < 0.2) {
          sawSlowMoTitleCard = true;
        }
      } else {
        expect(frame.titleCardVisible).toBe(false);
      }

      if (frame.stage === 'combat_active') {
        expect(frame.timeScale).toBeCloseTo(1.0, 5);
        expect(frame.controlsLocked).toBe(false);
        expect(frame.bossHudVisible).toBe(true);
        expect(frame.barricadeLanded).toBe(true);
        expect(frame.letterboxAmount).toBe(0);
        break;
      }
    }

    expect(visitedStages).toEqual([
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
    ]);
    expect(roarEvents).toBe(1);
    expect(channelEvents).toBe(1);
    expect(barricadeSlamEvents).toBe(1);
    expect(barricadeLandedEvents).toBe(1);
    expect(slamEvents).toBe(1);
    expect(titleBeat2Events).toBe(1);
    expect(titleBeat3Events).toBe(1);
    expect(combatEvents).toBe(1);
    expect(sawSilenceDrop).toBe(true);
    expect(sawBuriedDuringSapling).toBe(true);
    expect(sawVegetationReaction).toBe(true);
    expect(sawSlowMoTitleCard).toBe(true);

    // Returned camera matches preserved gameplay camera pose
    const restoredCam = ctrl.computeCutsceneCamera({ x: 0, y: 0.6, z: -120 }, 0.6);
    expect(restoredCam.position.x).toBeCloseTo(savedCam.position.x, 4);
    expect(restoredCam.position.y).toBeCloseTo(savedCam.position.y, 4);
    expect(restoredCam.position.z).toBeCloseTo(savedCam.position.z, 4);
    expect(restoredCam.fov).toBe(savedCam.fov);
  });

  it('physically closes clearing exits with fallen tree obstacles during fight and reopens upon defeat', () => {
    const world = new DarkFantasyWorld(createMockTextures());

    // Before barricade lands: south corridor around (0, -113.6) is passable
    world.updateBarricades(0, false, false);
    const beforeCount = world.getActiveObstacles().length;
    const passSouthBefore = resolveCircleObstacles(0, -113.6, 0.45, world.getActiveObstacles());
    expect(passSouthBefore.z).toBeCloseTo(-113.6, 3);

    // After barricade lands: 12 barricade box obstacles physically block south, north & flank exits
    world.updateBarricades(1, true, false);
    expect(world.getActiveObstacles().length).toBe(beforeCount + world.barricadeObstacles.length);
    const blockedSouth = resolveCircleObstacles(0, -113.6, 0.45, world.getActiveObstacles());
    expect(blockedSouth.z).not.toBeCloseTo(-113.6, 1);

    // After boss defeat: barricades open again
    world.updateBarricades(1, true, true);
    expect(world.getActiveObstacles().length).toBe(beforeCount);
    world.dispose();
  });

  it('prevents cutscene duplication on death/respawn unless explicit full reset is requested', () => {
    const ctrl = new VorgrathCutsceneController();
    ctrl.tryTrigger(0, -120);
    expect(ctrl.triggered).toBe(true);

    // Respawn after death during boss encounter -> jump directly to combat_active
    ctrl.resetForRespawn(false);
    expect(ctrl.currentStage).toBe('combat_active');
    expect(ctrl.tryTrigger(0, -120)).toBe(false);

    // Explicit full reset -> allows fresh playthrough
    ctrl.resetForRespawn(true);
    expect(ctrl.currentStage).toBe('idle');
    expect(ctrl.triggered).toBe(false);
  });
});

describe('ECLIPSE — Vorgrath AI 3 Phases, 11 Attacks & Fair Dodge Windows', () => {
  it('transitions cleanly through Phase 1, Phase 2 (<=65% HP), and Phase 3 (<=30% HP)', () => {
    const ai = new VorgrathAIController();
    ai.reset(false);
    ai.activateCombat();
    expect(ai.phase).toBe(1);
    expect(ai.phaseLabel).toBe('FASE I — DESPERTAR');

    const p2Dmg = ai.maxHp * 0.36;
    const res2 = ai.applyDamage(p2Dmg);
    expect(res2.phaseTriggered).toBe(2);
    expect(ai.phase).toBe(2);
    expect(ai.state).toBe('phase_shift');
    expect(ai.phaseLabel).toBe('FASE II — FÚRIA DAS RAÍZES');

    const p3Dmg = ai.maxHp * 0.36;
    const res3 = ai.applyDamage(p3Dmg);
    expect(res3.phaseTriggered).toBe(3);
    expect(ai.phase).toBe(3);
    expect(ai.phaseLabel).toBe('FASE III — O INVENCÍVEL');
  });

  it('supports all 11 distinct attacks without throwing and locks sweep direction against tracking', () => {
    const ai = new VorgrathAIController();
    ai.reset(false);
    ai.activateCombat();
    // Advance to Phase 3 so every attack works
    ai.applyDamage(ai.maxHp * 0.72);
    ai.activateCombat();

    for (const atk of ALL_BOSS_ATTACKS) {
      ai.forceAttack(atk, 0, -128);
      expect(ai.state).toBe('telegraph');
      expect(ai.currentAttack).toBe(atk);

      let sawExecute = false;
      for (let i = 0; i < 90; i++) {
        const ev = ai.update(0.05, 0, -128, []);
        if (ev.attackExecuted === atk) sawExecute = true;
      }
      expect(sawExecute).toBe(true);
    }

    // Specifically verify colossal_sweep does NOT track player behind Vorgrath during execute
    ai.x = 0;
    ai.z = -134;
    ai.forceAttack('colossal_sweep', 0, -129); // Facing south (+Z)
    for (let i = 0; i < 40; i++) {
      ai.update(0.05, 0, -129, []);
      if (ai.state === 'execute') break;
    }
    expect(ai.state).toBe('execute');
    // Player runs behind Vorgrath (north at z = -138) -> sweep must miss!
    const behindHit = ai.checkPlayerHits(0, -138, 0.45, false);
    expect(behindHit).toBeNull();
  });
});

describe('ECLIPSE — Warrior Sword-In-Hand Rules, 3-Hit Combo & Dodge I-Frames', () => {
  it('draws sword from back scabbard on first attack, chains 3-hit combo, holds sword in threat range, and sheaths after calm delay', () => {
    const combat = new PlayerCombatState();
    expect(combat.weaponStance).toBe('sheathed');
    expect(combat.swordInHand).toBe(false);

    // First attack triggers smooth draw first
    const first = combat.tryStartAttack('light');
    expect(first.started).toBe(true);
    expect(first.drewSword).toBe(true);
    expect(combat.actionState).toBe('drawing');

    // Finish draw -> automatically enters attack_light_1 with sword in hand
    combat.update(GAME_CONFIG.player.drawDuration + 0.02, false, false, true);
    expect(combat.actionState).toBe('attack_light_1');
    expect(combat.weaponStance).toBe('combat_ready');
    expect(combat.swordInHand).toBe(true);

    // Queue 2nd combo step mid-swing
    combat.update(0.18, false, false, true);
    expect(combat.tryStartAttack('light').started).toBe(true);
    combat.update(0.2, false, false, true);
    expect(combat.actionState).toBe('attack_light_2');

    // Queue 3rd finisher combo step mid-swing
    combat.update(0.18, false, false, true);
    expect(combat.tryStartAttack('light').started).toBe(true);
    combat.update(0.2, false, false, true);
    expect(combat.actionState).toBe('attack_light_3');

    // Finish finisher & recovery
    combat.update(0.6, false, false, true);
    combat.update(0.4, false, false, true);
    expect(combat.actionState).toBe('idle');

    // While boss is in threat range, sword MUST stay in hand even after long pause
    for (let i = 0; i < 12; i++) {
      combat.update(0.5, false, false, true);
    }
    expect(combat.weaponStance).toBe('combat_ready');
    expect(combat.swordInHand).toBe(true);

    // Once boss is no longer threatening, sword smoothly sheaths after weaponSheathDelay
    let sawSheathing = false;
    for (let i = 0; i < 20; i++) {
      const ev = combat.update(0.35, false, false, false);
      if (ev.startedSheathing || combat.actionState === 'sheathing') sawSheathing = true;
    }
    expect(sawSheathing).toBe(true);
    expect(combat.weaponStance).toBe('sheathed');
    expect(combat.swordInHand).toBe(false);
  });

  it('grants invulnerability frames during dodge window and drains stamina', () => {
    const combat = new PlayerCombatState();
    const initialStam = combat.stamina;

    expect(combat.tryStartDodge(0, -1)).toBe(true);
    expect(combat.stamina).toBeLessThan(initialStam);
    expect(combat.actionState).toBe('dodging');

    // Advance into active i-frame window
    combat.update(0.1, false, false, false);
    expect(combat.isInvulnerable).toBe(true);
    const dodgedHit = combat.receiveDamage(40);
    expect(dodgedHit.applied).toBe(false);
    expect(combat.hp).toBe(GAME_CONFIG.player.maxHp);

    // Advance past dodge + recovery -> vulnerability returns
    combat.update(0.42, false, false, false);
    combat.update(0.3, false, false, false);
    expect(combat.isInvulnerable).toBe(false);
    const realHit = combat.receiveDamage(35);
    expect(realHit.applied).toBe(true);
    expect(combat.hp).toBe(GAME_CONFIG.player.maxHp - 35);
  });

  it('registers melee sword hit inside facing cone and active swing window', () => {
    const combat = new PlayerCombatState();
    // Draw sword then start swing 1
    combat.tryStartAttack('light');
    combat.update(GAME_CONFIG.player.drawDuration + 0.01, false, false, true);
    expect(combat.actionState).toBe('attack_light_1');

    // Windup phase (too early to hit)
    combat.update(0.04, false, false, true);
    expect(combat.consumeActiveAttackHit(0, -130, Math.PI, 0, -134, 2.25).hit).toBe(false);

    // Active strike phase facing north (-Z => yaw = Math.PI) toward boss at (0, -134)
    combat.update(0.12, false, false, true);
    const hit = combat.consumeActiveAttackHit(0, -130.2, Math.PI, 0, -134, 2.25);
    expect(hit.hit).toBe(true);
    expect(hit.damage).toBe(GAME_CONFIG.player.lightAttackDamage);

    // Same swing cannot double-hit
    expect(combat.consumeActiveAttackHit(0, -130.2, Math.PI, 0, -134, 2.25).hit).toBe(false);
  });

  it('uses reduced sword damages (19/28/39), 115 max stamina, and blocks exhausted actions', () => {
    expect(GAME_CONFIG.player.lightAttackDamage).toBe(19);
    expect(GAME_CONFIG.player.comboFinisherDamage).toBe(28);
    expect(GAME_CONFIG.player.heavyAttackDamage).toBe(39);
    expect(GAME_CONFIG.player.maxStamina).toBe(115);

    const combat = new PlayerCombatState();
    expect(combat.stamina).toBe(115);

    // Exhaust stamina via repeated dodges (cost 26 each -> 4 dodges leave 11 stamina)
    for (let i = 0; i < 4; i++) {
      expect(combat.tryStartDodge(0, -1)).toBe(true);
      combat.update(GAME_CONFIG.player.dodgeDuration + 0.02, false, false, false);
      combat.update(0.25, false, false, false);
    }
    expect(combat.stamina).toBeLessThan(GAME_CONFIG.player.dodgeStaminaCost);
    expect(combat.tryStartDodge(0, -1)).toBe(false);
    expect(combat.tryStartAttack('heavy').started).toBe(false);
  });

  it('executes natural grounded jump without double jump or midair dodge/attack', () => {
    const combat = new PlayerCombatState();
    expect(combat.jumpState).toBe('grounded');
    expect(combat.tryStartJump()).toBe(true);
    expect(combat.jumpState).toBe('takeoff');
    expect(combat.actionState).toBe('jump_takeoff');

    // Second jump blocked during takeoff and airborne
    expect(combat.tryStartJump()).toBe(false);
    const launchEv = combat.update(GAME_CONFIG.player.jumpTakeoffDuration + 0.01, false, false, false);
    expect(launchEv.jumpLaunched).toBe(true);
    expect(combat.jumpState).toBe('airborne');
    expect(combat.tryStartJump()).toBe(false);
    expect(combat.tryStartDodge(0, -1)).toBe(false);
    expect(combat.tryStartAttack('light').started).toBe(false);

    // Land -> landing recovery -> grounded
    combat.notifyLanded();
    expect(combat.jumpState).toBe('landing');
    combat.update(GAME_CONFIG.player.jumpLandingDuration + 0.01, false, false, false);
    expect(combat.jumpState).toBe('grounded');
    expect(combat.tryStartJump()).toBe(true);
  });

  it('drives pelvis-centered dodge roll and natural jump poses without adding fake vertical rig offset', () => {
    const warrior = new WarriorModel(createMockTextures());
    const combat = new PlayerCombatState();

    combat.tryStartDodge(0, -1);
    for (let i = 0; i < 10; i++) {
      combat.update(0.025, false, false, false);
      warrior.update(10, 0.025, i * 0.025, combat.getSnapshot(), 0);
    }
    // Roll rotates around pelvis center-of-mass (pelvisPivot), keeping bodyRig upright (no feet-pivot floor clipping)
    expect(warrior.pelvisPivot.rotation.x).toBeGreaterThan(1.5);
    expect(Math.abs(warrior.bodyRig.rotation.x)).toBeLessThan(0.05);

    // Transition to grounded idle cleanly without backward unwind
    combat.update(0.35, false, false, false);
    combat.update(0.3, false, false, false);
    for (let i = 0; i < 20; i++) {
      warrior.update(0, 0.02, 1 + i * 0.02, combat.getSnapshot(), 0);
    }
    expect(Math.abs(warrior.pelvisPivot.rotation.x)).toBeLessThan(0.3);

    // Jump ascent poses bend knees & lift arms without injecting positive air lift into bodyRig.position.y
    combat.tryStartJump();
    combat.update(GAME_CONFIG.player.jumpTakeoffDuration + 0.01, false, false, false);
    combat.verticalVelocity = 4.2;
    for (let i = 0; i < 12; i++) {
      warrior.update(4.0, 0.016, 2.0 + i * 0.016, combat.getSnapshot(), 0);
    }
    expect(warrior.bodyRig.position.y).toBeCloseTo(0, 2);
    expect(warrior.leftKneePivot.rotation.x).toBeGreaterThan(0.25);

    warrior.dispose();
  });

  it('keeps the forest clearing around (0, -134) flat for clean emergence and combat', () => {
    const centerH = terrainHeightAt(0, -134);
    const rimH = terrainHeightAt(5, -134);
    expect(Math.abs(centerH - rimH)).toBeLessThan(0.2);
  });
});

describe('ECLIPSE — Boulder Throw, Unique Boss Animations, Guardians, Sanctum & Post-Victory Cutscene', () => {
  it('executes boulder_throw extraction, ballistic flight, single-hit impact, obstacle collision, and pool reuse across all phases', () => {
    const ai = new VorgrathAIController();
    ai.reset(false);
    ai.activateCombat();
    ai.x = 0;
    ai.z = -134;

    // Force boulder_throw in Phase 1 with player moving laterally
    ai.forceAttack('boulder_throw', 0, -122);
    let sawExtract = false;
    let sawThrow = false;
    let impactInfo: { x: number; y: number; z: number } | null = null;
    let lockedTargetX = 0;
    let lockedTargetZ = 0;
    let lockedVx = 0;
    let lockedVz = 0;

    for (let i = 0; i < 120; i++) {
      // Simulate player running right (+X) before throw, then abruptly dodging north (-Z) AFTER throw
      const px = i < 40 ? i * 0.1 : 6.5;
      const pz = i < 40 ? -122 : -130;
      const ev = ai.update(0.05, px, pz, []);
      if (ev.boulderExtracted) sawExtract = true;
      if (ev.boulderThrown) {
        sawThrow = true;
        lockedTargetX = ai.boulder.targetX;
        lockedTargetZ = ai.boulder.targetZ;
        lockedVx = ai.boulder.vx;
        lockedVz = ai.boulder.vz;
      }
      if (ai.boulder.stage === 'airborne') {
        // Must NOT home toward player after launch
        expect(ai.boulder.targetX).toBeCloseTo(lockedTargetX, 5);
        expect(ai.boulder.targetZ).toBeCloseTo(lockedTargetZ, 5);
        expect(ai.boulder.vx).toBeCloseTo(lockedVx, 5);
        expect(ai.boulder.vz).toBeCloseTo(lockedVz, 5);
      }
      if (ev.boulderImpacted) {
        impactInfo = ev.boulderImpacted;
        break;
      }
    }

    expect(sawExtract).toBe(true);
    expect(sawThrow).toBe(true);
    expect(impactInfo).not.toBeNull();

    // Single-hit AoE check at impact site (never double-hits)
    const firstHit = ai.checkPlayerHits(impactInfo!.x, impactInfo!.z, 0.45, false);
    expect(firstHit).not.toBeNull();
    expect(firstHit!.sourceAttack).toBe('boulder_throw');
    const secondHit = ai.checkPlayerHits(impactInfo!.x, impactInfo!.z, 0.45, false);
    expect(secondHit).toBeNull();

    // Verify obstacle collision interrupts flight early
    ai.activateCombat();
    ai.forceAttack('boulder_throw', 0, -122);
    const blockingStone = [
      { kind: 'circle' as const, id: 'test-pillar', x: 0, z: -128.5, radius: 1.4 },
    ];
    let hitObstacleImpact = false;
    for (let i = 0; i < 120; i++) {
      const ev = ai.update(0.05, 0, -122, blockingStone);
      if (ev.boulderImpacted) {
        hitObstacleImpact = ev.boulderImpacted.z < -125.5;
        break;
      }
    }
    expect(hitObstacleImpact).toBe(true);

    // Advance to Phase 3 and verify the exact same pooled boulder object is reused cleanly
    const boulderRef = ai.boulder;
    ai.applyDamage(ai.maxHp * 0.72);
    ai.activateCombat();
    ai.forceAttack('boulder_throw', 4, -123);
    expect(ai.boulder).toBe(boulderRef);
    expect(ai.boulder.stage).toBe('extracting');
  });

  it('produces distinct limb poses for all 11 Vorgrath attacks and keeps defeated Vorgrath grounded in clearing', () => {
    const vorgrath = new VorgrathModel(createMockTextures());
    const ai = new VorgrathAIController();
    ai.reset(false);
    ai.activateCombat();
    ai.applyDamage(ai.maxHp * 0.72); // Phase 3 unlocks all 11 attacks
    ai.activateCombat();

    const signatures = new Set<string>();
    for (const atk of ALL_BOSS_ATTACKS) {
      ai.forceAttack(atk, 0, -126);
      // Sample mid-execute pose
      for (let i = 0; i < 40; i++) {
        ai.update(0.045, 0, -126, []);
        if (ai.state === 'execute') {
          vorgrath.syncFromAI(ai, 0, 3.0 + i * 0.045, 0.045);
          if (ai.executeProgress >= 0.42) break;
        }
      }
      const sig = [
        vorgrath.pelvisPivot.position.y,
        vorgrath.torsoPivot.rotation.x,
        vorgrath.torsoPivot.rotation.y,
        vorgrath.torsoPivot.rotation.z,
        vorgrath.headPivot.rotation.x,
        vorgrath.jawPivot.rotation.x,
        vorgrath.leftShoulderPivot.rotation.x,
        vorgrath.leftShoulderPivot.rotation.z,
        vorgrath.rightShoulderPivot.rotation.x,
        vorgrath.rightShoulderPivot.rotation.z,
        vorgrath.leftLegPivot.rotation.x,
        vorgrath.rightLegPivot.rotation.x,
      ]
        .map((n) => Math.round(n * 100) / 100)
        .join('|');
      signatures.add(sig);
    }
    expect(signatures.size).toBe(ALL_BOSS_ATTACKS.length);

    // Defeated boss collapses onto clearing floor and remains visible (never sinks below -1.0)
    const killRes = ai.applyDamage(ai.maxHp);
    expect(killRes.killed).toBe(true);
    expect(ai.state).toBe('defeated');
    for (let i = 0; i < 45; i++) {
      ai.update(0.05, 0, -126, []);
      vorgrath.syncFromAI(ai, 0, 10 + i * 0.05, 0.05);
    }
    expect(vorgrath.root.visible).toBe(true);
    expect(vorgrath.giantBodyPivot.position.y).toBeGreaterThan(-0.85);
    expect(vorgrath.torsoPivot.rotation.x).toBeGreaterThan(1.0);
    vorgrath.dispose();
  });

  it('resets Warrior pose cleanly on respawn and runs sculpted Ruin Guardians patrol mode', () => {
    const warrior = new WarriorModel(createMockTextures());
    const combat = new PlayerCombatState();
    combat.receiveDamage(200, true);
    expect(combat.actionState).toBe('dead');
    for (let i = 0; i < 30; i++) {
      warrior.update(0, 0.05, i * 0.05, combat.getSnapshot(), 0);
    }
    expect(Math.abs(warrior.bodyRig.rotation.x)).toBeGreaterThan(0.9);
    expect(warrior.bodyRig.position.y).toBeLessThan(-0.5);

    combat.reset();
    warrior.resetPose();
    expect(warrior.bodyRig.rotation.x).toBeCloseTo(0, 4);
    expect(warrior.bodyRig.position.y).toBeCloseTo(0, 4);
    expect(warrior.torsoPivot.rotation.x).toBeCloseTo(0, 4);
    warrior.dispose();

    const ritual = new RitualSystem();
    ritual.enableRuinPatrolMode();
    expect(ritual.patrolOnlyMode).toBe(true);
    expect(ritual.ritualCompleted).toBe(true);
    expect(ritual.sentinels.length).toBe(2);

    const renderer = new StoneGuardianRenderer(createMockTextures());
    renderer.sync(ritual, 1.0, 0, 0.016);
    expect(renderer.altarGroup.visible).toBe(false);
    renderer.dispose();
  });

  it('updates Sanctum state before vs after Vorgrath defeat and executes Post-Vorgrath Ending Cutscene & Demo Ending Screen', () => {
    const world = new DarkFantasyWorld(createMockTextures());
    const preInfo = world.getSanctumInteractionInfo(0, -180.5, false);
    expect(preInfo.inRange).toBe(true);
    expect(preInfo.statusLabel).toContain('SELADO');

    world.updateSanctumState(true, 1.5);
    const postInfo = world.getSanctumInteractionInfo(0, -180.5, true);
    expect(postInfo.inRange).toBe(true);
    expect(postInfo.statusLabel).toContain('DESPERTADO');
    expect(postInfo.body).toContain('não definidas');
    world.dispose();

    const postCut = new PostVictoryCutsceneController();
    const vistas = new BiomeShowcaseVistas(createMockTextures());
    const vorgrath = new VorgrathModel(createMockTextures());
    const savedCam = {
      position: { x: 0, y: 3.4, z: -123 },
      lookAt: { x: 0, y: 1.8, z: -131 },
      fov: 54,
    };
    expect(
      postCut.start(savedCam, { x: 0, y: 0.6, z: -134 }, { x: 0, y: 0.6, z: -127 }),
    ).toBe(true);

    const visited: PostVictoryStage[] = [postCut.currentStage];
    const emergedSouls: number[] = [];
    const biomeCues: string[] = [];
    let sawAbyssClimax = false;
    let sawCutToBlack = false;
    let sawEndingScreen = false;
    let sawFourDistinctSouls = false;
    let fadeAtBlackoutEnd = 1;

    for (let i = 0; i < 900; i++) {
      const { frame, events } = postCut.update(0.05);
      vistas.sync(frame, i * 0.05, 0.05);
      vorgrath.applyPostVictoryCrackGlow(frame.vorgrathCrackGlow);

      if (events.enteredStage && visited[visited.length - 1] !== events.enteredStage) {
        visited.push(events.enteredStage);
      }
      if (events.soulEmergedIndex !== null) {
        emergedSouls.push(events.soulEmergedIndex);
      }
      if (events.biomeCue !== null) {
        biomeCues.push(events.biomeCue);
      }
      if (events.abyssClimax) sawAbyssClimax = true;
      if (events.cutToBlack) sawCutToBlack = true;
      if (events.enteredEndingScreen) sawEndingScreen = true;

      if (frame.stage === 'soul_birth' && frame.souls.every((s) => s.visible)) {
        const distinctColors = new Set(frame.souls.map((s) => s.colorHex));
        if (distinctColors.size === 4) {
          sawFourDistinctSouls = true;
        }
      }
      if (frame.stage === 'vorgrath_fall' || frame.stage === 'soul_birth') {
        const cam = postCut.computeCamera();
        const minH = terrainHeightAt(cam.position.x, cam.position.z);
        expect(cam.position.y).toBeGreaterThanOrEqual(minH + 0.8);
      }
      if (frame.stage === 'blackout_silence') {
        expect(frame.blackoutOpacity).toBe(1);
        fadeAtBlackoutEnd = frame.audioMasterFade;
      }
      if (frame.isEndingScreen) {
        break;
      }
    }

    expect(visited).toEqual([
      'vorgrath_fall',
      'post_battle_silence',
      'soul_birth',
      'biome_volcanic',
      'biome_frozen',
      'biome_swamp',
      'biome_abyss',
      'city_reaction',
      'last_revelation',
      'blackout_silence',
      'ending_screen',
    ]);
    expect(emergedSouls).toEqual([0, 1, 2, 3]);
    expect(biomeCues).toEqual(['volcanic', 'frozen', 'swamp', 'abyss']);
    expect(BIOME_SHOWCASE_ANCHORS.length).toBe(4);
    expect(sawFourDistinctSouls).toBe(true);
    expect(sawAbyssClimax).toBe(true);
    expect(sawCutToBlack).toBe(true);
    expect(sawEndingScreen).toBe(true);
    expect(fadeAtBlackoutEnd).toBeLessThan(0.05);

    // Ending screen text reveal order: ECLIPSE -> DEMO CONCLUÍDA -> narratives -> journey -> "OBRIGADO POR JOGAR!" LAST
    let prevOrder = true;
    for (let i = 0; i < 180; i++) {
      const { frame } = postCut.update(0.05);
      const r = frame.endingReveal;
      if (r.thankYouOpacity > 0.05) {
        if (r.titleOpacity < 0.99 || r.demoTagOpacity < 0.99 || r.narrative1Opacity < 0.99 || r.narrative2Opacity < 0.99 || r.journeyLineOpacity < 0.99) {
          prevOrder = false;
        }
      }
    }
    expect(prevOrder).toBe(true);
    const finalFrame = postCut.getFrameState();
    expect(finalFrame.endingReveal.thankYouOpacity).toBeCloseTo(1, 3);
    expect(finalFrame.endingReveal.actionsOpacity).toBeCloseTo(1, 3);

    // Continue Exploring unlocks controls and exits cleanly; Replay restarts cleanly
    expect(postCut.finishToExplore()).toBe(true);
    expect(postCut.currentStage).toBe('completed');
    expect(postCut.getFrameState().controlsLocked).toBe(false);

    postCut.reset();
    expect(postCut.start(savedCam, { x: 0, y: 0.6, z: -134 }, { x: 0, y: 0.6, z: -127 })).toBe(true);
    expect(postCut.currentStage).toBe('vorgrath_fall');

    vistas.dispose();
    vorgrath.dispose();
  });

  it('triggers Secret Player Idle Interaction after 20s only when safe and handles Situations A, B, C with real physics', () => {
    const ctrl = new PlayerIdleInteractionController();
    const combat = new PlayerCombatState();
    const warrior = new WarriorModel(createMockTextures());

    const safeCtx = {
      screenState: 'playing' as const,
      introCutscenePlaying: false,
      postVictoryCutscenePlaying: false,
      sanctumDialogOpen: false,
      bossCombatActive: false,
      nearEnemyDanger: false,
      combat: combat.getSnapshot(),
      hasPlayerInput: false,
    };

    // 1. Timer resets on input / danger / menus and triggers at 20s when eligible
    for (let i = 0; i < 300; i++) {
      ctrl.update(0.05, safeCtx, { x: 0, y: 0.5, z: 10, yaw: Math.PI }, { x: 0, y: 2.3, z: 14 }, []);
    }
    expect(ctrl.idleSeconds).toBeCloseTo(15, 1);
    expect(ctrl.isActive).toBe(false);

    // Input resets timer cleanly
    ctrl.update(0.05, { ...safeCtx, hasPlayerInput: true }, { x: 0, y: 0.5, z: 10, yaw: Math.PI }, { x: 0, y: 2.3, z: 14 }, []);
    expect(ctrl.idleSeconds).toBe(0);

    // Suppressed in boss combat / menu / cutscene / dead
    ctrl.update(0.05, { ...safeCtx, bossCombatActive: true }, { x: 0, y: 0.5, z: 10, yaw: Math.PI }, { x: 0, y: 2.3, z: 14 }, []);
    expect(ctrl.idleSeconds).toBe(0);

    // Full 20s idle triggers interaction once
    let startedSit: string | null = null;
    for (let i = 0; i < 420; i++) {
      const res = ctrl.update(
        0.05,
        safeCtx,
        { x: 0, y: terrainHeightAt(0, 10), z: 10, yaw: Math.PI },
        { x: 0, y: terrainHeightAt(0, 10) + 1.9, z: 14.2 },
        [],
      );
      if (res.events.startedSituation) startedSit = res.events.startedSituation;
    }
    expect(startedSit).toBe('within_reach');
    expect(ctrl.isActive).toBe(true);

    // 2. Situation A (within_reach): inspect lens -> wave -> punch camera -> smooth return
    expect(
      classifyCameraSituation({ x: 0, y: 0.5, z: 10 }, { x: 0, y: 2.4, z: 14.2 }),
    ).toBe('within_reach');
    let px = 0;
    let py = terrainHeightAt(0, 10);
    let pz = 10;
    let pyaw = Math.PI;
    let sawWave = false;
    let sawBonk = false;
    let sawFinish = false;
    for (let i = 0; i < 240; i++) {
      const res = ctrl.update(
        0.05,
        safeCtx,
        { x: px, y: py, z: pz, yaw: pyaw },
        { x: 0, y: terrainHeightAt(0, 10) + 1.9, z: 14.2 },
        [],
      );
      px = res.nextX;
      py = res.nextY;
      pz = res.nextZ;
      pyaw = res.nextYaw;
      warrior.update(res.horizontalSpeed, 0.05, i * 0.05, combat.getSnapshot(), res.turnRate, res.pose);
      if (res.events.waveStarted) sawWave = true;
      if (res.events.cameraBonked) sawBonk = true;
      if (res.events.finished) {
        sawFinish = true;
        break;
      }
    }
    expect(sawWave).toBe(true);
    expect(sawBonk).toBe(true);
    expect(sawFinish).toBe(true);
    expect(ctrl.isActive).toBe(false);
    // Does not replay immediately on next tick; waits for another full 20s period
    const nextTick = ctrl.update(0.05, safeCtx, { x: px, y: py, z: pz, yaw: pyaw }, { x: 0, y: 2.4, z: 14.2 }, []);
    expect(nextTick.events.startedSituation).toBeNull();
    expect(ctrl.idleSeconds).toBeLessThan(IDLE_TRIGGER_SECONDS);

    // 3. Situation B (jump_reachable): single physics jump & clean landing without teleporting
    const groundB = terrainHeightAt(0, 10);
    expect(
      classifyCameraSituation({ x: 0, y: groundB, z: 10 }, { x: 0, y: groundB + 3.25, z: 15.0 }),
    ).toBe('jump_reachable');
    ctrl.forceStart({ x: 0, y: groundB, z: 10 }, { x: 0, y: groundB + 3.25, z: 15.0 }, []);
    px = 0;
    py = groundB;
    pz = 10;
    pyaw = Math.PI;
    let maxJumpY = py;
    let jumpLaunched = false;
    let jumpLanded = false;
    for (let i = 0; i < 200; i++) {
      const res = ctrl.update(
        0.04,
        safeCtx,
        { x: px, y: py, z: pz, yaw: pyaw },
        { x: 0, y: groundB + 3.25, z: 15.0 },
        [],
      );
      px = res.nextX;
      py = res.nextY;
      pz = res.nextZ;
      pyaw = res.nextYaw;
      if (py > maxJumpY) maxJumpY = py;
      if (res.events.jumpLaunched) jumpLaunched = true;
      if (res.events.jumpLanded) {
        jumpLanded = true;
        break;
      }
    }
    expect(jumpLaunched).toBe(true);
    expect(jumpLanded).toBe(true);
    expect(maxJumpY).toBeGreaterThan(groundB + 0.75);
    expect(py).toBeCloseTo(terrainHeightAt(px, pz), 3);

    // 4. Situation C (too_high_pebble): pick up 3D pebble & ballistic throw (no mid-flight homing)
    expect(
      classifyCameraSituation({ x: 0, y: groundB, z: 10 }, { x: 0, y: groundB + 5.6, z: 16.5 }),
    ).toBe('too_high_pebble');
    ctrl.forceStart({ x: 0, y: groundB, z: 10 }, { x: 0, y: groundB + 5.6, z: 16.5 }, []);
    px = 0;
    py = groundB;
    pz = 10;
    pyaw = Math.PI;
    let picked = false;
    let thrown = false;
    let sawBallisticDrop = false;
    let prevAirY = -999;
    let hitWhenCamMovedAway = false;
    let finishedPebble = false;
    for (let i = 0; i < 280; i++) {
      // Move camera far away AFTER throw so a non-homing pebble must miss!
      const camPos = thrown
        ? { x: 18, y: groundB + 8.5, z: 24 }
        : { x: 0, y: groundB + 5.6, z: 16.5 };
      const res = ctrl.update(0.05, safeCtx, { x: px, y: py, z: pz, yaw: pyaw }, camPos, []);
      px = res.nextX;
      py = res.nextY;
      pz = res.nextZ;
      pyaw = res.nextYaw;
      warrior.update(res.horizontalSpeed, 0.05, i * 0.05, combat.getSnapshot(), res.turnRate, res.pose);
      if (res.events.pebblePickedUp) picked = true;
      if (res.events.pebbleThrown) thrown = true;
      if (res.pose.pebbleMode === 'airborne') {
        if (prevAirY > -900 && res.pose.pebblePos.y < prevAirY) {
          sawBallisticDrop = true;
        }
        prevAirY = res.pose.pebblePos.y;
      }
      if (res.events.cameraBonked && thrown) hitWhenCamMovedAway = true;
      if (res.events.finished) {
        finishedPebble = true;
        break;
      }
    }
    expect(picked).toBe(true);
    expect(thrown).toBe(true);
    expect(sawBallisticDrop).toBe(true);
    expect(hitWhenCamMovedAway).toBe(false);
    expect(finishedPebble).toBe(true);
    expect(ctrl.pebbleState.mode).toBe('hidden');
    expect(warrior.worldPebbleMesh.visible).toBe(false);
    expect(warrior.handPebbleMesh.visible).toBe(false);
    expect(combat.hp).toBe(combat.maxHp);

    warrior.dispose();
  });
});

describe('ECLIPSE — Camera-Aligned Combat, Shield Defense & Idle Camera Real Physics', () => {
  it('rotates attacks to camera look direction, syncs heavy hitbox timing, and rejects out-of-angle/out-of-range hits', () => {
    const combat = new PlayerCombatState();
    const ritual = new RitualSystem();
    ritual.enableRuinPatrolMode();

    // Player starts facing South (+Z, yaw = 0), while camera looks West (-X, camYaw = PI/2 -> aimYaw = -PI/2)
    let playerYaw = 0;
    const camYaw = Math.PI / 2;
    const aimYaw = computeCameraAimYaw(camYaw);
    expect(aimYaw).toBeCloseTo(-Math.PI / 2, 5);

    const drawRes = combat.tryStartAttack('heavy', aimYaw);
    expect(drawRes.started).toBe(true);
    expect(combat.targetAimYaw).toBeCloseTo(aimYaw, 5);

    // Smoothly turn during draw + windup as EclipseEngine does
    for (let i = 0; i < 16; i++) {
      combat.update(0.02, false, false, true);
      if (combat.targetAimYaw !== null) {
        playerYaw = dampAngle(playerYaw, combat.targetAimYaw, GAME_CONFIG.player.combatTurnSpeed, 0.02);
      }
    }
    expect(combat.actionState).toBe('attack_heavy');
    expect(playerYaw).toBeCloseTo(aimYaw, 1);

    // Early heavy windup (progress < 0.42): hitbox MUST remain inactive
    expect(combat.getActiveSwingWindow().active).toBe(false);
    expect(combat.consumeActiveAttackHit(0, 0, playerYaw, -2.0, 0, 0.8).hit).toBe(false);

    // Advance into heavy strike window (0.42 <= progress <= 0.78)
    for (let i = 0; i < 8; i++) {
      combat.update(0.03, false, false, true);
    }
    expect(combat.getActiveSwingWindow().active).toBe(true);

    // Enemy behind player (+Z, old facing direction) or far out of range MUST NOT be hit!
    expect(combat.consumeActiveAttackHit(0, 0, playerYaw, 0, 2.2, 0.7).hit).toBe(false);
    expect(combat.consumeActiveAttackHit(0, 0, playerYaw, -5.5, 0, 0.7).hit).toBe(false);

    // Enemy directly in front of camera direction (-X) IS hit for heavy damage once
    const validHit = combat.consumeActiveAttackHit(0, 0, playerYaw, -2.1, 0, 0.8);
    expect(validHit.hit).toBe(true);
    expect(validHit.damage).toBe(GAME_CONFIG.player.heavyAttackDamage);

    // RitualSystem sentinel swing respects frontal cone & blade reach
    ritual.sentinels[0].x = -2.0;
    ritual.sentinels[0].z = 0;
    ritual.sentinels[1].x = 0;
    ritual.sentinels[1].z = 2.0; // behind aimed -X direction
    const hpRearBefore = ritual.sentinels[1].hp;
    const swingRes = ritual.applyPlayerSwing(0, 0, playerYaw, 3.0, 19, 0.34);
    expect(swingRes.hitCount).toBe(1);
    expect(ritual.sentinels[0].hp).toBe(65 - 19);
    expect(ritual.sentinels[1].hp).toBe(hpRearBefore);
  });

  it('rigs 3D shield to left forearm, blocks frontal attacks with stamina drain, guard-breaks on exhaustion, and leaves rear vulnerable', () => {
    const warrior = new WarriorModel(createMockTextures());
    const combat = new PlayerCombatState();
    const input = new InputState();

    // Shield rigged directly onto leftWristPivot
    expect(warrior.shieldGroup.parent).toBe(warrior.leftWristPivot);

    // Hold F key -> sets blocking desired toward camera aim yaw
    input.setKey('KeyF', true);
    expect(input.isBlockingHeld()).toBe(true);
    const camYaw = Math.PI; // Camera looks +Z -> aimYaw = 0 (+Z)
    const aimYaw = computeCameraAimYaw(camYaw);
    expect(combat.setBlockDesired(true, aimYaw)).toBe(true);
    expect(combat.isBlocking).toBe(true);

    warrior.root.rotation.y = aimYaw;
    for (let i = 0; i < 20; i++) {
      combat.update(0.02, false, false, true);
      warrior.update(0, 0.02, i * 0.02, combat.getSnapshot(), 0);
    }
    const shieldWorld = new THREE.Vector3();
    warrior.root.updateMatrixWorld(true);
    warrior.shieldGroup.getWorldPosition(shieldWorld);
    // Facing +Z (aimYaw = 0): raised shield must sit in front of torso (+Z > 0.25)
    expect(shieldWorld.z).toBeGreaterThan(0.25);

    // Frontal hit (origin at z = +3.0) -> blocked! Stamina drains, only minor chip HP damage
    const stamBefore = combat.stamina;
    const hpBefore = combat.hp;
    const frontal = combat.evaluateIncomingHit(28, 0, 3.0, 0, 0, aimYaw, true);
    expect(frontal.blocked).toBe(true);
    expect(frontal.guardBroken).toBe(false);
    expect(combat.stamina).toBeLessThan(stamBefore);
    expect(combat.hp).toBeGreaterThan(hpBefore - 10);
    expect(combat.actionState).toBe('blocking');

    // Rear attack (origin behind at z = -3.0) -> bypasses shield completely for full damage & stagger!
    const hpBeforeRear = combat.hp;
    const rear = combat.evaluateIncomingHit(24, 0, -3.0, 0, 0, aimYaw, true);
    expect(rear.blocked).toBe(false);
    expect(rear.applied).toBe(true);
    expect(combat.hp).toBe(hpBeforeRear - 24);
    expect(combat.actionState).toBe('hurt');

    // Recover & exhaust stamina with heavy frontal hit -> triggers guard break
    combat.update(0.5, false, false, true);
    combat.stamina = 10;
    expect(combat.setBlockDesired(true, aimYaw)).toBe(true);
    const breakRes = combat.evaluateIncomingHit(32, 0, 3.0, 0, 0, aimYaw, true);
    expect(breakRes.blocked).toBe(true);
    expect(breakRes.guardBroken).toBe(true);
    expect(combat.actionState).toBe('hurt');

    // Insufficient stamina cannot raise shield
    combat.update(0.5, false, false, true);
    combat.stamina = 2;
    expect(combat.setBlockDesired(true, aimYaw)).toBe(false);
    warrior.dispose();
  });

  it('anchors camera during secret idle interaction, steers around obstacles, evaluates parabolic jump reach, and walks back to origin', () => {
    const ctrl = new PlayerIdleInteractionController();
    const combat = new PlayerCombatState();
    const warrior = new WarriorModel(createMockTextures());
    const safeCtx = {
      screenState: 'playing' as const,
      introCutscenePlaying: false,
      postVictoryCutscenePlaying: false,
      sanctumDialogOpen: false,
      bossCombatActive: false,
      nearEnemyDanger: false,
      combat: combat.getSnapshot(),
      hasPlayerInput: false,
    };

    const startGroundY = terrainHeightAt(0, 8);
    const anchorCam = { x: 0, y: startGroundY + 1.85, z: 12.6 };
    const obstacleWall = [{ kind: 'circle' as const, id: 'pillar', x: 0, z: 10.3, radius: 0.9 }];

    ctrl.forceStart({ x: 0, y: startGroundY, z: 8, yaw: Math.PI }, anchorCam, obstacleWall, 'within_reach');
    expect(ctrl.shouldAnchorCamera).toBe(true);

    let px = 0;
    let py = startGroundY;
    let pz = 8;
    let pyaw = Math.PI;
    let maxDeviationX = 0;
    let sawReturnToOrigin = false;
    let finished = false;

    for (let i = 0; i < 360; i++) {
      // Simulate a non-anchored caller passing live camera, confirming controller still locks camAnchorPos until return_to_origin
      const res = ctrl.update(
        0.04,
        safeCtx,
        { x: px, y: py, z: pz, yaw: pyaw },
        anchorCam,
        obstacleWall,
      );
      expect(pointHitsObstacle(res.nextX, res.nextZ, GAME_CONFIG.player.collisionRadius - 0.02, obstacleWall)).toBe(false);
      maxDeviationX = Math.max(maxDeviationX, Math.abs(res.nextX));
      px = res.nextX;
      py = res.nextY;
      pz = res.nextZ;
      pyaw = res.nextYaw;
      warrior.update(res.horizontalSpeed, 0.04, i * 0.04, combat.getSnapshot(), res.turnRate, res.pose);

      if (ctrl.currentStage === 'return_to_origin') {
        sawReturnToOrigin = true;
        expect(ctrl.shouldAnchorCamera).toBe(false);
      } else if (ctrl.isActive) {
        expect(ctrl.shouldAnchorCamera).toBe(true);
        expect(ctrl.anchoredCameraPos).toEqual(anchorCam);
      }

      if (res.events.finished) {
        finished = true;
        break;
      }
    }

    // Must have steered laterally around the central pillar and walked back near origin
    expect(maxDeviationX).toBeGreaterThan(0.8);
    expect(sawReturnToOrigin).toBe(true);
    expect(finished).toBe(true);
    expect(Math.hypot(px - 0, pz - 8)).toBeLessThan(0.45);
    expect(ctrl.isActive).toBe(false);

    // Verify normal combat & WarriorModel continue cleanly post-idle
    combat.tryStartAttack('light', 0);
    combat.update(0.05, true, false, false);
    warrior.update(3.5, 0.05, 20, combat.getSnapshot(), 0);
    expect(combat.actionState).toBe('drawing');

    warrior.dispose();
  });
});

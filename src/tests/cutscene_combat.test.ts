import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GAME_CONFIG } from '../game/config';
import {
  VorgrathCutsceneController,
  type CutsceneStage,
} from '../game/cutscene/VorgrathCutscene';
import { PlayerCombatState } from '../game/combat/CombatSystem';
import { VorgrathModel } from '../game/entities/VorgrathModel';
import { ALL_BOSS_ATTACKS, VorgrathAIController } from '../game/boss/VorgrathAI';
import { DarkFantasyWorld } from '../game/world/DarkFantasyWorld';
import { resolveCircleObstacles, terrainHeightAt } from '../game/math';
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

    // Far away at spawn plaza (0, 10) -> should NOT trigger
    expect(ctrl.tryTrigger(0, 10)).toBe(false);
    expect(ctrl.currentStage).toBe('idle');

    // Just outside triggerRadius (z = -10, dist = 16 > 14) -> should NOT trigger
    expect(ctrl.tryTrigger(0, -10)).toBe(false);
    expect(ctrl.currentStage).toBe('idle');

    // Inside clearing entrance (z = -13, dist = 13 <= 14) -> triggers Cena 1!
    const savedCam = {
      position: { x: 0, y: 3.1, z: -7.2 },
      lookAt: { x: 0, y: 1.9, z: -13 },
      fov: 54,
    };
    expect(ctrl.tryTrigger(0, -13, savedCam)).toBe(true);
    expect(ctrl.currentStage).toBe('forest_silence');
    expect(ctrl.triggered).toBe(true);

    // Calling tryTrigger again never restarts or duplicates
    expect(ctrl.tryTrigger(0, -20)).toBe(false);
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
    ctrl.tryTrigger(0, -13);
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
      position: { x: 0.4, y: 3.4, z: -7.5 },
      lookAt: { x: 0, y: 2.1, z: -13.0 },
      fov: 54,
    };
    ctrl.tryTrigger(0, -13.0, savedCam);

    const visitedStages: CutsceneStage[] = [ctrl.currentStage];
    let roarEvents = 0;
    let channelEvents = 0;
    let barricadeSlamEvents = 0;
    let barricadeLandedEvents = 0;
    let slamEvents = 0;
    let combatEvents = 0;
    let sawSilenceDrop = false;
    let sawBuriedDuringSapling = false;
    let sawSlowMoTitleCard = false;
    let sawVegetationReaction = false;

    for (let step = 0; step < 800; step++) {
      const { frame, events } = ctrl.update(0.04);
      if (events.enteredStage && visitedStages[visitedStages.length - 1] !== events.enteredStage) {
        visitedStages.push(events.enteredStage);
      }
      if (events.roarStarted) roarEvents++;
      if (events.channelStarted) channelEvents++;
      if (events.barricadeSlam) barricadeSlamEvents++;
      if (events.barricadeLanded) barricadeLandedEvents++;
      if (events.slamImpact) slamEvents++;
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
    expect(combatEvents).toBe(1);
    expect(sawSilenceDrop).toBe(true);
    expect(sawBuriedDuringSapling).toBe(true);
    expect(sawVegetationReaction).toBe(true);
    expect(sawSlowMoTitleCard).toBe(true);

    // Returned camera matches preserved gameplay camera pose
    const restoredCam = ctrl.computeCutsceneCamera({ x: 0, y: 0.6, z: -13 }, 0.6);
    expect(restoredCam.position.x).toBeCloseTo(savedCam.position.x, 4);
    expect(restoredCam.position.y).toBeCloseTo(savedCam.position.y, 4);
    expect(restoredCam.position.z).toBeCloseTo(savedCam.position.z, 4);
    expect(restoredCam.fov).toBe(savedCam.fov);
  });

  it('physically closes clearing exits with fallen tree obstacles during fight and reopens upon defeat', () => {
    const world = new DarkFantasyWorld(createMockTextures());

    // Before barricade lands: south corridor around (0, -10.8) is passable
    world.updateBarricades(0, false, false);
    const beforeCount = world.getActiveObstacles().length;
    const passSouthBefore = resolveCircleObstacles(0, -10.8, 0.45, world.getActiveObstacles());
    expect(passSouthBefore.z).toBeCloseTo(-10.8, 3);

    // After barricade lands: 6 barricade box obstacles physically block south & north exits
    world.updateBarricades(1, true, false);
    expect(world.getActiveObstacles().length).toBe(beforeCount + 6);
    const blockedSouth = resolveCircleObstacles(0, -10.8, 0.45, world.getActiveObstacles());
    expect(blockedSouth.z).not.toBeCloseTo(-10.8, 1);

    // After boss defeat: barricades open again
    world.updateBarricades(1, true, true);
    expect(world.getActiveObstacles().length).toBe(beforeCount);
    world.dispose();
  });

  it('prevents cutscene duplication on death/respawn unless explicit full reset is requested', () => {
    const ctrl = new VorgrathCutsceneController();
    ctrl.tryTrigger(0, -13);
    expect(ctrl.triggered).toBe(true);

    // Respawn after death during boss encounter -> jump directly to combat_active
    ctrl.resetForRespawn(false);
    expect(ctrl.currentStage).toBe('combat_active');
    expect(ctrl.tryTrigger(0, -13)).toBe(false);

    // Explicit full reset -> allows fresh playthrough
    ctrl.resetForRespawn(true);
    expect(ctrl.currentStage).toBe('idle');
    expect(ctrl.triggered).toBe(false);
  });
});

describe('ECLIPSE — Vorgrath AI 3 Phases, 10 Attacks & Fair Dodge Windows', () => {
  it('transitions cleanly through Phase 1, Phase 2 (<=65% HP), and Phase 3 (<=30% HP)', () => {
    const ai = new VorgrathAIController();
    ai.reset(false);
    ai.activateCombat();
    expect(ai.phase).toBe(1);
    expect(ai.phaseLabel).toContain('FASE I');

    const p2Dmg = ai.maxHp * 0.36;
    const res2 = ai.applyDamage(p2Dmg);
    expect(res2.phaseTriggered).toBe(2);
    expect(ai.phase).toBe(2);
    expect(ai.state).toBe('phase_shift');
    expect(ai.phaseLabel).toContain('FASE II');

    const p3Dmg = ai.maxHp * 0.36;
    const res3 = ai.applyDamage(p3Dmg);
    expect(res3.phaseTriggered).toBe(3);
    expect(ai.phase).toBe(3);
    expect(ai.phaseLabel).toContain('FASE III');
  });

  it('supports all 10 distinct attacks without throwing and locks sweep direction against tracking', () => {
    const ai = new VorgrathAIController();
    ai.reset(false);
    ai.activateCombat();
    // Advance to Phase 3 so every attack works
    ai.applyDamage(ai.maxHp * 0.72);
    ai.activateCombat();

    for (const atk of ALL_BOSS_ATTACKS) {
      ai.forceAttack(atk, 0, -20);
      expect(ai.state).toBe('telegraph');
      expect(ai.currentAttack).toBe(atk);

      let sawExecute = false;
      for (let i = 0; i < 90; i++) {
        const ev = ai.update(0.05, 0, -20, []);
        if (ev.attackExecuted === atk) sawExecute = true;
      }
      expect(sawExecute).toBe(true);
    }

    // Specifically verify colossal_sweep does NOT track player behind Vorgrath during execute
    ai.x = 0;
    ai.z = -26;
    ai.forceAttack('colossal_sweep', 0, -21); // Facing south (+Z)
    for (let i = 0; i < 40; i++) {
      ai.update(0.05, 0, -21, []);
      if (ai.state === 'execute') break;
    }
    expect(ai.state).toBe('execute');
    // Player runs behind Vorgrath (north at z = -30) -> sweep must miss!
    const behindHit = ai.checkPlayerHits(0, -30, 0.45, false);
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
    expect(combat.consumeActiveAttackHit(0, -22, Math.PI, 0, -26, 2.25).hit).toBe(false);

    // Active strike phase facing north (-Z => yaw = Math.PI) toward boss at (0, -26)
    combat.update(0.12, false, false, true);
    const hit = combat.consumeActiveAttackHit(0, -22.2, Math.PI, 0, -26, 2.25);
    expect(hit.hit).toBe(true);
    expect(hit.damage).toBe(GAME_CONFIG.player.lightAttackDamage);

    // Same swing cannot double-hit
    expect(combat.consumeActiveAttackHit(0, -22.2, Math.PI, 0, -26, 2.25).hit).toBe(false);
  });

  it('keeps the forest clearing around (0, -26) flat for clean emergence and combat', () => {
    const centerH = terrainHeightAt(0, -26);
    const rimH = terrainHeightAt(5, -26);
    expect(Math.abs(centerH - rimH)).toBeLessThan(0.2);
  });
});

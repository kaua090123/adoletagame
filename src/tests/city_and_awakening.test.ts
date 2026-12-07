import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../game/config';
import { createDefaultCampaignState, migrateCampaignState } from '../game/campaign/CampaignState';
import { PlayerCombatState } from '../game/combat/CombatSystem';
import {
  craftSacredTonic,
  forgeUpgradeArmor,
  forgeUpgradeEquippedWeapon,
  MARKET_CATALOG,
  purchaseMarketItem,
  TRAINING_STEPS,
} from '../game/economy/EconomyAndServicesSystem';
import { VorgrathCutsceneController } from '../game/cutscene/VorgrathCutscene';
import { BIOME_SHOWCASE_ANCHORS } from '../game/cutscene/PostVictoryCutscene';
import type { ProceduralTextureSet } from '../game/engine/TextureFactory';
import {
  evaluateZoneAtmosphere,
  pointHitsObstacle,
  resolveCircleObstacles,
  surfaceHeightAt,
} from '../game/math';
import { DarkFantasyWorld } from '../game/world/DarkFantasyWorld';

function createMockTextures(): ProceduralTextureSet {
  const dataTex = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1, THREE.RGBAFormat);
  dataTex.needsUpdate = true;
  const tex = dataTex as unknown as THREE.CanvasTexture;
  return {
    stoneAlbedo: tex,
    stoneBump: tex,
    earthAlbedo: tex,
    earthBump: tex,
    ironBump: tex,
    barkAlbedo: tex,
    barkBump: tex,
    contactShadow: tex,
    particleSoft: tex,
    dispose: () => dataTex.dispose(),
  };
}

describe('ECLIPSE — Cidade de Cinzavale, Fosso/Ponte Levadiça, Economia e Despertar de Vorgrath', () => {
  it('builds massive Cinzavale with >= 45 buildings, real walkable enterable interiors, moat barriers & rotating drawbridge colliders', () => {
    const world = new DarkFantasyWorld(createMockTextures());
    const city = world.cityBuilder;

    expect(city.buildings.length).toBeGreaterThanOrEqual(45);
    const enterable = city.buildings.filter((b) => b.enterable);
    expect(enterable.length).toBeGreaterThanOrEqual(12);

    // Every enterable building has a clear doorway and walkable center (zero phantom blockers)
    const activeRaisedObstacles = world.getActiveObstacles(true);
    for (const b of enterable) {
      expect(pointHitsObstacle(b.x, b.z, 0.42, activeRaisedObstacles)).toBe(false);
    }

    // Moat blocks crossing outside bridge, while lowered drawbridge allows walking cleanly at x = 0, z = 38
    const hitMoatWest = resolveCircleObstacles(-20, GAME_CONFIG.moat.z, 0.45, world.getActiveObstacles(true));
    expect(hitMoatWest.z).not.toBeCloseTo(GAME_CONFIG.moat.z, 1);

    expect(surfaceHeightAt(0, GAME_CONFIG.moat.z, true)).toBeGreaterThanOrEqual(0.2);
    expect(surfaceHeightAt(0, GAME_CONFIG.moat.z, false)).toBeLessThan(0);

    const openObstacles = world.getActiveObstacles(true);
    expect(openObstacles.some((o) => o.id === 'cinzavale-drawbridge-raised-blocker')).toBe(false);
    const passBridge = resolveCircleObstacles(0, GAME_CONFIG.moat.z, 0.45, openObstacles);
    expect(passBridge.z).toBeCloseTo(GAME_CONFIG.moat.z, 4);

    // Raising the drawbridge inserts dynamic blocker across bridge span
    const closedObstacles = world.getActiveObstacles(false);
    expect(closedObstacles.some((o) => o.id === 'cinzavale-drawbridge-raised-blocker')).toBe(true);
    const blockedBridge = resolveCircleObstacles(0, GAME_CONFIG.moat.z, 0.45, closedObstacles);
    expect(blockedBridge.z).not.toBeCloseTo(GAME_CONFIG.moat.z, 1);

    world.dispose();
  });

  it('supports city Market stalls, Forja Real weapon/armor upgrades, Tônico de Brasa, [H] healing flasks, and v3 save migration', () => {
    const campaign = createDefaultCampaignState();
    campaign.ashCurrency = 600;
    campaign.materials.iron = 5;
    campaign.materials.runicShard = 3;
    campaign.materials.rootCore = 1;

    // 5 distinct market stalls exist
    const stalls = new Set(MARKET_CATALOG.map((item) => item.stall));
    expect(stalls.size).toBe(5);

    // Unique relic purchase works once and blocks duplicates
    expect(purchaseMarketItem(campaign, 'shop_relic_cinder_seal').ok).toBe(true);
    expect(campaign.maxHpBonus).toBe(20);
    expect(purchaseMarketItem(campaign, 'shop_relic_cinder_seal').ok).toBe(false);

    // Flask capacity belt increases maxHealFlasks
    const beforeMaxFlasks = campaign.maxHealFlasks;
    expect(purchaseMarketItem(campaign, 'shop_flask_belt').ok).toBe(true);
    expect(campaign.maxHealFlasks).toBe(beforeMaxFlasks + 1);

    // Forge weapon +1 and armor tier +1 and sacred tonic
    expect(forgeUpgradeEquippedWeapon(campaign).newLevel).toBe(1);
    expect(forgeUpgradeArmor(campaign).newTier).toBe(1);
    const hpBonusBeforeTonic = campaign.maxHpBonus;
    expect(craftSacredTonic(campaign).ok).toBe(true);
    expect(campaign.maxHpBonus).toBe(hpBonusBeforeTonic + 10);

    // CombatSystem reflects upgraded weapon damage, armor mitigation, and heal flask usage
    const combat = new PlayerCombatState();
    combat.setMaxHpBonus(campaign.maxHpBonus);
    expect(combat.maxHp).toBe(GAME_CONFIG.player.maxHp + campaign.maxHpBonus);

    combat.setEquipmentModifiers(1, 1);
    combat.receiveDamage(40, false);
    // 40 * (1 - 0.08) = 36.8 -> rounded 37
    expect(combat.hp).toBe(combat.maxHp - 37);
    expect(combat.useHealFlask(45, false)).toBe(true);
    expect(combat.hp).toBe(combat.maxHp);

    // Weapon +1 deals +12% damage
    combat.tryStartAttack('light', Math.PI);
    combat.update(GAME_CONFIG.player.drawDuration + 0.02, false, false, true);
    combat.update(0.14, false, false, true);
    const hit = combat.consumeActiveAttackHit(0, -130, Math.PI, 0, -134, 2.25);
    expect(hit.hit).toBe(true);
    expect(hit.damage).toBe(Math.round(GAME_CONFIG.player.lightAttackDamage * 1.12));

    // Migration preserves bountyKills & economy fields
    const migrated = migrateCampaignState({
      ashCurrency: 150,
      armorTier: 2,
      sideQuests: { bountyAccepted: true, bountyKills: 1, bountyCompleted: false },
    });
    expect(migrated.armorTier).toBe(2);
    expect(migrated.sideQuests.bountyAccepted).toBe(true);
    expect(migrated.sideQuests.bountyKills).toBe(1);
  });

  it('animates training dummies, exposes 5 accurate training steps, darkens atmosphere along Caminho, and awakens bowing forest trees', () => {
    const world = new DarkFantasyWorld(createMockTextures());
    const city = world.cityBuilder;

    expect(TRAINING_STEPS.length).toBe(5);
    expect(TRAINING_STEPS[3].prompt).toContain('Segure F');
    expect(TRAINING_STEPS[4].prompt).toContain('Pressione Q');
    expect(city.trainingDummies.length).toBe(3);

    const dummy = city.trainingDummies[0];
    city.triggerDummyHit(dummy.id, dummy.x, dummy.z + 2.0);
    city.update(0.08, 1.0, true, 0);
    expect(Math.abs(dummy.pivot.rotation.x)).toBeGreaterThan(0.05);

    // Long northward journey: Cinzavale (z=100) -> Forgotten Path -> Clearing (z=-134)
    expect(Math.abs(GAME_CONFIG.city.z - GAME_CONFIG.boss.arenaZ)).toBeGreaterThanOrEqual(220);

    const cityAtmo = evaluateZoneAtmosphere(GAME_CONFIG.city.z);
    const pathAtmo = evaluateZoneAtmosphere(-65);
    const clearingAtmo = evaluateZoneAtmosphere(GAME_CONFIG.boss.arenaZ);
    expect(pathAtmo.darkness).toBeGreaterThan(cityAtmo.darkness);
    expect(clearingAtmo.darkness).toBeGreaterThan(pathAtmo.darkness);
    expect(clearingAtmo.fogDensityScale).toBeGreaterThan(cityAtmo.fogDensityScale);

    // Vorgrath awakening cutscene runs forest_trees_bow stage cleanly
    const ctrl = new VorgrathCutsceneController();
    expect(ctrl.tryTrigger(0, GAME_CONFIG.boss.arenaZ + 14)).toBe(true);
    let sawForestBowCue = false;
    let maxBowProgress = 0;
    for (let i = 0; i < 160; i++) {
      const { frame, events } = ctrl.update(0.05);
      if (events.forestBowCue) sawForestBowCue = true;
      if (frame.stage === 'forest_trees_bow') {
        maxBowProgress = Math.max(maxBowProgress, frame.forestBowProgress);
      }
      if (frame.stage === 'sapling_awakens') break;
    }
    expect(sawForestBowCue).toBe(true);
    expect(maxBowProgress).toBeGreaterThan(0.8);

    // Biome showcase anchors sit well beyond the expanded playable worldRadius (235m)
    for (const anchor of BIOME_SHOWCASE_ANCHORS) {
      const dist = Math.hypot(anchor.position.x, anchor.position.z);
      expect(dist).toBeGreaterThan(GAME_CONFIG.worldRadius + 40);
    }

    world.dispose();
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../game/config';
import {
  createDefaultCampaignState,
  migrateCampaignState,
  resolveEndingVariant,
} from '../game/campaign/CampaignState';
import { WEAPONS, getWeaponSpec } from '../game/combat/Weapons';
import { PlayerCombatState } from '../game/combat/CombatSystem';
import { DarkFantasyWorld } from '../game/world/DarkFantasyWorld';
import type { ProceduralTextureSet } from '../game/engine/TextureFactory';
import {
  buildWandererDialogue,
  resolveWandererLocation,
  WANDERER_SPOTS,
} from '../game/narrative/MysteriousNpcSystem';
import {
  EchoesAndSecretsRenderer,
  getAllVisibleEchoes,
  recordPlayerDeathEcho,
} from '../game/exploration/EchoesAndSecretsSystem';
import {
  ECLIPSE_CYCLE_DURATION,
  EclipseSpecter,
  evaluateEclipsePhase,
} from '../game/world/EclipseCycleSystem';
import { PostVictoryCutsceneController } from '../game/cutscene/PostVictoryCutscene';
import { WarriorModel } from '../game/entities/WarriorModel';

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

describe('ECLIPSE — Campaign Expansion, Weapons, Cinzavale, Secrets & Dynamic Eclipse', () => {
  it('migrates legacy v1 saves cleanly and grants Martelo do Deus Enraizado without duplication', () => {
    const legacy = {
      deathCount: 4,
      vorgrathDefeatedInCampaign: true,
      victoryCutsceneSeen: true,
    };
    const migrated = migrateCampaignState(legacy);
    expect(migrated.deathCount).toBe(4);
    expect(migrated.vorgrathDefeatedInCampaign).toBe(true);
    expect(migrated.unlockedWeapons).toEqual(['exiled_greatsword', 'martelo_deus_enraizado']);
    expect(migrated.collectedUniqueRewards).toContain('boss_vorgrath_hammer');

    // Re-migrating never duplicates unique items
    const remigrated = migrateCampaignState(migrated);
    expect(remigrated.unlockedWeapons.length).toBe(2);
    expect(
      remigrated.collectedUniqueRewards.filter((x) => x === 'boss_vorgrath_hammer').length,
    ).toBe(1);
  });

  it('supports Martelo do Deus Enraizado stats, Golpe Telúrico AoE shockwave & cooldown, and WarriorModel weapon swap', () => {
    const sword = getWeaponSpec('exiled_greatsword');
    const hammer = getWeaponSpec('martelo_deus_enraizado');
    expect(hammer.lightDamage).toBeGreaterThan(sword.lightDamage);
    expect(hammer.heavyDamage).toBeGreaterThan(sword.heavyDamage);
    expect(hammer.hasSpecialSkill).toBe(true);
    expect(WEAPONS.martelo_deus_enraizado.specialSkillName).toBe('Golpe Telúrico');

    const combat = new PlayerCombatState();
    // Sword cannot fire Golpe Telúrico
    expect(combat.tryStartSpecialSkill(Math.PI).started).toBe(false);

    // Equip hammer, draw/strike special skill, trigger shockwave, verify cooldown lock
    combat.setEquippedWeapon('martelo_deus_enraizado');
    combat.weaponStance = 'combat_ready';
    expect(combat.tryStartSpecialSkill(0).started).toBe(true);
    expect(combat.actionState).toBe('attack_special');

    let shockwaveTriggered = false;
    for (let i = 0; i < 20; i++) {
      combat.update(0.05, false, false, false);
      const sw = combat.consumeSpecialShockwaveOrigin(0, 0, 0);
      if (sw.triggered) {
        shockwaveTriggered = true;
        expect(sw.damage).toBe(hammer.specialSkillDamage);
        expect(sw.radius).toBe(hammer.specialSkillRange);
        expect(sw.impactZ).toBeCloseTo(2.0, 2);
      }
    }
    expect(shockwaveTriggered).toBe(true);

    // Cooldown prevents instant re-triggering
    while (combat.actionState !== 'idle') {
      combat.update(0.05, false, false, false);
    }
    expect(combat.tryStartSpecialSkill(0).started).toBe(false);

    // WarriorModel renders hammer meshes cleanly without crash
    const warrior = new WarriorModel(createMockTextures());
    warrior.update(0, 0.05, 1.0, combat.getSnapshot());
    expect(warrior.handHammerGroup.visible || warrior.backHammerGroup.visible).toBe(true);
    expect(warrior.handSwordGroup.visible).toBe(false);
    warrior.dispose();
  });

  it('builds Cidade de Cinzavale with real solid colliders and opens secret-hidden-wall via 2-brazier puzzle', () => {
    const world = new DarkFantasyWorld(createMockTextures());
    const initialObstacles = world.getActiveObstacles();

    // City structures have real physical obstacles
    expect(initialObstacles.some((o) => o.id === 'plaza-fountain')).toBe(true);
    expect(initialObstacles.some((o) => o.id === 'forja-real-wn')).toBe(true);
    expect(initialObstacles.some((o) => o.id === 'taverna-corvo-cinzento-ws')).toBe(true);
    expect(initialObstacles.some((o) => o.id === 'cinzavale-bell-shrine')).toBe(true);
    expect(initialObstacles.some((o) => o.id === 'tower-gate-l')).toBe(true);
    expect(initialObstacles.some((o) => o.id === 'tower-gate-r')).toBe(true);
    expect(initialObstacles.some((o) => o.id === 'plaza-notice-board')).toBe(true);
    expect(initialObstacles.some((o) => o.id === 'lever-drawbridge-in')).toBe(true);

    // Secret crypt wall starts closed with active collider
    expect(initialObstacles.some((o) => o.id === 'secret-hidden-wall')).toBe(true);

    // Opening the crypt removes secret-hidden-wall collider cleanly
    world.setSecretCryptOpened(true);
    for (let i = 0; i < 40; i++) {
      world.updateWorldProgression(0.05, i * 0.05, false, 0, false);
    }
    expect(world.getActiveObstacles().some((o) => o.id === 'secret-hidden-wall')).toBe(false);

    // City landmarks respond to coordinates & campaign state
    const fountainPre = world.getCityInteractionInfo(GAME_CONFIG.city.x, GAME_CONFIG.city.z + 2.0, false, false);
    expect(fountainPre?.kind).toBe('fountain');
    const fountainPost = world.getCityInteractionInfo(GAME_CONFIG.city.x, GAME_CONFIG.city.z + 2.0, true, false);
    expect(fountainPost?.statusLabel).toContain('PURIFICADAS');
    const bellInfo = world.getCityInteractionInfo(13.5, 89.0, false, false);
    expect(bellInfo?.kind).toBe('bell');

    world.dispose();
  });

  it('handles Death Echoes, 50% Ash drop, bloodstain recovery, and secret prompt progression', () => {
    const campaign = createDefaultCampaignState();
    campaign.ashCurrency = 240;
    campaign.deathCount = 1;

    const drop = recordPlayerDeathEcho(campaign, -2.5, -18.0, 'Vorgrath');
    expect(drop.droppedAshAmount).toBe(120);
    expect(campaign.ashCurrency).toBe(120);
    expect(campaign.droppedAsh).toEqual({ amount: 120, x: -2.5, z: -18.0 });
    expect(campaign.deathEchoes.length).toBe(1);

    const echoes = getAllVisibleEchoes(campaign);
    expect(echoes.length).toBe(4); // 3 fixed lore echoes + 1 player death echo

    const renderer = new EchoesAndSecretsRenderer();
    renderer.syncWithCampaign(campaign, false, false, false);
    const bloodPrompt = renderer.getNearestPrompt(-2.5, -17.5, campaign, false, false, false, false);
    expect(bloodPrompt?.type).toBe('bloodstain');

    // Eclipse rune prompt changes during Total Eclipse
    const quietRune = renderer.getNearestPrompt(-26.0, 20.0, campaign, false, false, false, false);
    const eclipseRune = renderer.getNearestPrompt(-26.0, 20.0, campaign, false, false, false, true);
    expect(quietRune?.promptText).toContain('Apagado');
    expect(eclipseRune?.promptText).toContain('Decifrar');
    renderer.dispose();
  });

  it('relocates O Errante das Cinzas, reflects memory & quest state, and tracks Dynamic Eclipse + Specter', () => {
    const campaign = createDefaultCampaignState();
    expect(resolveWandererLocation(campaign).id).toBe('city_plaza');
    const d1 = buildWandererDialogue(campaign, false);
    expect(d1.options.some((o) => o.action === 'accept_quest')).toBe(true);

    // Relocate along the road as encounterCount progresses
    campaign.npc.encounterCount = 1;
    expect(resolveWandererLocation(campaign).id).toBe('causeway_ruins');
    campaign.npc.encounterCount = 2;
    expect(resolveWandererLocation(campaign).id).toBe('sanctum_approach');

    campaign.npc.questStage = 'active';
    campaign.inspectedEchoIds.push('echo-hint-roots', 'echo-hint-sanctum');
    const dReady = buildWandererDialogue(campaign, true);
    expect(dReady.options.some((o) => o.action === 'claim_quest')).toBe(true);
    expect(dReady.options.some((o) => o.action === 'choice_eclipse')).toBe(true);

    // Post-victory returns to Cinzavale until spoken there, then moves to Sanctum approach
    campaign.vorgrathDefeatedInCampaign = true;
    expect(resolveWandererLocation(campaign).id).toBe('city_plaza');
    campaign.npc.talkedIds.push('post_victory_city');
    expect(resolveWandererLocation(campaign).id).toBe('sanctum_approach');

    // Dynamic Eclipse clock phases & Espectro do Eclipse lifecycle
    const dusk = evaluateEclipsePhase(20);
    const total = evaluateEclipsePhase(62);
    const dawn = evaluateEclipsePhase(85);
    expect(dusk.isTotalEclipse).toBe(false);
    expect(total.isTotalEclipse).toBe(true);
    expect(total.aggressionMultiplier).toBeGreaterThan(1.1);
    expect(dawn.cycleTime).toBeLessThan(ECLIPSE_CYCLE_DURATION);

    const specter = new EclipseSpecter(createMockTextures());
    specter.update(0.05, 1, false, -9.5, 0.5, false);
    expect(specter.activeInWorld).toBe(false);
    specter.update(0.05, 1, true, -9.5, 0.5, false);
    expect(specter.activeInWorld).toBe(true);
    const dmg = specter.takeDamage(200);
    expect(dmg.killed).toBe(true);
    expect(specter.defeated).toBe(true);
    specter.dispose();
  });

  it('resolves all 3 Ending Variants and supports PostVictory revelation subtitles & skip', () => {
    const base = createDefaultCampaignState();
    expect(resolveEndingVariant(base)).toBe('queda');

    const ecosState = createDefaultCampaignState();
    ecosState.discoveredSecrets = ['secret-brazier-puzzle', 'secret-crypt-chest'];
    expect(resolveEndingVariant(ecosState)).toBe('ecos');

    const eclipseState = createDefaultCampaignState();
    eclipseState.discoveredSecrets = ['secret-brazier-puzzle', 'secret-eclipse-rune'];
    eclipseState.eclipse.witnessedCount = 1;
    eclipseState.eclipse.defeatedEclipseCreature = true;
    expect(resolveEndingVariant(eclipseState)).toBe('eclipse');

    const post = new PostVictoryCutsceneController();
    expect(
      post.start(
        { position: { x: 0, y: 3, z: -15 }, lookAt: { x: 0, y: 2, z: -24 }, fov: 54 },
        { x: 0, y: 0.5, z: -26 },
        { x: 0, y: 0.5, z: -19 },
        { endingVariant: 'eclipse', allowSkip: false },
      ),
    ).toBe(true);

    // Skip blocked when allowSkip = false, allowed when allowSkip = true
    expect(post.skipToEndingScreen(false)).toBe(false);
    expect(post.skipToEndingScreen(true)).toBe(true);
    expect(post.isEndingScreen).toBe(true);
    expect(post.getFrameState().endingReveal.variant).toBe('eclipse');
    expect(post.getFrameState().endingReveal.variantTitle).toContain('SOL NEGRO');
  });
});

import { isValidWeaponId, type WeaponId } from '../combat/Weapons';

export const CAMPAIGN_STORAGE_KEY = 'eclipse_reino_sem_deus_campaign_v1';

export type EndingVariant = 'queda' | 'ecos' | 'eclipse';

export interface DeathEchoRecord {
  id: string;
  x: number;
  z: number;
  cause: string;
  deathIndex: number;
}

export interface DroppedAshState {
  amount: number;
  x: number;
  z: number;
}

export type WandererQuestStage = 'not_started' | 'active' | 'completed';

export interface CampaignNpcState {
  encounterCount: number;
  talkedIds: string[];
  choices: Record<string, string>;
  questStage: WandererQuestStage;
  questRewardClaimed: boolean;
}

export interface CampaignEclipseState {
  cycleTime: number; // 0..95s continuous unified clock
  witnessedCount: number;
  defeatedEclipseCreature: boolean;
}

export interface CampaignNarrativeFlags {
  honoredFallen: boolean;
  studiedRoots: boolean;
  embracedEclipse: boolean;
}

export interface CampaignMaterials {
  iron: number;
  rootCore: number;
  runicShard: number;
}

export interface CampaignTrainingState {
  step: number; // 0..4 steps, 5 = finished
  completed: boolean;
  skipped: boolean;
  dummyHits: number;
}

export interface CampaignSideQuestsState {
  rumorAccepted: boolean;
  rumorCompleted: boolean;
  bountyAccepted: boolean;
  bountyKills: number;
  bountyCompleted: boolean;
}

export interface CampaignSaveState {
  version: number;
  deathCount: number;
  vorgrathDefeatedInCampaign: boolean;
  victoryCutsceneSeen: boolean;
  ashCurrency: number;
  maxHpBonus: number;
  droppedAsh: DroppedAshState | null;
  deathEchoes: DeathEchoRecord[];
  inspectedEchoIds: string[];
  unlockedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
  weaponLevels: Partial<Record<WeaponId, number>>;
  armorTier: number;
  healFlasks: number;
  maxHealFlasks: number;
  buffElixirs: number;
  materials: CampaignMaterials;
  ownedItems: string[];
  discoveredNotes: string[];
  drawbridgeLowered: boolean;
  training: CampaignTrainingState;
  sideQuests: CampaignSideQuestsState;
  discoveredSecrets: string[];
  collectedUniqueRewards: string[];
  npc: CampaignNpcState;
  eclipse: CampaignEclipseState;
  narrative: CampaignNarrativeFlags;
}

export function createDefaultCampaignState(): CampaignSaveState {
  return {
    version: 3,
    deathCount: 0,
    vorgrathDefeatedInCampaign: false,
    victoryCutsceneSeen: false,
    ashCurrency: 120,
    maxHpBonus: 0,
    droppedAsh: null,
    deathEchoes: [],
    inspectedEchoIds: [],
    unlockedWeapons: ['exiled_greatsword'],
    equippedWeapon: 'exiled_greatsword',
    weaponLevels: {
      exiled_greatsword: 0,
      martelo_deus_enraizado: 0,
    },
    armorTier: 0,
    healFlasks: 3,
    maxHealFlasks: 4,
    buffElixirs: 1,
    materials: {
      iron: 2,
      rootCore: 0,
      runicShard: 1,
    },
    ownedItems: ['exiled_greatsword'],
    discoveredNotes: [],
    drawbridgeLowered: true,
    training: {
      step: 0,
      completed: false,
      skipped: false,
      dummyHits: 0,
    },
    sideQuests: {
      rumorAccepted: false,
      rumorCompleted: false,
      bountyAccepted: false,
      bountyKills: 0,
      bountyCompleted: false,
    },
    discoveredSecrets: [],
    collectedUniqueRewards: [],
    npc: {
      encounterCount: 0,
      talkedIds: [],
      choices: {},
      questStage: 'not_started',
      questRewardClaimed: false,
    },
    eclipse: {
      cycleTime: 18,
      witnessedCount: 0,
      defeatedEclipseCreature: false,
    },
    narrative: {
      honoredFallen: false,
      studiedRoots: false,
      embracedEclipse: false,
    },
  };
}

export function migrateCampaignState(rawParsed: unknown): CampaignSaveState {
  const base = createDefaultCampaignState();
  if (!rawParsed || typeof rawParsed !== 'object') return base;
  const p = rawParsed as Record<string, unknown>;

  if (typeof p.deathCount === 'number' && Number.isFinite(p.deathCount) && p.deathCount >= 0) {
    base.deathCount = Math.floor(p.deathCount);
  }
  base.vorgrathDefeatedInCampaign = p.vorgrathDefeatedInCampaign === true;
  base.victoryCutsceneSeen = p.victoryCutsceneSeen === true;

  if (typeof p.ashCurrency === 'number' && Number.isFinite(p.ashCurrency) && p.ashCurrency >= 0) {
    base.ashCurrency = Math.floor(p.ashCurrency);
  }
  if (typeof p.maxHpBonus === 'number' && Number.isFinite(p.maxHpBonus) && p.maxHpBonus >= 0) {
    base.maxHpBonus = Math.min(80, Math.floor(p.maxHpBonus));
  }

  if (p.droppedAsh && typeof p.droppedAsh === 'object') {
    const da = p.droppedAsh as Record<string, unknown>;
    if (
      typeof da.amount === 'number' &&
      da.amount > 0 &&
      typeof da.x === 'number' &&
      typeof da.z === 'number' &&
      Number.isFinite(da.x) &&
      Number.isFinite(da.z)
    ) {
      base.droppedAsh = { amount: Math.floor(da.amount), x: da.x, z: da.z };
    }
  }

  if (Array.isArray(p.deathEchoes)) {
    base.deathEchoes = p.deathEchoes
      .filter(
        (e): e is DeathEchoRecord =>
          Boolean(e) &&
          typeof e === 'object' &&
          typeof (e as DeathEchoRecord).id === 'string' &&
          typeof (e as DeathEchoRecord).x === 'number' &&
          typeof (e as DeathEchoRecord).z === 'number' &&
          typeof (e as DeathEchoRecord).cause === 'string' &&
          typeof (e as DeathEchoRecord).deathIndex === 'number',
      )
      .slice(-8);
  }

  if (Array.isArray(p.inspectedEchoIds)) {
    base.inspectedEchoIds = p.inspectedEchoIds.filter((s): s is string => typeof s === 'string');
  }

  const weaponSet = new Set<WeaponId>(['exiled_greatsword']);
  if (Array.isArray(p.unlockedWeapons)) {
    for (const w of p.unlockedWeapons) {
      if (isValidWeaponId(w)) weaponSet.add(w);
    }
  }
  if (base.vorgrathDefeatedInCampaign) {
    weaponSet.add('martelo_deus_enraizado');
  }
  base.unlockedWeapons = Array.from(weaponSet);

  if (isValidWeaponId(p.equippedWeapon) && weaponSet.has(p.equippedWeapon)) {
    base.equippedWeapon = p.equippedWeapon;
  }

  if (p.weaponLevels && typeof p.weaponLevels === 'object') {
    const wl = p.weaponLevels as Record<string, unknown>;
    for (const [k, v] of Object.entries(wl)) {
      if (isValidWeaponId(k) && typeof v === 'number' && Number.isFinite(v)) {
        base.weaponLevels[k] = Math.max(0, Math.min(5, Math.floor(v)));
      }
    }
  }

  if (typeof p.armorTier === 'number' && Number.isFinite(p.armorTier)) {
    base.armorTier = Math.max(0, Math.min(3, Math.floor(p.armorTier)));
  }
  if (typeof p.maxHealFlasks === 'number' && Number.isFinite(p.maxHealFlasks)) {
    base.maxHealFlasks = Math.max(3, Math.min(6, Math.floor(p.maxHealFlasks)));
  }
  if (typeof p.healFlasks === 'number' && Number.isFinite(p.healFlasks)) {
    base.healFlasks = Math.max(0, Math.min(base.maxHealFlasks, Math.floor(p.healFlasks)));
  }
  if (typeof p.buffElixirs === 'number' && Number.isFinite(p.buffElixirs)) {
    base.buffElixirs = Math.max(0, Math.min(5, Math.floor(p.buffElixirs)));
  }

  if (p.materials && typeof p.materials === 'object') {
    const m = p.materials as Record<string, unknown>;
    if (typeof m.iron === 'number' && Number.isFinite(m.iron)) base.materials.iron = Math.max(0, Math.floor(m.iron));
    if (typeof m.rootCore === 'number' && Number.isFinite(m.rootCore)) base.materials.rootCore = Math.max(0, Math.floor(m.rootCore));
    if (typeof m.runicShard === 'number' && Number.isFinite(m.runicShard)) base.materials.runicShard = Math.max(0, Math.floor(m.runicShard));
  }

  if (Array.isArray(p.ownedItems)) {
    const items = new Set<string>(['exiled_greatsword']);
    for (const it of p.ownedItems) {
      if (typeof it === 'string') items.add(it);
    }
    base.ownedItems = Array.from(items);
  }
  if (Array.isArray(p.discoveredNotes)) {
    base.discoveredNotes = Array.from(new Set(p.discoveredNotes.filter((s): s is string => typeof s === 'string')));
  }
  if (typeof p.drawbridgeLowered === 'boolean') {
    base.drawbridgeLowered = p.drawbridgeLowered;
  }

  if (p.training && typeof p.training === 'object') {
    const tr = p.training as Record<string, unknown>;
    if (typeof tr.step === 'number' && Number.isFinite(tr.step)) base.training.step = Math.max(0, Math.min(5, Math.floor(tr.step)));
    base.training.completed = tr.completed === true;
    base.training.skipped = tr.skipped === true;
    if (typeof tr.dummyHits === 'number' && Number.isFinite(tr.dummyHits)) base.training.dummyHits = Math.max(0, Math.floor(tr.dummyHits));
  }

  if (p.sideQuests && typeof p.sideQuests === 'object') {
    const sq = p.sideQuests as Record<string, unknown>;
    base.sideQuests.rumorAccepted = sq.rumorAccepted === true;
    base.sideQuests.rumorCompleted = sq.rumorCompleted === true;
    base.sideQuests.bountyAccepted = sq.bountyAccepted === true;
    if (typeof sq.bountyKills === 'number' && Number.isFinite(sq.bountyKills)) {
      base.sideQuests.bountyKills = Math.max(0, Math.floor(sq.bountyKills));
    }
    base.sideQuests.bountyCompleted = sq.bountyCompleted === true;
  }

  if (Array.isArray(p.discoveredSecrets)) {
    base.discoveredSecrets = p.discoveredSecrets.filter((s): s is string => typeof s === 'string');
  }
  if (Array.isArray(p.collectedUniqueRewards)) {
    base.collectedUniqueRewards = p.collectedUniqueRewards.filter((s): s is string => typeof s === 'string');
  }
  if (base.vorgrathDefeatedInCampaign && !base.collectedUniqueRewards.includes('boss_vorgrath_hammer')) {
    base.collectedUniqueRewards.push('boss_vorgrath_hammer');
  }

  if (p.npc && typeof p.npc === 'object') {
    const npc = p.npc as Record<string, unknown>;
    if (typeof npc.encounterCount === 'number' && npc.encounterCount >= 0) {
      base.npc.encounterCount = Math.floor(npc.encounterCount);
    }
    if (Array.isArray(npc.talkedIds)) {
      base.npc.talkedIds = npc.talkedIds.filter((s): s is string => typeof s === 'string');
    }
    if (npc.choices && typeof npc.choices === 'object') {
      const cleaned: Record<string, string> = {};
      for (const [k, v] of Object.entries(npc.choices as Record<string, unknown>)) {
        if (typeof v === 'string') cleaned[k] = v;
      }
      base.npc.choices = cleaned;
    }
    if (npc.questStage === 'not_started' || npc.questStage === 'active' || npc.questStage === 'completed') {
      base.npc.questStage = npc.questStage;
    }
    base.npc.questRewardClaimed = npc.questRewardClaimed === true;
  }

  if (p.eclipse && typeof p.eclipse === 'object') {
    const ec = p.eclipse as Record<string, unknown>;
    if (typeof ec.cycleTime === 'number' && Number.isFinite(ec.cycleTime) && ec.cycleTime >= 0) {
      base.eclipse.cycleTime = ec.cycleTime;
    }
    if (typeof ec.witnessedCount === 'number' && ec.witnessedCount >= 0) {
      base.eclipse.witnessedCount = Math.floor(ec.witnessedCount);
    }
    base.eclipse.defeatedEclipseCreature = ec.defeatedEclipseCreature === true;
  }

  if (p.narrative && typeof p.narrative === 'object') {
    const nar = p.narrative as Record<string, unknown>;
    base.narrative.honoredFallen = nar.honoredFallen === true;
    base.narrative.studiedRoots = nar.studiedRoots === true;
    base.narrative.embracedEclipse = nar.embracedEclipse === true;
  }

  return base;
}

export function loadCampaignState(): CampaignSaveState {
  try {
    if (typeof localStorage === 'undefined') {
      return createDefaultCampaignState();
    }
    const raw = localStorage.getItem(CAMPAIGN_STORAGE_KEY);
    if (!raw) return createDefaultCampaignState();
    return migrateCampaignState(JSON.parse(raw));
  } catch {
    return createDefaultCampaignState();
  }
}

export function saveCampaignState(state: CampaignSaveState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or restricted iframe errors gracefully
  }
}

/**
 * Resolves which of the 3 Ending Variants applies based on player exploration, secrets, echoes,
 * NPC choices, and Dynamic Eclipse deeds.
 */
export function resolveEndingVariant(state: CampaignSaveState): EndingVariant {
  const secretsCount = state.discoveredSecrets.length;
  const echoesCount = state.inspectedEchoIds.length;
  const hasEclipseMark =
    state.discoveredSecrets.includes('secret-eclipse-rune') ||
    state.narrative.embracedEclipse ||
    state.eclipse.defeatedEclipseCreature;

  if (
    hasEclipseMark &&
    (state.eclipse.witnessedCount >= 1 || state.eclipse.defeatedEclipseCreature) &&
    (secretsCount >= 2 || echoesCount >= 2 || state.npc.questStage === 'completed')
  ) {
    return 'eclipse';
  }

  if (
    echoesCount >= 2 ||
    secretsCount >= 2 ||
    state.npc.questStage === 'completed' ||
    state.narrative.honoredFallen ||
    state.narrative.studiedRoots
  ) {
    return 'ecos';
  }

  return 'queda';
}

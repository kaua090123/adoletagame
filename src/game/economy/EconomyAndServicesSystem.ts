import type { CampaignSaveState } from '../campaign/CampaignState';
import type { WeaponId } from '../combat/Weapons';

export type MarketStallId = 'armeiro' | 'armaduras' | 'alquimista' | 'materiais' | 'reliquias';

export interface ShopItemSpec {
  id: string;
  stall: MarketStallId;
  name: string;
  description: string;
  cost: number;
  unique: boolean;
  kind: 'flask_refill' | 'flask_capacity' | 'elixir' | 'material_iron' | 'material_shard' | 'armor_kit' | 'relic_charm';
}

export interface ForgeUpgradeQuote {
  canUpgrade: boolean;
  currentLevel: number;
  nextLevel: number;
  ashCost: number;
  ironCost: number;
  reason?: string;
}

export interface NoticeContract {
  id: string;
  title: string;
  body: string;
  rewardText: string;
  isSideQuest?: 'bounty';
}

export interface TrainingStepSpec {
  index: number;
  id: 'move' | 'light_combo' | 'heavy' | 'block' | 'dodge';
  title: string;
  prompt: string;
}

export const TRAINING_STEPS: readonly TrainingStepSpec[] = [
  {
    index: 0,
    id: 'move',
    title: 'Passo 1/5 — Deslocamento no Pátio',
    prompt: 'Caminhe pelo pátio de treinamento usando W, A, S ou D.',
  },
  {
    index: 1,
    id: 'light_combo',
    title: 'Passo 2/5 — Corte em Cadeia',
    prompt: 'Aproxime-se de um Boneco de Treino e acerte um golpe leve (Clique Esquerdo / J).',
  },
  {
    index: 2,
    id: 'heavy',
    title: 'Passo 3/5 — Quebra de Guarda',
    prompt: 'Desfira um golpe pesado no Boneco de Treino (Clique Direito / K).',
  },
  {
    index: 3,
    id: 'block',
    title: 'Passo 4/5 — Postura de Escudo',
    prompt: 'Erga o escudo para bloquear impactos (Segure F).',
  },
  {
    index: 4,
    id: 'dodge',
    title: 'Passo 5/5 — Rolamento Evasivo',
    prompt: 'Execute uma esquiva rápida pelo pátio (Pressione Q).',
  },
];

export const MARKET_CATALOG: readonly ShopItemSpec[] = [
  {
    id: 'shop_flask_refill',
    stall: 'alquimista',
    name: 'Frasco de Brasa (+1 Carga)',
    description: 'Restaura +45 de Vida em combate ao pressionar [H].',
    cost: 35,
    unique: false,
    kind: 'flask_refill',
  },
  {
    id: 'shop_vigor_elixir',
    stall: 'alquimista',
    name: 'Elixir de Cinza Viva',
    description: 'Amplia o vigor e cura +45 de Vida ao usar [H] quando em estoque.',
    cost: 55,
    unique: false,
    kind: 'elixir',
  },
  {
    id: 'shop_flask_belt',
    stall: 'alquimista',
    name: 'Cinto de Alquimista (+1 Frasco Máx.)',
    description: 'Aumenta permanentemente o limite máximo de Frascos de Brasa em +1.',
    cost: 110,
    unique: true,
    kind: 'flask_capacity',
  },
  {
    id: 'shop_iron_bundle',
    stall: 'materiais',
    name: 'Lingote de Ferro Negro',
    description: 'Material essencial na Forja Real para temperar armas até +5.',
    cost: 40,
    unique: false,
    kind: 'material_iron',
  },
  {
    id: 'shop_runic_shard',
    stall: 'materiais',
    name: 'Estilhaço Rúnico',
    description: 'Fragmento raro usado pelo ferreiro para infundir placas e lâminas.',
    cost: 70,
    unique: false,
    kind: 'material_shard',
  },
  {
    id: 'shop_whetstone_edge',
    stall: 'armeiro',
    name: 'Pedra de Amolar Real',
    description: 'Melhora imediatamente a têmpera da arma equipada (+1 nível se abaixo de +3).',
    cost: 95,
    unique: true,
    kind: 'armor_kit',
  },
  {
    id: 'shop_ash_guard_plate',
    stall: 'armaduras',
    name: 'Ombreiras de Ferro Cinzento',
    description: 'Eleva sua mitigação de armadura (+1 Grau de Armadura, máx. III).',
    cost: 120,
    unique: true,
    kind: 'armor_kit',
  },
  {
    id: 'shop_relic_cinder_seal',
    stall: 'reliquias',
    name: 'Selo dos Antigos Reis',
    description: 'Relíquia única que concede +20 de Vida Máxima permanente.',
    cost: 140,
    unique: true,
    kind: 'relic_charm',
  },
];

export const NOTICE_BOARD_CONTRACTS: readonly NoticeContract[] = [
  {
    id: 'notice_warning_north',
    title: 'DECRETO REAL — O CAMINHO DO NORTE',
    body: 'Nenhuma patrulha enviada além do Caminho dos que Não Retornaram regressou nos últimos sete ciclos. Viajantes sem preparo não devem baixar a guarda na clareira antiga.',
    rewardText: 'Aviso da Guarda de Cinzavale',
  },
  {
    id: 'notice_bounty_guardians',
    title: 'CONTRATO — GUARDIÕES DAS RUÍNAS',
    body: 'Autômatos de pedra despertaram nos desfiladeiros ao norte da Ponte Levadiça. Derrote um Guardião das Ruínas e retorne ao Quadro ou Taverna.',
    rewardText: '+95 Cinzas e 1 Núcleo de Raiz',
    isSideQuest: 'bounty',
  },
  {
    id: 'notice_smithy_call',
    title: 'CHAMADO DA FORJA REAL',
    body: 'O mestre ferreiro Thorin reforça armas e placas de guerreiros no Distrito da Forja (Oeste da Praça Central). Traga Cinzas e Ferro Negro.',
    rewardText: 'Melhorias até +5 e Armadura Grau III',
  },
];

export function getStallLabel(stall: MarketStallId): string {
  switch (stall) {
    case 'armeiro':
      return 'Tenda do Armeiro';
    case 'armaduras':
      return 'Bancada de Armaduras';
    case 'alquimista':
      return 'Boticário & Alquimia';
    case 'materiais':
      return 'Empório de Materiais';
    case 'reliquias':
      return 'Mercador de Relíquias';
  }
}

export function getForgeWeaponQuote(
  campaign: CampaignSaveState,
  weaponId: WeaponId,
): ForgeUpgradeQuote {
  const currentLevel = campaign.weaponLevels[weaponId] ?? 0;
  if (currentLevel >= 5) {
    return {
      canUpgrade: false,
      currentLevel,
      nextLevel: 5,
      ashCost: 0,
      ironCost: 0,
      reason: 'Grau máximo (+5) já forjado.',
    };
  }
  const nextLevel = currentLevel + 1;
  const ashCost = 45 + currentLevel * 35;
  const ironCost = 1 + Math.floor(currentLevel / 2);

  if (campaign.ashCurrency < ashCost) {
    return {
      canUpgrade: false,
      currentLevel,
      nextLevel,
      ashCost,
      ironCost,
      reason: `Requer ${ashCost} Cinzas.`,
    };
  }
  if (campaign.materials.iron < ironCost) {
    return {
      canUpgrade: false,
      currentLevel,
      nextLevel,
      ashCost,
      ironCost,
      reason: `Requer ${ironCost}x Ferro Negro.`,
    };
  }

  return {
    canUpgrade: true,
    currentLevel,
    nextLevel,
    ashCost,
    ironCost,
  };
}

export function purchaseMarketItem(
  campaign: CampaignSaveState,
  itemId: string,
): { ok: boolean; message: string } {
  const item = MARKET_CATALOG.find((x) => x.id === itemId);
  if (!item) {
    return { ok: false, message: 'Artigo inexistente no mercado.' };
  }
  if (item.unique && campaign.ownedItems.includes(item.id)) {
    return { ok: false, message: 'Relíquia/peça única já adquirida.' };
  }
  if (campaign.ashCurrency < item.cost) {
    return { ok: false, message: `Cinzas insuficientes (${item.cost} necessárias).` };
  }

  if (item.kind === 'flask_refill' && campaign.healFlasks >= campaign.maxHealFlasks) {
    return { ok: false, message: 'Seus Frascos de Brasa já estão completos.' };
  }

  campaign.ashCurrency -= item.cost;
  if (item.unique) {
    campaign.ownedItems.push(item.id);
  }

  switch (item.kind) {
    case 'flask_refill':
      campaign.healFlasks = Math.min(campaign.maxHealFlasks, campaign.healFlasks + 1);
      return { ok: true, message: `${item.name} adquirido.` };
    case 'elixir':
      campaign.buffElixirs = Math.min(5, campaign.buffElixirs + 1);
      return { ok: true, message: `${item.name} guardado.` };
    case 'flask_capacity':
      campaign.maxHealFlasks = Math.min(6, campaign.maxHealFlasks + 1);
      campaign.healFlasks = campaign.maxHealFlasks;
      return { ok: true, message: 'Cinto equipado: capacidade de frascos aumentada!' };
    case 'material_iron':
      campaign.materials.iron += 1;
      return { ok: true, message: '+1 Ferro Negro adicionado à bolsa.' };
    case 'material_shard':
      campaign.materials.runicShard += 1;
      return { ok: true, message: '+1 Estilhaço Rúnico adicionado à bolsa.' };
    case 'armor_kit':
      if (item.id === 'shop_whetstone_edge') {
        const cur = campaign.weaponLevels[campaign.equippedWeapon] ?? 0;
        campaign.weaponLevels[campaign.equippedWeapon] = Math.min(5, Math.max(cur + 1, 1));
        return { ok: true, message: 'Lâmina amolada e elevada em +1 na Forja!' };
      }
      campaign.armorTier = Math.min(3, campaign.armorTier + 1);
      return { ok: true, message: `Armadura elevada para o Grau ${campaign.armorTier}!` };
    case 'relic_charm':
      campaign.maxHpBonus = Math.min(80, campaign.maxHpBonus + 20);
      return { ok: true, message: 'Selo equipado: +20 Vida Máxima!' };
  }
}

export function forgeUpgradeEquippedWeapon(
  campaign: CampaignSaveState,
): { ok: boolean; newLevel: number; message: string } {
  const quote = getForgeWeaponQuote(campaign, campaign.equippedWeapon);
  if (!quote.canUpgrade) {
    return {
      ok: false,
      newLevel: quote.currentLevel,
      message: quote.reason ?? 'Não foi possível melhorar a arma.',
    };
  }

  campaign.ashCurrency -= quote.ashCost;
  campaign.materials.iron -= quote.ironCost;
  campaign.weaponLevels[campaign.equippedWeapon] = quote.nextLevel;
  return {
    ok: true,
    newLevel: quote.nextLevel,
    message: `Arma forjada para +${quote.nextLevel} (+${quote.nextLevel * 12}% dano)!`,
  };
}

export function forgeUpgradeArmor(
  campaign: CampaignSaveState,
): { ok: boolean; newTier: number; message: string } {
  if (campaign.armorTier >= 3) {
    return { ok: false, newTier: campaign.armorTier, message: 'Armadura já está no Grau III.' };
  }
  const ashCost = 60 + campaign.armorTier * 55;
  const shardCost = 1;
  if (campaign.ashCurrency < ashCost) {
    return { ok: false, newTier: campaign.armorTier, message: `Requer ${ashCost} Cinzas.` };
  }
  if (campaign.materials.runicShard < shardCost) {
    return {
      ok: false,
      newTier: campaign.armorTier,
      message: `Requer ${shardCost} Estilhaço Rúnico.`,
    };
  }
  campaign.ashCurrency -= ashCost;
  campaign.materials.runicShard -= shardCost;
  campaign.armorTier += 1;
  return {
    ok: true,
    newTier: campaign.armorTier,
    message: `Armadura reforjada para Grau ${campaign.armorTier} (-${campaign.armorTier * 8}% dano recebido)!`,
  };
}

export function craftSacredTonic(campaign: CampaignSaveState): { ok: boolean; message: string } {
  if (campaign.materials.rootCore < 1 || campaign.ashCurrency < 30) {
    return { ok: false, message: 'Requer 1 Núcleo de Raiz e 30 Cinzas.' };
  }
  campaign.materials.rootCore -= 1;
  campaign.ashCurrency -= 30;
  campaign.maxHpBonus = Math.min(80, campaign.maxHpBonus + 10);
  campaign.healFlasks = campaign.maxHealFlasks;
  return { ok: true, message: 'Tônico de Brasa forjado: +10 Vida Máxima e frascos cheios!' };
}

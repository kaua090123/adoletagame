import { GAME_CONFIG } from '../config';

export type WeaponId = 'exiled_greatsword' | 'martelo_deus_enraizado';

export type WeaponRarity = 'Comum' | 'Lendária';

export interface WeaponSpec {
  readonly id: WeaponId;
  readonly name: string;
  readonly rarity: WeaponRarity;
  readonly subtitle: string;
  readonly description: string;
  readonly loreQuote: string;
  readonly lightDamage: number;
  readonly comboFinisherDamage: number;
  readonly heavyDamage: number;
  readonly lightRange: number;
  readonly heavyRange: number;
  readonly lightCost: number;
  readonly heavyCost: number;
  readonly speedScale: number; // >1 = heavier/slower swing
  readonly hasSpecialSkill: boolean;
  readonly specialSkillName: string;
  readonly specialSkillDesc: string;
  readonly specialSkillCost: number;
  readonly specialSkillCooldown: number;
  readonly specialSkillDamage: number;
  readonly specialSkillRange: number;
  readonly iconSvg: string;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  exiled_greatsword: {
    id: 'exiled_greatsword',
    name: 'Espada do Exilado',
    rarity: 'Comum',
    subtitle: 'Lâmina de Ferro Temperado',
    description:
      'Espada longa forjada nas muralhas antigas de Cinzavale. Equilibrada para cortes rápidos em cadeia e estocadas precisas.',
    loreQuote: '"Fiel à mão que recusa ajoelhar-se diante de deuses caídos."',
    lightDamage: GAME_CONFIG.player.lightAttackDamage,
    comboFinisherDamage: GAME_CONFIG.player.comboFinisherDamage,
    heavyDamage: GAME_CONFIG.player.heavyAttackDamage,
    lightRange: GAME_CONFIG.player.lightAttackRange,
    heavyRange: GAME_CONFIG.player.heavyAttackRange,
    lightCost: GAME_CONFIG.player.lightAttackCost,
    heavyCost: GAME_CONFIG.player.heavyAttackCost,
    speedScale: 1.0,
    hasSpecialSkill: false,
    specialSkillName: 'Sem Habilidade',
    specialSkillDesc: 'Arma básica sem técnica telúrica.',
    specialSkillCost: 0,
    specialSkillCooldown: 0,
    specialSkillDamage: 0,
    specialSkillRange: 0,
    iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M25 5L12 18M25 5L22 10L14 18M25 5L20 8L12 16" stroke="#c8d2e0" stroke-width="2" stroke-linecap="round"/><path d="M9 15L17 23M10 20L6 24M8 22L10 24" stroke="#c59a5d" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  },
  martelo_deus_enraizado: {
    id: 'martelo_deus_enraizado',
    name: 'Martelo do Deus Enraizado',
    rarity: 'Lendária',
    subtitle: 'Relíquia de Pedra & Raiz Viva',
    description:
      'Armamento lendário arrancado do núcleo de Vorgrath. Golpes pesados esmagam defesas e sua técnica [V] faz irromper espinhos de pedra da terra.',
    loreQuote: '"A floresta inteira treme quando o tronco ancestral encontra o chão."',
    lightDamage: 26,
    comboFinisherDamage: 38,
    heavyDamage: 56,
    lightRange: 3.35,
    heavyRange: 3.9,
    lightCost: 20,
    heavyCost: 40,
    speedScale: 1.28,
    hasSpecialSkill: true,
    specialSkillName: 'Golpe Telúrico',
    specialSkillDesc:
      'Esmaga o solo com força ancestral, liberando onda de choque e raízes de pedra à frente.',
    specialSkillCost: 36,
    specialSkillCooldown: 5.5,
    specialSkillDamage: 72,
    specialSkillRange: 5.2,
    iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="13" y="5" width="13" height="8" rx="1.5" transform="rotate(35 19.5 9)" fill="#6d6a64" stroke="#e2a858" stroke-width="1.6"/><path d="M18 12L7 25" stroke="#5b3d28" stroke-width="3" stroke-linecap="round"/><path d="M10 21C13 18 15 16 18 12" stroke="#d98736" stroke-width="1.4" stroke-linecap="round"/><circle cx="19.5" cy="9.5" r="1.6" fill="#ff9e44"/></svg>`,
  },
};

export function getWeaponSpec(id: WeaponId): WeaponSpec {
  return WEAPONS[id] ?? WEAPONS.exiled_greatsword;
}

export function isValidWeaponId(value: unknown): value is WeaponId {
  return value === 'exiled_greatsword' || value === 'martelo_deus_enraizado';
}

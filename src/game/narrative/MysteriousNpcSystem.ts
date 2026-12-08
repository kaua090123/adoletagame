import * as THREE from 'three';
import type { CampaignSaveState } from '../campaign/CampaignState';
import { terrainHeightAt } from '../math';
import {
  getWandererSpriteTexture,
  orientBillboardY,
  resolveBillboardDirection,
} from '../engine/PixelSpriteFactory';

export type WandererSpotId = 'city_plaza' | 'causeway_ruins' | 'sanctum_approach';

export interface WandererSpot {
  id: WandererSpotId;
  label: string;
  x: number;
  z: number;
  rotY: number;
}

export const WANDERER_SPOTS: Record<WandererSpotId, WandererSpot> = {
  city_plaza: {
    id: 'city_plaza',
    label: 'Cidade de Cinzavale',
    x: 7.2,
    z: 95.5,
    rotY: Math.PI,
  },
  causeway_ruins: {
    id: 'causeway_ruins',
    label: 'Caminho dos que Não Retornaram',
    x: -6.2,
    z: -26.0,
    rotY: 0.72,
  },
  sanctum_approach: {
    id: 'sanctum_approach',
    label: 'Aproximação do Santuário',
    x: -5.2,
    z: -166.0,
    rotY: 0.28,
  },
};

export interface WandererDialogueOption {
  id: string;
  label: string;
  action: 'choice_honor' | 'choice_roots' | 'choice_eclipse' | 'accept_quest' | 'claim_quest' | 'close';
  responseText: string;
}

export interface WandererDialoguePayload {
  name: string;
  spotLabel: string;
  greeting: string;
  memoryLine: string;
  questTitle: string;
  questProgressText: string;
  options: WandererDialogueOption[];
}

export function resolveWandererLocation(campaign: CampaignSaveState): WandererSpot {
  if (campaign.vorgrathDefeatedInCampaign) {
    // Returns to Cinzavale plaza to watch the northern horizon after Vorgrath falls unless spoken there already
    if (!campaign.npc.talkedIds.includes('post_victory_city')) {
      return WANDERER_SPOTS.city_plaza;
    }
    return WANDERER_SPOTS.sanctum_approach;
  }

  if (campaign.npc.encounterCount === 0) {
    return WANDERER_SPOTS.city_plaza;
  }
  if (campaign.npc.encounterCount === 1) {
    return WANDERER_SPOTS.causeway_ruins;
  }
  return WANDERER_SPOTS.sanctum_approach;
}

export function getWandererQuestProgress(campaign: CampaignSaveState): {
  echoesCount: number;
  secretsCount: number;
  readyToComplete: boolean;
} {
  const echoesCount = campaign.inspectedEchoIds.length;
  const secretsCount = campaign.discoveredSecrets.length;
  const readyToComplete = echoesCount >= 2 || secretsCount >= 2;
  return { echoesCount, secretsCount, readyToComplete };
}

export function buildWandererDialogue(
  campaign: CampaignSaveState,
  eclipseTotal: boolean,
): WandererDialoguePayload {
  const spot = resolveWandererLocation(campaign);
  const hasHammer = campaign.unlockedWeapons.includes('martelo_deus_enraizado');
  const questProgress = getWandererQuestProgress(campaign);

  let greeting =
    'Poucos caminham tão perto da floresta sem perder o próprio nome. Chame-me apenas de O Errante das Cinzas.';
  if (campaign.vorgrathDefeatedInCampaign) {
    greeting =
      'Você derrubou Vorgrath... e mesmo assim o vento ao norte não se acalmou. Ouça os sinos de Cinzavale.';
  } else if (campaign.npc.encounterCount > 0) {
    greeting =
      'Nos encontramos novamente entre as ruínas. O fio que liga Cinzavale ao Santuário aperta a cada passo seu.';
  }

  const memories: string[] = [];
  if (campaign.deathCount > 0) {
    memories.push(
      `Eu vi a cinza do seu corpo voltar ${campaign.deathCount} ${campaign.deathCount === 1 ? 'vez' : 'vezes'} antes deste encontro.`,
    );
  }
  if (hasHammer) {
    memories.push(
      'Esse martelo em suas mãos ainda pulsa com a seiva petrificada de Vorgrath. Use o [V] Golpe Telúrico com sabedoria.',
    );
  }
  if (eclipseTotal) {
    memories.push(
      'O Eclipse Total fechou o céu! As inscrições do Sol Negro despertam — e uma sombra antiga ronda a calçada oeste.',
    );
  } else if (campaign.discoveredSecrets.length > 0) {
    memories.push(
      `Você já revelou ${campaign.discoveredSecrets.length} segredo(s) esquecido(s) deste reino sem deus.`,
    );
  }
  if (memories.length === 0) {
    memories.push(
      'Sob a calçada de pedra há braseiros antigos e ecos de quem desafiou o Guardião Enraizado antes de você.',
    );
  }

  let questProgressText =
    'Missão Opcional — A Vigília dos Ecos: Examine 2 Ecos da Morte ou revele 2 Segredos antigos no mundo.';
  if (campaign.npc.questStage === 'active') {
    questProgressText = questProgress.readyToComplete
      ? `Objetivo alcançado (${questProgress.echoesCount} Ecos, ${questProgress.secretsCount} Segredos). Reivindique sua recompensa!`
      : `Em andamento: ${questProgress.echoesCount}/2 Ecos examinados · ${questProgress.secretsCount}/2 Segredos revelados.`;
  } else if (campaign.npc.questStage === 'completed') {
    questProgressText = 'Missão Concluída — O Juramento das Cinzas permanece gravado em sua memória.';
  }

  const options: WandererDialogueOption[] = [];

  if (campaign.npc.questStage === 'not_started') {
    options.push({
      id: 'accept_quest',
      label: 'Aceitar Vigília: "Rastrearei os ecos e segredos perdidos."',
      action: 'accept_quest',
      responseText:
        'Então leve esta promessa: encontre ao menos dois Ecos da Morte ou dois Segredos selados sob as ruínas e retorne a mim.',
    });
  } else if (campaign.npc.questStage === 'active' && questProgress.readyToComplete && !campaign.npc.questRewardClaimed) {
    options.push({
      id: 'claim_quest',
      label: 'Entregar achados da Vigília (+250 Cinzas e +20 Vida Máx)',
      action: 'claim_quest',
      responseText:
        'As vozes dos caídos enfim descansam em sua lâmina. Receba esta brasa ancestral — ela fortalecerá seu corpo para os próximos deuses.',
    });
  }

  options.push({
    id: 'choice_honor',
    label: '"Luto pelos caídos de Cinzavale."',
    action: 'choice_honor',
    responseText:
      'Honrar os mortos muda a maneira como o Panteão o julga. Os ecos lembrarão sua escolha quando o ciclo se fechar.',
  });

  options.push({
    id: 'choice_roots',
    label: '"Quero compreender a rede de raízes e os outros deuses."',
    action: 'choice_roots',
    responseText:
      'Vorgrath era apenas uma âncora. Cinzas vulcânicas, geleiras, pântanos e o abismo respondem à mesma cicatriz.',
  });

  if (eclipseTotal || campaign.eclipse.witnessedCount > 0) {
    options.push({
      id: 'choice_eclipse',
      label: '"O Sol Negro do Eclipse me guia."',
      action: 'choice_eclipse',
      responseText:
        'Poucos ousam encarar a coroa rubra diretamente. Se conquistar o Fragmento do Eclipse, o fim tomará outra forma.',
    });
  }

  options.push({
    id: 'close',
    label: 'Despedir-se em silêncio',
    action: 'close',
    responseText: '',
  });

  return {
    name: 'O Errante das Cinzas',
    spotLabel: spot.label,
    greeting,
    memoryLine: memories.join(' '),
    questTitle: 'A Vigília dos Ecos',
    questProgressText,
    options,
  };
}

/**
 * 3D Visual Renderer for "O Errante das Cinzas".
 * Positioned safely outside boss/guardian combat zones and smoothly relocates on state changes.
 */
export class MysteriousNpcRenderer {
  readonly group = new THREE.Group();
  private readonly lanternPivot = new THREE.Group();
  private readonly beaconRing: THREE.Mesh;
  private readonly spriteMesh: THREE.Mesh;
  private readonly spriteMat: THREE.MeshStandardMaterial;
  private readonly lanternLight: THREE.PointLight;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private currentSpot: WandererSpot = WANDERER_SPOTS.city_plaza;
  private animFrame: 0 | 1 = 0;

  constructor() {
    this.group.name = 'ErranteDasCinzasNPC';

    this.spriteMat = new THREE.MeshStandardMaterial({
      map: getWandererSpriteTexture('front', 0),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0.08,
    });
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xebd093,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05060a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });

    const spriteGeo = new THREE.PlaneGeometry(2.05, 2.05);
    const ringGeo = new THREE.RingGeometry(0.22, 0.3, 18);
    const shadowGeo = new THREE.CircleGeometry(0.48, 12);

    this.geometries.push(spriteGeo, ringGeo, shadowGeo);
    this.materials.push(this.spriteMat, beaconMat, shadowMat);

    this.spriteMesh = new THREE.Mesh(spriteGeo, this.spriteMat);
    this.spriteMesh.position.y = 1.02;

    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.02;

    this.lanternPivot.position.set(-0.48, 1.78, 0.22);
    this.lanternLight = new THREE.PointLight(0xffb559, 4.0, 9.5, 1.6);
    this.lanternLight.position.y = -0.2;
    this.lanternPivot.add(this.lanternLight);

    this.beaconRing = new THREE.Mesh(ringGeo, beaconMat);
    this.beaconRing.position.set(0, 2.28, 0);

    this.group.add(shadowDisc, this.spriteMesh, this.lanternPivot, this.beaconRing);
    this.setSpot(WANDERER_SPOTS.city_plaza);
  }

  setSpot(spot: WandererSpot): void {
    this.currentSpot = spot;
    const y = terrainHeightAt(spot.x, spot.z);
    this.group.position.set(spot.x, y, spot.z);
    this.group.rotation.y = spot.rotY;
  }

  getCurrentSpot(): WandererSpot {
    return this.currentSpot;
  }

  isPlayerInRange(playerX: number, playerZ: number): boolean {
    return Math.hypot(playerX - this.currentSpot.x, playerZ - this.currentSpot.z) <= 3.4;
  }

  update(elapsedTime: number, playerX: number, playerZ: number): void {
    const dist = Math.hypot(playerX - this.currentSpot.x, playerZ - this.currentSpot.z);
    if (dist < 7.5) {
      const targetYaw = Math.atan2(playerX - this.currentSpot.x, playerZ - this.currentSpot.z);
      this.group.rotation.y = targetYaw;
    } else {
      this.group.rotation.y = this.currentSpot.rotY;
    }

    this.animFrame = Math.sin(elapsedTime * 2.1) > 0 ? 1 : 0;
    this.lanternLight.intensity = 3.6 + Math.sin(elapsedTime * 6.4) * 0.45;
    this.beaconRing.rotation.y = elapsedTime * 1.4;
    this.beaconRing.visible = dist <= 12;
  }

  updateBillboard(cameraPos: THREE.Vector3): void {
    const { dir, flipX } = resolveBillboardDirection(
      this.group.rotation.y,
      this.currentSpot.x,
      this.currentSpot.z,
      cameraPos.x,
      cameraPos.z,
    );
    const tex = getWandererSpriteTexture(dir, this.animFrame);
    if (this.spriteMat.map !== tex) {
      this.spriteMat.map = tex;
      this.spriteMat.needsUpdate = true;
    }
    orientBillboardY(this.spriteMesh, cameraPos, flipX, 1);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

import * as THREE from 'three';
import type { CampaignSaveState, DeathEchoRecord } from '../campaign/CampaignState';
import { GAME_CONFIG } from '../config';
import { terrainHeightAt } from '../math';
import { getFlameSpriteTexture, getOrbSpriteTexture, orientBillboardY } from '../engine/PixelSpriteFactory';

export interface EchoLoreEntry {
  id: string;
  title: string;
  subtitle: string;
  body: string;
  x: number;
  z: number;
  isFixedHint: boolean;
}

export const FIXED_ECHO_ENTRIES: EchoLoreEntry[] = [
  {
    id: 'echo-hint-roots',
    title: 'Eco do Primeiro Explorador',
    subtitle: 'Sussurro das Raízes Subterrâneas',
    body: '“Quando Vorgrath cravar os punhos na terra vermelha, não permaneça imóvel. Esquive na batida dos espinhos — e golpeie o núcleo rachado antes que as raízes o cerquem.”',
    x: -6.2,
    z: -118.0,
    isFixedHint: true,
  },
  {
    id: 'echo-hint-sanctum',
    title: 'Eco do Vigia da Cripta',
    subtitle: 'Segredo das Ruínas Orientais',
    body: '“Dois braseiros rúnicos dormem na entrada da clareira. Acenda ambos para recolher a laje da cripta a leste — lá repousa a Arca dos Antigos.”',
    x: 4.4,
    z: -162.0,
    isFixedHint: true,
  },
  {
    id: 'echo-hint-eclipse',
    title: 'Eco do Eremita do Eclipse',
    subtitle: 'Lamento Sob o Sol Negro',
    body: '“A inscrição na charneca a noroeste além do fosso só fala quando a coroa rubra do Eclipse Total fecha os céus. Até lá, suas runas permanecem mudas.”',
    x: -26.0,
    z: 22.0,
    isFixedHint: true,
  },
];

export type SecretInteractableKind =
  | 'brazier_west'
  | 'brazier_east'
  | 'crypt_chest'
  | 'west_shrine'
  | 'eclipse_rune';

export interface SecretInteractableDef {
  id: string;
  kind: SecretInteractableKind;
  x: number;
  z: number;
  radius: number;
}

export const SECRET_INTERACTABLES: SecretInteractableDef[] = [
  { id: 'secret-brazier-west', kind: 'brazier_west', x: -11.5, z: -118.0, radius: 2.8 },
  { id: 'secret-brazier-east', kind: 'brazier_east', x: 11.5, z: -118.0, radius: 2.8 },
  { id: 'secret-crypt-chest', kind: 'crypt_chest', x: 22.0, z: -124.0, radius: 2.8 },
  { id: 'secret-west-shrine', kind: 'west_shrine', x: -18.6, z: -134.0, radius: 3.1 },
  { id: 'secret-eclipse-rune', kind: 'eclipse_rune', x: -26.0, z: 20.0, radius: 3.0 },
];

export interface ActiveWorldPrompt {
  type: 'bloodstain' | 'echo' | 'secret';
  id: string;
  promptText: string;
}

export function recordPlayerDeathEcho(
  campaign: CampaignSaveState,
  x: number,
  z: number,
  cause: string,
): { droppedAshAmount: number } {
  // Keep bloodstain clear of spawn point so player spawns safely and walks to recover
  const nearSpawn =
    Math.hypot(x - GAME_CONFIG.player.spawnX, z - GAME_CONFIG.player.spawnZ) < 6.0;
  const safeZ = nearSpawn ? GAME_CONFIG.player.spawnZ - 6.5 : z;
  const dropped = campaign.ashCurrency > 0 ? Math.max(10, Math.floor(campaign.ashCurrency * 0.5)) : 15;
  if (campaign.ashCurrency > 0) {
    campaign.ashCurrency = Math.max(0, campaign.ashCurrency - dropped);
  }
  campaign.droppedAsh = { amount: dropped, x, z: safeZ };

  const echoRecord: DeathEchoRecord = {
    id: `echo-death-${campaign.deathCount}`,
    x,
    z: safeZ,
    cause,
    deathIndex: campaign.deathCount,
  };
  const list = [...campaign.deathEchoes, echoRecord];
  campaign.deathEchoes = list.slice(-8);
  return { droppedAshAmount: dropped };
}

export function getAllVisibleEchoes(campaign: CampaignSaveState): EchoLoreEntry[] {
  const dynamic: EchoLoreEntry[] = campaign.deathEchoes.map((d) => ({
    id: d.id,
    title: `Eco da Queda #${d.deathIndex}`,
    subtitle: 'Memória Persistente das Cinzas',
    body: `Sua própria sombra tombou aqui (${d.cause}). Mesmo na derrota, a marca de cada tentativa permanece gravada na terra.`,
    x: d.x,
    z: d.z,
    isFixedHint: false,
  }));
  return [...FIXED_ECHO_ENTRIES, ...dynamic];
}

/**
 * 3D Visuals & Interaction Controller for:
 * - Bloodstain Ash recovery orb (non-duplicable)
 * - Ecos da Morte spectral pillars
 * - 2-Brazier Puzzle, Ancient Crypt Chest, West Abandoned Shrine, and Eclipse Rune Monolith
 */
export class EchoesAndSecretsRenderer {
  readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly bloodstainGroup = new THREE.Group();
  private readonly bloodstainSprite: THREE.Mesh;
  private readonly bloodstainLight: THREE.PointLight;
  private readonly echoNodes = new Map<string, { group: THREE.Group; orb: THREE.Mesh }>();
  private readonly echoOrbGeo: THREE.BufferGeometry;
  private readonly echoOrbMat: THREE.MeshBasicMaterial;
  private readonly echoRingMat: THREE.MeshBasicMaterial;

  private readonly puzzleWestFlame: THREE.Mesh;
  private readonly puzzleEastFlame: THREE.Mesh;
  private readonly puzzleFlameMat: THREE.MeshBasicMaterial;
  private puzzleFlameFrame: 0 | 1 = 0;
  private readonly chestLidPivot = new THREE.Group();
  private readonly chestGlowMesh: THREE.Mesh;
  private readonly eclipseRuneMat: THREE.MeshStandardMaterial;
  private readonly shrineGlowMat: THREE.MeshStandardMaterial;

  constructor() {
    this.group.name = 'EchoesAndSecretsGroup';

    // 1. Bloodstain Ash Recovery Orb (32px 2D sprite billboard)
    const ashCoreGeo = new THREE.PlaneGeometry(1.15, 1.15);
    const ashRingGeo = new THREE.RingGeometry(0.45, 0.72, 20);
    const ashMat = new THREE.MeshBasicMaterial({
      map: getOrbSpriteTexture('bloodstain'),
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    const ashRingMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.geometries.push(ashCoreGeo, ashRingGeo);
    this.materials.push(ashMat, ashRingMat);

    this.bloodstainSprite = new THREE.Mesh(ashCoreGeo, ashMat);
    this.bloodstainSprite.position.y = 0.9;
    const ashRing = new THREE.Mesh(ashRingGeo, ashRingMat);
    ashRing.rotation.x = -Math.PI / 2;
    ashRing.position.y = 0.08;
    this.bloodstainLight = new THREE.PointLight(0xffaa44, 4.5, 8.5, 1.6);
    this.bloodstainLight.position.y = 1.0;
    this.bloodstainGroup.add(this.bloodstainSprite, ashRing, this.bloodstainLight);
    this.bloodstainGroup.visible = false;
    this.group.add(this.bloodstainGroup);

    // 2. Shared Echo Orb Geometries (32px 2D sprite billboard)
    this.echoOrbGeo = new THREE.PlaneGeometry(1.05, 1.05);
    this.echoOrbMat = new THREE.MeshBasicMaterial({
      map: getOrbSpriteTexture('echo'),
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.echoRingMat = new THREE.MeshBasicMaterial({
      color: 0x82b4f2,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.geometries.push(this.echoOrbGeo);
    this.materials.push(this.echoOrbMat, this.echoRingMat);

    // 3. Puzzle Braziers (West & East ruins with 32px animated rune flame billboards)
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x262830, metalness: 0.8, roughness: 0.35 });
    this.puzzleFlameMat = new THREE.MeshBasicMaterial({
      map: getFlameSpriteTexture('rune_blue', 0),
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    });
    const pedGeo = new THREE.CylinderGeometry(0.32, 0.44, 1.12, 8);
    const bowlGeo = new THREE.CylinderGeometry(0.48, 0.22, 0.3, 8);
    const puzzleFlameGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const chestGlowGeo = new THREE.DodecahedronGeometry(0.24, 0);
    this.geometries.push(pedGeo, bowlGeo, puzzleFlameGeo, chestGlowGeo);
    this.materials.push(ironMat, this.puzzleFlameMat);

    const buildPuzzleBrazier = (x: number, z: number): THREE.Mesh => {
      const g = new THREE.Group();
      g.position.set(x, terrainHeightAt(x, z), z);
      const ped = new THREE.Mesh(pedGeo, ironMat);
      ped.position.y = 0.56;
      ped.castShadow = true;
      const bowl = new THREE.Mesh(bowlGeo, ironMat);
      bowl.position.y = 1.22;
      const flame = new THREE.Mesh(puzzleFlameGeo, this.puzzleFlameMat);
      flame.position.y = 1.66;
      flame.visible = false;
      g.add(ped, bowl, flame);
      this.group.add(g);
      return flame;
    };

    this.puzzleWestFlame = buildPuzzleBrazier(-11.5, -118.0);
    this.puzzleEastFlame = buildPuzzleBrazier(11.5, -118.0);

    // 4. Hidden Crypt Ancient Chest at (22.0, -124.0)
    const chestGroup = new THREE.Group();
    chestGroup.position.set(22.0, terrainHeightAt(22.0, -124.0), -124.0);
    chestGroup.rotation.y = -Math.PI * 0.5;
    const chestBodyGeo = new THREE.BoxGeometry(1.18, 0.58, 0.72);
    const chestLidGeo = new THREE.BoxGeometry(1.22, 0.22, 0.76);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xc99c52,
      metalness: 0.78,
      roughness: 0.3,
    });
    const chestGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffd078,
      transparent: true,
      opacity: 0.65,
    });
    this.geometries.push(chestBodyGeo, chestLidGeo);
    this.materials.push(goldMat, chestGlowMat);

    const chestBase = new THREE.Mesh(chestBodyGeo, ironMat);
    chestBase.position.y = 0.29;
    chestBase.castShadow = true;
    this.chestLidPivot.position.set(0, 0.58, -0.36);
    const chestLid = new THREE.Mesh(chestLidGeo, goldMat);
    chestLid.position.set(0, 0.08, 0.36);
    chestLid.castShadow = true;
    this.chestLidPivot.add(chestLid);
    this.chestGlowMesh = new THREE.Mesh(chestGlowGeo, chestGlowMat);
    this.chestGlowMesh.position.y = 0.78;
    chestGroup.add(chestBase, this.chestLidPivot, this.chestGlowMesh);
    this.group.add(chestGroup);

    // 5. West Abandoned Altar Shrine at (-18.6, -134.0)
    const shrineG = new THREE.Group();
    shrineG.position.set(-18.6, terrainHeightAt(-18.6, -134.0), -134.0);
    const shrineStoneGeo = new THREE.BoxGeometry(1.3, 1.5, 1.3);
    const shrineOrbGeo = new THREE.OctahedronGeometry(0.32, 0);
    this.shrineGlowMat = new THREE.MeshStandardMaterial({
      color: 0x98d4b2,
      emissive: 0x4ca878,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    this.geometries.push(shrineStoneGeo, shrineOrbGeo);
    this.materials.push(this.shrineGlowMat);
    const shrineStone = new THREE.Mesh(shrineStoneGeo, ironMat);
    shrineStone.position.y = 0.75;
    shrineStone.castShadow = true;
    const shrineOrb = new THREE.Mesh(shrineOrbGeo, this.shrineGlowMat);
    shrineOrb.position.y = 1.95;
    shrineG.add(shrineStone, shrineOrb);
    this.group.add(shrineG);

    // 6. Eclipse Rune Monolith at (-26.0, 20.0) on NW moorland outside the moat
    const runeG = new THREE.Group();
    runeG.position.set(-26.0, terrainHeightAt(-26.0, 20.0), 20.0);
    const monoGeo = new THREE.BoxGeometry(0.95, 2.55, 0.45);
    const glyphGeo = new THREE.TorusGeometry(0.28, 0.045, 6, 18);
    this.eclipseRuneMat = new THREE.MeshStandardMaterial({
      color: 0x4a4d5c,
      emissive: 0x201528,
      emissiveIntensity: 0.35,
      roughness: 0.55,
    });
    this.geometries.push(monoGeo, glyphGeo);
    this.materials.push(this.eclipseRuneMat);
    const mono = new THREE.Mesh(monoGeo, ironMat);
    mono.position.y = 1.25;
    mono.castShadow = true;
    const glyph = new THREE.Mesh(glyphGeo, this.eclipseRuneMat);
    glyph.position.set(0, 1.55, 0.26);
    runeG.add(mono, glyph);
    this.group.add(runeG);
  }

  syncWithCampaign(
    campaign: CampaignSaveState,
    brazierWestLit: boolean,
    brazierEastLit: boolean,
    eclipseTotal: boolean,
  ): void {
    // Bloodstain visibility
    if (campaign.droppedAsh && campaign.droppedAsh.amount > 0) {
      const y = terrainHeightAt(campaign.droppedAsh.x, campaign.droppedAsh.z);
      this.bloodstainGroup.position.set(campaign.droppedAsh.x, y, campaign.droppedAsh.z);
      this.bloodstainGroup.visible = true;
    } else {
      this.bloodstainGroup.visible = false;
    }

    // Echo nodes
    const echoes = getAllVisibleEchoes(campaign);
    const wantedIds = new Set(echoes.map((e) => e.id));
    for (const [id, node] of this.echoNodes.entries()) {
      if (!wantedIds.has(id)) {
        this.group.remove(node.group);
        this.echoNodes.delete(id);
      }
    }
    for (const e of echoes) {
      if (!this.echoNodes.has(e.id)) {
        const g = new THREE.Group();
        g.position.set(e.x, terrainHeightAt(e.x, e.z), e.z);
        const orb = new THREE.Mesh(this.echoOrbGeo, this.echoOrbMat);
        orb.position.y = 1.15;
        const ringGeo = new THREE.RingGeometry(0.28, 0.42, 16);
        this.geometries.push(ringGeo);
        const ring = new THREE.Mesh(ringGeo, this.echoRingMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.06;
        g.add(orb, ring);
        this.group.add(g);
        this.echoNodes.set(e.id, { group: g, orb });
      }
    }

    // Puzzle braziers & chest
    const puzzleSolved = campaign.discoveredSecrets.includes('secret-brazier-puzzle');
    this.puzzleWestFlame.visible = brazierWestLit || puzzleSolved;
    this.puzzleEastFlame.visible = brazierEastLit || puzzleSolved;

    const chestOpened = campaign.collectedUniqueRewards.includes('secret_crypt_chest_reward');
    this.chestLidPivot.rotation.x = chestOpened ? -1.18 : 0;
    this.chestGlowMesh.visible = !chestOpened;

    // Shrine & Eclipse Rune visuals
    const shrineDone = campaign.discoveredSecrets.includes('secret-west-shrine');
    this.shrineGlowMat.emissiveIntensity = shrineDone ? 0.35 : 1.7;

    const runeDone = campaign.discoveredSecrets.includes('secret-eclipse-rune');
    if (runeDone) {
      this.eclipseRuneMat.emissive.setHex(0xffb852);
      this.eclipseRuneMat.emissiveIntensity = 1.8;
    } else if (eclipseTotal) {
      this.eclipseRuneMat.emissive.setHex(0xe83b28);
      this.eclipseRuneMat.emissiveIntensity = 2.4;
    } else {
      this.eclipseRuneMat.emissive.setHex(0x282c3d);
      this.eclipseRuneMat.emissiveIntensity = 0.25;
    }
  }

  getNearestPrompt(
    playerX: number,
    playerZ: number,
    campaign: CampaignSaveState,
    brazierWestLit: boolean,
    brazierEastLit: boolean,
    cryptOpen: boolean,
    eclipseTotal: boolean,
  ): ActiveWorldPrompt | null {
    if (campaign.droppedAsh && campaign.droppedAsh.amount > 0) {
      if (Math.hypot(playerX - campaign.droppedAsh.x, playerZ - campaign.droppedAsh.z) <= 2.9) {
        return {
          type: 'bloodstain',
          id: 'bloodstain',
          promptText: `[E] Recuperar ${campaign.droppedAsh.amount} Cinzas Perdidas`,
        };
      }
    }

    for (const sec of SECRET_INTERACTABLES) {
      if (Math.hypot(playerX - sec.x, playerZ - sec.z) > sec.radius) continue;
      if (sec.kind === 'brazier_west' && !brazierWestLit && !campaign.discoveredSecrets.includes('secret-brazier-puzzle')) {
        return { type: 'secret', id: sec.id, promptText: '[E] Acender Braseiro Rúnico Oeste' };
      }
      if (sec.kind === 'brazier_east' && !brazierEastLit && !campaign.discoveredSecrets.includes('secret-brazier-puzzle')) {
        return { type: 'secret', id: sec.id, promptText: '[E] Acender Braseiro Rúnico Leste' };
      }
      if (sec.kind === 'crypt_chest' && cryptOpen && !campaign.collectedUniqueRewards.includes('secret_crypt_chest_reward')) {
        return { type: 'secret', id: sec.id, promptText: '[E] Abrir Arca Antiga da Cripta' };
      }
      if (sec.kind === 'west_shrine' && !campaign.discoveredSecrets.includes('secret-west-shrine')) {
        return { type: 'secret', id: sec.id, promptText: '[E] Rezar no Altar Abandonado' };
      }
      if (sec.kind === 'eclipse_rune') {
        return {
          type: 'secret',
          id: sec.id,
          promptText: eclipseTotal
            ? '[E] Decifrar Runa do Eclipse'
            : '[E] Examinar Monólito Apagado',
        };
      }
    }

    const echoes = getAllVisibleEchoes(campaign);
    for (const e of echoes) {
      if (Math.hypot(playerX - e.x, playerZ - e.z) <= 2.6) {
        return {
          type: 'echo',
          id: e.id,
          promptText: `[E] Examinar ${e.title}`,
        };
      }
    }

    return null;
  }

  update(elapsedTime: number): void {
    if (this.bloodstainGroup.visible) {
      this.bloodstainSprite.position.y = 0.9 + Math.sin(elapsedTime * 3.1) * 0.12;
      this.bloodstainLight.intensity = 4.0 + Math.sin(elapsedTime * 5.2) * 0.9;
    }

    for (const node of this.echoNodes.values()) {
      node.orb.position.y = 1.15 + Math.sin(elapsedTime * 2.6 + node.group.position.x) * 0.14;
    }

    if (this.chestGlowMesh.visible) {
      this.chestGlowMesh.rotation.y = elapsedTime * 1.6;
    }
  }

  updateBillboards(cameraPos: THREE.Vector3, elapsedTime = 0): void {
    if (this.bloodstainGroup.visible) {
      orientBillboardY(this.bloodstainSprite, cameraPos);
    }
    for (const node of this.echoNodes.values()) {
      if (node.group.visible) {
        orientBillboardY(node.orb, cameraPos);
      }
    }
    if (this.puzzleWestFlame.visible || this.puzzleEastFlame.visible) {
      const frame: 0 | 1 = Math.floor(elapsedTime * 7) % 2 === 0 ? 0 : 1;
      if (frame !== this.puzzleFlameFrame) {
        this.puzzleFlameFrame = frame;
        this.puzzleFlameMat.map = getFlameSpriteTexture('rune_blue', frame);
        this.puzzleFlameMat.needsUpdate = true;
      }
      if (this.puzzleWestFlame.visible) orientBillboardY(this.puzzleWestFlame, cameraPos);
      if (this.puzzleEastFlame.visible) orientBillboardY(this.puzzleEastFlame, cameraPos);
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

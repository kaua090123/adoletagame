import { GAME_CONFIG } from '../config';
import type { EndingVariant } from '../campaign/CampaignState';
import { clampNumber, lerpNumber, smoothstep, terrainHeightAt, type Vec3 } from '../math';
import type { CutsceneCameraPose } from './VorgrathCutscene';

export type BiomeShowcaseId = 'volcanic' | 'frozen' | 'swamp' | 'abyss';

export type PostVictoryStage =
  | 'idle'
  | 'vorgrath_fall'
  | 'post_battle_silence'
  | 'soul_birth'
  | 'biome_volcanic'
  | 'biome_frozen'
  | 'biome_swamp'
  | 'biome_abyss'
  | 'city_reaction'
  | 'last_revelation'
  | 'blackout_silence'
  | 'ending_screen'
  | 'completed';

export const POST_VICTORY_STAGE_ORDER: readonly PostVictoryStage[] = [
  'idle',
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
  'completed',
];

export const POST_VICTORY_STAGE_DURATIONS: Record<
  Exclude<PostVictoryStage, 'idle' | 'ending_screen' | 'completed'>,
  number
> = {
  vorgrath_fall: 2.9,
  post_battle_silence: 3.1,
  soul_birth: 3.6,
  biome_volcanic: 3.4,
  biome_frozen: 3.4,
  biome_swamp: 3.4,
  biome_abyss: 4.1,
  city_reaction: 4.4,
  last_revelation: 7.2,
  blackout_silence: 1.55,
};

export interface BiomeShowcaseAnchor {
  id: BiomeShowcaseId;
  soulIndex: number;
  name: string;
  subtitle: string;
  caption: string;
  position: Vec3;
  soulColorHex: number;
  fogHex: number;
  fogDensity: number;
}

export const BIOME_SHOWCASE_ANCHORS: readonly BiomeShowcaseAnchor[] = [
  {
    id: 'volcanic',
    soulIndex: 0,
    name: 'TERRAS VULCÂNICAS',
    subtitle: 'FORJA DAS CORRENTES DE OBSIDIANA',
    caption: 'Um selo ardente desperta sob cinzas e ferro acorrentado',
    position: { x: -290, y: 0, z: -90 },
    soulColorHex: 0xff6d2b,
    fogHex: 0x24110c,
    fogDensity: 0.0135,
  },
  {
    id: 'frozen',
    soulIndex: 1,
    name: 'REINO CONGELADO',
    subtitle: 'CIDADELA DA GEADA ETERNA',
    caption: 'Entre agulhas de gelo e nevasca, algo ancestral abre os olhos',
    position: { x: 290, y: 0, z: -90 },
    soulColorHex: 0x5ee7ff,
    fogHex: 0x101c28,
    fogDensity: 0.0155,
  },
  {
    id: 'swamp',
    soulIndex: 2,
    name: 'PÂNTANO CORROMPIDO',
    subtitle: 'BREJO DOS MANGUES SUBMERSOS',
    caption: 'Raízes e esporos se agitam sob o templo afogado na lama',
    position: { x: -220, y: 0, z: -250 },
    soulColorHex: 0x72e354,
    fogHex: 0x0f1b13,
    fogDensity: 0.0175,
  },
  {
    id: 'abyss',
    soulIndex: 3,
    name: 'ABISMO SOMBRIO',
    subtitle: 'LIMIAR DO ECLIPSE PROFUNDO',
    caption: 'O portal do abismo estremece diante de uma presença velada',
    position: { x: 0, y: 0, z: -310 },
    soulColorHex: 0xc074ff,
    fogHex: 0x090712,
    fogDensity: 0.0145,
  },
];

export interface BossSoulFrame {
  index: number;
  biomeId: BiomeShowcaseId;
  colorHex: number;
  visible: boolean;
  position: Vec3;
  scale: number;
  intensity: number;
}

export interface PantheonCardState {
  visible: boolean;
  isVeiled: boolean;
  opacity: number;
  kicker: string;
  name: string;
  title: string;
  caption: string;
}

export interface RevelationSubtitleState {
  visible: boolean;
  speaker: string;
  text: string;
  opacity: number;
}

export interface EndingRevealState {
  visible: boolean;
  elapsed: number;
  variant: EndingVariant;
  variantTitle: string;
  variantBadge: string;
  narrative1: string;
  narrative2: string;
  emblemOpacity: number;
  titleOpacity: number;
  demoTagOpacity: number;
  narrative1Opacity: number;
  narrative2Opacity: number;
  journeyLineOpacity: number;
  thankYouOpacity: number;
  actionsOpacity: number;
}

export interface BiomeAtmosphereState {
  active: boolean;
  biomeId: BiomeShowcaseId | null;
  fogHex: number;
  fogDensity: number;
  reactionPulse: number;
  abyssClimaxFlash: number;
}

export interface PostVictoryFrameState {
  stage: PostVictoryStage;
  stageProgress: number;
  isPlaying: boolean;
  isEndingScreen: boolean;
  controlsLocked: boolean;
  canSkip: boolean;
  letterboxAmount: number;
  mistDensityBoost: number;
  vorgrathSealGlow: number;
  vorgrathCrackGlow: number;
  silenceWispIntensity: number;
  cityReactionActive: boolean;
  blackoutOpacity: number;
  audioMasterFade: number;
  souls: readonly BossSoulFrame[];
  biomeAtmosphere: BiomeAtmosphereState;
  pantheonCard: PantheonCardState;
  revelationSubtitle: RevelationSubtitleState;
  endingReveal: EndingRevealState;
}

export interface PostVictoryEvents {
  enteredStage: PostVictoryStage | null;
  vorgrathFell: boolean;
  silenceStarted: boolean;
  soulEmergedIndex: number | null;
  biomeCue: BiomeShowcaseId | null;
  abyssClimax: boolean;
  cityBellCue: boolean;
  revelationCue: boolean;
  cutToBlack: boolean;
  enteredEndingScreen: boolean;
  finished: boolean;
}

const EMPTY_PANTHEON_CARD: PantheonCardState = {
  visible: false,
  isVeiled: false,
  opacity: 0,
  kicker: '',
  name: '',
  title: '',
  caption: '',
};

const EMPTY_REVELATION_SUBTITLE: RevelationSubtitleState = {
  visible: false,
  speaker: '',
  text: '',
  opacity: 0,
};

const HIDDEN_ENDING_REVEAL: EndingRevealState = {
  visible: false,
  elapsed: 0,
  variant: 'queda',
  variantTitle: 'FINAL I — A QUEDA',
  variantBadge: 'O Primeiro Deus Caiu',
  narrative1: 'Vorgrath caiu. Mas a morte de um deus não trouxe a paz.',
  narrative2: 'Além das fronteiras conhecidas, outras forças despertam.',
  emblemOpacity: 0,
  titleOpacity: 0,
  demoTagOpacity: 0,
  narrative1Opacity: 0,
  narrative2Opacity: 0,
  journeyLineOpacity: 0,
  thankYouOpacity: 0,
  actionsOpacity: 0,
};

function getEndingVariantCopy(variant: EndingVariant): {
  variantTitle: string;
  variantBadge: string;
  narrative1: string;
  narrative2: string;
} {
  if (variant === 'eclipse') {
    return {
      variantTitle: 'FINAL III — SOB O SOL NEGRO',
      variantBadge: 'Segredos & Eclipse Decifrados',
      narrative1:
        'Vorgrath tombou sob a coroa rubra, e os selos secretos revelaram a cicatriz antiga do Panteão.',
      narrative2:
        'Você contemplou o Eclipse Total e arrancou segredos proibidos; o próximo guardião já conhece seu nome.',
    };
  }
  if (variant === 'ecos') {
    return {
      variantTitle: 'FINAL II — A VIGÍLIA DOS ECOS',
      variantBadge: 'Ecos & Memórias Preservadas',
      narrative1:
        'Vorgrath caiu, mas os ecos da floresta e o testemunho de Cinzavale permanecem vivos na sua lâmina.',
      narrative2:
        'Cada ruína decifrada ecoa além da fenda no horizonte — outras forças antigas aguardam seu avanço.',
    };
  }
  return {
    variantTitle: 'FINAL I — A QUEDA DO GUARDIÃO',
    variantBadge: 'Capítulo I Concluído',
    narrative1: 'Vorgrath caiu. Mas a morte de um deus não trouxe a paz.',
    narrative2: 'Além das fronteiras conhecidas, outras forças despertam.',
  };
}

function bezierPoint(p0: Vec3, p1: Vec3, p2: Vec3, t: number): Vec3 {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    z: u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z,
  };
}

/**
 * Deterministic multi-phase cinematic controller for Post-Vorgrath Finale:
 * 1. Vorgrath's Fall (weighted crash onto clearing floor)
 * 2. Silence after Battle (moonlit contemplation, rising wisps)
 * 3. Birth of 4 Boss Souls erupting skyward along divergent arcs
 * 4. Distant Biome Omens (Volcanic, Frozen, Swamp, Dark Abyss veiled silhouettes)
 * 5. World Reaction in Cidade de Cinzavale (bell tolls, citizens & wanderer gaze north)
 * 6. Last Revelation back in the clearing ("Um guardião caiu. Os outros sentiram.")
 * 7. Blackout & Silence -> Monumental Demo Ending Screen
 */
export class PostVictoryCutsceneController {
  private stage: PostVictoryStage = 'idle';
  private stageElapsed = 0;
  private endingElapsed = 0;
  private endingVariant: EndingVariant = 'queda';
  private skippable = false;

  private savedCamera: CutsceneCameraPose = {
    position: { x: 0, y: 3.5, z: GAME_CONFIG.boss.arenaZ + 12 },
    lookAt: { x: 0, y: 1.8, z: GAME_CONFIG.boss.arenaZ + 4 },
    fov: GAME_CONFIG.camera.fov,
  };
  private bossPos: Vec3 = {
    x: GAME_CONFIG.boss.arenaX,
    y: terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ),
    z: GAME_CONFIG.boss.arenaZ,
  };
  private playerPos: Vec3 = {
    x: 0,
    y: terrainHeightAt(0, GAME_CONFIG.boss.arenaZ + 10),
    z: GAME_CONFIG.boss.arenaZ + 10,
  };

  private fallCueFired = false;
  private silenceCueFired = false;
  private emergedSoulCount = 0;
  private biomeCueFired = new Set<BiomeShowcaseId>();
  private abyssClimaxFired = false;
  private cityBellCueFired = false;
  private revelationCueFired = false;

  get currentStage(): PostVictoryStage {
    return this.stage;
  }

  get isPlaying(): boolean {
    return this.stage !== 'idle' && this.stage !== 'completed';
  }

  get isEndingScreen(): boolean {
    return this.stage === 'ending_screen';
  }

  setEndingVariant(variant: EndingVariant): void {
    this.endingVariant = variant;
  }

  start(
    savedCamera: CutsceneCameraPose,
    bossPos: Vec3,
    playerPos: Vec3,
    options?: { endingVariant?: EndingVariant; allowSkip?: boolean },
  ): boolean {
    if (this.isPlaying) return false;
    this.savedCamera = {
      position: { ...savedCamera.position },
      lookAt: { ...savedCamera.lookAt },
      fov: savedCamera.fov,
    };
    this.bossPos = { ...bossPos };
    this.playerPos = { ...playerPos };
    this.endingVariant = options?.endingVariant ?? 'queda';
    this.skippable = options?.allowSkip ?? false;
    this.stage = 'vorgrath_fall';
    this.stageElapsed = 0;
    this.endingElapsed = 0;
    this.fallCueFired = false;
    this.silenceCueFired = false;
    this.emergedSoulCount = 0;
    this.biomeCueFired.clear();
    this.abyssClimaxFired = false;
    this.cityBellCueFired = false;
    this.revelationCueFired = false;
    return true;
  }

  /**
   * Skips directly to the monumental ending screen cleanly when replaying or already unlocked.
   */
  skipToEndingScreen(force = false): boolean {
    if (!this.isPlaying || this.stage === 'ending_screen') return false;
    if (!force && !this.skippable) return false;
    this.stage = 'ending_screen';
    this.stageElapsed = 0;
    this.endingElapsed = 0;
    return true;
  }

  finishToExplore(): boolean {
    if (this.stage !== 'ending_screen' && !this.isPlaying) return false;
    this.stage = 'completed';
    this.stageElapsed = 0;
    return true;
  }

  exitToMenu(): void {
    this.reset();
  }

  reset(): void {
    this.stage = 'idle';
    this.stageElapsed = 0;
    this.endingElapsed = 0;
    this.fallCueFired = false;
    this.silenceCueFired = false;
    this.emergedSoulCount = 0;
    this.biomeCueFired.clear();
    this.abyssClimaxFired = false;
    this.cityBellCueFired = false;
    this.revelationCueFired = false;
    this.skippable = false;
  }

  update(rawDt: number): {
    frame: PostVictoryFrameState;
    events: PostVictoryEvents;
  } {
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    let enteredStage: PostVictoryStage | null = null;
    let vorgrathFell = false;
    let silenceStarted = false;
    let soulEmergedIndex: number | null = null;
    let biomeCue: BiomeShowcaseId | null = null;
    let abyssClimax = false;
    let cityBellCue = false;
    let revelationCue = false;
    let cutToBlack = false;
    let enteredEndingScreen = false;

    if (this.stage === 'ending_screen') {
      this.endingElapsed += dt;
    } else if (this.stage !== 'idle' && this.stage !== 'completed') {
      const duration = POST_VICTORY_STAGE_DURATIONS[this.stage];
      this.stageElapsed += dt;

      if (this.stage === 'vorgrath_fall' && !this.fallCueFired && this.stageElapsed >= 0.12) {
        this.fallCueFired = true;
        vorgrathFell = true;
      }

      if (this.stage === 'post_battle_silence' && !this.silenceCueFired && this.stageElapsed >= 0.1) {
        this.silenceCueFired = true;
        silenceStarted = true;
      }

      if (this.stage === 'soul_birth') {
        const thresholds = [0.22, 0.64, 1.06, 1.48];
        if (
          this.emergedSoulCount < thresholds.length &&
          this.stageElapsed >= thresholds[this.emergedSoulCount]
        ) {
          soulEmergedIndex = this.emergedSoulCount;
          this.emergedSoulCount++;
        }
      }

      if (
        this.stage === 'biome_volcanic' &&
        !this.biomeCueFired.has('volcanic') &&
        this.stageElapsed >= 1.15
      ) {
        this.biomeCueFired.add('volcanic');
        biomeCue = 'volcanic';
      } else if (
        this.stage === 'biome_frozen' &&
        !this.biomeCueFired.has('frozen') &&
        this.stageElapsed >= 1.15
      ) {
        this.biomeCueFired.add('frozen');
        biomeCue = 'frozen';
      } else if (
        this.stage === 'biome_swamp' &&
        !this.biomeCueFired.has('swamp') &&
        this.stageElapsed >= 1.15
      ) {
        this.biomeCueFired.add('swamp');
        biomeCue = 'swamp';
      } else if (this.stage === 'biome_abyss') {
        if (!this.biomeCueFired.has('abyss') && this.stageElapsed >= 1.0) {
          this.biomeCueFired.add('abyss');
          biomeCue = 'abyss';
        }
        if (!this.abyssClimaxFired && this.stageElapsed >= 3.05) {
          this.abyssClimaxFired = true;
          abyssClimax = true;
        }
      } else if (
        this.stage === 'city_reaction' &&
        !this.cityBellCueFired &&
        this.stageElapsed >= 0.45
      ) {
        this.cityBellCueFired = true;
        cityBellCue = true;
      } else if (
        this.stage === 'last_revelation' &&
        !this.revelationCueFired &&
        this.stageElapsed >= 0.35
      ) {
        this.revelationCueFired = true;
        revelationCue = true;
      }

      if (this.stageElapsed >= duration) {
        this.stageElapsed -= duration;
        const nextIdx = POST_VICTORY_STAGE_ORDER.indexOf(this.stage) + 1;
        this.stage = POST_VICTORY_STAGE_ORDER[nextIdx] ?? 'completed';
        enteredStage = this.stage;
        if (this.stage === 'blackout_silence') {
          cutToBlack = true;
        } else if (this.stage === 'ending_screen') {
          this.stageElapsed = 0;
          this.endingElapsed = 0;
          enteredEndingScreen = true;
        }
      }
    }

    return {
      frame: this.getFrameState(),
      events: {
        enteredStage,
        vorgrathFell,
        silenceStarted,
        soulEmergedIndex,
        biomeCue,
        abyssClimax,
        cityBellCue,
        revelationCue,
        cutToBlack,
        enteredEndingScreen,
        finished: this.stage === 'completed',
      },
    };
  }

  private stageProgressValue(): number {
    if (
      this.stage === 'idle' ||
      this.stage === 'ending_screen' ||
      this.stage === 'completed'
    ) {
      return 1;
    }
    return clampNumber(
      this.stageElapsed / POST_VICTORY_STAGE_DURATIONS[this.stage],
      0,
      1,
    );
  }

  private buildSoulFrames(p: number): BossSoulFrame[] {
    const origin: Vec3 = {
      x: this.bossPos.x,
      y: this.bossPos.y + 1.35,
      z: this.bossPos.z,
    };

    const souls: BossSoulFrame[] = [];
    for (let i = 0; i < BIOME_SHOWCASE_ANCHORS.length; i++) {
      const anchor = BIOME_SHOWCASE_ANCHORS[i];
      const gateTarget: Vec3 = {
        x: anchor.position.x,
        y: anchor.position.y + 4.8,
        z: anchor.position.z - 2.0,
      };
      let visible = false;
      let position: Vec3 = { ...origin };
      let scale = 1;
      let intensity = 0;

      if (this.stage === 'soul_birth') {
        const spawnStart = i * 0.1;
        if (p >= spawnStart) {
          visible = true;
          const localP = clampNumber((p - spawnStart) / (1 - spawnStart), 0, 1);
          const orbitPhase = localP * Math.PI * 2.6 + i * (Math.PI * 0.5);
          if (localP < 0.58) {
            const rise = smoothstep(0, 0.58, localP);
            const radius = lerpNumber(0.5, 3.2, rise);
            position = {
              x: origin.x + Math.cos(orbitPhase) * radius,
              y: origin.y + rise * 7.8,
              z: origin.z + Math.sin(orbitPhase) * radius,
            };
            scale = lerpNumber(0.35, 1.05, rise);
            intensity = lerpNumber(0.4, 1.35, rise);
          } else {
            const splitT = smoothstep(0.58, 1.0, localP);
            const dirX = anchor.position.x - origin.x;
            const dirZ = anchor.position.z - origin.z;
            const len = Math.hypot(dirX, dirZ) || 1;
            const nx = dirX / len;
            const nz = dirZ / len;
            const startSpiral: Vec3 = {
              x: origin.x + Math.cos(orbitPhase) * 3.2,
              y: origin.y + 7.8,
              z: origin.z + Math.sin(orbitPhase) * 3.2,
            };
            position = {
              x: lerpNumber(startSpiral.x, origin.x + nx * 28, splitT),
              y: lerpNumber(startSpiral.y, 13.5 + i * 1.1, splitT),
              z: lerpNumber(startSpiral.z, origin.z + nz * 28, splitT),
            };
            scale = 1.08;
            intensity = 1.4;
          }
        }
      } else if (this.stage === `biome_${anchor.id}`) {
        visible = p < 0.72;
        const approachT = smoothstep(0, 0.68, p);
        const entryStart: Vec3 = {
          x: anchor.position.x + (i === 1 ? -14 : i === 0 ? 14 : 6),
          y: anchor.position.y + 13.5,
          z: anchor.position.z + 26,
        };
        const control: Vec3 = {
          x: lerpNumber(entryStart.x, gateTarget.x, 0.5) + (i % 2 === 0 ? -4 : 4),
          y: anchor.position.y + 10.5,
          z: lerpNumber(entryStart.z, gateTarget.z, 0.5),
        };
        position = bezierPoint(entryStart, control, gateTarget, approachT);
        scale = p > 0.54 ? lerpNumber(1.15, 0.25, smoothstep(0.54, 0.72, p)) : 1.15;
        intensity = p > 0.52 ? 1.8 : 1.35;
      }

      souls.push({
        index: i,
        biomeId: anchor.id,
        colorHex: anchor.soulColorHex,
        visible,
        position,
        scale,
        intensity,
      });
    }
    return souls;
  }

  private buildRevelationSubtitle(tSec: number): RevelationSubtitleState {
    if (this.stage !== 'last_revelation') return EMPTY_REVELATION_SUBTITLE;

    if (tSec >= 0.3 && tSec < 2.45) {
      const fadeIn = smoothstep(0.3, 0.6, tSec);
      const fadeOut = 1 - smoothstep(2.15, 2.45, tSec);
      return {
        visible: true,
        speaker: 'VOZ DO PANTEÃO',
        text: '“Um guardião caiu. Os outros sentiram.”',
        opacity: Math.min(fadeIn, fadeOut),
      };
    }

    if (tSec >= 2.65 && tSec < 4.95) {
      const fadeIn = smoothstep(2.65, 2.95, tSec);
      const fadeOut = 1 - smoothstep(4.65, 4.95, tSec);
      return {
        visible: true,
        speaker: 'VOZ DO PANTEÃO',
        text: '“A queda de um deus não trouxe a salvação.”',
        opacity: Math.min(fadeIn, fadeOut),
      };
    }

    if (tSec >= 5.15 && tSec < 7.05) {
      const fadeIn = smoothstep(5.15, 5.45, tSec);
      const fadeOut = 1 - smoothstep(6.75, 7.05, tSec);
      let suffix = '“Ela apenas anunciou o próximo.”';
      if (this.endingVariant === 'eclipse') {
        suffix = '“Ela apenas anunciou o próximo — e o Sol Negro o vigia.”';
      } else if (this.endingVariant === 'ecos') {
        suffix = '“Ela apenas anunciou o próximo. Os ecos guardam seu passo.”';
      }
      return {
        visible: true,
        speaker: 'VOZ DO PANTEÃO',
        text: suffix,
        opacity: Math.min(fadeIn, fadeOut),
      };
    }

    return EMPTY_REVELATION_SUBTITLE;
  }

  getFrameState(): PostVictoryFrameState {
    const isPlaying = this.isPlaying;
    const isEndingScreen = this.stage === 'ending_screen';
    const p = this.stageProgressValue();

    let letterboxAmount = 0;
    if (this.stage === 'vorgrath_fall') {
      letterboxAmount = smoothstep(0, 0.3, p);
    } else if (
      this.stage === 'blackout_silence' ||
      this.stage === 'ending_screen' ||
      this.stage === 'idle' ||
      this.stage === 'completed'
    ) {
      letterboxAmount = 0;
    } else if (isPlaying) {
      letterboxAmount = 1;
    }

    // Crack glow across Vorgrath's defeated body before & during soul birth
    let vorgrathCrackGlow = 0;
    let silenceWispIntensity = 0;
    if (this.stage === 'vorgrath_fall') {
      vorgrathCrackGlow = smoothstep(0.22, 0.95, p) * 0.45;
    } else if (this.stage === 'post_battle_silence') {
      vorgrathCrackGlow = lerpNumber(0.25, 0.85, smoothstep(0.35, 1.0, p));
      silenceWispIntensity = smoothstep(0.15, 0.95, p);
    } else if (this.stage === 'soul_birth') {
      vorgrathCrackGlow = 1 - smoothstep(0.45, 0.95, p) * 0.75;
      silenceWispIntensity = 1 - smoothstep(0.2, 0.85, p);
    }

    const activeBiome = BIOME_SHOWCASE_ANCHORS.find(
      (a) => this.stage === `biome_${a.id}`,
    );

    const cardOpacity =
      p < 0.14
        ? smoothstep(0, 0.14, p)
        : p > 0.86
          ? 1 - smoothstep(0.86, 1.0, p)
          : 1;

    let pantheonCard: PantheonCardState = EMPTY_PANTHEON_CARD;
    if (this.stage === 'soul_birth' && p > 0.18) {
      const birthOpacity =
        p < 0.3 ? smoothstep(0.18, 0.3, p) : 1 - smoothstep(0.85, 1.0, p);
      pantheonCard = {
        visible: true,
        isVeiled: false,
        opacity: birthOpacity,
        kicker: 'O CORPO SE FENDE',
        name: 'ALMAS LIBERTAS',
        title: 'QUATRO FRAGMENTOS DO PANTEÃO',
        caption: 'Dos restos de Vorgrath, forças dispersas partem além da clareira',
      };
    } else if (activeBiome) {
      pantheonCard = {
        visible: true,
        isVeiled: true,
        opacity: cardOpacity,
        kicker: 'PRESSÁGIO ALÉM DA CLAREIRA',
        name: activeBiome.name,
        title: activeBiome.subtitle,
        caption: activeBiome.caption,
      };
    } else if (this.stage === 'city_reaction') {
      pantheonCard = {
        visible: true,
        isVeiled: false,
        opacity: cardOpacity,
        kicker: 'SUL DA FLORESTA · O ECO DO REINO',
        name: GAME_CONFIG.city.name.toUpperCase(),
        title: 'OS SINOS DE CINZAVALE BADALAM',
        caption: 'Moradores e vigias erguem o olhar para a fenda que se abre no horizonte norte',
      };
    }

    let reactionPulse = 0;
    let abyssClimaxFlash = 0;
    if (activeBiome) {
      if (activeBiome.id === 'abyss') {
        reactionPulse = smoothstep(0.25, 0.78, p);
        if (p >= 0.72) {
          const flashP = clampNumber((p - 0.72) / 0.28, 0, 1);
          abyssClimaxFlash = Math.sin(flashP * Math.PI);
        }
      } else {
        reactionPulse = smoothstep(0.32, 0.85, p);
      }
    }

    const biomeAtmosphere: BiomeAtmosphereState = activeBiome
      ? {
          active: true,
          biomeId: activeBiome.id,
          fogHex: activeBiome.fogHex,
          fogDensity: activeBiome.fogDensity,
          reactionPulse,
          abyssClimaxFlash,
        }
      : {
          active: false,
          biomeId: null,
          fogHex: GAME_CONFIG.atmosphere.fogHex,
          fogDensity: GAME_CONFIG.atmosphere.fogDensity,
          reactionPulse: 0,
          abyssClimaxFlash: 0,
        };

    // Hard cut to black & smooth audio fade to silence after final revelation
    const blackoutOpacity =
      this.stage === 'blackout_silence' || this.stage === 'ending_screen' ? 1 : 0;
    const audioMasterFade =
      this.stage === 'blackout_silence'
        ? clampNumber(1 - smoothstep(0, 0.82, p), 0, 1)
        : this.stage === 'ending_screen'
          ? 0
          : 1;

    // Staggered sequential reveal on Ending Screen (strict order; "OBRIGADO POR JOGAR!" LAST text!)
    let endingReveal: EndingRevealState = HIDDEN_ENDING_REVEAL;
    if (isEndingScreen) {
      const e = this.endingElapsed;
      const copy = getEndingVariantCopy(this.endingVariant);
      endingReveal = {
        visible: true,
        elapsed: e,
        variant: this.endingVariant,
        variantTitle: copy.variantTitle,
        variantBadge: copy.variantBadge,
        narrative1: copy.narrative1,
        narrative2: copy.narrative2,
        emblemOpacity: smoothstep(0.15, 0.85, e),
        titleOpacity: smoothstep(0.35, 1.1, e),
        demoTagOpacity: smoothstep(1.15, 1.85, e),
        narrative1Opacity: smoothstep(2.05, 2.85, e),
        narrative2Opacity: smoothstep(3.05, 3.85, e),
        journeyLineOpacity: smoothstep(4.15, 4.95, e),
        thankYouOpacity: smoothstep(5.35, 6.25, e),
        actionsOpacity: smoothstep(6.65, 7.35, e),
      };
    }

    return {
      stage: this.stage,
      stageProgress: p,
      isPlaying,
      isEndingScreen,
      controlsLocked: isPlaying,
      canSkip: isPlaying && !isEndingScreen && this.skippable,
      letterboxAmount,
      mistDensityBoost:
        this.stage === 'soul_birth' || this.stage === 'post_battle_silence' ? 0.0022 : 0,
      vorgrathSealGlow: this.stage === 'completed' ? 1 : 0,
      vorgrathCrackGlow,
      silenceWispIntensity,
      cityReactionActive: this.stage === 'city_reaction',
      blackoutOpacity,
      audioMasterFade,
      souls: this.buildSoulFrames(p),
      biomeAtmosphere,
      pantheonCard,
      revelationSubtitle: this.buildRevelationSubtitle(this.stageElapsed),
      endingReveal,
    };
  }

  computeCamera(): CutsceneCameraPose {
    const p = this.stageProgressValue();
    const s = smoothstep(0, 1, p);

    const bx = this.bossPos.x;
    const by = this.bossPos.y;
    const bz = this.bossPos.z;

    let pose: CutsceneCameraPose;

    switch (this.stage) {
      case 'vorgrath_fall': {
        pose = {
          position: {
            x: lerpNumber(this.savedCamera.position.x, bx + 6.4, s),
            y: lerpNumber(this.savedCamera.position.y, by + 2.85, s),
            z: lerpNumber(this.savedCamera.position.z, bz + 9.2, s),
          },
          lookAt: {
            x: lerpNumber(this.savedCamera.lookAt.x, bx, s),
            y: lerpNumber(this.savedCamera.lookAt.y, by + 1.15, s),
            z: lerpNumber(this.savedCamera.lookAt.z, bz, s),
          },
          fov: lerpNumber(this.savedCamera.fov, 46, s),
        };
        break;
      }

      case 'post_battle_silence': {
        const orbit = lerpNumber(0.48, 0.96, s);
        const radius = lerpNumber(9.8, 11.4, s);
        pose = {
          position: {
            x: bx + Math.sin(orbit) * radius,
            y: by + lerpNumber(2.9, 3.6, s),
            z: bz + Math.cos(orbit) * radius,
          },
          lookAt: {
            x: lerpNumber(bx, (bx + this.playerPos.x) * 0.5, s * 0.5),
            y: by + lerpNumber(1.1, 1.45, s),
            z: lerpNumber(bz, (bz + this.playerPos.z) * 0.5, s * 0.4),
          },
          fov: lerpNumber(46, 43, s),
        };
        break;
      }

      case 'soul_birth': {
        const orbitAngle = lerpNumber(0.32, -0.58, s);
        const radius = lerpNumber(9.8, 17.5, s);
        pose = {
          position: {
            x: bx + Math.sin(orbitAngle) * radius,
            y: by + lerpNumber(3.2, 14.5, s),
            z: bz + Math.cos(orbitAngle) * radius,
          },
          lookAt: {
            x: bx,
            y: by + lerpNumber(1.4, 7.6, s),
            z: bz,
          },
          fov: lerpNumber(46, 56, s),
        };
        break;
      }

      case 'biome_volcanic': {
        const a = BIOME_SHOWCASE_ANCHORS[0].position;
        pose = {
          position: {
            x: lerpNumber(a.x + 11.5, a.x + 2.4, s),
            y: lerpNumber(9.2, 5.2, s),
            z: lerpNumber(a.z + 24.0, a.z + 15.2, s),
          },
          lookAt: {
            x: a.x,
            y: lerpNumber(4.4, 5.8, s),
            z: a.z - 2.0,
          },
          fov: lerpNumber(52, 46, s),
        };
        break;
      }

      case 'biome_frozen': {
        const a = BIOME_SHOWCASE_ANCHORS[1].position;
        pose = {
          position: {
            x: lerpNumber(a.x - 10.5, a.x - 1.8, s),
            y: lerpNumber(10.0, 5.4, s),
            z: lerpNumber(a.z + 25.0, a.z + 15.6, s),
          },
          lookAt: {
            x: a.x,
            y: lerpNumber(4.8, 6.2, s),
            z: a.z - 2.0,
          },
          fov: lerpNumber(52, 46, s),
        };
        break;
      }

      case 'biome_swamp': {
        const a = BIOME_SHOWCASE_ANCHORS[2].position;
        pose = {
          position: {
            x: lerpNumber(a.x + 9.0, a.x + 1.2, s),
            y: lerpNumber(8.2, 4.1, s),
            z: lerpNumber(a.z + 23.0, a.z + 14.2, s),
          },
          lookAt: {
            x: a.x,
            y: lerpNumber(3.4, 4.8, s),
            z: a.z - 1.5,
          },
          fov: lerpNumber(50, 46, s),
        };
        break;
      }

      case 'biome_abyss': {
        const a = BIOME_SHOWCASE_ANCHORS[3].position;
        const pushFast = smoothstep(0.68, 1.0, p);
        pose = {
          position: {
            x: lerpNumber(a.x - 5.5, a.x, s),
            y: lerpNumber(9.5, 5.4, s),
            z: lerpNumber(a.z + 26.5, a.z + 11.8 - pushFast * 3.4, s),
          },
          lookAt: {
            x: a.x,
            y: lerpNumber(4.6, 6.2, s),
            z: a.z - 3.0,
          },
          fov: lerpNumber(54, 42, s),
        };
        break;
      }

      case 'city_reaction': {
        const cx = GAME_CONFIG.city.x;
        const cz = GAME_CONFIG.city.z;
        const cy = terrainHeightAt(cx, cz);
        // Swoop over Cinzavale fountain, bell tower & villagers gazing toward northern horizon fissure
        pose = {
          position: {
            x: lerpNumber(cx + 15.5, cx + 2.0, s),
            y: cy + lerpNumber(8.2, 5.4, s),
            z: lerpNumber(cz + 12.0, cz - 12.0, s),
          },
          lookAt: {
            x: lerpNumber(cx, 0, s * 0.65),
            y: cy + lerpNumber(2.8, 9.5, s),
            z: lerpNumber(cz - 10.0, GAME_CONFIG.landmark.z - 22, smoothstep(0.35, 1.0, s)),
          },
          fov: lerpNumber(50, 54, s),
        };
        break;
      }

      case 'last_revelation': {
        // Return behind the solitary warrior in the clearing, then slowly tilt toward the northern horizon fissure
        const px = this.playerPos.x;
        const py = this.playerPos.y;
        const pz = this.playerPos.z;
        const horizonLook = smoothstep(0.36, 0.92, p);
        pose = {
          position: {
            x: lerpNumber(px - 3.2, px + 1.6, s),
            y: py + lerpNumber(2.3, 3.1, s),
            z: pz + lerpNumber(5.2, 4.4, s),
          },
          lookAt: {
            x: lerpNumber(bx, 0, horizonLook),
            y: lerpNumber(py + 1.6, 15.5, horizonLook),
            z: lerpNumber(bz, GAME_CONFIG.landmark.z - 30, horizonLook),
          },
          fov: lerpNumber(44, 49, s),
        };
        break;
      }

      default:
        return {
          position: { ...this.savedCamera.position },
          lookAt: { ...this.savedCamera.lookAt },
          fov: this.savedCamera.fov,
        };
    }

    if (
      this.stage === 'vorgrath_fall' ||
      this.stage === 'post_battle_silence' ||
      this.stage === 'soul_birth' ||
      this.stage === 'city_reaction' ||
      this.stage === 'last_revelation'
    ) {
      const groundClear = terrainHeightAt(pose.position.x, pose.position.z) + 0.85;
      if (pose.position.y < groundClear) {
        pose.position.y = groundClear;
      }
    }
    return pose;
  }
}

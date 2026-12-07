import { GAME_CONFIG } from '../config';
import { clampNumber, lerpNumber, smoothstep, terrainHeightAt, type Vec3 } from '../math';
import type { CutsceneCameraPose } from './VorgrathCutscene';

export type BiomeShowcaseId = 'volcanic' | 'frozen' | 'swamp' | 'abyss';

export type PostVictoryStage =
  | 'idle'
  | 'vorgrath_fall'
  | 'soul_birth'
  | 'biome_volcanic'
  | 'biome_frozen'
  | 'biome_swamp'
  | 'biome_abyss'
  | 'blackout_silence'
  | 'ending_screen'
  | 'completed';

export const POST_VICTORY_STAGE_ORDER: readonly PostVictoryStage[] = [
  'idle',
  'vorgrath_fall',
  'soul_birth',
  'biome_volcanic',
  'biome_frozen',
  'biome_swamp',
  'biome_abyss',
  'blackout_silence',
  'ending_screen',
  'completed',
];

export const POST_VICTORY_STAGE_DURATIONS: Record<
  Exclude<PostVictoryStage, 'idle' | 'ending_screen' | 'completed'>,
  number
> = {
  vorgrath_fall: 2.6,
  soul_birth: 3.4,
  biome_volcanic: 3.4,
  biome_frozen: 3.4,
  biome_swamp: 3.4,
  biome_abyss: 4.1,
  blackout_silence: 1.45,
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
    position: { x: -102, y: 0, z: -24 },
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
    position: { x: 102, y: 0, z: -24 },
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
    position: { x: -68, y: 0, z: -92 },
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
    position: { x: 0, y: 0, z: -122 },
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

export interface EndingRevealState {
  visible: boolean;
  elapsed: number;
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
  letterboxAmount: number;
  mistDensityBoost: number;
  vorgrathSealGlow: number;
  vorgrathCrackGlow: number;
  blackoutOpacity: number;
  audioMasterFade: number;
  souls: readonly BossSoulFrame[];
  biomeAtmosphere: BiomeAtmosphereState;
  pantheonCard: PantheonCardState;
  endingReveal: EndingRevealState;
}

export interface PostVictoryEvents {
  enteredStage: PostVictoryStage | null;
  vorgrathFell: boolean;
  soulEmergedIndex: number | null;
  biomeCue: BiomeShowcaseId | null;
  abyssClimax: boolean;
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

const HIDDEN_ENDING_REVEAL: EndingRevealState = {
  visible: false,
  elapsed: 0,
  emblemOpacity: 0,
  titleOpacity: 0,
  demoTagOpacity: 0,
  narrative1Opacity: 0,
  narrative2Opacity: 0,
  journeyLineOpacity: 0,
  thankYouOpacity: 0,
  actionsOpacity: 0,
};

function bezierPoint(p0: Vec3, p1: Vec3, p2: Vec3, t: number): Vec3 {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    z: u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z,
  };
}

/**
 * Deterministic state machine for the Post-Vorgrath Ending Cutscene & Monumental Demo Ending Screen:
 * 1. Vorgrath's Fall (body grounded on clearing floor, cracks glowing)
 * 2. Birth of 4 Boss Souls erupting from Vorgrath's body and splitting skyward
 * 3. Biome Journey across Volcanic Lands, Frozen Kingdom, Corrupted Swamp, Dark Abyss
 *    (structures shake & reveal strictly veiled silhouettes / eyes / chains — never full models)
 * 4. Hard Cut to Black & Silence
 * 5. Staggered Demo Ending Screen culminating in "OBRIGADO POR JOGAR!"
 */
export class PostVictoryCutsceneController {
  private stage: PostVictoryStage = 'idle';
  private stageElapsed = 0;
  private endingElapsed = 0;

  private savedCamera: CutsceneCameraPose = {
    position: { x: 0, y: 3.5, z: -14 },
    lookAt: { x: 0, y: 1.8, z: -22 },
    fov: GAME_CONFIG.camera.fov,
  };
  private bossPos: Vec3 = {
    x: GAME_CONFIG.boss.arenaX,
    y: terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ),
    z: GAME_CONFIG.boss.arenaZ,
  };
  private playerPos: Vec3 = {
    x: 0,
    y: terrainHeightAt(0, -18),
    z: -18,
  };

  private fallCueFired = false;
  private emergedSoulCount = 0;
  private biomeCueFired = new Set<BiomeShowcaseId>();
  private abyssClimaxFired = false;

  get currentStage(): PostVictoryStage {
    return this.stage;
  }

  get isPlaying(): boolean {
    return this.stage !== 'idle' && this.stage !== 'completed';
  }

  get isEndingScreen(): boolean {
    return this.stage === 'ending_screen';
  }

  start(
    savedCamera: CutsceneCameraPose,
    bossPos: Vec3,
    playerPos: Vec3,
  ): boolean {
    if (this.isPlaying) return false;
    this.savedCamera = {
      position: { ...savedCamera.position },
      lookAt: { ...savedCamera.lookAt },
      fov: savedCamera.fov,
    };
    this.bossPos = { ...bossPos };
    this.playerPos = { ...playerPos };
    this.stage = 'vorgrath_fall';
    this.stageElapsed = 0;
    this.endingElapsed = 0;
    this.fallCueFired = false;
    this.emergedSoulCount = 0;
    this.biomeCueFired.clear();
    this.abyssClimaxFired = false;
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
    this.emergedSoulCount = 0;
    this.biomeCueFired.clear();
    this.abyssClimaxFired = false;
  }

  update(rawDt: number): {
    frame: PostVictoryFrameState;
    events: PostVictoryEvents;
  } {
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    let enteredStage: PostVictoryStage | null = null;
    let vorgrathFell = false;
    let soulEmergedIndex: number | null = null;
    let biomeCue: BiomeShowcaseId | null = null;
    let abyssClimax = false;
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

      if (this.stage === 'soul_birth') {
        const thresholds = [0.22, 0.62, 1.02, 1.42];
        while (
          this.emergedSoulCount < thresholds.length &&
          this.stageElapsed >= thresholds[this.emergedSoulCount]
        ) {
          soulEmergedIndex = this.emergedSoulCount;
          this.emergedSoulCount++;
          break;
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
        soulEmergedIndex,
        biomeCue,
        abyssClimax,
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
            // Spiral emergence upward out of Vorgrath's body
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
            // Split outward in distinct radial directions toward the 4 biomes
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
              x: lerpNumber(startSpiral.x, origin.x + nx * 26, splitT),
              y: lerpNumber(startSpiral.y, 13.5 + i * 1.1, splitT),
              z: lerpNumber(startSpiral.z, origin.z + nz * 26, splitT),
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
    if (this.stage === 'vorgrath_fall') {
      vorgrathCrackGlow = smoothstep(0.22, 0.95, p) * 0.9;
    } else if (this.stage === 'soul_birth') {
      vorgrathCrackGlow = 1 - smoothstep(0.45, 0.95, p) * 0.75;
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

    // Hard cut to black & smooth audio fade to silence after Abyss climax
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
      endingReveal = {
        visible: true,
        elapsed: e,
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
      letterboxAmount,
      mistDensityBoost: this.stage === 'soul_birth' ? 0.002 : 0,
      vorgrathSealGlow: this.stage === 'completed' ? 1 : 0,
      vorgrathCrackGlow,
      blackoutOpacity,
      audioMasterFade,
      souls: this.buildSoulFrames(p),
      biomeAtmosphere,
      pantheonCard,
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

      default:
        return {
          position: { ...this.savedCamera.position },
          lookAt: { ...this.savedCamera.lookAt },
          fov: this.savedCamera.fov,
        };
    }

    if (this.stage === 'vorgrath_fall' || this.stage === 'soul_birth') {
      const groundClear = terrainHeightAt(pose.position.x, pose.position.z) + 0.85;
      if (pose.position.y < groundClear) {
        pose.position.y = groundClear;
      }
    }
    return pose;
  }
}

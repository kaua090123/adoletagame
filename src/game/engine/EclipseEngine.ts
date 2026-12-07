import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GAME_CONFIG, type GameScreenState, type WorldObstacle } from '../config';
import {
  clampCameraDistance,
  clampCameraPitch,
  clampNumber,
  clampSensitivity,
  computeCameraAimYaw,
  computeCameraPosition,
  computeCameraRelativeMoveDirection,
  dampAngle,
  dampNumber,
  lerpNumber,
  normalizeAngle,
  resolveCircleObstacles,
  terrainHeightAt,
} from '../math';
import { InputManager } from '../input/InputManager';
import { createProceduralTextureSet, type ProceduralTextureSet } from './TextureFactory';
import { WarriorModel } from '../entities/WarriorModel';
import { VorgrathModel } from '../entities/VorgrathModel';
import { DarkFantasyWorld } from '../world/DarkFantasyWorld';
import {
  VorgrathCutsceneController,
  type CutsceneFrameState,
  type CutsceneStage,
} from '../cutscene/VorgrathCutscene';
import {
  PostVictoryCutsceneController,
  type EndingRevealState,
  type PantheonCardState,
  type PostVictoryFrameState,
} from '../cutscene/PostVictoryCutscene';
import {
  PlayerIdleInteractionController,
  type IdleInteractionStage,
} from '../player/PlayerIdleInteraction';
import { BiomeShowcaseVistas } from '../world/BiomeShowcaseVistas';
import { PlayerCombatState, isAttackState } from '../combat/CombatSystem';
import { RitualSystem } from '../combat/RitualSystem';
import { StoneGuardianRenderer } from '../entities/StoneGuardianRenderer';
import { VorgrathAIController } from '../boss/VorgrathAI';
import { SoundEngine } from '../audio/SoundEngine';

export type PantheonCardSnapshot = PantheonCardState;

export interface HudSnapshot {
  screenState: GameScreenState;
  pointerLocked: boolean;
  sensitivity: number;
  cameraDistance: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  isMoving: boolean;
  playerHp: number;
  playerMaxHp: number;
  playerStamina: number;
  playerMaxStamina: number;
  bossName: string;
  bossTitle: string;
  bossFullName: string;
  bossPhaseLabel: string;
  bossHp: number;
  bossMaxHp: number;
  bossHudVisible: boolean;
  deathCount: number;
  deathFadeAmount: number;
  cutsceneStage: CutsceneStage;
  isPlayingCutscene: boolean;
  letterboxAmount: number;
  titleCardVisible: boolean;
  titleCardProgress: number;
  isMuted: boolean;
  outcome: 'victory' | 'defeat' | null;
  timeScale: number;
  soulsCollected: number;
  totalSouls: number;
  ritualReady: boolean;
  nearAltar: boolean;
  isChannelingRitual: boolean;
  ritualCompleted: boolean;
  sanctumPromptVisible: boolean;
  sanctumPromptText: string;
  sanctumDialogOpen: boolean;
  sanctumTitle: string;
  sanctumStatusLabel: string;
  sanctumBody: string;
  vorgrathDefeatedInCampaign: boolean;
  victoryCutsceneSeen: boolean;
  victoryToastText: string;
  pantheonCard: PantheonCardSnapshot;
  blackoutOpacity: number;
  endingReveal: EndingRevealState;
  idleSecretActive: boolean;
  idleSecretStage: IdleInteractionStage;
}

export interface EclipseEngineOptions {
  mountElement: HTMLElement;
  autostart: boolean;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onError: (message: string) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class EclipseEngine {
  private readonly mountElement: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private readonly textures: ProceduralTextureSet;
  private readonly world: DarkFantasyWorld;
  private readonly warrior: WarriorModel;
  private readonly vorgrath: VorgrathModel;
  private readonly vorgrathAI = new VorgrathAIController();
  private readonly cutscene = new VorgrathCutsceneController();
  private readonly postVictoryCutscene = new PostVictoryCutsceneController();
  private readonly idleInteraction = new PlayerIdleInteractionController();
  private readonly combat = new PlayerCombatState();
  readonly ritual = new RitualSystem();
  private readonly biomeVistas: BiomeShowcaseVistas;
  private readonly stoneGuardians: StoneGuardianRenderer;
  private readonly sound = new SoundEngine();
  private readonly input: InputManager;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly runtimeObstacles: WorldObstacle[] = [];
  private readonly bossObstacle: WorldObstacle;

  // Player state
  private playerX = GAME_CONFIG.player.spawnX;
  private playerY = terrainHeightAt(GAME_CONFIG.player.spawnX, GAME_CONFIG.player.spawnZ);
  private playerZ = GAME_CONFIG.player.spawnZ;
  private playerYaw = GAME_CONFIG.player.spawnYaw;
  private prevPlayerYaw = GAME_CONFIG.player.spawnYaw;
  private velX = 0;
  private velY = 0;
  private velZ = 0;

  // Camera orbit state
  private targetCamYaw = GAME_CONFIG.camera.defaultYaw;
  private camYaw = GAME_CONFIG.camera.defaultYaw;
  private targetCamPitch = GAME_CONFIG.camera.defaultPitch;
  private camPitch = GAME_CONFIG.camera.defaultPitch;
  private targetCamDist = GAME_CONFIG.camera.defaultDistance;
  private camDist = GAME_CONFIG.camera.defaultDistance;
  private camFollowX = GAME_CONFIG.player.spawnX;
  private camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
  private camFollowZ = GAME_CONFIG.player.spawnZ;
  private sensitivity = GAME_CONFIG.camera.defaultSensitivity;

  // Juice / timing / campaign persistence state
  private impactShakeBoost = 0;
  private hitstopTimer = 0;
  private pendingEndOutcome: 'victory' | 'defeat' | null = null;
  private endStateTimer = 0;
  private deathSequenceTimer = 0;
  private deathFadeAmount = 0;
  private deathCamStartPos = { x: 0, y: 2.2, z: 0 };
  private outcome: 'victory' | 'defeat' | null = null;
  private latestFrame: CutsceneFrameState = this.cutscene.getFrameState();
  private latestPostVictoryFrame: PostVictoryFrameState = this.postVictoryCutscene.getFrameState();
  private deathCount = 0;
  private deathRecordedThisLife = false;
  private vorgrathDefeatedInCampaign = false;
  private victoryCutsceneSeen = false;
  private sanctumDialogOpen = false;
  private victoryToastText = '';
  private victoryToastTimer = 0;
  private lastIdleJumpVelY = 0;
  private lastIdleStage: IdleInteractionStage = 'inactive';

  // Lifecycle state
  private screenState: GameScreenState = 'title';
  private titleTourTime = 0;
  private elapsedTime = 0;
  private lastTimestamp = performance.now();
  private lastHudPushTime = 0;
  private lastPushedHp = -1;
  private lastPushedStamina = -1;
  private lastPushedAction = '';
  private lastPushedDeaths = -1;
  private frameId = 0;
  private disposed = false;
  private hasUserGesture = false;

  // Scratch vectors (zero-GC render loop)
  private readonly _camTarget = new THREE.Vector3();

  constructor(options: EclipseEngineOptions) {
    this.mountElement = options.mountElement;
    this.onHudUpdate = options.onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Não foi possível inicializar o renderizador WebGL.';
      options.onError(`Falha na inicialização 3D: ${msg}`);
      throw error;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 0.7 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      this.mountElement.clientWidth || window.innerWidth,
      this.mountElement.clientHeight || window.innerHeight,
    );

    this.renderer.domElement.setAttribute('data-testid', 'eclipse-canvas');
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.mountElement.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(GAME_CONFIG.atmosphere.fogHex);
    this.scene.fog = new THREE.FogExp2(
      GAME_CONFIG.atmosphere.fogHex,
      GAME_CONFIG.atmosphere.fogDensity,
    );

    const aspect =
      (this.mountElement.clientWidth || window.innerWidth) /
      Math.max(1, this.mountElement.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(
      GAME_CONFIG.camera.fov,
      aspect,
      GAME_CONFIG.camera.near,
      GAME_CONFIG.camera.far,
    );

    // Mandatory studio environment map for metallic armor & stone specular response
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envTarget.texture;
    pmrem.dispose();

    // Lighting rig: warm directional key + cool hemisphere fill + cold rim backlight
    const hemiLight = new THREE.HemisphereLight(
      GAME_CONFIG.atmosphere.hemiSkyHex,
      GAME_CONFIG.atmosphere.hemiGroundHex,
      GAME_CONFIG.atmosphere.hemiIntensity,
    );
    this.scene.add(hemiLight);

    this.keyLight = new THREE.DirectionalLight(
      GAME_CONFIG.atmosphere.keyLightHex,
      GAME_CONFIG.atmosphere.keyLightIntensity,
    );
    this.keyLight.position.set(16, 28, 12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 90;
    this.keyLight.shadow.camera.left = -28;
    this.keyLight.shadow.camera.right = 28;
    this.keyLight.shadow.camera.top = 28;
    this.keyLight.shadow.camera.bottom = -28;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(
      GAME_CONFIG.atmosphere.rimLightHex,
      GAME_CONFIG.atmosphere.rimLightIntensity,
    );
    rimLight.position.set(-14, 14, -26);
    this.scene.add(rimLight);

    // Build procedural textures, world, warrior, and Vorgrath boss
    this.textures = createProceduralTextureSet(this.renderer.capabilities.getMaxAnisotropy());
    this.world = new DarkFantasyWorld(this.textures);
    this.scene.add(this.world.group);

    const campaign = this.loadCampaignState();
    this.deathCount = campaign.deathCount;
    this.vorgrathDefeatedInCampaign = campaign.vorgrathDefeatedInCampaign;
    this.victoryCutsceneSeen = campaign.victoryCutsceneSeen;
    this.world.updateSanctumState(this.vorgrathDefeatedInCampaign, 0);

    this.ritual.enableRuinPatrolMode();
    this.stoneGuardians = new StoneGuardianRenderer(this.textures);
    this.stoneGuardians.group.visible = true;
    this.stoneGuardians.sync(this.ritual, 0, 0, 0);
    this.scene.add(this.stoneGuardians.group);

    this.biomeVistas = new BiomeShowcaseVistas(this.textures);
    this.scene.add(this.biomeVistas.group);

    this.warrior = new WarriorModel(this.textures);
    this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.warrior.root.rotation.y = this.playerYaw;
    this.scene.add(this.warrior.root);
    this.scene.add(this.warrior.worldEffectsGroup);

    const arenaY = terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ);
    this.vorgrath = new VorgrathModel(this.textures);
    this.vorgrath.root.position.set(GAME_CONFIG.boss.arenaX, arenaY, GAME_CONFIG.boss.arenaZ);
    this.scene.add(this.vorgrath.root);
    this.scene.add(this.vorgrath.worldEffectsGroup);

    this.bossObstacle = {
      kind: 'circle',
      id: 'vorgrath-boss',
      x: GAME_CONFIG.boss.arenaX,
      z: GAME_CONFIG.boss.arenaZ,
      radius: GAME_CONFIG.boss.collisionRadius,
    };

    this.input = new InputManager(this.renderer.domElement, {
      onPointerLockChange: () => this.pushHudSnapshot(true),
      onStartFromTitle: () => this.startGame(),
      onTogglePause: () => this.togglePause(),
      onResetPlayer: () => this.resetPlayerPosition(),
      onResetCamera: () => this.resetCamera(),
      onDodge: () => this.handleDodgeInput(),
      onJump: () => this.handleJumpInput(),
      onLightAttack: () => this.handleAttackInput('light'),
      onHeavyAttack: () => this.handleAttackInput('heavy'),
      onInteract: () => this.handleInteractInput(),
      onToggleMute: () => this.toggleMute(),
      onUserGesture: () => this.unlockAudioOnGesture(),
    });

    window.addEventListener('resize', this.handleResize);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    if (options.autostart) {
      this.startGame(false);
    } else {
      this.setScreenState('title');
      this.updateTitleCamera(0);
    }

    this.pushHudSnapshot(true);
    this.startLoop();
  }

  private unlockAudioOnGesture(): void {
    this.hasUserGesture = true;
    this.sound.unlock();
  }

  private setScreenState(next: GameScreenState): void {
    this.screenState = next;
    document.body.dataset.state = next;
    this.input.setMode(next);
    this.pushHudSnapshot(true);
  }

  startGame(fromUserGesture = true): void {
    if (this.disposed) return;
    if (fromUserGesture) {
      this.unlockAudioOnGesture();
    }

    if (this.screenState === 'gameover') {
      this.retryEncounter();
      return;
    }

    if (this.screenState === 'title') {
      this.camFollowX = this.playerX;
      this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
      this.camFollowZ = this.playerZ;
      this.camYaw = this.targetCamYaw;
      this.camPitch = this.targetCamPitch;
      this.camDist = this.targetCamDist;
      this.applyGameplayCamera();
    }
    this.setScreenState('playing');
  }

  resumeGame(): void {
    if (this.disposed || this.screenState !== 'paused') return;
    this.unlockAudioOnGesture();
    this.setScreenState('playing');
  }

  returnToTitle(): void {
    if (this.disposed) return;
    this.outcome = null;
    this.pendingEndOutcome = null;
    this.endStateTimer = 0;
    this.deathSequenceTimer = 0;
    this.deathFadeAmount = 0;
    this.deathRecordedThisLife = false;
    this.sanctumDialogOpen = false;
    this.victoryToastText = '';
    this.victoryToastTimer = 0;
    this.combat.reset();
    this.warrior.resetPose();
    this.ritual.enableRuinPatrolMode();
    this.stoneGuardians.group.visible = true;
    this.stoneGuardians.sync(this.ritual, this.elapsedTime, 0, 0);
    this.vorgrathAI.reset(true);
    this.vorgrath.resetEncounter();
    this.vorgrath.root.position.set(
      GAME_CONFIG.boss.arenaX,
      terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ),
      GAME_CONFIG.boss.arenaZ,
    );
    this.world.updateBarricades(0, false, false);
    this.world.updateGroundCracks(0, 0);
    this.world.updateSanctumState(this.vorgrathDefeatedInCampaign, this.elapsedTime);
    this.cutscene.resetForRespawn(true);
    this.postVictoryCutscene.reset();
    this.idleInteraction.resetAll();
    this.lastIdleStage = 'inactive';
    this.lastIdleJumpVelY = 0;
    this.biomeVistas.sync(this.postVictoryCutscene.getFrameState(), this.elapsedTime, 0);
    this.restoreDefaultAtmosphere();
    this.sound.setCombatMusicActive(false);
    this.sound.setDeathDimFactor(0);
    this.sound.setCutsceneFade(1);
    this.latestFrame = this.cutscene.getFrameState();
    this.latestPostVictoryFrame = this.postVictoryCutscene.getFrameState();
    this.input.setCutsceneLocked(false);

    this.resetPlayerPosition();
    this.resetCamera();
    this.setScreenState('title');
  }

  resetCampaign(): void {
    if (this.disposed) return;
    this.deathCount = 0;
    this.vorgrathDefeatedInCampaign = false;
    this.victoryCutsceneSeen = false;
    this.deathRecordedThisLife = false;
    this.saveCampaignState();
    this.returnToTitle();
    this.startGame(true);
  }

  retryEncounter(): void {
    if (this.disposed) return;
    const wasVictory = this.outcome === 'victory';
    this.outcome = null;
    this.pendingEndOutcome = null;
    this.endStateTimer = 0;
    this.deathSequenceTimer = 0;
    this.deathFadeAmount = 0;
    this.hitstopTimer = 0;
    this.impactShakeBoost = 0;
    this.deathRecordedThisLife = false;
    this.sanctumDialogOpen = false;
    this.victoryToastText = '';
    this.victoryToastTimer = 0;
    this.velY = 0;
    this.combat.reset();
    this.warrior.resetPose();
    this.idleInteraction.resetAll();
    this.lastIdleStage = 'inactive';
    this.lastIdleJumpVelY = 0;
    this.sound.setDeathDimFactor(0);
    this.sound.setCutsceneFade(1);
    this.postVictoryCutscene.reset();
    this.biomeVistas.sync(this.postVictoryCutscene.getFrameState(), this.elapsedTime, 0);
    this.restoreDefaultAtmosphere();
    this.latestPostVictoryFrame = this.postVictoryCutscene.getFrameState();

    if (wasVictory || !this.cutscene.triggered) {
      // Fresh encounter from spawn plaza with Ruin Guardians active
      this.ritual.enableRuinPatrolMode();
      this.vorgrathAI.reset(true);
      this.vorgrath.resetEncounter();
      this.vorgrath.root.position.set(
        GAME_CONFIG.boss.arenaX,
        terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ),
        GAME_CONFIG.boss.arenaZ,
      );
      this.world.updateBarricades(0, false, false);
      this.world.updateGroundCracks(0, 0);
      this.cutscene.resetForRespawn(true);
      this.sound.setCombatMusicActive(false);
      this.resetPlayerPosition();
    } else {
      // Respawn inside the clearing north of the south barricade directly into boss combat
      this.ritual.enableRuinPatrolMode();

      this.playerX = 0;
      this.playerZ = -15.4;
      this.playerY = terrainHeightAt(this.playerX, this.playerZ);
      this.playerYaw = Math.PI;
      this.prevPlayerYaw = this.playerYaw;
      this.velX = 0;
      this.velY = 0;
      this.velZ = 0;
      this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.warrior.root.rotation.y = this.playerYaw;

      this.vorgrathAI.reset(false);
      this.vorgrathAI.activateCombat();
      const arenaY = terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ);
      this.vorgrath.resetEncounter();
      this.vorgrath.syncFromAI(this.vorgrathAI, arenaY, this.elapsedTime, 0);
      this.cutscene.resetForRespawn(false);
      this.world.updateBarricades(1, true, false);
      this.world.updateGroundCracks(1, 0);
      this.sound.setCombatMusicActive(true);
    }

    this.stoneGuardians.group.visible = true;
    this.stoneGuardians.sync(this.ritual, this.elapsedTime, 0, 0);
    this.world.updateSanctumState(this.vorgrathDefeatedInCampaign, this.elapsedTime);
    this.latestFrame = this.cutscene.getFrameState();
    this.input.setCutsceneLocked(false);
    this.camFollowX = this.playerX;
    this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
    this.camFollowZ = this.playerZ;
    this.resetCamera();
    this.setScreenState('playing');
  }

  togglePause(): void {
    if (this.disposed || this.screenState === 'title' || this.screenState === 'gameover') return;
    if (this.sanctumDialogOpen) {
      this.closeSanctumDialog();
      return;
    }
    if (this.pendingEndOutcome === 'defeat' || this.postVictoryCutscene.isPlaying) return;
    this.interruptIdleSecretIfNeeded(true);
    if (this.screenState === 'playing') {
      this.combat.setBlockDesired(false);
      this.setScreenState('paused');
    } else {
      this.resumeGame();
    }
  }

  closeSanctumDialog(): void {
    if (!this.sanctumDialogOpen) return;
    this.sanctumDialogOpen = false;
    this.idleInteraction.recordAction(true);
    this.pushHudSnapshot(true);
  }

  continueExploring(): void {
    if (this.disposed || !this.postVictoryCutscene.isEndingScreen) return;
    this.unlockAudioOnGesture();
    this.postVictoryCutscene.finishToExplore();
    this.victoryCutsceneSeen = true;
    this.saveCampaignState();
    this.latestPostVictoryFrame = this.postVictoryCutscene.getFrameState();
    this.biomeVistas.sync(this.latestPostVictoryFrame, this.elapsedTime, 0);
    this.restoreDefaultAtmosphere();
    this.sound.setCutsceneFade(1);
    this.input.setCutsceneLocked(false);
    this.camera.fov = GAME_CONFIG.camera.fov;
    this.camera.updateProjectionMatrix();
    this.camFollowX = this.playerX;
    this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
    this.camFollowZ = this.playerZ;
    this.idleInteraction.recordAction(true);
    this.victoryToastText = `VORGRATH PURIFICADO · Caminho norte ao ${GAME_CONFIG.landmark.name} aberto`;
    this.victoryToastTimer = 6.0;
    this.pushHudSnapshot(true);
  }

  replayVictoryCutscene(): void {
    if (this.disposed || !this.victoryCutsceneSeen) return;
    this.unlockAudioOnGesture();
    this.sanctumDialogOpen = false;
    this.interruptIdleSecretIfNeeded(true);
    if (this.screenState === 'paused') {
      this.setScreenState('playing');
    }
    if (this.screenState !== 'playing') return;

    if (this.postVictoryCutscene.isEndingScreen) {
      this.postVictoryCutscene.reset();
    }
    this.sound.setCutsceneFade(1);

    const currentCamPos = computeCameraPosition(
      { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
      this.camYaw,
      this.camPitch,
      this.camDist,
      terrainHeightAt,
      GAME_CONFIG.camera.minTerrainClearance,
    );
    const arenaY = terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ);
    const started = this.postVictoryCutscene.start(
      {
        position: currentCamPos,
        lookAt: { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
        fov: GAME_CONFIG.camera.fov,
      },
      { x: this.vorgrathAI.x, y: arenaY, z: this.vorgrathAI.z },
      { x: this.playerX, y: this.playerY, z: this.playerZ },
    );
    if (started) {
      this.latestPostVictoryFrame = this.postVictoryCutscene.getFrameState();
      this.input.setCutsceneLocked(true);
      this.pushHudSnapshot(true);
    }
  }

  toggleMute(): void {
    if (this.disposed) return;
    this.unlockAudioOnGesture();
    this.sound.toggleMute();
    this.pushHudSnapshot(true);
  }

  resetPlayerPosition(): void {
    if (this.latestFrame.isPlayingCutscene || this.latestPostVictoryFrame.isPlaying) return;
    this.idleInteraction.resetAll();
    this.lastIdleStage = 'inactive';
    this.lastIdleJumpVelY = 0;
    this.playerX = GAME_CONFIG.player.spawnX;
    this.playerZ = GAME_CONFIG.player.spawnZ;
    this.playerY = terrainHeightAt(this.playerX, this.playerZ);
    this.playerYaw = GAME_CONFIG.player.spawnYaw;
    this.prevPlayerYaw = this.playerYaw;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;

    this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.warrior.root.rotation.y = this.playerYaw;

    this.camFollowX = this.playerX;
    this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
    this.camFollowZ = this.playerZ;
    this.pushHudSnapshot(true);
  }

  resetCamera(): void {
    if (this.latestFrame.isPlayingCutscene || this.latestPostVictoryFrame.isPlaying) return;
    this.interruptIdleSecretIfNeeded(true);
    this.targetCamYaw = GAME_CONFIG.camera.defaultYaw;
    this.targetCamPitch = GAME_CONFIG.camera.defaultPitch;
    this.targetCamDist = GAME_CONFIG.camera.defaultDistance;
    this.camYaw = this.targetCamYaw;
    this.camPitch = this.targetCamPitch;
    this.camDist = this.targetCamDist;
    this.camera.fov = GAME_CONFIG.camera.fov;
    this.camera.updateProjectionMatrix();
    this.applyGameplayCamera();
    this.pushHudSnapshot(true);
  }

  setSensitivity(value: number): void {
    this.sensitivity = clampSensitivity(value);
    this.pushHudSnapshot(true);
  }

  requestPointerLock(): void {
    this.input.requestPointerLock();
  }

  private isGameplayInputBlocked(): boolean {
    return (
      this.screenState !== 'playing' ||
      this.latestFrame.controlsLocked ||
      this.latestPostVictoryFrame.controlsLocked ||
      this.pendingEndOutcome === 'defeat' ||
      this.sanctumDialogOpen
    );
  }

  private interruptIdleSecretIfNeeded(fromInput = true): void {
    const groundY = terrainHeightAt(this.playerX, this.playerZ);
    const wasAirborne = this.idleInteraction.isActive && this.playerY > groundY + 0.04;
    const preservedVelY = this.lastIdleJumpVelY;
    this.idleInteraction.recordAction(fromInput);
    this.lastIdleStage = 'inactive';
    this.lastIdleJumpVelY = 0;
    if (wasAirborne && this.combat.jumpState === 'grounded') {
      this.combat.jumpState = 'airborne';
      this.combat.actionState = 'jumping';
      this.velY = preservedVelY;
      this.combat.verticalVelocity = preservedVelY;
    }
    this.camera.rotation.z = 0;
  }

  private restoreDefaultAtmosphere(): void {
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(GAME_CONFIG.atmosphere.fogHex);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(GAME_CONFIG.atmosphere.fogHex);
      this.scene.fog.density = GAME_CONFIG.atmosphere.fogDensity;
    }
  }

  private handleDodgeInput(): void {
    if (this.isGameplayInputBlocked()) return;
    this.unlockAudioOnGesture();
    this.interruptIdleSecretIfNeeded(true);
    const axes = this.input.state.getMoveAxes();
    const dir = computeCameraRelativeMoveDirection(axes, this.camYaw);
    const dodgeX = dir.x !== 0 || dir.z !== 0 ? dir.x : Math.sin(this.playerYaw);
    const dodgeZ = dir.x !== 0 || dir.z !== 0 ? dir.z : Math.cos(this.playerYaw);

    if (this.combat.tryStartDodge(dodgeX, dodgeZ)) {
      this.playerYaw = Math.atan2(dodgeX, dodgeZ);
      this.sound.playDodge();
      this.pushHudSnapshot(true);
    }
  }

  private handleJumpInput(): void {
    if (this.isGameplayInputBlocked()) return;
    this.unlockAudioOnGesture();
    this.interruptIdleSecretIfNeeded(true);
    if (this.combat.tryStartJump()) {
      this.sound.playJump();
      this.pushHudSnapshot(true);
    }
  }

  private handleAttackInput(type: 'light' | 'heavy'): void {
    if (this.isGameplayInputBlocked()) return;
    this.unlockAudioOnGesture();
    this.interruptIdleSecretIfNeeded(true);
    const aimYaw = computeCameraAimYaw(this.camYaw);
    const atkRes = this.combat.tryStartAttack(type, aimYaw);
    if (atkRes.drewSword) {
      this.sound.playSwordDraw();
      this.pushHudSnapshot(true);
    } else if (atkRes.started) {
      this.sound.playSwordSwing(type === 'heavy');
      this.pushHudSnapshot(true);
    }
  }

  private handleInteractInput(): void {
    if (
      this.screenState !== 'playing' ||
      this.latestFrame.controlsLocked ||
      this.latestPostVictoryFrame.controlsLocked ||
      this.pendingEndOutcome === 'defeat'
    ) {
      return;
    }
    this.unlockAudioOnGesture();
    this.interruptIdleSecretIfNeeded(true);

    if (this.sanctumDialogOpen) {
      this.closeSanctumDialog();
      return;
    }

    const sanctumInfo = this.world.getSanctumInteractionInfo(
      this.playerX,
      this.playerZ,
      this.vorgrathDefeatedInCampaign,
    );
    if (sanctumInfo.inRange) {
      this.sanctumDialogOpen = true;
      this.sound.playRitualChime();
      this.pushHudSnapshot(true);
    }
  }

  private readonly handleResize = (): void => {
    if (this.disposed) return;
    const width = this.mountElement.clientWidth || window.innerWidth;
    const height = Math.max(1, this.mountElement.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 0.7 : Math.min(window.devicePixelRatio, 2),
    );
  };

  private startLoop(): void {
    this.lastTimestamp = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const frameBudget = Math.min(Math.max(rawDt, 0), this.isSoftwareGl ? 0.25 : 0.05);
      const subSteps = this.isSoftwareGl ? Math.max(1, Math.ceil(frameBudget / 0.05)) : 1;
      const stepDt = frameBudget / subSteps;

      for (let i = 0; i < subSteps; i++) {
        this.step(stepDt, now, i === subSteps - 1);
      }
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.scheduleAfterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 0);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private scheduleAfterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 4);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 16);
        }
      };
      this.frameId = window.setTimeout(poll, 4);
    } else {
      this.frameId = window.setTimeout(cb, 16);
    }
  }

  private step(dt: number, nowMs: number, allowHudPush = true): void {
    if (this.screenState === 'title') {
      this.elapsedTime += dt;
      this.titleTourTime += dt;
      this.world.update(dt, this.elapsedTime, 0);
      this.warrior.update(0, dt, this.elapsedTime, this.combat.getSnapshot());
      this.updateTitleCamera(this.titleTourTime);
      return;
    }

    if (this.screenState === 'paused' || this.screenState === 'gameover') {
      return;
    }

    // Victory toast timer
    if (this.victoryToastTimer > 0) {
      this.victoryToastTimer = Math.max(0, this.victoryToastTimer - dt);
      if (this.victoryToastTimer <= 0) {
        this.victoryToastText = '';
      }
    }

    const arenaY = terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ);

    // Handle pending victory / defeat beat before transition
    if (this.pendingEndOutcome !== null) {
      this.endStateTimer -= dt;
      if (this.pendingEndOutcome === 'defeat') {
        this.deathSequenceTimer += dt;
        const fadeP = clampNumber(this.deathSequenceTimer / 1.65, 0, 1);
        this.deathFadeAmount = fadeP * fadeP * (3 - 2 * fadeP);
        this.sound.setDeathDimFactor(this.deathFadeAmount);
      }
      if (this.endStateTimer <= 0) {
        const resolvedOutcome = this.pendingEndOutcome;
        this.pendingEndOutcome = null;
        if (resolvedOutcome === 'defeat') {
          this.outcome = 'defeat';
          this.deathFadeAmount = 1;
          this.setScreenState('gameover');
          return;
        } else {
          // Vorgrath defeated: either run post-victory Pantheon cutscene (first time) or resume live open exploration
          if (!this.victoryCutsceneSeen) {
            const camPos = computeCameraPosition(
              { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
              this.camYaw,
              this.camPitch,
              this.camDist,
              terrainHeightAt,
              GAME_CONFIG.camera.minTerrainClearance,
            );
            this.postVictoryCutscene.start(
              {
                position: camPos,
                lookAt: { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
                fov: GAME_CONFIG.camera.fov,
              },
              { x: this.vorgrathAI.x, y: arenaY, z: this.vorgrathAI.z },
              { x: this.playerX, y: this.playerY, z: this.playerZ },
            );
            this.input.setCutsceneLocked(true);
          } else {
            this.victoryToastText = `VORGRATH PURIFICADO · Caminho norte ao ${GAME_CONFIG.landmark.name} aberto`;
            this.victoryToastTimer = 5.5;
            this.pushHudSnapshot(true);
          }
        }
      }
    }

    // 1. Check Boss Reveal cutscene trigger automatically when exploring the forest clearing
    if (this.cutscene.currentStage === 'idle' && !this.vorgrathAI.isDead) {
      const currentCamPos = computeCameraPosition(
        { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
        this.camYaw,
        this.camPitch,
        this.camDist,
        terrainHeightAt,
        GAME_CONFIG.camera.minTerrainClearance,
      );
      const didTrigger = this.cutscene.tryTrigger(
        this.playerX,
        this.playerZ,
        {
          position: currentCamPos,
          lookAt: { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
          fov: GAME_CONFIG.camera.fov,
        },
        true,
      );
      if (didTrigger) {
        this.sanctumDialogOpen = false;
        this.interruptIdleSecretIfNeeded(false);
        if (this.hasUserGesture) {
          this.sound.unlock();
        }
        this.input.setCutsceneLocked(true);
      }
    }

    // 2. Advance intro/boss reveal cutscene state machine in raw time
    const { frame, events } = this.cutscene.update(dt);
    this.latestFrame = frame;

    if (events.enteredStage === 'sapling_awakens') {
      this.sound.playWoodCreak();
    } else if (events.enteredStage === 'ground_rupture') {
      this.sound.playWoodCreak();
      this.vorgrath.spawnDebrisBurst(0, 0.2, 0, 28, 3.6);
    }
    if (events.roarStarted) {
      this.sound.playVorgrathRoar();
    }
    if (events.channelStarted) {
      this.sound.playWoodCreak();
    }
    if (events.barricadeSlam) {
      this.sound.playSlamImpact(true);
      this.vorgrath.triggerSlamShockwave(0, 0);
      this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.55);
    }
    if (events.barricadeLanded) {
      this.sound.playTreeCrash();
      this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.72);
      for (const pt of this.world.getBarricadeImpactPoints()) {
        this.vorgrath.spawnDebrisBurst(
          pt.x - this.vorgrath.root.position.x,
          pt.y - this.vorgrath.root.position.y,
          pt.z - this.vorgrath.root.position.z,
          12,
          4.2,
        );
      }
    }
    if (events.slamImpact) {
      this.sound.playSlamImpact(true);
      this.sound.playTitleSting(1);
      this.vorgrath.triggerSlamShockwave(0.6, 2.8);
      this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.65);
    }
    if (events.titleBeat2) {
      this.sound.playTitleSting(2);
    }
    if (events.titleBeat3) {
      this.sound.playTitleSting(3);
    }

    if (events.combatStarted) {
      this.vorgrathAI.activateCombat();
      this.vorgrath.syncFromAI(this.vorgrathAI, arenaY, this.elapsedTime, 0);
      this.sound.setCombatMusicActive(true);
      this.camera.fov = GAME_CONFIG.camera.fov;
      this.camera.updateProjectionMatrix();
      this.camFollowX = this.playerX;
      this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
      this.camFollowZ = this.playerZ;
    }

    // 2b. Advance Post-Victory Ending Cutscene & Demo Finale if playing
    const postRes = this.postVictoryCutscene.update(dt);
    this.latestPostVictoryFrame = postRes.frame;
    if (postRes.events.vorgrathFell) {
      this.sound.playVorgrathCollapse();
    }
    if (postRes.events.soulEmergedIndex !== null) {
      this.sound.playSoulEmergence(postRes.events.soulEmergedIndex);
    }
    if (postRes.events.biomeCue !== null) {
      this.sound.playBiomeReaction(postRes.events.biomeCue);
    }
    if (postRes.events.abyssClimax) {
      this.sound.playAbyssClimaxRoar();
      this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.72);
    }
    if (postRes.events.enteredEndingScreen) {
      this.victoryCutsceneSeen = true;
      this.saveCampaignState();
      this.pushHudSnapshot(true);
    }
    this.sound.setCutsceneFade(postRes.frame.audioMasterFade);

    if (postRes.events.finished) {
      this.victoryCutsceneSeen = true;
      this.saveCampaignState();
      this.sound.setCutsceneFade(1);
      this.camera.fov = GAME_CONFIG.camera.fov;
      this.camera.updateProjectionMatrix();
      this.camFollowX = this.playerX;
      this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
      this.camFollowZ = this.playerZ;
      this.victoryToastText = `VORGRATH PURIFICADO · Caminho norte ao ${GAME_CONFIG.landmark.name} aberto`;
      this.victoryToastTimer = 6.0;
      this.pushHudSnapshot(true);
    }

    const anyCutsceneLocked = frame.controlsLocked || this.latestPostVictoryFrame.controlsLocked;
    this.input.setCutsceneLocked(anyCutsceneLocked);

    // 3. Compute simulation dt (respecting slow-mo timeScale + brief weapon hitstop)
    let simDt = dt * frame.timeScale;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      simDt *= 0.08;
    }

    this.impactShakeBoost = Math.max(0, this.impactShakeBoost - dt * 1.45);
    this.elapsedTime += simDt;

    this.biomeVistas.sync(this.latestPostVictoryFrame, this.elapsedTime, simDt);

    const biomeAtmo = this.latestPostVictoryFrame.biomeAtmosphere;
    if (biomeAtmo.active) {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(biomeAtmo.fogHex);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(biomeAtmo.fogHex);
        this.scene.fog.density = biomeAtmo.fogDensity;
      }
    } else {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(GAME_CONFIG.atmosphere.fogHex);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(GAME_CONFIG.atmosphere.fogHex);
        this.scene.fog.density =
          GAME_CONFIG.atmosphere.fogDensity + this.latestPostVictoryFrame.mistDensityBoost;
      }
    }

    this.world.update(simDt, this.elapsedTime, frame.vegetationReaction);
    this.world.updateBarricades(
      frame.barricadeFallProgress,
      frame.barricadeLanded,
      this.cutscene.isBossDefeated,
    );
    this.world.updateGroundCracks(
      this.cutscene.isBossDefeated
        ? 0.45
        : Math.max(frame.ruptureProgress * 0.65, frame.barricadeLanded ? 1.0 : frame.barricadeFallProgress),
      frame.roarIntensity,
    );
    this.world.updateSanctumState(this.vorgrathDefeatedInCampaign, this.elapsedTime);

    if (events.barricadeLanded) {
      // Ensure fallen perimeter trees never trap the player
      const safePos = resolveCircleObstacles(
        this.playerX,
        this.playerZ,
        GAME_CONFIG.player.collisionRadius,
        this.world.getActiveObstacles(),
        GAME_CONFIG.worldRadius,
      );
      this.playerX = safePos.x;
      this.playerZ = safePos.z;
      this.playerY = terrainHeightAt(this.playerX, this.playerZ);
    }
    this.sound.updateAmbientAndRumble(frame.ambientGain, frame.rumbleIntensity, dt);

    // 4. Cutscene choreography vs live player control
    if (frame.isPlayingCutscene) {
      this.velX = 0;
      this.velZ = 0;
      const prevYaw = this.playerYaw;
      const toBossYaw = Math.atan2(
        GAME_CONFIG.boss.arenaX - this.playerX,
        GAME_CONFIG.boss.arenaZ - this.playerZ,
      );
      this.playerYaw = dampAngle(this.playerYaw, toBossYaw, 5, dt);
      const turnRate = dt > 0.0001 ? clampNumber(normalizeAngle(this.playerYaw - prevYaw) / dt, -8, 8) : 0;
      this.prevPlayerYaw = this.playerYaw;
      this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.warrior.root.rotation.y = this.playerYaw;
      this.warrior.update(0, simDt, this.elapsedTime, this.combat.getSnapshot(), turnRate);

      this.vorgrath.applyCutsceneFrame(frame, this.elapsedTime, simDt);
      this.stoneGuardians.sync(this.ritual, this.elapsedTime, frame.ruptureProgress, simDt);

      const pose = this.cutscene.computeCutsceneCamera(
        { x: this.playerX, y: this.playerY, z: this.playerZ },
        arenaY,
      );
      const totalShake = clampNumber(frame.cameraShake + this.impactShakeBoost, 0, 1);
      const shakeAmt = totalShake * totalShake * 0.28;
      const shakeX = Math.sin(nowMs * 0.071) * shakeAmt;
      const shakeY = Math.cos(nowMs * 0.093) * shakeAmt * 0.7;

      const minGroundY = terrainHeightAt(pose.position.x, pose.position.z) + 0.65;
      this.camera.position.set(
        pose.position.x + shakeX,
        Math.max(pose.position.y + shakeY, minGroundY),
        pose.position.z,
      );
      if (Math.abs(this.camera.fov - pose.fov) > 0.08) {
        this.camera.fov = pose.fov;
        this.camera.updateProjectionMatrix();
      }
      this._camTarget.set(
        pose.lookAt.x + shakeX * 0.35,
        pose.lookAt.y + shakeY * 0.35,
        pose.lookAt.z,
      );
      this.camera.lookAt(this._camTarget);
    } else if (this.latestPostVictoryFrame.isPlaying) {
      // Post-Victory Ending Cutscene: Vorgrath grounded + souls + biome showcases + blackout/ending screen
      this.velX = 0;
      this.velZ = 0;
      this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.warrior.root.rotation.y = this.playerYaw;
      this.warrior.update(0, simDt, this.elapsedTime, this.combat.getSnapshot(), 0);

      this.vorgrathAI.update(simDt, this.playerX, this.playerZ, this.world.getActiveObstacles());
      this.vorgrath.syncFromAI(this.vorgrathAI, arenaY, this.elapsedTime, simDt);
      this.vorgrath.applyPostVictoryCrackGlow(this.latestPostVictoryFrame.vorgrathCrackGlow);
      this.stoneGuardians.sync(this.ritual, this.elapsedTime, 1, simDt);

      const pose = this.postVictoryCutscene.computeCamera();
      const useMinTerrain =
        this.latestPostVictoryFrame.stage === 'vorgrath_fall' ||
        this.latestPostVictoryFrame.stage === 'soul_birth';
      const camPosY = useMinTerrain
        ? Math.max(pose.position.y, terrainHeightAt(pose.position.x, pose.position.z) + 0.75)
        : pose.position.y;
      const shakeAmt = this.impactShakeBoost * this.impactShakeBoost * 0.25;
      const sx = shakeAmt > 0 ? Math.sin(nowMs * 0.08) * shakeAmt : 0;
      const sy = shakeAmt > 0 ? Math.cos(nowMs * 0.095) * shakeAmt : 0;
      this.camera.position.set(pose.position.x + sx, camPosY + sy, pose.position.z);
      if (Math.abs(this.camera.fov - pose.fov) > 0.08) {
        this.camera.fov = pose.fov;
        this.camera.updateProjectionMatrix();
      }
      this._camTarget.set(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
      this.camera.lookAt(this._camTarget);
    } else {
      // Live Gameplay Camera & Movement
      let hasLookOrZoomInput = false;
      if (!this.sanctumDialogOpen && this.pendingEndOutcome !== 'defeat') {
        const look = this.input.state.consumeLookDelta();
        if (look.dx !== 0 || look.dy !== 0) {
          hasLookOrZoomInput = true;
          const lookRate = 0.0042 * this.sensitivity;
          this.targetCamYaw = normalizeAngle(this.targetCamYaw - look.dx * lookRate);
          this.targetCamPitch = clampCameraPitch(this.targetCamPitch + look.dy * lookRate);
        }

        const wheel = this.input.state.consumeWheelDelta();
        if (wheel !== 0) {
          hasLookOrZoomInput = true;
          const zoomDir = Math.sign(wheel);
          this.targetCamDist = clampCameraDistance(
            this.targetCamDist + zoomDir * GAME_CONFIG.camera.zoomStep,
          );
        }
      } else {
        this.input.state.consumeLookDelta();
        this.input.state.consumeWheelDelta();
      }

      this.camYaw = dampAngle(this.camYaw, this.targetCamYaw, GAME_CONFIG.camera.orbitDamping, dt);
      this.camPitch = dampNumber(this.camPitch, this.targetCamPitch, GAME_CONFIG.camera.orbitDamping, dt);
      this.camDist = dampNumber(this.camDist, this.targetCamDist, GAME_CONFIG.camera.orbitDamping, dt);

      const axes = this.sanctumDialogOpen
        ? { forward: 0, right: 0 }
        : this.input.state.getMoveAxes();
      const moveDir = computeCameraRelativeMoveDirection(axes, this.camYaw);
      const hasMove = !this.sanctumDialogOpen && (moveDir.x !== 0 || moveDir.z !== 0);
      const wantsSprint =
        !this.sanctumDialogOpen &&
        (this.input.state.isKeyHeld('ShiftLeft') || this.input.state.isKeyHeld('ShiftRight'));
      const wantsBlock =
        !this.sanctumDialogOpen &&
        this.pendingEndOutcome !== 'defeat' &&
        this.input.state.isBlockingHeld();
      const aimYaw = computeCameraAimYaw(this.camYaw);
      const hasAnyIdleBreakInput =
        hasMove || hasLookOrZoomInput || wantsSprint || wantsBlock || this.input.state.isDragging;

      const inBossCombat = this.cutscene.currentStage === 'combat_active';
      const distToBoss = Math.hypot(
        this.vorgrathAI.x - this.playerX,
        this.vorgrathAI.z - this.playerZ,
      );
      let nearSentinelThreat = false;
      for (const s of this.ritual.sentinels) {
        if (s.state !== 'dead' && Math.hypot(s.x - this.playerX, s.z - this.playerZ) <= 9.0) {
          nearSentinelThreat = true;
          break;
        }
      }
      const bossInThreatRange =
        (inBossCombat &&
          !this.vorgrathAI.isDead &&
          (distToBoss <= GAME_CONFIG.player.weaponThreatHoldRange ||
            this.vorgrathAI.state === 'telegraph' ||
            this.vorgrathAI.state === 'execute')) ||
        nearSentinelThreat;

      this.combat.setBlockDesired(wantsBlock, aimYaw);
      const combatEv = this.combat.update(simDt, hasMove, wantsSprint, bossInThreatRange);
      if (combatEv.jumpLaunched) {
        this.velY = GAME_CONFIG.player.jumpVelocity;
      }
      if (combatEv.comboAdvanced) {
        this.sound.playSwordSwing(combatEv.comboAdvanced === 'attack_heavy');
        this.combat.targetAimYaw = aimYaw;
      }
      if (combatEv.startedSheathing) {
        this.sound.playSwordDraw();
      }

      const snap = this.combat.getSnapshot();
      const facingDot = hasMove
        ? Math.sin(this.playerYaw) * moveDir.x + Math.cos(this.playerYaw) * moveDir.z
        : 1;

      if (snap.actionState === 'dead' || snap.actionState === 'interacting' || this.sanctumDialogOpen) {
        this.velX = 0;
        this.velZ = 0;
      } else if (snap.actionState === 'dodging') {
        const dodgeCurve = snap.dodgeProgress < 0.72 ? 1.08 : 0.45;
        this.velX = snap.dodgeDirX * GAME_CONFIG.player.dodgeSpeed * dodgeCurve;
        this.velZ = snap.dodgeDirZ * GAME_CONFIG.player.dodgeSpeed * dodgeCurve;
      } else if (snap.jumpState === 'airborne') {
        const airSpeed = hasMove ? GAME_CONFIG.player.walkSpeed * 0.96 : 0;
        const airTargetVx = moveDir.x * airSpeed;
        const airTargetVz = moveDir.z * airSpeed;
        this.velX = dampNumber(this.velX, airTargetVx, hasMove ? 2.4 : 0.65, simDt);
        this.velZ = dampNumber(this.velZ, airTargetVz, hasMove ? 2.4 : 0.65, simDt);
      } else if (snap.actionState === 'jump_takeoff') {
        const takeoffSpeed = hasMove ? GAME_CONFIG.player.walkSpeed * 0.85 : 0;
        this.velX = dampNumber(this.velX, moveDir.x * takeoffSpeed, GAME_CONFIG.player.acceleration, simDt);
        this.velZ = dampNumber(this.velZ, moveDir.z * takeoffSpeed, GAME_CONFIG.player.acceleration, simDt);
      } else if (snap.actionState === 'landing') {
        const landSpeed = hasMove ? GAME_CONFIG.player.walkSpeed * 0.72 : 0;
        this.velX = dampNumber(this.velX, moveDir.x * landSpeed, GAME_CONFIG.player.deceleration, simDt);
        this.velZ = dampNumber(this.velZ, moveDir.z * landSpeed, GAME_CONFIG.player.deceleration, simDt);
      } else if (snap.actionState === 'drawing') {
        const drawPivot = clampNumber(0.25 + 0.75 * Math.max(0, facingDot), 0.25, 1.0);
        this.velX = dampNumber(this.velX, moveDir.x * 1.45 * drawPivot, GAME_CONFIG.player.deceleration, simDt);
        this.velZ = dampNumber(this.velZ, moveDir.z * 1.45 * drawPivot, GAME_CONFIG.player.deceleration, simDt);
      } else if (snap.actionState === 'hurt') {
        this.velX = dampNumber(this.velX, 0, GAME_CONFIG.player.deceleration * 0.7, simDt);
        this.velZ = dampNumber(this.velZ, 0, GAME_CONFIG.player.deceleration * 0.7, simDt);
      } else if (isAttackState(snap.actionState)) {
        const lunge = snap.attackProgress < 0.45 ? (snap.comboStep === 3 ? 2.4 : 1.75) : 0;
        this.velX = Math.sin(this.playerYaw) * lunge;
        this.velZ = Math.cos(this.playerYaw) * lunge;
      } else if (snap.actionState === 'recovering') {
        this.velX = dampNumber(this.velX, 0, GAME_CONFIG.player.deceleration, simDt);
        this.velZ = dampNumber(this.velZ, 0, GAME_CONFIG.player.deceleration, simDt);
      } else if (snap.actionState === 'blocking') {
        const blockSpeed = hasMove
          ? GAME_CONFIG.player.walkSpeed * 0.56 * (this.combat.isSnared ? 0.52 : 1.0)
          : 0;
        const accel = hasMove ? GAME_CONFIG.player.acceleration : GAME_CONFIG.player.deceleration;
        this.velX = dampNumber(this.velX, moveDir.x * blockSpeed, accel, simDt);
        this.velZ = dampNumber(this.velZ, moveDir.z * blockSpeed, accel, simDt);
      } else {
        const baseSpeed =
          snap.actionState === 'running'
            ? GAME_CONFIG.player.runSpeed
            : GAME_CONFIG.player.walkSpeed;
        const pivotScale = hasMove ? clampNumber(0.32 + 0.68 * Math.max(0, facingDot), 0.32, 1.0) : 1.0;
        const speed = baseSpeed * pivotScale * (this.combat.isSnared ? 0.52 : 1.0);
        const targetVx = moveDir.x * speed;
        const targetVz = moveDir.z * speed;
        const accel = hasMove ? GAME_CONFIG.player.acceleration : GAME_CONFIG.player.deceleration;
        this.velX = dampNumber(this.velX, targetVx, accel, simDt);
        this.velZ = dampNumber(this.velZ, targetVz, accel, simDt);
      }

      const nextX = this.playerX + this.velX * simDt;
      const nextZ = this.playerZ + this.velZ * simDt;

      // Combine static obstacles, active fallen exit barricades, Ruin Guardians, and Vorgrath trunk obstacle
      const activeObstacles = this.world.getActiveObstacles();
      this.runtimeObstacles.length = 0;
      for (let i = 0; i < activeObstacles.length; i++) {
        this.runtimeObstacles.push(activeObstacles[i]);
      }
      const sentinelObs = this.ritual.getSentinelObstacles();
      for (let i = 0; i < sentinelObs.length; i++) {
        this.runtimeObstacles.push(sentinelObs[i]);
      }
      if (inBossCombat && !this.vorgrathAI.isDead) {
        this.bossObstacle.x = this.vorgrathAI.x;
        this.bossObstacle.z = this.vorgrathAI.z;
        this.runtimeObstacles.push(this.bossObstacle);
      }

      const resolved = resolveCircleObstacles(
        nextX,
        nextZ,
        GAME_CONFIG.player.collisionRadius,
        this.runtimeObstacles,
        GAME_CONFIG.worldRadius,
      );

      this.playerX = resolved.x;
      this.playerZ = resolved.z;
      const groundY = terrainHeightAt(this.playerX, this.playerZ);

      // Vertical jump gravity & ground contact check (no double jump, real gravity)
      if (this.combat.jumpState === 'airborne') {
        this.velY -= GAME_CONFIG.player.gravity * simDt;
        this.playerY += this.velY * simDt;
        this.combat.verticalVelocity = this.velY;
        if (this.playerY <= groundY && this.velY <= 0) {
          this.playerY = groundY;
          this.velY = 0;
          this.combat.notifyLanded();
          this.sound.playJumpLand();
          this.pushHudSnapshot(true);
        }
      } else {
        this.playerY = groundY;
        this.velY = 0;
        this.combat.verticalVelocity = 0;
      }

      let horizontalSpeed = Math.hypot(this.velX, this.velZ);
      this.prevPlayerYaw = this.playerYaw;
      const isCameraAlignedCombat =
        snap.actionState === 'blocking' ||
        ((snap.actionState === 'drawing' || isAttackState(snap.actionState)) &&
          this.combat.targetAimYaw !== null);

      if (snap.actionState === 'blocking') {
        this.playerYaw = dampAngle(
          this.playerYaw,
          aimYaw,
          GAME_CONFIG.player.shieldTurnSpeed,
          simDt,
        );
      } else if (isCameraAlignedCombat && this.combat.targetAimYaw !== null) {
        const desiredAttackYaw =
          snap.actionState === 'drawing' || snap.attackProgress < 0.35
            ? aimYaw
            : this.combat.targetAimYaw;
        this.combat.targetAimYaw = desiredAttackYaw;
        this.playerYaw = dampAngle(
          this.playerYaw,
          desiredAttackYaw,
          GAME_CONFIG.player.combatTurnSpeed,
          simDt,
        );
      } else {
        const allowLocomotionTurn =
          hasMove &&
          snap.jumpState === 'grounded' &&
          snap.actionState !== 'dodging' &&
          snap.actionState !== 'dead' &&
          snap.actionState !== 'hurt' &&
          snap.actionState !== 'interacting' &&
          !isAttackState(snap.actionState);
        if (allowLocomotionTurn) {
          const targetYaw = Math.atan2(moveDir.x, moveDir.z);
          const turnSpeed =
            facingDot < 0.25 ? GAME_CONFIG.player.turnSpeed * 1.6 : GAME_CONFIG.player.turnSpeed;
          this.playerYaw = dampAngle(this.playerYaw, targetYaw, turnSpeed, simDt);
        }
      }
      let turnRate =
        simDt > 0.0001
          ? clampNumber(normalizeAngle(this.playerYaw - this.prevPlayerYaw) / simDt, -8, 8)
          : 0;

      // Secret 20s Player-Only Idle Camera Interaction (disabled during danger/combat/cutscenes/menus)
      if (hasAnyIdleBreakInput && this.idleInteraction.isActive) {
        this.interruptIdleSecretIfNeeded(true);
      }
      const baseCamDist = clampCameraDistance(
        this.camDist + (inBossCombat && !this.vorgrathAI.isDead ? 2.5 : 0),
      );
      const baseCamPos = this.idleInteraction.shouldAnchorCamera
        ? this.idleInteraction.anchoredCameraPos
        : computeCameraPosition(
            { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
            this.camYaw,
            this.camPitch,
            baseCamDist,
            terrainHeightAt,
            GAME_CONFIG.camera.minTerrainClearance,
          );
      const idleRes = this.idleInteraction.update(
        simDt,
        {
          screenState: this.screenState,
          introCutscenePlaying: frame.isPlayingCutscene,
          postVictoryCutscenePlaying: this.latestPostVictoryFrame.isPlaying,
          sanctumDialogOpen: this.sanctumDialogOpen,
          bossCombatActive: inBossCombat && !this.vorgrathAI.isDead,
          nearEnemyDanger: bossInThreatRange || this.pendingEndOutcome !== null,
          combat: snap,
          hasPlayerInput: hasAnyIdleBreakInput,
        },
        { x: this.playerX, y: this.playerY, z: this.playerZ, yaw: this.playerYaw },
        baseCamPos,
        this.runtimeObstacles,
      );

      if (idleRes.events.startedSituation) {
        this.sound.playIdleCurious();
      }
      if (idleRes.events.jumpLaunched) {
        this.sound.playJump();
      }
      if (idleRes.events.jumpLanded) {
        this.sound.playJumpLand();
      }
      if (idleRes.events.pebblePickedUp) {
        this.sound.playPebblePickup();
      }
      if (idleRes.events.pebbleThrown) {
        this.sound.playPebbleThrow();
      }
      if (idleRes.events.cameraBonked) {
        this.sound.playCameraBonk();
      }

      if (idleRes.pose.active) {
        this.playerX = idleRes.nextX;
        this.playerY = idleRes.nextY;
        this.playerZ = idleRes.nextZ;
        this.playerYaw = idleRes.nextYaw;
        horizontalSpeed = idleRes.horizontalSpeed;
        turnRate = idleRes.turnRate;
        this.lastIdleJumpVelY = idleRes.pose.verticalVelocity;
      } else {
        this.lastIdleJumpVelY = 0;
      }
      if (idleRes.pose.stage !== this.lastIdleStage) {
        this.lastIdleStage = idleRes.pose.stage;
        this.pushHudSnapshot(true);
      }

      this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.warrior.root.rotation.y = this.playerYaw;
      this.warrior.update(
        horizontalSpeed,
        simDt,
        this.elapsedTime,
        this.combat.getSnapshot(),
        turnRate,
        idleRes.pose,
      );

      // Ruin Guardians combat & patrol updates
      const swingWin = this.combat.getActiveSwingWindow();
      if (swingWin.active) {
        const sentinelHit = this.ritual.applyPlayerSwing(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          swingWin.range,
          swingWin.damage,
          swingWin.minDot,
        );
        if (sentinelHit.hitCount > 0) {
          this.combat.markSwingHit();
          this.sound.playStoneHit();
          if (sentinelHit.killedCount > 0) {
            this.sound.playSlamImpact(false);
          }
          this.hitstopTimer = 0.036;
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.16);
        }
      }

      const ritualUpdate = this.ritual.update(
        simDt,
        this.playerX,
        this.playerZ,
        snap.isInvulnerable,
        activeObstacles,
      );
      if (ritualUpdate.sentinelSlamLanded) {
        this.sound.playSlamImpact(false);
      }
      if (ritualUpdate.playerHit && this.pendingEndOutcome === null) {
        const hit = ritualUpdate.playerHit;
        const hitEval = this.combat.evaluateIncomingHit(
          hit.damage,
          hit.originX,
          hit.originZ,
          this.playerX,
          this.playerZ,
          this.playerYaw,
          true,
        );
        if (hitEval.blocked) {
          this.sound.playShieldBlock(hitEval.guardBroken);
          if (hitEval.guardBroken) {
            this.warrior.triggerHitFlash();
          } else {
            this.warrior.triggerShieldFlash();
          }
          const kbScale = hitEval.guardBroken ? 0.85 : 0.35;
          this.velX += hit.knockbackX * kbScale;
          this.velZ += hit.knockbackZ * kbScale;
          this.impactShakeBoost = Math.max(this.impactShakeBoost, hitEval.guardBroken ? 0.36 : 0.18);
          if (hitEval.killed) {
            this.triggerPlayerDeathSequence();
          }
          this.pushHudSnapshot(true);
        } else if (hitEval.applied) {
          this.velX += hit.knockbackX;
          this.velZ += hit.knockbackZ;
          this.warrior.triggerHitFlash();
          this.sound.playHitConfirm(false);
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.34);
          if (hitEval.killed) {
            this.triggerPlayerDeathSequence();
          }
          this.pushHudSnapshot(true);
        }
      }
      this.stoneGuardians.sync(this.ritual, this.elapsedTime, 1, simDt);

      // Boss Combat AI & Player Hit Checks
      if (inBossCombat) {
        if (!this.vorgrathAI.isDead) {
          const hitCheck = this.combat.consumeActiveAttackHit(
            this.playerX,
            this.playerZ,
            this.playerYaw,
            this.vorgrathAI.x,
            this.vorgrathAI.z,
            GAME_CONFIG.boss.collisionRadius,
          );
          if (hitCheck.hit) {
            const bossDmg = this.vorgrathAI.applyDamage(hitCheck.damage);
            if (bossDmg.applied) {
              const isHeavy = snap.actionState === 'attack_heavy' || hitCheck.comboStep === 3;
              this.vorgrath.triggerHitFlash();
              this.sound.playHitConfirm(isHeavy);
              this.hitstopTimer = isHeavy ? 0.055 : 0.032;
              this.impactShakeBoost = Math.max(this.impactShakeBoost, isHeavy ? 0.28 : 0.14);

              if (bossDmg.phaseTriggered !== null) {
                this.sound.playVorgrathRoar();
                this.vorgrath.triggerSlamShockwave(0, 0);
                this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.52);
              }

              if (bossDmg.killed && !this.cutscene.isBossDefeated) {
                this.cutscene.markBossDefeated();
                this.vorgrathDefeatedInCampaign = true;
                this.saveCampaignState();
                this.sound.playSlamImpact(true);
                this.sound.setCombatMusicActive(false);
                this.pendingEndOutcome = 'victory';
                this.endStateTimer = 2.05;
              }
              this.pushHudSnapshot(true);
            }
          }
        }

        const aiEvents = this.vorgrathAI.update(
          simDt,
          this.playerX,
          this.playerZ,
          activeObstacles,
        );
        this.vorgrath.syncFromAI(this.vorgrathAI, arenaY, this.elapsedTime, simDt);

        if (aiEvents.attackExecuted === 'root_slam' || aiEvents.attackExecuted === 'double_crush') {
          this.sound.playSlamImpact(true);
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.45);
        } else if (aiEvents.attackExecuted === 'trunk_charge' || aiEvents.attackExecuted === 'root_wave') {
          this.sound.playWoodCreak();
        }
        if (aiEvents.boulderExtracted) {
          this.sound.playBoulderRip();
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.22);
        }
        if (aiEvents.boulderThrown) {
          this.sound.playWoodCreak();
        }
        if (aiEvents.boulderImpacted) {
          this.sound.playBoulderImpact();
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.54);
        }
        if (aiEvents.hazardErupted) {
          this.sound.playHazardErupt();
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.28);
        }

        const playerHit = this.vorgrathAI.checkPlayerHits(
          this.playerX,
          this.playerZ,
          GAME_CONFIG.player.collisionRadius,
          snap.isInvulnerable,
        );
        if (playerHit && this.pendingEndOutcome === null) {
          const hitEval = this.combat.evaluateIncomingHit(
            playerHit.damage,
            playerHit.originX,
            playerHit.originZ,
            this.playerX,
            this.playerZ,
            this.playerYaw,
            true,
          );
          if (hitEval.blocked) {
            this.sound.playShieldBlock(hitEval.guardBroken);
            if (hitEval.guardBroken) {
              if (playerHit.snareDuration > 0) {
                this.combat.applySnare(playerHit.snareDuration * 0.6);
              }
              this.warrior.triggerHitFlash();
            } else {
              this.warrior.triggerShieldFlash();
            }
            const kbScale = hitEval.guardBroken ? 0.85 : 0.38;
            this.velX += playerHit.knockbackX * kbScale;
            this.velZ += playerHit.knockbackZ * kbScale;
            this.impactShakeBoost = Math.max(this.impactShakeBoost, hitEval.guardBroken ? 0.45 : 0.22);
            if (hitEval.killed) {
              this.triggerPlayerDeathSequence();
            }
            this.pushHudSnapshot(true);
          } else if (hitEval.applied) {
            if (playerHit.snareDuration > 0) {
              this.combat.applySnare(playerHit.snareDuration);
            }
            this.velX += playerHit.knockbackX;
            this.velZ += playerHit.knockbackZ;
            this.warrior.triggerHitFlash();
            this.sound.playHitConfirm(true);
            this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.46);
            if (hitEval.killed) {
              this.triggerPlayerDeathSequence();
            }
            this.pushHudSnapshot(true);
          }
        }
      } else {
        this.vorgrath.updateDebris(simDt);
      }

      // Camera framing: dramatic low-angle death camera OR smooth third-person follow camera
      if (this.pendingEndOutcome === 'defeat') {
        const t = clampNumber(this.deathSequenceTimer / 1.65, 0, 1);
        const s = t * t * (3 - 2 * t);
        const orbitYaw = this.camYaw + s * 0.42;
        const camX = lerpNumber(this.deathCamStartPos.x, this.playerX + Math.sin(orbitYaw) * 3.85, s);
        const camZ = lerpNumber(this.deathCamStartPos.z, this.playerZ + Math.cos(orbitYaw) * 3.85, s);
        const groundCam = terrainHeightAt(camX, camZ) + 0.68;
        const camY = Math.max(groundCam, lerpNumber(this.deathCamStartPos.y, this.playerY + 1.08, s));
        this.camera.position.set(camX, camY, camZ);
        this._camTarget.set(this.playerX, this.playerY + 0.32, this.playerZ);
        this.camera.lookAt(this._camTarget);
      } else {
        const combatDistBoost = inBossCombat && !this.vorgrathAI.isDead ? 2.5 : 0;
        const combatLookYBoost = inBossCombat && !this.vorgrathAI.isDead ? 0.75 : 0;
        const effectiveCamDist = clampCameraDistance(this.camDist + combatDistBoost);

        if (!this.idleInteraction.shouldAnchorCamera) {
          this.camFollowX = dampNumber(this.camFollowX, this.playerX, GAME_CONFIG.camera.followDamping, dt);
          this.camFollowY = dampNumber(
            this.camFollowY,
            this.playerY + GAME_CONFIG.camera.targetOffsetY + combatLookYBoost,
            GAME_CONFIG.camera.followDamping,
            dt,
          );
          this.camFollowZ = dampNumber(this.camFollowZ, this.playerZ, GAME_CONFIG.camera.followDamping, dt);
        }

        this.applyGameplayCamera(
          this.impactShakeBoost,
          nowMs,
          effectiveCamDist,
          idleRes.cameraOverride,
        );
      }
    }

    // Keep shadow frustum centered near player (or active cutscene camera target)
    this.keyLight.position.set(this.playerX + 16, this.playerY + 28, this.playerZ + 12);
    this.keyLight.target.position.set(this.playerX, this.playerY, this.playerZ - 6);
    this.keyLight.target.updateMatrixWorld();

    const curHpInt = Math.round(this.combat.hp);
    const curStamInt = Math.round(this.combat.stamina);
    const vitalsChanged =
      curHpInt !== this.lastPushedHp ||
      curStamInt !== this.lastPushedStamina ||
      this.combat.actionState !== this.lastPushedAction ||
      this.deathCount !== this.lastPushedDeaths;

    if (
      allowHudPush &&
      (vitalsChanged ||
        nowMs - this.lastHudPushTime > 60 ||
        frame.titleCardVisible ||
        this.latestPostVictoryFrame.isPlaying ||
        this.pendingEndOutcome === 'defeat' ||
        events.enteredStage !== null ||
        events.slamImpact ||
        events.barricadeSlam ||
        events.barricadeLanded ||
        events.combatStarted)
    ) {
      this.lastHudPushTime = nowMs;
      this.lastPushedHp = curHpInt;
      this.lastPushedStamina = curStamInt;
      this.lastPushedAction = this.combat.actionState;
      this.lastPushedDeaths = this.deathCount;
      this.pushHudSnapshot(false);
    }
  }

  private triggerPlayerDeathSequence(): void {
    this.interruptIdleSecretIfNeeded(false);
    if (!this.deathRecordedThisLife) {
      this.deathRecordedThisLife = true;
      this.deathCount++;
      this.saveCampaignState();
    }
    this.sanctumDialogOpen = false;
    this.sound.setCombatMusicActive(false);
    this.pendingEndOutcome = 'defeat';
    this.endStateTimer = 1.65;
    this.deathSequenceTimer = 0;
    this.deathFadeAmount = 0;
    this.deathCamStartPos = {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    };
  }

  private updateTitleCamera(t: number): void {
    const panAngle = Math.sin(t * 0.22) * 0.36;
    const camX = Math.sin(panAngle) * 6.8;
    const camZ = 16.8 + Math.cos(panAngle) * 1.2;
    const groundY = terrainHeightAt(camX, camZ);
    this.camera.position.set(camX, Math.max(groundY + 2.2, 2.7), camZ);
    this.camera.lookAt(0, 4.4, -18);
  }

  private applyGameplayCamera(
    shake = 0,
    nowMs = 0,
    distOverride = this.camDist,
    idleOverride?: {
      active: boolean;
      positionOffset: { x: number; y: number; z: number };
      lookOffset: { x: number; y: number; z: number };
      roll: number;
      shake: number;
    },
  ): void {
    const lx = this.camFollowX + (idleOverride?.active ? idleOverride.lookOffset.x : 0);
    const ly = this.camFollowY + (idleOverride?.active ? idleOverride.lookOffset.y : 0);
    const lz = this.camFollowZ + (idleOverride?.active ? idleOverride.lookOffset.z : 0);
    this._camTarget.set(lx, ly, lz);

    const camPos = computeCameraPosition(
      this._camTarget,
      this.camYaw,
      this.camPitch,
      distOverride,
      terrainHeightAt,
      GAME_CONFIG.camera.minTerrainClearance,
    );
    const ox = idleOverride?.active ? idleOverride.positionOffset.x : 0;
    const oy = idleOverride?.active ? idleOverride.positionOffset.y : 0;
    const oz = idleOverride?.active ? idleOverride.positionOffset.z : 0;

    const totalShake = Math.max(shake, idleOverride?.active ? idleOverride.shake : 0);
    const shakeAmt = totalShake * totalShake * 0.22;
    const sx = shakeAmt > 0 ? Math.sin(nowMs * 0.08) * shakeAmt : 0;
    const sy = shakeAmt > 0 ? Math.cos(nowMs * 0.095) * shakeAmt : 0;

    const minY = terrainHeightAt(camPos.x + ox, camPos.z + oz) + 0.45;
    this.camera.position.set(camPos.x + ox + sx, Math.max(camPos.y + oy + sy, minY), camPos.z + oz);
    this.camera.lookAt(this._camTarget);
    if (idleOverride?.active && Math.abs(idleOverride.roll) > 0.0005) {
      this.camera.rotateZ(idleOverride.roll);
    }
  }

  private pushHudSnapshot(force: boolean): void {
    const speed = Math.hypot(this.velX, this.velZ);
    const frame = this.latestFrame;
    const postFrame = this.latestPostVictoryFrame;
    const combatSnap = this.combat.getSnapshot();
    const sanctumInfo = this.world.getSanctumInteractionInfo(
      this.playerX,
      this.playerZ,
      this.vorgrathDefeatedInCampaign,
    );
    const isAnyCutscenePlaying = frame.isPlayingCutscene || postFrame.isPlaying;
    const combinedLetterbox = Math.max(frame.letterboxAmount, postFrame.letterboxAmount);

    document.body.dataset.playerX = this.playerX.toFixed(2);
    document.body.dataset.playerY = this.playerY.toFixed(2);
    document.body.dataset.playerZ = this.playerZ.toFixed(2);
    document.body.dataset.cameraYaw = this.camYaw.toFixed(2);
    document.body.dataset.cameraDist = this.camDist.toFixed(2);
    document.body.dataset.cutsceneStage = postFrame.isPlaying ? postFrame.stage : frame.stage;
    document.body.dataset.timeScale = frame.timeScale.toFixed(2);
    document.body.dataset.bossHp = String(Math.round(this.vorgrathAI.hp));
    document.body.dataset.bossPhase = String(this.vorgrathAI.phase);
    document.body.dataset.bossAttack = this.vorgrathAI.currentAttack ?? 'none';
    document.body.dataset.bossBuried = String(frame.giantBuried);
    document.body.dataset.barricadeActive = String(frame.barricadeLanded);
    document.body.dataset.titleCard = String(frame.titleCardVisible);
    document.body.dataset.playerHp = String(Math.round(this.combat.hp));
    document.body.dataset.playerStamina = String(Math.round(this.combat.stamina));
    document.body.dataset.deathCount = String(this.deathCount);
    document.body.dataset.weaponState = combatSnap.weaponStance;
    document.body.dataset.comboStep = String(combatSnap.comboStep);
    document.body.dataset.muted = String(this.sound.isMuted);
    document.body.dataset.outcome = this.outcome ?? 'none';
    document.body.dataset.souls = String(this.ritual.soulsCollected);
    document.body.dataset.ritualReady = 'false';
    document.body.dataset.nearAltar = 'false';
    document.body.dataset.ritualCompleted = 'true';
    document.body.dataset.vorgrathDefeated = String(this.vorgrathDefeatedInCampaign);
    document.body.dataset.victoryCutsceneSeen = String(this.victoryCutsceneSeen);
    document.body.dataset.idleSecretActive = String(this.idleInteraction.isActive);
    document.body.dataset.idleSecretStage = this.idleInteraction.currentStage;
    document.body.dataset.endingVisible = String(postFrame.isEndingScreen);

    if (force || this.screenState === 'playing') {
      this.onHudUpdate({
        screenState: this.screenState,
        pointerLocked: this.input.isPointerLocked(),
        sensitivity: this.sensitivity,
        cameraDistance: this.camDist,
        playerX: this.playerX,
        playerY: this.playerY,
        playerZ: this.playerZ,
        isMoving: speed > 0.15,
        playerHp: this.combat.hp,
        playerMaxHp: this.combat.maxHp,
        playerStamina: this.combat.stamina,
        playerMaxStamina: this.combat.maxStamina,
        bossName: GAME_CONFIG.boss.name,
        bossTitle: GAME_CONFIG.boss.title,
        bossFullName: GAME_CONFIG.boss.fullName,
        bossPhaseLabel: this.vorgrathAI.phaseLabel,
        bossHp: this.vorgrathAI.hp,
        bossMaxHp: this.vorgrathAI.maxHp,
        bossHudVisible: frame.bossHudVisible && !this.vorgrathAI.isDead,
        deathCount: this.deathCount,
        deathFadeAmount: this.deathFadeAmount,
        cutsceneStage: frame.stage,
        isPlayingCutscene: isAnyCutscenePlaying,
        letterboxAmount: combinedLetterbox,
        titleCardVisible: frame.titleCardVisible,
        titleCardProgress: frame.titleCardProgress,
        isMuted: this.sound.isMuted,
        outcome: this.outcome,
        timeScale: frame.timeScale,
        soulsCollected: this.ritual.soulsCollected,
        totalSouls: this.ritual.totalSouls,
        ritualReady: false,
        nearAltar: false,
        isChannelingRitual: false,
        ritualCompleted: true,
        sanctumPromptVisible: sanctumInfo.inRange && !isAnyCutscenePlaying && this.pendingEndOutcome !== 'defeat',
        sanctumPromptText: sanctumInfo.promptText,
        sanctumDialogOpen: this.sanctumDialogOpen,
        sanctumTitle: sanctumInfo.title,
        sanctumStatusLabel: sanctumInfo.statusLabel,
        sanctumBody: sanctumInfo.body,
        vorgrathDefeatedInCampaign: this.vorgrathDefeatedInCampaign,
        victoryCutsceneSeen: this.victoryCutsceneSeen,
        victoryToastText: this.victoryToastText,
        pantheonCard: postFrame.pantheonCard,
        blackoutOpacity: postFrame.blackoutOpacity,
        endingReveal: postFrame.endingReveal,
        idleSecretActive: this.idleInteraction.isActive,
        idleSecretStage: this.idleInteraction.currentStage,
      });
    }
  }

  private loadCampaignState(): {
    deathCount: number;
    vorgrathDefeatedInCampaign: boolean;
    victoryCutsceneSeen: boolean;
  } {
    try {
      if (typeof localStorage === 'undefined') {
        return { deathCount: 0, vorgrathDefeatedInCampaign: false, victoryCutsceneSeen: false };
      }
      const raw = localStorage.getItem('eclipse_reino_sem_deus_campaign_v1');
      if (!raw) {
        return { deathCount: 0, vorgrathDefeatedInCampaign: false, victoryCutsceneSeen: false };
      }
      const parsed = JSON.parse(raw) as {
        deathCount?: unknown;
        vorgrathDefeatedInCampaign?: unknown;
        victoryCutsceneSeen?: unknown;
      };
      const deathCount =
        typeof parsed.deathCount === 'number' && Number.isFinite(parsed.deathCount) && parsed.deathCount >= 0
          ? Math.floor(parsed.deathCount)
          : 0;
      const vorgrathDefeatedInCampaign = parsed.vorgrathDefeatedInCampaign === true;
      const victoryCutsceneSeen = parsed.victoryCutsceneSeen === true;
      return { deathCount, vorgrathDefeatedInCampaign, victoryCutsceneSeen };
    } catch {
      return { deathCount: 0, vorgrathDefeatedInCampaign: false, victoryCutsceneSeen: false };
    }
  }

  private saveCampaignState(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        'eclipse_reino_sem_deus_campaign_v1',
        JSON.stringify({
          deathCount: this.deathCount,
          vorgrathDefeatedInCampaign: this.vorgrathDefeatedInCampaign,
          victoryCutsceneSeen: this.victoryCutsceneSeen,
        }),
      );
    } catch {
      // Ignore storage quota / restricted iframe errors gracefully
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);

    this.input.dispose();
    this.sound.dispose();
    this.biomeVistas.dispose();
    this.stoneGuardians.dispose();
    this.vorgrath.dispose();
    this.warrior.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.envTarget.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.mountElement) {
      this.mountElement.removeChild(this.renderer.domElement);
    }
  }
}

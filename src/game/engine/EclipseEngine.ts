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
  evaluateZoneAtmosphere,
  lerpNumber,
  normalizeAngle,
  resolveCircleObstacles,
  surfaceHeightAt,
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
import { getWeaponSpec, WEAPONS, type WeaponId } from '../combat/Weapons';
import {
  createDefaultCampaignState,
  loadCampaignState,
  resolveEndingVariant,
  saveCampaignState,
  type CampaignSaveState,
} from '../campaign/CampaignState';
import { RitualSystem } from '../combat/RitualSystem';
import { StoneGuardianRenderer } from '../entities/StoneGuardianRenderer';
import { VorgrathAIController } from '../boss/VorgrathAI';
import {
  MysteriousNpcRenderer,
  buildWandererDialogue,
  resolveWandererLocation,
  type WandererDialoguePayload,
} from '../narrative/MysteriousNpcSystem';
import {
  EchoesAndSecretsRenderer,
  getAllVisibleEchoes,
  recordPlayerDeathEcho,
} from '../exploration/EchoesAndSecretsSystem';
import {
  ECLIPSE_CYCLE_DURATION,
  EclipseSpecter,
  evaluateEclipsePhase,
} from '../world/EclipseCycleSystem';
import { type RevelationSubtitleState } from '../cutscene/PostVictoryCutscene';
import { SoundEngine } from '../audio/SoundEngine';
import {
  TRAINING_STEPS,
  forgeUpgradeArmor,
  forgeUpgradeEquippedWeapon,
  craftSacredTonic,
  getForgeWeaponQuote,
  purchaseMarketItem,
  type ForgeUpgradeQuote,
  type MarketStallId,
} from '../economy/EconomyAndServicesSystem';

export type PantheonCardSnapshot = PantheonCardState;
export type CityServiceModalKind = 'forge' | 'market' | 'tavern' | 'notice_board' | 'instructor';

export interface WeaponHudEntry {
  id: WeaponId;
  name: string;
  rarity: string;
  subtitle: string;
  description: string;
  loreQuote: string;
  unlocked: boolean;
  equipped: boolean;
  lightDamage: number;
  heavyDamage: number;
  speedScale: number;
  hasSpecialSkill: boolean;
  specialSkillName: string;
  specialSkillDesc: string;
  specialSkillCost: number;
  specialSkillCooldown: number;
  iconSvg: string;
}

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
  // Expanded RPG systems
  ashCurrency: number;
  droppedAshAmount: number;
  equippedWeaponId: WeaponId;
  equippedWeaponName: string;
  equippedWeaponRarity: string;
  equippedWeaponIconSvg: string;
  hasSpecialSkill: boolean;
  specialSkillName: string;
  specialCooldown: number;
  specialMaxCooldown: number;
  inventoryOpen: boolean;
  weaponsCatalog: WeaponHudEntry[];
  unlockedWeaponCount: number;
  discoveredSecretsCount: number;
  totalSecretsCount: number;
  inspectedEchoesCount: number;
  questStage: 'not_started' | 'active' | 'completed';
  eclipsePhaseLabel: string;
  eclipseIntensity: number;
  isTotalEclipse: boolean;
  eclipseSpecterActive: boolean;
  eclipseSpecterHp: number;
  eclipseSpecterMaxHp: number;
  npcDialogOpen: boolean;
  npcDialogue: WandererDialoguePayload | null;
  npcResponseText: string;
  loreDialogOpen: boolean;
  loreDialogTitle: string;
  loreDialogStatus: string;
  loreDialogBody: string;
  revelationSubtitle: RevelationSubtitleState;
  canSkipPostVictoryCutscene: boolean;
  currentRegionName: string;
  // Cinzavale Economy, Equipment Upgrades, Flasks & Training
  equippedWeaponLevel: number;
  armorTier: number;
  healFlasks: number;
  maxHealFlasks: number;
  buffElixirs: number;
  materials: {
    iron: number;
    rootCore: number;
    runicShard: number;
  };
  ownedItems: string[];
  cityServiceModal: CityServiceModalKind | null;
  activeMarketStall: MarketStallId;
  cityServiceFeedback: string;
  forgeQuote: ForgeUpgradeQuote;
  drawbridgeLowered: boolean;
  bountyAccepted: boolean;
  bountyKills: number;
  bountyCompleted: boolean;
  rumorAccepted: boolean;
  rumorCompleted: boolean;
  trainingActive: boolean;
  trainingStep: number;
  trainingTitle: string;
  trainingPrompt: string;
  trainingCompleted: boolean;
  trainingSkipped: boolean;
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
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly runtimeObstacles: WorldObstacle[] = [];
  private readonly bossObstacle: WorldObstacle;
  private readonly wandererNpc = new MysteriousNpcRenderer();
  private readonly echoesAndSecrets = new EchoesAndSecretsRenderer();
  private readonly eclipseSpecter: EclipseSpecter;

  // Player state
  private playerX = GAME_CONFIG.player.spawnX;
  private playerY = surfaceHeightAt(GAME_CONFIG.player.spawnX, GAME_CONFIG.player.spawnZ, true);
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
  private campaign: CampaignSaveState = createDefaultCampaignState();
  private deathCount = 0;
  private deathRecordedThisLife = false;
  private vorgrathDefeatedInCampaign = false;
  private victoryCutsceneSeen = false;
  private brazierWestLit = false;
  private brazierEastLit = false;
  private sanctumDialogOpen = false;
  private inventoryOpen = false;
  private npcDialogOpen = false;
  private npcDialoguePayload: WandererDialoguePayload | null = null;
  private npcResponseText = '';
  private loreDialogOpen = false;
  private loreDialogTitle = '';
  private loreDialogStatus = '';
  private loreDialogBody = '';
  private lastEclipseTotal = false;
  private eclipseSaveTimer = 0;
  private victoryToastText = '';
  private victoryToastTimer = 0;
  private lastIdleJumpVelY = 0;
  private lastIdleStage: IdleInteractionStage = 'inactive';

  // Cinzavale city services, combat training & northern approach dread audio
  private activeCityModal: CityServiceModalKind | null = null;
  private activeMarketStall: MarketStallId = 'alquimista';
  private cityServiceFeedback = '';
  private trainingSessionActive = false;
  private presenceAudioTimer = 2.6;

  private readonly floorHeightAt = (x: number, z: number): number =>
    surfaceHeightAt(x, z, this.campaign.drawbridgeLowered);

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
        antialias: false,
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
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyRetroResolution(
      this.mountElement.clientWidth || window.innerWidth,
      Math.max(1, this.mountElement.clientHeight || window.innerHeight),
    );

    this.renderer.domElement.setAttribute('data-testid', 'eclipse-canvas');
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.imageRendering = 'pixelated';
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
    this.hemiLight = new THREE.HemisphereLight(
      GAME_CONFIG.atmosphere.hemiSkyHex,
      GAME_CONFIG.atmosphere.hemiGroundHex,
      GAME_CONFIG.atmosphere.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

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

    this.rimLight = new THREE.DirectionalLight(
      GAME_CONFIG.atmosphere.rimLightHex,
      GAME_CONFIG.atmosphere.rimLightIntensity,
    );
    this.rimLight.position.set(-14, 14, -26);
    this.scene.add(this.rimLight);

    // Build procedural textures, world, warrior, and Vorgrath boss
    this.textures = createProceduralTextureSet(this.renderer.capabilities.getMaxAnisotropy());
    this.world = new DarkFantasyWorld(this.textures);
    this.scene.add(this.world.group);

    this.campaign = this.loadCampaignState();
    this.deathCount = this.campaign.deathCount;
    this.vorgrathDefeatedInCampaign = this.campaign.vorgrathDefeatedInCampaign;
    this.victoryCutsceneSeen = this.campaign.victoryCutsceneSeen;
    this.combat.setEquippedWeapon(this.campaign.equippedWeapon);
    this.syncEquipmentAndWorld();
    const cryptUnlocked = this.campaign.discoveredSecrets.includes('secret-brazier-puzzle');
    this.brazierWestLit = cryptUnlocked;
    this.brazierEastLit = cryptUnlocked;
    this.world.setSecretCryptOpened(cryptUnlocked);
    this.world.updateSanctumState(this.vorgrathDefeatedInCampaign, 0);

    this.ritual.enableRuinPatrolMode();
    this.stoneGuardians = new StoneGuardianRenderer(this.textures);
    this.stoneGuardians.group.visible = true;
    this.stoneGuardians.sync(this.ritual, 0, 0, 0);
    this.scene.add(this.stoneGuardians.group);

    this.wandererNpc.setSpot(resolveWandererLocation(this.campaign));
    this.scene.add(this.wandererNpc.group);

    this.eclipseSpecter = new EclipseSpecter(this.textures);
    this.eclipseSpecter.resetEncounter(this.campaign.eclipse.defeatedEclipseCreature);
    this.scene.add(this.eclipseSpecter.group);

    this.scene.add(this.echoesAndSecrets.group);
    const initialEclipse = evaluateEclipsePhase(this.campaign.eclipse.cycleTime);
    this.lastEclipseTotal = initialEclipse.isTotalEclipse;
    this.echoesAndSecrets.syncWithCampaign(
      this.campaign,
      this.brazierWestLit,
      this.brazierEastLit,
      initialEclipse.isTotalEclipse,
    );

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
      onSpecialSkill: () => this.handleSpecialSkillInput(),
      onToggleInventory: () => this.toggleInventory(),
      onSelectWeapon: (slot) => this.selectWeaponSlot(slot),
      onSwapWeapon: () => this.swapWeapon(),
      onSkipCutscene: () => this.skipPostVictoryCutscene(),
      onInteract: () => this.handleInteractInput(),
      onUseHealFlask: () => this.useHealFlask(),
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

  private syncEquipmentAndWorld(): void {
    const wLevel = this.campaign.weaponLevels[this.campaign.equippedWeapon] ?? 0;
    this.combat.setEquipmentModifiers(wLevel, this.campaign.armorTier);
    this.combat.setMaxHpBonus(this.campaign.maxHpBonus);
    if (this.campaign.ownedItems.includes('city-alley-chest')) {
      this.world.cityBuilder.openAlleyChestVisual();
    }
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
      this.playerY = this.floorHeightAt(this.playerX, this.playerZ);
      this.camFollowX = this.playerX;
      this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
      this.camFollowZ = this.playerZ;
      this.camYaw = this.targetCamYaw;
      this.camPitch = this.targetCamPitch;
      this.camDist = this.targetCamDist;
      this.applyGameplayCamera();
    }
    if (!this.campaign.training.completed && !this.campaign.training.skipped) {
      this.trainingSessionActive = true;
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
    this.inventoryOpen = false;
    this.npcDialogOpen = false;
    this.npcResponseText = '';
    this.loreDialogOpen = false;
    this.activeCityModal = null;
    this.cityServiceFeedback = '';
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
    this.eclipseSpecter.resetEncounter(this.campaign.eclipse.defeatedEclipseCreature);
    this.world.updateBarricades(0, false, false);
    this.world.updateGroundCracks(0, 0);
    this.world.updateSanctumState(this.vorgrathDefeatedInCampaign, this.elapsedTime);
    this.syncWorldRenderers();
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
    this.campaign = createDefaultCampaignState();
    this.deathCount = 0;
    this.vorgrathDefeatedInCampaign = false;
    this.victoryCutsceneSeen = false;
    this.deathRecordedThisLife = false;
    this.brazierWestLit = false;
    this.brazierEastLit = false;
    this.inventoryOpen = false;
    this.npcDialogOpen = false;
    this.loreDialogOpen = false;
    this.activeCityModal = null;
    this.cityServiceFeedback = '';
    this.combat.setEquippedWeapon(this.campaign.equippedWeapon);
    this.syncEquipmentAndWorld();
    this.world.setSecretCryptOpened(false);
    this.wandererNpc.setSpot(resolveWandererLocation(this.campaign));
    this.eclipseSpecter.resetEncounter(false);
    this.syncWorldRenderers();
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
    this.inventoryOpen = false;
    this.npcDialogOpen = false;
    this.npcResponseText = '';
    this.loreDialogOpen = false;
    this.activeCityModal = null;
    this.cityServiceFeedback = '';
    this.victoryToastText = '';
    this.victoryToastTimer = 0;
    this.velY = 0;
    this.combat.reset();
    this.syncEquipmentAndWorld();
    this.warrior.resetPose();
    this.eclipseSpecter.resetEncounter(this.campaign.eclipse.defeatedEclipseCreature);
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
      // Respawn inside the northern clearing approach directly into boss combat
      this.ritual.enableRuinPatrolMode();

      this.playerX = 0;
      this.playerZ = GAME_CONFIG.boss.arenaZ + 15.0;
      this.playerY = this.floorHeightAt(this.playerX, this.playerZ);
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
    this.syncWorldRenderers();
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
    if (this.closeAnyModal()) {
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

  private hasOpenModal(): boolean {
    return (
      this.sanctumDialogOpen ||
      this.inventoryOpen ||
      this.npcDialogOpen ||
      this.loreDialogOpen ||
      this.activeCityModal !== null
    );
  }

  closeAnyModal(): boolean {
    if (!this.hasOpenModal()) return false;
    this.sanctumDialogOpen = false;
    this.inventoryOpen = false;
    this.activeCityModal = null;
    this.cityServiceFeedback = '';
    if (this.npcDialogOpen) {
      this.closeNpcDialog();
      return true;
    }
    this.loreDialogOpen = false;
    this.idleInteraction.recordAction(true);
    this.pushHudSnapshot(true);
    return true;
  }

  closeSanctumDialog(): void {
    if (!this.sanctumDialogOpen) return;
    this.sanctumDialogOpen = false;
    this.idleInteraction.recordAction(true);
    this.pushHudSnapshot(true);
  }

  closeLoreDialog(): void {
    if (!this.loreDialogOpen) return;
    this.loreDialogOpen = false;
    this.idleInteraction.recordAction(true);
    this.pushHudSnapshot(true);
  }

  closeCityModal(): void {
    if (!this.activeCityModal) return;
    this.activeCityModal = null;
    this.cityServiceFeedback = '';
    this.idleInteraction.recordAction(true);
    this.pushHudSnapshot(true);
  }

  selectMarketStall(stall: MarketStallId): void {
    this.activeMarketStall = stall;
    this.cityServiceFeedback = '';
    this.pushHudSnapshot(true);
  }

  useHealFlask(): void {
    if (this.isGameplayInputBlocked()) return;
    this.unlockAudioOnGesture();
    this.interruptIdleSecretIfNeeded(true);

    if (this.campaign.healFlasks > 0) {
      if (this.combat.useHealFlask(45, false)) {
        this.campaign.healFlasks--;
        this.sound.playHealFlask();
        this.saveCampaignState();
        this.showToast(`Frasco de Brasa usado (+45 Vida) · Restam ${this.campaign.healFlasks}`, 3.0);
        this.pushHudSnapshot(true);
      } else {
        this.showToast('Sua Vida já está completa.', 2.2);
      }
      return;
    }

    if (this.campaign.buffElixirs > 0) {
      if (this.combat.useHealFlask(45, true)) {
        this.campaign.buffElixirs--;
        this.sound.playHealFlask();
        this.saveCampaignState();
        this.showToast('Elixir de Cinza Viva consumido (+45 Vida e Vigor)!', 3.4);
        this.pushHudSnapshot(true);
      }
      return;
    }

    this.showToast('Sem Frascos de Brasa! Reabasteça no Mercado ou na Taverna de Cinzavale.', 3.2);
  }

  buyMarketItem(itemId: string): void {
    const res = purchaseMarketItem(this.campaign, itemId);
    this.cityServiceFeedback = res.message;
    if (res.ok) {
      this.sound.playPurchaseCoin();
      this.syncEquipmentAndWorld();
      this.saveCampaignState();
      this.showToast(res.message, 3.4);
    }
    this.pushHudSnapshot(true);
  }

  upgradeEquippedWeaponForge(): void {
    const res = forgeUpgradeEquippedWeapon(this.campaign);
    this.cityServiceFeedback = res.message;
    if (res.ok) {
      this.sound.playForgeHammer();
      this.syncEquipmentAndWorld();
      this.saveCampaignState();
      this.showToast(res.message, 3.6);
    }
    this.pushHudSnapshot(true);
  }

  upgradeArmorForge(): void {
    const res = forgeUpgradeArmor(this.campaign);
    this.cityServiceFeedback = res.message;
    if (res.ok) {
      this.sound.playForgeHammer();
      this.syncEquipmentAndWorld();
      this.saveCampaignState();
      this.showToast(res.message, 3.6);
    }
    this.pushHudSnapshot(true);
  }

  craftTonicForge(): void {
    const res = craftSacredTonic(this.campaign);
    this.cityServiceFeedback = res.message;
    if (res.ok) {
      this.sound.playForgeHammer();
      this.syncEquipmentAndWorld();
      this.saveCampaignState();
      this.showToast(res.message, 3.6);
    }
    this.pushHudSnapshot(true);
  }

  restAtTavern(): void {
    this.combat.restoreFull();
    this.campaign.healFlasks = this.campaign.maxHealFlasks;
    this.sound.playHealFlask();
    this.saveCampaignState();
    this.cityServiceFeedback = 'Descanso concluído na lareira: Vida, Estamina e Frascos restaurados!';
    this.showToast('Descanso no Corvo Cinzento · Forças e Frascos restaurados', 3.4);
    this.pushHudSnapshot(true);
  }

  acceptTavernRumor(): void {
    if (!this.campaign.sideQuests.rumorAccepted) {
      this.campaign.sideQuests.rumorAccepted = true;
      this.sound.playRitualChime();
      this.saveCampaignState();
      this.cityServiceFeedback =
        'Rumor anotado: explore o beco escondido a sudeste da cidade ou os acampamentos no Caminho do Norte.';
    } else if (this.campaign.sideQuests.rumorCompleted) {
      this.cityServiceFeedback = 'Você já investigou os rumores do Corvo Cinzento.';
    } else {
      this.cityServiceFeedback =
        'Investigue o beco oculto de Cinzavale ou os diários da expedição ao norte.';
    }
    this.pushHudSnapshot(true);
  }

  acceptNoticeBounty(): void {
    if (!this.campaign.sideQuests.bountyAccepted) {
      this.campaign.sideQuests.bountyAccepted = true;
      this.sound.playRitualChime();
      this.saveCampaignState();
      this.cityServiceFeedback =
        'Contrato aceito: derrote pelo menos 1 Guardião das Ruínas além da Ponte Levadiça.';
    } else {
      this.cityServiceFeedback =
        this.campaign.sideQuests.bountyKills > 0
          ? 'Guardião abatido! Reivindique sua recompensa.'
          : 'Derrote 1 Guardião das Ruínas ao norte do fosso.';
    }
    this.pushHudSnapshot(true);
  }

  claimNoticeBounty(): void {
    if (
      this.campaign.sideQuests.bountyAccepted &&
      !this.campaign.sideQuests.bountyCompleted &&
      this.campaign.sideQuests.bountyKills >= 1
    ) {
      this.campaign.sideQuests.bountyCompleted = true;
      this.campaign.ashCurrency += 95;
      this.campaign.materials.rootCore += 1;
      this.sound.playSecretUnlockChime();
      this.saveCampaignState();
      this.cityServiceFeedback = 'Contrato cumprido! +95 Cinzas e +1 Núcleo de Raiz recebidos.';
      this.showToast('CONTRATO CUMPRIDO · +95 Cinzas e 1 Núcleo de Raiz', 4.0);
    } else {
      this.cityServiceFeedback = 'Abata um Guardião das Ruínas primeiro para reivindicar o prêmio.';
    }
    this.pushHudSnapshot(true);
  }

  startCombatTraining(): void {
    this.campaign.training.step = 0;
    this.campaign.training.completed = false;
    this.campaign.training.skipped = false;
    this.trainingSessionActive = true;
    this.activeCityModal = null;
    this.cityServiceFeedback = '';
    this.sound.playSwordDraw();
    this.saveCampaignState();
    this.showToast('Treino do Pátio iniciado — siga os 5 passos com os Bonecos.', 3.6);
    this.pushHudSnapshot(true);
  }

  skipCombatTraining(): void {
    this.campaign.training.skipped = true;
    this.trainingSessionActive = false;
    if (this.activeCityModal === 'instructor') {
      this.activeCityModal = null;
    }
    this.sound.playEchoWhisper();
    this.saveCampaignState();
    this.showToast('Treinamento ignorado. Você pode retomá-lo com o Capitão Vaelen.', 3.2);
    this.pushHudSnapshot(true);
  }

  toggleInventory(): void {
    if (
      this.disposed ||
      this.screenState !== 'playing' ||
      this.latestFrame.controlsLocked ||
      this.latestPostVictoryFrame.controlsLocked ||
      this.pendingEndOutcome === 'defeat'
    ) {
      return;
    }
    this.unlockAudioOnGesture();
    this.interruptIdleSecretIfNeeded(true);
    this.sanctumDialogOpen = false;
    this.loreDialogOpen = false;
    this.activeCityModal = null;
    if (this.npcDialogOpen) {
      this.closeNpcDialog();
    }
    this.inventoryOpen = !this.inventoryOpen;
    this.combat.setBlockDesired(false);
    this.pushHudSnapshot(true);
  }

  equipWeapon(weaponId: WeaponId): boolean {
    if (!this.campaign.unlockedWeapons.includes(weaponId)) return false;
    if (this.campaign.equippedWeapon === weaponId) return true;
    this.campaign.equippedWeapon = weaponId;
    this.combat.setEquippedWeapon(weaponId);
    this.syncEquipmentAndWorld();
    this.sound.playSwordDraw();
    this.saveCampaignState();
    this.showToast(`Equipado: ${getWeaponSpec(weaponId).name}`, 3.5);
    this.pushHudSnapshot(true);
    return true;
  }

  selectWeaponSlot(slot: 1 | 2): void {
    if (this.screenState !== 'playing' || this.latestFrame.controlsLocked || this.latestPostVictoryFrame.controlsLocked) {
      return;
    }
    const target: WeaponId = slot === 1 ? 'exiled_greatsword' : 'martelo_deus_enraizado';
    if (!this.campaign.unlockedWeapons.includes(target)) {
      if (slot === 2) {
        this.showToast('Derrote Vorgrath para obter o Martelo do Deus Enraizado.', 3.2);
      }
      return;
    }
    this.equipWeapon(target);
  }

  swapWeapon(): void {
    if (this.campaign.unlockedWeapons.length < 2) return;
    const next: WeaponId =
      this.campaign.equippedWeapon === 'exiled_greatsword'
        ? 'martelo_deus_enraizado'
        : 'exiled_greatsword';
    this.equipWeapon(next);
  }

  chooseWandererOption(optionId: string): void {
    if (!this.npcDialogOpen || !this.npcDialoguePayload) return;
    const opt = this.npcDialoguePayload.options.find((o) => o.id === optionId);
    if (!opt) return;
    if (opt.action === 'close') {
      this.closeNpcDialog();
      return;
    }

    if (opt.action === 'accept_quest') {
      this.campaign.npc.questStage = 'active';
      this.sound.playRitualChime();
    } else if (opt.action === 'claim_quest' && !this.campaign.npc.questRewardClaimed) {
      this.campaign.npc.questStage = 'completed';
      this.campaign.npc.questRewardClaimed = true;
      this.campaign.ashCurrency += 250;
      this.campaign.maxHpBonus = Math.min(80, this.campaign.maxHpBonus + 20);
      this.combat.setMaxHpBonus(this.campaign.maxHpBonus);
      this.combat.heal(40);
      this.sound.playSecretUnlockChime();
      this.showToast('VIGÍLIA CONCLUÍDA · +250 Cinzas e +20 Vida Máx!', 5.0);
    } else if (opt.action === 'choice_honor') {
      this.campaign.npc.choices.stance = 'honor';
      this.campaign.narrative.honoredFallen = true;
      this.sound.playEchoWhisper();
    } else if (opt.action === 'choice_roots') {
      this.campaign.npc.choices.stance = 'roots';
      this.campaign.narrative.studiedRoots = true;
      this.sound.playEchoWhisper();
    } else if (opt.action === 'choice_eclipse') {
      this.campaign.npc.choices.stance = 'eclipse';
      this.campaign.narrative.embracedEclipse = true;
      this.sound.playEclipseShift();
    }

    this.saveCampaignState();
    const eclipseSnap = evaluateEclipsePhase(this.campaign.eclipse.cycleTime);
    this.npcDialoguePayload = buildWandererDialogue(this.campaign, eclipseSnap.isTotalEclipse);
    this.npcResponseText = opt.responseText;
    this.pushHudSnapshot(true);
  }

  closeNpcDialog(): void {
    if (!this.npcDialogOpen) return;
    this.npcDialogOpen = false;
    this.npcResponseText = '';
    const spot = this.wandererNpc.getCurrentSpot();
    const talkKey = `met_${spot.id}`;
    if (!this.campaign.npc.talkedIds.includes(talkKey)) {
      this.campaign.npc.talkedIds.push(talkKey);
      this.campaign.npc.encounterCount++;
    }
    if (this.campaign.vorgrathDefeatedInCampaign && !this.campaign.npc.talkedIds.includes('post_victory_city')) {
      this.campaign.npc.talkedIds.push('post_victory_city');
    }
    this.wandererNpc.setSpot(resolveWandererLocation(this.campaign));
    this.saveCampaignState();
    this.idleInteraction.recordAction(true);
    this.pushHudSnapshot(true);
  }

  skipPostVictoryCutscene(): void {
    if (this.disposed || !this.postVictoryCutscene.isPlaying) return;
    if (this.postVictoryCutscene.skipToEndingScreen(this.victoryCutsceneSeen)) {
      this.latestPostVictoryFrame = this.postVictoryCutscene.getFrameState();
      this.biomeVistas.sync(this.latestPostVictoryFrame, this.elapsedTime, 0);
      this.sound.setCutsceneFade(0);
      this.pushHudSnapshot(true);
    }
  }

  continueExploring(): void {
    if (this.disposed || !this.postVictoryCutscene.isEndingScreen) return;
    this.unlockAudioOnGesture();
    this.postVictoryCutscene.finishToExplore();
    this.victoryCutsceneSeen = true;
    this.campaign.victoryCutsceneSeen = true;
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
    this.showToast(`VORGRATH PURIFICADO · Caminho norte ao ${GAME_CONFIG.landmark.name} aberto`, 6.0);
    this.pushHudSnapshot(true);
  }

  replayVictoryCutscene(): void {
    if (this.disposed || !this.victoryCutsceneSeen) return;
    this.unlockAudioOnGesture();
    this.sanctumDialogOpen = false;
    this.inventoryOpen = false;
    this.npcDialogOpen = false;
    this.loreDialogOpen = false;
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
      this.floorHeightAt,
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
      { endingVariant: resolveEndingVariant(this.campaign), allowSkip: true },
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
    this.playerY = this.floorHeightAt(this.playerX, this.playerZ);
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
      this.hasOpenModal()
    );
  }

  private showToast(text: string, duration = 4.2): void {
    this.victoryToastText = text;
    this.victoryToastTimer = duration;
  }

  private syncWorldRenderers(): void {
    const ec = evaluateEclipsePhase(this.campaign.eclipse.cycleTime);
    const cryptUnlocked = this.campaign.discoveredSecrets.includes('secret-brazier-puzzle');
    this.world.setSecretCryptOpened(cryptUnlocked);
    this.echoesAndSecrets.syncWithCampaign(
      this.campaign,
      this.brazierWestLit,
      this.brazierEastLit,
      ec.isTotalEclipse,
    );
    this.wandererNpc.setSpot(resolveWandererLocation(this.campaign));
  }

  private interruptIdleSecretIfNeeded(fromInput = true): void {
    const groundY = this.floorHeightAt(this.playerX, this.playerZ);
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
    this.keyLight.color.setHex(GAME_CONFIG.atmosphere.keyLightHex);
    this.keyLight.intensity = GAME_CONFIG.atmosphere.keyLightIntensity;
    this.hemiLight.intensity = GAME_CONFIG.atmosphere.hemiIntensity;
  }

  private getCombatAimYaw(): number {
    return this.input.isPointerLocked()
      ? computeCameraAimYaw(this.camYaw)
      : this.playerYaw;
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
      if (
        this.trainingSessionActive &&
        !this.campaign.training.completed &&
        !this.campaign.training.skipped &&
        this.campaign.training.step === 4
      ) {
        this.campaign.training.step = 5;
        this.campaign.training.completed = true;
        this.trainingSessionActive = false;
        this.campaign.ashCurrency += 60;
        this.sound.playSecretUnlockChime();
        this.saveCampaignState();
        this.showToast('TREINO CONCLUÍDO · +60 Cinzas concedidas pelo Capitão Vaelen!', 4.2);
      }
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
    const aimYaw = this.getCombatAimYaw();
    const atkRes = this.combat.tryStartAttack(type, aimYaw);
    if (atkRes.drewSword) {
      this.sound.playSwordDraw();
      this.pushHudSnapshot(true);
    } else if (atkRes.started) {
      if (this.combat.equippedWeaponId === 'martelo_deus_enraizado') {
        this.sound.playHammerSwing(type === 'heavy');
      } else {
        this.sound.playSwordSwing(type === 'heavy');
      }
      this.pushHudSnapshot(true);
    }
  }

  private handleSpecialSkillInput(): void {
    if (this.isGameplayInputBlocked()) return;
    this.unlockAudioOnGesture();
    this.interruptIdleSecretIfNeeded(true);
    if (!getWeaponSpec(this.combat.equippedWeaponId).hasSpecialSkill) {
      this.showToast('Equipe o Martelo do Deus Enraizado [2 / Tab] para usar o Golpe Telúrico.', 3.2);
      this.pushHudSnapshot(true);
      return;
    }
    const aimYaw = this.getCombatAimYaw();
    const res = this.combat.tryStartSpecialSkill(aimYaw);
    if (res.drewSword) {
      this.sound.playSwordDraw();
      this.pushHudSnapshot(true);
    } else if (res.started) {
      this.sound.playHammerSwing(true);
      this.pushHudSnapshot(true);
    }
  }

  private findNearestCityOrPathTarget() {
    let best:
      | (typeof this.world.cityBuilder.interactables)[number]
      | (typeof this.world.forgottenPath.interactables)[number]
      | null = null;
    let bestDist = Infinity;

    for (const t of this.world.cityBuilder.interactables) {
      const d = Math.hypot(this.playerX - t.x, this.playerZ - t.z);
      if (d <= t.radius && d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    for (const t of this.world.forgottenPath.interactables) {
      const d = Math.hypot(this.playerX - t.x, this.playerZ - t.z);
      if (d <= t.radius && d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  private resolveActiveInteractPrompt(): { promptText: string } | null {
    const ec = evaluateEclipsePhase(this.campaign.eclipse.cycleTime);
    if (this.wandererNpc.isPlayerInRange(this.playerX, this.playerZ)) {
      return { promptText: '[E] Falar com O Errante das Cinzas' };
    }
    const cryptOpen = this.campaign.discoveredSecrets.includes('secret-brazier-puzzle');
    const worldPrompt = this.echoesAndSecrets.getNearestPrompt(
      this.playerX,
      this.playerZ,
      this.campaign,
      this.brazierWestLit,
      this.brazierEastLit,
      cryptOpen,
      ec.isTotalEclipse,
    );
    if (worldPrompt) return worldPrompt;

    const serviceTarget = this.findNearestCityOrPathTarget();
    if (serviceTarget) {
      if (serviceTarget.kind === 'drawbridge_lever') {
        return {
          promptText: this.campaign.drawbridgeLowered
            ? '[E] Erguer Ponte Levadiça'
            : '[E] Abaixar Ponte Levadiça',
        };
      }
      if (serviceTarget.kind === 'city_chest' && this.campaign.ownedItems.includes('city-alley-chest')) {
        return { promptText: '[E] Arca do Beco (Já Saqueada)' };
      }
      return { promptText: serviceTarget.label };
    }

    const cityInfo = this.world.getCityInteractionInfo(
      this.playerX,
      this.playerZ,
      this.vorgrathDefeatedInCampaign,
      ec.isTotalEclipse,
    );
    if (cityInfo) return { promptText: cityInfo.promptText };

    const sanctumInfo = this.world.getSanctumInteractionInfo(
      this.playerX,
      this.playerZ,
      this.vorgrathDefeatedInCampaign,
    );
    if (sanctumInfo.inRange) return { promptText: sanctumInfo.promptText };
    return null;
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

    if (this.hasOpenModal()) {
      this.closeAnyModal();
      return;
    }

    const ec = evaluateEclipsePhase(this.campaign.eclipse.cycleTime);

    // 1. Recurring Mysterious NPC ("O Errante das Cinzas")
    if (this.wandererNpc.isPlayerInRange(this.playerX, this.playerZ)) {
      this.npcDialoguePayload = buildWandererDialogue(this.campaign, ec.isTotalEclipse);
      this.npcResponseText = '';
      this.npcDialogOpen = true;
      this.combat.setBlockDesired(false);
      this.sound.playEchoWhisper();
      this.pushHudSnapshot(true);
      return;
    }

    // 2. Bloodstain Recovery, Echoes of Death, or Environmental Secrets
    const cryptOpen = this.campaign.discoveredSecrets.includes('secret-brazier-puzzle');
    const worldPrompt = this.echoesAndSecrets.getNearestPrompt(
      this.playerX,
      this.playerZ,
      this.campaign,
      this.brazierWestLit,
      this.brazierEastLit,
      cryptOpen,
      ec.isTotalEclipse,
    );
    if (worldPrompt) {
      if (worldPrompt.type === 'bloodstain' && this.campaign.droppedAsh) {
        const recovered = this.campaign.droppedAsh.amount;
        this.campaign.ashCurrency += recovered;
        this.campaign.droppedAsh = null;
        this.sound.playSoulPickup();
        this.syncWorldRenderers();
        this.saveCampaignState();
        this.showToast(`CINZAS RECUPERADAS · +${recovered} Cinzas`, 4.0);
        this.pushHudSnapshot(true);
        return;
      }

      if (worldPrompt.type === 'secret') {
        this.handleSecretInteraction(worldPrompt.id, ec.isTotalEclipse);
        return;
      }

      if (worldPrompt.type === 'echo') {
        const echo = getAllVisibleEchoes(this.campaign).find((e) => e.id === worldPrompt.id);
        if (echo) {
          if (!this.campaign.inspectedEchoIds.includes(echo.id)) {
            this.campaign.inspectedEchoIds.push(echo.id);
            this.campaign.ashCurrency += 25;
            this.saveCampaignState();
          }
          this.sound.playEchoWhisper();
          this.loreDialogTitle = echo.title;
          this.loreDialogStatus = `${echo.subtitle} · +25 Cinzas`;
          this.loreDialogBody = echo.body;
          this.loreDialogOpen = true;
          this.pushHudSnapshot(true);
          return;
        }
      }
    }

    // 2b. Cinzavale Services, Drawbridge Levers, Chest & Forgotten Path Lore Notes
    const serviceTarget = this.findNearestCityOrPathTarget();
    if (serviceTarget) {
      if (
        serviceTarget.kind === 'forge' ||
        serviceTarget.kind === 'tavern' ||
        serviceTarget.kind === 'notice_board' ||
        serviceTarget.kind === 'instructor'
      ) {
        this.activeCityModal = serviceTarget.kind;
        this.cityServiceFeedback = '';
        this.combat.setBlockDesired(false);
        this.sound.playRitualChime();
        this.pushHudSnapshot(true);
        return;
      }

      if (serviceTarget.kind === 'market') {
        this.activeMarketStall = serviceTarget.stallId ?? 'alquimista';
        this.activeCityModal = 'market';
        this.cityServiceFeedback = '';
        this.combat.setBlockDesired(false);
        this.sound.playPurchaseCoin();
        this.pushHudSnapshot(true);
        return;
      }

      if (serviceTarget.kind === 'drawbridge_lever') {
        this.campaign.drawbridgeLowered = !this.campaign.drawbridgeLowered;
        this.sound.playDrawbridgeCreak();
        this.saveCampaignState();
        this.showToast(
          this.campaign.drawbridgeLowered
            ? 'Ponte Levadiça abaixada — passagem ao norte liberada.'
            : 'Ponte Levadiça erguida — fosso fechado.',
          3.5,
        );
        this.pushHudSnapshot(true);
        return;
      }

      if (serviceTarget.kind === 'lore_note') {
        const firstRead = !this.campaign.discoveredNotes.includes(serviceTarget.id);
        if (firstRead) {
          this.campaign.discoveredNotes.push(serviceTarget.id);
          this.campaign.ashCurrency += 15;
          if (this.campaign.sideQuests.rumorAccepted && !this.campaign.sideQuests.rumorCompleted) {
            this.campaign.sideQuests.rumorCompleted = true;
            this.campaign.ashCurrency += 45;
          }
          this.saveCampaignState();
        }
        this.sound.playEchoWhisper();
        this.loreDialogTitle = serviceTarget.noteTitle ?? serviceTarget.label;
        this.loreDialogStatus = firstRead
          ? 'REGISTRO DESCOBERTO · +15 Cinzas'
          : 'REGISTRO DE EXPEDIÇÃO';
        this.loreDialogBody = serviceTarget.noteBody ?? '';
        this.loreDialogOpen = true;
        this.pushHudSnapshot(true);
        return;
      }

      if (serviceTarget.kind === 'city_chest') {
        if (!this.campaign.ownedItems.includes('city-alley-chest')) {
          this.campaign.ownedItems.push('city-alley-chest');
          this.campaign.ashCurrency += 120;
          this.campaign.materials.iron += 1;
          this.campaign.materials.runicShard += 1;
          if (this.campaign.sideQuests.rumorAccepted && !this.campaign.sideQuests.rumorCompleted) {
            this.campaign.sideQuests.rumorCompleted = true;
            this.campaign.ashCurrency += 45;
          }
          this.world.cityBuilder.openAlleyChestVisual();
          this.sound.playSecretUnlockChime();
          this.saveCampaignState();
          this.loreDialogTitle = 'Arca Escondida do Beco de Cinzavale';
          this.loreDialogStatus = 'TESOURO DO DISTRITO · +120 Cinzas, +1 Ferro Negro, +1 Estilhaço';
          this.loreDialogBody =
            'Escondida atrás dos tonéis do beco comercial, esta arca guardava suprimentos reservados pela antiga guarda de Cinzavale antes da partida para o norte.';
          this.loreDialogOpen = true;
        } else {
          this.showToast('Esta arca já foi esvaziada.', 2.4);
        }
        this.pushHudSnapshot(true);
        return;
      }
    }

    // 3. Southern City Landmarks ("Cidade de Cinzavale")
    const cityInfo = this.world.getCityInteractionInfo(
      this.playerX,
      this.playerZ,
      this.vorgrathDefeatedInCampaign,
      ec.isTotalEclipse,
    );
    if (cityInfo) {
      if (cityInfo.kind === 'bell') {
        this.world.ringCityBell();
        this.sound.playCityBellToll();
      } else {
        this.sound.playRitualChime();
      }
      this.loreDialogTitle = cityInfo.title;
      this.loreDialogStatus = cityInfo.statusLabel;
      this.loreDialogBody = cityInfo.body;
      this.loreDialogOpen = true;
      this.pushHudSnapshot(true);
      return;
    }

    // 4. Northern Sanctuary ("Santuário dos Sem-Deus")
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

  private handleSecretInteraction(secretId: string, isTotalEclipse: boolean): void {
    if (secretId === 'secret-brazier-west' || secretId === 'secret-brazier-east') {
      if (secretId === 'secret-brazier-west') this.brazierWestLit = true;
      if (secretId === 'secret-brazier-east') this.brazierEastLit = true;
      this.sound.playSecretUnlockChime();
      if (this.brazierWestLit && this.brazierEastLit) {
        if (!this.campaign.discoveredSecrets.includes('secret-brazier-puzzle')) {
          this.campaign.discoveredSecrets.push('secret-brazier-puzzle');
        }
        this.world.setSecretCryptOpened(true);
        this.showToast('SEGREDO REVELADO · A Cripta Oriental das Ruínas abriu-se!', 5.2);
      } else {
        this.showToast('Braseiro rúnico aceso (1/2) — Acenda o braseiro oposto!', 3.8);
      }
      this.syncWorldRenderers();
      this.saveCampaignState();
      this.pushHudSnapshot(true);
      return;
    }

    if (secretId === 'secret-crypt-chest') {
      if (this.campaign.collectedUniqueRewards.includes('secret_crypt_chest_reward')) return;
      this.campaign.collectedUniqueRewards.push('secret_crypt_chest_reward');
      if (!this.campaign.discoveredSecrets.includes('secret-crypt-chest')) {
        this.campaign.discoveredSecrets.push('secret-crypt-chest');
      }
      this.campaign.ashCurrency += 300;
      this.campaign.maxHpBonus = Math.min(80, this.campaign.maxHpBonus + 25);
      this.combat.setMaxHpBonus(this.campaign.maxHpBonus);
      this.combat.heal(50);
      this.sound.playSecretUnlockChime();
      this.syncWorldRenderers();
      this.saveCampaignState();
      this.loreDialogTitle = 'Arca dos Guardiões Antigos';
      this.loreDialogStatus = 'SEGREDO ÚNICO CONQUISTADO · +300 Cinzas & +25 Vida Máx';
      this.loreDialogBody =
        'Dentro da cripta oculta repousava a oferenda selada dos primeiros guardiões de Cinzavale. Sua vitalidade máxima aumentou permanentemente.';
      this.loreDialogOpen = true;
      this.pushHudSnapshot(true);
      return;
    }

    if (secretId === 'secret-west-shrine') {
      if (!this.campaign.discoveredSecrets.includes('secret-west-shrine')) {
        this.campaign.discoveredSecrets.push('secret-west-shrine');
        this.campaign.ashCurrency += 150;
      }
      this.combat.heal(this.combat.maxHp);
      this.sound.playRitualChime();
      this.syncWorldRenderers();
      this.saveCampaignState();
      this.loreDialogTitle = 'Altar Abandonado do Oeste';
      this.loreDialogStatus = 'SEGREDO ANTIGO · +150 Cinzas & Vitalidade Restaurada';
      this.loreDialogBody =
        'Um altar coberto de musgo guarda a memória de preces anteriores ao Eclipse. Sua seiva purificada restaura completamente suas forças.';
      this.loreDialogOpen = true;
      this.pushHudSnapshot(true);
      return;
    }

    if (secretId === 'secret-eclipse-rune') {
      if (!isTotalEclipse && !this.campaign.discoveredSecrets.includes('secret-eclipse-rune')) {
        this.sound.playWoodCreak();
        this.loreDialogTitle = 'Monólito Silencioso';
        this.loreDialogStatus = 'AGUARDE O ECLIPSE TOTAL';
        this.loreDialogBody =
          'Entalhes circulares cercam o monólito, mas as runas permanecem escuras sob o luar pálido. Retorne quando o Sol Negro dominar o céu em Eclipse Total.';
        this.loreDialogOpen = true;
        this.pushHudSnapshot(true);
        return;
      }

      if (!this.campaign.discoveredSecrets.includes('secret-eclipse-rune')) {
        this.campaign.discoveredSecrets.push('secret-eclipse-rune');
        this.campaign.ashCurrency += 200;
        this.campaign.narrative.embracedEclipse = true;
      }
      this.sound.playEclipseShift();
      this.syncWorldRenderers();
      this.saveCampaignState();
      this.loreDialogTitle = 'Runa do Sol Negro Decifrada';
      this.loreDialogStatus = 'PROFECIA DO ECLIPSE · +200 Cinzas';
      this.loreDialogBody =
        'Sob a coroa rubra, as runas revelam a verdade: os deuses do Panteão foram acorrentados em biomas distintos para selar o Abismo — e cada queda rompe mais um elo.';
      this.loreDialogOpen = true;
      this.pushHudSnapshot(true);
    }
  }

  private applyRetroResolution(width: number, height: number): void {
    const pixelScale = 2.5;
    const renderW = Math.max(320, Math.round(width / pixelScale));
    const renderH = Math.max(180, Math.round(height / pixelScale));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(renderW, renderH, false);
  }

  private readonly handleResize = (): void => {
    if (this.disposed) return;
    const width = this.mountElement.clientWidth || window.innerWidth;
    const height = Math.max(1, this.mountElement.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.applyRetroResolution(width, height);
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

      // Orient all 2D 32px pixel-art character/NPC/enemy/orb billboards toward active camera
      this.warrior.updateBillboard(this.camera.position);
      this.vorgrath.updateBillboard(this.camera.position);
      this.stoneGuardians.updateBillboards(this.camera.position);
      this.wandererNpc.updateBillboard(this.camera.position);
      this.eclipseSpecter.updateBillboard(this.camera.position);
      this.world.cityNpcs.updateBillboards(this.camera.position);
      this.world.updateBillboards(this.camera.position, this.elapsedTime);
      this.echoesAndSecrets.updateBillboards(this.camera.position, this.elapsedTime);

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
      const titleEclipse = evaluateEclipsePhase(this.campaign.eclipse.cycleTime).intensity;
      this.world.update(dt, this.elapsedTime, 0, 0, this.campaign.drawbridgeLowered, titleEclipse);
      this.world.updateWorldProgression(
        dt,
        this.elapsedTime,
        this.vorgrathDefeatedInCampaign,
        titleEclipse,
        false,
        this.playerX,
        this.playerZ,
      );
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
              this.floorHeightAt,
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
              {
                endingVariant: resolveEndingVariant(this.campaign),
                allowSkip: this.victoryCutsceneSeen,
              },
            );
            this.input.setCutsceneLocked(true);
          } else {
            this.showToast(`VORGRATH PURIFICADO · Caminho norte ao ${GAME_CONFIG.landmark.name} aberto`, 5.5);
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
        this.floorHeightAt,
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
    if (events.forestBowCue) {
      this.sound.playWoodCreak();
      this.sound.playStoneGroan();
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
    if (postRes.events.cityBellCue) {
      this.world.ringCityBell();
      this.sound.playCityBellToll();
    }
    if (postRes.events.revelationCue) {
      this.sound.playRevelationChord();
    }
    if (postRes.events.enteredEndingScreen) {
      this.victoryCutsceneSeen = true;
      this.campaign.victoryCutsceneSeen = true;
      this.saveCampaignState();
      this.pushHudSnapshot(true);
    }
    this.sound.setCutsceneFade(postRes.frame.audioMasterFade);

    if (postRes.events.finished) {
      this.victoryCutsceneSeen = true;
      this.campaign.victoryCutsceneSeen = true;
      this.saveCampaignState();
      this.sound.setCutsceneFade(1);
      this.camera.fov = GAME_CONFIG.camera.fov;
      this.camera.updateProjectionMatrix();
      this.camFollowX = this.playerX;
      this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
      this.camFollowZ = this.playerZ;
      this.showToast(`VORGRATH PURIFICADO · Caminho norte ao ${GAME_CONFIG.landmark.name} aberto`, 6.0);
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

    // 3b. Dynamic Eclipse Unified Cycle Clock
    if (!frame.isPlayingCutscene && !this.latestPostVictoryFrame.isPlaying) {
      this.campaign.eclipse.cycleTime =
        (this.campaign.eclipse.cycleTime + simDt) % ECLIPSE_CYCLE_DURATION;
    }
    const ec = evaluateEclipsePhase(this.campaign.eclipse.cycleTime);
    if (ec.isTotalEclipse !== this.lastEclipseTotal) {
      this.lastEclipseTotal = ec.isTotalEclipse;
      if (ec.isTotalEclipse) {
        this.campaign.eclipse.witnessedCount++;
        this.sound.playEclipseShift();
        this.showToast('ECLIPSE TOTAL · O Sol Negro desperta espectros e segredos ocultos', 5.2);
      } else {
        this.showToast('O Eclipse recua sob a luz lunar pálida', 3.5);
      }
      this.syncWorldRenderers();
      this.saveCampaignState();
    }
    this.eclipseSaveTimer += simDt;
    if (this.eclipseSaveTimer >= 6.0) {
      this.eclipseSaveTimer = 0;
      this.saveCampaignState();
    }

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
      const eInt = ec.intensity;
      const zone = evaluateZoneAtmosphere(this.playerZ);
      const baseFogColor = new THREE.Color(GAME_CONFIG.atmosphere.fogHex);
      baseFogColor.lerp(new THREE.Color(zone.fogTintHex), zone.darkness * 0.68);
      const eclipseFogColor = new THREE.Color(0x180912);
      baseFogColor.lerp(eclipseFogColor, eInt * 0.78);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(baseFogColor);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(baseFogColor);
        this.scene.fog.density =
          GAME_CONFIG.atmosphere.fogDensity * zone.fogDensityScale +
          eInt * 0.0028 +
          this.latestPostVictoryFrame.mistDensityBoost;
      }
      const keyColor = new THREE.Color(GAME_CONFIG.atmosphere.keyLightHex);
      keyColor.lerp(new THREE.Color(0xd96652), eInt * 0.65);
      this.keyLight.color.copy(keyColor);
      this.keyLight.intensity = GAME_CONFIG.atmosphere.keyLightIntensity * (1 - eInt * 0.24);
      this.hemiLight.intensity = GAME_CONFIG.atmosphere.hemiIntensity * zone.ambientScale * (1 - eInt * 0.25);
    }

    this.world.update(
      simDt,
      this.elapsedTime,
      frame.vegetationReaction,
      frame.forestBowProgress,
      this.campaign.drawbridgeLowered,
      ec.intensity,
    );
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
    this.world.updateWorldProgression(
      simDt,
      this.elapsedTime,
      this.vorgrathDefeatedInCampaign,
      ec.intensity,
      this.latestPostVictoryFrame.cityReactionActive,
      this.playerX,
      this.playerZ,
    );

    if (events.barricadeLanded) {
      // Ensure fallen perimeter trees never trap the player
      const safePos = resolveCircleObstacles(
        this.playerX,
        this.playerZ,
        GAME_CONFIG.player.collisionRadius,
        this.world.getActiveObstacles(this.campaign.drawbridgeLowered),
        GAME_CONFIG.worldRadius,
      );
      this.playerX = safePos.x;
      this.playerZ = safePos.z;
      this.playerY = this.floorHeightAt(this.playerX, this.playerZ);
    }
    this.sound.updateAmbientAndRumble(frame.ambientGain, frame.rumbleIntensity, dt);

    // Pre-cutscene atmospheric dread cues along Caminho dos que Não Retornaram
    if (
      this.screenState === 'playing' &&
      !this.hasOpenModal() &&
      this.playerZ <= -12 &&
      this.cutscene.currentStage === 'idle' &&
      !this.vorgrathAI.isDead
    ) {
      this.presenceAudioTimer -= simDt;
      if (this.presenceAudioTimer <= 0) {
        this.presenceAudioTimer = 4.8 + Math.random() * 3.4;
        const cueIdx = Math.floor(Math.random() * 4);
        if (cueIdx === 0) this.sound.playHollowWindGust();
        else if (cueIdx === 1) this.sound.playBranchCrack();
        else if (cueIdx === 2) this.sound.playDistantDeepBoom();
        else this.sound.playStoneGroan();
      }
    }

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

      this.vorgrathAI.update(
        simDt,
        this.playerX,
        this.playerZ,
        this.world.getActiveObstacles(this.campaign.drawbridgeLowered),
      );
      this.vorgrath.syncFromAI(this.vorgrathAI, arenaY, this.elapsedTime, simDt);
      this.vorgrath.applyPostVictoryCrackGlow(this.latestPostVictoryFrame.vorgrathCrackGlow);
      this.stoneGuardians.sync(this.ritual, this.elapsedTime, 1, simDt);
      this.wandererNpc.update(this.elapsedTime, this.playerX, this.playerZ);
      this.echoesAndSecrets.update(this.elapsedTime);

      const pose = this.postVictoryCutscene.computeCamera();
      const useMinTerrain =
        this.latestPostVictoryFrame.stage === 'vorgrath_fall' ||
        this.latestPostVictoryFrame.stage === 'post_battle_silence' ||
        this.latestPostVictoryFrame.stage === 'soul_birth' ||
        this.latestPostVictoryFrame.stage === 'city_reaction' ||
        this.latestPostVictoryFrame.stage === 'last_revelation';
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
      const modalOpen = this.hasOpenModal();
      let hasLookOrZoomInput = false;
      if (!modalOpen && this.pendingEndOutcome !== 'defeat') {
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

      const axes = modalOpen
        ? { forward: 0, right: 0 }
        : this.input.state.getMoveAxes();
      const moveDir = computeCameraRelativeMoveDirection(axes, this.camYaw);
      const hasMove = !modalOpen && (moveDir.x !== 0 || moveDir.z !== 0);
      const wantsSprint =
        !modalOpen &&
        (this.input.state.isKeyHeld('ShiftLeft') || this.input.state.isKeyHeld('ShiftRight'));
      const wantsBlock =
        !modalOpen &&
        this.pendingEndOutcome !== 'defeat' &&
        this.input.state.isBlockingHeld();
      const aimYaw = this.getCombatAimYaw();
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
      const nearSpecterThreat =
        this.eclipseSpecter.activeInWorld &&
        Math.hypot(this.eclipseSpecter.x - this.playerX, this.eclipseSpecter.z - this.playerZ) <= 9.5;
      const bossInThreatRange =
        (inBossCombat &&
          !this.vorgrathAI.isDead &&
          (distToBoss <= GAME_CONFIG.player.weaponThreatHoldRange ||
            this.vorgrathAI.state === 'telegraph' ||
            this.vorgrathAI.state === 'execute')) ||
        nearSentinelThreat ||
        nearSpecterThreat;

      this.combat.setBlockDesired(wantsBlock, aimYaw);
      const combatEv = this.combat.update(simDt, hasMove, wantsSprint, bossInThreatRange);
      if (combatEv.jumpLaunched) {
        this.velY = GAME_CONFIG.player.jumpVelocity;
      }
      if (combatEv.comboAdvanced) {
        if (this.combat.equippedWeaponId === 'martelo_deus_enraizado') {
          this.sound.playHammerSwing(combatEv.comboAdvanced === 'attack_heavy');
        } else {
          this.sound.playSwordSwing(combatEv.comboAdvanced === 'attack_heavy');
        }
        this.combat.targetAimYaw = aimYaw;
      }
      if (combatEv.startedSheathing) {
        this.sound.playSwordDraw();
      }

      const snap = this.combat.getSnapshot();
      const facingDot = hasMove
        ? Math.sin(this.playerYaw) * moveDir.x + Math.cos(this.playerYaw) * moveDir.z
        : 1;

      if (snap.actionState === 'dead' || snap.actionState === 'interacting' || modalOpen) {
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
      const activeObstacles = this.world.getActiveObstacles(this.campaign.drawbridgeLowered);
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
      const groundY = this.floorHeightAt(this.playerX, this.playerZ);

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
            this.floorHeightAt,
            GAME_CONFIG.camera.minTerrainClearance,
          );
      const idleRes = this.idleInteraction.update(
        simDt,
        {
          screenState: this.screenState,
          introCutscenePlaying: frame.isPlayingCutscene,
          postVictoryCutscenePlaying: this.latestPostVictoryFrame.isPlaying,
          sanctumDialogOpen: modalOpen,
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

      this.wandererNpc.update(this.elapsedTime, this.playerX, this.playerZ);
      this.echoesAndSecrets.update(this.elapsedTime);

      const enemyDt = simDt * ec.aggressionMultiplier;

      // Golpe Telúrico shockwave AoE (Martelo do Deus Enraizado)
      const teluric = this.combat.consumeSpecialShockwaveOrigin(
        this.playerX,
        this.playerZ,
        this.playerYaw,
      );
      if (teluric.triggered) {
        const impactY = terrainHeightAt(teluric.impactX, teluric.impactZ);
        this.warrior.triggerTeluricImpact(teluric.impactX, impactY, teluric.impactZ, this.playerYaw);
        this.sound.playTeluricSlam();
        this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.58);
        this.hitstopTimer = 0.065;

        // AoE vs Ruin Guardians
        const sHit = this.ritual.applyPlayerSwing(
          teluric.impactX,
          teluric.impactZ,
          this.playerYaw,
          teluric.radius + 1.2,
          teluric.damage,
          -1,
        );
        if (sHit.hitCount > 0) {
          this.sound.playStoneHit();
          if (sHit.killedCount > 0) {
            this.campaign.ashCurrency += 45 * sHit.killedCount;
            this.campaign.materials.rootCore += sHit.killedCount;
            this.campaign.sideQuests.bountyKills += sHit.killedCount;
            this.saveCampaignState();
          }
        }

        // AoE vs Training Dummies
        for (const dummy of this.world.cityBuilder.trainingDummies) {
          if (Math.hypot(dummy.x - teluric.impactX, dummy.z - teluric.impactZ) <= teluric.radius + dummy.radius) {
            this.world.cityBuilder.triggerDummyHit(dummy.id, teluric.impactX, teluric.impactZ);
            this.sound.playWoodCreak();
            this.campaign.training.dummyHits++;
            if (
              this.trainingSessionActive &&
              !this.campaign.training.completed &&
              !this.campaign.training.skipped &&
              this.campaign.training.step === 2
            ) {
              this.campaign.training.step = 3;
              this.saveCampaignState();
            }
          }
        }

        // AoE vs Espectro do Eclipse
        if (this.eclipseSpecter.activeInWorld) {
          const spDist = Math.hypot(
            this.eclipseSpecter.x - teluric.impactX,
            this.eclipseSpecter.z - teluric.impactZ,
          );
          if (spDist <= teluric.radius + this.eclipseSpecter.radius) {
            const spRes = this.eclipseSpecter.takeDamage(teluric.damage);
            if (spRes.applied) {
              this.sound.playHitConfirm(true);
              if (spRes.killed) {
                this.handleEclipseSpecterKilled();
              }
            }
          }
        }

        // AoE vs Vorgrath
        if (inBossCombat && !this.vorgrathAI.isDead) {
          const vDist = Math.hypot(
            this.vorgrathAI.x - teluric.impactX,
            this.vorgrathAI.z - teluric.impactZ,
          );
          if (vDist <= teluric.radius + GAME_CONFIG.boss.collisionRadius) {
            const bossDmg = this.vorgrathAI.applyDamage(teluric.damage);
            if (bossDmg.applied) {
              this.vorgrath.triggerHitFlash();
              this.sound.playHitConfirm(true);
              if (bossDmg.phaseTriggered !== null) {
                this.sound.playVorgrathRoar();
                this.vorgrath.triggerSlamShockwave(0, 0);
              }
              if (bossDmg.killed && !this.cutscene.isBossDefeated) {
                this.handleVorgrathKilled();
              }
            }
          }
        }
        this.pushHudSnapshot(true);
      }

      // Standard weapon swing hit checks vs Ruin Guardians, Training Dummies & Espectro do Eclipse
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
            this.campaign.ashCurrency += 45 * sentinelHit.killedCount;
            this.campaign.materials.rootCore += sentinelHit.killedCount;
            this.campaign.sideQuests.bountyKills += sentinelHit.killedCount;
            this.saveCampaignState();
          }
          this.hitstopTimer = 0.036;
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.16);
        } else {
          // Check Training Dummies inside Cinzavale yard
          let hitDummy = false;
          for (const dummy of this.world.cityBuilder.trainingDummies) {
            const ddx = dummy.x - this.playerX;
            const ddz = dummy.z - this.playerZ;
            const dist = Math.hypot(ddx, ddz);
            if (dist <= swingWin.range + dummy.radius) {
              const dot =
                dist > 0.01
                  ? (ddx / dist) * Math.sin(this.playerYaw) + (ddz / dist) * Math.cos(this.playerYaw)
                  : 1;
              if (dot >= swingWin.minDot) {
                this.world.cityBuilder.triggerDummyHit(dummy.id, this.playerX, this.playerZ);
                this.combat.markSwingHit();
                this.sound.playWoodCreak();
                this.campaign.training.dummyHits++;
                if (
                  this.trainingSessionActive &&
                  !this.campaign.training.completed &&
                  !this.campaign.training.skipped
                ) {
                  const isHeavy = snap.actionState === 'attack_heavy';
                  if (this.campaign.training.step === 1 && !isHeavy) {
                    this.campaign.training.step = 2;
                  } else if (this.campaign.training.step === 2 && isHeavy) {
                    this.campaign.training.step = 3;
                  }
                }
                this.saveCampaignState();
                this.hitstopTimer = 0.028;
                this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.12);
                hitDummy = true;
                this.pushHudSnapshot(true);
                break;
              }
            }
          }

          if (!hitDummy && this.eclipseSpecter.activeInWorld) {
            const spHit = this.combat.consumeActiveAttackHit(
              this.playerX,
              this.playerZ,
              this.playerYaw,
              this.eclipseSpecter.x,
              this.eclipseSpecter.z,
              this.eclipseSpecter.radius,
            );
            if (spHit.hit) {
              const res = this.eclipseSpecter.takeDamage(spHit.damage);
              if (res.applied) {
                this.sound.playHitConfirm(snap.actionState === 'attack_heavy' || spHit.comboStep === 3);
                this.hitstopTimer = 0.04;
                this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.24);
                if (res.killed) {
                  this.handleEclipseSpecterKilled();
                }
                this.pushHudSnapshot(true);
              }
            }
          }
        }
      }

      // Advance training step 0 (move inside yard) & step 3 (block posture)
      if (
        this.trainingSessionActive &&
        !this.campaign.training.completed &&
        !this.campaign.training.skipped
      ) {
        if (
          this.campaign.training.step === 0 &&
          horizontalSpeed > 0.4 &&
          this.playerX >= 15 &&
          this.playerX <= 36 &&
          this.playerZ >= 54 &&
          this.playerZ <= 76
        ) {
          this.campaign.training.step = 1;
          this.saveCampaignState();
          this.pushHudSnapshot(true);
        } else if (this.campaign.training.step === 3 && wantsBlock) {
          this.campaign.training.step = 4;
          this.saveCampaignState();
          this.pushHudSnapshot(true);
        }
      }

      // Espectro do Eclipse Update & Incoming Hit
      const specterUpdate = this.eclipseSpecter.update(
        enemyDt,
        this.elapsedTime,
        ec.isTotalEclipse && !inBossCombat,
        this.playerX,
        this.playerZ,
        snap.actionState === 'dead',
      );
      if (specterUpdate.attackImpactDamage > 0 && this.pendingEndOutcome === null) {
        const hitEval = this.combat.evaluateIncomingHit(
          specterUpdate.attackImpactDamage,
          this.eclipseSpecter.x,
          this.eclipseSpecter.z,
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
          if (hitEval.killed) {
            this.triggerPlayerDeathSequence('Espectro do Eclipse');
          }
          this.pushHudSnapshot(true);
        } else if (hitEval.applied) {
          this.warrior.triggerHitFlash();
          this.sound.playHitConfirm(true);
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.36);
          if (hitEval.killed) {
            this.triggerPlayerDeathSequence('Espectro do Eclipse');
          }
          this.pushHudSnapshot(true);
        }
      }

      const ritualUpdate = this.ritual.update(
        enemyDt,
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
            this.triggerPlayerDeathSequence('Sentinela das Ruínas');
          }
          this.pushHudSnapshot(true);
        } else if (hitEval.applied) {
          this.velX += hit.knockbackX;
          this.velZ += hit.knockbackZ;
          this.warrior.triggerHitFlash();
          this.sound.playHitConfirm(false);
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.34);
          if (hitEval.killed) {
            this.triggerPlayerDeathSequence('Sentinela das Ruínas');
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
                this.handleVorgrathKilled();
              }
              this.pushHudSnapshot(true);
            }
          }
        }

        const aiEvents = this.vorgrathAI.update(
          this.vorgrathAI.isDead ? simDt : enemyDt,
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
              this.triggerPlayerDeathSequence('Vorgrath, o Deus Enraizado');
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
              this.triggerPlayerDeathSequence('Vorgrath, o Deus Enraizado');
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
        const groundCam = this.floorHeightAt(camX, camZ) + 0.68;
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

  private handleEclipseSpecterKilled(): void {
    this.sound.playSoulPickup();
    this.campaign.eclipse.defeatedEclipseCreature = true;
    this.campaign.narrative.embracedEclipse = true;
    if (!this.campaign.collectedUniqueRewards.includes('eclipse_specter_fragment')) {
      this.campaign.collectedUniqueRewards.push('eclipse_specter_fragment');
      this.campaign.ashCurrency += 350;
      this.showToast('ESPECTRO DO ECLIPSE DERROTADO · +350 Cinzas e Marca do Sol Negro', 4.8);
    }
    this.syncWorldRenderers();
    this.saveCampaignState();
  }

  private handleVorgrathKilled(): void {
    this.cutscene.markBossDefeated();
    this.vorgrathDefeatedInCampaign = true;
    this.campaign.vorgrathDefeatedInCampaign = true;

    const firstTime = !this.campaign.collectedUniqueRewards.includes('boss_vorgrath_hammer');
    if (!this.campaign.unlockedWeapons.includes('martelo_deus_enraizado')) {
      this.campaign.unlockedWeapons.push('martelo_deus_enraizado');
    }
    if (firstTime) {
      this.campaign.collectedUniqueRewards.push('boss_vorgrath_hammer');
      this.campaign.ashCurrency += 600;
      this.showToast(
        'RELÍQUIA LENDÁRIA ADQUIRIDA · Martelo do Deus Enraizado ([2] ou [Tab])',
        5.8,
      );
    }
    this.syncWorldRenderers();
    this.saveCampaignState();
    this.sound.playSlamImpact(true);
    this.sound.setCombatMusicActive(false);
    this.pendingEndOutcome = 'victory';
    this.endStateTimer = 2.05;
  }

  private triggerPlayerDeathSequence(cause = 'Floresta Sombria'): void {
    this.interruptIdleSecretIfNeeded(false);
    if (!this.deathRecordedThisLife) {
      this.deathRecordedThisLife = true;
      this.deathCount++;
      this.campaign.deathCount = this.deathCount;
      recordPlayerDeathEcho(this.campaign, this.playerX, this.playerZ, cause);
      this.syncWorldRenderers();
      this.saveCampaignState();
    }
    this.sanctumDialogOpen = false;
    this.inventoryOpen = false;
    this.npcDialogOpen = false;
    this.loreDialogOpen = false;
    this.activeCityModal = null;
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
    const panAngle = Math.sin(t * 0.22) * 0.42;
    const camX = Math.sin(panAngle) * 14.0;
    const camZ = 116.0 + Math.cos(panAngle) * 6.5;
    const groundY = this.floorHeightAt(camX, camZ);
    this.camera.position.set(camX, Math.max(groundY + 5.2, 5.4), camZ);
    this.camera.lookAt(0, 4.6, 86);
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
      this.floorHeightAt,
      GAME_CONFIG.camera.minTerrainClearance,
    );
    const ox = idleOverride?.active ? idleOverride.positionOffset.x : 0;
    const oy = idleOverride?.active ? idleOverride.positionOffset.y : 0;
    const oz = idleOverride?.active ? idleOverride.positionOffset.z : 0;

    const totalShake = Math.max(shake, idleOverride?.active ? idleOverride.shake : 0);
    const shakeAmt = totalShake * totalShake * 0.22;
    const sx = shakeAmt > 0 ? Math.sin(nowMs * 0.08) * shakeAmt : 0;
    const sy = shakeAmt > 0 ? Math.cos(nowMs * 0.095) * shakeAmt : 0;

    const minY = this.floorHeightAt(camPos.x + ox, camPos.z + oz) + 0.45;
    this.camera.position.set(camPos.x + ox + sx, Math.max(camPos.y + oy + sy, minY), camPos.z + oz);
    this.camera.lookAt(this._camTarget);
    if (idleOverride?.active && Math.abs(idleOverride.roll) > 0.0005) {
      this.camera.rotateZ(idleOverride.roll);
    }
  }

  private resolveCurrentRegionName(): string {
    if (this.playerZ >= 38) return 'Cidade de Cinzavale';
    if (this.playerZ <= -160) return GAME_CONFIG.landmark.name;
    if (this.playerZ <= -108) return 'Clareira do Deus Enraizado';
    if (this.playerZ <= -10) return 'Caminho dos que Não Retornaram';
    return 'Terras Exteriores — Norte do Fosso';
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
    const ec = evaluateEclipsePhase(this.campaign.eclipse.cycleTime);
    const activePrompt = this.resolveActiveInteractPrompt();
    const isAnyCutscenePlaying = frame.isPlayingCutscene || postFrame.isPlaying;
    const combinedLetterbox = Math.max(frame.letterboxAmount, postFrame.letterboxAmount);
    const equippedSpec = getWeaponSpec(this.campaign.equippedWeapon);

    const weaponsCatalog: WeaponHudEntry[] = (Object.keys(WEAPONS) as WeaponId[]).map((id) => {
      const spec = WEAPONS[id];
      return {
        id: spec.id,
        name: spec.name,
        rarity: spec.rarity,
        subtitle: spec.subtitle,
        description: spec.description,
        loreQuote: spec.loreQuote,
        unlocked: this.campaign.unlockedWeapons.includes(spec.id),
        equipped: this.campaign.equippedWeapon === spec.id,
        lightDamage: spec.lightDamage,
        heavyDamage: spec.heavyDamage,
        speedScale: spec.speedScale,
        hasSpecialSkill: spec.hasSpecialSkill,
        specialSkillName: spec.specialSkillName,
        specialSkillDesc: spec.specialSkillDesc,
        specialSkillCost: spec.specialSkillCost,
        specialSkillCooldown: spec.specialSkillCooldown,
        iconSvg: spec.iconSvg,
      };
    });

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
    document.body.dataset.equippedWeapon = this.campaign.equippedWeapon;
    document.body.dataset.ashCurrency = String(this.campaign.ashCurrency);
    document.body.dataset.eclipsePhase = ec.phase;
    document.body.dataset.inventoryOpen = String(this.inventoryOpen);
    document.body.dataset.npcDialogOpen = String(this.npcDialogOpen);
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
        sanctumPromptVisible:
          Boolean(activePrompt) &&
          !isAnyCutscenePlaying &&
          this.pendingEndOutcome !== 'defeat' &&
          !this.hasOpenModal(),
        sanctumPromptText: activePrompt?.promptText ?? sanctumInfo.promptText,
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
        ashCurrency: this.campaign.ashCurrency,
        droppedAshAmount: this.campaign.droppedAsh?.amount ?? 0,
        equippedWeaponId: equippedSpec.id,
        equippedWeaponName: equippedSpec.name,
        equippedWeaponRarity: equippedSpec.rarity,
        equippedWeaponIconSvg: equippedSpec.iconSvg,
        hasSpecialSkill: equippedSpec.hasSpecialSkill,
        specialSkillName: equippedSpec.specialSkillName,
        specialCooldown: combatSnap.specialCooldown,
        specialMaxCooldown: combatSnap.specialMaxCooldown,
        inventoryOpen: this.inventoryOpen,
        weaponsCatalog,
        unlockedWeaponCount: this.campaign.unlockedWeapons.length,
        discoveredSecretsCount: this.campaign.discoveredSecrets.length,
        totalSecretsCount: 5,
        inspectedEchoesCount: this.campaign.inspectedEchoIds.length,
        questStage: this.campaign.npc.questStage,
        eclipsePhaseLabel: ec.phaseLabel,
        eclipseIntensity: ec.intensity,
        isTotalEclipse: ec.isTotalEclipse,
        eclipseSpecterActive: this.eclipseSpecter.activeInWorld,
        eclipseSpecterHp: this.eclipseSpecter.hp,
        eclipseSpecterMaxHp: this.eclipseSpecter.maxHp,
        npcDialogOpen: this.npcDialogOpen,
        npcDialogue: this.npcDialoguePayload,
        npcResponseText: this.npcResponseText,
        loreDialogOpen: this.loreDialogOpen,
        loreDialogTitle: this.loreDialogTitle,
        loreDialogStatus: this.loreDialogStatus,
        loreDialogBody: this.loreDialogBody,
        revelationSubtitle: postFrame.revelationSubtitle,
        canSkipPostVictoryCutscene: postFrame.canSkip,
        currentRegionName: this.resolveCurrentRegionName(),
        equippedWeaponLevel: this.campaign.weaponLevels[this.campaign.equippedWeapon] ?? 0,
        armorTier: this.campaign.armorTier,
        healFlasks: this.campaign.healFlasks,
        maxHealFlasks: this.campaign.maxHealFlasks,
        buffElixirs: this.campaign.buffElixirs,
        materials: { ...this.campaign.materials },
        ownedItems: [...this.campaign.ownedItems],
        cityServiceModal: this.activeCityModal,
        activeMarketStall: this.activeMarketStall,
        cityServiceFeedback: this.cityServiceFeedback,
        forgeQuote: getForgeWeaponQuote(this.campaign, this.campaign.equippedWeapon),
        drawbridgeLowered: this.campaign.drawbridgeLowered,
        bountyAccepted: this.campaign.sideQuests.bountyAccepted,
        bountyKills: this.campaign.sideQuests.bountyKills,
        bountyCompleted: this.campaign.sideQuests.bountyCompleted,
        rumorAccepted: this.campaign.sideQuests.rumorAccepted,
        rumorCompleted: this.campaign.sideQuests.rumorCompleted,
        trainingActive:
          this.trainingSessionActive &&
          !this.campaign.training.completed &&
          !this.campaign.training.skipped,
        trainingStep: this.campaign.training.step,
        trainingTitle: TRAINING_STEPS[this.campaign.training.step]?.title ?? '',
        trainingPrompt: TRAINING_STEPS[this.campaign.training.step]?.prompt ?? '',
        trainingCompleted: this.campaign.training.completed,
        trainingSkipped: this.campaign.training.skipped,
      });
    }
  }

  private loadCampaignState(): CampaignSaveState {
    return loadCampaignState();
  }

  private saveCampaignState(): void {
    this.campaign.deathCount = this.deathCount;
    this.campaign.vorgrathDefeatedInCampaign = this.vorgrathDefeatedInCampaign;
    this.campaign.victoryCutsceneSeen = this.victoryCutsceneSeen;
    saveCampaignState(this.campaign);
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
    this.wandererNpc.dispose();
    this.echoesAndSecrets.dispose();
    this.eclipseSpecter.dispose();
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

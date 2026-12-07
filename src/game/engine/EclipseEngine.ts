import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GAME_CONFIG, type GameScreenState, type WorldObstacle } from '../config';
import {
  clampCameraDistance,
  clampCameraPitch,
  clampNumber,
  clampSensitivity,
  computeCameraPosition,
  computeCameraRelativeMoveDirection,
  dampAngle,
  dampNumber,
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
import { PlayerCombatState, isAttackState } from '../combat/CombatSystem';
import { RitualSystem } from '../combat/RitualSystem';
import { StoneGuardianRenderer } from '../entities/StoneGuardianRenderer';
import { VorgrathAIController } from '../boss/VorgrathAI';
import { SoundEngine } from '../audio/SoundEngine';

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
  bossPhaseLabel: string;
  bossHp: number;
  bossMaxHp: number;
  bossHudVisible: boolean;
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
  private readonly combat = new PlayerCombatState();
  readonly ritual = new RitualSystem();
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

  // Juice / timing state
  private impactShakeBoost = 0;
  private hitstopTimer = 0;
  private pendingEndOutcome: 'victory' | 'defeat' | null = null;
  private endStateTimer = 0;
  private outcome: 'victory' | 'defeat' | null = null;
  private latestFrame: CutsceneFrameState = this.cutscene.getFrameState();

  // Lifecycle state
  private screenState: GameScreenState = 'title';
  private titleTourTime = 0;
  private elapsedTime = 0;
  private lastTimestamp = performance.now();
  private lastHudPushTime = 0;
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

    this.stoneGuardians = new StoneGuardianRenderer(this.textures);
    this.stoneGuardians.sync(this.ritual, 0, 0);
    this.scene.add(this.stoneGuardians.group);

    this.warrior = new WarriorModel(this.textures);
    this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.warrior.root.rotation.y = this.playerYaw;
    this.scene.add(this.warrior.root);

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
    this.combat.reset();
    this.ritual.reset();
    this.stoneGuardians.sync(this.ritual, 0, 0);
    this.vorgrathAI.reset(true);
    this.vorgrath.resetEncounter();
    this.vorgrath.root.position.set(
      GAME_CONFIG.boss.arenaX,
      terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ),
      GAME_CONFIG.boss.arenaZ,
    );
    this.world.updateBarricades(0, false, false);
    this.cutscene.resetForRespawn(true);
    this.sound.setCombatMusicActive(false);
    this.latestFrame = this.cutscene.getFrameState();
    this.input.setCutsceneLocked(false);

    this.resetPlayerPosition();
    this.resetCamera();
    this.setScreenState('title');
  }

  retryEncounter(): void {
    if (this.disposed) return;
    const wasVictory = this.outcome === 'victory';
    this.outcome = null;
    this.pendingEndOutcome = null;
    this.endStateTimer = 0;
    this.hitstopTimer = 0;
    this.impactShakeBoost = 0;
    this.combat.reset();

    if (wasVictory || !this.cutscene.triggered) {
      // Fresh encounter from spawn plaza
      this.ritual.reset();
      this.stoneGuardians.sync(this.ritual, 0, 0);
      this.vorgrathAI.reset(true);
      this.vorgrath.resetEncounter();
      this.vorgrath.root.position.set(
        GAME_CONFIG.boss.arenaX,
        terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ),
        GAME_CONFIG.boss.arenaZ,
      );
      this.world.updateBarricades(0, false, false);
      this.cutscene.resetForRespawn(true);
      this.sound.setCombatMusicActive(false);
      this.resetPlayerPosition();
    } else {
      // Respawn inside the clearing north of the south barricade directly into boss combat
      this.ritual.ritualCompleted = true;
      this.ritual.soulsCollected = this.ritual.totalSouls;
      this.stoneGuardians.sync(this.ritual, this.elapsedTime, 1);

      this.playerX = 0;
      this.playerZ = -15.4;
      this.playerY = terrainHeightAt(this.playerX, this.playerZ);
      this.playerYaw = Math.PI;
      this.prevPlayerYaw = this.playerYaw;
      this.velX = 0;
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
      this.sound.setCombatMusicActive(true);
    }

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
    if (this.screenState === 'playing') {
      this.setScreenState('paused');
    } else {
      this.resumeGame();
    }
  }

  toggleMute(): void {
    if (this.disposed) return;
    this.unlockAudioOnGesture();
    this.sound.toggleMute();
    this.pushHudSnapshot(true);
  }

  resetPlayerPosition(): void {
    if (this.latestFrame.isPlayingCutscene) return;
    this.playerX = GAME_CONFIG.player.spawnX;
    this.playerZ = GAME_CONFIG.player.spawnZ;
    this.playerY = terrainHeightAt(this.playerX, this.playerZ);
    this.playerYaw = GAME_CONFIG.player.spawnYaw;
    this.prevPlayerYaw = this.playerYaw;
    this.velX = 0;
    this.velZ = 0;

    this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.warrior.root.rotation.y = this.playerYaw;

    this.camFollowX = this.playerX;
    this.camFollowY = this.playerY + GAME_CONFIG.camera.targetOffsetY;
    this.camFollowZ = this.playerZ;
    this.pushHudSnapshot(true);
  }

  resetCamera(): void {
    if (this.latestFrame.isPlayingCutscene) return;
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

  private handleDodgeInput(): void {
    if (this.screenState !== 'playing' || this.latestFrame.controlsLocked) return;
    this.unlockAudioOnGesture();
    const axes = this.input.state.getMoveAxes();
    const dir = computeCameraRelativeMoveDirection(axes, this.camYaw);
    const dodgeX = dir.x !== 0 || dir.z !== 0 ? dir.x : Math.sin(this.playerYaw);
    const dodgeZ = dir.x !== 0 || dir.z !== 0 ? dir.z : Math.cos(this.playerYaw);

    if (this.combat.tryStartDodge(dodgeX, dodgeZ)) {
      this.playerYaw = Math.atan2(dodgeX, dodgeZ);
      this.sound.playDodge();
    }
  }

  private handleAttackInput(type: 'light' | 'heavy'): void {
    if (this.screenState !== 'playing' || this.latestFrame.controlsLocked) return;
    this.unlockAudioOnGesture();
    const atkRes = this.combat.tryStartAttack(type);
    if (atkRes.drewSword) {
      this.sound.playSwordDraw();
    } else if (atkRes.started) {
      this.sound.playSwordSwing(type === 'heavy');
    }

    // Nudge facing toward nearest target in combat (Vorgrath or Stone Sentinel)
    if (atkRes.started && this.cutscene.currentStage === 'combat_active' && !this.vorgrathAI.isDead) {
      const dx = this.vorgrathAI.x - this.playerX;
      const dz = this.vorgrathAI.z - this.playerZ;
      if (Math.hypot(dx, dz) < 6.8) {
        this.playerYaw = Math.atan2(dx, dz);
      }
    } else if (atkRes.started && !this.ritual.ritualCompleted) {
      let bestDist = 4.5;
      let bestX = 0;
      let bestZ = 0;
      let found = false;
      for (const s of this.ritual.sentinels) {
        if (s.state === 'dead') continue;
        const d = Math.hypot(s.x - this.playerX, s.z - this.playerZ);
        if (d < bestDist) {
          bestDist = d;
          bestX = s.x;
          bestZ = s.z;
          found = true;
        }
      }
      if (found) {
        this.playerYaw = Math.atan2(bestX - this.playerX, bestZ - this.playerZ);
      }
    }
  }

  private handleInteractInput(): void {
    if (this.screenState !== 'playing' || this.latestFrame.controlsLocked) return;
    this.unlockAudioOnGesture();
    if (this.ritual.tryBeginRitual(this.playerX, this.playerZ)) {
      this.combat.tryStartInteract();
      this.playerYaw = Math.atan2(
        this.ritual.altarX - this.playerX,
        this.ritual.altarZ - this.playerZ,
      );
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

    // Handle pending victory / defeat beat before showing modal
    if (this.pendingEndOutcome !== null) {
      this.endStateTimer -= dt;
      if (this.endStateTimer <= 0) {
        this.outcome = this.pendingEndOutcome;
        this.pendingEndOutcome = null;
        this.setScreenState('gameover');
        return;
      }
    }

    // 1. Check cutscene trigger when exploring clearing (requires 3-Soul Ritual completion)
    if (this.cutscene.currentStage === 'idle') {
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
        this.ritual.ritualCompleted,
      );
      if (didTrigger) {
        if (this.hasUserGesture) {
          this.sound.unlock();
        }
        this.input.setCutsceneLocked(true);
      }
    }

    // 2. Advance cutscene state machine in raw time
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
      this.sound.playTitleSting();
      this.vorgrath.triggerSlamShockwave(0.6, 2.8);
      this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.65);
    }

    const arenaY = terrainHeightAt(GAME_CONFIG.boss.arenaX, GAME_CONFIG.boss.arenaZ);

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

    this.input.setCutsceneLocked(frame.controlsLocked);

    // 3. Compute simulation dt (respecting slow-mo timeScale + brief weapon hitstop)
    let simDt = dt * frame.timeScale;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      simDt *= 0.08;
    }

    this.impactShakeBoost = Math.max(0, this.impactShakeBoost - dt * 1.45);
    this.elapsedTime += simDt;

    this.world.update(simDt, this.elapsedTime, frame.vegetationReaction);
    this.world.updateBarricades(
      frame.barricadeFallProgress,
      frame.barricadeLanded,
      this.cutscene.isBossDefeated,
    );
    this.stoneGuardians.sync(this.ritual, this.elapsedTime, frame.ruptureProgress);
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
    } else {
      // Live Gameplay Camera & Movement
      const look = this.input.state.consumeLookDelta();
      if (look.dx !== 0 || look.dy !== 0) {
        const lookRate = 0.0042 * this.sensitivity;
        this.targetCamYaw = normalizeAngle(this.targetCamYaw - look.dx * lookRate);
        this.targetCamPitch = clampCameraPitch(this.targetCamPitch + look.dy * lookRate);
      }

      const wheel = this.input.state.consumeWheelDelta();
      if (wheel !== 0) {
        const zoomDir = Math.sign(wheel);
        this.targetCamDist = clampCameraDistance(
          this.targetCamDist + zoomDir * GAME_CONFIG.camera.zoomStep,
        );
      }

      this.camYaw = dampAngle(this.camYaw, this.targetCamYaw, GAME_CONFIG.camera.orbitDamping, dt);
      this.camPitch = dampNumber(this.camPitch, this.targetCamPitch, GAME_CONFIG.camera.orbitDamping, dt);
      this.camDist = dampNumber(this.camDist, this.targetCamDist, GAME_CONFIG.camera.orbitDamping, dt);

      const axes = this.input.state.getMoveAxes();
      const moveDir = computeCameraRelativeMoveDirection(axes, this.camYaw);
      const hasMove = moveDir.x !== 0 || moveDir.z !== 0;
      const wantsSprint =
        this.input.state.isKeyHeld('ShiftLeft') || this.input.state.isKeyHeld('ShiftRight');

      const inBossCombat = this.cutscene.currentStage === 'combat_active';
      const distToBoss = Math.hypot(
        this.vorgrathAI.x - this.playerX,
        this.vorgrathAI.z - this.playerZ,
      );
      const bossInThreatRange =
        inBossCombat &&
        !this.vorgrathAI.isDead &&
        (distToBoss <= GAME_CONFIG.player.weaponThreatHoldRange ||
          this.vorgrathAI.state === 'telegraph' ||
          this.vorgrathAI.state === 'execute');

      const combatEv = this.combat.update(simDt, hasMove, wantsSprint, bossInThreatRange);
      if (combatEv.comboAdvanced) {
        this.sound.playSwordSwing(combatEv.comboAdvanced === 'attack_heavy');
        if (inBossCombat && !this.vorgrathAI.isDead && distToBoss < 6.8) {
          this.playerYaw = Math.atan2(
            this.vorgrathAI.x - this.playerX,
            this.vorgrathAI.z - this.playerZ,
          );
        }
      }
      if (combatEv.startedSheathing) {
        this.sound.playSwordDraw();
      }

      const snap = this.combat.getSnapshot();

      if (snap.actionState === 'dead' || snap.actionState === 'interacting') {
        this.velX = 0;
        this.velZ = 0;
      } else if (snap.actionState === 'dodging') {
        const dodgeCurve = snap.dodgeProgress < 0.72 ? 1.08 : 0.45;
        this.velX = snap.dodgeDirX * GAME_CONFIG.player.dodgeSpeed * dodgeCurve;
        this.velZ = snap.dodgeDirZ * GAME_CONFIG.player.dodgeSpeed * dodgeCurve;
      } else if (snap.actionState === 'drawing') {
        this.velX = dampNumber(this.velX, moveDir.x * 1.4, GAME_CONFIG.player.deceleration, simDt);
        this.velZ = dampNumber(this.velZ, moveDir.z * 1.4, GAME_CONFIG.player.deceleration, simDt);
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
      } else {
        const baseSpeed =
          snap.actionState === 'running'
            ? GAME_CONFIG.player.runSpeed
            : GAME_CONFIG.player.walkSpeed;
        const speed = baseSpeed * (this.combat.isSnared ? 0.52 : 1.0);
        const targetVx = moveDir.x * speed;
        const targetVz = moveDir.z * speed;
        const accel = hasMove ? GAME_CONFIG.player.acceleration : GAME_CONFIG.player.deceleration;
        this.velX = dampNumber(this.velX, targetVx, accel, simDt);
        this.velZ = dampNumber(this.velZ, targetVz, accel, simDt);
      }

      const nextX = this.playerX + this.velX * simDt;
      const nextZ = this.playerZ + this.velZ * simDt;

      // Combine static obstacles, active fallen exit barricades, ritual altar/sentinels, and Vorgrath trunk obstacle
      const activeObstacles = this.world.getActiveObstacles();
      this.runtimeObstacles.length = 0;
      for (let i = 0; i < activeObstacles.length; i++) {
        this.runtimeObstacles.push(activeObstacles[i]);
      }
      if (!this.ritual.ritualCompleted) {
        if (this.ritual.altarObstacle) {
          this.runtimeObstacles.push(this.ritual.altarObstacle);
        }
        const sentinelObs = this.ritual.getSentinelObstacles();
        for (let i = 0; i < sentinelObs.length; i++) {
          this.runtimeObstacles.push(sentinelObs[i]);
        }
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
      this.playerY = terrainHeightAt(this.playerX, this.playerZ);

      const horizontalSpeed = Math.hypot(this.velX, this.velZ);
      this.prevPlayerYaw = this.playerYaw;
      if (hasMove && !this.combat.isActionLocked) {
        const targetYaw = Math.atan2(moveDir.x, moveDir.z);
        this.playerYaw = dampAngle(this.playerYaw, targetYaw, GAME_CONFIG.player.turnSpeed, dt);
      }
      const turnRate =
        simDt > 0.0001
          ? clampNumber(normalizeAngle(this.playerYaw - this.prevPlayerYaw) / simDt, -8, 8)
          : 0;

      this.warrior.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.warrior.root.rotation.y = this.playerYaw;
      this.warrior.update(horizontalSpeed, simDt, this.elapsedTime, snap, turnRate);

      // Stone Sentinels & 3-Soul Ritual clearing exploration
      if (!inBossCombat && !this.ritual.ritualCompleted) {
        const swing = this.combat.getActiveSwingWindow();
        if (swing) {
          const sentinelHit = this.ritual.applyPlayerSwing(
            this.playerX,
            this.playerZ,
            this.playerYaw,
            swing.range,
            swing.damage,
          );
          if (sentinelHit.hitCount > 0) {
            this.combat.markSwingHit();
            this.sound.playStoneHit();
            this.hitstopTimer = 0.032;
            this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.14);
            if (sentinelHit.killedCount > 0) {
              this.pushHudSnapshot(true);
            }
          }
        }

        const ritualRes = this.ritual.update(
          simDt,
          this.playerX,
          this.playerZ,
          snap.isInvulnerable,
          activeObstacles,
        );
        if (ritualRes.soulPickedUp > 0) {
          this.sound.playSoulPickup();
          this.pushHudSnapshot(true);
        }
        if (ritualRes.sentinelSlamLanded) {
          this.sound.playSlamImpact(false);
          this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.2);
        }
        if (ritualRes.playerHit && this.pendingEndOutcome === null) {
          const appliedHit = this.combat.receiveDamage(ritualRes.playerHit.damage, true);
          if (appliedHit.applied) {
            this.velX += ritualRes.playerHit.knockbackX;
            this.velZ += ritualRes.playerHit.knockbackZ;
            this.warrior.triggerHitFlash();
            this.sound.playHitConfirm(true);
            this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.34);
            if (appliedHit.killed) {
              this.pendingEndOutcome = 'defeat';
              this.endStateTimer = 0.85;
            }
            this.pushHudSnapshot(true);
          }
        }

        this.stoneGuardians.sync(this.ritual, this.elapsedTime, 0);

        if (ritualRes.ritualTriggered && this.cutscene.currentStage === 'idle') {
          const currentCamPos = computeCameraPosition(
            { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
            this.camYaw,
            this.camPitch,
            this.camDist,
            terrainHeightAt,
            GAME_CONFIG.camera.minTerrainClearance,
          );
          this.cutscene.triggerFromRitual({
            position: currentCamPos,
            lookAt: { x: this.camFollowX, y: this.camFollowY, z: this.camFollowZ },
            fov: GAME_CONFIG.camera.fov,
          });
          this.input.setCutsceneLocked(true);
          this.pushHudSnapshot(true);
        }
      }

      // Boss Combat AI & Player Hit Checks
      if (inBossCombat) {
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
              this.sound.playSlamImpact(true);
              this.sound.setCombatMusicActive(false);
              this.pendingEndOutcome = 'victory';
              this.endStateTimer = 1.65;
            }
            this.pushHudSnapshot(true);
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
          const appliedHit = this.combat.receiveDamage(playerHit.damage, true);
          if (appliedHit.applied) {
            if (playerHit.snareDuration > 0) {
              this.combat.applySnare(playerHit.snareDuration);
            }
            this.velX += playerHit.knockbackX;
            this.velZ += playerHit.knockbackZ;
            this.warrior.triggerHitFlash();
            this.sound.playHitConfirm(true);
            this.impactShakeBoost = Math.max(this.impactShakeBoost, 0.46);
            if (appliedHit.killed) {
              this.sound.setCombatMusicActive(false);
              this.pendingEndOutcome = 'defeat';
              this.endStateTimer = 0.85;
            }
            this.pushHudSnapshot(true);
          }
        }
      } else {
        this.vorgrath.updateDebris(simDt);
      }

      // Smooth third-person follow camera (slightly wider/higher framing during colossal boss fight)
      const combatDistBoost = inBossCombat ? 2.5 : 0;
      const combatLookYBoost = inBossCombat ? 0.75 : 0;
      const effectiveCamDist = clampCameraDistance(this.camDist + combatDistBoost);

      this.camFollowX = dampNumber(this.camFollowX, this.playerX, GAME_CONFIG.camera.followDamping, dt);
      this.camFollowY = dampNumber(
        this.camFollowY,
        this.playerY + GAME_CONFIG.camera.targetOffsetY + combatLookYBoost,
        GAME_CONFIG.camera.followDamping,
        dt,
      );
      this.camFollowZ = dampNumber(this.camFollowZ, this.playerZ, GAME_CONFIG.camera.followDamping, dt);

      this.applyGameplayCamera(this.impactShakeBoost, nowMs, effectiveCamDist);
    }

    // Keep shadow frustum centered near player
    this.keyLight.position.set(this.playerX + 16, this.playerY + 28, this.playerZ + 12);
    this.keyLight.target.position.set(this.playerX, this.playerY, this.playerZ - 6);
    this.keyLight.target.updateMatrixWorld();

    if (
      allowHudPush &&
      (nowMs - this.lastHudPushTime > 80 ||
        frame.titleCardVisible ||
        events.enteredStage !== null ||
        events.slamImpact ||
        events.barricadeSlam ||
        events.barricadeLanded ||
        events.combatStarted)
    ) {
      this.lastHudPushTime = nowMs;
      this.pushHudSnapshot(false);
    }
  }

  private updateTitleCamera(t: number): void {
    const panAngle = Math.sin(t * 0.22) * 0.36;
    const camX = Math.sin(panAngle) * 6.8;
    const camZ = 16.8 + Math.cos(panAngle) * 1.2;
    const groundY = terrainHeightAt(camX, camZ);
    this.camera.position.set(camX, Math.max(groundY + 2.2, 2.7), camZ);
    this.camera.lookAt(0, 4.4, -18);
  }

  private applyGameplayCamera(shake = 0, nowMs = 0, distOverride = this.camDist): void {
    this._camTarget.set(this.camFollowX, this.camFollowY, this.camFollowZ);
    const camPos = computeCameraPosition(
      this._camTarget,
      this.camYaw,
      this.camPitch,
      distOverride,
      terrainHeightAt,
      GAME_CONFIG.camera.minTerrainClearance,
    );
    const shakeAmt = shake * shake * 0.22;
    const sx = shakeAmt > 0 ? Math.sin(nowMs * 0.08) * shakeAmt : 0;
    const sy = shakeAmt > 0 ? Math.cos(nowMs * 0.095) * shakeAmt : 0;

    this.camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
    this.camera.lookAt(this._camTarget);
  }

  private pushHudSnapshot(force: boolean): void {
    const speed = Math.hypot(this.velX, this.velZ);
    const frame = this.latestFrame;
    const combatSnap = this.combat.getSnapshot();
    document.body.dataset.playerX = this.playerX.toFixed(2);
    document.body.dataset.playerY = this.playerY.toFixed(2);
    document.body.dataset.playerZ = this.playerZ.toFixed(2);
    document.body.dataset.cameraYaw = this.camYaw.toFixed(2);
    document.body.dataset.cameraDist = this.camDist.toFixed(2);
    document.body.dataset.cutsceneStage = frame.stage;
    document.body.dataset.timeScale = frame.timeScale.toFixed(2);
    document.body.dataset.bossHp = String(Math.round(this.vorgrathAI.hp));
    document.body.dataset.bossPhase = String(this.vorgrathAI.phase);
    document.body.dataset.bossAttack = this.vorgrathAI.currentAttack ?? 'none';
    document.body.dataset.bossBuried = String(frame.giantBuried);
    document.body.dataset.barricadeActive = String(frame.barricadeLanded);
    document.body.dataset.titleCard = String(frame.titleCardVisible);
    document.body.dataset.playerHp = String(Math.round(this.combat.hp));
    document.body.dataset.playerStamina = String(Math.round(this.combat.stamina));
    document.body.dataset.weaponState = combatSnap.weaponStance;
    document.body.dataset.comboStep = String(combatSnap.comboStep);
    document.body.dataset.muted = String(this.sound.isMuted);
    document.body.dataset.outcome = this.outcome ?? 'none';
    document.body.dataset.souls = String(this.ritual.soulsCollected);
    document.body.dataset.ritualReady = String(
      this.ritual.canInteractAtAltar(this.playerX, this.playerZ),
    );
    document.body.dataset.nearAltar = String(
      this.ritual.isNearAltar(this.playerX, this.playerZ),
    );
    document.body.dataset.ritualCompleted = String(this.ritual.ritualCompleted);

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
        bossPhaseLabel: this.vorgrathAI.phaseLabel,
        bossHp: this.vorgrathAI.hp,
        bossMaxHp: this.vorgrathAI.maxHp,
        bossHudVisible: frame.bossHudVisible,
        cutsceneStage: frame.stage,
        isPlayingCutscene: frame.isPlayingCutscene,
        letterboxAmount: frame.letterboxAmount,
        titleCardVisible: frame.titleCardVisible,
        titleCardProgress: frame.titleCardProgress,
        isMuted: this.sound.isMuted,
        outcome: this.outcome,
        timeScale: frame.timeScale,
        soulsCollected: this.ritual.soulsCollected,
        totalSouls: this.ritual.totalSouls,
        ritualReady: this.ritual.canInteractAtAltar(this.playerX, this.playerZ),
        nearAltar: this.ritual.isNearAltar(this.playerX, this.playerZ),
        isChannelingRitual: this.ritual.isChanneling,
        ritualCompleted: this.ritual.ritualCompleted,
      });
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

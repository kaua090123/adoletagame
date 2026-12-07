import { GAME_CONFIG } from '../game/config';
import { clampNumber, lerpNumber, smoothstep } from '../game/math';
import type { HudSnapshot } from '../game/engine/EclipseEngine';

export interface GameShellActions {
  onStart: () => void;
  onResume: () => void;
  onPause: () => void;
  onReturnToTitle: () => void;
  onResetPosition: () => void;
  onResetCamera: () => void;
  onSensitivityChange: (value: number) => void;
  onRequestPointerLock: () => void;
  onToggleMute: () => void;
}

export class GameShell {
  readonly mountContainer: HTMLDivElement;

  private readonly root: HTMLElement;
  private readonly loadingBanner: HTMLDivElement;
  private readonly errorBanner: HTMLDivElement;
  private readonly titleOverlay: HTMLElement;
  private readonly hudOverlay: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly gameoverOverlay: HTMLElement;

  // Cinematic overlays (letterbox + diagonal boss title card)
  private readonly letterboxTop: HTMLDivElement;
  private readonly letterboxBottom: HTMLDivElement;
  private readonly bossTitleCard: HTMLDivElement;
  private readonly bossTitlePlaque: HTMLDivElement;
  private readonly bossTitleSub: HTMLDivElement;

  // HUD readouts
  private readonly sensitivityInput: HTMLInputElement;
  private readonly sensitivityValueEl: HTMLSpanElement;
  private readonly coordsReadoutEl: HTMLSpanElement;
  private readonly lockHintEl: HTMLButtonElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly hudTopLeft: HTMLElement;
  private readonly hudTopRight: HTMLElement;
  private readonly hudBottomLeft: HTMLElement;
  private readonly playerHpFill: HTMLDivElement;
  private readonly playerHpGhost: HTMLDivElement;
  private readonly playerStaminaFill: HTMLDivElement;
  private readonly playerStaminaGhost: HTMLDivElement;
  private readonly bossBarContainer: HTMLDivElement;
  private readonly bossHpFill: HTMLDivElement;
  private readonly bossHpGhost: HTMLDivElement;
  private readonly bossHpNumEl: HTMLSpanElement;
  private readonly bossPhaseEl: HTMLDivElement;
  private readonly ritualPanel: HTMLDivElement;
  private readonly ritualCountEl: HTMLSpanElement;
  private readonly ritualPips: NodeListOf<HTMLSpanElement>;
  private readonly interactPromptEl: HTMLDivElement;

  // Game Over / Victory elements
  private readonly outcomeKickerEl: HTMLDivElement;
  private readonly outcomeTitleEl: HTMLHeadingElement;
  private readonly outcomeSubEl: HTMLParagraphElement;

  constructor(root: HTMLElement, actions: GameShellActions) {
    this.root = root;
    this.root.innerHTML = '';

    // Dedicated sibling mount container for WebGLRenderer canvas
    this.mountContainer = document.createElement('div');
    this.mountContainer.className = 'eclipse-canvas-mount';
    this.root.appendChild(this.mountContainer);

    // Loading state banner
    this.loadingBanner = document.createElement('div');
    this.loadingBanner.className = 'eclipse-status-banner';
    this.loadingBanner.textContent = 'Forjando as ruínas de A Marca da Cinza…';
    this.root.appendChild(this.loadingBanner);

    // Error state banner (hidden unless WebGL fails)
    this.errorBanner = document.createElement('div');
    this.errorBanner.className = 'eclipse-error-banner';
    this.errorBanner.setAttribute('role', 'alert');
    this.errorBanner.hidden = true;
    this.root.appendChild(this.errorBanner);

    // Cinematic Letterbox Bars
    this.letterboxTop = document.createElement('div');
    this.letterboxTop.className = 'eclipse-letterbox top';
    this.letterboxBottom = document.createElement('div');
    this.letterboxBottom.className = 'eclipse-letterbox bottom';
    this.root.appendChild(this.letterboxTop);
    this.root.appendChild(this.letterboxBottom);

    // Borderlands-2-Inspired Diagonal Boss Title Card (bottom-right, original dark-fantasy plaque)
    this.bossTitleCard = document.createElement('div');
    this.bossTitleCard.className = 'eclipse-boss-title-card';
    this.bossTitleCard.hidden = true;
    this.bossTitleCard.setAttribute('data-testid', 'boss-title-card');
    this.bossTitleCard.innerHTML = `
      <div class="eclipse-boss-title-plaque">
        <div class="eclipse-boss-title-slash" aria-hidden="true"></div>
        <div class="eclipse-boss-title-kicker">ENTIDADE ANCESTRAL DESPERTA</div>
        <div class="eclipse-boss-title-name">${GAME_CONFIG.boss.name}</div>
        <div class="eclipse-boss-title-sub">${GAME_CONFIG.boss.title}</div>
      </div>
    `;
    this.bossTitlePlaque = this.bossTitleCard.querySelector('.eclipse-boss-title-plaque')!;
    this.bossTitleSub = this.bossTitleCard.querySelector('.eclipse-boss-title-sub')!;
    this.root.appendChild(this.bossTitleCard);

    // Title Screen Overlay
    this.titleOverlay = document.createElement('section');
    this.titleOverlay.className = 'eclipse-title-overlay';
    this.titleOverlay.setAttribute('aria-label', 'Tela inicial');
    this.titleOverlay.innerHTML = `
      <div class="eclipse-title-center">
        <div class="eclipse-emblem-wrap" aria-hidden="true">
          <svg class="eclipse-emblem-svg" viewBox="0 0 420 156" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <radialGradient id="eclipseCorona" cx="50%" cy="50%" r="50%">
                <stop offset="55%" stop-color="#0a0b10" />
                <stop offset="76%" stop-color="#d89248" stop-opacity="0.92" />
                <stop offset="100%" stop-color="#d89248" stop-opacity="0" />
              </radialGradient>
            </defs>
            <circle cx="210" cy="48" r="34" fill="url(#eclipseCorona)" />
            <circle cx="210" cy="48" r="21" fill="#090a0f" stroke="#d8a25e" stroke-width="1.5" />
            <path d="M96 48H166M254 48H324" stroke="#8f7a5b" stroke-width="1.2" stroke-opacity="0.65" />
            <path d="M162 48L170 43L170 53Z" fill="#c79b62" fill-opacity="0.7" />
            <path d="M258 48L250 43L250 53Z" fill="#c79b62" fill-opacity="0.7" />
            <text
              x="210"
              y="112"
              text-anchor="middle"
              fill="#efe7d8"
              font-family="Cinzel, Georgia, serif"
              font-size="44"
              font-weight="700"
              letter-spacing="12"
            >ECLIPSE</text>
            <text
              x="210"
              y="142"
              text-anchor="middle"
              fill="#c5a474"
              font-family="Cinzel, Georgia, serif"
              font-size="14"
              font-weight="600"
              letter-spacing="6"
            >O REINO SEM DEUS</text>
          </svg>
        </div>
        <button type="button" class="eclipse-cta-btn" data-start="true">
          Entrar no Reino
        </button>
      </div>
      <div class="eclipse-title-hint">
        WASD Mover · Shift Correr · Espaço Esquivar · Clique/J Atacar · Botão Dir./K Pesado · E Interagir · M Som · P Pausar
      </div>
    `;

    const startBtn = this.titleOverlay.querySelector<HTMLButtonElement>('[data-start="true"]');
    startBtn?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onStart();
    });
    this.root.appendChild(this.titleOverlay);

    // Playing HUD Overlay
    this.hudOverlay = document.createElement('div');
    this.hudOverlay.className = 'eclipse-hud';
    this.hudOverlay.hidden = true;
    this.hudOverlay.innerHTML = `
      <div class="eclipse-hud-top-left">
        <div class="eclipse-region-crest">
          <svg class="eclipse-crest-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="8" stroke="#d8a25e" stroke-width="1.6" />
            <circle cx="12" cy="12" r="5" fill="#0d0f17" stroke="#9b7b4e" stroke-width="1" />
          </svg>
          <div>
            <div class="eclipse-hud-title">${GAME_CONFIG.title} · ${GAME_CONFIG.subtitle}</div>
            <div class="eclipse-hud-region">${GAME_CONFIG.regionName} · <span data-coords="true" class="tabular-nums">0, 0</span></div>
          </div>
        </div>

        <div class="eclipse-vitals-panel">
          <div class="eclipse-bar-track hp">
            <div class="eclipse-bar-ghost hp" data-player-hp-ghost="true"></div>
            <div class="eclipse-bar-fill hp" data-player-hp="true"></div>
          </div>
          <div class="eclipse-bar-track stamina">
            <div class="eclipse-bar-ghost stamina" data-player-stamina-ghost="true"></div>
            <div class="eclipse-bar-fill stamina" data-player-stamina="true"></div>
          </div>
        </div>

        <div class="eclipse-ritual-panel" data-testid="ritual-panel">
          <div class="eclipse-ritual-label">Almas da Natureza</div>
          <div class="eclipse-ritual-row">
            <div class="eclipse-ritual-pips" aria-hidden="true">
              <span class="eclipse-ritual-pip" data-ritual-pip="0"></span>
              <span class="eclipse-ritual-pip" data-ritual-pip="1"></span>
              <span class="eclipse-ritual-pip" data-ritual-pip="2"></span>
            </div>
            <span class="eclipse-ritual-count tabular-nums" data-ritual-count="true">0 / 3</span>
          </div>
        </div>
      </div>

      <div class="eclipse-hud-top-right">
        <button type="button" class="eclipse-util-btn" data-action="toggle-mute" title="Alternar Áudio (M)" tabindex="-1">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5zM16 9a5 5 0 0 1 0 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>Som [M]</span>
        </button>
        <button type="button" class="eclipse-util-btn" data-action="lock-camera" title="Travar cursor na câmera (Esc libera)" tabindex="-1">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>
          <span>Travar Cursor</span>
        </button>
        <button type="button" class="eclipse-util-btn" data-action="reset-player" title="Redefinir posição do personagem (R)" tabindex="-1">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
          <span>Posição [R]</span>
        </button>
        <button type="button" class="eclipse-util-btn" data-action="reset-camera" title="Restaurar câmera inicial (C)" tabindex="-1">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12a8 8 0 1 1 2.3 5.6M4 17v-5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>Câmera [C]</span>
        </button>
        <button type="button" class="eclipse-util-btn" data-action="pause" title="Pausar e ajustar câmera (P)" tabindex="-1">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>
          <span>Pausar [P]</span>
        </button>
      </div>

      <div class="eclipse-boss-bar" data-testid="boss-health-bar" hidden>
        <div class="eclipse-boss-bar-head">
          <div>
            <span class="eclipse-boss-bar-name">${GAME_CONFIG.boss.name}, ${GAME_CONFIG.boss.title}</span>
            <div class="eclipse-boss-bar-phase" data-boss-phase="true">FASE I — O GUARDIÃO DESPERTO</div>
          </div>
          <span class="eclipse-boss-bar-hp tabular-nums" data-boss-hp-num="true">${GAME_CONFIG.boss.maxHp}</span>
        </div>
        <div class="eclipse-boss-track">
          <div class="eclipse-boss-ghost" data-boss-hp-ghost="true"></div>
          <div class="eclipse-boss-fill" data-boss-hp-fill="true"></div>
        </div>
      </div>

      <div class="eclipse-interact-prompt" data-testid="interact-prompt" hidden>
        [E] Realizar Ritual das Raízes
      </div>

      <div class="eclipse-hud-bottom-left">
        <span>WASD Mover</span>
        <span class="sep">·</span>
        <span>Shift Correr</span>
        <span class="sep">·</span>
        <span>Espaço Esquiva</span>
        <span class="sep">·</span>
        <span>Clique/J Ataque</span>
        <span class="sep">·</span>
        <span>Dir./K Pesado</span>
        <span class="sep">·</span>
        <span>E Interagir</span>
      </div>
    `;

    this.hudTopLeft = this.hudOverlay.querySelector('.eclipse-hud-top-left')!;
    this.hudTopRight = this.hudOverlay.querySelector('.eclipse-hud-top-right')!;
    this.hudBottomLeft = this.hudOverlay.querySelector('.eclipse-hud-bottom-left')!;
    this.coordsReadoutEl = this.hudOverlay.querySelector('[data-coords="true"]')!;
    this.lockHintEl = this.hudOverlay.querySelector('[data-action="lock-camera"]')!;
    this.muteBtnEl = this.hudOverlay.querySelector('[data-action="toggle-mute"]')!;
    this.playerHpFill = this.hudOverlay.querySelector('[data-player-hp="true"]')!;
    this.playerHpGhost = this.hudOverlay.querySelector('[data-player-hp-ghost="true"]')!;
    this.playerStaminaFill = this.hudOverlay.querySelector('[data-player-stamina="true"]')!;
    this.playerStaminaGhost = this.hudOverlay.querySelector('[data-player-stamina-ghost="true"]')!;
    this.bossBarContainer = this.hudOverlay.querySelector('[data-testid="boss-health-bar"]')!;
    this.bossHpFill = this.hudOverlay.querySelector('[data-boss-hp-fill="true"]')!;
    this.bossHpGhost = this.hudOverlay.querySelector('[data-boss-hp-ghost="true"]')!;
    this.bossHpNumEl = this.hudOverlay.querySelector('[data-boss-hp-num="true"]')!;
    this.bossPhaseEl = this.hudOverlay.querySelector('[data-boss-phase="true"]')!;
    this.ritualPanel = this.hudOverlay.querySelector('[data-testid="ritual-panel"]')!;
    this.ritualCountEl = this.hudOverlay.querySelector('[data-ritual-count="true"]')!;
    this.ritualPips = this.hudOverlay.querySelectorAll('[data-ritual-pip]');
    this.interactPromptEl = this.hudOverlay.querySelector('[data-testid="interact-prompt"]')!;

    this.muteBtnEl.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onToggleMute();
    });
    this.lockHintEl.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onRequestPointerLock();
    });
    this.hudOverlay.querySelector('[data-action="reset-player"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onResetPosition();
    });
    this.hudOverlay.querySelector('[data-action="reset-camera"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onResetCamera();
    });
    this.hudOverlay.querySelector('[data-action="pause"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onPause();
    });
    this.root.appendChild(this.hudOverlay);

    // Pause Modal Overlay
    this.pauseOverlay = document.createElement('div');
    this.pauseOverlay.className = 'eclipse-pause-overlay';
    this.pauseOverlay.setAttribute('role', 'dialog');
    this.pauseOverlay.setAttribute('aria-modal', 'true');
    this.pauseOverlay.setAttribute('aria-label', 'Menu de Pausa');
    this.pauseOverlay.hidden = true;
    this.pauseOverlay.innerHTML = `
      <div class="eclipse-pause-card">
        <div class="eclipse-pause-kicker">EM PAUSA</div>
        <h2 class="eclipse-pause-title">${GAME_CONFIG.title}: ${GAME_CONFIG.subtitle}</h2>

        <div class="eclipse-pause-setting">
          <label for="eclipse-sensitivity" class="eclipse-setting-label">
            <span>Sensibilidade da Câmera</span>
            <span data-sens-val="true" class="tabular-nums">1.0x</span>
          </label>
          <input
            id="eclipse-sensitivity"
            type="range"
            min="${GAME_CONFIG.camera.minSensitivity}"
            max="${GAME_CONFIG.camera.maxSensitivity}"
            step="0.05"
            value="${GAME_CONFIG.camera.defaultSensitivity}"
            class="eclipse-slider"
          />
        </div>

        <div class="eclipse-pause-actions">
          <button type="button" class="eclipse-modal-btn primary" data-pause-action="resume">
            Continuar
          </button>
          <button type="button" class="eclipse-modal-btn" data-pause-action="reset-player">
            Redefinir Posição do Personagem
          </button>
          <button type="button" class="eclipse-modal-btn" data-pause-action="reset-camera">
            Restaurar Câmera Inicial
          </button>
          <button type="button" class="eclipse-modal-btn subtle" data-pause-action="title">
            Voltar ao Título
          </button>
        </div>
      </div>
    `;

    this.sensitivityInput = this.pauseOverlay.querySelector('#eclipse-sensitivity')!;
    this.sensitivityValueEl = this.pauseOverlay.querySelector('[data-sens-val="true"]')!;

    this.sensitivityInput.addEventListener('input', () => {
      const val = Number.parseFloat(this.sensitivityInput.value);
      actions.onSensitivityChange(val);
    });
    this.pauseOverlay.querySelector('[data-pause-action="resume"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onResume();
    });
    this.pauseOverlay.querySelector('[data-pause-action="reset-player"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onResetPosition();
      actions.onResume();
    });
    this.pauseOverlay.querySelector('[data-pause-action="reset-camera"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onResetCamera();
      actions.onResume();
    });
    this.pauseOverlay.querySelector('[data-pause-action="title"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onReturnToTitle();
    });
    this.root.appendChild(this.pauseOverlay);

    // Game Over / Victory Modal Overlay
    this.gameoverOverlay = document.createElement('div');
    this.gameoverOverlay.className = 'eclipse-pause-overlay';
    this.gameoverOverlay.setAttribute('role', 'dialog');
    this.gameoverOverlay.setAttribute('aria-modal', 'true');
    this.gameoverOverlay.hidden = true;
    this.gameoverOverlay.innerHTML = `
      <div class="eclipse-pause-card">
        <div class="eclipse-pause-kicker" data-outcome-kicker="true">FIM DE COMBATE</div>
        <h2 class="eclipse-pause-title" data-outcome-title="true">VOCÊ TOMBOU</h2>
        <p class="eclipse-outcome-sub" data-outcome-sub="true">As raízes antigas reclamaram mais um errante.</p>
        <div class="eclipse-pause-actions">
          <button type="button" class="eclipse-modal-btn primary" data-start="true">
            Tentar Novamente
          </button>
          <button type="button" class="eclipse-modal-btn subtle" data-outcome-action="title">
            Voltar ao Título
          </button>
        </div>
      </div>
    `;
    this.outcomeKickerEl = this.gameoverOverlay.querySelector('[data-outcome-kicker="true"]')!;
    this.outcomeTitleEl = this.gameoverOverlay.querySelector('[data-outcome-title="true"]')!;
    this.outcomeSubEl = this.gameoverOverlay.querySelector('[data-outcome-sub="true"]')!;

    this.gameoverOverlay.querySelector('[data-start="true"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onStart();
    });
    this.gameoverOverlay.querySelector('[data-outcome-action="title"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onReturnToTitle();
    });
    this.root.appendChild(this.gameoverOverlay);
  }

  hideLoading(): void {
    this.loadingBanner.hidden = true;
  }

  showError(message: string): void {
    this.loadingBanner.hidden = true;
    this.errorBanner.textContent = message;
    this.errorBanner.hidden = false;
  }

  update(snapshot: HudSnapshot): void {
    const isTitle = snapshot.screenState === 'title';
    const isPlaying = snapshot.screenState === 'playing';
    const isPaused = snapshot.screenState === 'paused';
    const isGameOver = snapshot.screenState === 'gameover';

    this.titleOverlay.hidden = !isTitle;
    this.hudOverlay.hidden = !isPlaying;
    this.pauseOverlay.hidden = !isPaused;
    this.gameoverOverlay.hidden = !isGameOver;

    // Cinematic Letterbox bars
    const letterH = isPlaying ? `${(snapshot.letterboxAmount * 7.8).toFixed(2)}vh` : '0vh';
    this.letterboxTop.style.height = letterH;
    this.letterboxBottom.style.height = letterH;

    // Hide standard exploration HUD during cutscene so letterbox cinema frame stays pure
    const showGameplayHud = isPlaying && !snapshot.isPlayingCutscene;
    this.hudTopLeft.hidden = !showGameplayHud;
    this.hudTopRight.hidden = !showGameplayHud;
    this.hudBottomLeft.hidden = !showGameplayHud;

    // Borderlands-2-inspired Diagonal Title Card animation driven by titleCardProgress
    this.bossTitleCard.hidden = !isPlaying || !snapshot.titleCardVisible;
    if (isPlaying && snapshot.titleCardVisible) {
      const p = clampNumber(snapshot.titleCardProgress, 0, 1);
      let tx = 0;
      let ty = 0;
      let scale = 1;
      let opacity = 1;

      if (p < 0.12) {
        // Fast diagonal slam-in from bottom-right offscreen
        const t = smoothstep(0, 0.12, p);
        tx = lerpNumber(95, 0, t);
        ty = lerpNumber(36, 0, t);
        scale = lerpNumber(1.12, 1.0, t);
        opacity = clampNumber(t * 2.4, 0, 1);
      } else if (p < 0.24) {
        // Impact settle micro-shake
        const decay = 1 - (p - 0.12) / 0.12;
        tx = Math.sin(p * 190) * 6 * decay;
        ty = Math.cos(p * 230) * 4 * decay;
        scale = 1 + 0.025 * decay;
      } else if (p > 0.85) {
        // Crisp snap exit
        const exitT = smoothstep(0.85, 1.0, p);
        tx = lerpNumber(0, -28, exitT);
        ty = lerpNumber(0, -12, exitT);
        scale = lerpNumber(1.0, 0.94, exitT);
        opacity = 1 - exitT;
      }

      this.bossTitlePlaque.style.transform = `translate(${tx.toFixed(1)}%, ${ty.toFixed(1)}%) scale(${scale.toFixed(3)})`;
      this.bossTitlePlaque.style.opacity = opacity.toFixed(3);

      // Staggered subtitle arrival
      const subT = smoothstep(0.14, 0.28, p);
      this.bossTitleSub.style.opacity = subT.toFixed(3);
      this.bossTitleSub.style.transform = `translateX(${lerpNumber(-14, 0, subT).toFixed(1)}px)`;
    }

    // Player Vitals
    const hpPct = clampNumber((snapshot.playerHp / Math.max(1, snapshot.playerMaxHp)) * 100, 0, 100);
    const stamPct = clampNumber((snapshot.playerStamina / Math.max(1, snapshot.playerMaxStamina)) * 100, 0, 100);
    this.playerHpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.playerHpGhost.style.width = `${hpPct.toFixed(1)}%`;
    this.playerStaminaFill.style.width = `${stamPct.toFixed(1)}%`;
    this.playerStaminaGhost.style.width = `${stamPct.toFixed(1)}%`;

    // Boss Health Bar & Phase
    this.bossBarContainer.hidden = !isPlaying || !snapshot.bossHudVisible;
    if (snapshot.bossHudVisible) {
      const bossPct = clampNumber((snapshot.bossHp / Math.max(1, snapshot.bossMaxHp)) * 100, 0, 100);
      this.bossHpFill.style.width = `${bossPct.toFixed(1)}%`;
      this.bossHpGhost.style.width = `${bossPct.toFixed(1)}%`;
      this.bossHpNumEl.textContent = `${Math.round(snapshot.bossHp)} / ${snapshot.bossMaxHp}`;
      this.bossPhaseEl.textContent = snapshot.bossPhaseLabel;
    }

    // 3-Soul Ritual Objective & Altar Prompt
    const showRitual = showGameplayHud && !snapshot.ritualCompleted && !snapshot.bossHudVisible;
    this.ritualPanel.hidden = !showRitual;
    if (showRitual) {
      this.ritualCountEl.textContent = `${snapshot.soulsCollected} / ${snapshot.totalSouls}`;
      this.ritualPips.forEach((pip, idx) => {
        pip.classList.toggle('collected', idx < snapshot.soulsCollected);
      });
    }

    const showInteractPrompt =
      showGameplayHud &&
      !snapshot.ritualCompleted &&
      (snapshot.isChannelingRitual || snapshot.ritualReady || snapshot.nearAltar);
    this.interactPromptEl.hidden = !showInteractPrompt;
    if (showInteractPrompt) {
      if (snapshot.isChannelingRitual) {
        this.interactPromptEl.textContent = 'Canalizando Ritual das Raízes…';
        this.interactPromptEl.classList.add('ready');
      } else if (snapshot.ritualReady) {
        this.interactPromptEl.textContent = '[E] Realizar Ritual das Raízes';
        this.interactPromptEl.classList.add('ready');
      } else {
        this.interactPromptEl.textContent = `Altar Selado — Derrote as Sentinelas (${snapshot.soulsCollected}/${snapshot.totalSouls})`;
        this.interactPromptEl.classList.remove('ready');
      }
    }

    // Readouts & Button Labels
    this.coordsReadoutEl.textContent = `${Math.round(snapshot.playerX)}, ${Math.round(snapshot.playerZ)}`;
    this.sensitivityInput.value = snapshot.sensitivity.toFixed(2);
    this.sensitivityValueEl.textContent = `${snapshot.sensitivity.toFixed(2)}x`;

    const lockLabel = this.lockHintEl.querySelector('span');
    if (lockLabel) {
      lockLabel.textContent = snapshot.pointerLocked ? 'Cursor Travado [Esc]' : 'Travar Cursor';
    }
    const muteLabel = this.muteBtnEl.querySelector('span');
    if (muteLabel) {
      muteLabel.textContent = snapshot.isMuted ? 'Mudo [M]' : 'Som [M]';
    }

    // Outcome Modal copy
    if (isGameOver) {
      if (snapshot.outcome === 'victory') {
        this.outcomeKickerEl.textContent = 'DEUS ANCESTRAL CAÍDO';
        this.outcomeTitleEl.textContent = 'VORGRATH PURIFICADO';
        this.outcomeSubEl.textContent = 'As raízes profanas silenciaram. O caminho ao Santuário do Eclipse está livre.';
      } else {
        this.outcomeKickerEl.textContent = 'FIM DE COMBATE';
        this.outcomeTitleEl.textContent = 'VOCÊ TOMBOU';
        this.outcomeSubEl.textContent = 'Vorgrath ainda guarda a clareira. Erga-se novamente diante do colosso.';
      }
    }
  }
}

import { GAME_CONFIG } from '../game/config';
import { clampNumber, lerpNumber, smoothstep } from '../game/math';
import type { HudSnapshot } from '../game/engine/EclipseEngine';
import type { WeaponId } from '../game/combat/Weapons';
import {
  MARKET_CATALOG,
  NOTICE_BOARD_CONTRACTS,
  getStallLabel,
  type MarketStallId,
} from '../game/economy/EconomyAndServicesSystem';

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
  onResetCampaign?: () => void;
  onCloseSanctumDialog?: () => void;
  onReplayVictoryCutscene?: () => void;
  onContinueExploring?: () => void;
  onToggleInventory?: () => void;
  onEquipWeapon?: (weaponId: WeaponId) => void;
  onCloseNpcDialog?: () => void;
  onChooseNpcOption?: (optionId: string) => void;
  onCloseLoreDialog?: () => void;
  onSkipPostVictoryCutscene?: () => void;
  onUseHealFlask?: () => void;
  onCloseCityModal?: () => void;
  onSelectMarketStall?: (stall: MarketStallId) => void;
  onBuyMarketItem?: (itemId: string) => void;
  onForgeUpgradeWeapon?: () => void;
  onForgeUpgradeArmor?: () => void;
  onForgeCraftTonic?: () => void;
  onTavernRest?: () => void;
  onTavernAcceptRumor?: () => void;
  onNoticeAcceptBounty?: () => void;
  onNoticeClaimBounty?: () => void;
  onStartTraining?: () => void;
  onSkipTraining?: () => void;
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
  private readonly sanctumOverlay: HTMLElement;
  private readonly deathVignette: HTMLDivElement;
  private readonly pantheonOverlay: HTMLDivElement;
  private readonly pantheonKickerEl: HTMLDivElement;
  private readonly pantheonNameEl: HTMLDivElement;
  private readonly pantheonTitleEl: HTMLDivElement;
  private readonly pantheonCaptionEl: HTMLDivElement;
  private readonly blackoutCurtain: HTMLDivElement;
  private readonly endingOverlay: HTMLElement;
  private readonly endingEmblemEl: HTMLDivElement;
  private readonly endingTitleEl: HTMLHeadingElement;
  private readonly endingDemoTagEl: HTMLDivElement;
  private readonly endingNarr1El: HTMLParagraphElement;
  private readonly endingNarr2El: HTMLParagraphElement;
  private readonly endingJourneyEl: HTMLDivElement;
  private readonly endingThankYouEl: HTMLDivElement;
  private readonly endingActionsEl: HTMLDivElement;
  private readonly interactPromptEl: HTMLDivElement;
  private readonly victoryToastEl: HTMLDivElement;

  // Cinematic overlays (letterbox + diagonal boss title card)
  private readonly letterboxTop: HTMLDivElement;
  private readonly letterboxBottom: HTMLDivElement;
  private readonly bossTitleCard: HTMLDivElement;
  private readonly bossTitlePlaque: HTMLDivElement;
  private readonly bossTitleSub: HTMLDivElement;
  private readonly bossTitleEpithet: HTMLDivElement;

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
  private readonly playerHpNumEl: HTMLSpanElement;
  private readonly playerStaminaTrack: HTMLDivElement;
  private readonly playerStaminaFill: HTMLDivElement;
  private readonly playerStaminaGhost: HTMLDivElement;
  private readonly playerStaminaNumEl: HTMLSpanElement;
  private readonly deathCounterEl: HTMLDivElement;
  private readonly newCampaignBtn: HTMLButtonElement;
  private readonly replayVisionBtn: HTMLButtonElement;
  private readonly bossBarContainer: HTMLDivElement;
  private readonly bossNameEl: HTMLSpanElement;
  private readonly bossHpFill: HTMLDivElement;
  private readonly bossHpGhost: HTMLDivElement;
  private readonly bossHpNumEl: HTMLSpanElement;
  private readonly bossPhaseEl: HTMLDivElement;

  // Game Over / Victory elements
  private readonly outcomeKickerEl: HTMLDivElement;
  private readonly outcomeTitleEl: HTMLHeadingElement;
  private readonly outcomeSubEl: HTMLParagraphElement;
  private readonly outcomeDeathsEl: HTMLDivElement;
  private readonly outcomeRetryBtn: HTMLButtonElement;
  private readonly outcomeTitleBtn: HTMLButtonElement;

  // Sanctum Inspection Modal elements
  private readonly sanctumTitleEl: HTMLHeadingElement;
  private readonly sanctumStatusEl: HTMLDivElement;
  private readonly sanctumBodyEl: HTMLParagraphElement;
  private readonly sanctumSeal1El: HTMLDivElement;

  // Expanded RPG HUD & Modals
  private readonly regionNameEl: HTMLSpanElement;
  private readonly ashCounterEl: HTMLDivElement;
  private readonly flaskCounterBtn: HTMLButtonElement;
  private readonly eclipseBadgeEl: HTMLDivElement;
  private readonly weaponSlotIconEl: HTMLDivElement;
  private readonly weaponSlotNameEl: HTMLDivElement;
  private readonly weaponSlotSubEl: HTMLDivElement;
  private readonly trainingBannerEl: HTMLDivElement;
  private readonly trainingTitleEl: HTMLDivElement;
  private readonly trainingPromptEl: HTMLDivElement;
  private readonly specterBarContainer: HTMLDivElement;
  private readonly specterHpFill: HTMLDivElement;
  private readonly specterHpNumEl: HTMLSpanElement;

  private readonly inventoryOverlay: HTMLDivElement;
  private readonly invStatsGridEl: HTMLDivElement;
  private readonly invWeaponListEl: HTMLDivElement;
  private readonly npcOverlay: HTMLDivElement;
  private readonly npcSpotEl: HTMLDivElement;
  private readonly npcGreetingEl: HTMLParagraphElement;
  private readonly npcMemoryEl: HTMLDivElement;
  private readonly npcQuestEl: HTMLDivElement;
  private readonly npcResponseEl: HTMLDivElement;
  private readonly npcOptionsEl: HTMLDivElement;
  private readonly loreOverlay: HTMLDivElement;
  private readonly loreTitleEl: HTMLHeadingElement;
  private readonly loreStatusEl: HTMLDivElement;
  private readonly loreBodyEl: HTMLParagraphElement;
  private readonly cityServiceOverlay: HTMLDivElement;
  private readonly cityServiceKickerEl: HTMLDivElement;
  private readonly cityServiceTitleEl: HTMLHeadingElement;
  private readonly cityServiceSubEl: HTMLParagraphElement;
  private readonly cityServiceBodyEl: HTMLDivElement;
  private readonly cityServiceFeedbackEl: HTMLDivElement;
  private readonly revelationSubOverlay: HTMLDivElement;
  private readonly revelationSpeakerEl: HTMLDivElement;
  private readonly revelationTextEl: HTMLDivElement;
  private readonly skipCutsceneBtn: HTMLButtonElement;
  private readonly endingVariantBadgeEl: HTMLDivElement;

  private outcomeActionPending = false;
  private lastInventorySignature = '';
  private lastNpcSignature = '';
  private lastCityServiceSignature = '';
  private readonly actions: GameShellActions;

  constructor(root: HTMLElement, actions: GameShellActions) {
    this.root = root;
    this.actions = actions;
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

    // Death Vignette (always mounted behind overlays, opacity driven by deathFadeAmount)
    this.deathVignette = document.createElement('div');
    this.deathVignette.className = 'eclipse-death-vignette';
    this.root.appendChild(this.deathVignette);

    // Cinematic Letterbox Bars
    this.letterboxTop = document.createElement('div');
    this.letterboxTop.className = 'eclipse-letterbox top';
    this.letterboxBottom = document.createElement('div');
    this.letterboxBottom.className = 'eclipse-letterbox bottom';
    this.root.appendChild(this.letterboxTop);
    this.root.appendChild(this.letterboxBottom);

    // Post-Victory God-of-War-Inspired Pantheon Overlay
    this.pantheonOverlay = document.createElement('div');
    this.pantheonOverlay.className = 'eclipse-pantheon-overlay';
    this.pantheonOverlay.hidden = true;
    this.pantheonOverlay.setAttribute('data-testid', 'pantheon-overlay');
    this.pantheonOverlay.innerHTML = `
      <div class="eclipse-pantheon-kicker" data-pantheon-kicker="true"></div>
      <div class="eclipse-pantheon-name" data-pantheon-name="true"></div>
      <div class="eclipse-pantheon-title" data-pantheon-title="true"></div>
      <div class="eclipse-pantheon-caption" data-pantheon-caption="true"></div>
    `;
    this.pantheonKickerEl = this.pantheonOverlay.querySelector('[data-pantheon-kicker="true"]')!;
    this.pantheonNameEl = this.pantheonOverlay.querySelector('[data-pantheon-name="true"]')!;
    this.pantheonTitleEl = this.pantheonOverlay.querySelector('[data-pantheon-title="true"]')!;
    this.pantheonCaptionEl = this.pantheonOverlay.querySelector('[data-pantheon-caption="true"]')!;
    this.root.appendChild(this.pantheonOverlay);

    // Post-Victory Narrative Revelation Subtitle & Skip Button
    this.revelationSubOverlay = document.createElement('div');
    this.revelationSubOverlay.className = 'eclipse-revelation-subtitle';
    this.revelationSubOverlay.setAttribute('data-testid', 'revelation-subtitle');
    this.revelationSubOverlay.hidden = true;
    this.revelationSubOverlay.innerHTML = `
      <div class="eclipse-revelation-speaker" data-rev-speaker="true"></div>
      <div class="eclipse-revelation-text" data-rev-text="true"></div>
    `;
    this.revelationSpeakerEl = this.revelationSubOverlay.querySelector('[data-rev-speaker="true"]')!;
    this.revelationTextEl = this.revelationSubOverlay.querySelector('[data-rev-text="true"]')!;
    this.root.appendChild(this.revelationSubOverlay);

    this.skipCutsceneBtn = document.createElement('button');
    this.skipCutsceneBtn.type = 'button';
    this.skipCutsceneBtn.className = 'eclipse-skip-cutscene-btn';
    this.skipCutsceneBtn.setAttribute('data-testid', 'skip-cutscene-btn');
    this.skipCutsceneBtn.hidden = true;
    this.skipCutsceneBtn.textContent = '[Espaço / Enter] Pular Cena';
    this.skipCutsceneBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onSkipPostVictoryCutscene?.();
    });
    this.root.appendChild(this.skipCutsceneBtn);

    // Cut-to-Black Curtain for Post-Victory Climax
    this.blackoutCurtain = document.createElement('div');
    this.blackoutCurtain.className = 'eclipse-blackout-curtain';
    this.blackoutCurtain.setAttribute('data-testid', 'blackout-curtain');
    this.blackoutCurtain.hidden = true;
    this.root.appendChild(this.blackoutCurtain);

    // Monumental ECLIPSE Demo Ending Screen
    this.endingOverlay = document.createElement('section');
    this.endingOverlay.className = 'eclipse-ending-screen';
    this.endingOverlay.setAttribute('data-testid', 'demo-ending-screen');
    this.endingOverlay.setAttribute('role', 'dialog');
    this.endingOverlay.setAttribute('aria-modal', 'true');
    this.endingOverlay.setAttribute('aria-label', 'Conclusão da Demonstração');
    this.endingOverlay.hidden = true;
    this.endingOverlay.innerHTML = `
      <div class="eclipse-ending-embers" aria-hidden="true"></div>
      <div class="eclipse-ending-frame">
        <div class="eclipse-ending-emblem" data-ending-emblem="true" aria-hidden="true">
          <svg viewBox="0 0 280 96" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <radialGradient id="endingEclipseGlow" cx="50%" cy="50%" r="50%">
                <stop offset="52%" stop-color="#040508" />
                <stop offset="76%" stop-color="#df974c" stop-opacity="0.95" />
                <stop offset="100%" stop-color="#df974c" stop-opacity="0" />
              </radialGradient>
            </defs>
            <path d="M22 48H100M180 48H258" stroke="#967a52" stroke-width="1.2" stroke-opacity="0.65" />
            <circle cx="140" cy="48" r="34" fill="url(#endingEclipseGlow)" />
            <circle cx="140" cy="48" r="20" fill="#040508" stroke="#dfaa62" stroke-width="1.6" />
            <path d="M96 48L104 43V53L96 48Z" fill="#d8a25e" />
            <path d="M184 48L176 43V53L184 48Z" fill="#d8a25e" />
          </svg>
        </div>
        <h2 class="eclipse-ending-title" data-ending-title="true">ECLIPSE</h2>
        <div class="eclipse-ending-demo-tag" data-ending-demo-tag="true">DEMO CONCLUÍDA</div>
        <div class="eclipse-ending-variant-badge" data-ending-variant-badge="true">FINAL I — A QUEDA DO GUARDIÃO</div>
        <div class="eclipse-ending-divider" aria-hidden="true"></div>
        <p class="eclipse-ending-narr" data-ending-narr-1="true">Vorgrath caiu. Mas a morte de um deus não trouxe a paz.</p>
        <p class="eclipse-ending-narr" data-ending-narr-2="true">Além das fronteiras conhecidas, outras forças despertam.</p>
        <div class="eclipse-ending-journey" data-ending-journey="true">A JORNADA ESTÁ APENAS COMEÇANDO.</div>
        <div class="eclipse-ending-thankyou" data-ending-thankyou="true">OBRIGADO POR JOGAR!</div>
        <div class="eclipse-ending-actions" data-ending-actions="true">
          <button type="button" class="eclipse-modal-btn primary" data-ending-action="explore">
            Continuar Explorando
          </button>
          <button type="button" class="eclipse-modal-btn" data-ending-action="replay">
            Rever a Cena
          </button>
          <button type="button" class="eclipse-modal-btn subtle" data-ending-action="menu">
            Menu Principal
          </button>
        </div>
      </div>
    `;
    this.endingVariantBadgeEl = this.endingOverlay.querySelector('[data-ending-variant-badge="true"]')!;
    this.endingEmblemEl = this.endingOverlay.querySelector('[data-ending-emblem="true"]')!;
    this.endingTitleEl = this.endingOverlay.querySelector('[data-ending-title="true"]')!;
    this.endingDemoTagEl = this.endingOverlay.querySelector('[data-ending-demo-tag="true"]')!;
    this.endingNarr1El = this.endingOverlay.querySelector('[data-ending-narr-1="true"]')!;
    this.endingNarr2El = this.endingOverlay.querySelector('[data-ending-narr-2="true"]')!;
    this.endingJourneyEl = this.endingOverlay.querySelector('[data-ending-journey="true"]')!;
    this.endingThankYouEl = this.endingOverlay.querySelector('[data-ending-thankyou="true"]')!;
    this.endingActionsEl = this.endingOverlay.querySelector('[data-ending-actions="true"]')!;

    this.endingOverlay.querySelector('[data-ending-action="explore"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onContinueExploring?.();
    });
    this.endingOverlay.querySelector('[data-ending-action="replay"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onReplayVictoryCutscene?.();
    });
    this.endingOverlay.querySelector('[data-ending-action="menu"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onReturnToTitle();
    });
    this.root.appendChild(this.endingOverlay);

    // Borderlands-2-Inspired 3-Moment Diagonal Boss Title Card (bottom-right, dark-fantasy plaque)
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
        <div class="eclipse-boss-title-epithet">${GAME_CONFIG.boss.epithet}</div>
      </div>
    `;
    this.bossTitlePlaque = this.bossTitleCard.querySelector('.eclipse-boss-title-plaque')!;
    this.bossTitleSub = this.bossTitleCard.querySelector('.eclipse-boss-title-sub')!;
    this.bossTitleEpithet = this.bossTitleCard.querySelector('.eclipse-boss-title-epithet')!;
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
        <div class="eclipse-title-actions">
          <button type="button" class="eclipse-cta-btn" data-start="true">
            Entrar no Reino
          </button>
          <button type="button" class="eclipse-cta-btn secondary" data-reset-campaign="true" hidden>
            Nova Campanha
          </button>
        </div>
      </div>
      <div class="eclipse-title-hint">
        WASD Mover · Shift Correr · Q Esquivar · Espaço Pular · Clique/J Atacar · Botão Dir./K Pesado · F Defender · M Som · P Pausar
      </div>
    `;

    const startBtn = this.titleOverlay.querySelector<HTMLButtonElement>('[data-start="true"]');
    startBtn?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onStart();
    });
    this.newCampaignBtn = this.titleOverlay.querySelector<HTMLButtonElement>('[data-reset-campaign="true"]')!;
    this.newCampaignBtn?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onResetCampaign?.();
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
            <div class="eclipse-hud-region"><span data-region-name="true">${GAME_CONFIG.regionName}</span> · <span data-coords="true" class="tabular-nums">0, 0</span></div>
          </div>
        </div>

        <div class="eclipse-vitals-panel">
          <div class="eclipse-vital-block">
            <div class="eclipse-vital-head">
              <span class="eclipse-vital-label">VIDA</span>
              <span class="eclipse-vital-num tabular-nums" data-player-hp-num="true">${GAME_CONFIG.player.maxHp} / ${GAME_CONFIG.player.maxHp}</span>
            </div>
            <div class="eclipse-bar-track hp">
              <div class="eclipse-bar-ghost hp" data-player-hp-ghost="true"></div>
              <div class="eclipse-bar-fill hp" data-player-hp="true"></div>
            </div>
          </div>
          <div class="eclipse-vital-block">
            <div class="eclipse-vital-head">
              <span class="eclipse-vital-label">ESTAMINA</span>
              <span class="eclipse-vital-num tabular-nums" data-player-stamina-num="true">${GAME_CONFIG.player.maxStamina} / ${GAME_CONFIG.player.maxStamina}</span>
            </div>
            <div class="eclipse-bar-track stamina" data-stamina-track="true">
              <div class="eclipse-bar-ghost stamina" data-player-stamina-ghost="true"></div>
              <div class="eclipse-bar-fill stamina" data-player-stamina="true"></div>
            </div>
          </div>
        </div>

        <div class="eclipse-hud-meta-row">
          <div class="eclipse-death-counter tabular-nums" data-testid="death-counter" data-death-counter="true">
            ☠ MORTES: 0
          </div>
          <div class="eclipse-ash-counter tabular-nums" data-testid="ash-counter" data-ash-counter="true">
            ◆ CINZAS: 0
          </div>
          <button type="button" class="eclipse-flask-pill tabular-nums" data-testid="flask-counter" data-flask-counter="true" title="Usar Frasco de Brasa [H]" tabindex="-1">
            ✦ FRASCOS: 3/4 [H]
          </button>
          <div class="eclipse-eclipse-badge" data-testid="eclipse-badge" data-eclipse-badge="true">
            ◐ Crepúsculo Lunar
          </div>
        </div>

        <div class="eclipse-weapon-slot-panel" data-testid="weapon-slot-panel">
          <div class="eclipse-weapon-slot-icon" data-weapon-slot-icon="true"></div>
          <div class="eclipse-weapon-slot-info">
            <div class="eclipse-weapon-slot-name" data-weapon-slot-name="true">Espada do Exilado</div>
            <div class="eclipse-weapon-slot-sub" data-weapon-slot-sub="true">Lâmina de Ferro</div>
          </div>
          <button type="button" class="eclipse-weapon-hud-btn" data-action="open-inventory" title="Inventário e Armas [Tab / I]" tabindex="-1">
            Equip [Tab]
          </button>
        </div>
      </div>

      <div class="eclipse-hud-top-right">
        <button type="button" class="eclipse-util-btn" data-action="toggle-inventory" title="Equipamentos & Relíquias (I / Tab)" tabindex="-1">
          <span>Armas [I]</span>
        </button>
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

      <div class="eclipse-specter-bar" data-testid="specter-health-bar" hidden>
        <div class="eclipse-specter-head">
          <span>ESPECTRO DO ECLIPSE</span>
          <span class="tabular-nums" data-specter-hp-num="true">155 / 155</span>
        </div>
        <div class="eclipse-specter-track">
          <div class="eclipse-specter-fill" data-specter-hp-fill="true"></div>
        </div>
      </div>

      <div class="eclipse-boss-bar" data-testid="boss-health-bar" hidden>
        <div class="eclipse-boss-bar-head">
          <div>
            <span class="eclipse-boss-bar-name" data-boss-full-name="true">${GAME_CONFIG.boss.fullName}</span>
            <div class="eclipse-boss-bar-phase" data-boss-phase="true">FASE I — DESPERTAR</div>
          </div>
          <span class="eclipse-boss-bar-hp tabular-nums" data-boss-hp-num="true">${GAME_CONFIG.boss.maxHp}</span>
        </div>
        <div class="eclipse-boss-track">
          <div class="eclipse-boss-ghost" data-boss-hp-ghost="true"></div>
          <div class="eclipse-boss-fill" data-boss-hp-fill="true"></div>
        </div>
      </div>

      <div class="eclipse-training-banner" data-testid="training-banner" hidden>
        <div class="eclipse-training-info">
          <div class="eclipse-training-title" data-training-title="true"></div>
          <div class="eclipse-training-prompt" data-training-prompt="true"></div>
        </div>
        <button type="button" class="eclipse-training-skip-btn" data-action="skip-training" tabindex="-1">
          Pular Treino
        </button>
      </div>

      <div class="eclipse-interact-prompt" data-testid="sanctum-prompt" hidden>
        [E] Examinar Santuário dos Sem-Deus
      </div>

      <div class="eclipse-victory-toast" data-testid="victory-toast" hidden></div>

      <div class="eclipse-hud-bottom-left">
        <span>WASD Mover</span>
        <span class="sep">·</span>
        <span>Shift Correr</span>
        <span class="sep">·</span>
        <span>Q Esquivar</span>
        <span class="sep">·</span>
        <span>J/K Atacar</span>
        <span class="sep">·</span>
        <span>V Golpe Telúrico</span>
        <span class="sep">·</span>
        <span>F Defender</span>
        <span class="sep">·</span>
        <span>H Frasco</span>
        <span class="sep">·</span>
        <span>I/Tab Equip</span>
        <span class="sep">·</span>
        <span>1/2/X Arma</span>
        <span class="sep">·</span>
        <span>E Interagir</span>
      </div>
    `;

    this.hudTopLeft = this.hudOverlay.querySelector('.eclipse-hud-top-left')!;
    this.hudTopRight = this.hudOverlay.querySelector('.eclipse-hud-top-right')!;
    this.hudBottomLeft = this.hudOverlay.querySelector('.eclipse-hud-bottom-left')!;
    this.regionNameEl = this.hudOverlay.querySelector('[data-region-name="true"]')!;
    this.coordsReadoutEl = this.hudOverlay.querySelector('[data-coords="true"]')!;
    this.lockHintEl = this.hudOverlay.querySelector('[data-action="lock-camera"]')!;
    this.muteBtnEl = this.hudOverlay.querySelector('[data-action="toggle-mute"]')!;
    this.playerHpFill = this.hudOverlay.querySelector('[data-player-hp="true"]')!;
    this.playerHpGhost = this.hudOverlay.querySelector('[data-player-hp-ghost="true"]')!;
    this.playerHpNumEl = this.hudOverlay.querySelector('[data-player-hp-num="true"]')!;
    this.playerStaminaTrack = this.hudOverlay.querySelector('[data-stamina-track="true"]')!;
    this.playerStaminaFill = this.hudOverlay.querySelector('[data-player-stamina="true"]')!;
    this.playerStaminaGhost = this.hudOverlay.querySelector('[data-player-stamina-ghost="true"]')!;
    this.playerStaminaNumEl = this.hudOverlay.querySelector('[data-player-stamina-num="true"]')!;
    this.deathCounterEl = this.hudOverlay.querySelector('[data-death-counter="true"]')!;
    this.ashCounterEl = this.hudOverlay.querySelector('[data-ash-counter="true"]')!;
    this.flaskCounterBtn = this.hudOverlay.querySelector('[data-flask-counter="true"]')!;
    this.eclipseBadgeEl = this.hudOverlay.querySelector('[data-eclipse-badge="true"]')!;
    this.weaponSlotIconEl = this.hudOverlay.querySelector('[data-weapon-slot-icon="true"]')!;
    this.weaponSlotNameEl = this.hudOverlay.querySelector('[data-weapon-slot-name="true"]')!;
    this.weaponSlotSubEl = this.hudOverlay.querySelector('[data-weapon-slot-sub="true"]')!;
    this.trainingBannerEl = this.hudOverlay.querySelector('[data-testid="training-banner"]')!;
    this.trainingTitleEl = this.hudOverlay.querySelector('[data-training-title="true"]')!;
    this.trainingPromptEl = this.hudOverlay.querySelector('[data-training-prompt="true"]')!;
    this.specterBarContainer = this.hudOverlay.querySelector('[data-testid="specter-health-bar"]')!;
    this.specterHpFill = this.hudOverlay.querySelector('[data-specter-hp-fill="true"]')!;
    this.specterHpNumEl = this.hudOverlay.querySelector('[data-specter-hp-num="true"]')!;
    this.interactPromptEl = this.hudOverlay.querySelector('[data-testid="sanctum-prompt"]')!;
    this.victoryToastEl = this.hudOverlay.querySelector('[data-testid="victory-toast"]')!;
    this.bossBarContainer = this.hudOverlay.querySelector('[data-testid="boss-health-bar"]')!;
    this.bossNameEl = this.hudOverlay.querySelector('[data-boss-full-name="true"]')!;
    this.bossHpFill = this.hudOverlay.querySelector('[data-boss-hp-fill="true"]')!;
    this.bossHpGhost = this.hudOverlay.querySelector('[data-boss-hp-ghost="true"]')!;
    this.bossHpNumEl = this.hudOverlay.querySelector('[data-boss-hp-num="true"]')!;
    this.bossPhaseEl = this.hudOverlay.querySelector('[data-boss-phase="true"]')!;

    this.flaskCounterBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onUseHealFlask?.();
    });
    this.hudOverlay.querySelector('[data-action="skip-training"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onSkipTraining?.();
    });
    this.hudOverlay.querySelector('[data-action="open-inventory"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onToggleInventory?.();
    });
    this.hudOverlay.querySelector('[data-action="toggle-inventory"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onToggleInventory?.();
    });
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
          <button type="button" class="eclipse-modal-btn" data-pause-action="replay-vision" hidden>
            Rever a Cena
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
    this.replayVisionBtn = this.pauseOverlay.querySelector<HTMLButtonElement>('[data-pause-action="replay-vision"]')!;

    this.sensitivityInput.addEventListener('input', () => {
      const val = Number.parseFloat(this.sensitivityInput.value);
      actions.onSensitivityChange(val);
    });
    this.pauseOverlay.querySelector('[data-pause-action="resume"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onResume();
    });
    this.replayVisionBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onReplayVictoryCutscene?.();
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

    // Monumental Death Screen ("VOCÊ SUCUMBIU")
    this.gameoverOverlay = document.createElement('div');
    this.gameoverOverlay.className = 'eclipse-death-overlay';
    this.gameoverOverlay.setAttribute('role', 'dialog');
    this.gameoverOverlay.setAttribute('aria-modal', 'true');
    this.gameoverOverlay.setAttribute('data-testid', 'death-screen');
    this.gameoverOverlay.hidden = true;
    this.gameoverOverlay.innerHTML = `
      <div class="eclipse-death-band">
        <div class="eclipse-death-kicker" data-outcome-kicker="true">O REINO RECLAMA SEUS MORTOS</div>
        <h2 class="eclipse-death-title" data-outcome-title="true">VOCÊ SUCUMBIU</h2>
        <p class="eclipse-death-sub" data-outcome-sub="true">As raízes antigas reclamaram seu corpo na clareira.</p>
        <div class="eclipse-death-stat-row tabular-nums" data-outcome-deaths="true">☠ MORTES NA CAMPANHA: 0</div>
        <div class="eclipse-death-actions">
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
    this.outcomeDeathsEl = this.gameoverOverlay.querySelector('[data-outcome-deaths="true"]')!;
    this.outcomeRetryBtn = this.gameoverOverlay.querySelector<HTMLButtonElement>('[data-start="true"]')!;
    this.outcomeTitleBtn = this.gameoverOverlay.querySelector<HTMLButtonElement>('[data-outcome-action="title"]')!;

    this.outcomeRetryBtn.addEventListener('click', (e) => {
      if (this.outcomeActionPending) return;
      this.outcomeActionPending = true;
      (e.currentTarget as HTMLButtonElement).disabled = true;
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onStart();
    });
    this.outcomeTitleBtn.addEventListener('click', (e) => {
      if (this.outcomeActionPending) return;
      this.outcomeActionPending = true;
      (e.currentTarget as HTMLButtonElement).disabled = true;
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onReturnToTitle();
    });
    this.root.appendChild(this.gameoverOverlay);

    // Sanctum Inspection Modal
    this.sanctumOverlay = document.createElement('div');
    this.sanctumOverlay.className = 'eclipse-pause-overlay';
    this.sanctumOverlay.setAttribute('role', 'dialog');
    this.sanctumOverlay.setAttribute('aria-modal', 'true');
    this.sanctumOverlay.setAttribute('data-testid', 'sanctum-dialog');
    this.sanctumOverlay.hidden = true;
    this.sanctumOverlay.innerHTML = `
      <div class="eclipse-sanctum-card">
        <div class="eclipse-pause-kicker">INSCRIÇÃO DO PANTEÃO</div>
        <h2 class="eclipse-pause-title" data-sanctum-title="true">${GAME_CONFIG.landmark.name}</h2>
        <div class="eclipse-sanctum-status" data-sanctum-status="true">PORTÃO ABISSAL SELADO</div>
        <p class="eclipse-sanctum-body" data-sanctum-body="true"></p>
        <div class="eclipse-sanctum-seals">
          <div class="eclipse-sanctum-seal" data-sanctum-seal-1="true">
            <strong>I · VORGRATH</strong>
            <span>Dormente</span>
          </div>
          <div class="eclipse-sanctum-seal">
            <strong>II · ENTIDADE II</strong>
            <span>Ainda não definida</span>
          </div>
          <div class="eclipse-sanctum-seal">
            <strong>III · ENTIDADE III</strong>
            <span>Ainda não definida</span>
          </div>
        </div>
        <div class="eclipse-pause-actions">
          <button type="button" class="eclipse-modal-btn primary" data-sanctum-close="true">
            Fechar [E / Esc]
          </button>
        </div>
      </div>
    `;
    this.sanctumTitleEl = this.sanctumOverlay.querySelector('[data-sanctum-title="true"]')!;
    this.sanctumStatusEl = this.sanctumOverlay.querySelector('[data-sanctum-status="true"]')!;
    this.sanctumBodyEl = this.sanctumOverlay.querySelector('[data-sanctum-body="true"]')!;
    this.sanctumSeal1El = this.sanctumOverlay.querySelector('[data-sanctum-seal-1="true"]')!;
    this.sanctumOverlay.querySelector('[data-sanctum-close="true"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onCloseSanctumDialog?.();
    });
    this.root.appendChild(this.sanctumOverlay);

    // Inventory & Arsenal Modal ([I / Tab])
    this.inventoryOverlay = document.createElement('div');
    this.inventoryOverlay.className = 'eclipse-pause-overlay';
    this.inventoryOverlay.setAttribute('role', 'dialog');
    this.inventoryOverlay.setAttribute('aria-modal', 'true');
    this.inventoryOverlay.setAttribute('data-testid', 'inventory-dialog');
    this.inventoryOverlay.hidden = true;
    this.inventoryOverlay.innerHTML = `
      <div class="eclipse-rpg-card">
        <div class="eclipse-pause-kicker">ARSENAL & PROGRESSO</div>
        <h2 class="eclipse-pause-title">EQUIPAMENTOS & RELÍQUIAS</h2>
        <div class="eclipse-rpg-stats-grid" data-inv-stats="true"></div>
        <div class="eclipse-weapon-list" data-inv-weapons="true"></div>
        <div class="eclipse-pause-actions">
          <button type="button" class="eclipse-modal-btn primary" data-inv-close="true">
            Fechar [I / Tab / Esc]
          </button>
        </div>
      </div>
    `;
    this.invStatsGridEl = this.inventoryOverlay.querySelector('[data-inv-stats="true"]')!;
    this.invWeaponListEl = this.inventoryOverlay.querySelector('[data-inv-weapons="true"]')!;
    this.inventoryOverlay.querySelector('[data-inv-close="true"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onToggleInventory?.();
    });
    this.root.appendChild(this.inventoryOverlay);

    // Recurring NPC Dialogue Modal ("O Errante das Cinzas")
    this.npcOverlay = document.createElement('div');
    this.npcOverlay.className = 'eclipse-pause-overlay';
    this.npcOverlay.setAttribute('role', 'dialog');
    this.npcOverlay.setAttribute('aria-modal', 'true');
    this.npcOverlay.setAttribute('data-testid', 'npc-dialog');
    this.npcOverlay.hidden = true;
    this.npcOverlay.innerHTML = `
      <div class="eclipse-rpg-card">
        <div class="eclipse-pause-kicker" data-npc-spot="true">CIDADE DE CINZAVALE</div>
        <h2 class="eclipse-pause-title">O ERRANTE DAS CINZAS</h2>
        <p class="eclipse-sanctum-body" data-npc-greeting="true"></p>
        <div class="eclipse-npc-memory" data-npc-memory="true"></div>
        <div class="eclipse-npc-quest-box" data-npc-quest="true"></div>
        <div class="eclipse-npc-response" data-npc-response="true" hidden></div>
        <div class="eclipse-npc-options" data-npc-options="true"></div>
      </div>
    `;
    this.npcSpotEl = this.npcOverlay.querySelector('[data-npc-spot="true"]')!;
    this.npcGreetingEl = this.npcOverlay.querySelector('[data-npc-greeting="true"]')!;
    this.npcMemoryEl = this.npcOverlay.querySelector('[data-npc-memory="true"]')!;
    this.npcQuestEl = this.npcOverlay.querySelector('[data-npc-quest="true"]')!;
    this.npcResponseEl = this.npcOverlay.querySelector('[data-npc-response="true"]')!;
    this.npcOptionsEl = this.npcOverlay.querySelector('[data-npc-options="true"]')!;
    this.root.appendChild(this.npcOverlay);

    // Lore / Echo / City Inspection Modal
    this.loreOverlay = document.createElement('div');
    this.loreOverlay.className = 'eclipse-pause-overlay';
    this.loreOverlay.setAttribute('role', 'dialog');
    this.loreOverlay.setAttribute('aria-modal', 'true');
    this.loreOverlay.setAttribute('data-testid', 'lore-dialog');
    this.loreOverlay.hidden = true;
    this.loreOverlay.innerHTML = `
      <div class="eclipse-sanctum-card">
        <div class="eclipse-pause-kicker">REGISTRO DO REINO</div>
        <h2 class="eclipse-pause-title" data-lore-title="true"></h2>
        <div class="eclipse-sanctum-status" data-lore-status="true"></div>
        <p class="eclipse-sanctum-body" data-lore-body="true"></p>
        <div class="eclipse-pause-actions">
          <button type="button" class="eclipse-modal-btn primary" data-lore-close="true">
            Fechar [E / Esc]
          </button>
        </div>
      </div>
    `;
    this.loreTitleEl = this.loreOverlay.querySelector('[data-lore-title="true"]')!;
    this.loreStatusEl = this.loreOverlay.querySelector('[data-lore-status="true"]')!;
    this.loreBodyEl = this.loreOverlay.querySelector('[data-lore-body="true"]')!;
    this.loreOverlay.querySelector('[data-lore-close="true"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onCloseLoreDialog?.();
    });
    this.root.appendChild(this.loreOverlay);

    // Cinzavale Services Modal (Forja Real, Mercado, Taverna, Quadro de Avisos, Instrutor)
    this.cityServiceOverlay = document.createElement('div');
    this.cityServiceOverlay.className = 'eclipse-pause-overlay';
    this.cityServiceOverlay.setAttribute('role', 'dialog');
    this.cityServiceOverlay.setAttribute('aria-modal', 'true');
    this.cityServiceOverlay.setAttribute('data-testid', 'city-service-dialog');
    this.cityServiceOverlay.hidden = true;
    this.cityServiceOverlay.innerHTML = `
      <div class="eclipse-rpg-card">
        <div class="eclipse-pause-kicker" data-city-svc-kicker="true">CIDADE DE CINZAVALE</div>
        <h2 class="eclipse-pause-title" data-city-svc-title="true"></h2>
        <p class="eclipse-sanctum-body" data-city-svc-sub="true"></p>
        <div class="eclipse-city-svc-body" data-city-svc-body="true"></div>
        <div class="eclipse-npc-response" data-city-svc-feedback="true" hidden></div>
        <div class="eclipse-pause-actions">
          <button type="button" class="eclipse-modal-btn subtle" data-city-svc-close="true">
            Fechar [E / Esc]
          </button>
        </div>
      </div>
    `;
    this.cityServiceKickerEl = this.cityServiceOverlay.querySelector('[data-city-svc-kicker="true"]')!;
    this.cityServiceTitleEl = this.cityServiceOverlay.querySelector('[data-city-svc-title="true"]')!;
    this.cityServiceSubEl = this.cityServiceOverlay.querySelector('[data-city-svc-sub="true"]')!;
    this.cityServiceBodyEl = this.cityServiceOverlay.querySelector('[data-city-svc-body="true"]')!;
    this.cityServiceFeedbackEl = this.cityServiceOverlay.querySelector('[data-city-svc-feedback="true"]')!;
    this.cityServiceOverlay.querySelector('[data-city-svc-close="true"]')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      actions.onCloseCityModal?.();
    });
    this.root.appendChild(this.cityServiceOverlay);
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
    this.sanctumOverlay.hidden = !isPlaying || !snapshot.sanctumDialogOpen;
    this.inventoryOverlay.hidden = !isPlaying || !snapshot.inventoryOpen;
    this.npcOverlay.hidden = !isPlaying || !snapshot.npcDialogOpen;
    this.loreOverlay.hidden = !isPlaying || !snapshot.loreDialogOpen;
    this.cityServiceOverlay.hidden = !isPlaying || !snapshot.cityServiceModal;

    // Reset anti-spam click guard cleanly whenever leaving gameover screen
    if (!isGameOver) {
      this.outcomeActionPending = false;
      this.outcomeRetryBtn.disabled = false;
      this.outcomeTitleBtn.disabled = false;
    }

    // Gradual canvas desaturation & radial dark vignette during player death sequence
    const deathFade = isTitle ? 0 : clampNumber(snapshot.deathFadeAmount, 0, 1);
    this.mountContainer.style.setProperty('--death-fade', deathFade.toFixed(3));
    this.deathVignette.style.opacity = (deathFade * 0.92).toFixed(3);

    if (this.newCampaignBtn) {
      this.newCampaignBtn.hidden =
        snapshot.deathCount <= 0 &&
        !snapshot.vorgrathDefeatedInCampaign &&
        !snapshot.victoryCutsceneSeen;
    }
    this.replayVisionBtn.hidden = !snapshot.victoryCutsceneSeen;

    // Cinematic Letterbox bars
    const letterH = isPlaying ? `${(snapshot.letterboxAmount * 7.8).toFixed(2)}vh` : '0vh';
    this.letterboxTop.style.height = letterH;
    this.letterboxBottom.style.height = letterH;

    // Hide standard exploration HUD during cutscene or dialogs
    const anyModalOpen =
      snapshot.sanctumDialogOpen ||
      snapshot.inventoryOpen ||
      snapshot.npcDialogOpen ||
      snapshot.loreDialogOpen ||
      snapshot.cityServiceModal !== null;
    const showGameplayHud = isPlaying && !snapshot.isPlayingCutscene;
    this.hudTopLeft.hidden = !showGameplayHud;
    this.hudTopRight.hidden = !showGameplayHud;
    this.hudBottomLeft.hidden = !showGameplayHud;

    // Combat Yard 5-Step Training Banner
    this.trainingBannerEl.hidden =
      !showGameplayHud || !snapshot.trainingActive || anyModalOpen;
    if (!this.trainingBannerEl.hidden) {
      this.trainingTitleEl.textContent = snapshot.trainingTitle;
      this.trainingPromptEl.textContent = snapshot.trainingPrompt;
    }

    // [E] Interact Prompt & Victory/Milestone Banner Toast
    this.interactPromptEl.hidden =
      !showGameplayHud || !snapshot.sanctumPromptVisible || anyModalOpen;
    if (!this.interactPromptEl.hidden) {
      this.interactPromptEl.textContent = snapshot.sanctumPromptText;
      this.interactPromptEl.classList.toggle('ready', snapshot.vorgrathDefeatedInCampaign);
    }

    this.victoryToastEl.hidden = !showGameplayHud || !snapshot.victoryToastText;
    if (!this.victoryToastEl.hidden) {
      this.victoryToastEl.textContent = snapshot.victoryToastText;
    }

    // Sanctum Inspection Modal state
    if (!this.sanctumOverlay.hidden) {
      this.sanctumTitleEl.textContent = snapshot.sanctumTitle;
      this.sanctumStatusEl.textContent = snapshot.sanctumStatusLabel;
      this.sanctumBodyEl.textContent = snapshot.sanctumBody;
      this.sanctumSeal1El.classList.toggle('awakened', snapshot.vorgrathDefeatedInCampaign);
      const sealStateSpan = this.sanctumSeal1El.querySelector('span');
      if (sealStateSpan) {
        sealStateSpan.textContent = snapshot.vorgrathDefeatedInCampaign
          ? 'Despertado — Caído na Clareira'
          : 'Dormente — Guarda a Clareira';
      }
    }

    // Lore / Echo / City Landmark Modal
    if (!this.loreOverlay.hidden) {
      this.loreTitleEl.textContent = snapshot.loreDialogTitle;
      this.loreStatusEl.textContent = snapshot.loreDialogStatus;
      this.loreBodyEl.textContent = snapshot.loreDialogBody;
    }

    // Inventory & Arsenal Modal
    if (!this.inventoryOverlay.hidden) {
      const invSig = `${snapshot.equippedWeaponId}|${snapshot.equippedWeaponLevel}|${snapshot.armorTier}|${snapshot.healFlasks}/${snapshot.maxHealFlasks}|${snapshot.materials.iron}/${snapshot.materials.rootCore}/${snapshot.materials.runicShard}|${snapshot.unlockedWeaponCount}|${snapshot.ashCurrency}|${snapshot.discoveredSecretsCount}|${snapshot.inspectedEchoesCount}|${snapshot.questStage}|${snapshot.eclipsePhaseLabel}`;
      if (invSig !== this.lastInventorySignature) {
        this.lastInventorySignature = invSig;
        this.renderInventoryModal(snapshot);
      }
    } else {
      this.lastInventorySignature = '';
    }

    // NPC Dialogue Modal
    if (!this.npcOverlay.hidden && snapshot.npcDialogue) {
      const npcSig = `${snapshot.npcDialogue.spotLabel}|${snapshot.npcDialogue.questProgressText}|${snapshot.npcResponseText}|${snapshot.npcDialogue.options.length}`;
      if (npcSig !== this.lastNpcSignature) {
        this.lastNpcSignature = npcSig;
        this.renderNpcModal(snapshot);
      }
    } else {
      this.lastNpcSignature = '';
    }

    // Cinzavale City Services Modal
    if (!this.cityServiceOverlay.hidden && snapshot.cityServiceModal) {
      const svcSig = `${snapshot.cityServiceModal}|${snapshot.activeMarketStall}|${snapshot.ashCurrency}|${snapshot.equippedWeaponId}|${snapshot.equippedWeaponLevel}|${snapshot.armorTier}|${snapshot.healFlasks}/${snapshot.maxHealFlasks}|${snapshot.buffElixirs}|${snapshot.materials.iron}/${snapshot.materials.rootCore}/${snapshot.materials.runicShard}|${snapshot.ownedItems.length}|${snapshot.bountyAccepted}/${snapshot.bountyKills}/${snapshot.bountyCompleted}|${snapshot.rumorAccepted}/${snapshot.rumorCompleted}|${snapshot.trainingCompleted}/${snapshot.trainingSkipped}|${snapshot.cityServiceFeedback}`;
      if (svcSig !== this.lastCityServiceSignature) {
        this.lastCityServiceSignature = svcSig;
        this.renderCityServiceModal(snapshot);
      }
    } else {
      this.lastCityServiceSignature = '';
    }

    // God-of-War-inspired Post-Victory Biome/Soul Overlay
    const pCard = snapshot.pantheonCard;
    this.pantheonOverlay.hidden = !isPlaying || !pCard.visible;
    if (!this.pantheonOverlay.hidden) {
      this.pantheonOverlay.classList.toggle('veiled', pCard.isVeiled);
      this.pantheonOverlay.style.opacity = pCard.opacity.toFixed(3);
      this.pantheonKickerEl.textContent = pCard.kicker;
      this.pantheonNameEl.textContent = pCard.name;
      this.pantheonTitleEl.textContent = pCard.title;
      this.pantheonCaptionEl.textContent = pCard.caption;
    }

    // Post-Victory Narrative Revelation Subtitles & Skip Cutscene Button
    const revSub = snapshot.revelationSubtitle;
    this.revelationSubOverlay.hidden = !isPlaying || !revSub.visible;
    if (!this.revelationSubOverlay.hidden) {
      this.revelationSubOverlay.style.opacity = revSub.opacity.toFixed(3);
      this.revelationSpeakerEl.textContent = revSub.speaker;
      this.revelationTextEl.textContent = revSub.text;
    }
    this.skipCutsceneBtn.hidden =
      !isPlaying || !snapshot.isPlayingCutscene || !snapshot.canSkipPostVictoryCutscene || snapshot.endingReveal.visible;

    // Blackout Curtain & Monumental ECLIPSE Demo Ending Screen
    const blackoutOp = isPlaying ? clampNumber(snapshot.blackoutOpacity, 0, 1) : 0;
    this.blackoutCurtain.hidden = blackoutOp <= 0.005;
    if (!this.blackoutCurtain.hidden) {
      this.blackoutCurtain.style.opacity = blackoutOp.toFixed(3);
    }

    const endRev = snapshot.endingReveal;
    this.endingOverlay.hidden = !isPlaying || !endRev.visible;
    if (!this.endingOverlay.hidden) {
      this.endingVariantBadgeEl.textContent = endRev.variantTitle;
      this.endingVariantBadgeEl.style.opacity = endRev.demoTagOpacity.toFixed(3);
      this.endingNarr1El.textContent = endRev.narrative1;
      this.endingNarr2El.textContent = endRev.narrative2;

      this.endingEmblemEl.style.opacity = endRev.emblemOpacity.toFixed(3);
      this.endingTitleEl.style.opacity = endRev.titleOpacity.toFixed(3);
      this.endingTitleEl.style.transform = `translateY(${lerpNumber(12, 0, endRev.titleOpacity).toFixed(1)}px)`;
      this.endingDemoTagEl.style.opacity = endRev.demoTagOpacity.toFixed(3);
      this.endingDemoTagEl.style.transform = `translateY(${lerpNumber(10, 0, endRev.demoTagOpacity).toFixed(1)}px)`;
      this.endingNarr1El.style.opacity = endRev.narrative1Opacity.toFixed(3);
      this.endingNarr1El.style.transform = `translateY(${lerpNumber(10, 0, endRev.narrative1Opacity).toFixed(1)}px)`;
      this.endingNarr2El.style.opacity = endRev.narrative2Opacity.toFixed(3);
      this.endingNarr2El.style.transform = `translateY(${lerpNumber(10, 0, endRev.narrative2Opacity).toFixed(1)}px)`;
      this.endingJourneyEl.style.opacity = endRev.journeyLineOpacity.toFixed(3);
      this.endingJourneyEl.style.transform = `translateY(${lerpNumber(12, 0, endRev.journeyLineOpacity).toFixed(1)}px)`;
      this.endingThankYouEl.style.opacity = endRev.thankYouOpacity.toFixed(3);
      this.endingThankYouEl.style.transform = `scale(${lerpNumber(0.94, 1.0, endRev.thankYouOpacity).toFixed(3)})`;
      this.endingActionsEl.style.opacity = endRev.actionsOpacity.toFixed(3);
      this.endingActionsEl.style.pointerEvents = endRev.actionsOpacity > 0.45 ? 'auto' : 'none';
    }

    // Borderlands-2-inspired 3-Moment Diagonal Title Card driven by titleCardProgress
    this.bossTitleCard.hidden = !isPlaying || !snapshot.titleCardVisible;
    if (isPlaying && snapshot.titleCardVisible) {
      const p = clampNumber(snapshot.titleCardProgress, 0, 1);
      let tx = 0;
      let ty = 0;
      let scale = 1;
      let opacity = 1;

      if (p < 0.14) {
        // Moment 1: Fast diagonal slam-in from bottom-right offscreen ("VORGRATH")
        const t = smoothstep(0, 0.14, p);
        tx = lerpNumber(95, 0, t);
        ty = lerpNumber(36, 0, t);
        scale = lerpNumber(1.12, 1.0, t);
        opacity = clampNumber(t * 2.4, 0, 1);
      } else if (p < 0.24) {
        const decay = 1 - (p - 0.14) / 0.1;
        tx = Math.sin(p * 190) * 6 * decay;
        ty = Math.cos(p * 230) * 4 * decay;
        scale = 1 + 0.024 * decay;
      } else if (p > 0.84) {
        // Gradual crisp fade-out
        const exitT = smoothstep(0.84, 1.0, p);
        tx = lerpNumber(0, -24, exitT);
        ty = lerpNumber(0, -10, exitT);
        scale = lerpNumber(1.0, 0.94, exitT);
        opacity = 1 - exitT;
      }

      this.bossTitlePlaque.style.transform = `translate(${tx.toFixed(1)}%, ${ty.toFixed(1)}%) scale(${scale.toFixed(3)})`;
      this.bossTitlePlaque.style.opacity = opacity.toFixed(3);

      // Moment 2: Title ("O DEUS ENRAIZADO")
      const subT = smoothstep(0.22, 0.36, p);
      this.bossTitleSub.style.opacity = subT.toFixed(3);
      this.bossTitleSub.style.transform = `translateX(${lerpNumber(-16, 0, subT).toFixed(1)}px)`;

      // Moment 3: Epithet ("O INVENCÍVEL") heavy stamp-in
      const epT = smoothstep(0.46, 0.60, p);
      this.bossTitleEpithet.style.opacity = epT.toFixed(3);
      this.bossTitleEpithet.style.transform = `scale(${lerpNumber(1.22, 1.0, epT).toFixed(3)}) translateX(${lerpNumber(18, 0, epT).toFixed(1)}px)`;
    }

    // Player Vitals (clamped & updated immediately with numeric readouts)
    const hpVal = Math.round(clampNumber(snapshot.playerHp, 0, snapshot.playerMaxHp));
    const maxHpVal = Math.max(1, Math.round(snapshot.playerMaxHp));
    const stamVal = Math.round(clampNumber(snapshot.playerStamina, 0, snapshot.playerMaxStamina));
    const maxStamVal = Math.max(1, Math.round(snapshot.playerMaxStamina));
    const hpPct = clampNumber((snapshot.playerHp / maxHpVal) * 100, 0, 100);
    const stamPct = clampNumber((snapshot.playerStamina / maxStamVal) * 100, 0, 100);

    this.playerHpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.playerHpGhost.style.width = `${hpPct.toFixed(1)}%`;
    this.playerHpNumEl.textContent = `${hpVal} / ${maxHpVal}`;

    this.playerStaminaFill.style.width = `${stamPct.toFixed(1)}%`;
    this.playerStaminaGhost.style.width = `${stamPct.toFixed(1)}%`;
    this.playerStaminaNumEl.textContent = `${stamVal} / ${maxStamVal}`;
    this.playerStaminaTrack.classList.toggle(
      'low',
      snapshot.playerStamina < GAME_CONFIG.player.dodgeStaminaCost,
    );

    // Persistent Death Counter, Cinzas (Ash), Heal Flasks, Eclipse Phase, Weapon & Special Skill HUD
    this.deathCounterEl.textContent = `☠ MORTES: ${Math.max(0, Math.floor(snapshot.deathCount))}`;
    this.ashCounterEl.textContent =
      snapshot.droppedAshAmount > 0
        ? `◆ CINZAS: ${snapshot.ashCurrency} (${snapshot.droppedAshAmount} caídas)`
        : `◆ CINZAS: ${snapshot.ashCurrency}`;
    this.flaskCounterBtn.textContent =
      snapshot.buffElixirs > 0
        ? `✦ FRASCOS: ${snapshot.healFlasks}/${snapshot.maxHealFlasks} (+${snapshot.buffElixirs}E) [H]`
        : `✦ FRASCOS: ${snapshot.healFlasks}/${snapshot.maxHealFlasks} [H]`;
    this.flaskCounterBtn.classList.toggle('empty', snapshot.healFlasks <= 0 && snapshot.buffElixirs <= 0);
    this.eclipseBadgeEl.textContent = snapshot.isTotalEclipse
      ? `● ${snapshot.eclipsePhaseLabel}`
      : `◐ ${snapshot.eclipsePhaseLabel}`;
    this.eclipseBadgeEl.classList.toggle('total', snapshot.isTotalEclipse);

    this.weaponSlotIconEl.innerHTML = snapshot.equippedWeaponIconSvg;
    const lvTag = snapshot.equippedWeaponLevel > 0 ? ` +${snapshot.equippedWeaponLevel}` : '';
    const armorTag = snapshot.armorTier > 0 ? ` · Arm. ${'I'.repeat(snapshot.armorTier)}` : '';
    this.weaponSlotNameEl.textContent = `${snapshot.equippedWeaponName}${lvTag}`;
    if (snapshot.hasSpecialSkill) {
      if (snapshot.specialCooldown > 0.05) {
        this.weaponSlotSubEl.textContent = `[V] ${snapshot.specialSkillName}: ${snapshot.specialCooldown.toFixed(1)}s${armorTag}`;
        this.weaponSlotSubEl.classList.remove('ready');
      } else {
        this.weaponSlotSubEl.textContent = `[V] ${snapshot.specialSkillName}: PRONTO${armorTag}`;
        this.weaponSlotSubEl.classList.add('ready');
      }
    } else {
      this.weaponSlotSubEl.textContent = `${snapshot.equippedWeaponRarity}${armorTag} · [1/2/X] Trocar`;
      this.weaponSlotSubEl.classList.remove('ready');
    }

    // Eclipse Specter Mini Boss Bar
    this.specterBarContainer.hidden = !showGameplayHud || !snapshot.eclipseSpecterActive;
    if (!this.specterBarContainer.hidden) {
      const spPct = clampNumber((snapshot.eclipseSpecterHp / Math.max(1, snapshot.eclipseSpecterMaxHp)) * 100, 0, 100);
      this.specterHpFill.style.width = `${spPct.toFixed(1)}%`;
      this.specterHpNumEl.textContent = `${Math.round(snapshot.eclipseSpecterHp)} / ${snapshot.eclipseSpecterMaxHp}`;
    }

    // Boss Health Bar & Phase
    this.bossBarContainer.hidden = !isPlaying || !snapshot.bossHudVisible;
    if (snapshot.bossHudVisible) {
      const bossPct = clampNumber((snapshot.bossHp / Math.max(1, snapshot.bossMaxHp)) * 100, 0, 100);
      this.bossNameEl.textContent = snapshot.bossFullName;
      this.bossHpFill.style.width = `${bossPct.toFixed(1)}%`;
      this.bossHpGhost.style.width = `${bossPct.toFixed(1)}%`;
      this.bossHpNumEl.textContent = `${Math.round(snapshot.bossHp)} / ${snapshot.bossMaxHp}`;
      this.bossPhaseEl.textContent = snapshot.bossPhaseLabel;
    }

    // Readouts & Button Labels
    this.regionNameEl.textContent = snapshot.currentRegionName;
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
        this.outcomeSubEl.textContent = `As raízes profanas silenciaram. O caminho ao ${GAME_CONFIG.landmark.name} está livre.`;
      } else {
        this.outcomeKickerEl.textContent = 'O REINO RECLAMA SEUS MORTOS';
        this.outcomeTitleEl.textContent = 'VOCÊ SUCUMBIU';
        this.outcomeSubEl.textContent =
          'As raízes antigas reclamaram seu corpo na clareira. Metade das suas cinzas permaneceu como Eco para recuperação.';
      }
      this.outcomeDeathsEl.textContent = `☠ MORTES NA CAMPANHA: ${Math.max(0, Math.floor(snapshot.deathCount))}`;
    }
  }

  private renderInventoryModal(snapshot: HudSnapshot): void {
    const questText =
      snapshot.questStage === 'completed'
        ? 'Concluída'
        : snapshot.questStage === 'active'
          ? 'Em curso'
          : 'Não iniciada';

    this.invStatsGridEl.innerHTML = `
      <div class="eclipse-rpg-stat-box"><span>Cinzas</span><strong>${snapshot.ashCurrency}</strong></div>
      <div class="eclipse-rpg-stat-box"><span>Frascos / Elixires</span><strong>${snapshot.healFlasks}/${snapshot.maxHealFlasks} (+${snapshot.buffElixirs})</strong></div>
      <div class="eclipse-rpg-stat-box"><span>Armadura</span><strong>Grau ${snapshot.armorTier > 0 ? 'I'.repeat(snapshot.armorTier) : '0'}</strong></div>
      <div class="eclipse-rpg-stat-box"><span>Materiais</span><strong>Fe ${snapshot.materials.iron} · Rz ${snapshot.materials.rootCore} · Rn ${snapshot.materials.runicShard}</strong></div>
      <div class="eclipse-rpg-stat-box"><span>Segredos</span><strong>${snapshot.discoveredSecretsCount} / ${snapshot.totalSecretsCount}</strong></div>
      <div class="eclipse-rpg-stat-box"><span>Vigília (NPC)</span><strong>${questText}</strong></div>
    `;

    this.invWeaponListEl.innerHTML = '';
    for (const w of snapshot.weaponsCatalog) {
      const card = document.createElement('div');
      card.className = `eclipse-weapon-card${w.equipped ? ' equipped' : ''}${!w.unlocked ? ' locked' : ''}`;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'eclipse-weapon-card-icon';
      iconWrap.innerHTML = w.iconSvg;

      const body = document.createElement('div');
      const head = document.createElement('div');
      head.className = 'eclipse-weapon-card-head';
      const nameEl = document.createElement('span');
      nameEl.className = 'eclipse-weapon-card-name';
      const wLv = w.equipped && snapshot.equippedWeaponLevel > 0 ? ` +${snapshot.equippedWeaponLevel}` : '';
      nameEl.textContent = `${w.name}${wLv}`;
      const rarEl = document.createElement('span');
      rarEl.className = 'eclipse-weapon-card-rarity';
      rarEl.textContent = w.rarity;
      head.append(nameEl, rarEl);

      const descEl = document.createElement('div');
      descEl.className = 'eclipse-weapon-card-desc';
      descEl.textContent = w.unlocked ? w.description : `${w.description} (Derrote Vorgrath para conquistar)`;

      const statsEl = document.createElement('div');
      statsEl.className = 'eclipse-weapon-card-stats';
      statsEl.textContent = w.hasSpecialSkill
        ? `Leve ${w.lightDamage} · Pesado ${w.heavyDamage} · [V] ${w.specialSkillName} (${w.specialSkillDesc})`
        : `Leve ${w.lightDamage} · Pesado ${w.heavyDamage} · Cadência ágil`;

      body.append(head, descEl, statsEl);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eclipse-weapon-equip-btn';
      btn.setAttribute('data-equip-weapon', w.id);
      if (!w.unlocked) {
        btn.disabled = true;
        btn.textContent = 'Bloqueada';
      } else if (w.equipped) {
        btn.disabled = true;
        btn.textContent = 'Equipada';
      } else {
        btn.textContent = 'Equipar';
        btn.addEventListener('click', () => {
          btn.blur();
          this.actions.onEquipWeapon?.(w.id);
        });
      }

      card.append(iconWrap, body, btn);
      this.invWeaponListEl.appendChild(card);
    }
  }

  private renderNpcModal(snapshot: HudSnapshot): void {
    const d = snapshot.npcDialogue;
    if (!d) return;
    this.npcSpotEl.textContent = `${d.spotLabel} · ${d.questTitle}`;
    this.npcGreetingEl.textContent = d.greeting;
    this.npcMemoryEl.textContent = d.memoryLine;
    this.npcQuestEl.textContent = `${d.questTitle}: ${d.questProgressText}`;

    if (snapshot.npcResponseText) {
      this.npcResponseEl.hidden = false;
      this.npcResponseEl.textContent = snapshot.npcResponseText;
    } else {
      this.npcResponseEl.hidden = true;
      this.npcResponseEl.textContent = '';
    }

    this.npcOptionsEl.innerHTML = '';
    for (const opt of d.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `eclipse-modal-btn${opt.action === 'claim_quest' || opt.action === 'accept_quest' ? ' primary' : opt.action === 'close' ? ' subtle' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        btn.blur();
        if (opt.action === 'close') {
          this.actions.onCloseNpcDialog?.();
        } else {
          this.actions.onChooseNpcOption?.(opt.id);
        }
      });
      this.npcOptionsEl.appendChild(btn);
    }
  }

  private renderCityServiceModal(snapshot: HudSnapshot): void {
    const kind = snapshot.cityServiceModal;
    if (!kind) return;

    if (snapshot.cityServiceFeedback) {
      this.cityServiceFeedbackEl.hidden = false;
      this.cityServiceFeedbackEl.textContent = snapshot.cityServiceFeedback;
    } else {
      this.cityServiceFeedbackEl.hidden = true;
      this.cityServiceFeedbackEl.textContent = '';
    }

    this.cityServiceBodyEl.innerHTML = '';

    if (kind === 'forge') {
      this.cityServiceKickerEl.textContent = 'DISTRITO DA FORJA · FERREIRO THORIN';
      this.cityServiceTitleEl.textContent = 'FORJA REAL DE CINZAVALE';
      this.cityServiceSubEl.textContent =
        `Cinzas: ${snapshot.ashCurrency} · Ferro Negro: ${snapshot.materials.iron} · Núcleos de Raiz: ${snapshot.materials.rootCore} · Estilhaços: ${snapshot.materials.runicShard}`;

      const q = snapshot.forgeQuote;
      const weaponRow = document.createElement('div');
      weaponRow.className = 'eclipse-svc-row';
      weaponRow.innerHTML = `
        <div>
          <strong>Temperar ${snapshot.equippedWeaponName} (+${q.currentLevel} → +${q.nextLevel})</strong>
          <div>${q.currentLevel >= 5 ? 'Grau máximo atingido (+60% dano base).' : `Aumenta dano em +12%. Custo: ${q.ashCost} Cinzas + ${q.ironCost} Ferro Negro.`}</div>
        </div>
      `;
      const upgWeaponBtn = document.createElement('button');
      upgWeaponBtn.type = 'button';
      upgWeaponBtn.className = 'eclipse-modal-btn primary';
      upgWeaponBtn.textContent = q.currentLevel >= 5 ? 'Máximo (+5)' : `Forjar +${q.nextLevel}`;
      upgWeaponBtn.disabled = !q.canUpgrade;
      upgWeaponBtn.addEventListener('click', () => {
        upgWeaponBtn.blur();
        this.actions.onForgeUpgradeWeapon?.();
      });
      weaponRow.appendChild(upgWeaponBtn);

      const nextArmorAsh = 60 + snapshot.armorTier * 55;
      const armorRow = document.createElement('div');
      armorRow.className = 'eclipse-svc-row';
      armorRow.innerHTML = `
        <div>
          <strong>Reforçar Armadura (Grau ${snapshot.armorTier} → ${Math.min(3, snapshot.armorTier + 1)})</strong>
          <div>${snapshot.armorTier >= 3 ? 'Mitigação máxima atingida (-24% dano recebido).' : `Reduz dano recebido em +8%. Custo: ${nextArmorAsh} Cinzas + 1 Estilhaço Rúnico.`}</div>
        </div>
      `;
      const upgArmorBtn = document.createElement('button');
      upgArmorBtn.type = 'button';
      upgArmorBtn.className = 'eclipse-modal-btn';
      upgArmorBtn.textContent = snapshot.armorTier >= 3 ? 'Grau III Máx.' : `Reforçar Grau ${snapshot.armorTier + 1}`;
      upgArmorBtn.disabled =
        snapshot.armorTier >= 3 ||
        snapshot.ashCurrency < nextArmorAsh ||
        snapshot.materials.runicShard < 1;
      upgArmorBtn.addEventListener('click', () => {
        upgArmorBtn.blur();
        this.actions.onForgeUpgradeArmor?.();
      });
      armorRow.appendChild(upgArmorBtn);

      const tonicRow = document.createElement('div');
      tonicRow.className = 'eclipse-svc-row';
      tonicRow.innerHTML = `
        <div>
          <strong>Destilar Tônico de Brasa</strong>
          <div>+10 Vida Máxima permanente e preenche todos os Frascos. Custo: 30 Cinzas + 1 Núcleo de Raiz.</div>
        </div>
      `;
      const tonicBtn = document.createElement('button');
      tonicBtn.type = 'button';
      tonicBtn.className = 'eclipse-modal-btn';
      tonicBtn.textContent = 'Destilar Tônico';
      tonicBtn.disabled = snapshot.ashCurrency < 30 || snapshot.materials.rootCore < 1;
      tonicBtn.addEventListener('click', () => {
        tonicBtn.blur();
        this.actions.onForgeCraftTonic?.();
      });
      tonicRow.appendChild(tonicBtn);

      this.cityServiceBodyEl.append(weaponRow, armorRow, tonicRow);
      return;
    }

    if (kind === 'market') {
      this.cityServiceKickerEl.textContent = 'MERCADO CENTRAL DE CINZAVALE';
      this.cityServiceTitleEl.textContent = getStallLabel(snapshot.activeMarketStall);
      this.cityServiceSubEl.textContent = `Saldo: ${snapshot.ashCurrency} Cinzas · Frascos: ${snapshot.healFlasks}/${snapshot.maxHealFlasks} · Elixires: ${snapshot.buffElixirs}`;

      const tabs = document.createElement('div');
      tabs.className = 'eclipse-svc-tabs';
      const stalls: MarketStallId[] = ['armeiro', 'armaduras', 'alquimista', 'materiais', 'reliquias'];
      for (const s of stalls) {
        const tabBtn = document.createElement('button');
        tabBtn.type = 'button';
        tabBtn.className = `eclipse-svc-tab${s === snapshot.activeMarketStall ? ' active' : ''}`;
        tabBtn.textContent = getStallLabel(s);
        tabBtn.addEventListener('click', () => {
          tabBtn.blur();
          this.actions.onSelectMarketStall?.(s);
        });
        tabs.appendChild(tabBtn);
      }
      this.cityServiceBodyEl.appendChild(tabs);

      const items = MARKET_CATALOG.filter((i) => i.stall === snapshot.activeMarketStall);
      for (const item of items) {
        const ownedUnique = item.unique && snapshot.ownedItems.includes(item.id);
        const row = document.createElement('div');
        row.className = 'eclipse-svc-row';
        row.innerHTML = `
          <div>
            <strong>${item.name}</strong>
            <div>${item.description}</div>
          </div>
        `;
        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = 'eclipse-modal-btn primary';
        buyBtn.textContent = ownedUnique ? 'Adquirido' : `Comprar (${item.cost})`;
        buyBtn.disabled = ownedUnique || snapshot.ashCurrency < item.cost;
        buyBtn.addEventListener('click', () => {
          buyBtn.blur();
          this.actions.onBuyMarketItem?.(item.id);
        });
        row.appendChild(buyBtn);
        this.cityServiceBodyEl.appendChild(row);
      }
      return;
    }

    if (kind === 'tavern') {
      this.cityServiceKickerEl.textContent = 'BAIRRO SUL · HOSPEDARIA';
      this.cityServiceTitleEl.textContent = 'TAVERNA O CORVO CINZENTO';
      this.cityServiceSubEl.textContent =
        'O fogo da lareira ainda resiste ao frio do norte. Repouse para restaurar sua vitalidade e seus frascos de combate.';

      const restRow = document.createElement('div');
      restRow.className = 'eclipse-svc-row';
      restRow.innerHTML = `
        <div>
          <strong>Repousar diante da Lareira</strong>
          <div>Restaura 100% da Vida, Estamina e reabastece seus ${snapshot.maxHealFlasks} Frascos de Brasa.</div>
        </div>
      `;
      const restBtn = document.createElement('button');
      restBtn.type = 'button';
      restBtn.className = 'eclipse-modal-btn primary';
      restBtn.textContent = 'Descansar Agora';
      restBtn.addEventListener('click', () => {
        restBtn.blur();
        this.actions.onTavernRest?.();
      });
      restRow.appendChild(restBtn);

      const rumorRow = document.createElement('div');
      rumorRow.className = 'eclipse-svc-row';
      rumorRow.innerHTML = `
        <div>
          <strong>Ouvir Rumores do Taberneiro</strong>
          <div>${snapshot.rumorCompleted ? 'Rumor concluído (+45 Cinzas recebidas!).' : snapshot.rumorAccepted ? 'Em curso: investigue o beco escondido da cidade ou as notas do Caminho do Norte.' : 'Dizem que há uma arca selada num beco a sudeste e diários perdidos na estrada ao norte.'}</div>
        </div>
      `;
      const rumorBtn = document.createElement('button');
      rumorBtn.type = 'button';
      rumorBtn.className = 'eclipse-modal-btn';
      rumorBtn.textContent = snapshot.rumorCompleted
        ? 'Concluído'
        : snapshot.rumorAccepted
          ? 'Em Curso'
          : 'Aceitar Pista';
      rumorBtn.disabled = snapshot.rumorCompleted;
      rumorBtn.addEventListener('click', () => {
        rumorBtn.blur();
        this.actions.onTavernAcceptRumor?.();
      });
      rumorRow.appendChild(rumorBtn);

      this.cityServiceBodyEl.append(restRow, rumorRow);
      return;
    }

    if (kind === 'notice_board') {
      this.cityServiceKickerEl.textContent = 'PRAÇA CENTRAL DE CINZAVALE';
      this.cityServiceTitleEl.textContent = 'QUADRO DE AVISOS & CONTRATOS';
      this.cityServiceSubEl.textContent =
        'Editais da Guarda de Cinzavale e recompensas por ameaças avistadas além do fosso.';

      for (const c of NOTICE_BOARD_CONTRACTS) {
        const row = document.createElement('div');
        row.className = 'eclipse-svc-row';
        row.innerHTML = `
          <div>
            <strong>${c.title}</strong>
            <div>${c.body}</div>
            <div class="eclipse-svc-reward">${c.rewardText}</div>
          </div>
        `;
        if (c.isSideQuest === 'bounty') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'eclipse-modal-btn primary';
          if (snapshot.bountyCompleted) {
            btn.textContent = 'Recompensa Coletada';
            btn.disabled = true;
          } else if (snapshot.bountyAccepted && snapshot.bountyKills >= 1) {
            btn.textContent = 'Resgatar (+95 Cinzas)';
            btn.addEventListener('click', () => {
              btn.blur();
              this.actions.onNoticeClaimBounty?.();
            });
          } else if (snapshot.bountyAccepted) {
            btn.textContent = `Em Curso (${snapshot.bountyKills}/1)`;
            btn.disabled = true;
          } else {
            btn.textContent = 'Aceitar Contrato';
            btn.addEventListener('click', () => {
              btn.blur();
              this.actions.onNoticeAcceptBounty?.();
            });
          }
          row.appendChild(btn);
        }
        this.cityServiceBodyEl.appendChild(row);
      }
      return;
    }

    if (kind === 'instructor') {
      this.cityServiceKickerEl.textContent = 'QUARTEL & PÁTIO DE TREINO';
      this.cityServiceTitleEl.textContent = 'CAPITÃO VAELEN — INSTRUTOR';
      this.cityServiceSubEl.textContent =
        'Treine deslocamento, combo leve, golpe pesado, escudo e esquiva nos bonecos antes de atravessar a Ponte Levadiça.';

      const row = document.createElement('div');
      row.className = 'eclipse-svc-row';
      row.innerHTML = `
        <div>
          <strong>Treinamento Prático em 5 Passos</strong>
          <div>${snapshot.trainingCompleted ? 'Você já completou o treino da guarda (+60 Cinzas).' : snapshot.trainingSkipped ? 'Treino pulado no momento. Deseja reabrir os passos?' : `Progresso atual: Passo ${Math.min(5, snapshot.trainingStep + 1)}/5.`}</div>
        </div>
      `;
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'eclipse-modal-btn primary';
      startBtn.textContent = snapshot.trainingCompleted ? 'Refazer Treino' : 'Iniciar / Retomar Treino';
      startBtn.addEventListener('click', () => {
        startBtn.blur();
        this.actions.onStartTraining?.();
      });
      row.appendChild(startBtn);

      if (!snapshot.trainingCompleted && !snapshot.trainingSkipped) {
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'eclipse-modal-btn subtle';
        skipBtn.textContent = 'Pular Treino';
        skipBtn.addEventListener('click', () => {
          skipBtn.blur();
          this.actions.onSkipTraining?.();
        });
        row.appendChild(skipBtn);
      }

      this.cityServiceBodyEl.appendChild(row);
    }
  }
}

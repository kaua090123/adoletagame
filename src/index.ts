import { EclipseEngine } from './game/engine/EclipseEngine';
import { GameShell } from './ui/GameShell';

function bootstrap(): void {
  const root = document.getElementById('root');
  if (!root) {
    throw new Error('Elemento raiz #root não encontrado.');
  }

  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';

  let engine: EclipseEngine | null = null;

  const shell = new GameShell(root, {
    onStart: () => engine?.startGame(),
    onResume: () => engine?.resumeGame(),
    onPause: () => engine?.togglePause(),
    onReturnToTitle: () => engine?.returnToTitle(),
    onResetPosition: () => engine?.resetPlayerPosition(),
    onResetCamera: () => engine?.resetCamera(),
    onSensitivityChange: (value) => engine?.setSensitivity(value),
    onRequestPointerLock: () => engine?.requestPointerLock(),
    onToggleMute: () => engine?.toggleMute(),
    onResetCampaign: () => engine?.resetCampaign(),
    onCloseSanctumDialog: () => engine?.closeSanctumDialog(),
    onReplayVictoryCutscene: () => engine?.replayVictoryCutscene(),
    onContinueExploring: () => engine?.continueExploring(),
    onToggleInventory: () => engine?.toggleInventory(),
    onEquipWeapon: (weaponId) => engine?.equipWeapon(weaponId),
    onCloseNpcDialog: () => engine?.closeNpcDialog(),
    onChooseNpcOption: (optionId) => engine?.chooseWandererOption(optionId),
    onCloseLoreDialog: () => engine?.closeLoreDialog(),
    onSkipPostVictoryCutscene: () => engine?.skipPostVictoryCutscene(),
    onUseHealFlask: () => engine?.useHealFlask(),
    onCloseCityModal: () => engine?.closeCityModal(),
    onSelectMarketStall: (stall) => engine?.selectMarketStall(stall),
    onBuyMarketItem: (itemId) => engine?.buyMarketItem(itemId),
    onForgeUpgradeWeapon: () => engine?.upgradeEquippedWeaponForge(),
    onForgeUpgradeArmor: () => engine?.upgradeArmorForge(),
    onForgeCraftTonic: () => engine?.craftTonicForge(),
    onTavernRest: () => engine?.restAtTavern(),
    onTavernAcceptRumor: () => engine?.acceptTavernRumor(),
    onNoticeAcceptBounty: () => engine?.acceptNoticeBounty(),
    onNoticeClaimBounty: () => engine?.claimNoticeBounty(),
    onStartTraining: () => engine?.startCombatTraining(),
    onSkipTraining: () => engine?.skipCombatTraining(),
  });

  try {
    engine = new EclipseEngine({
      mountElement: shell.mountContainer,
      autostart,
      onHudUpdate: (snapshot) => shell.update(snapshot),
      onError: (msg) => shell.showError(msg),
    });
    shell.hideLoading();
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erro inesperado ao iniciar o motor 3D.';
    shell.showError(message);
  }

  window.addEventListener(
    'beforeunload',
    () => {
      engine?.dispose();
      engine = null;
    },
    { once: true },
  );
}

document.addEventListener('DOMContentLoaded', bootstrap);

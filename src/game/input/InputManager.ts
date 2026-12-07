import type { MoveInputAxes } from '../math';

export class InputState {
  private readonly heldKeys = new Set<string>();
  private readonly justPressedKeys = new Set<string>();
  private dragging = false;
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private wheelDeltaY = 0;

  get isDragging(): boolean {
    return this.dragging;
  }

  setKey(code: string, pressed: boolean): void {
    if (pressed) {
      if (!this.heldKeys.has(code)) {
        this.justPressedKeys.add(code);
      }
      this.heldKeys.add(code);
    } else {
      this.heldKeys.delete(code);
    }
  }

  isKeyHeld(code: string): boolean {
    return this.heldKeys.has(code);
  }

  consumeJustPressed(code: string): boolean {
    if (this.justPressedKeys.has(code)) {
      this.justPressedKeys.delete(code);
      return true;
    }
    return false;
  }

  clearJustPressed(): void {
    this.justPressedKeys.clear();
  }

  setDragging(dragging: boolean): void {
    this.dragging = dragging;
  }

  addLookDelta(dx: number, dy: number): void {
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  }

  consumeLookDelta(): { dx: number; dy: number } {
    const dx = this.lookDeltaX;
    const dy = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return { dx, dy };
  }

  addWheelDelta(dy: number): void {
    this.wheelDeltaY += dy;
  }

  consumeWheelDelta(): number {
    const dy = this.wheelDeltaY;
    this.wheelDeltaY = 0;
    return dy;
  }

  getMoveAxes(): MoveInputAxes {
    const forward =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    const right =
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0);
    return { forward, right };
  }

  isBlockingHeld(): boolean {
    return this.heldKeys.has('KeyF');
  }

  releaseAll(): void {
    this.heldKeys.clear();
    this.justPressedKeys.clear();
    this.dragging = false;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.wheelDeltaY = 0;
  }
}

export interface InputCallbacks {
  onPointerLockChange?: (locked: boolean) => void;
  onStartFromTitle?: () => void;
  onTogglePause?: () => void;
  onResetPlayer?: () => void;
  onResetCamera?: () => void;
  onDodge?: () => void;
  onJump?: () => void;
  onLightAttack?: () => void;
  onHeavyAttack?: () => void;
  onSpecialSkill?: () => void;
  onInteract?: () => void;
  onUseHealFlask?: () => void;
  onToggleInventory?: () => void;
  onSelectWeapon?: (slot: 1 | 2) => void;
  onSwapWeapon?: () => void;
  onSkipCutscene?: () => void;
  onToggleMute?: () => void;
  onUserGesture?: () => void;
}

export class InputManager {
  readonly state = new InputState();
  private readonly element: HTMLElement;
  private readonly callbacks: InputCallbacks;
  private disposed = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private dragTravel = 0;
  private activeMode: 'title' | 'playing' | 'paused' | 'gameover' = 'title';
  private cutsceneLocked = false;

  constructor(element: HTMLElement, callbacks: InputCallbacks) {
    this.element = element;
    this.callbacks = callbacks;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);

    this.element.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.element.addEventListener('wheel', this.handleWheel, { passive: false });
    this.element.addEventListener('contextmenu', this.handleContextMenu);
  }

  setMode(mode: 'title' | 'playing' | 'paused' | 'gameover'): void {
    this.activeMode = mode;
    if (mode !== 'playing') {
      this.state.releaseAll();
      this.exitPointerLock();
    }
  }

  setCutsceneLocked(locked: boolean): void {
    if (this.cutsceneLocked === locked) return;
    this.cutsceneLocked = locked;
    this.state.releaseAll();
    if (locked) {
      this.exitPointerLock();
    }
  }

  requestPointerLock(): void {
    if (this.disposed || this.activeMode !== 'playing' || this.cutsceneLocked) return;
    try {
      const req = this.element.requestPointerLock?.();
      if (req && typeof (req as Promise<void>).catch === 'function') {
        (req as Promise<void>).catch(() => {
          // Pointer lock may be blocked in headless or embedded contexts; drag-orbit remains active.
        });
      }
    } catch {
      // Fallback to click-and-drag camera orbit seamlessly.
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.element) {
      document.exitPointerLock?.();
    }
  }

  isPointerLocked(): boolean {
    return document.pointerLockElement === this.element;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed) return;
    this.callbacks.onUserGesture?.();

    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    if (event.code === 'KeyM' && !event.repeat) {
      this.callbacks.onToggleMute?.();
      return;
    }

    if (this.activeMode === 'title') {
      if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        this.callbacks.onStartFromTitle?.();
      }
      return;
    }

    if (this.activeMode === 'gameover') {
      if (event.code === 'Enter' && !event.repeat) {
        event.preventDefault();
        this.callbacks.onStartFromTitle?.();
      }
      return;
    }

    if (event.code === 'Escape') {
      if (this.isPointerLocked()) {
        this.exitPointerLock();
      } else {
        this.callbacks.onTogglePause?.();
      }
      return;
    }

    if (event.code === 'KeyP' && !event.repeat) {
      event.preventDefault();
      this.callbacks.onTogglePause?.();
      return;
    }

    if (this.activeMode === 'playing' && this.cutsceneLocked) {
      if ((event.code === 'Space' || event.code === 'Enter') && !event.repeat) {
        event.preventDefault();
        this.callbacks.onSkipCutscene?.();
      }
      return;
    }

    if (this.activeMode !== 'playing' || this.cutsceneLocked) return;

    if (event.code === 'KeyR' && !event.repeat) {
      this.callbacks.onResetPlayer?.();
      return;
    }

    if (event.code === 'KeyC' && !event.repeat) {
      this.callbacks.onResetCamera?.();
      return;
    }

    if (event.code === 'KeyQ' && !event.repeat) {
      event.preventDefault();
      this.callbacks.onDodge?.();
      return;
    }

    if (event.code === 'Space' && !event.repeat) {
      event.preventDefault();
      this.callbacks.onJump?.();
      return;
    }

    if (event.code === 'KeyJ' && !event.repeat) {
      this.callbacks.onLightAttack?.();
      return;
    }

    if (event.code === 'KeyK' && !event.repeat) {
      this.callbacks.onHeavyAttack?.();
      return;
    }

    if (event.code === 'KeyV' && !event.repeat) {
      this.callbacks.onSpecialSkill?.();
      return;
    }

    if ((event.code === 'KeyI' || event.code === 'Tab') && !event.repeat) {
      event.preventDefault();
      this.callbacks.onToggleInventory?.();
      return;
    }

    if (event.code === 'Digit1' && !event.repeat) {
      this.callbacks.onSelectWeapon?.(1);
      return;
    }

    if (event.code === 'Digit2' && !event.repeat) {
      this.callbacks.onSelectWeapon?.(2);
      return;
    }

    if (event.code === 'KeyX' && !event.repeat) {
      this.callbacks.onSwapWeapon?.();
      return;
    }

    if (event.code === 'KeyE' && !event.repeat) {
      this.callbacks.onInteract?.();
      return;
    }

    if (event.code === 'KeyH' && !event.repeat) {
      this.callbacks.onUseHealFlask?.();
      return;
    }

    if (
      event.code === 'ArrowUp' ||
      event.code === 'ArrowDown' ||
      event.code === 'ArrowLeft' ||
      event.code === 'ArrowRight'
    ) {
      event.preventDefault();
    }

    this.state.setKey(event.code, true);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (this.disposed) return;
    this.state.setKey(event.code, false);
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    this.callbacks.onUserGesture?.();
    if (this.disposed || this.activeMode !== 'playing' || this.cutsceneLocked) return;
    if (event.button === 0 || event.button === 2) {
      this.state.setDragging(true);
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.dragTravel = 0;
    }
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (this.disposed || this.activeMode !== 'playing' || this.cutsceneLocked) return;
    if (this.isPointerLocked()) {
      this.state.addLookDelta(event.movementX || 0, event.movementY || 0);
      return;
    }
    if (this.state.isDragging) {
      const dx = event.movementX !== 0 || event.movementY !== 0
        ? event.movementX
        : event.clientX - this.lastPointerX;
      const dy = event.movementX !== 0 || event.movementY !== 0
        ? event.movementY
        : event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.dragTravel += Math.hypot(dx, dy);
      this.state.addLookDelta(dx, dy);
    }
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (this.disposed) return;
    const wasDragging = this.state.isDragging;
    this.state.setDragging(false);

    if (this.activeMode !== 'playing' || this.cutsceneLocked) return;
    if (wasDragging && (this.isPointerLocked() || this.dragTravel < 6)) {
      if (event.button === 0) {
        this.callbacks.onLightAttack?.();
      } else if (event.button === 2) {
        this.callbacks.onHeavyAttack?.();
      }
    }
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    if (this.disposed || this.activeMode !== 'playing' || this.cutsceneLocked) return;
    event.preventDefault();
    this.state.addWheelDelta(event.deltaY);
  };

  private readonly handleContextMenu = (event: MouseEvent): void => {
    if (this.activeMode === 'playing') {
      event.preventDefault();
    }
  };

  private readonly handleBlur = (): void => {
    this.state.releaseAll();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.state.releaseAll();
    }
  };

  private readonly handlePointerLockChange = (): void => {
    this.callbacks.onPointerLockChange?.(this.isPointerLocked());
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.state.releaseAll();
    this.exitPointerLock();

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    this.element.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.element.removeEventListener('wheel', this.handleWheel);
    this.element.removeEventListener('contextmenu', this.handleContextMenu);
  }
}

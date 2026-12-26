import type { GameMode, SimInput, TurnPhase, Vec2 } from '../game/types';

export interface UiCommandCallbacks {
  onFirstInteraction: () => void;
  onPauseToggle: () => void;
  onMuteToggle: () => void;
  onRestart: () => void;
  onPickRelicIndex: (index: number) => void;
  onGuideToggle: () => void;
  isGuideOpen: () => boolean;
  getMode: () => GameMode;
  getAmmoRemaining: () => number;
  getActiveOrbCount: () => number;
  clientToArena: (clientX: number, clientY: number) => Vec2;
}

export class InputManager {
  private canvas: HTMLCanvasElement;
  private cb: UiCommandCallbacks;
  private held = new Set<string>();
  private fireQueued = false;
  private pulseQueued = false;
  private recallQueued = false;
  private pointerAim: Vec2 | null = null;
  private usingPointer = false;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onBlurBound: () => void;

  constructor(canvas: HTMLCanvasElement, cb: UiCommandCallbacks) {
    this.canvas = canvas;
    this.cb = cb;

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onContextMenuBound = this.handleContextMenu.bind(this);
    this.onBlurBound = this.handleBlur.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    this.canvas.addEventListener('pointermove', this.onPointerMoveBound);
    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.addEventListener('contextmenu', this.onContextMenuBound);
  }

  private handleContextMenu(e: MouseEvent): void {
    e.preventDefault();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.cb.onFirstInteraction();
    const code = e.code;
    const mode = this.cb.getMode();

    if (
      code === 'Space' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown'
    ) {
      if (mode === 'playing' && !this.cb.isGuideOpen()) {
        e.preventDefault();
      }
    }

    if (e.repeat) return;

    if (code === 'KeyM') {
      this.cb.onMuteToggle();
      return;
    }

    if (this.cb.isGuideOpen()) {
      if (code === 'Escape' || code === 'KeyH' || code === 'Slash') {
        e.preventDefault();
        this.cb.onGuideToggle();
      }
      return;
    }

    if (code === 'KeyH' || (code === 'Slash' && e.shiftKey)) {
      if (mode === 'title' || mode === 'playing' || mode === 'paused') {
        e.preventDefault();
        this.cb.onGuideToggle();
      }
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (mode === 'playing' || mode === 'paused') {
        e.preventDefault();
        this.cb.onPauseToggle();
      }
      return;
    }

    if (code === 'KeyR') {
      if (mode === 'playing' || mode === 'paused' || mode === 'gameover' || mode === 'victory') {
        this.cb.onRestart();
      }
      return;
    }

    if (mode === 'upgrade') {
      if (code === 'Digit1') this.cb.onPickRelicIndex(0);
      else if (code === 'Digit2') this.cb.onPickRelicIndex(1);
      else if (code === 'Digit3') this.cb.onPickRelicIndex(2);
      return;
    }

    if (mode !== 'playing') return;

    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'KeyA' ||
      code === 'KeyD'
    ) {
      // Only clear pointer aiming when no orbs are flying, so A/D paddle steering preserves mouse aim for the next orb.
      if (this.cb.getActiveOrbCount() === 0) {
        this.usingPointer = false;
      }
    }

    this.held.add(code);

    if (code === 'KeyE' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this.pulseQueued = true;
    } else if (code === 'Space' || code === 'Enter') {
      if (this.cb.getAmmoRemaining() > 0) {
        this.fireQueued = true;
      } else if (this.cb.getActiveOrbCount() > 0) {
        this.pulseQueued = true;
      }
    } else if (code === 'KeyQ') {
      this.recallQueued = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.held.delete(e.code);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.cb.getMode() !== 'playing' || this.cb.isGuideOpen()) return;
    this.pointerAim = this.cb.clientToArena(e.clientX, e.clientY);
    this.usingPointer = true;
  }

  private handlePointerDown(e: PointerEvent): void {
    this.cb.onFirstInteraction();
    if (this.cb.getMode() !== 'playing' || this.cb.isGuideOpen()) return;
    this.pointerAim = this.cb.clientToArena(e.clientX, e.clientY);
    this.usingPointer = true;

    if (e.button === 2) {
      this.pulseQueued = true;
    } else if (e.button === 0) {
      if (this.cb.getAmmoRemaining() > 0) {
        this.fireQueued = true;
      } else if (this.cb.getActiveOrbCount() > 0) {
        this.pulseQueued = true;
      }
    }
  }

  private handleBlur(): void {
    this.held.clear();
  }

  queueRecall(): void {
    this.recallQueued = true;
  }

  queuePulse(): void {
    this.pulseQueued = true;
  }

  clearQueuedActions(): void {
    this.fireQueued = false;
    this.pulseQueued = false;
    this.recallQueued = false;
    this.held.clear();
  }

  sample(phase: TurnPhase, orbsInFlight: boolean): SimInput {
    const left = this.held.has('ArrowLeft') || this.held.has('KeyA') ? 1 : 0;
    const right = this.held.has('ArrowRight') || this.held.has('KeyD') ? 1 : 0;
    const axis = right - left;
    const canFire = phase === 'aiming' || phase === 'flight';

    const input: SimInput = {
      moveAxis: orbsInFlight ? axis : 0,
      aimAxis: !orbsInFlight ? axis : 0,
      pointerAim: this.usingPointer ? this.pointerAim : null,
      firePressed: canFire ? this.fireQueued : false,
      pulsePressed: orbsInFlight ? this.pulseQueued : false,
      recallPressed: canFire ? this.recallQueued : false,
    };

    this.fireQueued = false;
    this.pulseQueued = false;
    this.recallQueued = false;

    return input;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    this.canvas.removeEventListener('pointermove', this.onPointerMoveBound);
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
  }
}

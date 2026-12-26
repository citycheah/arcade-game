import type { GameMode, SimInput, TurnPhase, Vec2 } from '../game/types';

export interface UiCommandCallbacks {
  onFirstInteraction: () => void;
  onPauseToggle: () => void;
  onMuteToggle: () => void;
  onRestart: () => void;
  onPickRelicIndex: (index: number) => void;
  getMode: () => GameMode;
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
  private readonly onBlurBound: () => void;

  constructor(canvas: HTMLCanvasElement, cb: UiCommandCallbacks) {
    this.canvas = canvas;
    this.cb = cb;

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onBlurBound = this.handleBlur.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    this.canvas.addEventListener('pointermove', this.onPointerMoveBound);
    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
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
      if (mode === 'playing') {
        e.preventDefault();
      }
    }

    if (e.repeat) return;

    if (code === 'KeyM') {
      this.cb.onMuteToggle();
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
      // Switch smoothly to keyboard aim/deflection when directional keys are pressed.
      this.usingPointer = false;
    }

    this.held.add(code);

    if (code === 'Space' || code === 'Enter') {
      this.fireQueued = true;
      this.pulseQueued = true;
    } else if (code === 'KeyQ') {
      this.recallQueued = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.held.delete(e.code);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.cb.getMode() !== 'playing') return;
    this.pointerAim = this.cb.clientToArena(e.clientX, e.clientY);
    this.usingPointer = true;
  }

  private handlePointerDown(e: PointerEvent): void {
    this.cb.onFirstInteraction();
    if (this.cb.getMode() !== 'playing') return;
    this.pointerAim = this.cb.clientToArena(e.clientX, e.clientY);
    this.usingPointer = true;
    this.fireQueued = true;
    this.pulseQueued = true;
  }

  private handleBlur(): void {
    this.held.clear();
  }

  queueRecall(): void {
    this.recallQueued = true;
  }

  clearQueuedActions(): void {
    this.fireQueued = false;
    this.pulseQueued = false;
    this.recallQueued = false;
    this.held.clear();
  }

  sample(phase: TurnPhase): SimInput {
    const left = this.held.has('ArrowLeft') || this.held.has('KeyA') ? 1 : 0;
    const right = this.held.has('ArrowRight') || this.held.has('KeyD') ? 1 : 0;
    const axis = right - left;

    const input: SimInput = {
      moveAxis: phase === 'flight' ? axis : 0,
      aimAxis: phase === 'aiming' ? axis : 0,
      pointerAim: this.usingPointer ? this.pointerAim : null,
      firePressed: phase === 'aiming' ? this.fireQueued : false,
      pulsePressed: phase === 'flight' ? this.pulseQueued : false,
      recallPressed: phase === 'flight' ? this.recallQueued : false,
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
  }
}

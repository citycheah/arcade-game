import { SoundEngine } from '../audio/SoundEngine';
import { GameSimulation } from '../game/simulation';
import { CanvasRenderer } from '../render/CanvasRenderer';
import { JuiceManager } from '../render/particles';
import { InputManager } from './InputManager';
import { OverlayController } from './OverlayController';
import { loadSaveData, saveSaveData } from './storage';

const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.05;

export class GameApp {
  private sim: GameSimulation;
  private renderer: CanvasRenderer;
  private juice: JuiceManager;
  private sound: SoundEngine;
  private input: InputManager;
  private overlays: OverlayController;

  private highScore: number;
  private bestWave: number;
  private runStartedBestScore = 0;
  private guideOpen = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private readonly onResizeBound: () => void;

  constructor(canvas: HTMLCanvasElement) {
    const saved = loadSaveData();
    this.highScore = saved.highScore;
    this.bestWave = saved.bestWave;

    this.sim = new GameSimulation(Date.now() & 0xffffffff);
    this.renderer = new CanvasRenderer(canvas);
    this.juice = new JuiceManager();
    this.sound = new SoundEngine(saved.muted);

    this.input = new InputManager(canvas, {
      onFirstInteraction: () => this.sound.unlock(),
      onPauseToggle: () => this.handlePauseToggle(),
      onMuteToggle: () => this.handleMuteToggle(),
      onRestart: () => this.handleStartOrRestart(),
      onPickRelicIndex: (idx) => this.handlePickRelic(idx),
      onGuideToggle: () => this.handleToggleGuide(),
      isGuideOpen: () => this.guideOpen,
      getMode: () => this.sim.mode,
      getAmmoRemaining: () => this.sim.getAmmoRemaining(),
      getActiveOrbCount: () => this.sim.orbs.length,
      clientToArena: (cx, cy) => this.renderer.clientToArena(cx, cy),
    });

    this.overlays = new OverlayController({
      onStart: () => this.handleStartOrRestart(),
      onResume: () => this.handlePauseToggle(),
      onRestart: () => this.handleStartOrRestart(),
      onQuitToTitle: () => this.handleQuitToTitle(),
      onPickRelic: (idx) => this.handlePickRelic(idx),
      onContinueEndless: () => this.handleContinueEndless(),
      onToggleMute: () => this.handleMuteToggle(),
      onPauseToggle: () => this.handlePauseToggle(),
      onRecall: () => this.input.queueRecall(),
      onPulse: () => this.input.queuePulse(),
      onOpenGuide: () => this.handleOpenGuide(),
      onCloseGuide: () => this.handleCloseGuide(),
    });

    this.onResizeBound = () => this.renderer.resize();
    window.addEventListener('resize', this.onResizeBound);

    this.syncUI();
    this.lastTimestamp = performance.now();
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  private persist(): void {
    saveSaveData({
      highScore: this.highScore,
      bestWave: this.bestWave,
      muted: this.sound.isMuted(),
    });
  }

  private updateRecords(): void {
    let changed = false;
    if (this.sim.score > this.highScore) {
      this.highScore = this.sim.score;
      changed = true;
    }
    if (this.sim.mode !== 'title' && this.sim.wave > this.bestWave) {
      this.bestWave = this.sim.wave;
      changed = true;
    }
    if (changed) {
      this.persist();
    }
  }

  private handleOpenGuide(): void {
    this.sound.unlock();
    this.guideOpen = true;
    this.input.clearQueuedActions();
    this.sound.setAmbientActive(false);
    this.syncUI();
  }

  private handleCloseGuide(): void {
    this.sound.unlock();
    this.guideOpen = false;
    this.input.clearQueuedActions();
    this.sound.setAmbientActive(this.sim.mode === 'playing');
    this.syncUI();
  }

  private handleToggleGuide(): void {
    if (this.guideOpen) {
      this.handleCloseGuide();
    } else {
      this.handleOpenGuide();
    }
  }

  private handleStartOrRestart(): void {
    this.sound.unlock();
    this.guideOpen = false;
    this.runStartedBestScore = this.highScore;
    this.juice.reset();
    this.input.clearQueuedActions();
    this.accumulator = 0;
    this.sim.startGame(Date.now() & 0xffffffff);
    this.updateRecords();
    this.sound.setAmbientActive(true);
    this.syncUI();
  }

  private handlePauseToggle(): void {
    this.sound.unlock();
    this.guideOpen = false;
    this.sim.pauseToggle();
    this.input.clearQueuedActions();
    this.sound.setAmbientActive(this.sim.mode === 'playing');
    this.syncUI();
  }

  private handleQuitToTitle(): void {
    this.sound.unlock();
    this.guideOpen = false;
    this.juice.reset();
    this.input.clearQueuedActions();
    this.sim.returnToTitle();
    this.sound.setAmbientActive(false);
    this.syncUI();
  }

  private handlePickRelic(index: number): void {
    if (this.overlays.isModalLocked()) return;
    this.sound.unlock();
    if (this.sim.chooseRelic(index)) {
      const events = this.sim.flushEvents();
      this.juice.consumeEvents(events);
      this.sound.playEvents(events);
      this.input.clearQueuedActions();
      this.updateRecords();
      this.sound.setAmbientActive(true);
      this.syncUI();
    }
  }

  private handleContinueEndless(): void {
    this.sound.unlock();
    if (this.sim.continueEndless()) {
      this.input.clearQueuedActions();
      this.updateRecords();
      this.sound.setAmbientActive(true);
      this.syncUI();
    }
  }

  private handleMuteToggle(): void {
    this.sound.unlock();
    this.sound.toggleMute();
    this.persist();
    this.syncUI();
  }

  private syncUI(): void {
    const isNewRecord =
      this.sim.mode === 'gameover' &&
      this.sim.score > 0 &&
      this.sim.score > this.runStartedBestScore;
    this.overlays.sync(
      this.sim,
      this.highScore,
      this.bestWave,
      this.sound.isMuted(),
      isNewRecord,
      this.guideOpen,
    );
  }

  private loop = (timestamp: number): void => {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const frameDt = Math.max(0, Math.min(rawDt, MAX_FRAME_DT));

    if (!this.guideOpen) {
      this.juice.update(frameDt);
    }

    if (this.sim.mode === 'playing' && !this.guideOpen) {
      if (this.juice.hitstopTimer <= 0) {
        this.accumulator += frameDt;
        let subSteps = 0;
        while (this.accumulator >= FIXED_DT && subSteps < 6) {
          const input = this.input.sample(this.sim.phase, this.sim.orbs.length > 0);
          const events = this.sim.step(FIXED_DT, input);
          if (events.length > 0) {
            this.juice.consumeEvents(events);
            this.sound.playEvents(events);
          }
          this.accumulator -= FIXED_DT;
          subSteps += 1;
          if (this.sim.mode !== 'playing') {
            this.input.clearQueuedActions();
            break;
          }
        }
      }
      this.updateRecords();
      this.sound.setAmbientActive(this.sim.mode === 'playing');
    } else if (this.sim.mode === 'title' && !this.guideOpen) {
      // Gently animate background wells on title screen.
      this.sim.elapsedTime += frameDt;
      for (const well of this.sim.wells) {
        well.pulsePhase += frameDt * 1.4;
      }
    }

    this.syncUI();
    this.renderer.render(this.sim, this.juice);

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  dispose(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.onResizeBound);
    this.input.dispose();
    this.overlays.dispose();
    this.sound.dispose();
  }
}

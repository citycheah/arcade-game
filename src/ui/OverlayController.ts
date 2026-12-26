import { RELIC_BY_ID } from '../game/relics';
import type { GameSimulation } from '../game/simulation';
import type { GameMode, RelicId } from '../game/types';

export interface OverlayActions {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuitToTitle: () => void;
  onPickRelic: (index: number) => void;
  onContinueEndless: () => void;
  onToggleMute: () => void;
  onPauseToggle: () => void;
  onRecall: () => void;
}

const RELIC_BADGE: Record<RelicId, string> = {
  extra_orb: '+2',
  piercing_charge: 'PRC',
  chain_lightning: 'ARC',
  gravity_amp: 'GRV',
  micro_nova: 'NVX',
  aegis_expander: 'AEG',
  split_spark: 'SPL',
  pulse_overclock: 'OVR',
};

export class OverlayController {
  private stageShell = this.req<HTMLElement>('stage-shell');
  private hudWave = this.req<HTMLElement>('hud-wave');
  private hudScore = this.req<HTMLElement>('hud-score');
  private hudBest = this.req<HTMLElement>('hud-best');
  private hudComboWrap = this.req<HTMLElement>('hud-combo-wrap');
  private hudCombo = this.req<HTMLElement>('hud-combo');
  private hudHpMeter = this.req<HTMLElement>('hud-hp-meter');
  private hudHpFill = this.req<HTMLElement>('hud-hp-fill');
  private hudHpText = this.req<HTMLElement>('hud-hp-text');
  private hudRelics = this.req<HTMLElement>('hud-relics');
  private recallBtn = this.req<HTMLButtonElement>('recall-btn');
  private muteBtn = this.req<HTMLButtonElement>('mute-btn');
  private pauseBtn = this.req<HTMLButtonElement>('pause-btn');

  private titleOverlay = this.req<HTMLElement>('title-overlay');
  private titleHighScore = this.req<HTMLElement>('title-high-score');
  private titleBestWave = this.req<HTMLElement>('title-best-wave');
  private pauseOverlay = this.req<HTMLElement>('pause-overlay');
  private upgradeOverlay = this.req<HTMLElement>('upgrade-overlay');
  private gameoverOverlay = this.req<HTMLElement>('gameover-overlay');
  private gameoverRecordFlag = this.req<HTMLElement>('gameover-record-flag');
  private gameoverScore = this.req<HTMLElement>('gameover-score');
  private gameoverBest = this.req<HTMLElement>('gameover-best');
  private gameoverWave = this.req<HTMLElement>('gameover-wave');
  private gameoverCombo = this.req<HTMLElement>('gameover-combo');
  private victoryOverlay = this.req<HTMLElement>('victory-overlay');
  private victoryScore = this.req<HTMLElement>('victory-score');
  private victoryCombo = this.req<HTMLElement>('victory-combo');

  private startBtn = this.req<HTMLButtonElement>('start-game-btn');
  private resumeBtn = this.req<HTMLButtonElement>('resume-btn');
  private pauseRestartBtn = this.req<HTMLButtonElement>('pause-restart-btn');
  private pauseQuitBtn = this.req<HTMLButtonElement>('pause-quit-btn');
  private restartBtn = this.req<HTMLButtonElement>('restart-btn');
  private gameoverTitleBtn = this.req<HTMLButtonElement>('gameover-title-btn');
  private endlessBtn = this.req<HTMLButtonElement>('endless-btn');
  private victoryRestartBtn = this.req<HTMLButtonElement>('victory-restart-btn');
  private relicButtons: HTMLButtonElement[] = [
    this.req<HTMLButtonElement>('relic-choice-0'),
    this.req<HTMLButtonElement>('relic-choice-1'),
    this.req<HTMLButtonElement>('relic-choice-2'),
  ];

  private lastMode: GameMode | null = null;
  private lastWave = -1;
  private lastScore = -1;
  private lastBest = -1;
  private lastCombo = -1;
  private lastHp = -1;
  private lastMuted: boolean | null = null;
  private lastRelicSig = '';
  private lastPhase = '';
  private modalLockUntil = 0;
  private disposers: (() => void)[] = [];

  constructor(actions: OverlayActions) {
    this.bind(this.startBtn, actions.onStart);
    this.bind(this.resumeBtn, actions.onResume);
    this.bind(this.pauseRestartBtn, actions.onRestart);
    this.bind(this.pauseQuitBtn, actions.onQuitToTitle);
    this.bind(this.restartBtn, () => {
      if (performance.now() < this.modalLockUntil) return;
      actions.onRestart();
    });
    this.bind(this.gameoverTitleBtn, actions.onQuitToTitle);
    this.bind(this.endlessBtn, () => {
      if (performance.now() < this.modalLockUntil) return;
      actions.onContinueEndless();
    });
    this.bind(this.victoryRestartBtn, () => {
      if (performance.now() < this.modalLockUntil) return;
      actions.onRestart();
    });
    this.bind(this.muteBtn, actions.onToggleMute);
    this.bind(this.pauseBtn, actions.onPauseToggle);
    this.bind(this.recallBtn, actions.onRecall);

    this.relicButtons.forEach((btn, idx) => {
      this.bind(btn, () => {
        if (performance.now() < this.modalLockUntil) return;
        actions.onPickRelic(idx);
      });
    });
  }

  private req<T extends HTMLElement>(id: string): T {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required DOM element #${id}`);
    return el as T;
  }

  private bind(el: HTMLElement, handler: () => void): void {
    const fn = () => handler();
    el.addEventListener('click', fn);
    this.disposers.push(() => el.removeEventListener('click', fn));
  }

  sync(
    sim: GameSimulation,
    highScore: number,
    bestWave: number,
    muted: boolean,
    isNewRecord: boolean,
  ): void {
    if (this.lastWave !== sim.wave) {
      this.lastWave = sim.wave;
      this.hudWave.textContent = sim.wave % 5 === 0 ? `${sim.wave} BOSS` : `${sim.wave}`;
    }

    if (this.lastScore !== sim.score) {
      this.lastScore = sim.score;
      this.hudScore.textContent = sim.score.toLocaleString();
    }

    if (this.lastBest !== highScore) {
      this.lastBest = highScore;
      this.hudBest.textContent = highScore.toLocaleString();
      this.titleHighScore.textContent = highScore.toLocaleString();
    }

    this.titleBestWave.textContent = `Best Wave ${bestWave}`;

    const comboDisplay = Math.max(1, sim.combo);
    if (this.lastCombo !== comboDisplay) {
      this.lastCombo = comboDisplay;
      const mult = (1 + Math.min(3.0, sim.combo * 0.1)).toFixed(1);
      this.hudCombo.textContent = `×${mult}`;
      this.hudComboWrap.classList.toggle('active', sim.combo >= 3);
    }

    if (this.lastHp !== sim.player.coreHp) {
      this.lastHp = sim.player.coreHp;
      const pct = Math.max(0, Math.min(100, (sim.player.coreHp / sim.player.maxCoreHp) * 100));
      this.hudHpFill.style.width = `${pct}%`;
      this.hudHpFill.classList.toggle('danger', pct <= 30);
      this.hudHpFill.classList.toggle('warn', pct > 30 && pct <= 60);
      this.hudHpText.textContent = `${sim.player.coreHp}/${sim.player.maxCoreHp}`;
      this.hudHpMeter.setAttribute('aria-valuenow', `${sim.player.coreHp}`);
      this.hudHpMeter.setAttribute('aria-valuemax', `${sim.player.maxCoreHp}`);
    }

    if (this.lastMuted !== muted) {
      this.lastMuted = muted;
      this.muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      this.muteBtn.textContent = muted ? 'Muted [M]' : 'SFX On [M]';
    }

    const phaseKey = `${sim.mode}:${sim.phase}`;
    if (this.lastPhase !== phaseKey) {
      this.lastPhase = phaseKey;
      this.recallBtn.hidden = !(sim.mode === 'playing' && sim.phase === 'flight');
    }

    const relicEntries = Object.entries(sim.relics).filter(([, v]) => (v ?? 0) > 0) as [RelicId, number][];
    const relicSig = relicEntries.map(([id, n]) => `${id}:${n}`).join('|');
    if (this.lastRelicSig !== relicSig) {
      this.lastRelicSig = relicSig;
      this.hudRelics.innerHTML = '';
      for (const [id, stacks] of relicEntries) {
        const def = RELIC_BY_ID[id];
        const pip = document.createElement('span');
        pip.className = 'relic-pip';
        pip.style.borderColor = def.accentColor;
        pip.title = `${def.name} (×${stacks})`;
        pip.textContent = stacks > 1 ? `${RELIC_BADGE[id]}${stacks}` : RELIC_BADGE[id];
        this.hudRelics.appendChild(pip);
      }
    }

    if (this.lastMode !== sim.mode) {
      this.lastMode = sim.mode;
      this.applyMode(sim, highScore, isNewRecord);
    }
  }

  private applyMode(sim: GameSimulation, highScore: number, isNewRecord: boolean): void {
    const mode = sim.mode;
    const isModal = mode !== 'playing';

    this.stageShell.inert = isModal;
    this.titleOverlay.hidden = mode !== 'title';
    this.pauseOverlay.hidden = mode !== 'paused';
    this.upgradeOverlay.hidden = mode !== 'upgrade';
    this.gameoverOverlay.hidden = mode !== 'gameover';
    this.victoryOverlay.hidden = mode !== 'victory';

    if (mode === 'title') {
      this.modalLockUntil = 0;
      this.startBtn.focus();
    } else if (mode === 'paused') {
      this.modalLockUntil = 0;
      this.resumeBtn.focus();
    } else if (mode === 'upgrade') {
      this.modalLockUntil = performance.now() + 450;
      this.populateRelicCards(sim);
      this.relicButtons[0].focus();
    } else if (mode === 'gameover') {
      this.modalLockUntil = performance.now() + 450;
      this.gameoverRecordFlag.hidden = !isNewRecord;
      this.gameoverScore.textContent = sim.score.toLocaleString();
      this.gameoverBest.textContent = highScore.toLocaleString();
      this.gameoverWave.textContent = `${sim.wave}`;
      this.gameoverCombo.textContent = `×${(1 + Math.min(3.0, sim.maxCombo * 0.1)).toFixed(1)}`;
      this.restartBtn.focus();
    } else if (mode === 'victory') {
      this.modalLockUntil = performance.now() + 450;
      this.victoryScore.textContent = sim.score.toLocaleString();
      this.victoryCombo.textContent = `×${(1 + Math.min(3.0, sim.maxCombo * 0.1)).toFixed(1)}`;
      this.endlessBtn.focus();
    } else {
      this.modalLockUntil = 0;
    }
  }

  isModalLocked(): boolean {
    return performance.now() < this.modalLockUntil;
  }

  private populateRelicCards(sim: GameSimulation): void {
    this.relicButtons.forEach((btn, idx) => {
      const id = sim.relicChoices[idx];
      if (!id) {
        btn.hidden = true;
        return;
      }
      const def = RELIC_BY_ID[id];
      const stacks = sim.getRelicStacks(id);
      btn.hidden = false;
      btn.style.setProperty('--relic-accent', def.accentColor);
      btn.querySelector('.relic-name')!.textContent = def.name;
      btn.querySelector('.relic-tagline')!.textContent = def.tagline;
      btn.querySelector('.relic-desc')!.textContent = def.description;
      btn.querySelector('.relic-stack')!.textContent =
        stacks > 0 ? `Owned: ×${stacks} -> ×${stacks + 1}` : `New Module (Max ×${def.maxStacks})`;
    });
  }

  dispose(): void {
    this.disposers.forEach((fn) => fn());
    this.disposers = [];
  }
}

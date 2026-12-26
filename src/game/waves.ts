import type { Rng } from './rng';
import {
  ARENA_WIDTH,
  type Enemy,
  type EnemyKind,
  GRID_CELL_W,
  GRID_COLS,
  GRID_LEFT,
  GRID_ROW_H,
  GRID_TOP_Y,
  type GravityWell,
} from './types';

export function colToX(col: number): number {
  return GRID_LEFT + col * GRID_CELL_W + GRID_CELL_W * 0.5;
}

export function rowToY(row: number): number {
  return GRID_TOP_Y + row * GRID_ROW_H;
}

export interface WaveBlueprint {
  enemies: Enemy[];
  wells: GravityWell[];
}

export function createEnemyEntity(
  id: number,
  kind: EnemyKind,
  col: number,
  row: number,
  hpScale: number,
): Enemy {
  const x = kind === 'boss' ? ARENA_WIDTH * 0.5 : colToX(col);
  const y = kind === 'boss' ? 148 : rowToY(row);

  let baseHp = 22;
  let width = 62;
  let height = 44;
  let shieldHp = 0;
  let staggerThreshold = 0;

  switch (kind) {
    case 'prism':
      baseHp = 20;
      width = 62;
      height = 44;
      break;
    case 'bastion':
      baseHp = 32;
      width = 68;
      height = 46;
      shieldHp = Math.round(28 * hpScale);
      break;
    case 'nova':
      baseHp = 18;
      width = 58;
      height = 44;
      break;
    case 'weaver':
      baseHp = 26;
      width = 58;
      height = 44;
      break;
    case 'turret':
      baseHp = 28;
      width = 62;
      height = 46;
      break;
    case 'boss':
      baseHp = 260;
      width = 178;
      height = 92;
      staggerThreshold = 85;
      break;
  }

  const maxHp = Math.max(12, Math.round(baseHp * hpScale));

  return {
    id,
    kind,
    col,
    row,
    x,
    y,
    targetX: x,
    targetY: y,
    width,
    height,
    hp: maxHp,
    maxHp,
    shieldHp,
    maxShieldHp: shieldHp,
    telegraphing: kind === 'turret',
    staggerAccum: 0,
    staggerThreshold,
    summonedAdds: false,
    flashTimer: 0,
    turretCooldown: kind === 'turret' ? 1 : 0,
  };
}

export function buildWave(
  waveNumber: number,
  rng: Rng,
  nextId: () => number,
): WaveBlueprint {
  const hpScale = 1 + 0.22 * (waveNumber - 1);
  const enemies: Enemy[] = [];
  const wells: GravityWell[] = [];

  const add = (kind: EnemyKind, col: number, row: number) => {
    enemies.push(createEnemyEntity(nextId(), kind, col, row, hpScale));
  };

  if (waveNumber === 1) {
    // Welcoming, chain-explosive opening wave clearable in ~2-3 volleys.
    add('prism', 2, 0);
    add('nova', 3, 0);
    add('prism', 4, 0);
    add('nova', 5, 0);
    add('prism', 6, 0);
    add('prism', 3, 1);
    add('prism', 5, 1);
    wells.push({
      id: nextId(),
      x: 480,
      y: 358,
      radius: 20,
      influenceRadius: 155,
      strength: 520,
      pulsePhase: 0,
    });
    return { enemies, wells };
  }

  if (waveNumber === 2) {
    add('bastion', 2, 0);
    add('turret', 4, 0);
    add('bastion', 6, 0);
    add('nova', 1, 1);
    add('prism', 3, 1);
    add('prism', 5, 1);
    add('nova', 7, 1);
    add('prism', 4, 2);
    wells.push({
      id: nextId(),
      x: 345,
      y: 370,
      radius: 19,
      influenceRadius: 150,
      strength: 540,
      pulsePhase: 0.8,
    });
    return { enemies, wells };
  }

  if (waveNumber === 3) {
    add('weaver', 1, 0);
    add('turret', 3, 0);
    add('turret', 5, 0);
    add('weaver', 7, 0);
    add('bastion', 2, 1);
    add('nova', 4, 1);
    add('bastion', 6, 1);
    add('prism', 3, 2);
    add('prism', 5, 2);
    wells.push(
      {
        id: nextId(),
        x: 310,
        y: 365,
        radius: 18,
        influenceRadius: 145,
        strength: 520,
        pulsePhase: 0,
      },
      {
        id: nextId(),
        x: 650,
        y: 365,
        radius: 18,
        influenceRadius: 145,
        strength: 520,
        pulsePhase: Math.PI,
      },
    );
    return { enemies, wells };
  }

  if (waveNumber === 4) {
    add('turret', 1, 0);
    add('bastion', 2, 0);
    add('nova', 4, 0);
    add('bastion', 6, 0);
    add('turret', 7, 0);
    add('weaver', 3, 1);
    add('nova', 4, 1);
    add('weaver', 5, 1);
    add('prism', 1, 2);
    add('nova', 2, 2);
    add('bastion', 4, 2);
    add('nova', 6, 2);
    add('prism', 7, 2);
    wells.push(
      {
        id: nextId(),
        x: 480,
        y: 382,
        radius: 21,
        influenceRadius: 162,
        strength: 560,
        pulsePhase: 0.4,
      },
      {
        id: nextId(),
        x: 245,
        y: 440,
        radius: 15,
        influenceRadius: 120,
        strength: 420,
        pulsePhase: 2.1,
      },
    );
    return { enemies, wells };
  }

  if (waveNumber % 5 === 0) {
    // Boss wave: Singularity Sovereign + escorts + central gravity lens.
    const bossScale = 1 + 0.25 * (waveNumber / 5 - 1);
    const boss = createEnemyEntity(nextId(), 'boss', 4, 0, bossScale);
    boss.telegraphing = true;
    enemies.push(boss);

    add('nova', 1, 1);
    add('bastion', 2, 2);
    add('bastion', 6, 2);
    add('nova', 7, 1);

    wells.push({
      id: nextId(),
      x: 480,
      y: 372,
      radius: 22,
      influenceRadius: 170,
      strength: 580,
      pulsePhase: 0,
    });
    return { enemies, wells };
  }

  // Endless Overdrive procedural mixed formations (Waves 6+).
  const occupied = new Set<string>();
  const kinds: EnemyKind[] = ['prism', 'bastion', 'nova', 'weaver', 'turret'];
  const rowCount = Math.min(3, 2 + (waveNumber >= 7 ? 1 : 0));
  const targetCount = Math.min(15, 9 + Math.floor(waveNumber * 0.7));

  // Seed at least 2 nova cores and 2 turrets for exciting risk/reward chains.
  const seeded: EnemyKind[] = ['nova', 'nova', 'turret', 'bastion', 'weaver'];
  for (const kind of seeded) {
    for (let tries = 0; tries < 20; tries++) {
      const col = rng.int(1, GRID_COLS - 2);
      const row = rng.int(0, rowCount - 1);
      const key = `${col},${row}`;
      if (!occupied.has(key)) {
        occupied.add(key);
        add(kind, col, row);
        break;
      }
    }
  }

  while (enemies.length < targetCount) {
    const col = rng.int(0, GRID_COLS - 1);
    const row = rng.int(0, rowCount - 1);
    const key = `${col},${row}`;
    if (occupied.has(key)) continue;
    occupied.add(key);
    add(rng.pick(kinds), col, row);
  }

  const twinWells = rng.next() > 0.35;
  if (twinWells) {
    const spread = rng.range(155, 210);
    const wy = rng.range(345, 405);
    wells.push(
      {
        id: nextId(),
        x: ARENA_WIDTH * 0.5 - spread,
        y: wy,
        radius: 18,
        influenceRadius: 145,
        strength: 520,
        pulsePhase: rng.range(0, Math.PI * 2),
      },
      {
        id: nextId(),
        x: ARENA_WIDTH * 0.5 + spread,
        y: wy + rng.range(-18, 18),
        radius: 18,
        influenceRadius: 145,
        strength: 520,
        pulsePhase: rng.range(0, Math.PI * 2),
      },
    );
  } else {
    wells.push({
      id: nextId(),
      x: ARENA_WIDTH * 0.5 + rng.range(-90, 90),
      y: rng.range(350, 405),
      radius: 21,
      influenceRadius: 165,
      strength: 575,
      pulsePhase: 0,
    });
  }

  return { enemies, wells };
}

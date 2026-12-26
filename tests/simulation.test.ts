import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_CARRIAGE_WIDTH,
  BASE_CORE_HP,
  BASE_ORB_COUNT,
  BREACH_ROW,
  CARRIAGE_SPEED,
  GameSimulation,
  MAX_AIM_ANGLE,
  MAX_DEFLECTIONS,
  MIN_AIM_ANGLE,
  RAIL_Y,
  type SimInput,
  WALL_LEFT,
  WALL_RIGHT,
  createEnemyEntity,
  ensureMinVerticalSpeed,
  rowToY,
} from '../src/game';

const IDLE_INPUT: SimInput = {
  moveAxis: 0,
  aimAxis: 0,
  pointerAim: null,
  firePressed: false,
  pulsePressed: false,
  recallPressed: false,
};

function stepFrames(
  sim: GameSimulation,
  frames: number,
  input: SimInput = IDLE_INPUT,
  dt = 1 / 60,
) {
  const allEvents = [];
  for (let i = 0; i < frames; i++) {
    allEvents.push(...sim.step(dt, input));
  }
  return allEvents;
}

describe('Architecture purity guard', () => {
  it('contains zero DOM, window, localStorage, AudioContext, or Math.random calls in src/game/', () => {
    const dir = join(process.cwd(), 'src', 'game');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(5);

    const forbidden = [
      /\bwindow\b/,
      /\bdocument\b/,
      /\blocalStorage\b/,
      /\bAudioContext\b/,
      /\bHTMLElement\b/,
      /Math\.random\b/,
      /performance\.now\b/,
    ];

    for (const file of files) {
      const content = readFileSync(join(dir, file), 'utf8');
      for (const pattern of forbidden) {
        expect(content, `${file} must not match ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});

describe('GameSimulation state machine & controls', () => {
  it('handles title -> playing -> paused -> playing -> title transitions cleanly', () => {
    const sim = new GameSimulation(42);
    expect(sim.mode).toBe('title');
    expect(sim.enemies.length).toBeGreaterThan(0);

    sim.startGame(42);
    expect(sim.mode).toBe('playing');
    expect(sim.phase).toBe('aiming');
    expect(sim.wave).toBe(1);
    expect(sim.player.coreHp).toBe(BASE_CORE_HP);

    const beforeAngle = sim.player.aimAngle;
    sim.pauseToggle();
    expect(sim.mode).toBe('paused');
    stepFrames(sim, 30, { ...IDLE_INPUT, aimAxis: 1 });
    expect(sim.player.aimAngle).toBe(beforeAngle);

    sim.pauseToggle();
    expect(sim.mode).toBe('playing');
    stepFrames(sim, 10, { ...IDLE_INPUT, aimAxis: 1 });
    expect(sim.player.aimAngle).toBeGreaterThan(beforeAngle);

    sim.returnToTitle();
    expect(sim.mode).toBe('title');
    expect(sim.orbs).toHaveLength(0);
  });

  it('clamps keyboard and pointer aim and curves trajectory through gravity wells', () => {
    const sim = new GameSimulation(10);
    sim.startGame(10);

    stepFrames(sim, 120, { ...IDLE_INPUT, aimAxis: 1 });
    expect(sim.player.aimAngle).toBeCloseTo(MAX_AIM_ANGLE, 5);

    stepFrames(sim, 240, { ...IDLE_INPUT, aimAxis: -1 });
    expect(sim.player.aimAngle).toBeCloseTo(MIN_AIM_ANGLE, 5);

    sim.step(1 / 60, { ...IDLE_INPUT, pointerAim: { x: 480, y: 200 } });
    expect(Math.abs(sim.player.aimAngle)).toBeLessThan(0.05);

    // Trajectory toward central gravity well curves away from a straight vertical line.
    sim.enemies = [];
    sim.wells = [
      { id: 99, x: 540, y: 400, radius: 20, influenceRadius: 165, strength: 620, pulsePhase: 0 },
    ];
    sim.player.x = 480;
    sim.player.aimAngle = 0;
    const preview = sim.computeTrajectoryPreview(42);
    expect(preview.points.length).toBeGreaterThan(10);
    expect(preview.points[preview.points.length - 1].x).toBeGreaterThan(495);
    expect(preview.slingshot).toBe(true);
  });
});

describe('Orb physics, bounces & deflector carriage', () => {
  it('prevents shallow horizontal wall-bounce stalls', () => {
    const guarded = ensureMinVerticalSpeed(640, 2, 640, 48);
    expect(Math.abs(guarded.y)).toBeGreaterThanOrEqual(48);
    expect(Math.hypot(guarded.x, guarded.y)).toBeCloseTo(640, 2);
  });

  it('bounces off arena walls and honors the 3-deflection cap on the Deflector Carriage', () => {
    const sim = new GameSimulation(7);
    sim.startGame(7);
    sim.enemies = [createEnemyEntity(999, 'prism', 6, 0, 1)];
    sim.wells = [];
    sim.player.baseOrbCount = 1;
    sim.player.x = WALL_LEFT + 120;
    sim.player.aimAngle = -1.1;

    const launchEvents = sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    expect(sim.phase).toBe('flight');
    expect(launchEvents.some((e) => e.type === 'orb_launch')).toBe(true);

    // Wait for left wall bounce.
    const bounceEvents = stepFrames(sim, 30);
    expect(bounceEvents.some((e) => e.type === 'wall_bounce')).toBe(true);

    // Directly position orb descending onto the carriage to verify 3 deflections then exit.
    sim.player.x = 480;
    sim.orbs = [
      {
        id: 500,
        x: 480,
        y: RAIL_Y - 18,
        vx: 0,
        vy: 500,
        radius: 7.5,
        speed: 500,
        damage: 14,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];

    const d1 = stepFrames(sim, 4);
    expect(d1.some((e) => e.type === 'deflector_bounce')).toBe(true);
    expect(sim.orbs[0].deflections).toBe(1);
    expect(sim.orbs[0].vy).toBeLessThan(0);

    // At MAX_DEFLECTIONS, orb should pass through the carriage and terminate.
    sim.orbs[0].x = 480;
    sim.orbs[0].y = RAIL_Y - 16;
    sim.orbs[0].vx = 0;
    sim.orbs[0].vy = 500;
    sim.orbs[0].deflections = MAX_DEFLECTIONS;
    stepFrames(sim, 12);
    expect(sim.orbs).toHaveLength(0);
  });

  it('keeps deflector carriage within arena bounds when holding movement', () => {
    const sim = new GameSimulation(1);
    sim.startGame(1);
    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });

    stepFrames(sim, 150, { ...IDLE_INPUT, moveAxis: -1 });
    expect(sim.player.x).toBeGreaterThanOrEqual(WALL_LEFT + sim.player.carriageWidth * 0.5);

    stepFrames(sim, 300, { ...IDLE_INPUT, moveAxis: 1 });
    expect(sim.player.x).toBeLessThanOrEqual(WALL_RIGHT - sim.player.carriageWidth * 0.5);
  });

  it('fires strictly 1 orb per press without auto-bursting remaining clip ammo', () => {
    const sim = new GameSimulation(15);
    sim.startGame(15);
    sim.enemies = [createEnemyEntity(900, 'prism', 7, 0, 1)];
    sim.wells = [];
    sim.player.aimAngle = -0.5;

    expect(sim.getAmmoRemaining()).toBe(BASE_ORB_COUNT);
    const ev1 = sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    expect(ev1.filter((e) => e.type === 'orb_launch')).toHaveLength(1);
    expect(sim.orbs).toHaveLength(1);
    expect(sim.getAmmoRemaining()).toBe(BASE_ORB_COUNT - 1);

    // Waiting 40 idle frames must NOT auto-fire a 2nd orb.
    const idleEv = stepFrames(sim, 40, IDLE_INPUT);
    expect(idleEv.filter((e) => e.type === 'orb_launch')).toHaveLength(0);
    expect(sim.getAmmoRemaining()).toBe(BASE_ORB_COUNT - 1);
  });

  it('allows aiming and firing a 2nd orb mid-flight while the 1st orb is still bouncing', () => {
    const sim = new GameSimulation(16);
    sim.startGame(16);
    sim.enemies = [createEnemyEntity(901, 'prism', 8, 0, 1)];
    sim.wells = [];
    sim.player.x = 480;
    sim.player.aimAngle = -0.6;

    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    expect(sim.orbs).toHaveLength(1);
    const firstOrbVx = sim.orbs[0].vx;

    // Re-aim to the right while the 1st orb is in flight, then fire orb #2.
    sim.step(1 / 60, { ...IDLE_INPUT, pointerAim: { x: 760, y: 260 }, firePressed: true });
    expect(sim.orbs).toHaveLength(2);
    expect(sim.getAmmoRemaining()).toBe(BASE_ORB_COUNT - 2);
    expect(firstOrbVx).toBeLessThan(0);
    expect(sim.orbs[1].vx).toBeGreaterThan(0);
  });

  it('returns to aiming without advancing enemies if ammo remains, and advances + refills after the final orb exits', () => {
    const sim = new GameSimulation(17);
    sim.startGame(17);
    const enemy = createEnemyEntity(902, 'prism', 4, 1, 1);
    sim.enemies = [enemy];
    sim.wells = [];
    sim.player.baseOrbCount = 3;

    // Fire orb #1 and force it past the bottom rail.
    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    sim.orbs[0].y = RAIL_Y + 24;
    sim.orbs[0].vy = 600;
    sim.orbs[0].deflections = MAX_DEFLECTIONS;
    stepFrames(sim, 4);

    expect(sim.orbs).toHaveLength(0);
    expect(sim.phase).toBe('aiming');
    expect(sim.waveTurn).toBe(1);
    expect(enemy.row).toBe(1);
    expect(sim.getAmmoRemaining()).toBe(2);

    // Fire orb #2 and let it exit -> still turn 1.
    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    sim.orbs[0].y = RAIL_Y + 24;
    sim.orbs[0].vy = 600;
    sim.orbs[0].deflections = MAX_DEFLECTIONS;
    stepFrames(sim, 4);
    expect(sim.phase).toBe('aiming');
    expect(sim.waveTurn).toBe(1);
    expect(sim.getAmmoRemaining()).toBe(1);

    // Fire final orb #3 and let it exit -> triggers enemy turn, row advances, ammo refills.
    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    sim.orbs[0].y = RAIL_Y + 24;
    sim.orbs[0].vy = 600;
    sim.orbs[0].deflections = MAX_DEFLECTIONS;
    stepFrames(sim, 4);
    expect(sim.phase).toBe('enemy_turn');
    expect(sim.waveTurn).toBe(2);
    expect(enemy.row).toBe(2);

    // Finish enemy turn animation -> back to aiming with full 3-orb clip.
    stepFrames(sim, 30);
    expect(sim.phase).toBe('aiming');
    expect(sim.getAmmoRemaining()).toBe(3);
  });

  it('moves the board strictly via keyboard moveAxis at CARRIAGE_SPEED (820 px/s) and never via mouse pointerAim', () => {
    const sim = new GameSimulation(18);
    sim.startGame(18);
    sim.enemies = [createEnemyEntity(903, 'prism', 7, 0, 1)];
    sim.wells = [];
    const startX = sim.player.x;

    // 1. Aiming phase: moving mouse anywhere must NOT move player.x.
    stepFrames(sim, 20, { ...IDLE_INPUT, pointerAim: { x: 140, y: 200 } });
    expect(sim.player.x).toBe(startX);
    stepFrames(sim, 20, { ...IDLE_INPUT, pointerAim: { x: 860, y: 630 } });
    expect(sim.player.x).toBe(startX);

    // 2. Aiming phase: keyboard moveAxis moves board at full CARRIAGE_SPEED (820 px/s).
    sim.step(0.05, { ...IDLE_INPUT, moveAxis: 1 });
    expect(sim.player.x).toBeCloseTo(startX + CARRIAGE_SPEED * 0.05, 3);

    // 3. Mid-clip flight: mouse (even low Y near paddle rail) must NOT move player.x.
    const beforeFlightX = sim.player.x;
    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    expect(sim.orbs).toHaveLength(1);
    expect(sim.getAmmoRemaining()).toBeGreaterThan(0);
    stepFrames(sim, 20, { ...IDLE_INPUT, pointerAim: { x: 140, y: 620 } });
    expect(sim.player.x).toBe(beforeFlightX);

    // 4. Zero-ammo flight: mouse (even low Y) must NOT move player.x.
    while (sim.getAmmoRemaining() > 0) {
      sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    }
    expect(sim.getAmmoRemaining()).toBe(0);
    stepFrames(sim, 20, { ...IDLE_INPUT, pointerAim: { x: 850, y: 640 } });
    expect(sim.player.x).toBe(beforeFlightX);

    // 5. Flight phase: keyboard moveAxis moves board at CARRIAGE_SPEED (820 px/s).
    sim.step(0.05, { ...IDLE_INPUT, moveAxis: -1 });
    expect(sim.player.x).toBeCloseTo(beforeFlightX - CARRIAGE_SPEED * 0.05, 3);
    expect(CARRIAGE_SPEED).toBe(820);
  });
});

describe('Enemy mechanics', () => {
  it('reduces damage on Bastion front shield compared to unshielded side/top hits', () => {
    const simBottom = new GameSimulation(11);
    simBottom.startGame(11);
    simBottom.wells = [];
    const bastionBottom = createEnemyEntity(100, 'bastion', 4, 2, 1);
    bastionBottom.x = 480;
    bastionBottom.y = 300;
    bastionBottom.targetX = 480;
    bastionBottom.targetY = 300;
    simBottom.enemies = [bastionBottom];
    simBottom.phase = 'flight';
    simBottom.orbs = [
      {
        id: 1,
        x: 480,
        y: 334,
        vx: 0,
        vy: -500,
        radius: 7.5,
        speed: 500,
        damage: 20,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];
    const bottomEvents = stepFrames(simBottom, 4);
    expect(bottomEvents.some((e) => e.type === 'shield_block')).toBe(true);
    const hpLostShielded = bastionBottom.maxHp - bastionBottom.hp;

    const simTop = new GameSimulation(11);
    simTop.startGame(11);
    simTop.wells = [];
    const bastionTop = createEnemyEntity(101, 'bastion', 4, 2, 1);
    bastionTop.x = 480;
    bastionTop.y = 300;
    bastionTop.targetX = 480;
    bastionTop.targetY = 300;
    simTop.enemies = [bastionTop];
    simTop.phase = 'flight';
    simTop.orbs = [
      {
        id: 2,
        x: 480,
        y: 266,
        vx: 0,
        vy: 500,
        radius: 7.5,
        speed: 500,
        damage: 20,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];
    const topEvents = stepFrames(simTop, 4);
    expect(topEvents.some((e) => e.type === 'shield_block')).toBe(false);
    const hpLostFlanked = bastionTop.maxHp - bastionTop.hp;

    expect(hpLostFlanked).toBeGreaterThan(hpLostShielded);
  });

  it('cascades Nova chain explosions into adjacent Nova and Prism enemies', () => {
    const sim = new GameSimulation(22);
    sim.startGame(22);
    sim.wells = [];
    const n1 = createEnemyEntity(10, 'nova', 3, 2, 1);
    const n2 = createEnemyEntity(11, 'nova', 4, 2, 1);
    const p1 = createEnemyEntity(12, 'prism', 5, 2, 1);
    sim.enemies = [n1, n2, p1];
    sim.phase = 'flight';
    sim.orbs = [
      {
        id: 1,
        x: n1.x,
        y: n1.y + 34,
        vx: 0,
        vy: -600,
        radius: 7.5,
        speed: 600,
        damage: 30,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];

    const events = stepFrames(sim, 6);
    const novas = events.filter((e) => e.type === 'nova_explosion');
    expect(novas.length).toBeGreaterThanOrEqual(2);
    expect(sim.enemies).toHaveLength(0);
    expect(sim.score).toBeGreaterThan(400);
    expect(sim.mode).toBe('upgrade');
  });

  it('shifts Weaver laterally and heals an adjacent damaged ally during enemy turn', () => {
    const sim = new GameSimulation(33);
    sim.startGame(33);
    sim.wells = [];
    const weaver = createEnemyEntity(20, 'weaver', 4, 1, 1);
    const ally = createEnemyEntity(21, 'prism', 5, 1, 1);
    ally.hp = 10;
    sim.enemies = [weaver, ally];
    sim.player.baseOrbCount = 1;

    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    const events = sim.step(1 / 60, { ...IDLE_INPUT, recallPressed: true });

    expect(weaver.col).not.toBe(4);
    expect(weaver.row).toBe(2);
    expect(ally.hp).toBeGreaterThan(10);
    expect(events.some((e) => e.type === 'enemy_heal')).toBe(true);
  });

  it('telegraphs and fires Turret damage, and cancels if destroyed beforehand', () => {
    const sim = new GameSimulation(44);
    sim.startGame(44);
    sim.wells = [];
    const turret = createEnemyEntity(30, 'turret', 4, 1, 1);
    expect(turret.telegraphing).toBe(true);
    sim.enemies = [turret];

    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    const events = sim.step(1 / 60, { ...IDLE_INPUT, recallPressed: true });
    expect(events.some((e) => e.type === 'turret_fire')).toBe(true);
    expect(sim.player.coreHp).toBeLessThan(BASE_CORE_HP);

    // Destroy before next telegraph fires.
    sim.phase = 'flight';
    sim.player.coreHp = 100;
    turret.telegraphing = true;
    turret.hp = 1;
    sim.orbs = [
      {
        id: 77,
        x: turret.x,
        y: turret.y + 30,
        vx: 0,
        vy: -600,
        radius: 7.5,
        speed: 600,
        damage: 20,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];
    const snipeEvents = stepFrames(sim, 6);
    expect(
      snipeEvents.some((e) => e.type === 'enemy_destroy' && e.counterSnipe),
    ).toBe(true);
    expect(snipeEvents.some((e) => e.type === 'turret_fire')).toBe(false);
    expect(sim.player.coreHp).toBe(100);
  });
});

describe('Progression, Boss, Game Over & Restart invariants', () => {
  it('offers 3 unique relics on wave clear and applies upgrades into Wave 2', () => {
    const sim = new GameSimulation(99);
    sim.startGame(99);
    sim.enemies = [createEnemyEntity(1, 'prism', 4, 1, 1)];
    sim.enemies[0].hp = 5;
    sim.phase = 'flight';
    sim.wells = [];
    sim.orbs = [
      {
        id: 1,
        x: sim.enemies[0].x,
        y: sim.enemies[0].y + 30,
        vx: 0,
        vy: -600,
        radius: 7.5,
        speed: 600,
        damage: 20,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];

    stepFrames(sim, 8);
    expect(sim.mode).toBe('upgrade');
    expect(sim.relicChoices).toHaveLength(3);
    expect(new Set(sim.relicChoices).size).toBe(3);

    // Force-test extra_orb and aegis_expander effects directly.
    sim.relicChoices = ['extra_orb', 'aegis_expander', 'piercing_charge'];
    sim.player.coreHp = 60;
    expect(sim.chooseRelic('extra_orb')).toBe(true);
    expect(sim.wave).toBe(2);
    expect(sim.mode).toBe('playing');
    expect(sim.player.baseOrbCount).toBe(BASE_ORB_COUNT + 2);

    // Trigger another upgrade screen to test Aegis Expander.
    sim.mode = 'upgrade';
    sim.relicChoices = ['aegis_expander', 'split_spark', 'micro_nova'];
    expect(sim.chooseRelic('aegis_expander')).toBe(true);
    expect(sim.player.carriageWidth).toBeGreaterThan(BASE_CARRIAGE_WIDTH);
    expect(sim.player.coreHp).toBe(85);
  });

  it('staggers the Wave 5 Boss telegraph, triggers Victory on defeat, and continues Endless Wave 6', () => {
    const sim = new GameSimulation(55);
    sim.startGame(55);
    // Advance cleanly to Wave 5 viarelic choices.
    while (sim.wave < 5) {
      sim.mode = 'upgrade';
      sim.relicChoices = ['extra_orb', 'piercing_charge', 'micro_nova'];
      sim.chooseRelic(0);
    }

    const boss = sim.enemies.find((e) => e.kind === 'boss');
    expect(boss).toBeDefined();
    expect(boss!.telegraphing).toBe(true);

    // Remove escorts & wells to focus boss stagger test.
    sim.enemies = [boss!];
    sim.wells = [];
    sim.phase = 'flight';
    sim.orbs = [
      {
        id: 88,
        x: boss!.x,
        y: boss!.y + boss!.height * 0.5 + 14,
        vx: 0,
        vy: -600,
        radius: 7.5,
        speed: 600,
        damage: boss!.staggerThreshold + 5,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];
    const staggerEvents = stepFrames(sim, 6);
    expect(staggerEvents.some((e) => e.type === 'boss_stagger')).toBe(true);
    expect(boss!.telegraphing).toBe(false);

    // Finish boss -> victory.
    boss!.hp = 10;
    sim.phase = 'flight';
    sim.orbs = [
      {
        id: 89,
        x: boss!.x,
        y: boss!.y + boss!.height * 0.5 + 14,
        vx: 0,
        vy: -600,
        radius: 7.5,
        speed: 600,
        damage: 30,
        alive: true,
        bounces: 0,
        deflections: 0,
        flightTime: 0,
        slingshotCharged: false,
        deflectCharged: false,
        isSpark: false,
        hasSplit: false,
        lastWellId: null,
        pierceKill: false,
        trail: [],
      },
    ];
    const winEvents = stepFrames(sim, 6);
    expect(sim.mode).toBe('victory');
    expect(winEvents.some((e) => e.type === 'victory')).toBe(true);

    expect(sim.continueEndless()).toBe(true);
    expect(sim.wave).toBe(6);
    expect(sim.mode).toBe('playing');
    expect(sim.enemies.length).toBeGreaterThan(0);
  });

  it('triggers Game Over on lethal breach damage and resets cleanly on restart', () => {
    const sim = new GameSimulation(123);
    sim.startGame(123);
    sim.player.coreHp = 25;
    sim.wells = [];
    const breacher = createEnemyEntity(70, 'prism', 4, BREACH_ROW - 1, 1);
    breacher.y = rowToY(BREACH_ROW - 1);
    breacher.targetY = breacher.y;
    sim.enemies = [breacher];
    sim.score = 1234;
    sim.maxCombo = 9;
    sim.relics = { extra_orb: 2 };

    sim.step(1 / 60, { ...IDLE_INPUT, firePressed: true });
    const events = sim.step(1 / 60, { ...IDLE_INPUT, recallPressed: true });
    expect(events.some((e) => e.type === 'core_breach')).toBe(true);
    expect(events.some((e) => e.type === 'game_over')).toBe(true);
    expect(sim.mode).toBe('gameover');
    expect(sim.player.coreHp).toBe(0);

    // Clean restart resets all run state.
    sim.startGame(123);
    expect(sim.mode).toBe('playing');
    expect(sim.phase).toBe('aiming');
    expect(sim.wave).toBe(1);
    expect(sim.score).toBe(0);
    expect(sim.combo).toBe(0);
    expect(sim.maxCombo).toBe(0);
    expect(sim.player.coreHp).toBe(BASE_CORE_HP);
    expect(sim.player.baseOrbCount).toBe(BASE_ORB_COUNT);
    expect(sim.orbs).toHaveLength(0);
    expect(sim.pickups).toHaveLength(0);
    expect(Object.keys(sim.relics)).toHaveLength(0);
  });
});

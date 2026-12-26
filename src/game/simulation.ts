import {
  clamp,
  collideCircleBox,
  dist,
  ensureMinVerticalSpeed,
  lerp,
  normalize,
  rotateVec,
} from './math';
import { rollRelicChoices } from './relics';
import { Rng } from './rng';
import {
  ARENA_WIDTH,
  BASE_CARRIAGE_WIDTH,
  BASE_CORE_HP,
  BASE_ORB_COUNT,
  BASE_ORB_DAMAGE,
  BASE_ORB_RADIUS,
  BASE_ORB_SPEED,
  BREACH_ROW,
  DEFENSE_LINE_Y,
  type Enemy,
  type EnemyKind,
  type GameEvent,
  type GameMode,
  GRID_COLS,
  type GravityWell,
  MAX_ACTIVE_ORBS,
  MAX_AIM_ANGLE,
  MAX_DEFLECTIONS,
  MAX_ORB_FLIGHT_TIME,
  MAX_SUBSTEP,
  MIN_AIM_ANGLE,
  type Orb,
  type PickupShard,
  type PlayerState,
  RAIL_Y,
  type RelicId,
  type SimInput,
  SPARK_ORB_RADIUS,
  type TrajectoryPreview,
  type TurnPhase,
  type Vec2,
  WALL_LEFT,
  WALL_RIGHT,
  WALL_TOP,
} from './types';
import { buildWave, colToX, createEnemyEntity, rowToY } from './waves';

const AIM_SWEEP_SPEED = 1.85;
const CARRIAGE_SPEED_FLIGHT = 540;
const CARRIAGE_SPEED_AIM = 175;
const ENEMY_TURN_DURATION = 0.36;
const BOSS_TURN_LIMIT = 12;

export class GameSimulation {
  mode: GameMode = 'title';
  phase: TurnPhase = 'aiming';
  wave = 1;
  waveTurn = 1;
  score = 0;
  combo = 0;
  maxCombo = 0;
  totalDefeated = 0;
  elapsedTime = 0;

  player: PlayerState;
  orbs: Orb[] = [];
  enemies: Enemy[] = [];
  wells: GravityWell[] = [];
  pickups: PickupShard[] = [];
  relics: Partial<Record<RelicId, number>> = {};
  relicChoices: RelicId[] = [];

  private rng: Rng;
  private entitySeq = 1;
  private shotsFiredThisTurn = 0;
  private enemyTurnTimer = 0;
  private events: GameEvent[] = [];
  private bossTurnCounter = 0;
  private previewWaveDone = false;

  constructor(seed = 20261226) {
    this.rng = new Rng(seed);
    this.player = this.createInitialPlayer();
    this.setupTitleBackdrop();
  }

  private nextId = (): number => {
    const id = this.entitySeq;
    this.entitySeq += 1;
    return id;
  };

  private createInitialPlayer(): PlayerState {
    return {
      x: ARENA_WIDTH * 0.5,
      aimAngle: -0.22,
      carriageWidth: BASE_CARRIAGE_WIDTH,
      coreHp: BASE_CORE_HP,
      maxCoreHp: BASE_CORE_HP,
      baseOrbCount: BASE_ORB_COUNT,
      baseOrbDamage: BASE_ORB_DAMAGE,
      baseOrbSpeed: BASE_ORB_SPEED,
      pulseCooldown: 0,
      pulseMaxCooldown: 2.0,
      pulseRadius: 155,
    };
  }

  private setupTitleBackdrop(): void {
    const blueprint = buildWave(1, this.rng, this.nextId);
    this.enemies = blueprint.enemies;
    this.wells = blueprint.wells;
    this.orbs = [];
    this.pickups = [];
    this.shotsFiredThisTurn = 0;
    this.previewWaveDone = true;
  }

  startGame(seed = 20261226): void {
    this.rng = new Rng(seed);
    this.entitySeq = 1;
    this.mode = 'playing';
    this.phase = 'aiming';
    this.wave = 1;
    this.waveTurn = 1;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalDefeated = 0;
    this.elapsedTime = 0;
    this.bossTurnCounter = 0;
    this.shotsFiredThisTurn = 0;
    this.enemyTurnTimer = 0;
    this.events = [];
    this.orbs = [];
    this.pickups = [];
    this.relics = {};
    this.relicChoices = [];
    this.player = this.createInitialPlayer();
    this.loadWave(1);
    this.previewWaveDone = false;
  }

  pauseToggle(): void {
    if (this.mode === 'playing') {
      this.mode = 'paused';
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
    }
  }

  returnToTitle(): void {
    this.mode = 'title';
    this.phase = 'aiming';
    this.shotsFiredThisTurn = 0;
    this.orbs = [];
    this.pickups = [];
    this.relicChoices = [];
    this.events = [];
    this.player = this.createInitialPlayer();
    if (!this.previewWaveDone || this.enemies.length === 0) {
      this.setupTitleBackdrop();
    }
  }

  chooseRelic(indexOrId: number | RelicId): boolean {
    if (this.mode !== 'upgrade') return false;
    const relicId =
      typeof indexOrId === 'number' ? this.relicChoices[indexOrId] : indexOrId;
    if (!relicId || !this.relicChoices.includes(relicId)) return false;

    const prev = this.relics[relicId] ?? 0;
    this.relics[relicId] = prev + 1;
    this.applyRelicStatEffects(relicId);
    this.emit({ type: 'relic_pick', relicId, stacks: prev + 1 });

    this.relicChoices = [];
    this.wave += 1;
    this.loadWave(this.wave);
    this.mode = 'playing';
    this.phase = 'aiming';
    return true;
  }

  continueEndless(): boolean {
    if (this.mode !== 'victory') return false;
    this.wave = Math.max(6, this.wave + 1);
    this.loadWave(this.wave);
    this.mode = 'playing';
    this.phase = 'aiming';
    return true;
  }

  getRelicStacks(id: RelicId): number {
    return this.relics[id] ?? 0;
  }

  getAmmoRemaining(): number {
    return Math.max(0, this.player.baseOrbCount - this.shotsFiredThisTurn);
  }

  getShotsFiredThisTurn(): number {
    return this.shotsFiredThisTurn;
  }

  getRemainingQueuedOrbs(): number {
    return this.getAmmoRemaining();
  }

  flushEvents(): GameEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(event: GameEvent): void {
    this.events.push(event);
  }

  private applyRelicStatEffects(id: RelicId): void {
    switch (id) {
      case 'extra_orb':
        this.player.baseOrbCount += 2;
        break;
      case 'piercing_charge':
        this.player.baseOrbDamage = Math.round(this.player.baseOrbDamage * 1.35);
        break;
      case 'gravity_amp':
        this.player.pulseRadius = Math.round(this.player.pulseRadius * 1.4);
        break;
      case 'aegis_expander':
        this.player.carriageWidth = Math.min(240, Math.round(this.player.carriageWidth * 1.38));
        this.player.coreHp = Math.min(this.player.maxCoreHp, this.player.coreHp + 25);
        break;
      case 'pulse_overclock':
        this.player.pulseMaxCooldown = Math.max(0.5, this.player.pulseMaxCooldown * 0.5);
        this.player.pulseCooldown = Math.min(this.player.pulseCooldown, this.player.pulseMaxCooldown);
        break;
      case 'chain_lightning':
      case 'micro_nova':
      case 'split_spark':
        break;
    }
  }

  private loadWave(waveNumber: number): void {
    const bp = buildWave(waveNumber, this.rng, this.nextId);
    this.enemies = bp.enemies;
    this.wells = bp.wells;
    this.orbs = [];
    this.pickups = [];
    this.shotsFiredThisTurn = 0;
    this.waveTurn = 1;
    this.bossTurnCounter = 0;
    this.player.pulseCooldown = 0;
  }

  step(rawDt: number, input: SimInput): GameEvent[] {
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05);
    this.elapsedTime += dt;

    for (const well of this.wells) {
      well.pulsePhase += dt * 2.2;
    }

    if (this.mode !== 'playing') {
      return this.flushEvents();
    }

    if (this.player.pulseCooldown > 0) {
      this.player.pulseCooldown = Math.max(0, this.player.pulseCooldown - dt);
    }

    for (const enemy of this.enemies) {
      if (enemy.flashTimer > 0) {
        enemy.flashTimer = Math.max(0, enemy.flashTimer - dt);
      }
      // Smoothly lerp positions during movement or recoil settling.
      enemy.x = lerp(enemy.x, enemy.targetX, Math.min(1, dt * 12));
      enemy.y = lerp(enemy.y, enemy.targetY, Math.min(1, dt * 12));
    }

    if (this.phase === 'aiming') {
      this.updateAiming(dt, input);
    } else if (this.phase === 'flight') {
      this.updateFlight(dt, input);
    } else if (this.phase === 'enemy_turn') {
      this.updateEnemyTurn(dt);
    }

    return this.flushEvents();
  }

  private updateAiming(dt: number, input: SimInput): void {
    const halfW = this.player.carriageWidth * 0.5;
    const minX = WALL_LEFT + halfW + 4;
    const maxX = WALL_RIGHT - halfW - 4;

    if (input.moveAxis !== 0) {
      this.player.x = clamp(this.player.x + input.moveAxis * CARRIAGE_SPEED_AIM * dt, minX, maxX);
    }

    if (input.pointerAim) {
      const originX = this.player.x;
      const originY = RAIL_Y - 14;
      const dx = input.pointerAim.x - originX;
      const dy = Math.min(-24, input.pointerAim.y - originY);
      const angle = Math.atan2(dx, -dy);
      this.player.aimAngle = clamp(angle, MIN_AIM_ANGLE, MAX_AIM_ANGLE);
    } else if (input.aimAxis !== 0) {
      this.player.aimAngle = clamp(
        this.player.aimAngle + input.aimAxis * AIM_SWEEP_SPEED * dt,
        MIN_AIM_ANGLE,
        MAX_AIM_ANGLE,
      );
    }

    if (input.recallPressed && this.shotsFiredThisTurn > 0) {
      this.shotsFiredThisTurn = this.player.baseOrbCount;
      this.onVolleyFinished();
      return;
    }

    if (input.firePressed) {
      this.fireSingleOrb();
    }
  }

  private fireSingleOrb(): void {
    if (this.getAmmoRemaining() <= 0) return;

    if (this.shotsFiredThisTurn === 0 && this.orbs.length === 0) {
      this.combo = 0;
    }

    this.shotsFiredThisTurn += 1;
    this.phase = 'flight';

    const angle = this.player.aimAngle;
    const originX = this.player.x + Math.sin(angle) * 18;
    const originY = RAIL_Y - 16 - Math.cos(angle) * 10;
    const speed = this.player.baseOrbSpeed;
    const vx = Math.sin(angle) * speed;
    const vy = -Math.cos(angle) * speed;

    this.orbs.push({
      id: this.nextId(),
      x: originX,
      y: originY,
      vx,
      vy,
      radius: BASE_ORB_RADIUS,
      speed,
      damage: this.player.baseOrbDamage,
      alive: true,
      bounces: 0,
      deflections: 0,
      flightTime: 0,
      slingshotCharged: false,
      deflectCharged: false,
      isSpark: false,
      hasSplit: false,
      lastWellId: null,
      pierceKill: this.getRelicStacks('piercing_charge') > 0,
      trail: [{ x: originX, y: originY }],
    });

    this.emit({ type: 'orb_launch', x: originX, y: originY, angle, isSpark: false });
  }

  private updateFlight(dt: number, input: SimInput): void {
    const halfW = this.player.carriageWidth * 0.5;
    const minX = WALL_LEFT + halfW + 4;
    const maxX = WALL_RIGHT - halfW - 4;
    const ammoLeft = this.getAmmoRemaining();

    if (input.moveAxis !== 0) {
      this.player.x = clamp(this.player.x + input.moveAxis * CARRIAGE_SPEED_FLIGHT * dt, minX, maxX);
    } else if (
      input.pointerAim &&
      (ammoLeft === 0 || input.pointerAim.y >= DEFENSE_LINE_Y - 24)
    ) {
      const targetX = clamp(input.pointerAim.x, minX, maxX);
      this.player.x = lerp(this.player.x, targetX, Math.min(1, dt * 11));
    }

    if (ammoLeft > 0) {
      if (input.pointerAim && input.pointerAim.y < RAIL_Y - 24) {
        const originX = this.player.x;
        const originY = RAIL_Y - 14;
        const dx = input.pointerAim.x - originX;
        const dy = Math.min(-24, input.pointerAim.y - originY);
        const angle = Math.atan2(dx, -dy);
        this.player.aimAngle = clamp(angle, MIN_AIM_ANGLE, MAX_AIM_ANGLE);
      } else if (input.aimAxis !== 0) {
        this.player.aimAngle = clamp(
          this.player.aimAngle + input.aimAxis * AIM_SWEEP_SPEED * dt,
          MIN_AIM_ANGLE,
          MAX_AIM_ANGLE,
        );
      }
    }

    if (input.recallPressed) {
      this.shotsFiredThisTurn = this.player.baseOrbCount;
      for (const orb of this.orbs) {
        orb.alive = false;
      }
      this.onVolleyFinished();
      return;
    }

    if (input.firePressed && ammoLeft > 0) {
      this.fireSingleOrb();
    }

    if (input.pulsePressed && this.orbs.length > 0 && this.player.pulseCooldown <= 0) {
      this.triggerGravityPulse();
    }

    const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
    const subDt = dt / steps;

    for (let s = 0; s < steps; s++) {
      this.stepOrbsPhysics(subDt);
      this.stepPickups(subDt);
    }

    // Record light ribbon trails once per outer frame.
    for (const orb of this.orbs) {
      if (!orb.alive) continue;
      orb.trail.push({ x: orb.x, y: orb.y });
      if (orb.trail.length > 9) {
        orb.trail.shift();
      }
    }

    this.orbs = this.orbs.filter((o) => o.alive);
    this.pickups = this.pickups.filter((p) => p.alive);

    if (this.enemies.length === 0) {
      this.handleWaveCleared();
      return;
    }

    if (this.orbs.length === 0) {
      if (this.getAmmoRemaining() > 0) {
        this.phase = 'aiming';
      } else {
        this.onVolleyFinished();
      }
    }
  }

  private triggerGravityPulse(): void {
    this.player.pulseCooldown = this.player.pulseMaxCooldown;
    const overclockStacks = this.getRelicStacks('pulse_overclock');
    const isOverclocked = overclockStacks > 0;
    const shockRadius = 95 + (overclockStacks - 1) * 28;
    const shockDamage = Math.max(
      6,
      Math.round(this.player.baseOrbDamage * (0.45 + 0.15 * Math.max(0, overclockStacks - 1))),
    );

    const pulseOriginX = this.player.x;
    const pulseOriginY = RAIL_Y - 12;
    this.emit({
      type: 'gravity_pulse',
      x: pulseOriginX,
      y: pulseOriginY,
      radius: this.player.pulseRadius,
      overclocked: isOverclocked,
    });

    for (const orb of this.orbs) {
      if (!orb.alive) continue;
      const target = this.findNearestEnemy(orb.x, orb.y, Infinity);
      if (target) {
        const dir = normalize(target.x - orb.x, target.y - orb.y);
        const cur = normalize(orb.vx, orb.vy);
        // Curve velocity smoothly toward the nearest enemy without snapping awkwardly.
        const blended = normalize(cur.x * 0.45 + dir.x * 0.55, cur.y * 0.45 + dir.y * 0.55);
        orb.vx = blended.x * orb.speed;
        orb.vy = blended.y * orb.speed;
      }

      if (isOverclocked) {
        this.emit({ type: 'nova_explosion', x: orb.x, y: orb.y, radius: shockRadius, chainDepth: 0, isMicro: true });
        this.applyRadialDamage(orb.x, orb.y, shockRadius, shockDamage, 0);
      }
    }
  }

  private stepOrbsPhysics(dt: number): void {
    const gravAmpStacks = this.getRelicStacks('gravity_amp');
    const aegisStacks = this.getRelicStacks('aegis_expander');
    const deflectHalfW = this.player.carriageWidth * 0.5;

    for (let i = 0; i < this.orbs.length; i++) {
      const orb = this.orbs[i];
      if (!orb.alive) continue;

      orb.flightTime += dt;
      if (orb.flightTime > MAX_ORB_FLIGHT_TIME) {
        orb.alive = false;
        continue;
      }

      // Gravity well orbital bending & slingshot charging.
      for (const well of this.wells) {
        const dx = well.x - orb.x;
        const dy = well.y - orb.y;
        const dSq = dx * dx + dy * dy;
        const infR = well.influenceRadius;
        if (dSq < infR * infR && dSq > 16) {
          const d = Math.sqrt(dSq);
          const falloff = 1 - d / infR;
          const accel = well.strength * (0.45 + falloff * 1.45);
          orb.vx += (dx / d) * accel * dt;
          orb.vy += (dy / d) * accel * dt;

          // Keep speed strictly normalized while bending direction.
          const norm = normalize(orb.vx, orb.vy);
          orb.vx = norm.x * orb.speed;
          orb.vy = norm.y * orb.speed;

          if (!orb.slingshotCharged && d < well.radius + 54) {
            orb.slingshotCharged = true;
            orb.lastWellId = well.id;
            const bonusMult = gravAmpStacks > 0 ? 1.65 + (gravAmpStacks - 1) * 0.35 : 1.25;
            orb.damage = Math.round(orb.damage * bonusMult);
            this.emit({
              type: 'slingshot_charge',
              x: orb.x,
              y: orb.y,
              wellX: well.x,
              wellY: well.y,
              amplified: gravAmpStacks > 0,
            });
          }
        }
      }

      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      // Wall collisions.
      let bouncedWall = false;
      if (orb.x - orb.radius < WALL_LEFT) {
        orb.x = WALL_LEFT + orb.radius;
        orb.vx = Math.abs(orb.vx);
        bouncedWall = true;
      } else if (orb.x + orb.radius > WALL_RIGHT) {
        orb.x = WALL_RIGHT - orb.radius;
        orb.vx = -Math.abs(orb.vx);
        bouncedWall = true;
      }
      if (orb.y - orb.radius < WALL_TOP) {
        orb.y = WALL_TOP + orb.radius;
        orb.vy = Math.abs(orb.vy);
        bouncedWall = true;
      }

      if (bouncedWall) {
        const guarded = ensureMinVerticalSpeed(orb.vx, orb.vy, orb.speed);
        orb.vx = guarded.x;
        orb.vy = guarded.y;
        this.registerBounce(orb);
        this.emit({ type: 'wall_bounce', x: orb.x, y: orb.y, combo: this.combo });
      }

      // Bottom Aegis Deflector Carriage catch & redirect.
      if (
        orb.vy > 0 &&
        orb.deflections < MAX_DEFLECTIONS &&
        orb.y + orb.radius >= RAIL_Y - 12 &&
        orb.y - orb.radius <= RAIL_Y + 12 &&
        Math.abs(orb.x - this.player.x) <= deflectHalfW + orb.radius * 0.65
      ) {
        const offset = clamp((orb.x - this.player.x) / deflectHalfW, -1, 1);
        const angle = offset * 1.12;
        orb.x = clamp(orb.x, WALL_LEFT + orb.radius, WALL_RIGHT - orb.radius);
        orb.y = RAIL_Y - 12 - orb.radius;
        orb.vx = Math.sin(angle) * orb.speed;
        orb.vy = -Math.cos(angle) * orb.speed;
        orb.deflections += 1;
        this.combo += 1;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;

        let gainedBonus = false;
        if (aegisStacks > 0 && !orb.deflectCharged) {
          orb.deflectCharged = true;
          orb.damage = Math.round(orb.damage * (1.5 + (aegisStacks - 1) * 0.25));
          gainedBonus = true;
        }
        this.registerBounce(orb);
        this.emit({
          type: 'deflector_bounce',
          x: orb.x,
          y: RAIL_Y - 12,
          deflections: orb.deflections,
          bonusDamage: gainedBonus,
        });
        continue;
      }

      if (orb.y - orb.radius > RAIL_Y + 26) {
        orb.alive = false;
        continue;
      }

      // Enemy collisions.
      for (let eIdx = 0; eIdx < this.enemies.length; eIdx++) {
        const enemy = this.enemies[eIdx];
        if (!enemy || enemy.hp <= 0) continue;

        const hit = collideCircleBox(
          orb.x,
          orb.y,
          orb.radius,
          enemy.x,
          enemy.y,
          enemy.width,
          enemy.height,
        );
        if (!hit.hit) continue;

        const wasShieldBlocked =
          enemy.kind === 'bastion' &&
          enemy.shieldHp > 0 &&
          hit.ny > 0.35;

        const damage = this.damageEnemy(enemy, orb.damage, wasShieldBlocked, hit.contactX, hit.contactY, 0);

        if (this.getRelicStacks('split_spark') > 0 && !orb.isSpark && !orb.hasSplit) {
          orb.hasSplit = true;
          this.spawnSplitSpark(orb);
        }

        const lethalPierce = orb.pierceKill && enemy.hp <= 0 && damage > 0;
        if (!lethalPierce) {
          orb.x += hit.nx * (hit.overlap + 0.5);
          orb.y += hit.ny * (hit.overlap + 0.5);
          const dot = orb.vx * hit.nx + orb.vy * hit.ny;
          if (dot < 0) {
            orb.vx = orb.vx - 2 * dot * hit.nx;
            orb.vy = orb.vy - 2 * dot * hit.ny;
          }
          const guarded = ensureMinVerticalSpeed(orb.vx, orb.vy, orb.speed);
          orb.vx = guarded.x;
          orb.vy = guarded.y;
          this.registerBounce(orb);
          break;
        }
      }
    }

    this.enemies = this.enemies.filter((e) => e.hp > 0);
  }

  private registerBounce(orb: Orb): void {
    orb.bounces += 1;
    const arcStacks = this.getRelicStacks('chain_lightning');
    if (arcStacks > 0 && orb.bounces % 3 === 0) {
      const target = this.findNearestEnemy(orb.x, orb.y, 165);
      if (target) {
        const zapDmg = Math.max(
          5,
          Math.round(orb.damage * (0.65 + (arcStacks - 1) * 0.25)),
        );
        this.emit({
          type: 'chain_lightning',
          x1: orb.x,
          y1: orb.y,
          x2: target.x,
          y2: target.y,
          damage: zapDmg,
        });
        this.damageEnemy(target, zapDmg, false, target.x, target.y, 0);
      }
    }
  }

  private spawnSplitSpark(parent: Orb): void {
    const aliveCount = this.orbs.filter((o) => o.alive).length;
    if (aliveCount >= MAX_ACTIVE_ORBS) return;

    const splitStacks = this.getRelicStacks('split_spark');
    const copies = Math.min(splitStacks, MAX_ACTIVE_ORBS - aliveCount);
    const baseDamage = Math.max(5, Math.round(parent.damage * 0.45));

    for (let i = 0; i < copies; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      const rotated = rotateVec(parent.vx, parent.vy, sign * 0.49);
      const norm = normalize(rotated.x, rotated.y);
      const sparkSpeed = parent.speed * 1.03;
      this.orbs.push({
        id: this.nextId(),
        x: parent.x,
        y: parent.y,
        vx: norm.x * sparkSpeed,
        vy: norm.y * sparkSpeed,
        radius: SPARK_ORB_RADIUS,
        speed: sparkSpeed,
        damage: baseDamage,
        alive: true,
        bounces: 0,
        deflections: parent.deflections,
        flightTime: 0,
        slingshotCharged: parent.slingshotCharged,
        deflectCharged: parent.deflectCharged,
        isSpark: true,
        hasSplit: true,
        lastWellId: parent.lastWellId,
        pierceKill: false,
        trail: [{ x: parent.x, y: parent.y }],
      });
      this.emit({ type: 'orb_launch', x: parent.x, y: parent.y, angle: Math.atan2(norm.x, -norm.y), isSpark: true });
    }
  }

  private damageEnemy(
    enemy: Enemy,
    rawDamage: number,
    hitShield: boolean,
    contactX: number,
    contactY: number,
    chainDepth: number,
  ): number {
    if (enemy.hp <= 0) return 0;

    let applied = Math.max(1, Math.round(rawDamage));
    enemy.flashTimer = 0.12;

    if (hitShield && enemy.shieldHp > 0) {
      const shieldDamage = Math.max(1, Math.round(applied * 0.55));
      enemy.shieldHp = Math.max(0, enemy.shieldHp - shieldDamage);
      const chip = Math.max(1, Math.round(applied * 0.25));
      enemy.hp = Math.max(0, enemy.hp - chip);
      this.emit({
        type: 'shield_block',
        enemyId: enemy.id,
        x: contactX,
        y: contactY,
        damage: shieldDamage,
      });
      applied = chip;
    } else {
      enemy.hp = Math.max(0, enemy.hp - applied);
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.emit({
        type: 'enemy_hit',
        enemyId: enemy.id,
        kind: enemy.kind,
        x: contactX,
        y: contactY,
        damage: applied,
        combo: this.combo,
        critical: applied >= this.player.baseOrbDamage * 1.4,
      });
    }

    // Boss stagger check while charging its beam telegraph.
    if (enemy.kind === 'boss' && enemy.telegraphing && enemy.hp > 0) {
      enemy.staggerAccum += applied;
      if (enemy.staggerAccum >= enemy.staggerThreshold) {
        enemy.telegraphing = false;
        enemy.staggerAccum = 0;
        this.emit({ type: 'boss_stagger', x: enemy.x, y: enemy.y });
        this.emit({ type: 'hitstop', duration: 0.055, trauma: 0.6 });
      }
    }

    // Boss summons 2 escorts once below 50% HP.
    if (enemy.kind === 'boss' && !enemy.summonedAdds && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.summonedAdds = true;
      const escortScale = 1 + 0.18 * (this.wave - 1);
      this.enemies.push(createEnemyEntity(this.nextId(), 'nova', 1, 2, escortScale));
      this.enemies.push(createEnemyEntity(this.nextId(), 'bastion', 7, 2, escortScale));
    }

    if (enemy.hp <= 0) {
      this.onEnemyDestroyed(enemy, chainDepth);
    }

    return applied;
  }

  private onEnemyDestroyed(enemy: Enemy, chainDepth: number): void {
    this.totalDefeated += 1;
    const basePoints: Record<EnemyKind, number> = {
      prism: 100,
      bastion: 160,
      nova: 150,
      weaver: 180,
      turret: 200,
      boss: 1500,
    };
    const counterSnipe = (enemy.kind === 'turret' || enemy.kind === 'boss') && enemy.telegraphing;
    const comboMult = 1 + Math.min(3.0, this.combo * 0.1);
    const snipeBonus = counterSnipe ? 150 : 0;
    const scoreGain = Math.round(basePoints[enemy.kind] * comboMult) + snipeBonus;
    this.score += scoreGain;

    this.emit({
      type: 'enemy_destroy',
      enemyId: enemy.id,
      kind: enemy.kind,
      x: enemy.x,
      y: enemy.y,
      scoreGain,
      combo: this.combo,
      counterSnipe,
    });

    if (enemy.kind === 'boss') {
      this.emit({ type: 'hitstop', duration: 0.08, trauma: 1.0 });
    } else if (this.combo >= 8 || counterSnipe) {
      this.emit({ type: 'hitstop', duration: 0.032, trauma: 0.45 });
    }

    // 20% chance to drop a catchable Core Heal or Pulse Reset shard.
    if (enemy.kind !== 'boss' && this.rng.next() < 0.2) {
      const kind = this.player.coreHp < this.player.maxCoreHp && this.rng.next() < 0.7 ? 'heal' : 'charge';
      this.pickups.push({
        id: this.nextId(),
        x: enemy.x,
        y: enemy.y,
        vy: 145,
        radius: 10,
        kind,
        value: kind === 'heal' ? 8 : 0,
        alive: true,
      });
    }

    // Chain explosions for Nova cores.
    if (enemy.kind === 'nova' && chainDepth < 5) {
      const radius = 148;
      const blastDmg = Math.max(18, Math.round(this.player.baseOrbDamage * 1.9));
      this.emit({
        type: 'nova_explosion',
        x: enemy.x,
        y: enemy.y,
        radius,
        chainDepth,
        isMicro: false,
      });
      this.emit({ type: 'hitstop', duration: 0.045, trauma: 0.65 });
      this.applyRadialDamage(enemy.x, enemy.y, radius, blastDmg, chainDepth + 1);
    }

    // Volatile Catalyst relic micro-nova.
    const microStacks = this.getRelicStacks('micro_nova');
    if (microStacks > 0 && chainDepth < 4) {
      const microR = 78 + (microStacks - 1) * 18;
      const microDmg = Math.max(6, Math.round(this.player.baseOrbDamage * (0.45 + (microStacks - 1) * 0.25)));
      this.emit({
        type: 'nova_explosion',
        x: enemy.x,
        y: enemy.y,
        radius: microR,
        chainDepth,
        isMicro: true,
      });
      this.applyRadialDamage(enemy.x, enemy.y, microR, microDmg, chainDepth + 1);
    }
  }

  private applyRadialDamage(
    x: number,
    y: number,
    radius: number,
    damage: number,
    chainDepth: number,
  ): void {
    const snapshot = this.enemies.slice();
    for (const target of snapshot) {
      if (target.hp <= 0) continue;
      if (dist(x, y, target.x, target.y) <= radius + Math.max(target.width, target.height) * 0.35) {
        this.damageEnemy(target, damage, false, target.x, target.y, chainDepth);
      }
    }
  }

  private stepPickups(dt: number): void {
    const halfW = this.player.carriageWidth * 0.5;
    for (const p of this.pickups) {
      if (!p.alive) continue;
      p.y += p.vy * dt;
      if (
        p.y + p.radius >= RAIL_Y - 12 &&
        p.y - p.radius <= RAIL_Y + 14 &&
        Math.abs(p.x - this.player.x) <= halfW + p.radius
      ) {
        p.alive = false;
        if (p.kind === 'heal') {
          this.player.coreHp = Math.min(this.player.maxCoreHp, this.player.coreHp + p.value);
        } else {
          this.player.pulseCooldown = 0;
        }
        this.emit({ type: 'pickup_collect', x: p.x, y: p.y, kind: p.kind, value: p.value });
      } else if (p.y > RAIL_Y + 34) {
        p.alive = false;
      }
    }
  }

  private onVolleyFinished(): void {
    if (this.enemies.length === 0) {
      this.handleWaveCleared();
      return;
    }

    this.phase = 'enemy_turn';
    this.enemyTurnTimer = ENEMY_TURN_DURATION;
    this.resolveEnemyTurnActions();
  }

  private resolveEnemyTurnActions(): void {
    // 1. Resolve active telegraphed attacks (turrets and boss beam).
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      if (enemy.kind === 'turret' && enemy.telegraphing) {
        const dmg = 10 + Math.floor((this.wave - 1) * 1.5);
        this.player.coreHp = Math.max(0, this.player.coreHp - dmg);
        enemy.telegraphing = false;
        enemy.turretCooldown = 1;
        this.emit({ type: 'turret_fire', x: enemy.x, y: enemy.y, damage: dmg });
      } else if (enemy.kind === 'boss') {
        this.bossTurnCounter += 1;
        if (enemy.telegraphing) {
          const dmg = 22;
          this.player.coreHp = Math.max(0, this.player.coreHp - dmg);
          enemy.telegraphing = false;
          enemy.staggerAccum = 0;
          this.emit({ type: 'boss_beam', x: enemy.x, y: enemy.y, damage: dmg });
        } else if (this.bossTurnCounter >= BOSS_TURN_LIMIT) {
          const overloadDmg = 20;
          this.player.coreHp = Math.max(0, this.player.coreHp - overloadDmg);
          this.bossTurnCounter = 0;
          this.emit({ type: 'boss_beam', x: enemy.x, y: enemy.y, damage: overloadDmg });
        }
      }
    }

    // 2. Advance non-boss enemies down one row & perform Weaver lateral shift + heal.
    const occupied = new Set<string>(
      this.enemies.filter((e) => e.kind !== 'boss').map((e) => `${e.col},${e.row}`),
    );

    for (const enemy of this.enemies) {
      if (enemy.hp <= 0 || enemy.kind === 'boss') continue;
      occupied.delete(`${enemy.col},${enemy.row}`);

      if (enemy.kind === 'weaver') {
        // Heal nearby damaged allies before phase-shifting laterally.
        for (const ally of this.enemies) {
          if (ally.id === enemy.id || ally.hp <= 0 || ally.hp >= ally.maxHp) continue;
          if (Math.abs(ally.col - enemy.col) <= 1 && Math.abs(ally.row - enemy.row) <= 1) {
            const heal = Math.min(ally.maxHp - ally.hp, 6);
            if (heal > 0) {
              ally.hp += heal;
              this.emit({ type: 'enemy_heal', x: ally.x, y: ally.y, amount: heal });
            }
          }
        }
        const preferred = this.waveTurn % 2 === 0 ? 1 : -1;
        const candidates = [preferred, -preferred];
        for (const delta of candidates) {
          const nextCol = enemy.col + delta;
          if (
            nextCol >= 0 &&
            nextCol < GRID_COLS &&
            !occupied.has(`${nextCol},${enemy.row}`) &&
            !occupied.has(`${nextCol},${enemy.row + 1}`)
          ) {
            enemy.col = nextCol;
            enemy.targetX = colToX(enemy.col);
            break;
          }
        }
      }

      enemy.row += 1;
      enemy.targetY = rowToY(enemy.row);
      occupied.add(`${enemy.col},${enemy.row}`);
    }

    // 3. Check breach collisions at the defense line.
    for (const enemy of this.enemies) {
      if (enemy.kind !== 'boss' && enemy.row >= BREACH_ROW) {
        const breachDmg = 25;
        this.player.coreHp = Math.max(0, this.player.coreHp - breachDmg);
        enemy.hp = 0;
        this.emit({ type: 'core_breach', x: enemy.x, y: enemy.targetY, damage: breachDmg });
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // 4. Arm next turn telegraphs.
    for (const enemy of this.enemies) {
      if (enemy.kind === 'turret') {
        if (enemy.turretCooldown > 0) {
          enemy.turretCooldown -= 1;
        } else {
          enemy.telegraphing = true;
        }
      } else if (enemy.kind === 'boss') {
        enemy.telegraphing = this.waveTurn % 2 === 1;
        enemy.staggerAccum = 0;
      } else if (enemy.row === BREACH_ROW - 1) {
        enemy.telegraphing = true;
      }
    }

    this.waveTurn += 1;

    if (this.player.coreHp <= 0) {
      this.player.coreHp = 0;
      this.mode = 'gameover';
      this.emit({ type: 'game_over', score: this.score, wave: this.wave });
    }
  }

  private updateEnemyTurn(dt: number): void {
    this.enemyTurnTimer -= dt;
    if (this.enemyTurnTimer <= 0 && this.mode === 'playing') {
      if (this.enemies.length === 0) {
        this.handleWaveCleared();
      } else {
        this.shotsFiredThisTurn = 0;
        this.phase = 'aiming';
      }
    }
  }

  private handleWaveCleared(): void {
    this.orbs = [];
    this.pickups = [];
    this.shotsFiredThisTurn = 0;
    const bonus = 250 * this.wave;
    this.score += bonus;
    this.emit({ type: 'wave_clear', wave: this.wave, bonus });

    if (this.wave === 5) {
      this.mode = 'victory';
      this.emit({ type: 'victory', score: this.score, wave: this.wave });
      return;
    }

    this.relicChoices = rollRelicChoices(this.rng, this.relics, 3);
    this.mode = 'upgrade';
  }

  private findNearestEnemy(x: number, y: number, maxRange: number): Enemy | null {
    let best: Enemy | null = null;
    let bestDist = maxRange;
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      const d = dist(x, y, enemy.x, enemy.y);
      if (d < bestDist) {
        bestDist = d;
        best = enemy;
      }
    }
    return best;
  }

  /**
   * Simulates a ghost orb using the same wall + gravity-well physics for accurate aim previews.
   */
  computeTrajectoryPreview(maxSteps = 46): TrajectoryPreview {
    let gx = this.player.x + Math.sin(this.player.aimAngle) * 18;
    let gy = RAIL_Y - 16 - Math.cos(this.player.aimAngle) * 10;
    let vx = Math.sin(this.player.aimAngle) * this.player.baseOrbSpeed;
    let vy = -Math.cos(this.player.aimAngle) * this.player.baseOrbSpeed;
    const dt = 0.016;
    const points: Vec2[] = [{ x: gx, y: gy }];
    let slingshot = false;
    let hitEnemyId: number | null = null;

    for (let i = 0; i < maxSteps; i++) {
      for (const well of this.wells) {
        const dx = well.x - gx;
        const dy = well.y - gy;
        const dSq = dx * dx + dy * dy;
        const infR = well.influenceRadius;
        if (dSq < infR * infR && dSq > 16) {
          const d = Math.sqrt(dSq);
          const falloff = 1 - d / infR;
          const accel = well.strength * (0.45 + falloff * 1.45);
          vx += (dx / d) * accel * dt;
          vy += (dy / d) * accel * dt;
          const norm = normalize(vx, vy);
          vx = norm.x * this.player.baseOrbSpeed;
          vy = norm.y * this.player.baseOrbSpeed;
          if (d < well.radius + 54) {
            slingshot = true;
          }
        }
      }

      gx += vx * dt;
      gy += vy * dt;

      if (gx - BASE_ORB_RADIUS < WALL_LEFT) {
        gx = WALL_LEFT + BASE_ORB_RADIUS;
        vx = Math.abs(vx);
      } else if (gx + BASE_ORB_RADIUS > WALL_RIGHT) {
        gx = WALL_RIGHT - BASE_ORB_RADIUS;
        vx = -Math.abs(vx);
      }
      if (gy - BASE_ORB_RADIUS < WALL_TOP) {
        gy = WALL_TOP + BASE_ORB_RADIUS;
        vy = Math.abs(vy);
      }

      points.push({ x: gx, y: gy });

      for (const enemy of this.enemies) {
        const hit = collideCircleBox(
          gx,
          gy,
          BASE_ORB_RADIUS,
          enemy.x,
          enemy.y,
          enemy.width,
          enemy.height,
        );
        if (hit.hit) {
          hitEnemyId = enemy.id;
          return { points, hitEnemyId, slingshot };
        }
      }

      if (gy > RAIL_Y) {
        break;
      }
    }

    return { points, hitEnemyId, slingshot };
  }
}

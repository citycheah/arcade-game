import type { GameSimulation } from '../game/simulation';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BREACH_ROW,
  DEFENSE_LINE_Y,
  type Enemy,
  type GravityWell,
  type Orb,
  RAIL_Y,
  WALL_LEFT,
  WALL_RIGHT,
  WALL_TOP,
} from '../game/types';
import type { JuiceManager } from './particles';

interface Star {
  x: number;
  y: number;
  size: number;
  speed: number;
  alpha: number;
  tint: string;
}

export class CanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stars: Star[] = [];
  private cssWidth = ARENA_WIDTH;
  private cssHeight = ARENA_HEIGHT;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize Canvas 2D context.');
    }
    this.ctx = context;
    this.seedStars();
    this.resize();
  }

  private seedStars(): void {
    const tints = ['#cbd5e1', '#bae6fd', '#fde68a', '#94a3b8'];
    let seed = 9001;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    this.stars = Array.from({ length: 110 }, (_, i) => {
      const layer = i % 3;
      return {
        x: rand() * ARENA_WIDTH,
        y: rand() * ARENA_HEIGHT,
        size: 0.9 + layer * 0.65,
        speed: 4 + layer * 7,
        alpha: 0.18 + layer * 0.16,
        tint: tints[Math.floor(rand() * tints.length)],
      };
    });
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.cssWidth = w;
    this.cssHeight = h;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scaleX = w / ARENA_WIDTH;
    const scaleY = h / ARENA_HEIGHT;
    this.scale = Math.min(scaleX, scaleY);
    this.offsetX = (w - ARENA_WIDTH * this.scale) * 0.5;
    this.offsetY = (h - ARENA_HEIGHT * this.scale) * 0.5;
  }

  clientToArena(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    return {
      x: (localX - this.offsetX) / Math.max(this.scale, 0.001),
      y: (localY - this.offsetY) / Math.max(this.scale, 0.001),
    };
  }

  render(sim: GameSimulation, juice: JuiceManager): void {
    const ctx = this.ctx;

    // Clear full viewport surface in deep obsidian.
    ctx.fillStyle = '#060a13';
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    const shake = juice.getShakeOffset();

    ctx.save();
    ctx.translate(this.offsetX + shake.x * this.scale, this.offsetY + (shake.y + juice.recoilY) * this.scale);
    ctx.scale(this.scale, this.scale);

    this.drawBackdrop(ctx, sim.elapsedTime);
    this.drawArenaFrame(ctx, sim);
    this.drawGravityWells(ctx, sim.wells, sim.elapsedTime);

    if (
      sim.mode === 'playing' &&
      sim.phase !== 'enemy_turn' &&
      sim.getAmmoRemaining() > 0
    ) {
      this.drawTrajectoryPreview(ctx, sim);
    }

    this.drawEnemyTelegraphs(ctx, sim);
    this.drawEnemies(ctx, sim.enemies, sim.elapsedTime);
    this.drawOnboardingCallouts(ctx, sim);
    this.drawPickups(ctx, sim);
    this.drawOrbs(ctx, sim.orbs);
    this.drawPlayerCarriage(ctx, sim);
    this.drawJuiceEffects(ctx, juice);

    if (juice.dangerFlash > 0.01) {
      const grad = ctx.createRadialGradient(
        ARENA_WIDTH * 0.5,
        RAIL_Y,
        120,
        ARENA_WIDTH * 0.5,
        ARENA_HEIGHT * 0.5,
        ARENA_WIDTH * 0.65,
      );
      grad.addColorStop(0, `rgba(251, 113, 133, 0)`);
      grad.addColorStop(1, `rgba(251, 113, 133, ${juice.dangerFlash * 0.42})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    }

    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, t: number): void {
    // Rich obsidian radial wash with subtle amber & cyan deep-space nebulae (no purple, no grid).
    const base = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    base.addColorStop(0, '#070d1b');
    base.addColorStop(0.55, '#091122');
    base.addColorStop(1, '#050912');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    const nebula1 = ctx.createRadialGradient(230, 175, 20, 230, 175, 340);
    nebula1.addColorStop(0, 'rgba(34, 211, 238, 0.08)');
    nebula1.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = nebula1;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    const nebula2 = ctx.createRadialGradient(750, 320, 30, 750, 320, 360);
    nebula2.addColorStop(0, 'rgba(245, 158, 11, 0.075)');
    nebula2.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = nebula2;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Subtle parallax stars.
    for (const s of this.stars) {
      const py = (s.y + t * s.speed) % ARENA_HEIGHT;
      const twinkle = 0.78 + 0.22 * Math.sin(t * 2.1 + s.x);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x, py, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawArenaFrame(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    const innerW = WALL_RIGHT - WALL_LEFT;
    const innerH = RAIL_Y + 26 - WALL_TOP;

    // Inner arena vignette surface.
    ctx.fillStyle = 'rgba(12, 20, 36, 0.56)';
    ctx.fillRect(WALL_LEFT, WALL_TOP, innerW, innerH);

    // Outer metallic bevel walls (left, top, right).
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(WALL_LEFT, RAIL_Y + 22);
    ctx.lineTo(WALL_LEFT, WALL_TOP);
    ctx.lineTo(WALL_RIGHT, WALL_TOP);
    ctx.lineTo(WALL_RIGHT, RAIL_Y + 22);
    ctx.stroke();

    // Inner cyan specular highlight along bumper walls.
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(WALL_LEFT + 2, RAIL_Y + 18);
    ctx.lineTo(WALL_LEFT + 2, WALL_TOP + 2);
    ctx.lineTo(WALL_RIGHT - 2, WALL_TOP + 2);
    ctx.lineTo(WALL_RIGHT - 2, RAIL_Y + 18);
    ctx.stroke();

    // Breach danger zone check.
    const nearBreach = sim.enemies.some((e) => e.kind !== 'boss' && e.row >= BREACH_ROW - 2);
    const criticalBreach = sim.enemies.some((e) => e.kind !== 'boss' && e.row >= BREACH_ROW - 1);
    const pulse = 0.55 + 0.45 * Math.sin(sim.elapsedTime * (criticalBreach ? 9 : 3.5));

    ctx.save();
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = criticalBreach ? 2.6 : 1.75;
    ctx.strokeStyle = criticalBreach
      ? `rgba(251, 113, 133, ${0.55 + 0.4 * pulse})`
      : nearBreach
        ? `rgba(245, 158, 11, ${0.38 + 0.3 * pulse})`
        : 'rgba(148, 163, 184, 0.22)';
    ctx.beginPath();
    ctx.moveTo(WALL_LEFT + 6, DEFENSE_LINE_Y);
    ctx.lineTo(WALL_RIGHT - 6, DEFENSE_LINE_Y);
    ctx.stroke();
    ctx.restore();

    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = criticalBreach ? '#fb7185' : 'rgba(148, 163, 184, 0.5)';
    ctx.textAlign = 'left';
    ctx.fillText('DEFENSE LINE', WALL_LEFT + 12, DEFENSE_LINE_Y - 7);

    // Subtle deflector rail track.
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(WALL_LEFT + 16, RAIL_Y);
    ctx.lineTo(WALL_RIGHT - 16, RAIL_Y);
    ctx.stroke();
  }

  private drawGravityWells(ctx: CanvasRenderingContext2D, wells: GravityWell[], t: number): void {
    for (const well of wells) {
      const infR = well.influenceRadius;
      const grad = ctx.createRadialGradient(well.x, well.y, well.radius * 0.4, well.x, well.y, infR);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.36)');
      grad.addColorStop(0.28, 'rgba(34, 211, 238, 0.14)');
      grad.addColorStop(0.75, 'rgba(34, 211, 238, 0.035)');
      grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(well.x, well.y, infR, 0, Math.PI * 2);
      ctx.fill();

      // Outer influence boundary.
      ctx.save();
      ctx.setLineDash([5, 9]);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.24)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(well.x, well.y, infR, t * 0.35, t * 0.35 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Swirling accretion disc arcs.
      for (let i = 0; i < 3; i++) {
        const a = t * (1.2 + i * 0.35) + well.pulsePhase + (i * Math.PI * 2) / 3;
        const arcR = well.radius + 14 + i * 16;
        ctx.strokeStyle = i === 0 ? 'rgba(251, 191, 36, 0.55)' : 'rgba(34, 211, 238, 0.34)';
        ctx.lineWidth = i === 0 ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(well.x, well.y, arcR, a, a + 1.15);
        ctx.stroke();
      }

      // Event horizon core.
      ctx.fillStyle = '#03060d';
      ctx.beginPath();
      ctx.arc(well.x, well.y, well.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Slingshot sweet-spot ring.
      const pulse = 0.5 + 0.5 * Math.sin(well.pulsePhase * 2);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.18 + pulse * 0.2})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(well.x, well.y, well.radius + 50, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawTrajectoryPreview(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    const preview = sim.computeTrajectoryPreview(46);
    if (preview.points.length < 2) return;

    const accent = preview.slingshot ? '#fbbf24' : '#22d3ee';
    ctx.save();
    for (let i = 1; i < preview.points.length; i += 2) {
      const p = preview.points[i];
      const alpha = Math.max(0.12, 1 - i / preview.points.length);
      ctx.fillStyle = accent;
      ctx.globalAlpha = alpha * 0.85;
      ctx.beginPath();
      ctx.arc(p.x, p.y, i < 12 ? 3.1 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (preview.hitEnemyId !== null) {
      const last = preview.points[preview.points.length - 1];
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 11 + Math.sin(sim.elapsedTime * 10) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEnemyTelegraphs(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    const pulse = 0.5 + 0.5 * Math.sin(sim.elapsedTime * 12);
    for (const e of sim.enemies) {
      if (!e.telegraphing) continue;
      if (e.kind === 'turret' || e.kind === 'boss') {
        ctx.save();
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = `rgba(251, 113, 133, ${0.42 + pulse * 0.45})`;
        ctx.lineWidth = e.kind === 'boss' ? 4.5 : 2.2;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y + e.height * 0.45);
        ctx.lineTo(sim.player.x, RAIL_Y - 6);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, enemies: Enemy[], t: number): void {
    for (const e of enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);

      const hw = e.width * 0.5;
      const hh = e.height * 0.5;
      const isFlashing = e.flashTimer > 0;

      if (e.kind === 'prism') {
        this.drawHexPath(ctx, hw, hh);
        ctx.fillStyle = isFlashing ? '#e0f2fe' : '#0b253a';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = isFlashing ? '#ffffff' : '#22d3ee';
        ctx.stroke();

        // Inner prism facet.
        this.drawHexPath(ctx, hw * 0.62, hh * 0.56);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
        ctx.fill();
      } else if (e.kind === 'bastion') {
        this.drawOctagonPath(ctx, hw, hh);
        ctx.fillStyle = isFlashing ? '#fef3c7' : '#2b1e0a';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = isFlashing ? '#ffffff' : '#f59e0b';
        ctx.stroke();

        if (e.shieldHp > 0) {
          // Heavy directional bottom shield arc.
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-hw * 0.85, hh + 5);
          ctx.quadraticCurveTo(0, hh + 12, hw * 0.85, hh + 5);
          ctx.stroke();

          ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = '#fbbf24';
          ctx.textAlign = 'center';
          ctx.fillText(`SHIELD ${e.shieldHp}`, 0, hh + 21);
        }
      } else if (e.kind === 'nova') {
        const beat = 1 + 0.06 * Math.sin(t * 7 + e.id);
        ctx.scale(beat, beat);
        this.drawStarPath(ctx, 8, hw * 1.02, hw * 0.64);
        ctx.fillStyle = isFlashing ? '#ffe4e6' : '#35101c';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = isFlashing ? '#ffffff' : '#fb7185';
        ctx.stroke();
        ctx.fillStyle = 'rgba(251, 113, 133, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'weaver') {
        // Lateral phase chevrons.
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-hw - 4, -8);
        ctx.lineTo(-hw + 3, 0);
        ctx.lineTo(-hw - 4, 8);
        ctx.moveTo(hw + 4, -8);
        ctx.lineTo(hw - 3, 0);
        ctx.lineTo(hw + 4, 8);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, -hh);
        ctx.lineTo(hw * 0.92, 0);
        ctx.lineTo(0, hh);
        ctx.lineTo(-hw * 0.92, 0);
        ctx.closePath();
        ctx.fillStyle = isFlashing ? '#d1fae5' : '#082920';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = isFlashing ? '#ffffff' : '#34d399';
        ctx.stroke();
      } else if (e.kind === 'turret') {
        this.drawHexPath(ctx, hw, hh);
        ctx.fillStyle = isFlashing ? '#fef3c7' : '#2a1d0d';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = e.telegraphing ? '#fb7185' : '#fbbf24';
        ctx.stroke();

        // Cannon barrel pointing toward the player's Core.
        ctx.fillStyle = e.telegraphing ? '#fb7185' : '#f59e0b';
        ctx.fillRect(-5, hh - 4, 10, 13);
      } else if (e.kind === 'boss') {
        this.drawBoss(ctx, e, t, isFlashing);
      }

      // HP fracture lines for damaged regular enemies.
      if (e.kind !== 'boss' && e.hp < e.maxHp * 0.55) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-10, -hh + 6);
        ctx.lineTo(-2, -2);
        ctx.lineTo(6, 5);
        ctx.stroke();
      }

      // Remaining HP integer readout.
      if (e.kind !== 'boss') {
        ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${e.hp}`, 0, 1);

        if (e.telegraphing) {
          ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = '#fb7185';
          ctx.fillText('!', hw - 8, -hh + 10);
        }
      }

      ctx.restore();
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D, e: Enemy, t: number, flashing: boolean): void {
    const hw = e.width * 0.5;
    const hh = e.height * 0.5;

    // Rotating outer armor fins.
    ctx.save();
    ctx.rotate(Math.sin(t * 1.4) * 0.04);
    this.drawOctagonPath(ctx, hw + 6, hh + 4);
    ctx.strokeStyle = e.telegraphing ? 'rgba(251, 113, 133, 0.6)' : 'rgba(245, 158, 11, 0.48)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // Main citadel body.
    this.drawOctagonPath(ctx, hw, hh);
    ctx.fillStyle = flashing ? '#ffe4e6' : '#1b111c';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = flashing ? '#ffffff' : e.telegraphing ? '#fb7185' : '#f59e0b';
    ctx.stroke();

    // Singularity core eye.
    const pulse = 0.85 + 0.15 * Math.sin(t * 6);
    ctx.fillStyle = e.telegraphing ? 'rgba(251, 113, 133, 0.4)' : 'rgba(245, 158, 11, 0.35)';
    ctx.beginPath();
    ctx.arc(0, -2, 24 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#03060d';
    ctx.beginPath();
    ctx.arc(0, -2, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = e.telegraphing ? '#fb7185' : '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Boss HP label & bar.
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.fillText(`SINGULARITY SOVEREIGN  ${e.hp}/${e.maxHp}`, 0, -hh - 16);

    const barW = e.width;
    const hpRatio = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(-barW * 0.5, -hh - 11, barW, 6);
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(-barW * 0.5, -hh - 11, barW * hpRatio, 6);

    // Stagger gauge while charging beam.
    if (e.telegraphing && e.staggerThreshold > 0) {
      const stRatio = Math.min(1, e.staggerAccum / e.staggerThreshold);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(-barW * 0.4, hh + 8, barW * 0.8, 7);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-barW * 0.4, hh + 8, barW * 0.8 * stRatio, 7);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('STAGGER TO CANCEL BEAM', 0, hh + 27);
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    for (const p of sim.pickups) {
      const color = p.kind === 'heal' ? '#34d399' : '#22d3ee';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(sim.elapsedTime * 3.2);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -p.radius);
      ctx.lineTo(p.radius, 0);
      ctx.lineTo(0, p.radius);
      ctx.lineTo(-p.radius, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawOrbs(ctx: CanvasRenderingContext2D, orbs: Orb[]): void {
    for (const orb of orbs) {
      const coreColor = orb.slingshotCharged
        ? '#fbbf24'
        : orb.deflectCharged
          ? '#34d399'
          : orb.isSpark
            ? '#67e8f9'
            : '#22d3ee';

      // Motion ribbon trail.
      if (orb.trail.length > 1) {
        ctx.save();
        for (let i = 1; i < orb.trail.length; i++) {
          const prev = orb.trail[i - 1];
          const cur = orb.trail[i];
          const t = i / orb.trail.length;
          ctx.strokeStyle = coreColor;
          ctx.globalAlpha = t * 0.55;
          ctx.lineWidth = orb.radius * 1.45 * t;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(cur.x, cur.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Outer energy halo.
      const glow = ctx.createRadialGradient(orb.x, orb.y, 1, orb.x, orb.y, orb.radius * 2.5);
      glow.addColorStop(0, coreColor);
      glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius * 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Solid white-hot center.
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawPlayerCarriage(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    const p = sim.player;
    const hw = p.carriageWidth * 0.5;
    const y = RAIL_Y - 6;

    ctx.save();
    ctx.translate(p.x, y);

    // Gravity Pulse cooldown ring around the carriage emitter.
    const readyRatio =
      p.pulseMaxCooldown > 0 ? 1 - p.pulseCooldown / p.pulseMaxCooldown : 1;
    const pulseReady = readyRatio >= 0.999;

    ctx.strokeStyle = pulseReady ? 'rgba(34, 211, 238, 0.72)' : 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 26, Math.PI, Math.PI + Math.PI * readyRatio);
    ctx.stroke();

    // Subtle bottom thruster glow.
    const thruster = ctx.createRadialGradient(0, 10, 2, 0, 12, 24);
    thruster.addColorStop(0, 'rgba(34, 211, 238, 0.55)');
    thruster.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = thruster;
    ctx.beginPath();
    ctx.arc(0, 10, 24, 0, Math.PI * 2);
    ctx.fill();

    // Main Aegis Deflector bar.
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = pulseReady ? '#22d3ee' : '#f59e0b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-hw, -8, p.carriageWidth, 16, 8);
    ctx.fill();
    ctx.stroke();

    // Inner bright rail strip.
    ctx.fillStyle = pulseReady ? '#67e8f9' : '#fbbf24';
    ctx.beginPath();
    ctx.roundRect(-hw * 0.76, -3, p.carriageWidth * 0.76, 6, 3);
    ctx.fill();

    // Launcher turret barrel whenever ammo remains in the current turn clip.
    if (sim.phase !== 'enemy_turn' && sim.getAmmoRemaining() > 0) {
      ctx.save();
      ctx.translate(0, -10);
      ctx.rotate(p.aimAngle);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(-3.5, -24, 7, 22);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(0, -24, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    // Orb ammo clip pips directly beneath the paddle bar.
    const totalAmmo = p.baseOrbCount;
    const ammoLeft = sim.getAmmoRemaining();
    if (sim.mode === 'playing' && totalAmmo > 0) {
      const pipSpacing = 12;
      const startX = p.x - ((totalAmmo - 1) * pipSpacing) * 0.5;
      const pipY = RAIL_Y + 17;
      for (let i = 0; i < totalAmmo; i++) {
        const filled = i < ammoLeft;
        ctx.beginPath();
        ctx.arc(startX + i * pipSpacing, pipY, filled ? 3.8 : 3.2, 0, Math.PI * 2);
        if (filled) {
          ctx.fillStyle = '#22d3ee';
          ctx.fill();
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }

    // Status cue directly beneath rail, clamped safely inside arena bounds.
    const cueX = Math.max(WALL_LEFT + 220, Math.min(WALL_RIGHT - 220, p.x));
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    if (sim.mode === 'playing') {
      if (sim.orbs.length === 0 && ammoLeft > 0) {
        ctx.fillStyle = 'rgba(103, 232, 249, 0.9)';
        ctx.fillText(
          `CLIP ${ammoLeft}/${totalAmmo} · A/D: MOVE BOARD · MOUSE: AIM · CLICK/SPACE: FIRE 1 ORB`,
          cueX,
          RAIL_Y + 38,
        );
      } else if (sim.orbs.length > 0 && ammoLeft > 0) {
        ctx.fillStyle = pulseReady ? '#67e8f9' : 'rgba(148, 163, 184, 0.8)';
        ctx.fillText(
          pulseReady
            ? `CLIP ${ammoLeft}/${totalAmmo} · CLICK/SPACE: FIRE NEXT · E/R-CLICK: PULSE · Q: END TURN`
            : `CLIP ${ammoLeft}/${totalAmmo} · PULSE ${p.pulseCooldown.toFixed(1)}s · Q: END TURN`,
          cueX,
          RAIL_Y + 38,
        );
      } else if (sim.orbs.length > 0) {
        ctx.fillStyle = pulseReady ? '#fbbf24' : 'rgba(148, 163, 184, 0.8)';
        ctx.fillText(
          pulseReady
            ? 'CLIP 0/' + totalAmmo + ' · A/D: DEFLECT · SPACE/E: PULSE · Q: END TURN'
            : `CLIP 0/${totalAmmo} · A/D: DEFLECT · PULSE ${p.pulseCooldown.toFixed(1)}s · Q: END TURN`,
          cueX,
          RAIL_Y + 38,
        );
      }
    }
  }

  private drawOnboardingCallouts(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    if (sim.mode !== 'playing' || sim.waveTurn !== 1 || sim.orbs.length > 0) return;
    if (sim.wave > 3) return;

    ctx.save();
    ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';

    if (sim.wave === 1 && sim.wells.length > 0) {
      const well = sim.wells[0];
      ctx.fillStyle = 'rgba(251, 191, 36, 0.88)';
      ctx.fillText(
        'GRAVITY WELL · SKIM GOLD RING = +25% DMG',
        well.x,
        well.y + well.radius + 68,
      );

      for (const e of sim.enemies) {
        if (e.kind === 'nova') {
          ctx.fillStyle = 'rgba(251, 113, 133, 0.92)';
          ctx.fillText('EXPLODES!', e.x, e.y - e.height * 0.5 - 10);
        }
      }
    } else if (sim.wave === 2) {
      for (const e of sim.enemies) {
        if (e.kind === 'bastion') {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
          ctx.fillText('FLANK SIDES/TOP', e.x, e.y - e.height * 0.5 - 9);
        } else if (e.kind === 'turret') {
          ctx.fillStyle = 'rgba(251, 113, 133, 0.95)';
          ctx.fillText('FIRES LASER!', e.x, e.y - e.height * 0.5 - 9);
        }
      }
    } else if (sim.wave === 3) {
      for (const e of sim.enemies) {
        if (e.kind === 'weaver') {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.92)';
          ctx.fillText('HEALS + SHIFTS', e.x, e.y - e.height * 0.5 - 9);
        }
      }
    }

    ctx.restore();
  }

  private drawJuiceEffects(ctx: CanvasRenderingContext2D, juice: JuiceManager): void {
    // Shockwave rings.
    for (const s of juice.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = s.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Lightning bolts.
    for (const bolt of juice.bolts) {
      const alpha = Math.max(0, bolt.life / bolt.maxLife);
      ctx.save();
      ctx.strokeStyle = bolt.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      bolt.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // Particles & shattered geometric shards.
    for (const p of juice.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.shape === 'shard') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.75, p.size * 0.6);
        ctx.lineTo(-p.size * 0.75, p.size * 0.45);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'spark') {
        ctx.fillRect(-p.size * 1.1, -1.2, p.size * 2.2, 2.4);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating combat numbers & callouts.
    for (const t of juice.texts) {
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(13 * t.scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#03060d';
      ctx.fillText(t.text, t.x + 1.5, t.y + 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  private drawHexPath(ctx: CanvasRenderingContext2D, hw: number, hh: number): void {
    ctx.beginPath();
    ctx.moveTo(-hw * 0.58, -hh);
    ctx.lineTo(hw * 0.58, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(hw * 0.58, hh);
    ctx.lineTo(-hw * 0.58, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
  }

  private drawOctagonPath(ctx: CanvasRenderingContext2D, hw: number, hh: number): void {
    const cx = hw * 0.42;
    const cy = hh * 0.42;
    ctx.beginPath();
    ctx.moveTo(-hw + cx, -hh);
    ctx.lineTo(hw - cx, -hh);
    ctx.lineTo(hw, -hh + cy);
    ctx.lineTo(hw, hh - cy);
    ctx.lineTo(hw - cx, hh);
    ctx.lineTo(-hw + cx, hh);
    ctx.lineTo(-hw, hh - cy);
    ctx.lineTo(-hw, -hh + cy);
    ctx.closePath();
  }

  private drawStarPath(
    ctx: CanvasRenderingContext2D,
    spikes: number,
    outerR: number,
    innerR: number,
  ): void {
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes - Math.PI * 0.5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

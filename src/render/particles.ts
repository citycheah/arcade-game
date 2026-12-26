import type { GameEvent } from '../game/types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'spark' | 'shard' | 'dot';
  rotation: number;
  spin: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

interface LightningBolt {
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export class JuiceManager {
  particles: Particle[] = [];
  shockwaves: Shockwave[] = [];
  bolts: LightningBolt[] = [];
  texts: FloatingText[] = [];

  shakeTrauma = 0;
  hitstopTimer = 0;
  dangerFlash = 0;
  recoilY = 0;
  private rngSeed = 1337;

  private rand(): number {
    this.rngSeed = (this.rngSeed * 1664525 + 1013904223) >>> 0;
    return this.rngSeed / 4294967296;
  }

  private randRange(min: number, max: number): number {
    return min + this.rand() * (max - min);
  }

  reset(): void {
    this.particles = [];
    this.shockwaves = [];
    this.bolts = [];
    this.texts = [];
    this.shakeTrauma = 0;
    this.hitstopTimer = 0;
    this.dangerFlash = 0;
    this.recoilY = 0;
  }

  addTrauma(amount: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  consumeEvents(events: readonly GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'orb_launch':
          if (!ev.isSpark) {
            this.recoilY = Math.min(5, this.recoilY + 2.2);
          }
          this.spawnBurst(ev.x, ev.y, ev.isSpark ? '#67e8f9' : '#22d3ee', ev.isSpark ? 4 : 6, 130);
          break;
        case 'wall_bounce':
          this.spawnBurst(ev.x, ev.y, '#94a3b8', 5, 110);
          this.addTrauma(0.06);
          break;
        case 'deflector_bounce':
          this.spawnBurst(ev.x, ev.y, ev.bonusDamage ? '#34d399' : '#22d3ee', 10, 190);
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            radius: 10,
            maxRadius: 48,
            color: ev.bonusDamage ? '#34d399' : '#22d3ee',
            lineWidth: 2.5,
            life: 0.24,
            maxLife: 0.24,
          });
          this.recoilY = Math.min(6, this.recoilY + 3.2);
          this.addTrauma(0.14);
          this.spawnText(
            ev.x,
            ev.y - 18,
            ev.bonusDamage ? 'CHARGED!' : 'DEFLECT!',
            ev.bonusDamage ? '#34d399' : '#67e8f9',
            0.95,
          );
          break;
        case 'enemy_hit':
          this.spawnBurst(ev.x, ev.y, ev.critical ? '#fbbf24' : '#38bdf8', ev.critical ? 9 : 6, 170);
          this.spawnText(
            ev.x + this.randRange(-10, 10),
            ev.y - 14,
            `${ev.damage}`,
            ev.critical ? '#fbbf24' : '#f1f5f9',
            ev.critical ? 1.05 : 0.85,
          );
          this.addTrauma(0.09);
          break;
        case 'shield_block':
          this.spawnBurst(ev.x, ev.y, '#f59e0b', 7, 150);
          this.spawnText(ev.x, ev.y - 14, `SHIELD ${ev.damage}`, '#f59e0b', 0.82);
          this.addTrauma(0.08);
          break;
        case 'enemy_destroy': {
          const colorMap = {
            prism: '#22d3ee',
            bastion: '#f59e0b',
            nova: '#fb7185',
            weaver: '#34d399',
            turret: '#fbbf24',
            boss: '#fb7185',
          } as const;
          const color = colorMap[ev.kind];
          this.spawnShards(ev.x, ev.y, color, ev.kind === 'boss' ? 42 : 16, ev.kind === 'boss' ? 380 : 250);
          this.spawnText(
            ev.x,
            ev.y - 10,
            ev.counterSnipe ? `COUNTER! +${ev.scoreGain}` : `+${ev.scoreGain}`,
            ev.counterSnipe ? '#fbbf24' : '#f8fafc',
            ev.kind === 'boss' ? 1.5 : ev.counterSnipe ? 1.2 : 1.0,
          );
          this.addTrauma(ev.kind === 'boss' ? 0.9 : 0.24);
          break;
        }
        case 'nova_explosion':
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            radius: 12,
            maxRadius: ev.radius,
            color: ev.isMicro ? '#fb923c' : '#fb7185',
            lineWidth: ev.isMicro ? 3 : 5,
            life: ev.isMicro ? 0.28 : 0.42,
            maxLife: ev.isMicro ? 0.28 : 0.42,
          });
          this.spawnBurst(ev.x, ev.y, ev.isMicro ? '#fb923c' : '#fb7185', ev.isMicro ? 12 : 24, ev.isMicro ? 240 : 340);
          this.addTrauma(ev.isMicro ? 0.22 : 0.45);
          break;
        case 'chain_lightning':
          this.spawnLightning(ev.x1, ev.y1, ev.x2, ev.y2, '#38bdf8');
          this.spawnText(ev.x2, ev.y2 - 22, `ARC ${ev.damage}`, '#38bdf8', 0.85);
          break;
        case 'slingshot_charge':
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            radius: 6,
            maxRadius: ev.amplified ? 66 : 44,
            color: ev.amplified ? '#fbbf24' : '#f59e0b',
            lineWidth: 2.5,
            life: 0.26,
            maxLife: 0.26,
          });
          this.spawnBurst(ev.x, ev.y, '#fbbf24', 8, 175);
          this.spawnText(ev.x, ev.y - 16, ev.amplified ? 'OVER-SLING!' : 'SLINGSHOT!', '#fbbf24', 0.92);
          break;
        case 'gravity_pulse':
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            radius: 18,
            maxRadius: ev.radius,
            color: ev.overclocked ? '#fb923c' : '#22d3ee',
            lineWidth: 3.5,
            life: 0.36,
            maxLife: 0.36,
          });
          this.addTrauma(0.2);
          this.spawnText(ev.x, ev.y - 26, ev.overclocked ? 'OVERCLOCK PULSE!' : 'PULSE', '#22d3ee', 0.95);
          break;
        case 'turret_fire':
          this.dangerFlash = Math.min(0.65, this.dangerFlash + 0.45);
          this.addTrauma(0.45);
          this.spawnText(ev.x, ev.y + 34, `CORE -${ev.damage}`, '#fb7185', 1.15);
          break;
        case 'boss_beam':
          this.dangerFlash = Math.min(0.85, this.dangerFlash + 0.65);
          this.addTrauma(0.75);
          this.spawnText(ev.x, ev.y + 62, `BEAM -${ev.damage}`, '#fb7185', 1.35);
          break;
        case 'boss_stagger':
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            radius: 26,
            maxRadius: 195,
            color: '#fbbf24',
            lineWidth: 5,
            life: 0.48,
            maxLife: 0.48,
          });
          this.spawnText(ev.x, ev.y - 54, 'STAGGERED!', '#fbbf24', 1.4);
          this.addTrauma(0.55);
          break;
        case 'core_breach':
          this.dangerFlash = Math.min(0.85, this.dangerFlash + 0.6);
          this.addTrauma(0.6);
          this.spawnBurst(ev.x, ev.y, '#fb7185', 18, 260);
          this.spawnText(ev.x, ev.y - 18, `BREACH -${ev.damage}`, '#fb7185', 1.25);
          break;
        case 'pickup_collect':
          this.spawnBurst(ev.x, ev.y, ev.kind === 'heal' ? '#34d399' : '#22d3ee', 12, 160);
          this.spawnText(
            ev.x,
            ev.y - 18,
            ev.kind === 'heal' ? `+${ev.value} HP` : 'PULSE READY',
            ev.kind === 'heal' ? '#34d399' : '#22d3ee',
            1.0,
          );
          break;
        case 'enemy_heal':
          this.spawnBurst(ev.x, ev.y, '#34d399', 6, 80);
          this.spawnText(ev.x, ev.y - 16, `+${ev.amount}`, '#34d399', 0.85);
          break;
        case 'wave_clear':
          this.spawnText(480, 290, `WAVE ${ev.wave} CLEARED +${ev.bonus}`, '#fbbf24', 1.45);
          break;
        case 'hitstop':
          this.hitstopTimer = Math.max(this.hitstopTimer, ev.duration);
          this.addTrauma(ev.trauma * 0.65);
          break;
        case 'relic_pick':
        case 'game_over':
        case 'victory':
          break;
      }
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      const angle = this.randRange(0, Math.PI * 2);
      const speed = this.randRange(maxSpeed * 0.28, maxSpeed);
      const life = this.randRange(0.2, 0.45);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: this.randRange(2, 4.5),
        color,
        alpha: 1,
        life,
        maxLife: life,
        shape: this.rand() > 0.35 ? 'spark' : 'dot',
        rotation: angle,
        spin: this.randRange(-6, 6),
      });
    }
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }
  }

  private spawnShards(x: number, y: number, color: string, count: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      const angle = this.randRange(0, Math.PI * 2);
      const speed = this.randRange(maxSpeed * 0.25, maxSpeed);
      const life = this.randRange(0.32, 0.72);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: this.randRange(4, 8.5),
        color,
        alpha: 1,
        life,
        maxLife: life,
        shape: i % 3 === 0 ? 'spark' : 'shard',
        rotation: this.randRange(0, Math.PI * 2),
        spin: this.randRange(-11, 11),
      });
    }
    if (this.particles.length > 280) {
      this.particles.splice(0, this.particles.length - 280);
    }
  }

  private spawnLightning(x1: number, y1: number, x2: number, y2: number, color: string): void {
    const segs = 5;
    const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      pts.push({
        x: x1 + (x2 - x1) * t + this.randRange(-14, 14),
        y: y1 + (y2 - y1) * t + this.randRange(-14, 14),
      });
    }
    pts.push({ x: x2, y: y2 });
    this.bolts.push({ points: pts, color, life: 0.16, maxLife: 0.16 });
  }

  private spawnText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.texts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      scale,
      life: 0.78,
      maxLife: 0.78,
    });
    if (this.texts.length > 24) {
      this.texts.shift();
    }
  }

  update(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);
    this.dangerFlash = Math.max(0, this.dangerFlash - dt * 2.4);
    this.recoilY = Math.max(0, this.recoilY - dt * 22);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.rotation += p.spin * dt;
      p.alpha = p.life / p.maxLife;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      const eased = 1 - Math.pow(1 - p, 3);
      s.radius = 10 + (s.maxRadius - 10) * eased;
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life -= dt;
      if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.94;
    }
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.shakeTrauma <= 0.01) return { x: 0, y: 0 };
    const mag = this.shakeTrauma * this.shakeTrauma * 13;
    return {
      x: this.randRange(-mag, mag),
      y: this.randRange(-mag, mag),
    };
  }
}

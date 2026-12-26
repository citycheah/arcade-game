import type { Vec2 } from './types';

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(distSq(ax, ay, bx, by));
}

export function normalize(x: number, y: number): Vec2 {
  const len = Math.sqrt(x * x + y * y);
  if (len <= 1e-8) {
    return { x: 0, y: -1 };
  }
  return { x: x / len, y: y / len };
}

export interface CircleBoxHit {
  hit: boolean;
  nx: number;
  ny: number;
  overlap: number;
  contactX: number;
  contactY: number;
}

/**
 * Computes collision between a circle and an axis-aligned box centered at (bx, by).
 * Always returns a unit-length safe normal so orbs never stall inside geometry.
 */
export function collideCircleBox(
  cx: number,
  cy: number,
  radius: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): CircleBoxHit {
  const halfW = bw * 0.5;
  const halfH = bh * 0.5;
  const closestX = clamp(cx, bx - halfW, bx + halfW);
  const closestY = clamp(cy, by - halfH, by + halfH);

  const dx = cx - closestX;
  const dy = cy - closestY;
  const dSq = dx * dx + dy * dy;

  if (dSq > radius * radius) {
    return {
      hit: false,
      nx: 0,
      ny: -1,
      overlap: 0,
      contactX: closestX,
      contactY: closestY,
    };
  }

  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    return {
      hit: true,
      nx: dx / d,
      ny: dy / d,
      overlap: radius - d,
      contactX: closestX,
      contactY: closestY,
    };
  }

  // Circle center lies inside the box; push out along the shallowest axis.
  const penLeft = Math.abs(cx - (bx - halfW));
  const penRight = Math.abs(bx + halfW - cx);
  const penTop = Math.abs(cy - (by - halfH));
  const penBottom = Math.abs(by + halfH - cy);
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);

  let nx = 0;
  let ny = -1;
  if (minPen === penLeft) {
    nx = -1;
    ny = 0;
  } else if (minPen === penRight) {
    nx = 1;
    ny = 0;
  } else if (minPen === penBottom) {
    nx = 0;
    ny = 1;
  }

  return {
    hit: true,
    nx,
    ny,
    overlap: radius + minPen,
    contactX: closestX,
    contactY: closestY,
  };
}

/**
 * Ensures an orb never loops horizontally indefinitely between vertical walls.
 */
export function ensureMinVerticalSpeed(
  vx: number,
  vy: number,
  speed: number,
  minAbsVy = 48,
): Vec2 {
  const safeSpeed = Math.max(speed, 1);
  if (Math.abs(vy) >= minAbsVy) {
    const norm = normalize(vx, vy);
    return { x: norm.x * safeSpeed, y: norm.y * safeSpeed };
  }
  const signY = vy >= 0 ? 1 : -1;
  const signX = vx >= 0 ? 1 : -1;
  const newVy = signY * Math.min(minAbsVy, safeSpeed * 0.4);
  const newVx = signX * Math.sqrt(Math.max(0, safeSpeed * safeSpeed - newVy * newVy));
  return { x: newVx, y: newVy };
}

export function rotateVec(x: number, y: number, angleRad: number): Vec2 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: x * c - y * s,
    y: x * s + y * c,
  };
}

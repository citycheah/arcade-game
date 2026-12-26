export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 720;
export const WALL_LEFT = 40;
export const WALL_RIGHT = 920;
export const WALL_TOP = 44;
export const RAIL_Y = 648;
export const DEFENSE_LINE_Y = 584;

export const GRID_COLS = 9;
export const GRID_LEFT = 88;
export const GRID_CELL_W = 87;
export const GRID_TOP_Y = 102;
export const GRID_ROW_H = 64;
export const BREACH_ROW = 7;

export const MIN_AIM_ANGLE = -1.34;
export const MAX_AIM_ANGLE = 1.34;
export const MAX_ACTIVE_ORBS = 28;
export const MAX_DEFLECTIONS = 3;
export const BASE_ORB_RADIUS = 7.5;
export const SPARK_ORB_RADIUS = 5.5;
export const BASE_ORB_SPEED = 640;
export const BASE_ORB_DAMAGE = 14;
export const BASE_ORB_COUNT = 3;
export const BASE_CARRIAGE_WIDTH = 112;
export const BASE_CORE_HP = 100;
export const LAUNCH_INTERVAL = 0.075;
export const MAX_SUBSTEP = 1 / 180;
export const MAX_ORB_FLIGHT_TIME = 14;

export type GameMode =
  | 'title'
  | 'playing'
  | 'paused'
  | 'upgrade'
  | 'gameover'
  | 'victory';

export type TurnPhase = 'aiming' | 'flight' | 'enemy_turn';

export type EnemyKind =
  | 'prism'
  | 'bastion'
  | 'nova'
  | 'weaver'
  | 'turret'
  | 'boss';

export type RelicId =
  | 'extra_orb'
  | 'piercing_charge'
  | 'chain_lightning'
  | 'gravity_amp'
  | 'micro_nova'
  | 'aegis_expander'
  | 'split_spark'
  | 'pulse_overclock';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Orb {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  damage: number;
  alive: boolean;
  bounces: number;
  deflections: number;
  flightTime: number;
  slingshotCharged: boolean;
  deflectCharged: boolean;
  isSpark: boolean;
  hasSplit: boolean;
  lastWellId: number | null;
  pierceKill: boolean;
  trail: Vec2[];
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  col: number;
  row: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  telegraphing: boolean;
  staggerAccum: number;
  staggerThreshold: number;
  summonedAdds: boolean;
  flashTimer: number;
  turretCooldown: number;
}

export interface GravityWell {
  id: number;
  x: number;
  y: number;
  radius: number;
  influenceRadius: number;
  strength: number;
  pulsePhase: number;
}

export interface PickupShard {
  id: number;
  x: number;
  y: number;
  vy: number;
  radius: number;
  kind: 'heal' | 'charge';
  value: number;
  alive: boolean;
}

export interface PlayerState {
  x: number;
  aimAngle: number;
  carriageWidth: number;
  coreHp: number;
  maxCoreHp: number;
  baseOrbCount: number;
  baseOrbDamage: number;
  baseOrbSpeed: number;
  pulseCooldown: number;
  pulseMaxCooldown: number;
  pulseRadius: number;
}

export interface SimInput {
  moveAxis: number;
  aimAxis: number;
  pointerAim?: Vec2 | null;
  firePressed: boolean;
  pulsePressed: boolean;
  recallPressed: boolean;
}

export interface RelicDefinition {
  id: RelicId;
  name: string;
  tagline: string;
  description: string;
  accentColor: string;
  maxStacks: number;
}

export type GameEvent =
  | { type: 'orb_launch'; x: number; y: number; angle: number; isSpark: boolean }
  | { type: 'wall_bounce'; x: number; y: number; combo: number }
  | { type: 'deflector_bounce'; x: number; y: number; deflections: number; bonusDamage: boolean }
  | { type: 'enemy_hit'; enemyId: number; kind: EnemyKind; x: number; y: number; damage: number; combo: number; critical: boolean }
  | { type: 'shield_block'; enemyId: number; x: number; y: number; damage: number }
  | { type: 'enemy_destroy'; enemyId: number; kind: EnemyKind; x: number; y: number; scoreGain: number; combo: number; counterSnipe: boolean }
  | { type: 'nova_explosion'; x: number; y: number; radius: number; chainDepth: number; isMicro: boolean }
  | { type: 'chain_lightning'; x1: number; y1: number; x2: number; y2: number; damage: number }
  | { type: 'slingshot_charge'; x: number; y: number; wellX: number; wellY: number; amplified: boolean }
  | { type: 'gravity_pulse'; x: number; y: number; radius: number; overclocked: boolean }
  | { type: 'turret_fire'; x: number; y: number; damage: number }
  | { type: 'boss_beam'; x: number; y: number; damage: number }
  | { type: 'boss_stagger'; x: number; y: number }
  | { type: 'core_breach'; x: number; y: number; damage: number }
  | { type: 'pickup_collect'; x: number; y: number; kind: 'heal' | 'charge'; value: number }
  | { type: 'enemy_heal'; x: number; y: number; amount: number }
  | { type: 'wave_clear'; wave: number; bonus: number }
  | { type: 'relic_pick'; relicId: RelicId; stacks: number }
  | { type: 'game_over'; score: number; wave: number }
  | { type: 'victory'; score: number; wave: number }
  | { type: 'hitstop'; duration: number; trauma: number };

export interface TrajectoryPreview {
  points: Vec2[];
  hitEnemyId: number | null;
  slingshot: boolean;
}

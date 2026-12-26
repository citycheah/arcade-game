import type { Rng } from './rng';
import type { RelicDefinition, RelicId } from './types';

export const RELIC_DEFS: readonly RelicDefinition[] = [
  {
    id: 'extra_orb',
    name: 'Twin-Core Emitter',
    tagline: '+2 Orbs per volley',
    description: 'Fires two additional energy orbs in every salvo for bigger chains.',
    accentColor: '#22d3ee',
    maxStacks: 5,
  },
  {
    id: 'piercing_charge',
    name: 'Superconductor Coils',
    tagline: '+35% dmg · Lethal pierce',
    description: 'Boosts orb damage by 35%. Killing blows pierce straight through enemies.',
    accentColor: '#f59e0b',
    maxStacks: 4,
  },
  {
    id: 'chain_lightning',
    name: 'Arc Welder',
    tagline: 'Zap every 3rd bounce',
    description: 'Every 3rd bounce arcs lightning to the nearest enemy within 165px (65% dmg).',
    accentColor: '#38bdf8',
    maxStacks: 3,
  },
  {
    id: 'gravity_amp',
    name: 'Singularity Lens',
    tagline: '+65% slingshot · Wider pulse',
    description: 'Gravity well slingshots grant +65% dmg (up from +25%) and +40% pulse radius.',
    accentColor: '#fbbf24',
    maxStacks: 3,
  },
  {
    id: 'micro_nova',
    name: 'Volatile Catalyst',
    tagline: 'Kills detonate neighbors',
    description: 'Destroyed enemies trigger a 78px micro-blast dealing 45% orb damage around them.',
    accentColor: '#fb7185',
    maxStacks: 3,
  },
  {
    id: 'aegis_expander',
    name: 'Wide-Beam Aegis',
    tagline: '+38% deflector · +25 HP',
    description: 'Expands deflector carriage width, restores 25 Core HP, and buffs deflected orbs +50%.',
    accentColor: '#34d399',
    maxStacks: 3,
  },
  {
    id: 'split_spark',
    name: 'Bifurcation Prism',
    tagline: 'First hit splits a spark',
    description: 'Primary orbs split a bonus mini-spark orb on their first enemy impact.',
    accentColor: '#67e8f9',
    maxStacks: 2,
  },
  {
    id: 'pulse_overclock',
    name: 'Chrono Capacitor',
    tagline: 'Faster pulse · Shockwave',
    description: 'Halves Gravity Pulse cooldown and emits damaging shockwaves around flying orbs.',
    accentColor: '#fb923c',
    maxStacks: 2,
  },
];

export const RELIC_BY_ID: Record<RelicId, RelicDefinition> = Object.fromEntries(
  RELIC_DEFS.map((r) => [r.id, r]),
) as Record<RelicId, RelicDefinition>;

export function rollRelicChoices(
  rng: Rng,
  owned: Partial<Record<RelicId, number>>,
  count = 3,
): RelicId[] {
  const eligible = RELIC_DEFS.filter((def) => (owned[def.id] ?? 0) < def.maxStacks).map(
    (def) => def.id,
  );
  const pool = eligible.length >= count ? eligible : RELIC_DEFS.map((d) => d.id);
  return rng.shuffle(pool).slice(0, Math.min(count, pool.length));
}

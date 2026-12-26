# Orbital Ricochet

A zero-asset, procedural arcade physics game built with **TypeScript (strict mode)**, **Vite**, **HTML5 Canvas 2D**, and the **WebAudio API**.

Aim glowing energy orbs around swirling gravity wells, crack directionally shielded Bastions, trigger chain-reacting Nova explosions, deflect returning volleys with the Aegis Deflector Carriage, stack Relic upgrades between waves, and shatter the **Singularity Sovereign** boss on Wave 5 (and every 5th wave in Endless Overdrive).

## Quick Start

```bash
npm install
npm run dev       # Start local Vite dev server
npm test          # Run Vitest unit tests (pure simulation invariants)
npm run build     # Type-check (tsc --noEmit) and build static bundle to dist/
npm run preview   # Preview production build locally
```

## Controls

| Action | Keyboard | Mouse / UI |
| --- | --- | --- |
| Move Board (Deflector Carriage) | `A` / `D` or `←` / `→` | Keyboard only |
| Aim Next Orb | `[` / `]` (optional) | Move pointer over arena |
| Fire 1 Orb (from clip) | `Space` / `Enter` | Left-Click arena |
| Trigger Gravity Pulse (orbs flying) | `E` / `Shift` (or `Space` when clip is `0`) | Right-Click arena (or `Pulse [E]` button) |
| End Turn Early | `Q` | Click `End Turn [Q]` button |
| How to Play & Enemy Guide | `H` / `?` | Click `How to Play [H]` / `Guide [H]` |
| Pick Relic Upgrade | `1` / `2` / `3` | Click Relic card |
| Pause / Resume | `P` / `Esc` | Click `Pause [P]` button |
| Mute / Unmute Audio | `M` | Click `SFX [M]` button |
| Quick Restart | `R` | Click `Play Again` / `Restart Run` |

## Core Mechanics

- **Single-Orb Ammo Clip:** Each turn grants `3` orbs (upgradeable with *Twin-Core Emitter*). Fire one orb per click/Space — you can re-aim and fire the next orb even while earlier orbs are still bouncing! Enemies advance once every orb in the clip has been fired and finishes flying.
- **Gravity Slingshots:** Curved predictive trajectory preview mirrors real physics. Orbs passing close to a Gravity Well gain a molten-gold slingshot damage boost (`+25%`, or `+65%+` with *Singularity Lens*).
- **Aegis Deflector:** While orbs are flying, pilot the bottom carriage to bounce returning orbs back upward up to `3×` per orb, raising combo multipliers and catching falling Core Heal / Pulse Reset shards.
- **Gravity Pulse:** Curve all flying orbs smoothly toward the nearest enemy on demand (`E` / Right-Click; cooldown-based, upgraded by *Chrono Capacitor*).
- **Enemy Archetypes & Boss:**
  - **Prism** — Faceted geometric drone; clean fracture cues under 55% HP.
  - **Bastion** — Heavy octagon with a directional bottom shield; flank or bank shots from the sides/top for full damage.
  - **Nova** — Volatile crimson star core that detonates adjacent units in cascading chain explosions.
  - **Weaver** — Emerald diamond that heals adjacent injured allies before shifting laterally each turn.
  - **Turret** — Gold cannon that telegraphs a crimson laser sight before firing next turn; destroy it early for a Counter-Snipe bonus.
  - **Singularity Sovereign (Wave 5 / Boss)** — Armored citadel that summons escorts below 50% HP and charges a staggerable Oblivion Beam.
- **Relic Upgrades:** 8 stackable modules rolled in groups of 3 after each wave (*Twin-Core Emitter*, *Superconductor Coils*, *Arc Welder*, *Singularity Lens*, *Volatile Catalyst*, *Wide-Beam Aegis*, *Bifurcation Prism*, *Chrono Capacitor*).
- **Persistence:** High score, best wave, and mute preference are stored locally under `orbital_ricochet_save_v1` in `localStorage`.

## Architecture

- `src/game/` — Pure deterministic simulation (`GameSimulation`, physics, collisions, wave builder, relics, seeded `Rng`). **Zero DOM/window/localStorage/AudioContext imports** (enforced by unit test).
- `src/render/` — HiDPI procedural `CanvasRenderer` and `JuiceManager` (particles, shards, shockwaves, lightning arcs, floating numbers, trauma shake, hitstop).
- `src/audio/` — Procedural `SoundEngine` synthesizing SFX and ambient pulse via WebAudio API.
- `src/ui/` — Input handling, safe `localStorage` persistence, HUD/overlay controller, and fixed-timestep `GameApp` coordinator.
- `tests/` — Vitest unit tests covering physics, enemy mechanics, boss stagger/victory, upgrades, game over, restart invariants, and architecture purity.

## Deployment

Includes `.github/workflows/deploy.yml` configured to run `npm test`, `npm run build` (with `base: "./"` in `vite.config.ts`), and deploy `./dist` to GitHub Pages on push to `main` or manual dispatch.

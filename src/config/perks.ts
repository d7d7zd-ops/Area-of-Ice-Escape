import type { SkinId } from './cosmetics';

/**
 * Small advantage of a character. Every field only ever makes things easier, so a level the solver
 * proves without a perk stays beatable with one (scripts/perks.ts replays them all to be sure).
 */
export interface Perk {
  /** Time over a drop before falling. */
  coyote: number;
  /** Steering on ordinary ice. */
  turn: number;
  hopRange: number;
  hopCooldown: number;
  /** Hang time between crystal hops. */
  airChain: number;
  /** Push of the wind, speed of avalanches. */
  wind: number;
  avalanche: number;
  /** Time cracked ice holds. */
  crack: number;
  /** Seconds in the lava tide before it burns. */
  lavaGrace: number;
  /** Extra reach (tiles) for stars and keys. */
  magnet: number;
  /** Deaths at one checkpoint that bring the Frost Shield. */
  shieldDeaths: number;
  /** Absorbs one saw or spike hit per run. */
  cushion: boolean;
}

/** Factors of 1 and extras of 0: the plain rules, as proven by the solver. */
export const NO_PERK: Perk = {
  coyote: 1, turn: 1, hopRange: 1, hopCooldown: 1, airChain: 1, wind: 1, avalanche: 1, crack: 1, lavaGrace: 0, magnet: 0, shieldDeaths: 5, cushion: false,
};

export interface PerkDef extends Perk {
  name: string;
  text: string;
}
const perk = (name: string, text: string, p: Partial<Perk>): PerkDef => ({ ...NO_PERK, ...p, name, text });

export const PERKS: Record<SkinId, PerkDef> = {
  'black-cat': perk('Cat balance', 'Clings to edges twice as long before falling', { coyote: 2 }),
  penguin: perk('Ice native', 'Turns 10% tighter on ice', { turn: 1.1 }),
  'frost-cube': perk('Warm scarf', 'Wind pushes half as hard, avalanches are 8% slower', { wind: 0.5, avalanche: 0.92 }),
  seal: perk('Flat belly', 'Thin ice holds twice as long', { crack: 2 }),
  'cyber-skater': perk('Turbo charge', 'Hop recharges 20% faster', { hopCooldown: 0.8 }),
  'lava-core': perk('Fireproof fur', 'Can stand 0.4 s in the lava tide', { lavaGrace: 0.4 }),
  capybara: perk('Inner peace', 'Frost Shield comes after 3 crashes, not 5', { shieldDeaths: 3 }),
  frog: perk('Long legs', 'Hops 12% farther', { hopRange: 1.12 }),
  sheep: perk('Woolly cushion', 'Bounces off one saw or spike hit per run', { cushion: true }),
  'golden-crown': perk('Royal magnet', 'Collects stars and keys from farther away', { magnet: 0.8 }),
  'phantom-prism': perk('Low gravity', 'Floats 50% longer between crystal hops', { airChain: 1.5 }),
};

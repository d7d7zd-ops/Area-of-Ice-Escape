import type { SkinId, TrailId } from './cosmetics';

/**
 * Small advantage of a character or a trail. Every field only ever makes things easier, so a level the solver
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
  /** Size of the body that hazards can hit. */
  body: number;
  /** Light around the skater on dark levels. */
  light: number;
  /** Absorbs one saw or spike hit per run. */
  cushion: boolean;
}

/** Factors of 1 and extras of 0: the plain rules, as proven by the solver. */
export const NO_PERK: Perk = {
  coyote: 1, turn: 1, hopRange: 1, hopCooldown: 1, airChain: 1, wind: 1, avalanche: 1, crack: 1, lavaGrace: 0, magnet: 0, shieldDeaths: 5, body: 1, light: 1, cushion: false,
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
  'ghost-cat': perk('Half here', 'Dangers must come 10% closer to hit', { body: 0.9 }),
};

/** Trails help too, but much less than characters. Both add up. */
export const TRAIL_PERKS: Record<Exclude<TrailId, 'none'>, PerkDef> = {
  snow: perk('Deep frost', 'Thin ice holds 20% longer', { crack: 1.2 }),
  cloud: perk('Light step', 'Clings to edges 30% longer before falling', { coyote: 1.3 }),
  water: perk('Smooth flow', 'Turns 3% tighter on ice', { turn: 1.03 }),
  phantom: perk('Fast fade', 'Hop recharges 6% faster', { hopCooldown: 0.94 }),
  rainbow: perk('Lucky glow', 'Collects stars and keys from a bit farther away', { magnet: 0.25 }),
  aurora: perk('Polar calm', 'Wind pushes 15% less', { wind: 0.85 }),
  flame: perk('Heat haze', 'Can stand 0.15 s in the lava tide', { lavaGrace: 0.15 }),
  firefly: perk('Night lights', 'You see 20% farther on dark levels', { light: 1.2 }),
  stardust: perk('Weightless', 'Floats 20% longer between crystal hops', { airChain: 1.2 }),
};

/** Perks of a character and a trail together. */
export const perkOf = (skin: SkinId, trail: TrailId): Perk => {
  const a: Perk = PERKS[skin];
  if (trail === 'none') return a;
  const b: Perk = TRAIL_PERKS[trail];
  return {
    coyote: a.coyote * b.coyote,
    turn: a.turn * b.turn,
    hopRange: a.hopRange * b.hopRange,
    hopCooldown: a.hopCooldown * b.hopCooldown,
    airChain: a.airChain * b.airChain,
    wind: a.wind * b.wind,
    avalanche: a.avalanche * b.avalanche,
    crack: a.crack * b.crack,
    lavaGrace: a.lavaGrace + b.lavaGrace,
    magnet: a.magnet + b.magnet,
    shieldDeaths: Math.min(a.shieldDeaths, b.shieldDeaths),
    body: a.body * b.body,
    light: a.light * b.light,
    cushion: a.cushion || b.cushion,
  };
};

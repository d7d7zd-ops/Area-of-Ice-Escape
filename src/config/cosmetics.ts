/** Character skins (ids are stored in saves, so they keep their old names) and ice trails (procedurally drawn; unlock rules evaluated by the save system). */

export type SkinId = 'black-cat' | 'frost-cube' | 'penguin' | 'cyber-skater' | 'lava-core' | 'golden-crown' | 'phantom-prism' | 'seal' | 'capybara' | 'frog' | 'sheep';
export type TrailId = 'none' | 'rainbow' | 'phantom' | 'snow' | 'cloud' | 'water';

export type UnlockRule =
  | { kind: 'free' }
  | { kind: 'clear'; level: number }
  /** Levels with this medal, Normal or Hard. */
  | { kind: 'gold'; count: number }
  /** Every Normal level of a world cleared. */
  | { kind: 'world'; world: 1 | 2 | 3 | 4 }
  | { kind: 'stars'; count: number }
  | { kind: 'ad' };

export interface SkinDef {
  id: SkinId;
  name: string;
  unlock: UnlockRule;
  body: string;
  accent: string;
}

export interface TrailDef {
  id: TrailId;
  name: string;
  unlock: UnlockRule;
}

/** In the order players usually earn them. What each one can do is in perks.ts. */
export const SKINS: SkinDef[] = [
  { id: 'black-cat', name: 'Midnight Cat', unlock: { kind: 'free' }, body: '#15151D', accent: '#E8314A' },
  { id: 'penguin', name: 'Penguin Cat', unlock: { kind: 'clear', level: 105 }, body: '#1B2238', accent: '#FF9F1C' },
  { id: 'frost-cube', name: 'Scarf Cat', unlock: { kind: 'clear', level: 110 }, body: '#F3F8FF', accent: '#E2384D' },
  // Friends met along the way: one joins for each finished world.
  { id: 'seal', name: 'Bubbly Seal', unlock: { kind: 'world', world: 1 }, body: '#9FB8D2', accent: '#F4F9FF' },
  { id: 'cyber-skater', name: 'Neon Cat', unlock: { kind: 'stars', count: 30 }, body: '#141428', accent: '#00F0FF' },
  { id: 'lava-core', name: 'Ember Cat', unlock: { kind: 'gold', count: 10 }, body: '#3A0D0D', accent: '#FF6B00' },
  { id: 'capybara', name: 'Zen Capybara', unlock: { kind: 'world', world: 2 }, body: '#A8744A', accent: '#FF9A2E' },
  { id: 'frog', name: 'Derpy Frog', unlock: { kind: 'world', world: 3 }, body: '#6DB33F', accent: '#F2F7C8' },
  { id: 'golden-crown', name: 'Crown Cat', unlock: { kind: 'stars', count: 90 }, body: '#FFD400', accent: '#B8860B' },
  { id: 'sheep', name: 'Dozy Sheep', unlock: { kind: 'world', world: 4 }, body: '#FFF6EC', accent: '#6B4A63' },
  { id: 'phantom-prism', name: 'Astro Cat', unlock: { kind: 'ad' }, body: '#C9B6FF', accent: '#7A5CFF' },
];

/** In the order players usually earn them. What each one can do is in perks.ts. */
export const TRAILS: TrailDef[] = [
  { id: 'none', name: 'No Trail', unlock: { kind: 'free' } },
  { id: 'snow', name: 'Flying Snow', unlock: { kind: 'stars', count: 6 } },
  { id: 'cloud', name: 'Drifting Cloud', unlock: { kind: 'stars', count: 18 } },
  { id: 'water', name: 'Flowing Water', unlock: { kind: 'clear', level: 208 } },
  { id: 'phantom', name: 'Phantom', unlock: { kind: 'gold', count: 20 } },
  { id: 'rainbow', name: 'Rainbow', unlock: { kind: 'stars', count: 60 } },
];

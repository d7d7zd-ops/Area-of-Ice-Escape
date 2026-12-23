import type { ThemeId } from '../../config/constants';
import { solveLevel, type BotRoute } from '../Bot';
import { chapter1Defs } from '../levels/chapter1';
import { chapter2Defs } from '../levels/chapter2';
import { chapter3Defs } from '../levels/chapter3';
import { world1Hand } from '../levels/world1';
import { world2Hand } from '../levels/world2';
import { world3Hand } from '../levels/world3';
import { world4Hand } from '../levels/world4';
import type { LevelDef } from '../levels/course';
import type { LevelData } from '../types';
import { BAKED } from './baked';
import { generateLevel, parFor, type GenSpec, type Layout, type Mech } from './CampaignGen';

/** Story: a little black kitten drifts far from home and slides through four worlds to get back. */
export const STORY = {
  prologue: [
    'One snowy evening, a little black kitten curled up for a nap on a cozy ice floe…',
    '…and woke up far, far from home. The storm had carried it across the sea of stars.',
    'The way back crosses four strange worlds. The ice never stops — so neither can you!',
  ],
  ending: [
    'Past the end of the rainbow, a familiar window glowed warm and yellow.',
    'Home at last! A bowl of warm milk, a soft blanket… and dreams of sliding.',
    'THE END — thanks for playing. Hard and One Life modes await the brave!',
  ],
};

export interface WorldDef {
  id: 1 | 2 | 3 | 4;
  name: string;
  /** Short line shown on the world card. */
  tagline: string;
  /** Intro shown the first time the world is entered. */
  intro: string;
  theme: ThemeId;
  accent: string;
  levels: LevelEntry[];
}

export interface LevelEntry {
  id: number;
  name: string;
  hop: boolean;
}

interface HandEntry {
  kind: 'hand';
  name: string;
  def: LevelDef;
}
interface GenEntry {
  kind: 'gen';
  name: string;
  d: number;
  layout: Layout;
  mechs: Mech[];
  dark?: boolean;
  rows?: number;
  hop?: boolean;
  avalanche?: boolean;
}
type Entry = HandEntry | GenEntry;

const hand = (i: number | LevelDef, name?: string): HandEntry => {
  const def = typeof i === 'number' ? [...chapter1Defs, ...chapter2Defs, ...chapter3Defs][i - 1]! : i;
  return { kind: 'hand', name: name ?? def.data.name, def };
};
const gen = (name: string, d: number, layout: Layout, mechs: Mech[], extra: Partial<GenEntry> = {}): GenEntry => ({ kind: 'gen', name, d, layout, mechs, ...extra });


const RAW: { meta: Omit<WorldDef, 'levels'>; entries: Entry[] }[] = [
  {
    meta: { id: 1, name: 'Frozen Wilds', tagline: 'Where the long slide home begins', intro: 'The Frozen Wilds. Follow the northern lights south — and mind the saws!', theme: 'glacier', accent: '#5CE1E6' },
    entries: [
      hand(1),
      hand(2),
      hand(world1Hand.snowdriftSaws()),
      hand(6),
      hand(4),
      hand(3),
      hand(5),
      hand(world1Hand.frostbiteBends()),
      gen('Blizzard Gaps', 0.3, 'stairs', ['wind', 'gaps', 'saws', 'fork']),
      hand(7),
      gen('Cracking Pond', 0.35, 'spiral', ['cracked', 'ring', 'air', 'spikes']),
      hand(8),
      hand(world1Hand.auroraLeap()),
      hand(world1Hand.whiteoutRun()),
      hand(world1Hand.frostKingsGate()),
    ],
  },
  {
    meta: { id: 2, name: 'Ember Peaks', tagline: 'Ice over lava — keep rolling', intro: 'Ember Peaks. The ice floats on rivers of lava. Blue ice is fast… very fast.', theme: 'magma', accent: '#FF8A3D' },
    entries: [
      hand(11),
      gen('Lava Run', 0.35, 'stairs', ['tide', 'nitro', 'apex', 'saws']),
      hand(world2Hand.cinderSteps()),
      hand(12),
      gen('Magma Pulse', 0.45, 'tower', ['tide', 'fork', 'spikes', 'sweepers']),
      hand(13),
      hand(world2Hand.beamForge()),
      gen('Molten Bridges', 0.55, 'switchback', ['ring', 'gaps', 'cracked', 'laser', 'pinball']),
      hand(14),
      gen('Ash Slide', 0.5, 'stairs', ['nitro', 'pinball', 'gaps', 'cracked'], { avalanche: true }),
      hand(world2Hand.eruption()),
      gen('Furnace Maze', 0.6, 'spiral', ['vault', 'tide', 'ring', 'laser', 'air']),
      gen('Obsidian Rush', 0.65, 'switchback', ['pinball', 'tide', 'nitro', 'fork', 'laser']),
      hand(world2Hand.pyroclast()),
      hand(world2Hand.heartOfTheVolcano()),
    ],
  },
  {
    meta: { id: 3, name: 'Spirit Glade', tagline: 'Rafts, wisps and topsy-turvy ice', intro: 'The Spirit Glade. Ride the floating rafts — and beware purple ice: it flips your steering!', theme: 'fairy', accent: '#7CF2C9' },
    entries: [
      hand(9),
      gen('Lily Pads', 0.45, 'stairs', ['raft', 'ring', 'gaps']),
      hand(world3Hand.fireflyFerry()),
      hand(10),
      gen('Wisp Mirror', 0.45, 'tower', ['curse', 'fork', 'nitro']),
      gen('Topsy Grove', 0.5, 'switchback', ['apex', 'cracked', 'fork', 'curse'], { dark: true }),
      hand(world3Hand.moonlitFerry()),
      gen('Spirit Beams', 0.6, 'spiral', ['ring', 'laser', 'curse', 'gaps'], { dark: true }),
      gen('Hollow Roots', 0.6, 'tower', ['vault', 'cracked', 'raft', 'air'], { dark: true }),
      gen('Mushroom Ring', 0.65, 'spiral', ['ring', 'curse', 'pinball', 'sweepers']),
      hand(world3Hand.glowcapGauntlet()),
      gen('Spirit Stampede', 0.6, 'switchback', ['curse', 'nitro', 'gaps'], { avalanche: true }),
      gen('Elder Tree', 0.7, 'stairs', ['raft', 'vault', 'curse', 'laser', 'air'], { dark: true }),
      gen('Starlit Crossing', 0.72, 'snake', ['fork', 'raft', 'ring', 'curse', 'pinball', 'nitro', 'vault'], { dark: true }),
      hand(world3Hand.queenOfWisps()),
    ],
  },
  {
    meta: { id: 4, name: 'Rainbow Dream', tagline: 'Home is just past the rainbow', intro: 'The Rainbow Dream. Home is so close now… one last stretch of candy-colored ice!', theme: 'rainbow', accent: '#FF9BD2' },
    entries: [
      gen('Candy Clouds', 0.55, 'stairs', ['bridge', 'nitro', 'gaps']),
      gen('Sugar Rush', 0.6, 'switchback', ['pinball', 'bridge', 'saws', 'air', 'nitro']),
      hand(world4Hand.prismPath()),
      gen('Bubble Ferry', 0.64, 'snake', ['raft', 'bridge', 'curse']),
      gen('Lollipop Lane', 0.66, 'tower', ['fork', 'spikes', 'bridge', 'sweepers', 'gaps']),
      gen('Cotton Avalanche', 0.65, 'spiral', ['nitro', 'pinball', 'cracked', 'air'], { avalanche: true }),
      hand(world4Hand.mirrorMaze()),
      gen('Gumdrop Drops', 0.72, 'stairs', ['air', 'bridge', 'gaps', 'cracked', 'spikes']),
      gen('Stardust Ferry', 0.75, 'tower', ['raft', 'vault', 'laser', 'air']),
      gen('Dream Pulse', 0.78, 'switchback', ['bridge', 'spikes', 'apex', 'curse']),
      hand(world4Hand.sherbetSlide()),
      gen('Kaleidoscope', 0.82, 'spiral', ['bridge', 'wind', 'tide', 'ring', 'pinball', 'fork']),
      gen('Lullaby Loop', 0.86, 'spiral', ['ring', 'bridge', 'raft', 'curse', 'laser']),
      hand(15, "Rainbow's Edge"),
      hand(world4Hand.homeSweetHome()),
    ],
  },
];

const ENTRY = new Map<number, { world: Omit<WorldDef, 'levels'>; n: number; e: Entry }>();
export const WORLDS: WorldDef[] = RAW.map(({ meta, entries }) => ({
  ...meta,
  levels: entries.map((e, i) => {
    const id = meta.id * 100 + i + 1;
    ENTRY.set(id, { world: meta, n: i + 1, e });
    const hop = e.kind === 'hand' ? e.def.data.unlockHop : (e.hop ?? true);
    return { id, name: e.name, hop };
  }),
}));

/** Levels whose layout comes from the generator. */
export const GENERATED_IDS: readonly number[] = [...ENTRY].filter(([, v]) => v.e.kind === 'gen').map(([id]) => id);

/** Levels rebuilt or moved in the second campaign pass: older times and ghosts fit no more. */
export const REBUILT_IDS: readonly number[] = [101, 103, 104, 105, 106, 107, 108, 114, 214];

/** Storage key of a level's ghost. Rebuilt levels get a new one. */
export const ghostKeyOf = (id: number, hard: boolean): string =>
  `L${id}${hard ? 'h' : ''}${REBUILT_IDS.includes(id) ? '.3' : GENERATED_IDS.includes(id) ? '.2' : ''}`;

export const LEVEL_COUNT = WORLDS.reduce((n, w) => n + w.levels.length, 0);
export const worldOf = (id: number): WorldDef => WORLDS[Math.floor(id / 100) - 1]!;
export const levelLabel = (id: number): string => `${Math.floor(id / 100)}-${id % 100}`;
/** Gold target time without building the level (level cards). */
export const parOf = (id: number): number => BAKED[id]?.par ?? getLevel(id).data.parTime;
export const nextLevelId = (id: number): number | null => {
  const w = Math.floor(id / 100);
  const n = id % 100;
  if (n < 15) return id + 1;
  return w < 4 ? (w + 1) * 100 + 1 : null;
};

export interface CampaignLevel {
  data: LevelData;
  route: BotRoute;
  /** The same course over its shortcuts, if it has any. */
  fast?: BotRoute;
  /** Simulation speed used for Hard mode. */
  hardScale: number;
}

const built = new Map<number, CampaignLevel>();
/** Filled by fresh generation (bake script). */
export const bakedOut = new Map<number, { attempt: number; par: number; hardScale: number }>();

/** Build (or fetch) a campaign level by id. Generated levels are proven solvable at build time. */
export const getLevel = (id: number, opts: { fresh?: boolean } = {}): CampaignLevel => {
  const hit = opts.fresh ? undefined : built.get(id);
  if (hit) return hit;
  const ent = ENTRY.get(id);
  if (!ent) throw new Error(`Unknown level ${id}`);
  const { world, n, e } = ent;
  let out: CampaignLevel;
  if (e.kind === 'hand') {
    const data: LevelData = { ...e.def.data, id, name: e.name, theme: world.theme as LevelData['theme'] };
    data.parTime = (opts.fresh ? undefined : BAKED[id]?.par) ?? parFor(solveLevel(data, e.def.route, 8, 1).best.time);
    let hardScale = opts.fresh ? 0 : (BAKED[id]?.hardScale ?? 0);
    if (!hardScale) {
      hardScale = 1;
      for (const hs of [1.2, 1.1]) {
        if (solveLevel(data, e.def.route, 8, hs).ok) {
          hardScale = hs;
          break;
        }
      }
    }
    out = { data, route: e.def.route, hardScale, ...(e.def.fast ? { fast: e.def.fast } : {}) };
    if (opts.fresh) bakedOut.set(id, { attempt: 0, par: data.parTime, hardScale });
  } else {
    const spec: GenSpec = {
      id,
      name: e.name,
      theme: world.theme,
      seed: id * 31 + 7,
      difficulty: e.d,
      mechs: e.mechs,
      layout: e.layout,
      rows: e.rows ?? (n >= 12 ? 5 : 4),
      hop: e.hop ?? true,
      ...(e.dark ? { dark: true } : {}),
      ...(e.avalanche ? { avalanche: true } : {}),
    };
    const g = generateLevel(spec, opts.fresh ? undefined : BAKED[id]);
    if (opts.fresh) bakedOut.set(id, { attempt: g.attempt, par: g.data.parTime, hardScale: g.hardScale });
    out = { data: g.data, route: g.route, hardScale: g.hardScale };
  }
  built.set(id, out);
  return out;
};

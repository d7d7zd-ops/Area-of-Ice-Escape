import { HALOS, SKINS, TRAILS, type HaloId, type RunMode, type SkinId, type TrailId, type UnlockRule } from '../config/cosmetics';
import { Storage } from '../engine/Storage';
import { GENERATED_IDS, NEW_IDS, REBUILT_IDS } from './campaign/worlds';
import type { LevelData } from './types';

export type Medal = 'bronze' | 'silver' | 'gold' | 'platinum';
export const MEDAL_ORDER: Medal[] = ['bronze', 'silver', 'gold', 'platinum'];

export interface LevelRecord {
  cleared: boolean;
  bestTime: number | null;
  /** Fewest deaths in any clear. */
  bestDeaths: number | null;
  /** Every medal ever earned on this level. */
  medals: Medal[];
  /** Star ids ever collected (in a cleared run). */
  stars: number[];
  plays: number;
  /** Best Frost Energy style score (trial levels only). */
  style?: number;
}

export type Mode = 'normal' | 'hard';

export interface ScoreEntry {
  name: string;
  /** Levels cleared in the run (0..15). */
  levels: number;
  /** Total run time (s). */
  time: number;
  date: string;
}

interface SaveData {
  v: 2;
  /** One-life leaderboards per world (local top 10). */
  boards: Record<string, ScoreEntry[]>;
  playerName: string;
  levels: Record<string, LevelRecord>;
  unlockAll: boolean;
  adUnlocks: string[];
  skin: SkinId;
  trail: TrailId;
  halo: HaloId;
  /** Most levels cleared in one One Life run, per world. */
  oneLife: Record<string, number>;
  daily: Record<string, number>;
  hints: string[];
  totalDeaths: number;
}

export interface RunResult {
  level: LevelData;
  time: number;
  deaths: number;
  starIds: number[];
  mode?: Mode;
  /** A section was skipped: Bronze only, no best time. */
  skipped?: boolean;
  /** Style points, on levels with Frost Energy. */
  style?: number;
}

/** Things that became available because of a run. */
export interface Unlocks {
  skins: SkinId[];
  trails: TrailId[];
  halos: HaloId[];
}

export interface RunOutcome {
  /** Medals this run qualifies for. */
  earned: Medal[];
  /** Highest medal of this run. */
  best: Medal;
  /** Medals earned for the first time on this level. */
  newMedals: Medal[];
  firstClear: boolean;
  newBestTime: boolean;
  previousBest: number | null;
  unlocked: Unlocks;
}

const fresh = (): SaveData => ({
  v: 2,
  boards: {},
  playerName: 'Kitty',
  levels: {},
  unlockAll: false,
  adUnlocks: [],
  skin: 'black-cat',
  trail: 'none',
  halo: 'halo-none',
  oneLife: {},
  daily: {},
  hints: [],
  totalDeaths: 0,
});

const emptyRecord = (): LevelRecord => ({ cleared: false, bestTime: null, bestDeaths: null, medals: [], stars: [], plays: 0 });

/** Medals a single run qualifies for (Bronze: clear · Silver: ≤ N deaths · Gold: ≤ par · Platinum: 0 deaths + 3★). */
export const medalsFor = (lv: LevelData, time: number, deaths: number, stars: number, skipped = false): Medal[] => {
  const m: Medal[] = ['bronze'];
  if (skipped) return m;
  if (deaths <= lv.silverMaxDeaths) m.push('silver');
  if (time <= lv.parTime) m.push('gold');
  if (deaths === 0 && stars >= 3) m.push('platinum');
  return m;
};

export const bestMedal = (medals: readonly Medal[]): Medal | null => {
  for (let i = MEDAL_ORDER.length - 1; i >= 0; i--) if (medals.includes(MEDAL_ORDER[i]!)) return MEDAL_ORDER[i]!;
  return null;
};

/** Persistent campaign progress, cosmetics and settings (localStorage with safe fallback). */
export class Progress {
  private d: SaveData;

  constructor() {
    const raw = Storage.get<(Partial<Omit<SaveData, 'v'>> & { v?: number }) | null>('save', null);
    this.d = { ...fresh(), ...(raw ?? {}), v: 2 } as SaveData;
    if (raw && raw.v === 1) {
      // v1 had 15 levels with ids 1..15 (reordered further down): move their records to the four-world campaign ids.
      const map: Record<string, number> = { 1: 101, 2: 102, 3: 104, 4: 105, 5: 107, 6: 108, 7: 110, 8: 112, 9: 301, 10: 304, 11: 201, 12: 204, 13: 206, 14: 209, 15: 414 };
      const levels: Record<string, LevelRecord> = {};
      for (const [k, r] of Object.entries(raw.levels ?? {})) if (map[k]) levels[map[k]!] = r;
      this.d.levels = levels;
      this.d.v = 2;
      this.d.boards = {};
      this.d.playerName = 'Kitty';
      this.save();
    }
    // The black cat became the hero: saves still on the old default switch over once.
    if (!this.d.hints.includes('cat-hero')) {
      if (this.d.skin === 'frost-cube') this.d.skin = 'black-cat';
      this.d.hints.push('cat-hero');
      this.save();
    }
    // Unlock rules changed: characters already earned (or worn) under the old ones stay.
    if (!this.d.hints.includes('skins-2')) {
      if (raw) {
        const keep: SkinId[] = [];
        if (this.d.skin === 'frost-cube') keep.push('frost-cube');
        if (this.totalStars >= 10) keep.push('cyber-skater');
        if (this.record(215).cleared) keep.push('lava-core');
        for (const id of keep) if (!this.d.adUnlocks.includes(`skin:${id}`)) this.d.adUnlocks.push(`skin:${id}`);
      }
      this.d.hints.push('skins-2');
      this.save();
    }
    // The trails were remade: whoever wore an old one gets the new one with the same unlock rule.
    if (!this.d.hints.includes('trails-2')) {
      const heir: Record<string, TrailId> = { 'neon-cyan': 'snow', flame: 'cloud', rainbow: 'rainbow' };
      this.d.trail = heir[this.d.trail] ?? 'none';
      this.d.hints.push('trails-2');
      this.save();
    }
    // One Life runs used to live only on the leaderboard.
    if (raw && !raw.oneLife) for (const [w, b] of Object.entries(this.d.boards)) this.d.oneLife[w] = Math.max(0, ...b.map((e) => e.levels));
    // Generated levels got new layouts: old times mean nothing there. Medals and stars stay earned.
    if (!this.d.hints.includes('levels-2')) {
      for (const id of GENERATED_IDS) {
        for (const suffix of ['', 'h']) {
          const r = this.d.levels[`${id}${suffix}`];
          if (r) this.d.levels[`${id}${suffix}`] = { ...r, bestTime: null, bestDeaths: null };
          Storage.remove(`ghost.L${id}${suffix}`);
        }
      }
      this.d.hints.push('levels-2');
      this.save();
    }
    // The first ten levels were reordered so the hop comes early, and some were rebuilt: records move
    // along with their level. Clears, medals and stars stay; old times and ghosts go.
    if (!this.d.hints.includes('levels-3')) {
      const from: Record<number, number> = { 104: 108, 106: 104, 108: 106 };
      const old = { ...this.d.levels };
      for (const id of REBUILT_IDS.filter((x) => !NEW_IDS.includes(x))) {
        for (const suffix of ['', 'h']) {
          const r = old[`${from[id] ?? id}${suffix}`];
          if (r) this.d.levels[`${id}${suffix}`] = { ...r, bestTime: null, bestDeaths: null, ...(r.style ? { style: 0 } : {}) };
          else delete this.d.levels[`${id}${suffix}`];
          for (const v of ['', '.2']) Storage.remove(`ghost.L${id}${suffix}${v}`);
        }
      }
      this.d.hints.push('levels-3');
      this.save();
    }
    // Worlds 3 and 4: ten levels rebuilt in place.
    if (!this.d.hints.includes('levels-4')) {
      for (const id of NEW_IDS) {
        for (const suffix of ['', 'h']) {
          const r = this.d.levels[`${id}${suffix}`];
          if (r) this.d.levels[`${id}${suffix}`] = { ...r, bestTime: null, bestDeaths: null };
          for (const v of ['', '.2']) Storage.remove(`ghost.L${id}${suffix}${v}`);
        }
      }
      this.d.hints.push('levels-4');
      this.save();
    }
  }

  private save(): void {
    Storage.set('save', this.d);
  }

  private key(id: number, mode: Mode): string {
    return mode === 'hard' ? `${id}h` : `${id}`;
  }

  record(id: number, mode: Mode = 'normal'): LevelRecord {
    return this.d.levels[this.key(id, mode)] ?? emptyRecord();
  }

  get unlockedAll(): boolean {
    return this.d.unlockAll;
  }

  /** World 1 is open; each later world opens when the previous world's level 15 is cleared. */
  isWorldUnlocked(w: number): boolean {
    return w <= 1 || this.d.unlockAll || this.record((w - 1) * 100 + 15).cleared;
  }

  /** All 15 Normal levels of the world cleared → Hard mode and One Life open. */
  isWorldMastered(w: number): boolean {
    if (this.d.unlockAll) return true;
    for (let n = 1; n <= 15; n++) if (!this.record(w * 100 + n).cleared) return false;
    return true;
  }

  isUnlocked(id: number, mode: Mode = 'normal'): boolean {
    const w = Math.floor(id / 100);
    const n = id % 100;
    if (mode === 'hard' && !this.isWorldMastered(w)) return false;
    if (!this.isWorldUnlocked(w)) return false;
    if (this.d.unlockAll || n <= 1) return true;
    return this.record(id - 1, mode).cleared || this.record(id, mode).cleared;
  }

  /** First unlocked, uncleared Normal level in campaign order (or the last level). */
  nextLevelId(ids: number[]): number {
    for (const id of ids) if (this.isUnlocked(id) && !this.record(id).cleared) return id;
    return ids[ids.length - 1]!;
  }

  /** Stars per level are the union over both modes. */
  starsOf(id: number): number {
    return new Set([...this.record(id).stars, ...this.record(id, 'hard').stars]).size;
  }

  worldStars(w: number): number {
    let n = 0;
    for (let i = 1; i <= 15; i++) n += this.starsOf(w * 100 + i);
    return n;
  }

  get totalStars(): number {
    const ids = new Set(Object.keys(this.d.levels).map((k) => parseInt(k, 10)));
    let n = 0;
    for (const id of ids) n += this.starsOf(id);
    return n;
  }

  /** Hard levels cleared in a world. */
  hardCleared(w: number): number {
    let n = 0;
    for (let i = 1; i <= 15; i++) if (this.record(w * 100 + i, 'hard').cleared) n++;
    return n;
  }

  /** Most levels cleared in a single One Life run of a world. */
  bestRun(w: number): number {
    return this.d.oneLife[w] ?? 0;
  }

  private worldsDone(mode: RunMode): number {
    const done = (w: number): boolean => (mode === 'normal' ? this.isWorldMastered(w) : (mode === 'hard' ? this.hardCleared(w) : this.bestRun(w)) >= 15);
    return [1, 2, 3, 4].filter(done).length;
  }

  private get longestRun(): number {
    return Math.max(...[1, 2, 3, 4].map((w) => this.bestRun(w)));
  }

  /** A One Life run has now cleared this many levels. */
  recordRun(world: number, levels: number): Unlocks {
    return this.unlocksFrom(() => {
      this.d.oneLife[world] = Math.max(this.bestRun(world), levels);
      this.save();
    });
  }

  private unlocksFrom(change: () => void): Unlocks {
    const open = (): Unlocks => ({
      skins: SKINS.filter((x) => this.isSkinUnlocked(x.id)).map((x) => x.id),
      trails: TRAILS.filter((x) => this.isTrailUnlocked(x.id)).map((x) => x.id),
      halos: HALOS.filter((x) => this.isHaloUnlocked(x.id)).map((x) => x.id),
    });
    const old = open();
    change();
    const now = open();
    return {
      skins: now.skins.filter((k) => !old.skins.includes(k)),
      trails: now.trails.filter((k) => !old.trails.includes(k)),
      halos: now.halos.filter((k) => !old.halos.includes(k)),
    };
  }

  /** Levels with a gold medal in either mode. */
  get goldCount(): number {
    return new Set(Object.entries(this.d.levels).filter(([, r]) => r.medals.includes('gold')).map(([k]) => parseInt(k, 10))).size;
  }

  /** "12/30" for rules that count something, else ''. */
  ruleProgress(rule: UnlockRule): string {
    if (rule.kind === 'stars') return `${Math.min(this.totalStars, rule.count)}/${rule.count}`;
    if (rule.kind === 'hard') return `${this.hardCleared(rule.world)}/15`;
    if (rule.kind === 'run') return `${Math.min(this.longestRun, rule.levels)}/${rule.levels}`;
    if (rule.kind === 'all') return `${this.worldsDone(rule.mode)}/4`;
    if (rule.kind === 'gold') return `${Math.min(this.goldCount, rule.count)}/${rule.count}`;
    return '';
  }

  get totalDeaths(): number {
    return this.d.totalDeaths;
  }

  addDeath(): void {
    this.d.totalDeaths++;
    // Saved with the next run result to avoid hammering storage on every death.
  }

  unlockAll(): void {
    this.d.unlockAll = true;
    this.save();
  }

  /** Record a cleared run; returns what changed for the results screen. */
  finishRun(r: RunResult): RunOutcome {
    const mode = r.mode ?? 'normal';
    const rec = { ...this.record(r.level.id, mode) };
    const earned = medalsFor(r.level, r.time, r.deaths, r.starIds.length, r.skipped);
    const newMedals = earned.filter((m) => !rec.medals.includes(m));
    const firstClear = !rec.cleared;
    const previousBest = rec.bestTime;
    const newBestTime = !r.skipped && (previousBest === null || r.time < previousBest);
    rec.cleared = true;
    if (r.style !== undefined && !r.skipped) rec.style = Math.max(rec.style ?? 0, r.style);
    rec.plays++;
    rec.bestTime = newBestTime ? r.time : previousBest;
    if (!r.skipped) rec.bestDeaths = rec.bestDeaths === null ? r.deaths : Math.min(rec.bestDeaths, r.deaths);
    rec.medals = MEDAL_ORDER.filter((m) => rec.medals.includes(m) || earned.includes(m));
    rec.stars = [...new Set([...rec.stars, ...r.starIds])].sort();
    const unlocked = this.unlocksFrom(() => {
      this.d.levels[this.key(r.level.id, mode)] = rec;
      this.save();
    });
    return {
      earned,
      best: bestMedal(earned)!,
      newMedals,
      firstClear,
      newBestTime,
      previousBest,
      unlocked,
    };
  }

  // ---------------------------------------------------------------- cosmetics
  private ruleMet(rule: UnlockRule, id: string): boolean {
    if (this.d.adUnlocks.includes(id)) return true; // granted: watched an ad, or earned under older rules
    if (rule.kind !== 'ad' && this.d.unlockAll) return true;
    switch (rule.kind) {
      case 'free':
        return true;
      case 'clear':
        return this.record(rule.level).cleared;
      case 'world':
        return this.isWorldMastered(rule.world);
      case 'stars':
        return this.totalStars >= rule.count;
      case 'hard':
        return this.hardCleared(rule.world) >= 15;
      case 'run':
        return this.longestRun >= rule.levels;
      case 'all':
        return this.worldsDone(rule.mode) >= 4;
      case 'gold':
        return this.goldCount >= rule.count;
      case 'ad':
        return false;
    }
  }

  isSkinUnlocked(id: SkinId): boolean {
    const s = SKINS.find((k) => k.id === id);
    return !!s && this.ruleMet(s.unlock, `skin:${id}`);
  }

  isTrailUnlocked(id: TrailId): boolean {
    const t = TRAILS.find((k) => k.id === id);
    return !!t && this.ruleMet(t.unlock, `trail:${id}`);
  }

  isHaloUnlocked(id: HaloId): boolean {
    const h = HALOS.find((k) => k.id === id);
    return !!h && this.ruleMet(h.unlock, `halo:${id}`);
  }

  get halo(): HaloId {
    return this.isHaloUnlocked(this.d.halo) ? this.d.halo : 'halo-none';
  }

  equipHalo(id: HaloId): boolean {
    if (!this.isHaloUnlocked(id)) return false;
    this.d.halo = id;
    this.save();
    return true;
  }

  grantAdUnlock(kind: 'skin' | 'trail', id: string): void {
    const key = `${kind}:${id}`;
    if (!this.d.adUnlocks.includes(key)) this.d.adUnlocks.push(key);
    this.save();
  }

  get skin(): SkinId {
    return this.isSkinUnlocked(this.d.skin) ? this.d.skin : 'black-cat';
  }

  get trail(): TrailId {
    return this.isTrailUnlocked(this.d.trail) ? this.d.trail : 'none';
  }

  equipSkin(id: SkinId): boolean {
    if (!this.isSkinUnlocked(id)) return false;
    this.d.skin = id;
    this.save();
    return true;
  }

  equipTrail(id: TrailId): boolean {
    if (!this.isTrailUnlocked(id)) return false;
    this.d.trail = id;
    this.save();
    return true;
  }

  // ---------------------------------------------------------------- one-life leaderboards
  get playerName(): string {
    return this.d.playerName || 'Kitty';
  }

  set playerName(n: string) {
    this.d.playerName = n.slice(0, 14);
    this.save();
  }

  board(world: number): ScoreEntry[] {
    return (this.d.boards[world] ?? []).slice();
  }

  /** Insert a One Life result; returns its 1-based rank or 0 if it did not make the top 10. */
  addScore(world: number, e: Omit<ScoreEntry, 'date'>): number {
    const list = this.board(world);
    const entry: ScoreEntry = { ...e, date: new Date().toISOString().slice(0, 10) };
    list.push(entry);
    list.sort((a, b) => b.levels - a.levels || a.time - b.time);
    const top = list.slice(0, 10);
    this.d.boards[world] = top;
    this.save();
    const i = top.indexOf(entry);
    return i < 0 ? 0 : i + 1;
  }

  /** Would this result enter the top 10? */
  qualifies(world: number, levels: number, time: number): boolean {
    const b = this.board(world);
    if (b.length < 10) return levels > 0;
    const last = b[b.length - 1]!;
    return levels > last.levels || (levels === last.levels && time < last.time);
  }

  // ---------------------------------------------------------------- daily + hints
  dailyBest(date: string): number | null {
    return this.d.daily[date] ?? null;
  }

  recordDaily(date: string, time: number): boolean {
    const prev = this.d.daily[date];
    if (prev !== undefined && prev <= time) return false;
    this.d.daily[date] = time;
    // Keep only the last 14 days.
    const keys = Object.keys(this.d.daily).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 14))) delete this.d.daily[k];
    this.save();
    return true;
  }

  hasSeen(hint: string): boolean {
    return this.d.hints.includes(hint);
  }

  /** Returns true the first time a hint id is seen. */
  firstTime(hint: string): boolean {
    if (this.d.hints.includes(hint)) return false;
    this.d.hints.push(hint);
    this.save();
    return true;
  }
}

/** Human-readable unlock requirement. */
export const ruleLabel = (rule: UnlockRule): string => {
  switch (rule.kind) {
    case 'free':
      return 'Free';
    case 'gold':
      return `Earn ${rule.count} gold medals`;
    case 'hard':
      return `Finish World ${rule.world} on Hard`;
    case 'run':
      return rule.levels >= 15 ? 'Finish any world in One Life' : `Clear ${rule.levels} levels in a One Life run`;
    case 'all':
      return `Finish all 4 worlds${{ normal: '', hard: ' on Hard', onelife: ' in One Life' }[rule.mode]}`;
    case 'world':
      return `Finish World ${rule.world}`;
    case 'clear':
      return `Clear Level ${Math.floor(rule.level / 100)}-${rule.level % 100}`;
    case 'stars':
      return `Collect ${rule.count} ★`;
    case 'ad':
      return 'Watch Ad to Unlock';
  }
};

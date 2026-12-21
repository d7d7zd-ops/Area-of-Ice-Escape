import { SKINS, TRAILS, type SkinId, type TrailId, type UnlockRule } from '../config/cosmetics';
import { Storage } from '../engine/Storage';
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
}

interface SaveData {
  v: 1;
  levels: Record<string, LevelRecord>;
  unlockAll: boolean;
  adUnlocks: string[];
  skin: SkinId;
  trail: TrailId;
  daily: Record<string, number>;
  hints: string[];
  totalDeaths: number;
}

export interface RunResult {
  level: LevelData;
  time: number;
  deaths: number;
  starIds: number[];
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
  /** Cosmetics that became available because of this run. */
  unlockedSkins: SkinId[];
  unlockedTrails: TrailId[];
}

const fresh = (): SaveData => ({
  v: 1,
  levels: {},
  unlockAll: false,
  adUnlocks: [],
  skin: 'black-cat',
  trail: 'ice-mist',
  daily: {},
  hints: [],
  totalDeaths: 0,
});

const emptyRecord = (): LevelRecord => ({ cleared: false, bestTime: null, bestDeaths: null, medals: [], stars: [], plays: 0 });

/** Medals a single run qualifies for (Bronze: clear · Silver: ≤ N deaths · Gold: ≤ par · Platinum: 0 deaths + 3★). */
export const medalsFor = (lv: LevelData, time: number, deaths: number, stars: number): Medal[] => {
  const m: Medal[] = ['bronze'];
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
    const raw = Storage.get<Partial<SaveData> | null>('save', null);
    this.d = { ...fresh(), ...(raw && raw.v === 1 ? raw : {}) } as SaveData;
    // The black cat became the hero: saves still on the old default switch over once.
    if (!this.d.hints.includes('cat-hero')) {
      if (this.d.skin === 'frost-cube') this.d.skin = 'black-cat';
      this.d.hints.push('cat-hero');
      this.save();
    }
  }

  private save(): void {
    Storage.set('save', this.d);
  }

  record(id: number): LevelRecord {
    return this.d.levels[id] ?? emptyRecord();
  }

  isUnlocked(id: number): boolean {
    if (id <= 1 || this.d.unlockAll) return true;
    return this.record(id - 1).cleared;
  }

  /** Highest unlocked campaign level not yet cleared (or the last one). */
  nextLevelId(maxId: number): number {
    for (let id = 1; id <= maxId; id++) if (!this.record(id).cleared && this.isUnlocked(id)) return id;
    return maxId;
  }

  get totalStars(): number {
    return Object.values(this.d.levels).reduce((n, r) => n + r.stars.length, 0);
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
    const beforeSkins = SKINS.filter((s) => this.isSkinUnlocked(s.id)).map((s) => s.id);
    const beforeTrails = TRAILS.filter((t) => this.isTrailUnlocked(t.id)).map((t) => t.id);
    const rec = { ...this.record(r.level.id) };
    const earned = medalsFor(r.level, r.time, r.deaths, r.starIds.length);
    const newMedals = earned.filter((m) => !rec.medals.includes(m));
    const firstClear = !rec.cleared;
    const previousBest = rec.bestTime;
    const newBestTime = previousBest === null || r.time < previousBest;
    rec.cleared = true;
    rec.plays++;
    rec.bestTime = newBestTime ? r.time : previousBest;
    rec.bestDeaths = rec.bestDeaths === null ? r.deaths : Math.min(rec.bestDeaths, r.deaths);
    rec.medals = MEDAL_ORDER.filter((m) => rec.medals.includes(m) || earned.includes(m));
    rec.stars = [...new Set([...rec.stars, ...r.starIds])].sort();
    this.d.levels[r.level.id] = rec;
    this.save();
    return {
      earned,
      best: bestMedal(earned)!,
      newMedals,
      firstClear,
      newBestTime,
      previousBest,
      unlockedSkins: SKINS.filter((s) => this.isSkinUnlocked(s.id) && !beforeSkins.includes(s.id)).map((s) => s.id),
      unlockedTrails: TRAILS.filter((t) => this.isTrailUnlocked(t.id) && !beforeTrails.includes(t.id)).map((t) => t.id),
    };
  }

  // ---------------------------------------------------------------- cosmetics
  private ruleMet(rule: UnlockRule, id: string): boolean {
    switch (rule.kind) {
      case 'free':
        return true;
      case 'clear':
        return this.record(rule.level).cleared;
      case 'stars':
        return this.totalStars >= rule.count;
      case 'ad':
        return this.d.adUnlocks.includes(id);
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

  grantAdUnlock(kind: 'skin' | 'trail', id: string): void {
    const key = `${kind}:${id}`;
    if (!this.d.adUnlocks.includes(key)) this.d.adUnlocks.push(key);
    this.save();
  }

  get skin(): SkinId {
    return this.isSkinUnlocked(this.d.skin) ? this.d.skin : 'black-cat';
  }

  get trail(): TrailId {
    return this.isTrailUnlocked(this.d.trail) ? this.d.trail : 'ice-mist';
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
    case 'clear':
      return `Clear Level ${rule.level}`;
    case 'stars':
      return `Collect ${rule.count} ★`;
    case 'ad':
      return 'Watch Ad to Unlock';
  }
};

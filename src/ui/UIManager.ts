import { HALOS, SKINS, TRAILS, type HaloId, type SkinId, type TrailId, type UnlockRule } from '../config/cosmetics';
import { sound } from '../audio/SoundEngine';
import type { DeathCause, Game } from '../Game';
import { HALO_PERKS, PERKS, TRAIL_PERKS, type PerkDef } from '../config/perks';
import { SKIP_DEATHS } from '../level/Assist';
import { solveLevel } from '../level/Bot';
import { STORY, WORLDS, getLevel, ghostKeyOf, levelLabel, nextLevelId, parOf, worldOf, type WorldDef } from '../level/campaign/worlds';
import type { DailyChallenge } from '../level/DailyGenerator';
import { FROST_LEVELS, gradeFor } from '../level/FrostEnergy';
import { LESSONS, TIPS, mechanicsIn, practiceRoom, type Lesson } from '../level/levels/practice';
import { MEDAL_ORDER, bestMedal, ruleLabel, type Medal, type Mode, type Progress, type RunOutcome, type Unlocks } from '../level/Progress';
import type { LevelData } from '../level/types';
import { drawSkin } from '../render/SkinRenderer';
import { drawHalo } from '../render/HaloRenderer';
import { TRAIL_LIFE, Trail, drawTrail } from '../render/TrailRenderer';
import { sdk } from '../sdk/CrazyGamesSDK';
import './styles.css';

type ScreenId = 'title' | 'levels' | 'world' | 'story' | 'skins' | 'daily' | 'pause' | 'results' | 'lesson' | 'none';
type Session =
  | { kind: 'campaign'; id: number; mode: Mode }
  | { kind: 'daily'; ch: DailyChallenge }
  | { kind: 'practice'; lesson: Lesson; id: number }
  | { kind: 'onelife'; world: number; n: number; time: number; got: Unlocks[] };
type ShopTab = 'skins' | 'trails' | 'halos';
type WorldTab = 'normal' | 'hard' | 'onelife';

const ICONS = {
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  restart: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5.5-3.4 9.3-8 11-4.6-1.7-8-5.5-8-11V5z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/></svg>',
};

const MEDAL_TEXT: Record<Medal, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum' };
const DEMO_LEVELS = [201, 107, 301, 206, 414];
const ALL_IDS = WORLDS.flatMap((w) => w.levels.map((l) => l.id));
const TOTAL_STARS = ALL_IDS.length * 3;

export const fmt = (t: number | null): string => {
  if (t === null || !Number.isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
};

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html) el.innerHTML = html;
  return el;
};

const esc = (t: string): string => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const starsHtml = (n: number, total = 3): string =>
  `<span class="stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(Math.max(0, total - n))}</span></span>`;

const medalEl = (m: Medal | null, extra = ''): string => `<span class="medal ${m ?? 'none'} ${extra}"></span>`;

export interface UIDeps {
  game: Game;
  progress: Progress;
  daily: () => DailyChallenge;
  touch: boolean;
  /** Dev flag: Frost Energy on every campaign level. */
  frostEverywhere?: boolean;
}

/**
 * DOM menu layer over the canvas: title (with a self-driving attract demo), level select,
 * Daily Drift, skin & trail shop, pause, results with medals, and the in-game HUD.
 */
export class UIManager {
  private readonly root: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly hudLvl: HTMLElement;
  private readonly hudDeaths: HTMLElement;
  private readonly hudTime: HTMLElement;
  private readonly hudPar: HTMLElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly hudStyle: HTMLElement;
  private readonly hudShield: HTMLElement;
  private readonly hudStars: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly layer: HTMLElement;
  private screen: ScreenId = 'none';
  private screenEl: HTMLElement | null = null;
  private session: Session | null = null;
  private world = 1;
  private worldTab: WorldTab = 'normal';
  private shopTab: ShopTab = 'skins';
  private demoIdx = 0;
  /** Lesson card on screen: its room loops as the demo. */
  private lesson: Lesson | null = null;
  private demoWaits = new Map<number, number[]>();
  private last = { deaths: -1, time: '', stars: '' };
  private dailyCache: DailyChallenge | null = null;

  constructor(private readonly d: UIDeps) {
    this.root = document.getElementById('ui') ?? document.body.appendChild(h('div'));
    this.root.id = 'ui';
    // HUD
    this.hud = h('div', 'hud hidden');
    const left = h('div', 'hud-left');
    this.hudLvl = h('div', 'badge');
    this.hudDeaths = h('div', 'badge deaths');
    const timeBadge = h('div', 'badge');
    this.hudTime = h('span');
    this.hudPar = h('span', 'par');
    timeBadge.append(this.hudTime, this.hudPar);
    this.hudStars = h('div', 'badge');
    this.hudStyle = h('div', 'badge style hidden');
    this.hudShield = h('div', 'badge shield hidden');
    this.hudShield.innerHTML = `${ICONS.shield}<span>SHIELD</span>`;
    left.append(this.hudLvl, this.hudDeaths, timeBadge, this.hudStars, this.hudShield, this.hudStyle);
    const right = h('div', 'hud-right');
    this.muteBtn = this.iconBtn(sound.muted ? ICONS.muted : ICONS.sound, 'Sound', () => this.toggleMute());
    right.append(this.muteBtn, this.iconBtn(ICONS.pause, 'Pause', () => this.openPause()), this.iconBtn(ICONS.restart, 'Restart (R)', () => this.restart()));
    this.skipBtn = h('button', 'btn skip-btn hidden');
    this.skipBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.skipBtn.addEventListener('click', () => this.skipSection());
    this.hud.append(left, right, this.skipBtn);
    this.layer = h('div');
    this.root.append(this.hud, this.layer);

    const g = d.game;
    g.onFrame = () => this.updateHud();
    g.onCleared = (r) => this.onCleared(r);
    g.onDeath = (cause) => this.onDeath(cause);
    g.onDemoEnd = () => window.setTimeout(() => this.nextDemo(), 700);
    // One-time hint the first time the raft auto-orbit engages.
    g.onFirstRaft = () => {
      if (!d.progress.firstTime('raft')) return;
      const touch = g.input.mode === 'touch';
      this.toast(touch ? 'On a raft: <b>let go</b> to circle the deck — drag off it to leave' : 'On a raft: keep the <b>cursor on the raft</b> to circle — point off it to leave', 5000);
    };
    g.onFrostFull = () => {
      if (!d.progress.firstTime('frost-full')) return;
      const act = g.player.hopUnlocked ? 'an <b>extra hop</b>' : 'a <b>speed rush</b>';
      const press = g.input.mode === 'touch' ? `Tap <b>${g.player.hopUnlocked ? 'HOP' : 'RUSH'}</b>` : 'Press <b>Space</b>';
      this.toast(`Frost Energy full! ${press} for ${act}`, 4500);
    };
    g.onMetaKey = (k) => {
      if (k === 'mute') this.toggleMute();
      else if (k === 'pause') this.onPauseKey();
      else if (k === 'restart') {
        if (this.screen === 'none' || this.screen === 'pause' || this.screen === 'results') this.restart();
      } else if (k === 'skip') {
        if (this.screen === 'none') this.skipSection();
      } else if (k === 'confirm') this.primary()?.click();
    };
    if (__DEV_TOOLS__) window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyU' && e.ctrlKey && e.shiftKey) {
        e.preventDefault();
        d.progress.unlockAll();
        this.toast('<b>Developer:</b> all levels unlocked');
        if (this.screen === 'levels') this.showLevels();
        if (this.screen === 'world') this.showWorld(this.world, this.worldTab);
      }
    });
  }

  // ================================================================ flow
  showTitle(): void {
    sdk.gameplayStop();
    this.session = null;
    this.setHud(false);
    this.startDemo();
    sound.playMusic('glacier');
    const el = h('div', 'screen', '');
    el.id = 'title';
    const p = this.d.progress;
    const next = p.nextLevelId(ALL_IDS);
    el.innerHTML = `
      <div class="logo"><div class="t">FROST DRIFT</div><div class="tag">A kitten's slide home</div></div>
      <div class="title-menu">
        <button class="btn primary big" data-act="play" data-primary>${p.record(101).cleared ? `Play ${levelLabel(next)}` : 'Play'}</button>
        <div class="row">
          <button class="btn" data-act="levels">Worlds</button>
          <button class="btn" data-act="daily">Daily Drift</button>
          <button class="btn" data-act="skins">Skins</button>
        </div>
        <div class="foot">${this.d.touch ? 'Drag to steer · Tap HOP' : 'Mouse or A / D to steer · Click or Space to hop'} · ★ ${p.totalStars}/${TOTAL_STARS}</div>
      </div>`;
    this.bind(el, {
      play: () => this.playCampaign(next),
      levels: () => this.showLevels(),
      daily: () => this.showDaily(),
      skins: () => this.showSkins(),
    });
    this.show('title', el);
  }

  /** Put the equipped character, trail and halo on. */
  private dress(): void {
    const g = this.d.game;
    g.skin = this.d.progress.skin;
    g.trailStyle = this.d.progress.trail;
    g.halo = this.d.progress.halo;
  }

  private startDemo(): void {
    const g = this.d.game;
    if (g.demo) return;
    this.playDemo(DEMO_LEVELS[this.demoIdx % DEMO_LEVELS.length]!);
  }

  private nextDemo(): void {
    if (!this.d.game.demo) return;
    if (this.lesson) {
      this.d.game.restartLevel();
      return;
    }
    this.demoIdx++;
    this.playDemo(DEMO_LEVELS[this.demoIdx % DEMO_LEVELS.length]!);
  }

  private playDemo(id: number): void {
    const L = getLevel(id);
    let waits = this.demoWaits.get(id);
    if (!waits) {
      waits = solveLevel(L.data, L.route).waits;
      this.demoWaits.set(id, waits);
    }
    const g = this.d.game;
    g.input.enabled = false;
    this.dress();
    g.startDemo(L.data, L.route, waits);
  }

  /** Start a campaign level (shows the world's story intro the first time). */
  playCampaign(id: number, mode: Mode = 'normal'): void {
    const p = this.d.progress;
    if (!p.isUnlocked(id, mode)) return;
    const w = worldOf(id);
    // World 1 opens straight on the ice: one click from the title to playing.
    if (mode === 'normal' && w.id > 1 && p.firstTime(`world-intro-${w.id}`)) {
      this.showStory(`world-${w.id}`, [w.intro], () => this.playCampaign(id, mode), w);
      return;
    }
    const lesson = mode === 'normal' ? this.pendingLessons(id)[0] : undefined;
    if (lesson) {
      this.showLesson(lesson, id);
      return;
    }
    const L = getLevel(id);
    this.session = { kind: 'campaign', id, mode };
    const frost = this.d.frostEverywhere || FROST_LEVELS.includes(id);
    this.begin(L.data, mode === 'hard' ? { timeScale: L.hardScale, ghostKey: ghostKeyOf(id, true), assist: true, frost } : { ghostKey: ghostKeyOf(id, false), assist: true, frost });
    const touch = this.d.game.input.mode === 'touch';
    if (mode === 'hard') this.toast(`<b>HARD MODE</b> · everything ×${L.hardScale.toFixed(1)} speed`, 2600);
    if (id === 101 && p.firstTime('controls')) {
      this.toast(touch ? '<b>Drag</b> anywhere to steer — ice never stops!' : 'Steer with the <b>mouse</b> (or <b>A / D</b>) — ice never stops!', 5000);
    }
    if (id !== 101 && touch && window.innerHeight > window.innerWidth && p.firstTime('rotate')) {
      this.toast('Tip: turn your phone <b>sideways</b> to see further ahead', 4500);
    }
    if (mode === 'normal') {
      const tips: string[] = [];
      for (const t of mechanicsIn(L.data).tips) {
        if ((TIPS[t].late || !p.record(TIPS[t].intro).cleared) && p.firstTime(`tip-${t}`)) tips.push(TIPS[t].text);
      }
      if (frost && p.firstTime('tip-frost')) tips.push('<b>Frost Energy:</b> ride the edge, drift and slip past danger to fill the <b>STYLE</b> bar up top');
      if (tips.length) this.toast(tips.join('<br/>'), 4000 + 1500 * tips.length);
    }
  }

  // ================================================================ lessons
  /** Mechanics of a level the player has not met yet. */
  private pendingLessons(id: number): Lesson[] {
    const p = this.d.progress;
    const played = p.record(id).cleared;
    return mechanicsIn(getLevel(id).data).lessons.filter((m) => !p.hasSeen(`lesson-${m}`) && (LESSONS[m].late || (!played && !p.record(LESSONS[m].intro).cleared)));
  }

  /** Mark everything in a level as known (deep links and automated runs). */
  skipLessons(id: number): void {
    for (const m of this.pendingLessons(id)) this.d.progress.firstTime(`lesson-${m}`);
  }

  /** New mechanic: the kitten shows it in a loop, then the player may try it. */
  private showLesson(m: Lesson, id: number): void {
    sdk.gameplayStop();
    const g = this.d.game;
    const def = LESSONS[m];
    const theme = getLevel(id).data.theme;
    const room = practiceRoom(m, theme);
    this.session = null;
    this.setHud(false);
    this.dress();
    g.startDemo(room.data, room.route, solveLevel(room.data, room.route).waits);
    sound.playMusic(theme);
    const touch = g.input.mode === 'touch';
    const el = h('div', 'screen lesson');
    el.innerHTML = `
      <div class="panel">
        <div class="sub" style="margin:0">New</div>
        <div class="h1 glow">${def.title}</div>
        <p class="lesson-text">${(touch && def.touch) || def.text}</p>
        <div class="row">
          <button class="btn primary" data-act="try" data-primary>Try it</button>
          <button class="btn" data-act="skip">Skip</button>
        </div>
      </div>`;
    this.bind(el, { try: () => this.startPractice(m, id), skip: () => this.finishLesson(m, id) });
    this.show('lesson', el);
    this.lesson = m;
  }

  private startPractice(m: Lesson, id: number): void {
    this.session = { kind: 'practice', lesson: m, id };
    this.begin(practiceRoom(m, getLevel(id).data.theme).data, { ghostKey: '__demo' });
    const touch = this.d.game.input.mode === 'touch';
    this.toast((touch && LESSONS[m].touch) || LESSONS[m].text, 6000);
  }

  /** Lesson learned or skipped: next new mechanic, or the level itself. */
  private finishLesson(m: Lesson, id: number): void {
    this.d.progress.firstTime(`lesson-${m}`);
    this.playCampaign(id);
  }

  playDaily(): void {
    const ch = this.getDaily();
    this.session = { kind: 'daily', ch };
    this.begin(ch.level, { timeScale: ch.timeScale, ghostKey: `daily-${ch.date}` });
    this.toast(`Daily Drift · <b>${ch.modifier}</b>`, 3000);
  }

  /** One Life: all 15 levels of a world back to back; the first death ends the run. */
  startOneLife(world: number): void {
    if (!this.d.progress.isWorldMastered(world)) return;
    this.session = { kind: 'onelife', world, n: 1, time: 0, got: [] };
    this.playOneLifeLevel();
    this.banner('ONE LIFE');
  }

  private playOneLifeLevel(): void {
    const s = this.session;
    if (!s || s.kind !== 'onelife') return;
    const L = getLevel(s.world * 100 + s.n);
    this.begin(L.data, { ghostKey: '__demo', sameRun: s.n > 1 });
  }

  private begin(level: LevelData, opts: { timeScale?: number; ghostKey?: string; assist?: boolean; frost?: boolean; sameRun?: boolean }): void {
    const g = this.d.game;
    g.stopDemo();
    this.dress();
    g.loadLevel(level, opts);
    sound.playMusic(level.theme);
    this.root.querySelectorAll('.toast').forEach((x) => x.remove()); // tips of the previous screen
    g.input.enabled = true;
    g.resume();
    this.closeScreen();
    this.setHud(true);
    this.last = { deaths: -1, time: '', stars: '' };
    sdk.gameplayStart();
  }

  private restart(): void {
    const s = this.session;
    if (!s) return;
    if (s.kind === 'campaign') this.playCampaign(s.id, s.mode);
    else if (s.kind === 'daily') this.playDaily();
    else if (s.kind === 'practice') this.startPractice(s.lesson, s.id);
    else if (this.screen === 'results' || s.n === 1) this.startOneLife(s.world);
    else this.confirmRestartRun(s.world, s.n - 1);
  }

  /** One Life: a stray R must not throw away the levels already cleared. */
  private confirmRestartRun(world: number, cleared: number): void {
    const g = this.d.game;
    if (g.levels.state === 'dying') return; // the run is already over
    g.pause();
    sdk.gameplayStop();
    const el = h('div', 'screen dim');
    el.innerHTML = `
      <div class="panel">
        <div class="h1 glow">Restart run?</div>
        <div class="sub">You have cleared ${cleared} of 15 levels. Restarting goes back to ${world}-1.</div>
        <div class="col">
          <button class="btn primary" data-act="keep" data-primary>Keep Going</button>
          <button class="btn" data-act="restart">Restart Run</button>
        </div>
      </div>`;
    this.bind(el, { keep: () => this.resume(), restart: () => this.startOneLife(world) });
    this.show('pause', el);
  }

  private skipSection(): void {
    const g = this.d.game;
    const s = this.session;
    if (s?.kind === 'practice') {
      this.skipBtn.blur();
      this.finishLesson(s.lesson, s.id);
      return;
    }
    if (!g.assist.canSkip(g.levels)) return;
    this.skipBtn.blur();
    if (g.paused) this.resume();
    g.skipSection();
    // On the last section the results screen says it.
    if (g.levels.state !== 'cleared') this.toast('Section skipped — this run earns <b>Bronze</b>', 3000);
  }

  private onPauseKey(): void {
    switch (this.screen) {
      case 'none':
        if (this.session) this.openPause();
        break;
      case 'pause':
        this.resume();
        break;
      case 'lesson':
        this.showLevels();
        break;
      case 'world':
        this.showLevels();
        break;
      case 'levels':
      case 'skins':
      case 'daily':
        if (this.session && this.d.game.paused) this.openPause();
        else this.showTitle();
        break;
      case 'results':
        this.showWorld(this.world, this.worldTab);
        break;
      case 'story':
        this.primary()?.click();
        break;
      default:
        break;
    }
  }

  // ================================================================ story
  /** Story card: an illustrated scene and one line per page; Next / tap advances. */
  private showStory(scene: string, pages: string[], done: () => void, world?: WorldDef): void {
    sdk.gameplayStop();
    let i = 0;
    const el = h('div', 'screen dim story');
    const render = (): void => {
      el.innerHTML = `
        <div class="panel story-panel">
          ${world ? `<div class="sub" style="margin:0">World ${world.id}</div><div class="h1 glow" style="color:${world.accent}">${world.name}</div>` : ''}
          <canvas class="story-art" width="640" height="300"></canvas>
          <p class="story-text">${pages[i]}</p>
          <div class="row">
            <button class="btn primary" data-act="next" data-primary>${i < pages.length - 1 ? 'Next' : world ? "Let's go!" : 'Continue'}</button>
            ${pages.length > 1 && i < pages.length - 1 ? '<button class="btn" data-act="skip">Skip</button>' : ''}
          </div>
        </div>`;
      this.bind(el, {
        next: () => {
          if (i < pages.length - 1) {
            i++;
            render();
          } else done();
        },
        skip: () => done(),
      });
      drawStoryArt(el.querySelector<HTMLCanvasElement>('canvas')!, scene, i, this.d.progress.skin);
      (el.querySelector<HTMLElement>('[data-primary]'))?.focus({ preventScroll: true });
    };
    this.setHud(false);
    this.show('story', el);
    render();
  }

  // ================================================================ pause
  openPause(): void {
    if (!this.session || this.screen === 'results') return;
    const g = this.d.game;
    if (g.levels.state === 'cleared') return;
    g.pause();
    g.input.enabled = false;
    sdk.gameplayStop();
    const el = h('div', 'screen dim');
    el.innerHTML = `
      <div class="panel">
        <div class="h1 glow">Paused</div>
        <div class="toggle"><span>Sound</span><button class="btn small" data-act="sound">${sound.muted ? 'Off' : 'On'}</button></div>
        <div class="toggle"><span>Music</span><button class="btn small" data-act="music">${sound.musicEnabled ? 'On' : 'Off'}</button></div>
        <div class="controls">
          <div class="box"><h4>PC</h4>
            Steer: <b>Mouse</b> or <span class="kbd">A</span> <span class="kbd">D</span><br/>
            Hop: <b>Click</b> or <span class="kbd">Space</span><br/>
            <span class="kbd">R</span> restart · <span class="kbd">P</span> pause · <span class="kbd">M</span> mute</div>
          <div class="box"><h4>MOBILE</h4>
            Steer: <b>Drag</b> anywhere<br/>
            Hop: <b>Tap HOP</b> or a 2nd finger<br/>
            Release to keep your heading</div>
        </div>
        <div class="col">
          <button class="btn primary" data-act="resume" data-primary>Resume</button>
          <div class="row">
            ${this.session?.kind === 'practice' ? '<button class="btn" data-act="skip">Skip Practice</button>' : g.assist.canSkip(g.levels) ? '<button class="btn" data-act="skip">Skip Section</button>' : ''}
            <button class="btn" data-act="restart">${this.session?.kind === 'onelife' ? 'Restart Run' : 'Restart Level'}</button>
            <button class="btn" data-act="levels">${this.session?.kind === 'onelife' ? 'Quit Run' : 'Levels'}</button>
          </div>
        </div>
      </div>`;
    this.bind(el, {
      resume: () => this.resume(),
      restart: () => this.restart(),
      skip: () => this.skipSection(),
      levels: () => {
        const s = this.session;
        if (s?.kind === 'daily') this.showDaily();
        else if (s?.kind === 'onelife') this.showWorld(s.world, 'onelife');
        else this.showWorld(s?.kind === 'campaign' || s?.kind === 'practice' ? Math.floor(s.id / 100) : this.world, s?.kind === 'campaign' ? s.mode : 'normal');
      },
      sound: (b) => {
        this.toggleMute();
        b.textContent = sound.muted ? 'Off' : 'On';
      },
      music: (b) => {
        sound.toggleMusic();
        b.textContent = sound.musicEnabled ? 'On' : 'Off';
      },
    });
    this.show('pause', el);
  }

  private resume(): void {
    const g = this.d.game;
    this.closeScreen();
    g.input.enabled = true;
    g.resume();
    sdk.gameplayStart();
  }

  // ================================================================ results
  private onCleared(r: { time: number; deaths: number; starIds: number[]; newBest: boolean; skipped: boolean; style: number | null }): void {
    const s = this.session;
    if (!s) return;
    sdk.gameplayStop();
    const g = this.d.game;
    g.input.enabled = false;
    if (s.kind === 'daily') {
      const pb = this.d.progress.recordDaily(s.ch.date, r.time);
      this.showDailyResults(s.ch, r, pb);
      return;
    }
    if (s.kind === 'practice') {
      this.finishLesson(s.lesson, s.id);
      return;
    }
    if (s.kind === 'onelife') {
      s.time += r.time;
      const got = this.d.progress.recordRun(s.world, s.n);
      s.got.push(got);
      if (s.n >= 15) {
        this.showOneLifeEnd(s.world, 15, s.time, true, s.got);
        return;
      }
      s.n++;
      this.banner(`${s.world}-${s.n}`);
      sdk.gameplayStart();
      this.playOneLifeLevel();
      const won = this.rewardsOf(got)[0];
      if (won) this.toast(`Unlocked: <b>${won.name}</b>!`, 3500);
      return;
    }
    const L = getLevel(s.id);
    const prevStyle = this.d.progress.record(s.id, s.mode).style ?? 0;
    const out = this.d.progress.finishRun({ level: L.data, time: r.time, deaths: r.deaths, starIds: r.starIds, mode: s.mode, skipped: r.skipped, ...(r.style !== null ? { style: r.style } : {}) });
    if ((out.firstClear && s.id % 100 === 15) || out.newMedals.includes('platinum')) sdk.happytime();
    this.showResults(L.data, s.mode, r, out, prevStyle);
  }

  private onDeath(_cause: DeathCause): void {
    const s = this.session;
    if (s?.kind === 'campaign') {
      const n = this.d.game.levels.deathsAtCheckpoint;
      if (n === this.d.game.assist.perk.shieldDeaths) this.toast('<b>Frost Shield!</b> It saves you from one crash or fall', 3500);
      else if (n === SKIP_DEATHS) this.toast('Tough spot? You can <b>skip</b> this section', 3500);
    }
    if (!s || s.kind !== 'onelife') return;
    // One Life: the run ends on the spot (after the shatter beat).
    const g = this.d.game;
    g.input.enabled = false;
    const cleared = s.n - 1;
    const time = s.time + g.levels.time;
    window.setTimeout(() => {
      if (this.session !== s) return; // already restarted
      g.pause();
      this.showOneLifeEnd(s.world, cleared, time, false, s.got);
    }, 450);
  }

  private showResults(lv: LevelData, mode: Mode, r: { time: number; deaths: number; starIds: number[]; skipped: boolean; style: number | null }, out: RunOutcome, prevStyle: number): void {
    const id = lv.id;
    const w = Math.floor(id / 100);
    const n = id % 100;
    const p = this.d.progress;
    const worldDone = n === 15 && out.firstClear;
    const nextId = mode === 'hard' ? (n < 15 ? id + 1 : null) : nextLevelId(id);
    const crit: [Medal, string][] = [
      ['bronze', 'Clear the level'],
      ['silver', `${lv.silverMaxDeaths} deaths or fewer`],
      ['gold', `Finish under ${fmt(lv.parTime)}`],
      ['platinum', 'No deaths + all 3 ★'],
    ];
    const notes: string[] = [];
    const opened: string[] = [];
    if (r.skipped) notes.push('Section skipped: Bronze only. Replay it to earn the other medals!');
    notes.push(...this.rewardNotes([out.unlocked]));
    if (mode === 'normal' && out.firstClear && p.isWorldMastered(w) && this.justMastered(w)) opened.push('<b>Hard</b>', '<b>One Life</b>');
    if (worldDone && mode === 'normal' && w < 4) opened.push(`<b>${WORLDS[w]!.name}</b>`);
    if (opened.length) notes.push(`World ${w}: ${opened.join(', ')} unlocked!`);
    const grade = r.style === null || r.skipped ? null : gradeFor(id, r.style, r.time, lv.parTime);
    const styleRow = grade === null ? '' : `<div class="style-row">Style <b class="grade g-${grade}">${grade}</b> ${r.style}${r.style! > prevStyle ? ' <span class="pb">BEST</span>' : ` · best ${prevStyle}`}</div>`;
    const nextLabel = nextId === null ? null : Math.floor(nextId / 100) !== w ? 'Next World' : 'Next Level';
    const el = h('div', 'screen dim');
    el.innerHTML = `
      <div class="panel results">
        <div class="left">
          <div class="h1 glow">${mode === 'hard' ? 'Hard Cleared!' : 'Level Cleared!'}</div>
          <div class="sub">${levelLabel(id)} · ${esc(lv.name)}</div>
          ${medalEl(out.best, 'xl')}
          <div class="medal-name">${MEDAL_TEXT[out.best]}${out.newMedals.includes(out.best) ? ' · NEW' : ''}</div>
        </div>
        <div class="stats">
          <div class="stat"><div class="k">Time</div><div class="v">${fmt(r.time)}</div></div>
          <div class="stat"><div class="k">Deaths</div><div class="v">${r.deaths}</div></div>
          <div class="stat"><div class="k">Stars</div><div class="v">${starsHtml(r.starIds.length)}</div></div>
        </div>
        <div>${out.newBestTime ? `Personal best <span class="pb">NEW PB!</span>` : `Personal best ${fmt(out.previousBest)}`}</div>
        ${styleRow}
        <ul class="criteria">${crit.map(([m, t]) => `<li class="${out.earned.includes(m) ? 'ok' : ''}">${medalEl(m)} ${t}</li>`).join('')}</ul>
        ${notes.map((x) => `<div class="unlock-note">${x}</div>`).join('')}
        <div class="col">
          ${nextLabel ? `<button class="btn primary big" data-act="next" data-primary>${nextLabel}</button>` : `<button class="btn primary big" data-act="levels" data-primary>World Map</button>`}
          <div class="row">
            <button class="btn" data-act="replay">Replay</button>
            <button class="btn" data-act="levels">Levels</button>
          </div>
        </div>
      </div>`;
    const goNext = async (): Promise<void> => {
      // Midgame ads only ever play here, behind the NEXT button (cooldown handled by the SDK wrapper).
      this.closeScreen();
      await sdk.midgame();
      if (nextId !== null) this.playCampaign(nextId, mode);
    };
    this.bind(el, {
      next: () => {
        if (worldDone && w === 4 && mode === 'normal' && p.firstTime('story-ending')) {
          this.showStory('ending', STORY.ending, () => this.showLevels());
        } else if (id === 101 && p.firstTime('story-prologue')) {
          this.showStory('prologue', STORY.prologue, () => void goNext());
        } else void goNext();
      },
      replay: () => this.restart(),
      levels: () => {
        if (worldDone && w === 4 && mode === 'normal' && p.firstTime('story-ending')) this.showStory('ending', STORY.ending, () => this.showLevels());
        else this.showWorld(w, mode);
      },
    });
    this.bindRewards(el);
    this.setHud(false);
    this.show('results', el);
    this.drawPreviews(el);
  }

  private rewardsOf(u: Unlocks): { key: string; id: string; name: string; rule: UnlockRule; perk?: PerkDef }[] {
    return [
      ...SKINS.filter((x) => u.skins.includes(x.id)).map((x) => ({ key: `skin:${x.id}`, id: x.id, name: x.name, rule: x.unlock, perk: PERKS[x.id] })),
      ...TRAILS.filter((x) => u.trails.includes(x.id)).map((x) => ({ key: `trail:${x.id}`, id: x.id, name: x.name, rule: x.unlock, ...(x.id === 'none' ? {} : { perk: TRAIL_PERKS[x.id] }) })),
      ...HALOS.filter((x) => u.halos.includes(x.id)).map((x) => ({ key: `halo:${x.id}`, id: x.id, name: x.name, rule: x.unlock, ...(x.id === 'halo-none' ? {} : { perk: HALO_PERKS[x.id] }) })),
    ];
  }

  private rewardNotes(got: Unlocks[]): string[] {
    return got.flatMap((u) => this.rewardsOf(u)).map((x) => {
      const kind = x.key.split(':')[0]!;
      const intro = kind === 'halo' ? 'New halo' : kind === 'trail' ? 'New trail' : x.rule.kind === 'world' ? 'A new friend joins you' : 'New character';
      const text = x.perk ? `<b>${x.perk.name}:</b> ${x.perk.text}` : `${ruleLabel(x.rule)}: done!`;
      return `<span class="friend"><canvas width="192" height="144" data-prev="${x.id}"></canvas><span>${intro}: <b>${x.name}</b>!<br/><small>${text}</small></span><button class="btn small primary" data-get="${x.key}">Equip</button></span>`;
    });
  }

  private equip(key: string): void {
    const p = this.d.progress;
    const [kind, id] = key.split(':') as [string, string];
    if (kind === 'skin') p.equipSkin(id as SkinId);
    else if (kind === 'trail') p.equipTrail(id as TrailId);
    else p.equipHalo(id as HaloId);
    this.dress();
  }

  private bindRewards(el: HTMLElement): void {
    const all = [...el.querySelectorAll<HTMLButtonElement>('[data-get]')];
    const kind = (b: HTMLButtonElement): string => b.dataset.get!.split(':')[0]!;
    for (const b of all) {
      b.addEventListener('click', () => {
        sound.click();
        this.equip(b.dataset.get!);
        for (const o of all) {
          if (kind(o) !== kind(b)) continue;
          o.disabled = o === b;
          o.textContent = o === b ? 'Equipped' : 'Equip';
        }
      });
    }
  }

  /** What a world still has to give in one mode, with progress. */
  private rewardStrip(w: number, tab: WorldTab): string {
    const p = this.d.progress;
    const here = (rule: UnlockRule): boolean =>
      (rule.kind === 'world' && tab === 'normal' && rule.world === w) || (rule.kind === 'hard' && tab === 'hard' && rule.world === w) || (rule.kind === 'run' && tab === 'onelife') || (rule.kind === 'all' && rule.mode === tab);
    const done = WORLDS[w - 1]!.levels.filter((l) => p.record(l.id).cleared).length;
    const items = [
      ...TRAILS.map((x) => ({ ...x, open: p.isTrailUnlocked(x.id) })),
      ...SKINS.map((x) => ({ ...x, open: p.isSkinUnlocked(x.id) })),
      ...HALOS.map((x) => ({ ...x, open: p.isHaloUnlocked(x.id) })),
    ].filter((x) => here(x.unlock));
    return `<div class="rewards">${items
      .map((x) => `<div class="reward ${x.open ? 'got' : ''}"><canvas width="192" height="144" data-prev="${x.id}"></canvas><div><b>${x.name}</b><span>${ruleLabel(x.unlock)}</span><span class="n">${x.open ? '✓ Unlocked' : p.ruleProgress(x.unlock) || `${done}/15`}</span></div></div>`)
      .join('')}</div>`;
  }

  private masteredShown = new Set<number>();
  /** True once per world, the moment its 15th Normal clear lands. */
  private justMastered(w: number): boolean {
    if (this.masteredShown.has(w)) return false;
    this.masteredShown.add(w);
    return this.d.progress.firstTime(`mastered-${w}`);
  }

  /** One Life run over (death or full clear): score, name entry, local leaderboard. */
  private showOneLifeEnd(world: number, levels: number, time: number, won: boolean, got: Unlocks[] = []): void {
    sdk.gameplayStop();
    const p = this.d.progress;
    const wd = WORLDS[world - 1]!;
    const qualifies = p.qualifies(world, levels, time);
    if (won) sdk.happytime();
    const el = h('div', 'screen dim');
    const renderBoard = (rank = 0): string => {
      const b = p.board(world);
      if (!b.length) return '<div class="sub">No runs yet — be the first!</div>';
      return `<table class="board"><thead><tr><th>#</th><th>Name</th><th>Levels</th><th>Time</th></tr></thead><tbody>${b
        .map((e, i) => `<tr class="${i + 1 === rank ? 'me' : ''}"><td>${i + 1}</td><td>${esc(e.name)}</td><td>${e.levels}/15</td><td>${fmt(e.time)}</td></tr>`)
        .join('')}</tbody></table>`;
    };
    el.innerHTML = `
      <div class="panel">
        <div class="h1 glow">${won ? 'Flawless!' : 'Run Over'}</div>
        <div class="sub">${wd.name} · One Life</div>
        <div class="stats">
          <div class="stat"><div class="k">Levels</div><div class="v">${levels}/15</div></div>
          <div class="stat"><div class="k">Time</div><div class="v">${fmt(time)}</div></div>
          <div class="stat"><div class="k">Best</div><div class="v">${p.bestRun(world) ? `${p.bestRun(world)}/15` : '--'}</div></div>
        </div>
        ${
          qualifies
            ? `<div class="name-row"><input id="lb-name" maxlength="14" value="${esc(p.playerName)}" aria-label="Your name"/><button class="btn primary" data-act="save">Save Score</button></div>`
            : ''
        }
        ${this.rewardNotes(got).map((n) => `<div class="unlock-note">${n}</div>`).join('')}
        <div class="board-wrap">${renderBoard()}</div>
        <div class="col">
          <button class="btn ${qualifies ? '' : 'primary'} big" data-act="retry" ${qualifies ? '' : 'data-primary'}>Try Again</button>
          <button class="btn" data-act="back">World</button>
        </div>
        <div class="foot">Leaderboard is stored on this device.</div>
      </div>`;
    this.bind(el, {
      save: (b) => {
        const input = el.querySelector<HTMLInputElement>('#lb-name')!;
        const name = input.value.trim() || 'Kitty';
        p.playerName = name;
        const rank = p.addScore(world, { name, levels, time });
        el.querySelector('.board-wrap')!.innerHTML = renderBoard(rank);
        b.closest('.name-row')?.remove();
        if (rank) this.toast(`You placed <b>#${rank}</b>!`);
      },
      retry: () => this.startOneLife(world),
      back: () => this.showWorld(world, 'onelife'),
    });
    this.setHud(false);
    this.show('results', el);
    this.bindRewards(el);
    this.drawPreviews(el);
    el.querySelector<HTMLInputElement>('#lb-name')?.focus();
  }

  private showDailyResults(ch: DailyChallenge, r: { time: number; deaths: number; starIds: number[] }, pb: boolean): void {
    const best = this.d.progress.dailyBest(ch.date);
    const el = h('div', 'screen dim');
    el.innerHTML = `
      <div class="panel">
        <div class="h1 glow">Daily Cleared!</div>
        <div class="sub">${ch.date} · <span class="chip">${ch.modifier}</span></div>
        <div class="stats">
          <div class="stat"><div class="k">Time</div><div class="v">${fmt(r.time)}</div></div>
          <div class="stat"><div class="k">Deaths</div><div class="v">${r.deaths}</div></div>
          <div class="stat"><div class="k">Par</div><div class="v">${fmt(ch.level.parTime)}</div></div>
        </div>
        <div style="margin-bottom:1em">${pb ? `Today's best <span class="pb">NEW PB!</span>` : `Today's best ${fmt(best)}`}</div>
        <div class="col">
          <button class="btn primary big" data-act="replay" data-primary>Try Again</button>
          <button class="btn" data-act="title">Menu</button>
        </div>
      </div>`;
    this.bind(el, { replay: () => this.playDaily(), title: () => this.showTitle() });
    this.setHud(false);
    this.show('results', el);
  }

  // ================================================================ worlds
  /** World map: four world cards. */
  showLevels(): void {
    sdk.gameplayStop();
    if (this.session) {
      this.session = null;
      this.setHud(false);
      this.startDemo();
    }
    const p = this.d.progress;
    const el = h('div', 'screen dim');
    const panel = h('div', 'panel wide');
    panel.innerHTML = `
      <div class="shop-head"><button class="btn small" data-act="back">Back</button><div class="h1" style="margin:0">Worlds</div><div class="badge">★ ${p.totalStars}/${TOTAL_STARS}</div></div>
      <div class="worlds">${WORLDS.map((w) => {
        const open = p.isWorldUnlocked(w.id);
        const done = w.levels.filter((l) => p.record(l.id).cleared).length;
        const mastered = p.isWorldMastered(w.id);
        return `<button class="world-card theme-${w.theme} ${open ? '' : 'locked'}" data-w="${w.id}" ${open ? '' : 'disabled'} style="--accent:${w.accent}">
          <div class="wnum">WORLD ${w.id}</div>
          <div class="wname">${w.name}</div>
          <div class="wtag">${w.tagline}</div>
          ${
            open
              ? `<div class="wprog"><div class="bar"><i style="width:${(done / 15) * 100}%"></i></div><span>${done}/15</span><span>★ ${p.worldStars(w.id)}/45</span></div>
                 ${mastered ? '<div class="wbadges"><span class="chip hard">HARD</span><span class="chip one">ONE LIFE</span></div>' : ''}`
              : `<div class="lock">${ICONS.lock}</div><div class="wtag">Clear ${w.id - 1}-15 to unlock</div>`
          }
        </button>`;
      }).join('')}</div>`;
    el.append(panel);
    panel.querySelectorAll<HTMLButtonElement>('[data-w]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        this.showWorld(Number(b.dataset.w), 'normal');
      }),
    );
    this.bind(el, { back: () => this.showTitle() });
    this.show('levels', el);
    panel.querySelector<HTMLElement>('.world-card:not(.locked)')?.focus();
  }

  /** One world: Normal / Hard level grids, or the One Life leaderboard. */
  showWorld(w: number, tab: WorldTab = 'normal'): void {
    sdk.gameplayStop();
    if (this.session) {
      this.session = null;
      this.setHud(false);
      this.startDemo();
    }
    this.world = w;
    this.worldTab = tab;
    const p = this.d.progress;
    const wd = WORLDS[w - 1]!;
    const mastered = p.isWorldMastered(w);
    const el = h('div', 'screen dim');
    const panel = h('div', 'panel wide');
    const tabBtn = (t: WorldTab, label: string, locked: boolean): string =>
      `<button class="tab ${t === tab ? 'on' : ''}" data-tab="${t}">${locked ? ICONS.lock.replace('<svg', '<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.6;vertical-align:-2px"') + ' ' : ''}${label}</button>`;
    let body = '';
    if (tab !== 'onelife') {
      if (tab === 'hard' && !mastered) {
        body = `<div class="locked-note">${ICONS.lock}<div>Clear all 15 levels of <b>${wd.name}</b> to unlock Hard mode.</div></div>`;
      } else {
        const mode: Mode = tab;
        const next = wd.levels.find((l) => p.isUnlocked(l.id, mode) && !p.record(l.id, mode).cleared)?.id;
        body = `<div class="grid">${wd.levels
          .map((l) => {
            const rec = p.record(l.id, mode);
            const open = p.isUnlocked(l.id, mode);
            return `<button class="card ${open ? '' : 'locked'} ${l.id === next ? 'next' : ''}" data-lv="${l.id}" ${open ? '' : 'disabled'}>
              <div class="num">${levelLabel(l.id)}</div>
              <div class="name">${esc(l.name)}</div>
              ${open ? `${medalEl(bestMedal(rec.medals))}${starsHtml(rec.stars.length)}<div class="meta">${rec.bestTime !== null ? fmt(rec.bestTime) : rec.cleared ? 'Cleared' : 'Not cleared'}</div><div class="goal">Gold ${fmt(parOf(l.id))}</div>` : `<div class="lock">${ICONS.lock}</div>`}
            </button>`;
          })
          .join('')}</div>`;
      }
    } else if (!mastered) {
      body = `<div class="locked-note">${ICONS.lock}<div>Clear all 15 levels of <b>${wd.name}</b> to unlock One Life.</div></div>`;
    } else {
      const b = p.board(w);
      body = `
        <div class="onelife">
          <div class="ol-info"><div class="heart">${ICONS.heart}</div>
            <div><b>One life. Fifteen levels. No checkpoints saved you.</b><br/>Clear ${wd.name} back to back without a single crash. Ranked by levels cleared, then total time.</div></div>
          <button class="btn primary big" data-act="onelife" data-primary>Start Run</button>
          ${
            b.length
              ? `<table class="board"><thead><tr><th>#</th><th>Name</th><th>Levels</th><th>Time</th></tr></thead><tbody>${b
                  .map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.name)}</td><td>${e.levels}/15</td><td>${fmt(e.time)}</td></tr>`)
                  .join('')}</tbody></table>`
              : '<div class="sub">No runs yet — be the first on the board!</div>'
          }
          <div class="foot">Leaderboard is stored on this device.</div>
        </div>`;
    }
    panel.innerHTML = `
      <div class="shop-head"><button class="btn small" data-act="back">Worlds</button><div class="h1" style="margin:0;color:${wd.accent}">${wd.name}</div><div class="badge">★ ${p.worldStars(w)}/45</div></div>
      <div class="tabs">${tabBtn('normal', 'NORMAL', false)}${tabBtn('hard', 'HARD', !mastered)}${tabBtn('onelife', 'ONE LIFE', !mastered)}</div>
      ${this.rewardStrip(w, tab)}
      ${body}`;
    el.append(panel);
    panel.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        this.showWorld(w, b.dataset.tab as WorldTab);
      }),
    );
    panel.querySelectorAll<HTMLButtonElement>('[data-lv]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        this.playCampaign(Number(b.dataset.lv), tab === 'hard' ? 'hard' : 'normal');
      }),
    );
    this.bind(el, { back: () => this.showLevels(), onelife: () => this.startOneLife(w) });
    this.show('world', el);
    this.drawPreviews(panel);
    (panel.querySelector<HTMLElement>('.card.next') ?? panel.querySelector<HTMLElement>('[data-primary]') ?? panel.querySelector<HTMLElement>('.card:not(.locked)'))?.focus();
  }

  // ================================================================ daily
  private getDaily(): DailyChallenge {
    const today = new Date().toISOString().slice(0, 10);
    if (!this.dailyCache || this.dailyCache.date !== today) this.dailyCache = this.d.daily();
    return this.dailyCache;
  }

  showDaily(): void {
    sdk.gameplayStop();
    if (this.session) {
      this.session = null;
      this.setHud(false);
      this.startDemo();
    }
    const ch = this.getDaily();
    const best = this.d.progress.dailyBest(ch.date);
    const el = h('div', 'screen dim');
    el.innerHTML = `
      <div class="panel">
        <div class="h1 glow">Daily Drift</div>
        <div class="sub">${ch.date} (UTC) · new track every day</div>
        <div style="margin-bottom:0.8em"><span class="chip">${ch.modifier}</span></div>
        <div class="sub">${ch.templates.join(' → ')}</div>
        <div class="stats">
          <div class="stat"><div class="k">Your best</div><div class="v">${fmt(best)}</div></div>
          <div class="stat"><div class="k">Par</div><div class="v">${fmt(ch.level.parTime)}</div></div>
          <div class="stat"><div class="k">Theme</div><div class="v" style="font-size:1em;text-transform:uppercase">${ch.level.theme}</div></div>
        </div>
        <div class="col">
          <button class="btn primary big" data-act="play" data-primary>Play</button>
          <button class="btn" data-act="back">Back</button>
        </div>
      </div>`;
    this.bind(el, { play: () => this.playDaily(), back: () => this.showTitle() });
    this.show('daily', el);
  }

  // ================================================================ shop
  showSkins(): void {
    sdk.gameplayStop();
    const p = this.d.progress;
    const el = h('div', 'screen dim');
    const panel = h('div', 'panel wide');
    const items =
      this.shopTab === 'skins'
        ? SKINS.map((s) => ({ id: s.id, name: s.name, rule: s.unlock, unlocked: p.isSkinUnlocked(s.id), equipped: p.skin === s.id }))
        : this.shopTab === 'trails'
          ? TRAILS.map((t) => ({ id: t.id, name: t.name, rule: t.unlock, unlocked: p.isTrailUnlocked(t.id), equipped: p.trail === t.id }))
          : HALOS.map((t) => ({ id: t.id, name: t.name, rule: t.unlock, unlocked: p.isHaloUnlocked(t.id), equipped: p.halo === t.id }));
    const perks: Partial<Record<string, PerkDef>> = this.shopTab === 'skins' ? PERKS : this.shopTab === 'trails' ? TRAIL_PERKS : HALO_PERKS;
    // Ad rewards only exist where a real ad can play; items already unlocked stay.
    const adsOn = sdk.available || import.meta.env.DEV;
    const shown = items.filter((it) => it.rule.kind !== 'ad' || it.unlocked || adsOn);
    panel.innerHTML = `
      <div class="shop-head"><button class="btn small" data-act="back">Back</button><div class="h1" style="margin:0">Skins</div><div class="badge">★ ${p.totalStars}/${TOTAL_STARS}</div></div>
      <div class="tabs">
        <button class="tab ${this.shopTab === 'skins' ? 'on' : ''}" data-tab="skins">CHARACTERS</button>
        <button class="tab ${this.shopTab === 'trails' ? 'on' : ''}" data-tab="trails">TRAILS</button>
        <button class="tab ${this.shopTab === 'halos' ? 'on' : ''}" data-tab="halos">HALOS</button>
      </div>
      <div class="shop-grid ${this.shopTab}">${shown
        .map(
          (it) => `<div class="item ${it.equipped ? 'equipped' : ''}">
            <canvas width="384" height="288" data-prev="${it.id}"></canvas>
            <div class="name">${it.name}</div>
            <div class="perk">${perks[it.id] ? `<b>${perks[it.id]!.name}</b>${perks[it.id]!.text}` : this.shopTab === 'trails' ? 'Plain skating, no bonus' : 'Bare ears, no bonus'}</div>
            <div class="req">${it.unlocked ? (it.equipped ? 'Equipped' : 'Unlocked') : [ruleLabel(it.rule), p.ruleProgress(it.rule)].filter(Boolean).join(' · ')}</div>
            ${
              it.equipped
                ? '<button class="btn small" disabled>Equipped</button>'
                : it.unlocked
                  ? `<button class="btn small primary" data-equip="${it.id}">Equip</button>`
                  : it.rule.kind === 'ad'
                    ? `<button class="btn small ad" data-ad="${it.id}">▶ Watch Ad</button>`
                    : `<button class="btn small" disabled>${ICONS.lock.replace('<svg', '<svg style="width:16px;height:16px;stroke:#fff;fill:none;stroke-width:2.4;vertical-align:-3px"')} Locked</button>`
            }
          </div>`,
        )
        .join('')}</div>`;
    el.append(panel);
    panel.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        this.shopTab = b.dataset.tab as ShopTab;
        this.showSkins();
      }),
    );
    panel.querySelectorAll<HTMLButtonElement>('[data-equip]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        this.equip(`${this.shopTab.slice(0, -1)}:${b.dataset.equip}`);
        this.showSkins();
      }),
    );
    panel.querySelectorAll<HTMLButtonElement>('[data-ad]').forEach((b) =>
      b.addEventListener('click', async () => {
        b.disabled = true;
        b.textContent = 'Loading…';
        const ok = await sdk.rewarded();
        if (ok) {
          p.grantAdUnlock(this.shopTab === 'skins' ? 'skin' : 'trail', b.dataset.ad!);
          this.toast('Unlocked! Enjoy your new look.');
        } else this.toast('Ad unavailable — try again later.');
        this.showSkins();
      }),
    );
    this.bind(el, { back: () => this.showTitle() });
    this.show('skins', el);
    this.drawPreviews(panel);
  }

  private drawPreviews(panel: HTMLElement): void {
    const live: ((now: number) => void)[] = [];
    panel.querySelectorAll<HTMLCanvasElement>('canvas[data-prev]').forEach((c) => {
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const id = c.dataset.prev!;
      const s = c.width / 4; // px per tile
      const paint = (draw: () => void): void => {
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.save();
        ctx.scale(s, s);
        draw();
        ctx.restore();
      };
      if (HALOS.some((x) => x.id === id)) {
        live.push((now) =>
          paint(() => {
            ctx.translate(2, 1.95);
            drawSkin(ctx, this.d.progress.skin, 1.35, now);
            drawHalo(ctx, id as HaloId, 0, -1.33, now, 1.7);
          }),
        );
        return;
      }
      if (!TRAILS.some((t) => t.id === id)) {
        paint(() => {
          ctx.translate(2, 1.5);
          ctx.rotate(-0.3);
          drawSkin(ctx, id as SkinId, 1.3, 0.4, -0.3);
        });
        return;
      }
      // The character skates laps, leaving the real trail.
      const skin = this.d.progress.skin;
      const at = (t: number): { x: number; y: number } => ({ x: 2 + Math.cos(t * 3.1) * 1.3, y: 1.55 + Math.sin(t * 3.1) * 0.85 });
      const tr = new Trail();
      let t = 0;
      live.push((now) => {
        if (now - t > TRAIL_LIFE) t = now - TRAIL_LIFE;
        for (; t <= now; t += 1 / 60) tr.push(at(t), t);
        tr.prune(now);
        const p = at(now);
        const q = at(now + 0.02);
        const heading = Math.atan2(q.y - p.y, q.x - p.x);
        paint(() => {
          drawTrail(ctx, tr, id as TrailId, now, p, skin);
          ctx.translate(p.x, p.y - 0.12);
          ctx.rotate(heading);
          drawSkin(ctx, skin, 0.74, now, heading, { curl: 1, roll: now * 7.5 });
        });
      });
    });
    if (!live.length) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now() - 1500;
    const frame = (ms: number): void => {
      if (!panel.isConnected) return;
      for (const f of live) f(Math.max(0, ms - start) / 1000);
      if (!still) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // ================================================================ HUD + helpers
  private setHud(on: boolean): void {
    this.hud.classList.toggle('hidden', !on);
  }

  private updateHud(): void {
    if (this.hud.classList.contains('hidden')) return;
    const s = this.d.game.hud;
    const ses = this.session;
    const lvl =
      ses?.kind === 'practice'
        ? 'PRACTICE'
        : s.id === 999
        ? 'DAILY'
        : ses?.kind === 'onelife'
          ? `♥ ONE LIFE ${levelLabel(s.id)}`
          : ses?.kind === 'campaign' && ses.mode === 'hard'
            ? `HARD ${levelLabel(s.id)}`
            : levelLabel(s.id);
    if (this.hudLvl.textContent !== lvl) this.hudLvl.textContent = lvl;
    if (s.deaths !== this.last.deaths) {
      if (this.last.deaths >= 0 && s.deaths > this.last.deaths) {
        this.hudDeaths.classList.remove('bump');
        void this.hudDeaths.offsetWidth;
        this.hudDeaths.classList.add('bump');
      }
      this.last.deaths = s.deaths;
      this.hudDeaths.textContent = ses?.kind === 'onelife' ? `${ses.n - 1}/15 CLEARED` : `DEATHS: ${s.deaths}`;
    }
    const t = fmt(ses?.kind === 'onelife' ? ses.time + s.time : s.time);
    if (t !== this.last.time) {
      this.last.time = t;
      this.hudTime.textContent = t;
    }
    // Gold target next to the clock; hidden where it cannot be earned.
    const par = ses?.kind === 'onelife' || ses?.kind === 'practice' || s.skipped ? '' : `${ses?.kind === 'daily' ? 'PAR' : 'GOLD'} ${fmt(s.par)}`;
    if (this.hudPar.textContent !== par) this.hudPar.textContent = par;
    this.hudPar.classList.toggle('missed', s.time > s.par);
    const style = s.style === null || s.skipped ? '' : `STYLE ${s.style}${s.combo > 1 ? ` ×${s.combo}` : ''}`;
    if (this.hudStyle.textContent !== style) {
      this.hudStyle.textContent = style;
      // The badge answers every stylish move, so no words need to pop up on the track.
      if (s.combo > 0) this.hudStyle.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], 180);
    }
    this.hudStyle.classList.toggle('hidden', !style);
    this.hudStyle.style.setProperty('--energy', `${Math.round(s.energy * 100)}%`);
    this.hudStyle.classList.toggle('full', s.energy >= 1);
    this.hudShield.classList.toggle('hidden', !s.shield);
    const practice = ses?.kind === 'practice';
    this.hudDeaths.classList.toggle('hidden', practice);
    this.hudStars.classList.toggle('hidden', practice);
    this.skipBtn.classList.toggle('hidden', !s.canSkip && !practice);
    const skip = `Skip ${practice ? 'practice' : 'section'}${this.d.game.input.mode === 'touch' ? '' : ' (N)'}`;
    if (this.skipBtn.textContent !== skip) this.skipBtn.textContent = skip;
    const st = `★ ${s.stars}/${s.starsTotal}`;
    if (st !== this.last.stars) {
      this.last.stars = st;
      this.hudStars.textContent = st;
    }
  }

  private toggleMute(): void {
    sound.toggleMute();
    this.muteBtn.innerHTML = sound.muted ? ICONS.muted : ICONS.sound;
  }

  private iconBtn(svg: string, label: string, fn: () => void): HTMLButtonElement {
    const b = h('button', 'icon-btn', svg);
    b.setAttribute('aria-label', label);
    b.title = label;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLElement).blur();
      fn();
    });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    return b;
  }

  private bind(el: HTMLElement, acts: Record<string, (b: HTMLButtonElement) => void>): void {
    el.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => {
      const fn = acts[b.dataset.act!];
      if (fn)
        b.addEventListener('click', () => {
          sound.click();
          fn(b);
        });
    });
  }

  private show(id: ScreenId, el: HTMLElement): void {
    // Tips belong to the track: they would cover the headline.
    if (id === 'pause' || id === 'results' || id === 'story') this.root.querySelectorAll('.toast').forEach((x) => x.remove());
    this.closeScreen();
    this.screen = id;
    this.screenEl = el;
    this.layer.append(el);
    this.d.game.input.enabled = false;
    (el.querySelector<HTMLElement>('[data-primary]') ?? el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  private closeScreen(): void {
    this.screenEl?.remove();
    this.screenEl = null;
    this.lesson = null;
    this.screen = 'none';
  }

  private primary(): HTMLButtonElement | null {
    return this.screenEl?.querySelector<HTMLButtonElement>('[data-primary]') ?? null;
  }

  toast(html: string, ms = 2600): void {
    // One at a time: they share the same spot.
    this.root.querySelectorAll('.toast').forEach((x) => x.remove());
    const t = h('div', 'toast', html);
    this.root.append(t);
    window.setTimeout(() => {
      t.classList.add('hide');
      window.setTimeout(() => t.remove(), 320);
    }, ms);
  }

  banner(text: string): void {
    const b = h('div', 'banner', text);
    this.root.append(b);
    window.setTimeout(() => b.remove(), 1700);
  }
}

export { MEDAL_ORDER };

/** Illustrated story vignettes, drawn procedurally with the hero kitten. */
const drawStoryArt = (c: HTMLCanvasElement, scene: string, page: number, skin: SkinId): void => {
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const W = c.width;
  const H = c.height;
  const sky: Record<string, [string, string]> = {
    prologue: ['#0B1D3A', '#1D3F6E'],
    ending: ['#2B1D4F', '#F2A65A'],
    'world-1': ['#0B1D3A', '#2A5C8C'],
    'world-2': ['#1F0B0B', '#7A2A10'],
    'world-3': ['#08201F', '#1F5C4E'],
    'world-4': ['#33265F', '#E58BC5'],
  };
  const [a, b] = sky[scene] ?? sky.prologue!;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // stars
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 97) % W, (i * 53) % (H * 0.6), 2, 2);
  const kitten = (x: number, y: number, s: number, curl = 0, asleep = false): void => {
    ctx.save();
    ctx.translate(x, y);
    drawSkin(ctx, skin, s, page * 1.3 + 0.4, 0, { curl, roll: 0, asleep });
    ctx.restore();
  };
  if (scene === 'ending') {
    // Cozy house with a glowing window.
    ctx.fillStyle = '#3A2A4A';
    ctx.fillRect(W * 0.55, H * 0.38, W * 0.3, H * 0.5);
    ctx.beginPath();
    ctx.moveTo(W * 0.52, H * 0.4);
    ctx.lineTo(W * 0.7, H * 0.18);
    ctx.lineTo(W * 0.88, H * 0.4);
    ctx.fillStyle = '#5A3A5A';
    ctx.fill();
    const wg = ctx.createRadialGradient(W * 0.7, H * 0.55, 4, W * 0.7, H * 0.55, 80);
    wg.addColorStop(0, 'rgba(255,220,120,0.9)');
    wg.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = wg;
    ctx.fillRect(W * 0.55, H * 0.4, W * 0.3, H * 0.4);
    ctx.fillStyle = '#FFE08A';
    ctx.fillRect(W * 0.65, H * 0.48, W * 0.1, H * 0.14);
    ctx.fillStyle = '#E8EEF7';
    ctx.fillRect(0, H * 0.86, W, H * 0.14);
    kitten(W * 0.3, H * 0.66, page >= 1 ? 70 : 60, page >= 1 ? 0 : 0);
    if (page >= 1) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(W * 0.42, H * 0.82, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  // Floating ice floe on a dark sea.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, H * 0.78, W, H * 0.22);
  const floeX = scene === 'prologue' && page === 1 ? W * 0.62 : W * 0.5;
  ctx.fillStyle = '#1E6B8C';
  ctx.beginPath();
  ctx.ellipse(floeX, H * 0.8, 120, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = scene === 'world-2' ? '#74EBD5' : scene === 'world-3' ? '#7CF2C9' : scene === 'world-4' ? '#BFE6FF' : '#5CE1E6';
  ctx.beginPath();
  ctx.ellipse(floeX, H * 0.74, 120, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  if (scene === 'prologue' && page === 0) {
    kitten(floeX, H * 0.62, 56, 1, true);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px system-ui';
    ctx.fillText('z', floeX + 40, H * 0.46);
    ctx.font = 'bold 16px system-ui';
    ctx.fillText('z', floeX + 58, H * 0.38);
  } else {
    kitten(floeX, H * 0.6, 60, 0);
  }
  if (scene === 'world-2') {
    ctx.fillStyle = 'rgba(255,110,20,0.6)';
    ctx.fillRect(0, H * 0.9, W, H * 0.1);
  }
};

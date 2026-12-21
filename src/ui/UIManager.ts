import { SKINS, TRAILS, type SkinId, type TrailId } from '../config/cosmetics';
import { sound } from '../audio/SoundEngine';
import type { Game } from '../Game';
import { solveLevel } from '../level/Bot';
import type { DailyChallenge } from '../level/DailyGenerator';
import { MEDAL_ORDER, bestMedal, ruleLabel, type Medal, type Progress, type RunOutcome } from '../level/Progress';
import type { LevelDef } from '../level/levels/course';
import type { LevelData } from '../level/types';
import { drawSkin } from '../render/SkinRenderer';
import { Trail, drawTrail } from '../render/TrailRenderer';
import { sdk } from '../sdk/CrazyGamesSDK';
import './styles.css';

type ScreenId = 'title' | 'levels' | 'skins' | 'daily' | 'pause' | 'results' | 'none';
type Session = { kind: 'campaign'; level: LevelData } | { kind: 'daily'; ch: DailyChallenge };

const ICONS = {
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  restart: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
};

const MEDAL_TEXT: Record<Medal, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum' };
const CHAPTERS = [
  { n: 1, label: '01 GLACIER' },
  { n: 2, label: '02 RIFT' },
  { n: 3, label: '03 MAGMA' },
];
const DEMO_LEVELS = [11, 5, 9, 13, 15];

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

const starsHtml = (n: number, total = 3): string =>
  `<span class="stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(Math.max(0, total - n))}</span></span>`;

const medalEl = (m: Medal | null, extra = ''): string => `<span class="medal ${m ?? 'none'} ${extra}"></span>`;

export interface UIDeps {
  game: Game;
  progress: Progress;
  defs: LevelDef[];
  daily: () => DailyChallenge;
  touch: boolean;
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
  private readonly hudStars: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly layer: HTMLElement;
  private screen: ScreenId = 'none';
  private screenEl: HTMLElement | null = null;
  private session: Session | null = null;
  private chapter = 1;
  private shopTab: 'skins' | 'trails' = 'skins';
  private demoIdx = 0;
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
    this.hudTime = h('div', 'badge');
    this.hudStars = h('div', 'badge');
    left.append(this.hudLvl, this.hudDeaths, this.hudTime, this.hudStars);
    const right = h('div', 'hud-right');
    this.muteBtn = this.iconBtn(sound.muted ? ICONS.muted : ICONS.sound, 'Sound', () => this.toggleMute());
    right.append(this.muteBtn, this.iconBtn(ICONS.pause, 'Pause', () => this.openPause()), this.iconBtn(ICONS.restart, 'Restart (R)', () => this.restart()));
    this.hud.append(left, right);
    this.layer = h('div');
    this.root.append(this.hud, this.layer);

    const g = d.game;
    g.onFrame = () => this.updateHud();
    g.onCleared = (r) => this.onCleared(r);
    g.onDemoEnd = () => window.setTimeout(() => this.nextDemo(), 700);
    // One-time hint the first time the raft auto-orbit engages.
    g.onFirstRaft = () => {
      if (!d.progress.firstTime('raft')) return;
      const touch = g.input.mode === 'touch';
      this.toast(touch ? 'On a raft: <b>let go</b> to circle the deck — drag off it to leave' : 'On a raft: keep the <b>cursor on the raft</b> to circle — point off it to leave', 5000);
    };
    g.onMetaKey = (k) => {
      if (k === 'mute') this.toggleMute();
      else if (k === 'pause') this.onEscape();
      else if (k === 'restart') {
        if (this.screen === 'none' || this.screen === 'pause' || this.screen === 'results') this.restart();
      } else if (k === 'confirm') this.primary()?.click();
    };
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyU' && e.ctrlKey && e.shiftKey) {
        e.preventDefault();
        d.progress.unlockAll();
        this.toast('<b>Developer:</b> all levels unlocked');
        if (this.screen === 'levels') this.showLevels();
      }
    });
  }

  // ================================================================ flow
  showTitle(): void {
    sdk.gameplayStop();
    this.session = null;
    this.setHud(false);
    this.startDemo();
    const el = h('div', 'screen', '');
    el.id = 'title';
    const next = this.d.progress.nextLevelId(this.d.defs.length);
    el.innerHTML = `
      <div class="logo"><div class="t">FROST DRIFT</div><div class="tag">No brakes. Pure ice.</div></div>
      <div class="title-menu">
        <button class="btn primary big" data-act="play" data-primary>Play</button>
        <div class="row">
          <button class="btn" data-act="levels">Levels</button>
          <button class="btn" data-act="daily">Daily Drift</button>
          <button class="btn" data-act="skins">Skins</button>
        </div>
        <div class="foot">${this.d.touch ? 'Drag to steer · Tap HOP' : 'Mouse or A / D to steer · Click or Space to hop'} · ★ ${this.d.progress.totalStars}/45</div>
      </div>`;
    this.bind(el, {
      play: () => this.playCampaign(next),
      levels: () => this.showLevels(),
      daily: () => this.showDaily(),
      skins: () => this.showSkins(),
    });
    this.show('title', el);
  }

  private startDemo(): void {
    const g = this.d.game;
    if (g.demo) return;
    this.playDemo(DEMO_LEVELS[this.demoIdx % DEMO_LEVELS.length]!);
  }

  private nextDemo(): void {
    if (!this.d.game.demo) return;
    this.demoIdx++;
    this.playDemo(DEMO_LEVELS[this.demoIdx % DEMO_LEVELS.length]!);
  }

  private playDemo(id: number): void {
    const def = this.d.defs.find((x) => x.data.id === id);
    if (!def) return;
    let waits = this.demoWaits.get(id);
    if (!waits) {
      waits = solveLevel(def.data, def.route).waits;
      this.demoWaits.set(id, waits);
    }
    const g = this.d.game;
    g.input.enabled = false;
    g.skin = this.d.progress.skin;
    g.trailStyle = this.d.progress.trail;
    g.startDemo(def.data, def.route, waits);
  }

  playCampaign(id: number): void {
    const def = this.d.defs.find((x) => x.data.id === id);
    if (!def || !this.d.progress.isUnlocked(id)) return;
    this.session = { kind: 'campaign', level: def.data };
    this.begin(def.data, {});
    const touch = this.d.game.input.mode === 'touch';
    if (id === 1 && this.d.progress.firstTime('controls')) {
      this.toast(touch ? '<b>Drag</b> anywhere to steer — ice never stops!' : 'Steer with the <b>mouse</b> (or <b>A / D</b>) — ice never stops!', 5000);
    }
    if (def.data.unlockHop && this.d.progress.firstTime('hop')) {
      this.banner('HOP UNLOCKED!');
      this.toast(touch ? 'Tap <b>HOP</b> (or a 2nd finger) to blink over gaps' : '<b>Click</b> or <b>Space</b> to blink over gaps', 5500);
    }
  }

  playDaily(): void {
    const ch = this.getDaily();
    this.session = { kind: 'daily', ch };
    this.begin(ch.level, { timeScale: ch.timeScale, ghostKey: `daily-${ch.date}` });
    this.toast(`Daily Drift · <b>${ch.modifier}</b>`, 3000);
  }

  private begin(level: LevelData, opts: { timeScale?: number; ghostKey?: string }): void {
    const g = this.d.game;
    g.stopDemo();
    g.skin = this.d.progress.skin;
    g.trailStyle = this.d.progress.trail;
    g.loadLevel(level, opts);
    g.input.enabled = true;
    g.resume();
    this.closeScreen();
    this.setHud(true);
    this.last = { deaths: -1, time: '', stars: '' };
    sdk.gameplayStart();
  }

  private restart(): void {
    if (!this.session) return;
    if (this.session.kind === 'campaign') this.playCampaign(this.session.level.id);
    else this.playDaily();
  }

  private onEscape(): void {
    switch (this.screen) {
      case 'none':
        if (this.session) this.openPause();
        break;
      case 'pause':
        this.resume();
        break;
      case 'levels':
      case 'skins':
      case 'daily':
        if (this.session && this.d.game.paused) this.openPause();
        else this.showTitle();
        break;
      case 'results':
        this.showLevels();
        break;
      default:
        break;
    }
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
        <div class="controls">
          <div class="box"><h4>PC</h4>
            Steer: <b>Mouse</b> or <span class="kbd">A</span> <span class="kbd">D</span><br/>
            Hop: <b>Click</b> or <span class="kbd">Space</span><br/>
            <span class="kbd">R</span> restart · <span class="kbd">Esc</span> pause · <span class="kbd">M</span> mute</div>
          <div class="box"><h4>MOBILE</h4>
            Steer: <b>Drag</b> anywhere<br/>
            Hop: <b>Tap HOP</b> or a 2nd finger<br/>
            Release to keep your heading</div>
        </div>
        <div class="col">
          <button class="btn primary" data-act="resume" data-primary>Resume</button>
          <div class="row">
            <button class="btn" data-act="restart">Restart Level</button>
            <button class="btn" data-act="levels">Levels</button>
          </div>
        </div>
      </div>`;
    this.bind(el, {
      resume: () => this.resume(),
      restart: () => this.restart(),
      levels: () => (this.session?.kind === 'daily' ? this.showDaily() : this.showLevels()),
      sound: (b) => {
        this.toggleMute();
        b.textContent = sound.muted ? 'Off' : 'On';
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
  private onCleared(r: { time: number; deaths: number; starIds: number[]; newBest: boolean }): void {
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
    const lv = s.level;
    const out = this.d.progress.finishRun({ level: lv, time: r.time, deaths: r.deaths, starIds: r.starIds });
    if ((out.firstClear && [5, 10, 15].includes(lv.id)) || out.newMedals.includes('platinum')) sdk.happytime();
    this.showResults(lv, r, out);
  }

  private showResults(lv: LevelData, r: { time: number; deaths: number; starIds: number[] }, out: RunOutcome): void {
    const next = this.d.defs.find((x) => x.data.id === lv.id + 1);
    const crit: [Medal, string][] = [
      ['bronze', 'Clear the level'],
      ['silver', `${lv.silverMaxDeaths} deaths or fewer`],
      ['gold', `Finish under ${fmt(lv.parTime)}`],
      ['platinum', 'No deaths + all 3 ★'],
    ];
    const unlocks = [
      ...out.unlockedSkins.map((id) => SKINS.find((k) => k.id === id)!.name),
      ...out.unlockedTrails.map((id) => TRAILS.find((k) => k.id === id)!.name),
    ];
    const el = h('div', 'screen dim');
    el.innerHTML = `
      <div class="panel results">
        <div class="left">
          <div class="h1 glow">Level Cleared!</div>
          <div class="sub">LVL ${String(lv.id).padStart(2, '0')} · ${lv.name}</div>
          ${medalEl(out.best, 'xl')}
          <div class="medal-name">${MEDAL_TEXT[out.best]}${out.newMedals.includes(out.best) ? ' · NEW' : ''}</div>
        </div>
        <div class="stats">
          <div class="stat"><div class="k">Time</div><div class="v">${fmt(r.time)}</div></div>
          <div class="stat"><div class="k">Deaths</div><div class="v">${r.deaths}</div></div>
          <div class="stat"><div class="k">Stars</div><div class="v">${starsHtml(r.starIds.length)}</div></div>
        </div>
        <div>${out.newBestTime ? `Personal best <span class="pb">NEW PB!</span>` : `Personal best ${fmt(out.previousBest)}`}</div>
        <ul class="criteria">${crit.map(([m, t]) => `<li class="${out.earned.includes(m) ? 'ok' : ''}">${medalEl(m)} ${t}</li>`).join('')}</ul>
        ${unlocks.length ? `<div class="unlock-note">Unlocked: ${unlocks.join(', ')}!</div>` : ''}
        <div class="col">
          ${next ? '<button class="btn primary big" data-act="next" data-primary>Next Level</button>' : '<button class="btn primary big" data-act="levels" data-primary>All Levels</button>'}
          <div class="row">
            <button class="btn" data-act="replay">Replay</button>
            ${next ? '<button class="btn" data-act="levels">Levels</button>' : '<button class="btn" data-act="title">Menu</button>'}
          </div>
        </div>
      </div>`;
    this.bind(el, {
      next: async () => {
        // Midgame ads only ever play here, behind the NEXT LEVEL button (cooldown handled by the SDK wrapper).
        this.closeScreen();
        await sdk.midgame();
        if (next) this.playCampaign(next.data.id);
      },
      replay: () => this.restart(),
      levels: () => this.showLevels(),
      title: () => this.showTitle(),
    });
    this.setHud(false);
    this.show('results', el);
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

  // ================================================================ level select
  showLevels(): void {
    sdk.gameplayStop();
    if (this.session) {
      this.session = null;
      this.setHud(false);
      this.startDemo();
    }
    const p = this.d.progress;
    const next = p.nextLevelId(this.d.defs.length);
    const el = h('div', 'screen dim');
    const panel = h('div', 'panel wide');
    const tabs = CHAPTERS.map((c) => `<button class="tab ${c.n === this.chapter ? 'on' : ''}" data-ch="${c.n}">${c.label}</button>`).join('');
    const cards = this.d.defs
      .filter((x) => x.data.chapter === this.chapter)
      .map(({ data: lv }) => {
        const rec = p.record(lv.id);
        const open = p.isUnlocked(lv.id);
        const m = bestMedal(rec.medals);
        return `<button class="card ${open ? '' : 'locked'} ${open && lv.id === next && !rec.cleared ? 'next' : ''}" data-lv="${lv.id}" ${open ? '' : 'disabled'}>
          <div class="num">${String(lv.id).padStart(2, '0')}</div>
          <div class="name">${lv.name}</div>
          ${open ? `${medalEl(m)}${starsHtml(rec.stars.length)}<div class="meta">${rec.bestTime !== null ? fmt(rec.bestTime) : 'Not cleared'}</div>` : `<div class="lock">${ICONS.lock}</div>`}
        </button>`;
      })
      .join('');
    panel.innerHTML = `
      <div class="shop-head"><button class="btn small" data-act="back">${'Back'}</button><div class="h1" style="margin:0">Levels</div><div class="badge">★ ${p.totalStars}/45</div></div>
      <div class="tabs">${tabs}</div>
      <div class="grid">${cards}</div>`;
    el.append(panel);
    panel.querySelectorAll<HTMLButtonElement>('[data-ch]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        this.chapter = Number(b.dataset.ch);
        this.showLevels();
      }),
    );
    panel.querySelectorAll<HTMLButtonElement>('[data-lv]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        this.playCampaign(Number(b.dataset.lv));
      }),
    );
    this.bind(el, { back: () => this.showTitle() });
    this.show('levels', el);
    (panel.querySelector<HTMLElement>('.card.next') ?? panel.querySelector<HTMLElement>('.card:not(.locked)'))?.focus();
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
        : TRAILS.map((t) => ({ id: t.id, name: t.name, rule: t.unlock, unlocked: p.isTrailUnlocked(t.id), equipped: p.trail === t.id }));
    panel.innerHTML = `
      <div class="shop-head"><button class="btn small" data-act="back">Back</button><div class="h1" style="margin:0">Skins</div><div class="badge">★ ${p.totalStars}/45</div></div>
      <div class="tabs">
        <button class="tab ${this.shopTab === 'skins' ? 'on' : ''}" data-tab="skins">CHARACTERS</button>
        <button class="tab ${this.shopTab === 'trails' ? 'on' : ''}" data-tab="trails">ICE TRAILS</button>
      </div>
      <div class="shop-grid">${items
        .map(
          (it) => `<div class="item ${it.equipped ? 'equipped' : ''}">
            <canvas width="192" height="144" data-prev="${it.id}"></canvas>
            <div class="name">${it.name}</div>
            <div class="req">${it.unlocked ? (it.equipped ? 'Equipped' : 'Unlocked') : ruleLabel(it.rule)}</div>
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
        this.shopTab = b.dataset.tab as 'skins' | 'trails';
        this.showSkins();
      }),
    );
    panel.querySelectorAll<HTMLButtonElement>('[data-equip]').forEach((b) =>
      b.addEventListener('click', () => {
        sound.click();
        if (this.shopTab === 'skins') p.equipSkin(b.dataset.equip as SkinId);
        else p.equipTrail(b.dataset.equip as TrailId);
        this.d.game.skin = p.skin;
        this.d.game.trailStyle = p.trail;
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
    panel.querySelectorAll<HTMLCanvasElement>('canvas[data-prev]').forEach((c) => {
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const id = c.dataset.prev!;
      ctx.clearRect(0, 0, c.width, c.height);
      const s = 48; // px per tile
      ctx.save();
      ctx.scale(s, s);
      if (this.shopTab === 'trails') {
        const tr = new Trail();
        for (let i = 0; i <= 24; i++) {
          const u = i / 24;
          tr.push({ x: 0.5 + u * 2.6, y: 1.6 + Math.sin(u * Math.PI * 1.5) * 0.7 }, u * 0.42);
        }
        drawTrail(ctx, tr, id as TrailId, 0.44, null);
        ctx.translate(3.25, 1.6 + Math.sin(Math.PI * 1.5) * 0.7);
        drawSkin(ctx, this.d.progress.skin, 0.62, 0);
      } else {
        ctx.translate(2, 1.5);
        ctx.rotate(-0.3);
        drawSkin(ctx, id as SkinId, 1.3, 0.4, -0.3);
      }
      ctx.restore();
    });
  }

  // ================================================================ HUD + helpers
  private setHud(on: boolean): void {
    this.hud.classList.toggle('hidden', !on);
  }

  private updateHud(): void {
    if (this.hud.classList.contains('hidden')) return;
    const s = this.d.game.hud;
    const lvl = s.id === 999 ? 'DAILY' : `LVL ${String(s.id).padStart(2, '0')}`;
    if (this.hudLvl.textContent !== lvl) this.hudLvl.textContent = lvl;
    if (s.deaths !== this.last.deaths) {
      if (this.last.deaths >= 0 && s.deaths > this.last.deaths) {
        this.hudDeaths.classList.remove('bump');
        void this.hudDeaths.offsetWidth;
        this.hudDeaths.classList.add('bump');
      }
      this.last.deaths = s.deaths;
      this.hudDeaths.textContent = `DEATHS: ${s.deaths}`;
    }
    const t = fmt(s.time);
    if (t !== this.last.time) {
      this.last.time = t;
      this.hudTime.textContent = t;
    }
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
    this.screen = 'none';
  }

  private primary(): HTMLButtonElement | null {
    return this.screenEl?.querySelector<HTMLButtonElement>('[data-primary]') ?? null;
  }

  toast(html: string, ms = 2600): void {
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

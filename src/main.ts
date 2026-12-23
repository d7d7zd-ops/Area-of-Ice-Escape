import { sound } from './audio/SoundEngine';
import { Game } from './Game';
import { solveLevel } from './level/Bot';
import { generateDaily } from './level/DailyGenerator';
import { WORLDS, getLevel } from './level/campaign/worlds';
import { testLab } from './level/levels/testlab';
import { Progress } from './level/Progress';
import type { LevelData } from './level/types';
import { UIManager } from './ui/UIManager';

/**
 * URL flags (developer builds only, see dev-tools.d.ts):
 *   ?capture=1&level=9   clean recording mode (no UI, no HUD, no ghost)
 *   ?level=N             jump straight into level N (0 = dev test lab)
 *   ?daily=1[&date=…]    jump into the Daily Drift
 *   ?auto=1              the reference bot drives (with ?level / ?daily)
 *   ?frost=1             Frost Energy on every campaign level (trial)
 *   ?debug=1  ?hop=1     dev overlays / force-enable the hop
 */
const params = new URLSearchParams(__DEV_TOOLS__ ? window.location.search : '');
const flag = (k: string): boolean => params.get(k) === '1' || params.get(k) === 'true';

const campaignIds = WORLDS.flatMap((w) => w.levels.map((l) => l.id));
const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) throw new Error('#game canvas missing');

// Safari before 16 has no roundRect.
CanvasRenderingContext2D.prototype.roundRect ??= function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  this.moveTo(x + r, y);
  this.arcTo(x + w, y, x + w, y + h, r);
  this.arcTo(x + w, y + h, x, y + h, r);
  this.arcTo(x, y + h, x, y, r);
  this.arcTo(x, y, x + w, y, r);
  this.closePath();
} as CanvasRenderingContext2D['roundRect'];

const capture = flag('capture');
const game = new Game(canvas, { capture, debug: flag('debug'), forceHop: flag('hop') });
const progress = new Progress();
game.skin = progress.skin;
game.trailStyle = progress.trail;
game.halo = progress.halo;

const fit = (): void => {
  const vv = window.visualViewport;
  const w = Math.round(vv?.width ?? window.innerWidth);
  const h = Math.round(vv?.height ?? window.innerHeight);
  game.resize(w, h);
};
fit();
window.addEventListener('resize', fit);
window.visualViewport?.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => setTimeout(fit, 120));

const levelParam = params.get('level');
const reqId = levelParam !== null ? Number(levelParam) : NaN;
const requested: LevelData | undefined = reqId === 0 ? testLab : campaignIds.includes(reqId) ? getLevel(reqId).data : undefined;

if (capture) {
  // Store-page capture: pure gameplay, the bot drives for a flawless take.
  const id = requested && requested.id !== 0 ? requested.id : 301;
  const L = getLevel(id);
  game.start(L.data, { ghostKey: '__demo' });
  game.setAutopilot(L.route, solveLevel(L.data, L.route).waits);
  game.restartLevel();
} else {
  const touch = matchMedia('(pointer: coarse)').matches; // not touch points: many laptops have a touchscreen
  const ui = new UIManager({ game, progress, daily: () => generateDaily(), touch, frostEverywhere: flag('frost') });
  game.loop.start();
  if (flag('daily')) {
    ui.playDaily();
  } else if (requested) {
    if (requested.id === 0) game.loadLevel(requested);
    else {
      progress.firstTime(`world-intro-${Math.floor(requested.id / 100)}`);
      ui.skipLessons(requested.id);
      if (!progress.isUnlocked(requested.id)) progress.unlockAll();
      ui.playCampaign(requested.id);
    }
  } else {
    ui.showTitle();
  }
  if (flag('auto') && (requested || flag('daily'))) {
    if (requested && requested.id !== 0) {
      const L = getLevel(requested.id);
      game.setAutopilot(L.route, solveLevel(L.data, L.route).waits);
    }
    else if (flag('daily')) game.setAutopilot(generateDaily().route);
    game.restartLevel();
  }
}

// Dev builds self-check every level geometry on boot (tree-shaken from production).
if (import.meta.env.DEV) {
  void import('./level/LevelValidator').then(({ reportLevels }) => {
    const all = [...campaignIds.map((i) => getLevel(i).data), testLab];
    const errors = reportLevels(all);
    console.info(`[LevelValidator] checked ${all.length} level(s), ${errors} error(s).`);
  });
}

// Pause when the tab is hidden so the timer never runs in the background.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.levels.state === 'playing' && !game.demo && !game.paused) game.onMetaKey?.('pause');
  sound.setHostMuted(document.hidden, 'hidden');
});

// Expose for automated playtests.
if (__DEV_TOOLS__) Object.assign(window, { __game: game, __progress: progress });

import { sound } from './audio/SoundEngine';
import { Game } from './Game';
import { solveLevel } from './level/Bot';
import { generateDaily } from './level/DailyGenerator';
import { campaign, campaignDefs } from './level/levels';
import { testLab } from './level/levels/testlab';
import { Progress } from './level/Progress';
import type { LevelData } from './level/types';
import { UIManager } from './ui/UIManager';

/**
 * URL flags:
 *   ?capture=1&level=9   clean recording mode (no UI, no HUD, no ghost)
 *   ?level=N             jump straight into level N (0 = dev test lab)
 *   ?daily=1[&date=…]    jump into the Daily Drift
 *   ?auto=1              the reference bot drives (with ?level / ?daily)
 *   ?debug=1  ?hop=1     dev overlays / force-enable the hop
 */
const params = new URLSearchParams(window.location.search);
const flag = (k: string): boolean => params.get(k) === '1' || params.get(k) === 'true';

const allLevels: LevelData[] = [...campaign, testLab];
const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) throw new Error('#game canvas missing');

const capture = flag('capture');
const game = new Game(canvas, { capture, debug: flag('debug'), forceHop: flag('hop') });
const progress = new Progress();
game.skin = progress.skin;
game.trailStyle = progress.trail;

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
const requested = levelParam !== null ? allLevels.find((l) => l.id === Number(levelParam)) : undefined;

if (capture) {
  // Store-page capture: pure gameplay, the bot drives for a flawless take.
  const lv = requested ?? campaign[8]!;
  game.start(lv, { ghostKey: '__demo' });
  const def = campaignDefs.find((d) => d.data.id === lv.id);
  if (def) game.setAutopilot(def.route, solveLevel(def.data, def.route).waits);
  game.restartLevel();
} else {
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const ui = new UIManager({ game, progress, defs: campaignDefs, daily: () => generateDaily(), touch });
  game.loop.start();
  if (flag('daily')) {
    ui.playDaily();
  } else if (requested) {
    if (requested.id === 0) game.loadLevel(requested);
    else {
      if (!progress.isUnlocked(requested.id)) progress.unlockAll();
      ui.playCampaign(requested.id);
    }
  } else {
    ui.showTitle();
  }
  if (flag('auto') && (requested || flag('daily'))) {
    const def = campaignDefs.find((d) => d.data.id === requested?.id);
    if (def) game.setAutopilot(def.route, solveLevel(def.data, def.route).waits);
    else if (flag('daily')) game.setAutopilot(generateDaily().route);
    game.restartLevel();
  }
}

// Dev builds self-check every level geometry on boot (tree-shaken from production).
if (import.meta.env.DEV) {
  void import('./level/LevelValidator').then(({ reportLevels }) => {
    const errors = reportLevels(allLevels);
    console.info(`[LevelValidator] checked ${allLevels.length} level(s), ${errors} error(s).`);
  });
}

// Pause when the tab is hidden so the timer never runs in the background.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.levels.state === 'playing' && !game.demo && !game.paused) game.onMetaKey?.('pause');
  sound.setHostMuted(document.hidden, 'hidden');
});

// Expose for automated playtests.
if (flag('debug') || flag('auto')) (window as unknown as { __game: Game; __progress: Progress }).__game = game;
if (flag('debug') || flag('auto')) Object.assign(window, { __progress: progress });

import { Game } from './Game';
import { chapter1 } from './level/levels/chapter1';
import { testLab } from './level/levels/testlab';
import type { LevelData } from './level/types';

/** URL flags: ?capture=1&level=9 (clean recording mode), ?debug=1, ?hop=1 (force hop). */
const params = new URLSearchParams(window.location.search);
const flag = (k: string): boolean => params.get(k) === '1' || params.get(k) === 'true';

const allLevels: LevelData[] = [...chapter1, testLab];
const requested = Number(params.get('level') ?? '1');
const level = allLevels.find((l) => l.id === requested) ?? allLevels[0]!;

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) throw new Error('#game canvas missing');

const game = new Game(canvas, {
  capture: flag('capture'),
  debug: flag('debug'),
  forceHop: flag('hop'),
});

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

game.start(level);

// Dev builds self-check every level geometry on boot (tree-shaken from production).
if (import.meta.env.DEV) {
  void import('./level/LevelValidator').then(({ reportLevels }) => {
    const errors = reportLevels(allLevels);
    console.info(`[LevelValidator] checked ${allLevels.length} level(s), ${errors} error(s).`);
  });
}

// Pause when the tab is hidden so the timer never runs in the background.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.levels.state !== 'cleared') game.loop.paused = true;
});

// Expose for automated playtests in debug mode only.
if (flag('debug')) (window as unknown as { __game: Game }).__game = game;

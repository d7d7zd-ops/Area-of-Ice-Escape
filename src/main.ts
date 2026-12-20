import { Game, type LoadOptions } from './Game';
import { sound } from './audio/SoundEngine';
import { generateDaily } from './level/DailyGenerator';
import { campaign, campaignDefs } from './level/levels';
import { solveLevel } from './level/Bot';
import { testLab } from './level/levels/testlab';
import type { LevelData } from './level/types';

/**
 * URL flags: ?capture=1&level=9 (clean recording mode), ?debug=1, ?hop=1 (force hop),
 * ?daily=1 (today's Daily Drift; ?date=YYYY-MM-DD to preview another day).
 */
const params = new URLSearchParams(window.location.search);
const flag = (k: string): boolean => params.get(k) === '1' || params.get(k) === 'true';

const allLevels: LevelData[] = [...campaign, testLab];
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

const play = (lv: LevelData, opts: LoadOptions = {}): void => {
  const idx = campaign.findIndex((l) => l.id === lv.id);
  const next = idx >= 0 ? campaign[idx + 1] : undefined;
  game.onNext = next ? () => play(next) : null;
  game.loadLevel(lv, opts);
  // ?auto=1 (debug): the reference bot drives, proving the live game loop clears the level.
  const def = flag('auto') ? campaignDefs.find((d) => d.data.id === lv.id) : undefined;
  game.setAutopilot(def ? def.route : null, def ? solveLevel(def.data, def.route).waits : []);
};

if (flag('daily')) {
  const daily = generateDaily(params.get('date') ?? undefined);
  console.info(`[Daily Drift] ${daily.date}: ${daily.templates.join(' / ')} · ${daily.modifier} · par ${daily.level.parTime}s`);
  game.start(daily.level, { timeScale: daily.timeScale, ghostKey: `daily-${daily.date}` });
  if (flag('auto')) game.setAutopilot(daily.route);
} else {
  play(level);
  game.loop.start();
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
  if (document.hidden && game.levels.state !== 'cleared') game.loop.paused = true;
  sound.setHostMuted(document.hidden);
});

// Expose for automated playtests in debug mode only.
if (flag('debug') || flag('auto')) (window as unknown as { __game: Game }).__game = game;

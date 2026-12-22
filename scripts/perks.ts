/**
 * Checks that no character and trail together make a campaign level unbeatable: the bot replays
 * every level with each pair, and the halo that changes the simulation with the closest pairs, at Normal and Hard speed.
 * Usage: npm run perks [-- <part> <parts>]   (split the levels to run parts side by side)
 */
import { PERKS, perkOf } from '../src/config/perks';
import { HALOS, TRAILS, type SkinId } from '../src/config/cosmetics';
import { solveLevel } from '../src/level/Bot';
import { WORLDS, getLevel, levelLabel } from '../src/level/campaign/worlds';

const [part = 0, parts = 1] = process.argv.slice(3).map(Number);
const ids = WORLDS.flatMap((w) => w.levels.map((l) => l.id)).filter((_, i) => i % parts === part);
let failed = 0;
for (const id of ids) {
  const L = getLevel(id);
  for (const skin of Object.keys(PERKS) as SkinId[]) {
    // These two only help after a hit; one of them stands for "trail alone".
    if (skin === 'capybara') continue;
    for (const { id: trail } of TRAILS.filter((t) => t.id !== 'firefly')) // only lights the way
      for (const { id: halo } of HALOS.filter((h) => h.id === 'halo-none' || (h.id === 'halo-ember' && (trail === 'none' || trail === 'phantom'))))
      for (const speed of new Set([1, L.hardScale])) {
      const s = solveLevel(L.data, L.route, 8, speed, perkOf(skin, trail, halo));
      if (s.ok) continue;
      failed++;
      console.log(`FAILED ${levelLabel(id)} ${skin} + ${trail} + ${halo} ×${speed}: ${s.best.result} ${s.best.deathCause ?? ''} at ${s.best.deathAt?.x.toFixed(1)}, ${s.best.deathAt?.y.toFixed(1)}`);
    }
  }
}
console.log(failed ? `${failed} perk run(s) failed.` : `All perks keep ${ids.length} levels beatable.`);
if (failed) process.exitCode = 1;

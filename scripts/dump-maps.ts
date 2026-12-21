// Dumps campaign levels + their solved bot path to JSON (for the overview renderer).
import { writeFileSync } from 'node:fs';
import { solveLevel } from '../src/level/Bot';
import { WORLDS, getLevel } from '../src/level/campaign/worlds';

const out = process.env.MAP_OUT ?? 'maps.json';
const ids = process.argv.slice(2).map(Number).filter((n) => !Number.isNaN(n) && n > 0);
const data = WORLDS.flatMap((w) => w.levels)
  .filter((l) => !ids.length || ids.includes(l.id))
  .map((l) => {
    const L = getLevel(l.id);
    const s = solveLevel(L.data, L.route);
    return { level: L.data, path: s.best.path, ok: s.ok, time: s.best.time };
  });
writeFileSync(out, JSON.stringify(data));
console.log(`wrote ${data.length} level(s) to ${out}`);

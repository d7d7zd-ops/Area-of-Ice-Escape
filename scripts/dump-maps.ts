// Dumps each campaign level + its solved bot path to JSON (for the overview renderer).
import { writeFileSync } from 'node:fs';
import { solveLevel } from '../src/level/Bot';
import { campaignDefs } from '../src/level/levels';

const out = process.env.MAP_OUT ?? 'maps.json';
const ids = process.argv.slice(2).map(Number).filter((n) => !Number.isNaN(n));
const data = campaignDefs
  .filter((d) => !ids.length || ids.includes(d.data.id))
  .map((d) => {
    const s = solveLevel(d.data, d.route);
    return { level: d.data, path: s.best.path, ok: s.ok, time: s.best.time };
  });
writeFileSync(out, JSON.stringify(data));
console.log(`wrote ${data.length} level(s) to ${out}`);

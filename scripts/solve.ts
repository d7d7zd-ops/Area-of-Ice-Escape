/**
 * Proves every campaign level can be cleared with the real physics: a bot follows each level's
 * reference route, searching departure timings on snow pads. Also runs the validator.
 * Usage: npm run solve [-- <levelId>...]
 */
import { solveLevel, verifyRespawns } from '../src/level/Bot';
import { validateLevel } from '../src/level/LevelValidator';
import { campaignDefs } from '../src/level/levels';

const only = process.argv.slice(2).map(Number).filter((n) => !Number.isNaN(n));
let failures = 0;
for (const def of campaignDefs) {
  const lv = def.data;
  if (only.length && !only.includes(lv.id)) continue;
  const issues = validateLevel(lv);
  for (const i of issues) console.log(`   ${i.severity.toUpperCase()} L${lv.id}: ${i.message}`);
  const errs = issues.filter((i) => i.severity === 'error').length;
  const t0 = performance.now();
  const s = solveLevel(lv, def.route);
  const ms = performance.now() - t0;
  const r = s.best;
  const tag = s.ok ? 'SOLVED' : 'FAILED';
  const par = s.ok ? (r.time <= lv.parTime ? `≤ par ${lv.parTime}` : `> par ${lv.parTime} !`) : '';
  console.log(
    `${tag.padEnd(6)} L${String(lv.id).padStart(2)} ${lv.name.padEnd(17)} time ${r.time.toFixed(2).padStart(6)}s ${par.padEnd(13)} stars ${r.stars}/3  waits [${s.waits.join(', ')}]  (${ms.toFixed(0)} ms)` +
      (s.ok ? '' : `  → ${r.result} ${r.deathCause ?? ''} at (${r.deathAt?.x.toFixed(1)}, ${r.deathAt?.y.toFixed(1)}) after stop ${r.stopsDone}`),
  );
  let respawnOk = true;
  if (s.ok && lv.entities.some((e) => e.type === 'avalanche')) {
    const v = verifyRespawns(lv, def.route);
    respawnOk = v.ok;
    console.log(`       respawn check (hazards rewind): ${v.ok ? 'OK' : `FAILED at checkpoint(s) ${v.failedAt.join(', ')}`}`);
  }
  if (!s.ok || errs || !respawnOk) failures++;
}
if (failures) {
  console.log(`\n${failures} level(s) failed.`);
  process.exit(1);
}
console.log('\nAll levels solved.');

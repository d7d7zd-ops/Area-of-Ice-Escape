/**
 * Proves every campaign level can be cleared with the real physics, in Normal mode and at its
 * Hard-mode speed, using the reference bot (departure-timing search on snow). Also validates
 * geometry and, for avalanche levels, every respawn state.
 * Usage: npm run solve [-- <levelId>...]   e.g. npm run solve -- 109 315
 */
import { solveLevel, verifyRespawns } from '../src/level/Bot';
import { WORLDS, getLevel, levelLabel } from '../src/level/campaign/worlds';
import { validateLevel } from '../src/level/LevelValidator';

const only = process.argv.slice(2).map(Number).filter((n) => !Number.isNaN(n) && n > 0);
let failures = 0;
for (const w of WORLDS) {
  console.log(`\n== World ${w.id}: ${w.name}`);
  for (const l of w.levels) {
    if (only.length && !only.includes(l.id)) continue;
    const L = getLevel(l.id);
    const issues = validateLevel(L.data);
    for (const i of issues) console.log(`   ${i.severity.toUpperCase()} ${levelLabel(l.id)}: ${i.message}`);
    const errs = issues.filter((i) => i.severity === 'error').length;
    const n = solveLevel(L.data, L.route, 8, 1);
    const h = solveLevel(L.data, L.route, 8, L.hardScale);
    let resp = true;
    if (L.data.entities.some((e) => e.type === 'avalanche' || e.type === 'collapse')) resp = verifyRespawns(L.data, L.route, 1.4, n.waits).ok;
    // A marked shortcut must work, and must be worth it.
    const f = L.fast && solveLevel(L.data, L.fast, 8, 1);
    const cut = !f || (f.ok && f.best.time < n.best.time - 0.4);
    const ok = n.ok && h.ok && !errs && resp && cut;
    if (!ok) failures++;
    console.log(
      `${ok ? 'SOLVED' : 'FAILED'} ${levelLabel(l.id).padEnd(5)} ${l.name.padEnd(22)} normal ${n.best.time.toFixed(1).padStart(5)}s (par ${String(L.data.parTime).padStart(3)})  hard×${L.hardScale} ${h.ok ? 'ok' : 'FAIL'}${resp ? '' : '  RESPAWN-FAIL'}${f ? `  shortcut ${f.best.time.toFixed(1)}s${cut ? '' : ` FAIL ${f.best.result} at ${f.best.deathAt?.x.toFixed(1)},${f.best.deathAt?.y.toFixed(1)}`}` : ''}` +
        (n.ok ? '' : `  → ${n.best.result} ${n.best.deathCause ?? ''} at (${n.best.deathAt?.x.toFixed(1)}, ${n.best.deathAt?.y.toFixed(1)})`),
    );
  }
}
if (failures) {
  console.log(`\n${failures} level(s) failed.`);
  process.exit(1);
}
console.log('\nAll levels solved.');

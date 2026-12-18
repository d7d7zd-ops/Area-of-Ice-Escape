import { reportLevels, validateLevel } from '../src/level/LevelValidator';
import { chapter1 } from '../src/level/levels/chapter1';
import { testLab } from '../src/level/levels/testlab';

const levels = [...chapter1, testLab];
const t0 = performance.now();
const errors = reportLevels(levels, (m) => console.log(m));
for (const lv of levels) {
  const n = validateLevel(lv).length;
  if (n === 0) console.log(`OK    L${lv.id} "${lv.name}"`);
}
console.log(`\nValidated ${levels.length} level(s) in ${(performance.now() - t0).toFixed(0)} ms, ${errors} error(s).`);
if (errors) process.exit(1);

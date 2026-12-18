// Bundle a TypeScript entry with esbuild (shipped with Vite) and run it in Node.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const entry = process.argv[2];
if (!entry) {
  console.error('usage: node scripts/run-ts.mjs <entry.ts>');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'frost-'));
const out = join(dir, 'out.mjs');
await build({ entryPoints: [resolve(entry)], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error' });
try {
  await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

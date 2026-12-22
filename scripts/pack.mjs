// Check the store build in release/game and zip it for upload: release/frost-drift.zip.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const ROOT = 'release/game';
const files = readdirSync(ROOT, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name));

const problems = [];
let total = 0;
for (const f of files) {
  const data = readFileSync(f);
  total += data.length;
  if (!/\.(js|css|html)$/.test(f)) continue;
  const text = data.toString();
  for (const bad of ['__game', '__progress', '"KeyU"']) if (text.includes(bad)) problems.push(`${f}: developer tool left in (${bad})`);
  for (const [url] of text.matchAll(/https?:\/\/[^\s"'`)]+/g)) if (!url.includes('w3.org')) problems.push(`${f}: external address ${url}`);
  if (/(src|href)="\//.test(text)) problems.push(`${f}: absolute path`);
}
if (!files.some((f) => relative(ROOT, f) === 'index.html')) problems.push('no index.html at the top');
if (total > 20e6) problems.push(`${(total / 1e6).toFixed(1)} MB: over the 20 MB for the mobile homepage`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const local = [];
const central = [];
let at = 0;
for (const f of files) {
  const name = Buffer.from(relative(ROOT, f).split(sep).join('/'));
  const raw = readFileSync(f);
  const packed = deflateRawSync(raw, { level: 9 });
  const meta = Buffer.alloc(26); // fields shared by both headers
  meta.writeUInt16LE(20, 0);
  meta.writeUInt16LE(8, 4);
  meta.writeUInt16LE(0x21, 8); // 1980-01-01: same input, same zip
  meta.writeUInt32LE(crc32(raw), 10);
  meta.writeUInt32LE(packed.length, 14);
  meta.writeUInt32LE(raw.length, 18);
  meta.writeUInt16LE(name.length, 22);
  local.push(Buffer.from('PK\x03\x04', 'latin1'), meta, name, packed);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(at, 10);
  central.push(Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 0]), meta, tail, name);
  at += 30 + name.length + packed.length;
}
const dir = Buffer.concat(central);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 0, 'latin1');
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(dir.length, 12);
end.writeUInt32LE(at, 16);
writeFileSync('release/frost-drift.zip', Buffer.concat([...local, dir, end]));
console.log(`release/frost-drift.zip: ${files.length} files, ${(total / 1e3).toFixed(0)} kB unpacked`);

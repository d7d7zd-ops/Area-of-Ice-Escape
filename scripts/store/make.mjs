// Store-page art. Covers go to store/, preview videos to release/ (too big for the repository).
// Needs Playwright with Chromium, and ffmpeg for the videos.
//   npm run build:dev && node scripts/store/make.mjs [covers|videos]
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { build } from 'esbuild';

const { chromium } = createRequire(import.meta.url)('playwright');
const what = process.argv[2] ?? 'all';
const FPS = 60;
const COVER_S = 0.7;
const FADE_S = 0.25;

/** Moments of real play, driven by the level's reference bot at normal speed. */
const CLIPS = [
  { level: 113, from: 14.6, secs: 4.3, skin: 'black-cat', trail: 'rainbow' },
  { level: 210, from: 19.6, secs: 4.3, skin: 'capybara', trail: 'flame' },
  { level: 310, from: 1.4, secs: 4.3, skin: 'penguin', trail: 'stardust' },
  { level: 415, from: 41.4, secs: 4.6, skin: 'frog', trail: 'phantom' },
];
const VIDEOS = [
  { name: 'landscape', w: 1920, h: 1080, zoom: 1.3 },
  { name: 'portrait', w: 1080, h: 1620, zoom: 1.25 },
];
const COVERS = [[1920, 1080], [800, 1200], [800, 800]];

const run = async (args, feed) => {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  if (feed) await feed(async (buf) => void (ff.stdin.write(buf) || (await once(ff.stdin, 'drain'))));
  ff.stdin.end();
  const [code] = await once(ff, 'close');
  if (code) throw new Error(`ffmpeg exit ${code}`);
};
const bytes = (url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

mkdirSync('store', { recursive: true });
mkdirSync('release/tmp', { recursive: true });
const browser = await chromium.launch();

const js = (await build({ entryPoints: ['scripts/store/cover.ts'], bundle: true, write: false, format: 'iife', logLevel: 'error' })).outputFiles[0].text;
const art = await browser.newPage();
await art.setContent('<canvas></canvas>');
await art.addScriptTag({ content: js });
const cover = async (w, h, file) =>
  writeFileSync(file, bytes(await art.evaluate(([cw, ch]) => { const c = document.querySelector('canvas'); window.drawCover(c, cw, ch); return c.toDataURL('image/png'); }, [w, h])));

if (what !== 'videos') for (const [w, h] of COVERS) await cover(w, h, `store/cover-${w}x${h}.png`);

if (what !== 'covers') {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = createServer((q, a) => {
    const path = new URL(q.url, 'http://x').pathname;
    try {
      const data = readFileSync(join('dist-dev', path === '/' ? 'index.html' : path));
      a.writeHead(200, { 'content-type': types[extname(path)] ?? 'text/html' }).end(data);
    } catch {
      a.writeHead(404).end();
    }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/`;

  const record = async (v, clip, i) => {
    const page = await browser.newPage({ viewport: { width: v.w, height: v.h } });
    await page.goto(`${base}?capture=1&level=${clip.level}`);
    await page.waitForFunction(() => window.__game?.levels?.state);
    await page.evaluate(({ from, skin, trail, zoom }) => {
      const g = window.__game;
      g.loop.stop();
      g.restartLevel(); // the route was timed for the plain rules, so dress up afterwards
      Object.assign(g, { skin, trailStyle: trail });
      g.camera.scale *= zoom;
      for (let k = 0; k < from * 60; k++) { g.update(1 / 60); g.camera.tick(1 / 60); }
    }, { ...clip, zoom: v.zoom });
    const file = `release/tmp/${v.name}-${i}.mp4`;
    let deaths = 0;
    await run(['-f', 'mjpeg', '-r', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv420p', file], async (write) => {
      const total = Math.round(clip.secs * FPS);
      for (let f = 0; f < total; f += 15) {
        const batch = await page.evaluate((n) => {
          const g = window.__game;
          const c = document.querySelector('canvas');
          const shots = Array.from({ length: n }, () => { g.update(1 / 60); g.render(1, 1 / 60); return c.toDataURL('image/jpeg', 0.94); });
          return { shots, deaths: g.levels.deaths };
        }, Math.min(15, total - f));
        deaths = batch.deaths;
        for (const s of batch.shots) await write(bytes(s));
      }
    });
    await page.close();
    if (deaths) throw new Error(`level ${clip.level}: the bot crashed in this take`);
    return file;
  };

  const jobs = VIDEOS.flatMap((v) => CLIPS.map((c, i) => () => record(v, c, i)));
  await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) await jobs.shift()(); }));
  server.close();

  for (const v of VIDEOS) {
    const still = `release/tmp/${v.name}.png`;
    await cover(v.w, v.h, still);
    const inputs = ['-loop', '1', '-framerate', `${FPS}`, '-t', `${COVER_S + FADE_S}`, '-i', still, ...CLIPS.flatMap((_, i) => ['-i', `release/tmp/${v.name}-${i}.mp4`])];
    let at = COVER_S;
    let last = '0:v';
    const graph = ['[0:v]format=yuv420p,settb=1/60,setsar=1[c0]', ...CLIPS.map((_, i) => `[${i + 1}:v]settb=1/60,setsar=1[c${i + 1}]`)];
    last = 'c0';
    CLIPS.forEach((c, i) => {
      graph.push(`[${last}][c${i + 1}]xfade=transition=fade:duration=${FADE_S}:offset=${at.toFixed(3)}[x${i}]`);
      last = `x${i}`;
      at += c.secs - FADE_S;
    });
    const out = `release/preview-${v.name}-${v.w}x${v.h}.mp4`;
    await run([...inputs, '-filter_complex', graph.join(';'), '-map', `[${last}]`, '-an', '-r', `${FPS}`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-maxrate', '18M', '-bufsize', '36M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
    console.log(out, `${(statSync(out).size / 1e6).toFixed(1)} MB`);
  }
  rmSync('release/tmp', { recursive: true });
}
await browser.close();

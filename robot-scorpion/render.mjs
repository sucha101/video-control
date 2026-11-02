// Kết xuất video: mỗi khung hình là window.renderFrame(f/60) → ảnh → ffmpeg.
//   node render.mjs                       # 1500 khung 1920×1080 → out/robot-scorpion.mp4
//   node render.mjs --frames 0,300,720    # chỉ xuất ảnh tĩnh PNG vào out/stills/
//   Tuỳ chọn: --w 1920 --h 1080 --workers 2 --crf 17 --from 0 --to 1500 --gpu
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i < 0 ? def : (args[i + 1]?.startsWith('--') || args[i + 1] === undefined ? true : args[i + 1]); };

const W = +opt('w', 1920), H = +opt('h', 1080);
const FPS = 60, TOTAL = 1500;
const from = +opt('from', 0), to = +opt('to', TOTAL);
const workers = +opt('workers', Math.max(1, Math.min(3, Math.floor(os.cpus().length / 2))));
const crf = String(opt('crf', 17));
const stillList = opt('frames', null);
const useGpu = args.includes('--gpu');

async function loadPlaywright() {
  const tries = [() => import('playwright'), () => import(createRequire('/opt/node-tools/node_modules/').resolve('playwright'))];
  for (const t of tries) { try { const m = await t(); return m.chromium || m.default.chromium; } catch { /* thử cách khác */ } }
  throw new Error('Không tìm thấy playwright. Chạy: npm i -D playwright && npx playwright install chromium');
}

const { srv, port } = await startServer(0);
const chromium = await loadPlaywright();
// Nếu bản Chromium mà Playwright yêu cầu chưa được tải, dùng Chromium có sẵn trong máy (CHROMIUM_PATH hoặc /opt/pw-browsers/chromium).
let executablePath = process.env.CHROMIUM_PATH;
if (!executablePath) {
  try { if (!fs.existsSync(chromium.executablePath())) throw new Error('missing'); }
  catch { if (fs.existsSync('/opt/pw-browsers/chromium')) executablePath = '/opt/pw-browsers/chromium'; }
}
const launchArgs = useGpu ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const outDir = path.join(root, 'out');
const frameDir = path.join(outDir, 'frames');
fs.mkdirSync(outDir, { recursive: true });

const frames = stillList
  ? String(stillList).split(',').map(Number)
  : Array.from({ length: to - from }, (_, i) => from + i);
if (!stillList) { fs.rmSync(frameDir, { recursive: true, force: true }); fs.mkdirSync(frameDir, { recursive: true }); }
else fs.mkdirSync(path.join(outDir, 'stills'), { recursive: true });

let next = 0, done = 0;
const t0 = Date.now();
async function worker(id) {
  const browser = await chromium.launch({ args: launchArgs, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => console.error(`[w${id}] pageerror`, e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error(`[w${id}]`, m.text()); });
  await page.goto(`http://localhost:${port}/?render=1&w=${W}&h=${H}`);
  await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__error);
  if (err) throw new Error(err);
  while (true) {
    const idx = next++;
    if (idx >= frames.length) break;
    const f = frames[idx];
    const png = !!stillList;
    const data = await page.evaluate(([fr, type]) => window.frameToDataURL(fr, type, 0.95), [f, png ? 'image/png' : 'image/jpeg']);
    const buf = Buffer.from(data.split(',')[1], 'base64');
    const file = png ? path.join(outDir, 'stills', `f_${String(f).padStart(4, '0')}.png`) : path.join(frameDir, `f_${String(f).padStart(4, '0')}.jpg`);
    fs.writeFileSync(file, buf);
    done++;
    if (done % 25 === 0 || done === frames.length) {
      const el = (Date.now() - t0) / 1000;
      console.log(`${done}/${frames.length} khung · ${(done / el).toFixed(2)} khung/s · còn ~${Math.round(((frames.length - done) / (done / el)) / 60)} phút`);
    }
  }
  await browser.close();
}
try {
  await Promise.all(Array.from({ length: Math.min(workers, frames.length) }, (_, i) => worker(i)));
} finally { srv.close(); }

if (!stillList) {
  const mp4 = path.join(outDir, 'robot-scorpion.mp4');
  const r = spawnSync('ffmpeg', ['-y', '-framerate', String(FPS), '-start_number', String(from), '-i', path.join(frameDir, 'f_%04d.jpg'),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
  console.log(`Xong: ${mp4}`);
}

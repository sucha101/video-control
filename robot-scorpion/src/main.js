// Điểm vào của trang: dựng thế giới, đăng ký window.renderFrame(t) cho bộ kết xuất, và chạy xem trực tiếp.
import * as THREE from 'three';
import { createWorld } from './world.js';
import { frameState, FPS, DURATION, FRAMES } from './timeline.js';
import { drawHud } from './hud.js';

const params = new URLSearchParams(location.search);
const W = +params.get('w') || 1920;
const H = +params.get('h') || 1080;
const renderMode = params.get('render') === '1';
if (renderMode) document.body.classList.add('render');

async function loadFonts() {
  const faces = [[500, 'Medium'], [600, 'SemiBold'], [700, 'Bold'], [800, 'ExtraBold']].map(([w, n]) =>
    new FontFace('JetBrains Mono', `url(./fonts/JetBrainsMono-${n}.ttf)`, { weight: String(w) }));
  await Promise.all(faces.map(async (f) => { await f.load(); document.fonts.add(f); }));
}

async function init() {
  await loadFonts();
  const glCanvas = document.createElement('canvas');
  glCanvas.width = W; glCanvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const world = createWorld({ renderer });
  world.camera.aspect = W / H;

  const out = document.getElementById('out');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  let showHud = params.get('hud') !== '0';

  // Một khung hình = một hàm của t. Không đọc đồng hồ, không nhớ khung trước.
  function renderFrame(t) {
    const st = frameState(t);
    world.update(st);
    renderer.render(world.scene, world.camera);
    ctx.drawImage(glCanvas, 0, 0);
    if (showHud) drawHud(ctx, W, H, st, world);
    return st;
  }
  window.renderFrame = renderFrame;
  window.frameToDataURL = (frame, type = 'image/jpeg', q = 0.95) => {
    renderFrame(frame / FPS);
    return out.toDataURL(type, q);
  };
  window.frameState = frameState;
  window.__world = world;
  window.__ready = true;

  if (params.has('t')) { renderFrame(+params.get('t')); return; }
  if (renderMode) return;

  // --- xem trực tiếp
  let frame = 0, playing = true, last = performance.now(), acc = 0;
  const tick = (now) => {
    if (playing) { acc += (now - last) / 1000; frame = Math.floor(acc * FPS) % FRAMES; }
    last = now;
    renderFrame(frame / FPS);
    requestAnimationFrame(tick);
  };
  addEventListener('keydown', (e) => {
    if (e.code === 'Space') { playing = !playing; acc = frame / FPS; e.preventDefault(); }
    else if (e.code === 'ArrowRight') { playing = false; frame = (frame + (e.shiftKey ? FPS : 1)) % FRAMES; }
    else if (e.code === 'ArrowLeft') { playing = false; frame = (frame - (e.shiftKey ? FPS : 1) + FRAMES) % FRAMES; }
    else if (e.key === 'h' || e.key === 'H') showHud = !showHud;
    else if (e.key === '0') { frame = 0; acc = 0; }
    acc = frame / FPS;
  });
  requestAnimationFrame(tick);
}
init().catch((e) => { console.error(e); document.title = 'LỖI: ' + e.message; window.__error = String(e.stack || e); });

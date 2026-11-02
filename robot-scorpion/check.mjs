// Kiểm chứng bằng số các khẳng định về video (không cần WebGL). node check.mjs [--pixels]
import * as THREE from 'three';
import { createWorld } from './src/world.js';
import { frameState, FPS, DURATION, FRAMES, K, stingForce, D_STOP } from './src/timeline.js';
import { GAIT, LEG_DEF } from './src/gait.js';
import { SPEC } from './src/spec.js';

let fail = 0;
const ok = (cond, msg, extra = '') => { console.log(`${cond ? '✔' : '✘'} ${msg}${extra ? '  ' + extra : ''}`); if (!cond) fail++; };

const w = createWorld({});
const c = w.model.counts;
ok(c.parts === 274, 'tổng số chi tiết = 274', `(thực tế ${c.parts})`);
ok(c.legs === 8 && w.model.joints.length === 24, '8 chân × 3 khớp = 24 khớp', `(${w.model.joints.length} khớp)`);
ok(c.tailSegments === 6 && c.stinger === 1, '6 đốt đuôi + 1 ngòi chích');
ok(c.plates === 10 && c.hinges === 2, 'mai = 10 tấm trên 2 bản lề');
ok(c.rotorBlades === 6, 'rotor lõi phản ứng 6 cánh');
ok(FPS === 60 && DURATION === 25 && FRAMES === 1500, '1500 khung hình ở 60 fps', `(${FRAMES})`);

// tải trọng ↔ nhấc chân
let syncBad = 0, plantedWorst = 0, ikWorst = 0, sumWorst = 0, dropFrames = 0, liftFrames = 0;
let prev = null;
for (let f = 0; f < FRAMES; f++) {
  const st = frameState(f / FPS);
  let total = 0;
  st.legs.forEach((l, i) => {
    const lifted = l.h >= GAIT.liftEps;
    if (lifted !== (l.load === 0)) syncBad++;
    total += l.load;
    if (prev) {
      const p = prev.legs[i];
      if (l.h === 0 && p.h === 0 && l.inStance && p.inStance) plantedWorst = Math.max(plantedWorst, Math.abs(st.xl + l.x - (prev.xl + p.x)));
      if (p.load > 0 && l.load === 0) { dropFrames++; if (!(l.h >= GAIT.liftEps)) syncBad++; }
      if (p.h < GAIT.liftEps && l.h >= GAIT.liftEps) liftFrames++;
    }
  });
  sumWorst = Math.max(sumWorst, Math.abs(total - GAIT.weight));
  prev = st;
}
ok(syncBad === 0, 'thanh tải = 0 đúng khung chân rời đất (h ≥ ngưỡng), và > 0 khi chạm đất', `(${syncBad} khung lệch; ${dropFrames} lần hạ ↔ ${liftFrames} lần nhấc)`);
ok(dropFrames === liftFrames, 'mỗi lần nhấc chân đều có đúng một lần thanh tải hạ xuống');
ok(sumWorst < 1e-9, 'tổng tải 8 chân luôn = trọng lượng 196 N', `(sai lệch ${sumWorst.toExponential(1)})`);
ok(plantedWorst < 1e-6, 'bàn chân chống đất đứng yên trong thế giới (không trượt)', `(sai lệch ${plantedWorst.toExponential(1)})`);

// IK
{
  const { c: cc, f, t } = SPEC.leg;
  for (let fr = 0; fr < FRAMES; fr += 3) {
    const st = frameState(fr / FPS);
    st.legs.forEach((l, i) => {
      const d = LEG_DEF[i];
      const hx = Math.cos(l.yaw), hz = -Math.sin(l.yaw);
      const px = cc + f * Math.cos(l.alpha) + t * Math.cos(l.alpha + l.kappa);
      const py = f * Math.sin(l.alpha) + t * Math.sin(l.alpha + l.kappa);
      const b = st.body;
      let x = l.x - b.dx, y = l.y + SPEC.footLen - b.y, z = l.z;
      const cr = Math.cos(b.roll), sr = Math.sin(b.roll), y1 = y * cr + z * sr, z1 = -y * sr + z * cr;
      const cp = Math.cos(b.pitch), sp = Math.sin(b.pitch);
      const e = Math.hypot(d.mountX + px * hx - (x * cp + y1 * sp), d.mountY + py - (-x * sp + y1 * cp), d.mountZ + px * hz - z1);
      ikWorst = Math.max(ikWorst, e);
    });
  }
  ok(ikWorst < 1e-9, 'IK giải tích: 24 khớp đưa bàn chân tới đúng điểm đích', `(sai số ${ikWorst.toExponential(1)})`);
}

// lực chích
{
  let max = 0, at = -1; const peaks = [];
  for (let f = 0; f < FRAMES; f++) { const F = stingForce(f / FPS); if (F > max) { max = F; at = f; } const a = stingForce((f - 1) / FPS), b = stingForce((f + 1) / FPS); if (F > 100 && F >= a && F > b) peaks.push([f, F]); }
  ok(max === 218, 'lực chích đỉnh = 218 N', `(khung ${at}, t=${(at / FPS).toFixed(3)} s)`);
  ok(peaks.length === 2 && peaks.every(([f]) => f / FPS >= 12 && f / FPS < 14), 'đúng hai cú chích liên tiếp trong khoảng 12–14 s', JSON.stringify(peaks));
  ok(stingForce(11.99) === 0, 'trước giây 12 chưa có lực chích');
}

// bung xõa + bàn xoay
{
  const parts = w.model.parts;
  const exp = (t) => parts.map((p) => frameState(t).explodeOf(p));
  const maxAt = (t) => Math.max(...exp(t));
  const minAt = (t) => Math.min(...exp(t));
  ok(frameState(15.99).turntable.deg === 0 && maxAt(15.99) === 0, 'trước giây 16: mô hình nguyên vẹn, bàn xoay ở 0°');
  ok(minAt(18.6) > 0.5, 'giữa vòng quay: cả 274 chi tiết đều đã bung xõa', `(min ${minAt(18.6).toFixed(2)})`);
  let lastExploded = 0;
  for (let f = 0; f < FRAMES; f++) if (maxAt(f / FPS) > 0) lastExploded = f;
  ok(frameState(K.turnEnd).turntable.deg === 300, 'bàn xoay quay đúng 300° khi kết thúc ở giây 22');
  ok((lastExploded + 1) / FPS < K.turnEnd, 'chi tiết cuối cùng đã vào chỗ trước khi vòng quay kết thúc', `(xong ở ${((lastExploded + 1) / FPS).toFixed(2)} s < ${K.turnEnd} s)`);
}

// rời khung hình
{
  w.camera.aspect = 16 / 9;
  const box = new THREE.Box3();
  const visible = (t) => {
    const st = frameState(t); w.update(st); w.camera.updateMatrixWorld(); w.camera.updateProjectionMatrix();
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(w.camera.projectionMatrix, w.camera.matrixWorldInverse));
    let n = 0;
    for (const p of w.model.parts) { p.mesh.geometry.boundingBox || p.mesh.geometry.computeBoundingBox(); box.copy(p.mesh.geometry.boundingBox).applyMatrix4(p.mesh.matrixWorld); if (fr.intersectsBox(box)) n++; }
    return n;
  };
  ok(visible(22.0) === 274, 'giây 22: robot còn nằm trọn trong khung');
  ok(visible((FRAMES - 1) / FPS) === 0, 'khung cuối: không còn chi tiết nào trong tầm nhìn (đã bước ra khỏi khung hình)');
}

// tính xác định: gọi theo thứ tự ngẫu nhiên vẫn ra cùng kết quả
{
  const order = Array.from({ length: 60 }, (_, i) => Math.floor((i * 977) % FRAMES));
  const ser = (f) => JSON.stringify(frameState(f / FPS), (k, v) => (typeof v === 'function' ? undefined : v));
  const a = order.map(ser);
  const b = [...order].reverse().map(ser).reverse();
  ok(a.every((s, i) => s === b[i]), 'frameState(t) thuần tuý: thứ tự gọi không ảnh hưởng kết quả', '(60 khung, xuôi vs ngược)');
  const pose = (f) => { const st = frameState(f / FPS); w.update(st); return w.model.parts.map((p) => p.mesh.matrixWorld.elements.map((v) => v.toFixed(9)).join(',')).join('|'); };
  const p1 = pose(900), p2 = pose(1100), p3 = pose(900);
  ok(p1 === p3 && p1 !== p2, 'tư thế 3D của khung 900 giống hệt dù đã dựng khung 1100 ở giữa');
}

if (process.argv.includes('--pixels')) {
  const { startServer } = await import('./serve.mjs');
  const { createRequire } = await import('node:module');
  let chromium;
  try { chromium = (await import('playwright')).chromium; } catch { chromium = (await import(createRequire('/opt/node-tools/node_modules/').resolve('playwright'))).chromium; }
  const fs = await import('node:fs');
  const { srv, port } = await startServer(0);
  const exe = fs.existsSync(chromium.executablePath()) ? undefined : '/opt/pw-browsers/chromium';
  const b = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  await p.goto(`http://localhost:${port}/?render=1&w=640&h=360`);
  await p.waitForFunction(() => window.__ready);
  const r = await p.evaluate(() => { const a = window.frameToDataURL(785, 'image/png'); window.frameToDataURL(300, 'image/png'); const c = window.frameToDataURL(785, 'image/png'); return a === c; });
  ok(r, 'điểm ảnh khung 785 giống hệt từng bit sau khi vẽ khung 300 ở giữa');
  await b.close(); srv.close();
}
console.log(fail ? `\n${fail} kiểm tra THẤT BẠI` : '\nTất cả kiểm tra đều đạt');
process.exit(fail ? 1 : 0);

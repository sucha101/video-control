// HUD vẽ bằng canvas 2D, mọi con số lấy thẳng từ st = frameState(t) — cùng nguồn với chuyển động 3D.
import { REF, CONSOLE, BTN, btnPoint, LOADS, FORCE } from './layout.js';
import { MODULES } from './spec.js';
import { LEG_NAMES, GAIT } from './gait.js';
import { K, FRAMES, FPS, DURATION, stingForce } from './timeline.js';
import { clamp, smoothstep, R2D, TAU } from './util.js';

const C = {
  ink: '#e9eef4', dim: '#8793a3', faint: 'rgba(233,238,244,0.14)', amber: '#ffa629', amberSoft: 'rgba(255,166,41,0.16)',
  cyan: '#35e6ff', red: '#ff5a47', panel: 'rgba(8,12,18,0.76)', line: 'rgba(255,255,255,0.14)',
};
const FONT = '"JetBrains Mono", monospace';
const CAPTIONS = [
  [0.4, 3.5, '8 chân bước bằng một hàm dáng đi duy nhất'],
  [K.clicks[0], K.clicks[1], 'QUANG HỌC — thấu kính tách lớp dọc trục quang'],
  [K.clicks[1], K.clicks[2], 'MAI — 10 tấm trên 2 bản lề, lộ lõi phản ứng'],
  [K.clicks[2], K.clicks[3], 'CÀNG — 20 chi tiết mỗi càng'],
  [K.clicks[3], K.clicks[4], 'ĐUÔI — 6 đốt và một ngòi chích'],
  [K.clicks[4], 11.7, 'CHÂN L3 — 3 khớp, 16 chi tiết'],
  [12.0, 14.4, 'Hai cú chích liên tiếp'],
  [16.0, 19.0, 'Bung xõa 274 chi tiết trên bàn xoay'],
  [19.0, 21.9, 'Tự ráp lại trước khi vòng quay kết thúc'],
  [22.4, 24.7, 'Tự bước ra khỏi khung hình'],
];

let ctx;
const setFont = (size, weight = 500) => { ctx.font = `${weight} ${size}px ${FONT}`; };
function txt(s, x, y, { size = 16, color = C.ink, weight = 500, align = 'left', ls = 0, alpha = 1, base = 'alphabetic', maxW, halo = false } = {}) {
  setFont(size, weight);
  ctx.letterSpacing = `${ls}px`;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillStyle = color;
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * alpha;
  if (halo) { ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(6,9,13,0.88)'; ctx.strokeText(s, x, y); }
  if (maxW) ctx.fillText(s, x, y, maxW); else ctx.fillText(s, x, y);
  ctx.globalAlpha = a;
}
function rr(x, y, w, h, r = 6) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function panel(x, y, w, h, { accent = null, alpha = 1 } = {}) {
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * alpha;
  rr(x, y, w, h, 8);
  ctx.fillStyle = C.panel; ctx.fill();
  ctx.strokeStyle = accent || C.line; ctx.lineWidth = 1; ctx.stroke();
  // vạch góc
  ctx.strokeStyle = C.amber; ctx.lineWidth = 2;
  const L = 14;
  ctx.beginPath();
  ctx.moveTo(x, y + L); ctx.lineTo(x, y); ctx.lineTo(x + L, y);
  ctx.moveTo(x + w - L, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - L);
  ctx.stroke();
  ctx.globalAlpha = a;
}
const fmt = (v, d = 1) => v.toFixed(d);
const sgn = (v, d = 1) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);

let vig = null, vigKey = '';
function vignette(W, H) {
  const key = `${W}x${H}`;
  if (vigKey !== key) {
    vig = document.createElement('canvas'); vig.width = W; vig.height = H;
    const g = vig.getContext('2d');
    const grd = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.0);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    vigKey = key;
  }
  ctx.drawImage(vig, 0, 0);
}

// ---------------------------------------------------------------- khối thương hiệu
function drawBrand(st, world) {
  const x = 48, y = 48;
  txt('◢ SCORPION-X1', x, y + 14, { size: 14, color: C.amber, weight: 700, ls: 3 });
  txt('ROBOT BỌ CẠP', x, y + 58, { size: 44, weight: 800, ls: 1 });
  txt('three.js thuần code · không file 3D', x, y + 86, { size: 16, color: C.dim });
  const m = world.model.counts;
  const rows = [
    [m.parts, 'CHI TIẾT'], [m.legs, 'CHÂN × 3 KHỚP'], [m.tailSegments, 'ĐỐT ĐUÔI + NGÒI'],
    [m.plates, 'TẤM MAI / 2 BẢN LỀ'], [m.rotorBlades, 'CÁNH ROTOR LÕI'],
  ];
  rows.forEach(([n, label], i) => {
    const yy = y + 130 + i * 28;
    txt(String(n).padStart(3, ' '), x, yy, { size: 20, color: C.amber, weight: 700 });
    txt(label, x + 62, yy, { size: 15, color: C.ink, ls: 1 });
  });
}

// ---------------------------------------------------------------- bảng tải trọng chân
function drawLoads(st) {
  const { x, y, w, h } = LOADS;
  const focus = st.open.legL3;
  panel(x, y, w, h, { accent: focus > 0.2 ? 'rgba(53,230,255,0.6)' : null });
  txt('TẢI TRỌNG CHÂN', x + 20, y + 32, { size: 15, color: C.amber, weight: 700, ls: 2 });
  txt('[N]', x + 196, y + 32, { size: 15, color: C.dim });
  const total = st.gait.total;
  txt(`Σ ${fmt(st.legs.reduce((a, l) => a + l.load, 0))} N`, x + w - 20, y + 32, { size: 17, weight: 700, align: 'right' });
  const plotTop = y + 58, plotH = 160, maxN = 64;
  const bw = 44, gap = 17, groupGap = 34;
  const x0 = x + 28;
  // đường chia thang
  ctx.strokeStyle = C.faint; ctx.lineWidth = 1;
  [0, 16, 32, 48, 64].forEach((v) => {
    const yy = plotTop + plotH - (v / maxN) * plotH;
    ctx.beginPath(); ctx.moveTo(x0 - 6, yy); ctx.lineTo(x + w - 20, yy); ctx.stroke();
    if (v > 0) txt(String(v), x + w - 22, yy - 3, { size: 11, color: C.dim, align: 'right' });
  });
  // thứ tự hiển thị: L1..L4 | R1..R4
  for (let i = 0; i < 8; i++) {
    const l = st.legs[i];
    const gx = x0 + i * (bw + gap) + (i >= 4 ? groupGap : 0);
    const bh = (l.load / maxN) * plotH;
    const isL3 = i === 2;
    const grounded = l.h <= GAIT.liftEps;
    // thanh tải: hạ xuống đúng khung hình chân rời đất
    ctx.fillStyle = grounded ? C.amber : 'rgba(255,166,41,0.12)';
    if (bh > 0.5) { rr(gx, plotTop + plotH - bh, bw, bh, 2); ctx.fill(); }
    ctx.strokeStyle = isL3 && focus > 0.2 ? C.cyan : 'rgba(255,166,41,0.5)';
    ctx.lineWidth = isL3 && focus > 0.2 ? 2 : 1;
    rr(gx, plotTop, bw, plotH, 2); ctx.stroke();
    txt(fmt(l.load), gx + bw / 2, plotTop - 6, { size: 13, align: 'center', color: grounded ? C.ink : C.dim, weight: 600 });
    txt(LEG_NAMES[i], gx + bw / 2, plotTop + plotH + 22, { size: 15, align: 'center', color: isL3 && focus > 0.2 ? C.cyan : C.ink, weight: 700 });
    // độ nhấc bàn chân (cùng một hàm dáng đi)
    const hh = (l.h / GAIT.lift) * 26;
    ctx.fillStyle = 'rgba(233,238,244,0.12)'; rr(gx + bw / 2 - 3, plotTop + plotH + 34, 6, 26, 2); ctx.fill();
    ctx.fillStyle = grounded ? 'rgba(233,238,244,0.35)' : C.cyan;
    if (hh > 0.3) { rr(gx + bw / 2 - 3, plotTop + plotH + 34 + 26 - hh, 6, hh, 2); ctx.fill(); }
  }
  txt('ĐỘ NHẤC CHÂN', x + 20, y + h - 14, { size: 11, color: C.dim, ls: 1.5 });
  txt(`${fmt(st.cadence, 2)} chu kỳ/s · ${fmt(st.speed, 2)} đv/s`, x + w - 20, y + h - 14, { size: 12, color: C.dim, align: 'right' });
}

// ---------------------------------------------------------------- bảng lực chích
function drawForce(st) {
  const { x, y, w, h } = FORCE;
  const hot = st.sting.F > 5;
  panel(x, y, w, h, { accent: hot ? 'rgba(255,90,71,0.7)' : null });
  txt('LỰC CHÍCH', x + 20, y + 32, { size: 15, color: C.amber, weight: 700, ls: 2 });
  txt('[N]', x + 140, y + 32, { size: 15, color: C.dim });
  txt(`${fmt(st.sting.F)}`, x + w - 20, y + 44, { size: 38, weight: 800, align: 'right', color: hot ? C.red : C.ink });
  const px = x + 20, py = y + 62, pw = w - 40, ph = 142, maxF = 250, win = 5;
  ctx.strokeStyle = C.faint; ctx.lineWidth = 1;
  [0, 100, 200].forEach((v) => {
    const yy = py + ph - (v / maxF) * ph;
    ctx.beginPath(); ctx.moveTo(px, yy); ctx.lineTo(px + pw, yy); ctx.stroke();
    txt(String(v), px + pw, yy - 3, { size: 10, color: C.dim, align: 'right' });
  });
  // lịch sử 5 s: F(τ) là hàm thuần tuý, vẽ thẳng từ hàm
  ctx.beginPath();
  const N = pw;
  for (let i = 0; i <= N; i++) {
    const tau = st.t - win + (i / N) * win;
    const F = tau < 0 ? 0 : stingForce(tau);
    const X = px + i, Y = py + ph - (F / maxF) * ph;
    if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
  }
  ctx.lineTo(px + pw, py + ph); ctx.lineTo(px, py + ph); ctx.closePath();
  const grd = ctx.createLinearGradient(0, py, 0, py + ph);
  grd.addColorStop(0, 'rgba(255,90,71,0.55)'); grd.addColorStop(1, 'rgba(255,166,41,0.05)');
  ctx.fillStyle = grd; ctx.fill();
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const tau = st.t - win + (i / N) * win;
    const F = tau < 0 ? 0 : stingForce(tau);
    const X = px + i, Y = py + ph - (F / maxF) * ph;
    if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
  }
  ctx.strokeStyle = hot ? C.red : C.amber; ctx.lineWidth = 2; ctx.stroke();
  // vạch đỉnh
  const pk = st.sting.peak;
  if (pk > 0) {
    const yy = py + ph - (pk / maxF) * ph;
    ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(255,90,71,0.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px, yy); ctx.lineTo(px + pw, yy); ctx.stroke(); ctx.setLineDash([]);
  }
  txt('ĐỈNH', x + 20, y + h - 14, { size: 12, color: C.dim, ls: 1.5 });
  txt(pk > 0 ? `${fmt(pk, 0)} N` : '— N', x + 70, y + h - 14, { size: 17, weight: 800, color: pk > 0 ? C.red : C.dim });
  txt(`${st.t >= K.impacts[0] ? Math.min(2, K.impacts.filter((ti) => st.t >= ti).length) : 0} / 2 cú chích`, x + w - 20, y + h - 14, { size: 12, color: C.dim, align: 'right' });
}

// ---------------------------------------------------------------- console
function infoLines(st, world, idx) {
  const a = st.legs[2];
  const lines = {
    0: () => [
      ['MẮT CHÍNH · PHỤ', '2 · 6'],
      ['THẤU KÍNH', '8'],
      ['QUÉT', `${sgn(st.optics.pan * R2D)}°`],
      ['TÁCH LỚP', `${fmt(st.open.optics * 100, 0)} %`],
    ],
    1: () => [
      ['TẤM · BẢN LỀ', '10 · 2'],
      ['GÓC MỞ', `${fmt(Math.max(...st.plateOpen))}°`],
      ['ROTOR 6 CÁNH', `${fmt(st.rotor.rpm, 0)} rpm`],
      ['LÕI PHẢN ỨNG', st.open.shell > 0.1 ? 'LỘ RA' : 'ĐÓNG'],
    ],
    2: () => [
      ['CHI TIẾT / CÀNG', '20'],
      ['KHỚP', 'vai · khuỷu · cổ tay'],
      ['GÓC KẸP L', `${fmt(st.claws[0].open)}°`],
      ['GÓC KẸP R', `${fmt(st.claws[1].open)}°`],
    ],
    3: () => [
      ['ĐỐT · NGÒI', '6 + 1'],
      ['GÓC GỐC', `${fmt(st.tail.a0)}°`],
      ['CONG / KHỚP', `${fmt(st.tail.dl[0])}°`],
      ['NGÒI GẬP', `${fmt(st.tail.sb)}°`],
    ],
    4: () => [
      ['J1 HÔNG', `${sgn(a.yaw * R2D)}°`],
      ['J2 ĐÙI', `${sgn(a.alpha * R2D)}°`],
      ['J3 GỐI', `${sgn(a.kappa * R2D)}°`],
      ['TẢI CHÂN L3', `${fmt(a.load)} N`],
    ],
  };
  return lines[idx]();
}
const MODULE_PARTS = [21, 18, 40, 37, 16];

function drawConsole(st, world) {
  const a = st.consoleShow;
  if (a < 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  const slide = (1 - a) * 40;
  ctx.translate(slide, 0);
  const { x, y, w, h } = CONSOLE;
  panel(x, y, w, h);
  txt('CONSOLE', x + 20, y + 34, { size: 15, color: C.amber, weight: 700, ls: 2 });
  txt('▸ BỘ PHẬN', x + 106, y + 34, { size: 15, color: C.ink, ls: 1 });
  txt('TỰ ĐỘNG', x + w - 20, y + 34, { size: 12, color: C.dim, align: 'right', ls: 1.5 });
  ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(x + 20, y + 54); ctx.lineTo(x + w - 20, y + 54); ctx.stroke();
  MODULES.forEach((m, i) => {
    const b = BTN(i);
    const s = st.ci[i];
    const p = st.cursor.pressEach[i];
    ctx.save();
    ctx.translate(0, p * 2);
    rr(b.x, b.y, b.w, b.h, 6);
    ctx.fillStyle = `rgba(255,166,41,${0.04 + 0.16 * s.sel + 0.22 * p})`;
    ctx.fill();
    ctx.strokeStyle = s.sel > 0.5 ? C.amber : `rgba(255,166,41,${0.12 + 0.5 * s.hover})`;
    ctx.lineWidth = s.sel > 0.5 ? 1.6 : 1; ctx.stroke();
    if (s.sel > 0.01) { ctx.fillStyle = C.amber; ctx.globalAlpha = a * s.sel; rr(b.x, b.y + 6, 4, b.h - 12, 2); ctx.fill(); ctx.globalAlpha = a; }
    txt(String(i + 1).padStart(2, '0'), b.x + 18, b.y + 30, { size: 13, color: s.sel > 0.5 ? C.amber : C.dim, weight: 700 });
    txt(m.label, b.x + 56, b.y + 30, { size: 18, weight: 700, color: s.sel > 0.5 ? C.amber : C.ink, ls: 1.5 });
    txt(`${MODULE_PARTS[i]} ct`, b.x + b.w - 14, b.y + 30, { size: 13, color: C.dim, align: 'right' });
    ctx.restore();
  });
  // thẻ thông tin của mô-đun đang chọn
  const iy = y + 396;
  ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(x + 20, iy - 10); ctx.lineTo(x + w - 20, iy - 10); ctx.stroke();
  if (st.activeIdx >= 0) {
    const idx = st.activeIdx;
    const sel = st.ci[idx].sel;
    ctx.save();
    ctx.globalAlpha = a * clamp(sel * 1.2);
    txt(MODULES[idx].label, x + 20, iy + 28, { size: 24, weight: 800, color: C.amber, ls: 1 });
    txt(`${MODULE_PARTS[idx]} chi tiết`, x + w - 20, iy + 26, { size: 14, color: C.dim, align: 'right' });
    infoLines(st, world, idx).forEach(([k, v], i) => {
      const yy = iy + 66 + i * 36;
      txt(k, x + 20, yy, { size: 13, color: C.dim, ls: 1 });
      txt(v, x + w - 20, yy, { size: 17, weight: 700, align: 'right' });
      ctx.strokeStyle = C.faint; ctx.beginPath(); ctx.moveTo(x + 20, yy + 10); ctx.lineTo(x + w - 20, yy + 10); ctx.stroke();
    });
    ctx.restore();
  } else {
    txt('Chọn một bộ phận để mở', x + 20, iy + 40, { size: 14, color: C.dim });
  }
  ctx.restore();
}

// ---------------------------------------------------------------- bảng bàn xoay + lưới 274 chi tiết
function drawTurntable(st, world) {
  const a = smoothstep(14.4, 15.0, st.t) * (1 - smoothstep(23.3, 23.9, st.t));
  if (a < 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate((1 - a) * 40, 0);
  const { x, y, w } = CONSOLE;
  const h = 640;
  panel(x, y, w, h);
  txt('BÀN XOAY', x + 20, y + 34, { size: 15, color: C.amber, weight: 700, ls: 2 });
  const parts = world.model.parts;
  const asm = st.runtime.assembled;
  const state = st.t < K.turnStart ? 'SẴN SÀNG' : st.t < K.assembleStart ? 'BUNG XÕA' : asm < parts.length ? 'ĐANG RÁP LẠI' : 'ĐÃ RÁP HOÀN CHỈNH';
  txt(state, x + w - 20, y + 34, { size: 13, color: asm < parts.length && st.t >= K.turnStart ? C.cyan : C.ink, weight: 700, align: 'right', ls: 1.5 });
  txt(`${fmt(st.turntable.deg, 1)}°`, x + 20, y + 112, { size: 64, weight: 800 });
  // vòng tiến trình 300°
  const cx = x + w - 70, cy = y + 90, r = 38;
  ctx.lineWidth = 6; ctx.strokeStyle = C.faint; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.strokeStyle = C.amber; ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (st.turntable.deg / 360) * TAU); ctx.stroke();
  txt('/ 300°', x + 24, y + 140, { size: 14, color: C.dim });
  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 20, y + 168); ctx.lineTo(x + w - 20, y + 168); ctx.stroke();
  txt('ĐÃ RÁP', x + 20, y + 204, { size: 13, color: C.dim, ls: 1.5 });
  txt(`${asm}`, x + 100, y + 206, { size: 30, weight: 800, color: asm === parts.length ? C.amber : C.ink });
  txt(`/ ${parts.length}`, x + 100 + String(asm).length * 18 + 8, y + 206, { size: 16, color: C.dim });
  // mỗi ô là một chi tiết thật, sáng khi nằm đúng chỗ
  const cols = 22, cell = 12, gap = 3.2;
  const gx = x + (w - (cols * (cell + gap) - gap)) / 2, gy = y + 232;
  parts.forEach((p, i) => {
    const e = st.explodeOf(p);
    const cxx = gx + (i % cols) * (cell + gap), cyy = gy + Math.floor(i / cols) * (cell + gap);
    ctx.fillStyle = e < 1e-5 ? C.amber : `rgba(255,166,41,${0.1 + 0.25 * (1 - e)})`;
    if (e > 1e-5 && e < 1) ctx.fillStyle = `rgba(53,230,255,${0.2 + 0.5 * (1 - e)})`;
    ctx.fillRect(cxx, cyy, cell, cell);
  });
  const rows = Math.ceil(parts.length / cols);
  const ly = gy + rows * (cell + gap) + 22;
  [['■', C.amber, 'đúng chỗ'], ['■', C.cyan, 'đang bay về'], ['■', 'rgba(255,166,41,0.3)', 'đã tách']].forEach(([s, col, label], i) => {
    txt(s, x + 22 + i * 118, ly, { size: 14, color: col });
    txt(label, x + 38 + i * 118, ly, { size: 12, color: C.dim });
  });
  txt('Mỗi ô = một chi tiết thật trong mô hình', x + 20, y + h - 20, { size: 12, color: C.dim });
  ctx.restore();
}

// ---------------------------------------------------------------- chú thích bám vào khớp 3D
function callout(world, anchor, off, label, sub, color, alpha) {
  if (alpha < 0.02) return;
  const [nx, ny] = world.screenOf(anchor);
  const sx = nx * REF.w, sy = ny * REF.h;
  const ex = sx + off[0], ey = sy + off[1];
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.strokeStyle = color; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.lineTo(ex + (off[0] < 0 ? -26 : 26), ey); ctx.stroke();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(sx, sy, 5, 0, TAU); ctx.fill();
  ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(sx, sy, 10, 0, TAU); ctx.stroke();
  const tx = ex + (off[0] < 0 ? -34 : 34);
  const al = off[0] < 0 ? 'right' : 'left';
  txt(label, tx, ey - 2, { size: 16, weight: 800, color, align: al, ls: 1, halo: true });
  if (sub) txt(sub, tx, ey + 18, { size: 14, weight: 600, color: C.ink, align: al, halo: true });
  ctx.restore();
}
function drawCallouts(st, world) {
  const A = world.model.anchors;
  const o = st.open;
  if (st.consoleShow > 0.3) {
    callout(world, A.lensMain, [-150, -110], 'THẤU KÍNH ×8', 'tách lớp · Ø38 · f/1.4', C.cyan, o.optics);
    callout(world, A.hingeL, [-190, -70], 'BẢN LỀ A', '5 tấm · 3 ngàm', C.amber, o.shell);
    callout(world, A.hingeR, [190, -60], 'BẢN LỀ B', '5 tấm · 3 ngàm', C.amber, o.shell);
    callout(world, A.rotor, [180, -150], 'ROTOR 6 CÁNH', `${fmt(st.rotor.rpm, 0)} rpm`, C.cyan, o.shell);
    callout(world, A.clawPivotL, [-170, -120], 'KHỚP KẸP', `${fmt(st.claws[0].open)}°`, C.amber, o.claws);
    callout(world, A.tail1, [-180, -40], 'ĐỐT 1/6', null, C.amber, o.tail);
    callout(world, A.tail4, [-200, 10], 'ĐỐT 4/6', `cong ${fmt(st.tail.dl[2])}°`, C.amber, o.tail);
    callout(world, A.stinger, [170, -70], 'NGÒI CHÍCH', `gập ${fmt(st.tail.sb)}°`, C.red, o.tail);
    const l3 = st.legs[2];
    callout(world, A.legJ1, [-170, -110], 'J1 · HÔNG', `${sgn(l3.yaw * R2D)}°`, C.cyan, o.legL3);
    callout(world, A.legJ2, [150, -150], 'J2 · ĐÙI', `${sgn(l3.alpha * R2D)}°`, C.cyan, o.legL3);
    callout(world, A.legJ3, [180, -40], 'J3 · GỐI', `${sgn(l3.kappa * R2D)}°`, C.cyan, o.legL3);
  }
  const sw = smoothstep(12.35, 12.55, st.t) * (1 - smoothstep(13.9, 14.3, st.t));
  callout(world, A.stingerTip, [190, -110], `NGÒI · ${fmt(st.sting.F, 0)} N`, st.sting.peak ? `đỉnh ${fmt(st.sting.peak, 0)} N` : null, C.red, sw);
}

// ---------------------------------------------------------------- con trỏ
function drawCursor(st) {
  const c = st.cursor;
  if (c.alpha < 0.01) return;
  // sóng lan tại nút vừa bấm
  K.clicks.forEach((tc, i) => {
    const k = c.ripple[i];
    if (k > 0 && k < 1) {
      const [bx, by] = btnPoint(i);
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.8 * st.consoleShow;
      ctx.strokeStyle = C.amber; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(bx, by, 6 + 40 * k, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  });
  ctx.save();
  ctx.globalAlpha = c.alpha;
  ctx.translate(c.x, c.y);
  const sc = 1 - 0.12 * c.press;
  ctx.scale(sc, sc);
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(0, 25); ctx.lineTo(6, 19.5); ctx.lineTo(10.5, 29.5); ctx.lineTo(14.8, 27.6); ctx.lineTo(10.4, 17.8); ctx.lineTo(18, 17.8); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2; ctx.strokeStyle = '#0b0f15'; ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- thanh thời gian + phụ đề
function drawTimebar(st) {
  const cx = 1068, y = 1018;
  const mm = Math.floor(st.t / 60), ss = st.t - mm * 60;
  txt(`${String(mm).padStart(2, '0')}:${ss.toFixed(2).padStart(5, '0')}`, cx - 296, y, { size: 22, weight: 800 });
  txt(`KHUNG ${String(Math.min(FRAMES, st.frame)).padStart(4, '0')} / ${FRAMES}`, cx + 296, y, { size: 14, color: C.dim, align: 'right', ls: 1 });
  const bx = cx - 190, bw = 380;
  ctx.fillStyle = C.faint; ctx.fillRect(bx, y - 9, bw, 3);
  ctx.fillStyle = C.amber; ctx.fillRect(bx, y - 9, bw * clamp(st.t / DURATION), 3);
  [...K.clicks, K.impacts[0], K.impacts[1], K.turnStart, K.turnEnd].forEach((tm) => {
    ctx.fillStyle = tm <= st.t ? C.amber : C.dim;
    ctx.fillRect(bx + bw * (tm / DURATION) - 1, y - 14, 2, 13);
  });
  txt('f(t) → 1 khung hình · không quay màn hình', cx, y + 22, { size: 12, color: C.dim, align: 'center', ls: 1 });
}
function drawCaption(st) {
  for (const [a, b, s] of CAPTIONS) {
    const k = smoothstep(a, a + 0.25, st.t) * (1 - smoothstep(b - 0.25, b, st.t));
    if (k > 0.01) {
      ctx.save();
      ctx.globalAlpha = k;
      setFont(19, 600);
      const wdt = ctx.measureText(s).width + 44;
      const cx = 1068;
      rr(cx - wdt / 2, 944, wdt, 40, 6); ctx.fillStyle = 'rgba(8,12,18,0.7)'; ctx.fill();
      txt(s, cx, 971, { size: 19, weight: 600, align: 'center' });
      ctx.restore();
    }
  }
}
function drawFrame() {
  ctx.strokeStyle = 'rgba(255,166,41,0.55)'; ctx.lineWidth = 2;
  const m = 22, L = 30;
  [[m, m, 1, 1], [REF.w - m, m, -1, 1], [m, REF.h - m, 1, -1], [REF.w - m, REF.h - m, -1, -1]].forEach(([x, y, sx, sy]) => {
    ctx.beginPath(); ctx.moveTo(x, y + sy * L); ctx.lineTo(x, y); ctx.lineTo(x + sx * L, y); ctx.stroke();
  });
}

export function drawHud(context, W, H, st, world) {
  ctx = context;
  ctx.save();
  vignette(W, H);
  ctx.scale(W / REF.w, H / REF.h);
  drawFrame();
  drawBrand(st, world);
  drawLoads(st);
  drawForce(st);
  drawConsole(st, world);
  drawTurntable(st, world);
  drawCallouts(st, world);
  drawCaption(st);
  drawTimebar(st);
  drawCursor(st);
  ctx.restore();
}

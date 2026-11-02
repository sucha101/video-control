// MỘT hàm thời gian duy nhất: frameState(t) → toàn bộ trạng thái của khung hình ở giây t.
// Không có trạng thái tích luỹ giữa các khung: gọi theo thứ tự nào cũng ra cùng kết quả.
// (Các bảng tích phân D(t), góc rotor bên dưới được dựng một lần từ chính các hàm thuần tuý này.)
import { SPEC, MODULES } from './spec.js';
import { gaitState, CYCLE, LEG_DEF, GAIT } from './gait.js';
import { btnPoint } from './layout.js';
import {
  clamp, lerp, smoothstep, smootherstep, easeOutCubic, easeInQuad, easeInOutCubic, keyed, win, rnd, D2R, TAU, linear01,
} from './util.js';

export const FPS = 60;
export const DURATION = 25;
export const FRAMES = FPS * DURATION; // 1500

// ------------------------------------------------------------ các mốc thời gian chính
export const K = {
  clicks: [3.7, 5.35, 7.0, 8.65, 10.3], // con trỏ nhấn: quang học, mai, càng, đuôi, chân L3
  consoleEnd: 11.6,
  walkStop: 12.0, // dừng lại, đuôi vểnh lên
  impacts: [753 / 60, 785 / 60], // hai cú chích rơi đúng vào khung 753 và 785
  peaks: [171.0, 218.0], // N
  turnStart: 16.0,
  turnEnd: 22.0,
  turnDeg: 300,
  explodeIn: 2.0,
  assembleStart: 19.0,
  assembleSpan: 1.9,
  assembleDur: 0.65,
  walkOut: 22.0,
};
export const PHASE0 = 0.05; // pha chân khi đứng yên (cả lúc bắt đầu lẫn lúc dừng)

// ------------------------------------------------------------ quãng đường D(t) (tích phân tốc độ)
const SPEED_A = [[0, 0], [0.55, 0], [1.7, 1.5], [10.6, 1.5], [12.0, 0]];
const SPEED_B = [[22.0, 0], [22.9, 2.8], [25, 3.9]];
const rawSpeed = (t) => (t < K.walkStop ? keyed(t, SPEED_A) : t < K.walkOut ? 0 : keyed(t, SPEED_B));

const DT = 1 / 2400;
function integrate(fn, T) {
  const n = Math.ceil(T / DT) + 2;
  const a = new Float64Array(n);
  for (let i = 1; i < n; i++) a[i] = a[i - 1] + 0.5 * (fn((i - 1) * DT) + fn(i * DT)) * DT;
  return a;
}
const readTable = (tab, t) => {
  const x = clamp(t, 0, (tab.length - 2) * DT) / DT;
  const i = Math.floor(x);
  return tab[i] + (tab[i + 1] - tab[i]) * (x - i);
};
// dừng lại đúng bội số nguyên của chu kỳ dáng đi → dừng ở cùng pha với lúc bắt đầu
const rawStopDist = readTable(integrate(rawSpeed, K.walkStop), K.walkStop);
export const D_STOP = Math.ceil(rawStopDist / CYCLE) * CYCLE;
const KAPPA = D_STOP / rawStopDist;
const speedFn = (t) => (t < K.walkStop ? KAPPA * rawSpeed(t) : rawSpeed(t));
const TAB_D = integrate(speedFn, DURATION);
export const distAt = (t) => readTable(TAB_D, t);
export const speedAt = (t) => speedFn(t);

// ------------------------------------------------------------ mô-đun console (QUANG HỌC, MAI, CÀNG, ĐUÔI, CHÂN L3)
const modOpen = MODULES.map((_, i) => (t) => {
  const c = K.clicks[i];
  const next = K.clicks[i + 1];
  return next
    ? win(t, c + 0.05, c + 0.95, next - 0.5, next + 0.1)
    : win(t, c + 0.05, c + 0.95, K.consoleEnd - 0.6, K.consoleEnd + 0.1);
});

// rotor: rpm thay đổi theo mai mở / bung xõa → tích phân thành góc
const rpmAt = (t) => 85 + 150 * modOpen[1](t) + 90 * win(t, 16.0, 17.2, 21.0, 22.0) + 40 * win(t, 11.9, 12.4, 14.0, 14.6);
const TAB_ROT = integrate((t) => (rpmAt(t) * TAU) / 60, DURATION);

// ------------------------------------------------------------ lực chích
function pulseShape(s) {
  if (s <= -0.05) return 0;
  if (s <= 0) return smootherstep(-0.05, 0, s);
  return Math.exp(-s / 0.085) * (0.82 + 0.18 * Math.cos(TAU * s * 9));
}
export function stingForce(t) {
  let F = 0;
  K.impacts.forEach((ti, j) => { F = Math.max(F, K.peaks[j] * pulseShape(t - ti)); });
  return F;
}
function recoil(t) {
  let k = 0;
  K.impacts.forEach((ti, j) => {
    const s = t - ti;
    if (s > -0.04 && s < 1.0) k += (K.peaks[j] / 218) * (s < 0 ? smootherstep(-0.04, 0, s) : Math.exp(-s / 0.14) * Math.cos(TAU * s * 3.2));
  });
  return k;
}
export function peakSoFar(t) {
  let m = 0;
  K.impacts.forEach((ti, j) => { if (t >= ti) m = Math.max(m, K.peaks[j]); });
  return m;
}

// ------------------------------------------------------------ đuôi: chuỗi 6 đốt cong đều, giải bằng Newton
const TL = SPEC.tail;
function tailChain(a0, dl, sb) {
  let x = TL.base[0], y = TL.base[1], a = a0 * D2R;
  const pts = [[x, y]];
  for (let k = 0; k < 6; k++) {
    if (k > 0) a -= dl * D2R;
    x += TL.L[k] * Math.cos(a); y += TL.L[k] * Math.sin(a);
    pts.push([x, y]);
  }
  a -= sb * D2R;
  x += TL.stingerLen * Math.cos(a); y += TL.stingerLen * Math.sin(a);
  pts.push([x, y]);
  return pts;
}
export const tailTip = (a0, dl, sb) => { const c = tailChain(a0, dl, sb); return c[c.length - 1]; };
function solveStrike([tx, ty], sb) {
  let a0 = 62, dl = 18;
  for (let it = 0; it < 60; it++) {
    const f = (p, q) => tailTip(p, q, sb);
    const t0 = f(a0, dl), e = 1e-3, ta = f(a0 + e, dl), td = f(a0, dl + e);
    const J = [[(ta[0] - t0[0]) / e, (td[0] - t0[0]) / e], [(ta[1] - t0[1]) / e, (td[1] - t0[1]) / e]];
    const r = [tx - t0[0], ty - t0[1]];
    const det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
    a0 += 0.7 * ((J[1][1] * r[0] - J[0][1] * r[1]) / det);
    dl += 0.7 * ((-J[1][0] * r[0] + J[0][0] * r[1]) / det);
  }
  return [a0, dl, sb];
}
export const POSE_STRIKE = solveStrike(SPEC.strikeTarget, TL.stingerBend);
const POSE_CARRY = [101, 30, 40];
const POSE_REAR = [119, 21, 28];
const POSE_LIFT = [84, 24, 36];

function tailKeys(t) {
  const ks = [
    [12.0, POSE_CARRY],
    [12.42, POSE_REAR, easeOutCubic],
    [K.impacts[0], POSE_STRIKE, easeInQuad],
    [12.83, POSE_LIFT, easeOutCubic],
    [K.impacts[1], POSE_STRIKE, easeInQuad],
    [13.8, POSE_STRIKE, linear01],
    [14.6, POSE_CARRY, easeInOutCubic],
  ];
  if (t <= 12.0 || t >= 14.6) return POSE_CARRY;
  return [0, 1, 2].map((c) => keyed(t, ks.map((k) => [k[0], k[1][c], k[2]])));
}

// ------------------------------------------------------------ IK giải tích cho từng chân (3 khớp)
function legIK(def, fb) {
  const { c, f, t } = SPEC.leg;
  const vx = fb[0] - def.mountX, vy = fb[1] - def.mountY, vz = fb[2] - def.mountZ;
  const yaw = Math.atan2(-vz, vx);
  const hd = Math.hypot(vx, vz) - c;
  let d = Math.hypot(hd, vy);
  d = clamp(d, Math.abs(f - t) + 0.02, f + t - 0.02);
  const th = Math.atan2(vy, hd);
  const A = Math.acos(clamp((f * f + d * d - t * t) / (2 * f * d), -1, 1));
  const alpha = th + A;
  const kx = f * Math.cos(alpha), ky = f * Math.sin(alpha);
  const abs2 = Math.atan2(vy - ky, hd - kx);
  return { yaw, alpha, kappa: abs2 - alpha };
}
// bàn chân (hệ gốc, danh định) → hệ thân đang nghiêng/nhấp nhô: v_thân = Rz⁻¹ Rx⁻¹ (v − tịnh tiến)
function toBody(p, b) {
  let x = p[0] - b.dx, y = p[1] - b.y, z = p[2];
  const cr = Math.cos(b.roll), sr = Math.sin(b.roll);
  const y1 = y * cr + z * sr, z1 = -y * sr + z * cr;
  const cp = Math.cos(b.pitch), sp = Math.sin(b.pitch);
  return [x * cp + y1 * sp, -x * sp + y1 * cp, z1];
}

// ------------------------------------------------------------ bung xõa & ráp lại (theo từng chi tiết)
export function explodeAmount(t, order, delay) {
  const inn = easeOutCubic((t - K.turnStart - delay) / K.explodeIn);
  const a0 = K.assembleStart + order * K.assembleSpan;
  const asm = smootherstep(a0, a0 + K.assembleDur, t);
  return inn * (1 - asm);
}

// ------------------------------------------------------------ camera
const SHOTS = [
  { t: 0, d: 0, az: 16, el: 14, dist: 11.8, off: [0.9, 1.45, 0], fov: 32 },
  { t: 2.0, d: 1.4, az: 24, el: 17, dist: 11.4, off: [0.7, 1.4, 0], fov: 32 },
  { t: K.clicks[0], d: 0.95, az: 55, el: 13, dist: 6.4, off: [1.1, 0.85, 0], fov: 32 }, // quang học
  { t: K.clicks[1], d: 0.95, az: 14, el: 54, dist: 8.4, off: [-0.4, 0.6, 0], fov: 32 }, // mai
  { t: K.clicks[2], d: 0.95, az: 55, el: 32, dist: 9.8, off: [2.5, 0.4, 0], fov: 32 }, // càng
  { t: K.clicks[3], d: 0.95, az: -40, el: 17, dist: 10.2, off: [-1.0, 2.0, 0], fov: 32 }, // đuôi
  { t: K.clicks[4], d: 0.95, az: -58, el: 24, dist: 6.2, off: [-0.3, 0.7, 1.5], fov: 32 }, // chân L3 (nhìn chếch để thấy mặt phẳng 3 khớp)
  { t: 11.5, d: 0.9, az: 22, el: 13, dist: 9.2, off: [0.8, 1.5, 0], fov: 32 }, // chích
  { t: 14.3, d: 1.6, az: 24, el: 25, dist: 12.8, off: [0, 1.4, 0], fov: 32 }, // bàn xoay
  { t: 16.3, d: 1.8, az: 24, el: 26, dist: 17.5, off: [0, 1.6, 0], fov: 32 }, // bung xõa: lùi ra để thấy hết
  { t: K.walkOut, d: 1.7, az: -60, el: 13, dist: 12.0, off: [-1.0, 1.3, -1.7], fov: 32 }, // thoát khỏi khung
];
function shotAt(t) {
  let j = 0;
  for (let i = 0; i < SHOTS.length; i++) if (t >= SHOTS[i].t) j = i;
  const B = SHOTS[j];
  if (j === 0) return B;
  const A = SHOTS[j - 1];
  const k = B.d > 0 ? smootherstep(B.t, B.t + B.d, t) : 1;
  return {
    az: lerp(A.az, B.az, k), el: lerp(A.el, B.el, k), dist: lerp(A.dist, B.dist, k), fov: lerp(A.fov, B.fov, k),
    off: [0, 1, 2].map((c) => lerp(A.off[c], B.off[c], k)),
  };
}
const turnPsi = (t) => K.turnDeg * D2R * smootherstep(K.turnStart, K.turnEnd, t);
function bodyWorld(t) {
  const xl = distAt(t) - D_STOP;
  const psi = turnPsi(t);
  return [xl * Math.cos(psi), 0, -xl * Math.sin(psi)];
}

// ------------------------------------------------------------ con trỏ & console
function cursorAt(t) {
  const cl = K.clicks;
  const start = [1250, 790], end = [1730, 860];
  const moves = [[3.05, cl[0] - 0.06, start, btnPoint(0)]];
  for (let i = 0; i < 4; i++) moves.push([cl[i] + 0.38, cl[i + 1] - 0.06, btnPoint(i), btnPoint(i + 1)]);
  moves.push([cl[4] + 0.5, cl[4] + 1.35, btnPoint(4), end]);
  let pos = start;
  for (const [a, b, p, q] of moves) {
    if (t >= b) pos = q;
    else if (t >= a) {
      const k = smootherstep(a, b, t);
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const len = Math.hypot(dx, dy) || 1;
      const arc = Math.sin(Math.PI * k) * Math.min(34, len * 0.2);
      pos = [lerp(p[0], q[0], k) - (dy / len) * arc, lerp(p[1], q[1], k) + (dx / len) * arc];
      break;
    }
  }
  const alpha = smoothstep(3.0, 3.3, t) * (1 - smoothstep(cl[4] + 1.1, cl[4] + 1.6, t));
  const press = cl.map((c) => smoothstep(c, c + 0.04, t) * (1 - smoothstep(c + 0.13, c + 0.21, t)));
  const ripple = cl.map((c) => clamp((t - c) / 0.55, 0, 1));
  return { x: pos[0], y: pos[1], alpha, press: Math.max(0, ...press), ripple, pressEach: press };
}

// ------------------------------------------------------------ trạng thái khung hình
export function frameState(tIn) {
  const t = clamp(tIn, 0, DURATION);
  const D = distAt(t);
  const speed = speedAt(t);
  const xl = D - D_STOP;
  const gait = gaitState(D + PHASE0 * CYCLE);
  const mv = smoothstep(0.1, 1.2, speed);
  const gph = gait.phase;

  // --- lực chích & giật lùi
  const F = stingForce(t);
  const kick = recoil(t);

  // --- thân
  const body = {
    y: SPEC.H + 0.03 * mv * Math.cos(2 * TAU * gph) - 0.04 * Math.abs(kick) + 0.006 * Math.sin(TAU * 0.5 * t) * (1 - mv),
    pitch: -0.03 * mv * Math.sin(TAU * gph) + 0.028 * kick,
    roll: 0.025 * mv * Math.sin(TAU * gph),
    dx: -0.09 * kick,
  };

  // --- 8 chân: IK từ vị trí bàn chân do hàm dáng đi cho ra
  const legs = gait.legs.map((g, i) => {
    const foot = toBody([g.x, g.y + SPEC.footLen, g.z], body);
    const a = legIK(LEG_DEF[i], foot);
    return { ...g, ...a };
  });

  // --- mô-đun console
  const open = {
    optics: modOpen[0](t),
    shell: modOpen[1](t),
    claws: modOpen[2](t),
    tail: modOpen[3](t),
    legL3: modOpen[4](t),
  };
  const consoleShow = win(t, 2.9, 3.5, K.consoleEnd, K.consoleEnd + 0.6);
  const ci = K.clicks.map((c, i) => {
    const next = K.clicks[i + 1] ?? K.consoleEnd;
    const sel = smoothstep(c, c + 0.12, t) * (1 - smoothstep(next, next + 0.12, t));
    const hover = smoothstep(c - 0.4, c - 0.12, t) * (1 - smoothstep(c + 0.35, c + 0.55, t));
    return { sel, hover };
  });
  const cursor = cursorAt(t);
  cursor.alpha *= consoleShow > 0.01 ? 1 : 0;
  let activeIdx = -1;
  ci.forEach((b, i) => { if (b.sel > 0.5) activeIdx = i; });

  // --- mai: 10 tấm, mở lệch nhịp từ trước ra sau
  const plateOpen = [0, 1, 2, 3, 4].map((k) => 64 * smootherstep(k * 0.1, 0.55 + k * 0.1, open.shell));

  // --- càng
  const sting = win(t, 12.0, 12.35, 13.8, 14.5);
  const snap = 0.5 + 0.5 * Math.sin(TAU * 1.5 * (t - K.clicks[2]));
  const claws = [1, -1].map((s) => {
    const sw = Math.sin(TAU * gph + (s > 0 ? 0 : Math.PI)) * mv;
    return {
      t1: 36 + 4 * sw + 16 * open.claws + 9 * sting,
      t2: 56 + 5 * sw - 20 * open.claws - 4 * sting,
      t3: 10 - 3 * sw + 6 * open.claws,
      open: 7 + 3 * sw + open.claws * (24 + 16 * snap) + 22 * sting,
    };
  });

  // --- đuôi
  const tk = tailKeys(t);
  const wave = open.tail;
  const wph = TAU * 1.1 * (t - K.clicks[3]);
  const swayA = 2.6 * mv * Math.sin(TAU * gph + 0.8) + 0.8 * Math.sin(TAU * 0.4 * t) * (1 - mv);
  const swayD = 1.6 * mv * Math.sin(2 * TAU * gph + 0.3);
  let ring = 0;
  K.impacts.forEach((ti) => { const s = t - ti; if (s > 0 && s < 0.9) ring += Math.exp(-s / 0.1) * Math.sin(TAU * s * 7); });
  const tail = {
    a0: tk[0] + swayA + 11 * wave * Math.sin(wph) + 2.4 * ring,
    dl: [0, 1, 2, 3, 4].map((k) => tk[1] + swayD + 7 * wave * Math.sin(wph - (k + 1) * 0.75) + 0.8 * ring * (k % 2 ? 1 : -1)),
    sb: tk[2] + 5 * wave * Math.sin(wph - 4.5),
    yaw: 5 * mv * Math.sin(TAU * gph + 1.2),
  };

  // --- rotor & lõi
  const rotor = { angle: readTable(TAB_ROT, t), rpm: rpmAt(t) };
  const core = {
    light: 0.5 + 6.0 * open.shell + 3.0 * win(t, 16.4, 17.4, 21.0, 22.0),
    glow: 1.9 + 1.4 * open.shell + 0.25 * Math.sin(TAU * 2.2 * t),
  };
  const optics = {
    pan: 0.2 * Math.sin(1.3 * t) * (1 - 0.6 * sting),
    glow: 1.15 + 0.4 * Math.sin(TAU * 0.9 * t) + 1.7 * open.optics + 0.5 * sting,
  };

  // --- làm sáng mô-đun theo console
  const pulse = 0.65 + 0.35 * Math.sin(TAU * 1.6 * t);
  const highlight = {
    optics: open.optics * pulse,
    shell: open.shell * pulse,
    core: open.shell * pulse,
    clawL: open.claws * pulse,
    clawR: open.claws * pulse,
    tail: Math.max(open.tail * pulse, 0.5 * sting * (0.4 + 0.6 * smoothstep(0, 1, F / 218))),
    legL3: open.legL3 * pulse,
  };

  // --- bàn xoay, bệ mục tiêu
  const psi = turnPsi(t);
  const turntable = {
    psi,
    deg: psi / D2R,
    appear: smootherstep(14.3, 15.5, t) * (1 - smootherstep(23.2, 24.4, t)),
    active: smoothstep(K.turnStart - 0.2, K.turnStart + 0.2, t) * (1 - smoothstep(K.turnEnd, K.turnEnd + 0.4, t)),
  };
  const target = win(t, 10.8, 11.6, 14.0, 14.8);

  // --- camera
  const sh = shotAt(t);
  const bw = bodyWorld(t);
  const track = 1 - smootherstep(K.walkOut + 0.1, K.walkOut + 0.9, t);
  const drift = 12 * smootherstep(15.0, 22.0, t) * (1 - smootherstep(22.0, 23.6, t));
  const az = (sh.az + drift) * D2R, el = sh.el * D2R;
  const tgt = [bw[0] * track + sh.off[0], sh.off[1], bw[2] * track + sh.off[2]];
  const camera = {
    fov: sh.fov,
    target: tgt,
    pos: [
      tgt[0] + sh.dist * Math.sin(az) * Math.cos(el),
      tgt[1] + sh.dist * Math.sin(el),
      tgt[2] + sh.dist * Math.cos(az) * Math.cos(el),
    ],
  };

  const st = {
    t, frame: Math.round(t * FPS), D, xl, speed, gait: { ...gait, legs }, legs,
    body, open, consoleShow, ci, cursor, activeIdx, plateOpen, claws, tail, rotor, core, optics, highlight,
    turntable, target, camera,
    sting: { F, peak: peakSoFar(t), kick, active: sting },
    bodyWorld: bw,
    cadence: speed / CYCLE,
    runtime: { assembled: 274 },
    explodeOf: (p) => explodeAmount(t, p.order, p.delay),
  };
  return st;
}
export { LEG_DEF, GAIT };

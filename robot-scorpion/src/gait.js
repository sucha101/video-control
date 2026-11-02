// MỘT hàm dáng đi duy nhất cho cả tám chân: gaitState(D).
// D = quãng đường thân đã đi (đơn vị). Pha từng chân = D / chu kỳ + lệch pha — không có trạng thái
// tích luỹ, nên bất kỳ khung hình nào cũng tính độc lập được. Cả vị trí bàn chân (cho IK) lẫn tải
// trọng (cho bảng thanh biểu đồ) đều lấy từ cùng một lần gọi, vì vậy thanh tải hạ xuống đúng khung
// hình chân rời đất.
import { frac, smoothstep, TAU } from './util.js';

export const LEG_NAMES = ['L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4'];

export const GAIT = {
  duty: 0.62, // tỉ lệ chu kỳ chân chống đất
  stride: 0.8, // quãng quét của bàn chân trong thân (đơn vị)
  lift: 0.42, // độ nhấc chân tối đa
  weight: 196.0, // trọng lượng robot (N) ~ 20 kg
  liftEps: 0.01, // dưới độ cao này coi như vẫn chạm đất
};
export const CYCLE = GAIT.stride / GAIT.duty; // quãng đường thân đi được trong một chu kỳ dáng

// Dáng bước tứ chi luân phiên (đúng kiểu bọ cạp): {L1,R2,L3,R4} lệch pha 0.5 so với {R1,L2,R3,L4}.
const GROUP_A = new Set([0, 5, 2, 7]);
const LOAD_W = [0.95, 1.0, 1.1, 1.1]; // phân bố tải tĩnh theo vị trí chân (trước → sau)

export const LEG_DEF = LEG_NAMES.map((name, i) => {
  const side = i < 4 ? +1 : -1;
  const k = i % 4;
  return {
    name,
    index: i,
    side,
    k,
    mountX: [1.0, 0.35, -0.3, -0.95][k],
    mountY: 0.05,
    mountZ: side * 0.8,
    footDX: [0.45, 0.12, -0.22, -0.5][k], // vị trí bàn chân trung tính so với điểm gắn
    footZ: side * [2.05, 2.2, 2.2, 2.05][k],
    phase: GROUP_A.has(i) ? 0 : 0.5,
    loadW: LOAD_W[k],
  };
});

// Đường cong quét của chân nhấc, Hermite với tiếp tuyến khớp tốc độ chân chống (vận tốc bàn chân
// so với mặt đất liên tục tại lúc nhấc và lúc hạ chân → không trượt).
function swingX(u) {
  const S = GAIT.stride;
  const m = -CYCLE * (1 - GAIT.duty);
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  return h00 * (-S / 2) + h10 * m + h01 * (S / 2) + h11 * m;
}

export function gaitLeg(def, D) {
  const { duty, stride, lift } = GAIT;
  const p = frac(D / CYCLE + def.phase);
  let xo, h, u, inStance;
  if (p < duty) {
    inStance = true;
    u = p / duty;
    xo = stride / 2 - stride * u;
    h = 0;
  } else {
    inStance = false;
    u = (p - duty) / (1 - duty);
    xo = swingX(u);
    const s = Math.sin(Math.PI * u);
    h = lift * s * s;
  }
  const arc = inStance ? 0 : Math.sin(Math.PI * u);
  return {
    x: def.mountX + def.footDX + xo, // so với tâm thân danh định
    y: h, // độ cao bàn chân trên mặt đất
    z: def.footZ + def.side * 0.14 * arc,
    h,
    u,
    inStance,
    // hệ số chịu tải: 1 khi chạm đất, về 0 ngay khi bàn chân rời đất (h > liftEps)
    contact: 1 - smoothstep(0, GAIT.liftEps, h),
    q: inStance ? 0.85 + 0.3 * u : 0.85, // đẩy mạnh dần về cuối pha chống
  };
}

export function gaitState(D, extraLoad = 0) {
  const legs = LEG_DEF.map((def) => gaitLeg(def, D));
  let sum = 0;
  legs.forEach((l, i) => { l.share = l.contact * l.q * LEG_DEF[i].loadW; sum += l.share; });
  const total = GAIT.weight + extraLoad;
  legs.forEach((l) => { l.load = sum > 0 ? (total * l.share) / sum : 0; });
  return { legs, total, phase: frac(D / CYCLE) };
}

export const legTarget = (i, g) => [g.legs[i].x, g.legs[i].y, g.legs[i].z];
export const gaitFreq = (speed) => speed / CYCLE; // chu kỳ/giây
export { TAU };

// Tiện ích toán học thuần hàm — không có trạng thái, không phụ thuộc thứ tự gọi.
export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const frac = (x) => x - Math.floor(x);

export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const easeInQuad = (x) => { x = clamp(x); return x * x; };
export const easeInCubic = (x) => { x = clamp(x); return x * x * x; };
export const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const easeOutQuint = (x) => 1 - Math.pow(1 - clamp(x), 5);
export const easeInOutCubic = (x) => {
  x = clamp(x);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutBack = (x, s = 1.5) => {
  x = clamp(x);
  const c = s + 1;
  return 1 + c * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
};

// Số ngẫu nhiên xác định theo seed (mulberry32 một bước): cùng seed → cùng giá trị.
export function rnd(seed) {
  let t = (Math.imul(seed | 0, 0x9e3779b1) + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Cửa sổ hình thang: 0 → 1 trong [a,b], giữ 1 đến c, về 0 trong [c,d].
export function win(t, a, b, c, d) {
  return smootherstep(a, b, t) * (1 - smootherstep(c, d, t));
}

// Nội suy khoá phím: keys = [[t0, v0], [t1, v1], ...]; ease áp cho từng đoạn.
export function keyed(t, keys, ease = smootherstep01) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      const k = (keys[i][2] || ease)((t - t0) / (t1 - t0));
      return v0 + (v1 - v0) * k;
    }
  }
  return keys[keys.length - 1][1];
}
export const smootherstep01 = (x) => smootherstep(0, 1, x);
export const linear01 = (x) => clamp(x);
export const wrapAngleDeg = (a) => ((a + 540) % 360) - 180;

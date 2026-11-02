// Thông số hình học dùng chung cho mô hình (scorpion.js) và các hàm thời gian (timeline.js).
// Đơn vị: 1 đơn vị ≈ 10 cm. Hệ trục thân: +x = hướng đi, +y = lên, +z = bên phải thân.
export const SPEC = {
  H: 0.74, // độ cao tâm thân so với mặt đất khi đứng
  footLen: 0.3, // từ đầu xương chày đến điểm chạm đất
  leg: { c: 0.4, f: 1.1, t: 1.42 },
  tail: {
    base: [-1.78, 0.6], // gốc đuôi trong hệ thân (x, y)
    L: [0.8, 0.78, 0.76, 0.74, 0.72, 0.7],
    R: [0.3, 0.28, 0.26, 0.24, 0.225, 0.205],
    stingerLen: 0.55,
    stingerBend: 42, // độ, ngòi gập xuống so với đốt cuối
  },
  // điểm ngòi chích đâm xuống, theo hệ thân (x, y)
  strikeTarget: [2.1, 1.0],
  claw: { U: 0.85, F: 0.9, palm: 0.75, finger: 0.85 },
};

export const MODULES = [
  { id: 'optics', label: 'QUANG HỌC' },
  { id: 'shell', label: 'MAI' },
  { id: 'claws', label: 'CÀNG' },
  { id: 'tail', label: 'ĐUÔI' },
  { id: 'legL3', label: 'CHÂN L3' },
];

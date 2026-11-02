// Bố cục HUD theo toạ độ tham chiếu 1920×1080 (dùng chung cho hud.js và đường đi của con trỏ).
export const REF = { w: 1920, h: 1080 };
export const CONSOLE = { x: 1488, y: 56, w: 384, h: 640 };
export const BTN = (i) => ({ x: CONSOLE.x + 20, y: CONSOLE.y + 96 + i * 58, w: CONSOLE.w - 40, h: 48 });
export const btnPoint = (i) => { const b = BTN(i); return [b.x + b.w * 0.58, b.y + b.h * 0.5]; };
export const LOADS = { x: 48, y: 668, w: 600, h: 330 };
export const FORCE = { x: 1488, y: 724, w: 384, h: 274 };

// Mô hình bọ cạp robot — 100% hình học sinh bằng code, không có file 3D.
// buildScorpion() chỉ dựng cây đối tượng + danh sách chi tiết (parts[]); không tính toán chuyển động.
// Mọi góc khớp đều do timeline.js tính từ hàm thời gian duy nhất; applyState() chỉ việc gán vào.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SPEC } from './spec.js';
import { LEG_DEF } from './gait.js';
import { D2R, rnd, clamp } from './util.js';

export const TARGET_PARTS = 274;

// ---------------------------------------------------------------- hình học dùng chung
const gcache = new Map();
const G = (key, make) => {
  let g = gcache.get(key);
  if (!g) { g = make(); gcache.set(key, g); }
  return g;
};
const rbox = (w, h, d, r = 0.03) =>
  G(`rb${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)));
// trụ dọc trục X, kéo dài từ x=0 → len (r0 ở x=0, r1 ở x=len)
const cylX = (r0, r1, len, seg = 20) =>
  G(`cx${r0}|${r1}|${len}|${seg}`, () => {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg);
    g.rotateZ(-Math.PI / 2);
    g.translate(len / 2, 0, 0);
    return g;
  });
const cylY = (r0, r1, h, seg = 24) => G(`cy${r0}|${r1}|${h}|${seg}`, () => new THREE.CylinderGeometry(r1, r0, h, seg));
const cylZ = (r0, r1, len, seg = 24) =>
  G(`cz${r0}|${r1}|${len}|${seg}`, () => {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg);
    g.rotateX(Math.PI / 2);
    return g;
  });
const ball = (r, sx = 1, sy = 1, sz = 1) =>
  G(`ba${r}|${sx}|${sy}|${sz}`, () => {
    const g = new THREE.SphereGeometry(r, 28, 18);
    g.scale(sx, sy, sz);
    return g;
  });
const torusX = (R, r) => G(`tx${R}|${r}`, () => { const g = new THREE.TorusGeometry(R, r, 10, 36); g.rotateY(Math.PI / 2); return g; });
const torusY = (R, r) => G(`ty${R}|${r}`, () => { const g = new THREE.TorusGeometry(R, r, 10, 40); g.rotateX(Math.PI / 2); return g; });

// ép đa giác (x,z) thành tấm dày theo trục y
function slabFromPolygon(pts, depth, bevel, bevelSegs = 3) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bevelSegs, curveSegments: 8,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -depth / 2, 0);
  return g;
}

// tấm mai: lát cắt cung tròn (dày 0.05) đùn dọc trục x; gốc toạ độ = đường bản lề
function plateGeometry(len, yTop, sign) {
  return G(`pl${len}|${yTop}|${sign}`, () => {
    const hz = 0.7, hy = 0.34; // vị trí bản lề
    const yc = (hz * hz + hy * hy - yTop * yTop) / (2 * (hy - yTop));
    const R = yTop - yc, Ri = R - 0.05;
    const th0 = Math.atan2(hy - yc, hz);
    const th1 = 89.2 * D2R;
    const N = 14;
    const pts = [];
    for (let i = 0; i <= N; i++) { const a = th0 + (th1 - th0) * (i / N); pts.push([sign * R * Math.cos(a) - sign * hz, yc + R * Math.sin(a) - hy]); }
    for (let i = N; i >= 0; i--) { const a = th0 + (th1 - th0) * (i / N); pts.push([sign * Ri * Math.cos(a) - sign * hz, yc + Ri * Math.sin(a) - hy]); }
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: len - 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 4,
    });
    g.rotateY(-Math.PI / 2);
    g.translate((len - 0.03) / 2, 0, 0);
    return g;
  });
}

// ngón càng: đường cong cung, rộng dần về gốc; c = ±1 chiều cong, dùng trong mặt phẳng xz
function fingerGeometry(len, base, curve, c) {
  return G(`fg${len}|${base}|${curve}|${c}`, () => {
    const N = 12, up = [], dn = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const vc = c * curve * s * s;
      const w = base * Math.pow(1 - s, 0.85) * 0.5 + 0.012;
      up.push(new THREE.Vector2(s * len, -(vc + w)));
      dn.push(new THREE.Vector2(s * len, -(vc - w)));
    }
    const shape = new THREE.Shape([...up, ...dn.reverse()]);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 6,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -0.08, 0);
    return g;
  });
}

// ống đuôi: hình thùng nhẹ (phình ở giữa), trục dọc x từ 0 → len
function barrelGeometry(R, len) {
  return G(`bar${R}|${len}`, () => {
    const pts = [];
    const N = 14;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      pts.push(new THREE.Vector2(R * (0.9 + 0.16 * Math.sin(Math.PI * s)), s * len));
    }
    const g = new THREE.LatheGeometry(pts, 28);
    g.rotateZ(-Math.PI / 2);
    return g;
  });
}

// bầu ngòi chích: giọt nước dọc trục x
function stingerBulb() {
  return G('bulb', () => {
    const pts = [];
    const N = 14, len = 0.46;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const r = 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.75)), 0.9) + 0.012;
      pts.push(new THREE.Vector2(r, s * len));
    }
    const g = new THREE.LatheGeometry(pts, 24);
    g.rotateZ(-Math.PI / 2);
    return g;
  });
}

// ---------------------------------------------------------------- vật liệu (mỗi mô-đun một bộ để làm sáng riêng)
function materialSet() {
  return {
    armor: new THREE.MeshStandardMaterial({ color: 0xb4601c, metalness: 0.82, roughness: 0.36, emissive: 0xff8a1f, emissiveIntensity: 0 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x22272e, metalness: 0.7, roughness: 0.46, emissive: 0xff8a1f, emissiveIntensity: 0 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8e99a6, metalness: 0.95, roughness: 0.3, emissive: 0xff8a1f, emissiveIntensity: 0 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdde3ea, metalness: 1.0, roughness: 0.16 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0f1113, metalness: 0.0, roughness: 0.92 }),
    amber: new THREE.MeshStandardMaterial({ color: 0x2a1200, emissive: 0xff8a1f, emissiveIntensity: 2.2, metalness: 0.2, roughness: 0.4 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x041216, emissive: 0x2fe0ff, emissiveIntensity: 1.5, metalness: 0.1, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffb35c, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide }),
  };
}

// ---------------------------------------------------------------- dựng mô hình
export function buildScorpion() {
  const model = {
    root: new THREE.Group(), // vị trí trên mặt đất (x = quãng đường)
    body: new THREE.Group(), // thân: nhấp nhô, nghiêng
    parts: [],
    mats: {},
    legs: [],
    claws: [],
    tail: { segs: [], stinger: null, base: null },
    shell: { plates: [], hinges: [] },
    optics: { eyes: [], small: [] },
    core: { rotor: null, light: null },
    anchors: {},
    joints: [],
    counts: {},
  };
  model.root.name = 'scorpion';
  model.root.add(model.body);
  const body = model.body;

  const mat = (module) => (model.mats[module] ||= materialSet());

  function add(opts) {
    const { name, module, group, geom, m, parent, pos = [0, 0, 0], rot = [0, 0, 0], spread = null, shadow = true } = opts;
    const mesh = new THREE.Mesh(geom, m);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.name = name;
    parent.add(mesh);
    const part = {
      id: model.parts.length, name, module, group: group || null, mesh, parent,
      homeP: mesh.position.clone(), homeQ: mesh.quaternion.clone(),
      spread: spread ? new THREE.Vector3(...spread) : null,
      dirB: new THREE.Vector3(), dist: 0, delay: 0, order: 0, tumbleAxis: new THREE.Vector3(0, 1, 0), tumbleAng: 0,
    };
    mesh.userData.part = part;
    model.parts.push(part);
    return part;
  }
  const grp = (parent, pos = [0, 0, 0], name = '') => {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.name = name;
    parent.add(g);
    return g;
  };

  // ============================================================ THÂN (khung gầm)
  {
    const m = mat('chassis');
    const hull = [[1.4, -0.4], [1.4, 0.4], [1.0, 0.72], [0.2, 0.8], [-0.9, 0.76], [-1.75, 0.48], [-1.75, -0.48], [-0.9, -0.76], [0.2, -0.8], [1.0, -0.72]];
    add({ name: 'hull', module: 'chassis', geom: G('hull', () => slabFromPolygon(hull, 0.36, 0.06)), m: m.dark, parent: body, pos: [0, 0.02, 0] });
    add({ name: 'belly', module: 'chassis', geom: G('belly', () => slabFromPolygon(hull.map(([x, z]) => [x * 0.9, z * 0.78]), 0.06, 0.04)), m: m.rubber, parent: body, pos: [0, -0.22, 0] });
    add({ name: 'deck', module: 'chassis', geom: rbox(1.7, 0.06, 1.1, 0.02), m: m.steel, parent: body, pos: [-0.5, 0.2, 0] });
    const head = [[1.4, -0.3], [1.4, 0.3], [1.15, 0.58], [0.55, 0.62], [0.55, -0.62], [1.15, -0.58]];
    add({ name: 'headCap', module: 'chassis', geom: G('head', () => slabFromPolygon(head, 0.16, 0.09, 4)), m: m.armor, parent: body, pos: [0, 0.4, 0] });
    add({ name: 'rearCap', module: 'chassis', geom: rbox(0.38, 0.56, 0.86, 0.08), m: m.armor, parent: body, pos: [-1.78, 0.3, 0] });
    for (const s of [1, -1]) add({ name: `rail${s > 0 ? 'L' : 'R'}`, module: 'chassis', geom: rbox(2.5, 0.1, 0.1, 0.03), m: m.steel, parent: body, pos: [-0.35, 0.22, s * 0.72] });
    add({ name: 'bulkheadF', module: 'chassis', geom: rbox(0.08, 0.42, 1.25, 0.03), m: m.dark, parent: body, pos: [0.87, 0.42, 0] });
    add({ name: 'bulkheadR', module: 'chassis', geom: rbox(0.08, 0.42, 1.25, 0.03), m: m.dark, parent: body, pos: [-1.58, 0.42, 0] });
    for (const s of [1, -1]) {
      add({ name: `exhaust${s > 0 ? 'L' : 'R'}`, module: 'chassis', geom: cylX(0.075, 0.1, 0.4), m: m.chrome, parent: body, pos: [-1.25, 0.3, s * 0.32], rot: [0, 0, 0.5] });
    }
  }

  // ============================================================ MAI: 10 tấm trên 2 bản lề
  {
    const m = mat('shell');
    const lens = [0.55, 0.52, 0.48, 0.44, 0.37];
    const yTops = [0.66, 0.82, 0.9, 0.82, 0.66];
    const gap = 0.01;
    let x = 0.85;
    const centers = [];
    lens.forEach((L) => { centers.push(x - L / 2); x -= L + gap; });
    for (const s of [1, -1]) {
      const tag = s > 0 ? 'L' : 'R';
      const half = { side: s, pivots: [], plates: [] };
      // bản lề: ống + 3 ngàm
      const hz = s * 0.7, hy = 0.34;
      add({ name: `hinge${tag}.barrel`, module: 'shell', group: 'shell', geom: cylX(0.045, 0.045, 2.4, 16), m: m.chrome, parent: body, pos: [-1.55, hy, hz], spread: null });
      [0.55, -0.35, -1.25].forEach((kx, i) => add({ name: `hinge${tag}.knuckle${i + 1}`, module: 'shell', group: 'shell', geom: rbox(0.24, 0.13, 0.14, 0.03), m: m.steel, parent: body, pos: [kx, hy - 0.04, hz + s * 0.02] }));
      model.anchors[`hinge${tag}`] = grp(body, [-0.35, hy, hz], `anchor.hinge${tag}`);
      centers.forEach((cx, k) => {
        const pivot = grp(body, [cx, hy, hz], `pivot.${tag}${k + 1}`);
        const p = add({ name: `plate${tag}${k + 1}`, module: 'shell', group: 'shell', geom: plateGeometry(lens[k], yTops[k], s), m: m.armor, parent: pivot });
        half.pivots.push(pivot);
        half.plates.push(p);
        model.shell.plates.push(p);
      });
      model.shell.hinges.push(half);
    }
  }

  // ============================================================ LÕI PHẢN ỨNG + ROTOR 6 CÁNH
  {
    const m = mat('core');
    const core = grp(body, [-0.35, 0, 0], 'core');
    add({ name: 'core.base', module: 'core', geom: cylY(0.46, 0.5, 0.08, 36), m: m.dark, parent: core, pos: [0, 0.26, 0] });
    add({ name: 'core.cell', module: 'core', geom: cylY(0.2, 0.2, 0.3, 28), m: m.amber, parent: core, pos: [0, 0.42, 0], shadow: false });
    add({ name: 'core.glass', module: 'core', geom: cylY(0.32, 0.32, 0.4, 32), m: m.glass, parent: core, pos: [0, 0.44, 0], shadow: false });
    [0.3, 0.43, 0.56].forEach((y, i) => add({ name: `core.ring${i + 1}`, module: 'core', geom: torusY(0.335, 0.018), m: m.amber, parent: core, pos: [0, y, 0], shadow: false }));
    add({ name: 'core.cap', module: 'core', geom: cylY(0.34, 0.34, 0.05, 32), m: m.steel, parent: core, pos: [0, 0.62, 0] });
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      add({ name: `core.strut${i + 1}`, module: 'core', geom: rbox(0.045, 0.4, 0.045, 0.01), m: m.chrome, parent: core, pos: [Math.cos(a) * 0.37, 0.44, Math.sin(a) * 0.37] });
    }
    const rotor = grp(core, [0, 0.7, 0], 'rotor');
    add({ name: 'rotor.hub', module: 'core', geom: cylY(0.09, 0.11, 0.1, 20), m: m.chrome, parent: rotor });
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const arm = grp(rotor, [0, 0, 0], `rotor.arm${i + 1}`);
      arm.rotation.y = a;
      add({ name: `rotor.blade${i + 1}`, module: 'core', geom: rbox(0.26, 0.014, 0.1, 0.005), m: m.steel, parent: arm, pos: [0.22, 0, 0], rot: [0.42, 0, 0] });
    }
    add({ name: 'core.shroud', module: 'core', geom: torusY(0.36, 0.016), m: m.amber, parent: core, pos: [0, 0.7, 0], shadow: false });
    model.core.rotor = rotor;
    model.core.group = core;
    const light = new THREE.PointLight(0xff8a2a, 0, 4.5, 2);
    light.position.set(0, 0.6, 0);
    core.add(light);
    model.core.light = light;
    model.anchors.rotor = rotor;
  }

  // ============================================================ QUANG HỌC
  {
    const m = mat('optics');
    // 2 mắt chính — mỗi mắt 4 lớp xếp dọc trục quang học
    for (const s of [1, -1]) {
      const tag = s > 0 ? 'L' : 'R';
      const eye = grp(body, [1.0, 0.7, s * 0.2], `eye${tag}`);
      eye.rotation.z = 18 * D2R;
      add({ name: `eye${tag}.cap`, module: 'optics', group: 'optics', geom: cylX(0.17, 0.17, 0.07, 28), m: m.dark, parent: eye, pos: [-0.08, 0, 0], spread: [-0.5, 0, 0] });
      add({ name: `eye${tag}.housing`, module: 'optics', group: 'optics', geom: cylX(0.17, 0.15, 0.36, 28), m: m.armor, parent: eye, pos: [-0.02, 0, 0], spread: [-0.15, 0, 0] });
      add({ name: `eye${tag}.ring`, module: 'optics', group: 'optics', geom: torusX(0.158, 0.03), m: m.steel, parent: eye, pos: [0.36, 0, 0], spread: [0.28, 0, 0] });
      const lens = add({ name: `eye${tag}.lens`, module: 'optics', group: 'optics', geom: ball(0.15, 0.6, 1, 1), m: m.lens, parent: eye, pos: [0.37, 0, 0], spread: [0.65, 0, 0] });
      model.optics.eyes.push({ group: eye, lens });
      if (s > 0) model.anchors.lensMain = lens.mesh;
    }
    // 6 mắt phụ
    const smallAng = [48, 66, 84];
    const smallPos = [[1.28, 0.34], [1.15, 0.46], [1.0, 0.54]];
    for (const s of [1, -1]) {
      const tag = s > 0 ? 'L' : 'R';
      smallPos.forEach(([px, pz], i) => {
        const g = grp(body, [px, 0.58, s * pz], `eyeS${tag}${i + 1}`);
        g.rotation.y = -s * smallAng[i] * D2R;
        add({ name: `eyeS${tag}${i + 1}.socket`, module: 'optics', group: 'optics', geom: cylX(0.085, 0.07, 0.1, 18), m: m.dark, parent: g, pos: [0, 0, 0] });
        add({ name: `eyeS${tag}${i + 1}.lens`, module: 'optics', group: 'optics', geom: ball(0.062, 0.7, 1, 1), m: m.lens, parent: g, pos: [0.11, 0, 0], spread: [0.34, 0.05, 0] });
        model.optics.small.push(g);
      });
    }
    add({ name: 'sensorBar', module: 'optics', group: 'optics', geom: rbox(0.07, 0.07, 0.62, 0.02), m: m.lens, parent: body, pos: [1.44, 0.42, 0], spread: [0.6, 0, 0] });
  }

  // ============================================================ CÀNG (hai càng, 20 chi tiết mỗi càng)
  {
    const C = SPEC.claw;
    for (const s of [1, -1]) {
      const tag = s > 0 ? 'L' : 'R';
      const m = mat(`claw${tag}`);
      const n = (x) => `claw${tag}.${x}`;
      const mod = `claw${tag}`;
      const P = (o) => add({ module: mod, group: 'claws', ...o });
      const sh = grp(body, [1.18, 0.14, s * 0.6], `clawSh${tag}`);
      P({ name: n('mount'), geom: rbox(0.34, 0.3, 0.2, 0.06), m: m.dark, parent: body, pos: [1.12, 0.12, s * 0.58], spread: [0.05, 0, s * -0.2] });
      P({ name: n('shoulder'), geom: cylY(0.2, 0.2, 0.34, 28), m: m.steel, parent: sh });
      P({ name: n('shoulderCap'), geom: cylY(0.11, 0.11, 0.05, 20), m: m.chrome, parent: sh, pos: [0, 0.2, 0], spread: [0, 0.35, 0] });
      P({ name: n('upperArm'), geom: cylX(0.15, 0.12, C.U, 22), m: m.dark, parent: sh });
      P({ name: n('upperArmor'), geom: rbox(C.U * 0.62, 0.04, 0.22, 0.015), m: m.armor, parent: sh, pos: [C.U * 0.5, 0.15, 0], spread: [0, 0.3, 0] });
      P({ name: n('upperActuator'), geom: cylX(0.04, 0.04, C.U * 0.7, 12), m: m.chrome, parent: sh, pos: [C.U * 0.12, -0.04, s * 0.17], spread: [0, -0.1, s * 0.35] });
      const el = grp(sh, [C.U, 0, 0], `clawEl${tag}`);
      P({ name: n('elbow'), geom: cylY(0.17, 0.17, 0.32, 24), m: m.steel, parent: el });
      P({ name: n('elbowCap'), geom: cylY(0.1, 0.1, 0.05, 18), m: m.chrome, parent: el, pos: [0, 0.19, 0], spread: [0, 0.35, 0] });
      P({ name: n('foreArm'), geom: cylX(0.13, 0.11, C.F, 22), m: m.dark, parent: el });
      P({ name: n('foreArmor'), geom: rbox(C.F * 0.62, 0.04, 0.2, 0.015), m: m.armor, parent: el, pos: [C.F * 0.5, 0.13, 0], spread: [0, 0.45, 0] });
      P({ name: n('foreActuator'), geom: cylX(0.035, 0.035, C.F * 0.7, 12), m: m.chrome, parent: el, pos: [C.F * 0.12, -0.04, s * 0.15], spread: [0, -0.1, s * 0.35] });
      const wr = grp(el, [C.F, 0, 0], `clawWr${tag}`);
      P({ name: n('wrist'), geom: cylY(0.15, 0.15, 0.3, 22), m: m.steel, parent: wr });
      P({ name: n('wristCap'), geom: cylY(0.09, 0.09, 0.05, 18), m: m.chrome, parent: wr, pos: [0, 0.18, 0], spread: [0, 0.35, 0] });
      P({ name: n('palm'), geom: rbox(C.palm, 0.32, 0.56, 0.08), m: m.dark, parent: wr, pos: [C.palm * 0.5, 0, 0] });
      P({ name: n('palmArmor'), geom: rbox(C.palm * 0.8, 0.045, 0.46, 0.02), m: m.armor, parent: wr, pos: [C.palm * 0.5, 0.18, 0], spread: [0, 0.5, 0] });
      // ngón cố định (phía trong) cong ra ngoài, ngón động (phía ngoài) cong vào trong
      const fixedG = grp(wr, [C.palm, 0, -s * 0.17], `clawFixed${tag}`);
      P({ name: n('fixedFinger'), geom: fingerGeometry(C.finger, 0.3, 0.22, s), m: m.armor, parent: fixedG, spread: [0.12, 0, -s * 0.14] });
      P({ name: n('fixedTip'), geom: cylX(0.05, 0.0, 0.2, 12), m: m.chrome, parent: fixedG, pos: [C.finger - 0.02, 0, -s * 0.22 * -1 * 1], rot: [0, -s * 0.3, 0], spread: [0.22, 0, -s * 0.14] });
      const mov = grp(wr, [C.palm, 0, s * 0.17], `clawMov${tag}`);
      P({ name: n('pivotPin'), geom: cylY(0.07, 0.07, 0.3, 14), m: m.chrome, parent: wr, pos: [C.palm, 0, s * 0.17], spread: [0.1, 0.5, 0] });
      P({ name: n('movFinger'), geom: fingerGeometry(C.finger, 0.3, 0.22, -s), m: m.armor, parent: mov, spread: [0.12, 0, s * 0.14] });
      P({ name: n('movTip'), geom: cylX(0.05, 0.0, 0.2, 12), m: m.chrome, parent: mov, pos: [C.finger - 0.02, 0, s * 0.22 * -1 * 1], rot: [0, s * 0.3, 0], spread: [0.22, 0, s * 0.14] });
      // tâm ngón: vị trí đầu ngón theo đường cong
      model.claws.push({ side: s, sh, el, wr, fixed: fixedG, mov });
      model.anchors[`clawPivot${tag}`] = mov;
    }
  }

  // ============================================================ ĐUÔI: 6 đốt + ngòi chích
  {
    const T = SPEC.tail;
    const m = mat('tail');
    const baseG = grp(body, [T.base[0], T.base[1], 0], 'tailBase');
    add({ name: 'tail.mount', module: 'tail', group: 'tail', geom: cylZ(0.3, 0.3, 0.7, 28), m: m.steel, parent: body, pos: [T.base[0], T.base[1], 0], spread: [-0.1, 0, 0] });
    add({ name: 'tail.bracket', module: 'tail', group: 'tail', geom: rbox(0.5, 0.5, 0.8, 0.08), m: m.dark, parent: body, pos: [T.base[0] + 0.05, T.base[1] - 0.3, 0], spread: [-0.1, -0.3, 0] });
    let parent = baseG;
    T.L.forEach((L, k) => {
      const R = T.R[k];
      const seg = k === 0 ? baseG : grp(parent, [T.L[k - 1], 0, 0], `tailSeg${k + 1}`);
      seg.name = `tailSeg${k + 1}`;
      const P = (o) => add({ module: 'tail', group: 'tail', parent: seg, m: m.dark, ...o });
      const n = (x) => `tail${k + 1}.${x}`;
      P({ name: n('joint'), geom: ball(R * 0.95), m: m.steel, pos: [0, 0, 0], spread: [-0.2, 0, 0] });
      P({ name: n('tube'), geom: barrelGeometry(R, L), m: m.dark });
      P({ name: n('dorsal'), geom: rbox(L * 0.68, 0.045, R * 1.2, 0.018), m: m.armor, pos: [L * 0.5, R * 1.08, 0], spread: [0, 0.4, 0] });
      P({ name: n('ventral'), geom: rbox(L * 0.55, 0.045, R * 1.0, 0.018), m: m.armor, pos: [L * 0.5, -R * 1.08, 0], spread: [0, -0.4, 0] });
      P({ name: n('collar'), geom: cylX(R * 1.1, R * 1.1, 0.09, 24), m: m.steel, pos: [L - 0.1, 0, 0], spread: [0.22, 0, 0] });
      model.tail.segs.push(seg);
      model.anchors[`tail${k + 1}`] = seg;
      parent = seg;
    });
    // ngòi chích
    const last = model.tail.segs[5];
    const st = grp(last, [T.L[5], 0, 0], 'stinger');
    const S = (o) => add({ module: 'tail', group: 'tail', parent: st, m: m.dark, ...o });
    S({ name: 'stinger.collar', geom: cylX(0.2, 0.2, 0.06, 22), m: m.steel, pos: [0, 0, 0], spread: [-0.1, 0, 0] });
    S({ name: 'stinger.bulb', geom: stingerBulb(), m: m.armor, pos: [0.03, 0, 0], spread: [0.1, 0.25, 0] });
    S({ name: 'stinger.gland', geom: ball(0.1, 1.3, 0.9, 0.9), m: m.amber, pos: [0.22, -0.14, 0], spread: [0.1, -0.3, 0], shadow: false });
    S({ name: 'stinger.nozzle', geom: cylX(0.075, 0.06, 0.12, 14), m: m.chrome, pos: [0.45, 0, 0], spread: [0.3, 0, 0] });
    S({ name: 'stinger.needle', geom: cylX(0.065, 0.0, 0.46, 14), m: m.chrome, pos: [0.55, 0, 0], spread: [0.55, 0, 0] });
    model.tail.stinger = st;
    model.tail.base = baseG;
    const tip = grp(st, [T.stingerLen + 0.01, 0, 0], 'stingerTip');
    model.anchors.stingerTip = tip;
    model.anchors.stinger = st;
  }

  // ============================================================ 8 CHÂN × 3 KHỚP × 16 chi tiết
  {
    const S = SPEC.leg;
    for (const def of LEG_DEF) {
      const mod = `leg${def.name}`;
      const m = mat(mod);
      const ds = def.side;
      const group = def.name === 'L3' ? 'legL3' : null;
      const P = (o) => add({ module: mod, group, ...o });
      const n = (x) => `${def.name}.${x}`;
      P({ name: n('mount'), geom: rbox(0.52, 0.34, 0.16, 0.05), m: m.dark, parent: body, pos: [def.mountX, def.mountY, ds * 0.74], spread: [0, 0, ds * -0.3] });
      const hip = grp(body, [def.mountX, def.mountY, def.mountZ], `hip${def.name}`);
      // khớp 1: hông xoay quanh trục đứng
      P({ name: n('hip'), geom: cylY(0.19, 0.19, 0.36, 28), m: m.steel, parent: hip, spread: [0, -0.1, 0] });
      P({ name: n('hipCap'), geom: cylY(0.11, 0.11, 0.05, 18), m: m.chrome, parent: hip, pos: [0, 0.21, 0], spread: [0, 0.45, 0] });
      P({ name: n('coxa'), geom: rbox(S.c + 0.12, 0.2, 0.22, 0.05), m: m.dark, parent: hip, pos: [S.c / 2, 0, 0], spread: [0, 0.2, 0] });
      // khớp 2: đùi nâng/hạ
      const fe = grp(hip, [S.c, 0, 0], `femur${def.name}`);
      P({ name: n('femurJoint'), geom: cylZ(0.15, 0.15, 0.3, 26), m: m.steel, parent: fe, spread: [0, 0, ds * 0.15] });
      P({ name: n('femurCap'), geom: cylZ(0.1, 0.1, 0.05, 18), m: m.chrome, parent: fe, pos: [0, 0, ds * 0.17], spread: [0, 0, ds * 0.5] });
      P({ name: n('femur'), geom: rbox(S.f, 0.24, 0.26, 0.07), m: m.dark, parent: fe, pos: [S.f / 2, 0, 0] });
      P({ name: n('femurPlate'), geom: rbox(S.f * 0.7, 0.04, 0.16, 0.015), m: m.armor, parent: fe, pos: [S.f * 0.5, 0.15, 0], spread: [0, 0.45, 0] });
      P({ name: n('femurRod'), geom: cylX(0.04, 0.04, S.f * 0.7, 12), m: m.chrome, parent: fe, pos: [S.f * 0.15, -0.02, ds * 0.14], spread: [0, -0.1, ds * 0.4] });
      // khớp 3: gối
      const kn = grp(fe, [S.f, 0, 0], `knee${def.name}`);
      P({ name: n('kneeJoint'), geom: cylZ(0.14, 0.14, 0.3, 26), m: m.steel, parent: kn, spread: [0, 0, ds * 0.15] });
      P({ name: n('kneeCap'), geom: cylZ(0.09, 0.09, 0.05, 18), m: m.chrome, parent: kn, pos: [0, 0, ds * 0.16], spread: [0, 0, ds * 0.5] });
      P({ name: n('tibia'), geom: cylX(0.14, 0.055, S.t, 14), m: m.dark, parent: kn });
      P({ name: n('tibiaPlate'), geom: rbox(S.t * 0.45, 0.035, 0.1, 0.012), m: m.armor, parent: kn, pos: [S.t * 0.3, 0.12, 0], spread: [0, 0.45, 0] });
      P({ name: n('tibiaRod'), geom: cylX(0.028, 0.028, S.t * 0.6, 10), m: m.chrome, parent: kn, pos: [S.t * 0.05, -0.02, ds * 0.1], spread: [0, -0.1, ds * 0.4] });
      // bàn chân luôn thẳng đứng (khớp cổ chân thụ động) — nhóm xoay ngược, tính ở applyState
      const foot = grp(kn, [S.t, 0, 0], `foot${def.name}`);
      P({ name: n('foot'), geom: cylX(0.065, 0.025, 0.24, 12), m: m.dark, parent: foot, spread: [0.12, 0, 0] });
      P({ name: n('pad'), geom: ball(0.075, 1, 1, 1), m: m.rubber, parent: foot, pos: [0.26, 0, 0], spread: [0.3, 0, 0] });
      model.legs.push({ def, hip, femur: fe, knee: kn, foot });
      model.joints.push(hip, fe, kn);
      if (def.name === 'L3') {
        model.anchors.legJ1 = hip; model.anchors.legJ2 = fe; model.anchors.legJ3 = kn; model.anchors.legFoot = foot;
      }
    }
  }

  // ---------------------------------------------------------------- thống kê
  const byMod = {};
  model.parts.forEach((p) => { const k = p.module.replace(/^(leg|claw)[LR]?\d?$/, '$1'); byMod[k] = (byMod[k] || 0) + 1; });
  model.counts = {
    parts: model.parts.length,
    legs: model.legs.length,
    jointsPerLeg: 3,
    tailSegments: model.tail.segs.length,
    stinger: model.tail.stinger ? 1 : 0,
    plates: model.shell.plates.length,
    hinges: model.shell.hinges.length,
    rotorBlades: model.parts.filter((p) => p.name.startsWith('rotor.blade')).length,
    byModule: byMod,
  };
  return model;
}

// ---------------------------------------------------------------- áp dụng trạng thái (puppet)
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();

export function applyPose(model, st) {
  const { root, body } = model;
  // --- thân
  root.position.set(st.xl, 0, 0);
  body.position.set(st.body.dx, st.body.y, 0);
  body.rotation.set(st.body.roll, 0, st.body.pitch);

  // --- chân: 3 khớp mỗi chân
  model.legs.forEach((leg, i) => {
    const a = st.legs[i];
    leg.hip.rotation.set(0, a.yaw, 0);
    leg.femur.rotation.set(0, 0, a.alpha);
    leg.knee.rotation.set(0, 0, a.kappa);
    leg.foot.rotation.set(0, 0, -Math.PI / 2 - (a.alpha + a.kappa));
  });

  // --- càng
  model.claws.forEach((c, i) => {
    const a = st.claws[i];
    c.sh.rotation.set(0, -c.side * a.t1 * D2R, 0);
    c.el.rotation.set(0, c.side * a.t2 * D2R, 0);
    c.wr.rotation.set(0, c.side * a.t3 * D2R, 0);
    c.mov.rotation.set(0, -c.side * a.open * D2R, 0);
  });

  // --- đuôi
  const tl = st.tail;
  model.tail.segs.forEach((seg, k) => {
    seg.rotation.set(0, k === 0 ? tl.yaw * D2R : 0, (k === 0 ? tl.a0 : -tl.dl[k - 1]) * D2R);
  });
  model.tail.stinger.rotation.set(0, 0, -tl.sb * D2R);

  // --- mai: 2 nửa, mỗi nửa 5 tấm xoay riêng quanh bản lề (mở lệch nhịp từ trước ra sau)
  model.shell.hinges.forEach((h) => {
    h.pivots.forEach((pv, k) => { pv.rotation.set(h.side * st.plateOpen[k] * D2R, 0, 0); });
  });

  // --- rotor, đèn lõi
  model.core.rotor.rotation.y = st.rotor.angle;
  model.core.light.intensity = st.core.light;

  // --- mắt quét
  model.optics.eyes.forEach((e, i) => { e.group.rotation.y = st.optics.pan * (i === 0 ? 1 : 0.7); });

  // --- làm sáng mô-đun đang được chọn trên console
  const hl = st.highlight;
  for (const key of Object.keys(model.mats)) {
    const set = model.mats[key];
    const k = hl[key] || 0;
    set.armor.emissiveIntensity = 0.55 * k;
    set.dark.emissiveIntensity = 0.03 * k;
    set.steel.emissiveIntensity = 0.12 * k;
  }
  const oMat = model.mats.optics;
  oMat.lens.emissiveIntensity = st.optics.glow;
  const cMat = model.mats.core;
  cMat.amber.emissiveIntensity = st.core.glow;

  // --- cập nhật ma trận để lấy phép quay của cha, rồi áp dụng bung/khai triển từng chi tiết
  root.updateMatrixWorld(true);
  applyExplode(model, st);
  root.updateMatrixWorld(true);
}

// vị trí chi tiết = vị trí gốc + khai triển cục bộ theo mô-đun + bung xõa theo hướng tâm (hệ thân)
const parentRel = new Map();
function applyExplode(model, st) {
  const { body } = model;
  _qb.copy(body.getWorldQuaternion(_q)).invert();
  parentRel.clear();
  let assembled = 0;
  const open = st.open;
  for (const p of model.parts) {
    const e = st.explodeOf(p);
    const mesh = p.mesh;
    mesh.position.copy(p.homeP);
    mesh.quaternion.copy(p.homeQ);
    if (p.spread && p.group) {
      const o = open[p.group] || 0;
      if (o > 0) mesh.position.addScaledVector(p.spread, o);
    }
    if (e > 1e-5) {
      let qrel = parentRel.get(p.parent);
      if (!qrel) {
        qrel = new THREE.Quaternion();
        p.parent.getWorldQuaternion(qrel);
        qrel.premultiply(_qb); // phép quay của cha so với thân
        qrel.invert();
        parentRel.set(p.parent, qrel);
      }
      _v.copy(p.dirB).multiplyScalar(p.dist * e).applyQuaternion(qrel);
      mesh.position.add(_v);
      _q.setFromAxisAngle(p.tumbleAxis, p.tumbleAng * e);
      mesh.quaternion.multiply(_q);
    } else {
      assembled++;
    }
  }
  st.runtime.assembled = assembled;
}

// Hướng bung xõa tính 1 lần từ tư thế đứng (hệ thân): toả ra từ tâm, hơi hướng lên.
export function prepareExplode(model, st0) {
  applyPose(model, st0);
  const body = model.body;
  const inv = body.matrixWorld.clone().invert();
  const center = new THREE.Vector3(0, 0.45, 0);
  const modOrder = { core: 0.0, chassis: 0.1, leg: 0.22, optics: 0.5, claw: 0.58, tail: 0.68, shell: 0.84 };
  let maxR = 0;
  const rel = model.parts.map((p) => {
    const w = p.mesh.getWorldPosition(new THREE.Vector3());
    const b = w.applyMatrix4(inv);
    maxR = Math.max(maxR, b.distanceTo(center));
    return b;
  });
  model.parts.forEach((p, i) => {
    const b = rel[i];
    const r = b.clone().sub(center);
    const dir = new THREE.Vector3(r.x, r.y * 0.35 + 0.4, r.z);
    dir.x += (rnd(i * 5 + 1) - 0.5) * 0.5;
    dir.z += (rnd(i * 5 + 2) - 0.5) * 0.5;
    dir.normalize();
    p.dirB.copy(dir);
    const big = ['hull', 'belly', 'deck', 'headCap', 'rearCap'].includes(p.name);
    const base = p.module === 'core' ? 1.6 : p.module === 'chassis' ? 1.7 : p.module === 'shell' ? 2.4 : 1.7;
    p.dist = big ? 1.1 + 0.7 * rnd(i * 5 + 3) : base + 1.8 * rnd(i * 5 + 3) + 0.5 * r.length();
    p.delay = 0.32 * clamp(r.length() / maxR);
    const mk = p.module.replace(/^(leg|claw)[LR]?\d?$/, '$1');
    p.order = clamp((modOrder[mk] ?? 0.5) + 0.14 * rnd(i * 5 + 4));
    p.tumbleAxis.set(rnd(i * 5 + 5) - 0.5, rnd(i * 7 + 5) - 0.5, rnd(i * 11 + 5) - 0.5).normalize();
    p.tumbleAng = (rnd(i * 13 + 5) - 0.5) * 2 * (big ? 0.5 : 2.6);
  });
}

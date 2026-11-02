// Thế giới three.js: sàn, đèn, bàn xoay, bệ mục tiêu, tia lửa. update(st) đặt mọi thứ theo trạng thái khung hình.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SPEC } from './spec.js';
import { buildScorpion, applyPose, prepareExplode } from './scorpion.js';
import { frameState, K } from './timeline.js';
import { rnd, TAU, clamp } from './util.js';

const hasDOM = typeof document !== 'undefined';

function canvasTex(w, h, draw, opts = {}) {
  if (!hasDOM) return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  return t;
}

// bàn xoay: vạch chia độ mỗi 5°, số mỗi 30°
function ringTexture() {
  return canvasTex(2048, 2048, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    g.rotate(Math.PI); // nhãn 0° nằm ở phía gần camera, tăng dần theo chiều kim đồng hồ nhìn từ trên
    const R = w / 2;
    g.fillStyle = 'rgba(16,20,26,0.96)';
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,166,41,0.9)';
    g.lineWidth = 6;
    g.beginPath(); g.arc(0, 0, R * 0.985, 0, TAU); g.stroke();
    g.beginPath(); g.arc(0, 0, R * 0.78, 0, TAU); g.stroke();
    for (let a = 0; a < 360; a += 5) {
      const major = a % 30 === 0, mid = a % 10 === 0;
      const r0 = R * (major ? 0.82 : mid ? 0.88 : 0.92);
      const r1 = R * 0.975;
      g.strokeStyle = major ? 'rgba(255,200,120,1)' : 'rgba(255,166,41,0.7)';
      g.lineWidth = major ? 9 : 4;
      g.beginPath();
      g.moveTo(Math.sin((a * Math.PI) / 180) * r0, -Math.cos((a * Math.PI) / 180) * r0);
      g.lineTo(Math.sin((a * Math.PI) / 180) * r1, -Math.cos((a * Math.PI) / 180) * r1);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,200,120,0.95)';
    g.font = '700 74px "JetBrains Mono", monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let a = 0; a < 360; a += 30) {
      const r = R * 0.7;
      g.save();
      g.translate(Math.sin((a * Math.PI) / 180) * r, -Math.cos((a * Math.PI) / 180) * r);
      g.rotate((a * Math.PI) / 180 + Math.PI);
      g.fillText(String(a), 0, 0);
      g.restore();
    }
    g.strokeStyle = 'rgba(255,166,41,0.35)';
    g.lineWidth = 3;
    for (let r = 0.2; r < 0.7; r += 0.15) { g.beginPath(); g.arc(0, 0, R * r, 0, TAU); g.stroke(); }
    g.beginPath(); g.moveTo(-R * 0.7, 0); g.lineTo(R * 0.7, 0); g.moveTo(0, -R * 0.7); g.lineTo(0, R * 0.7); g.stroke();
  });
}

function glowTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}

export const IMPACT_POINT = [SPEC.strikeTarget[0], SPEC.strikeTarget[1], 0];
const N_SPARK = 70;

export function createWorld({ renderer = null } = {}) {
  const scene = new THREE.Scene();
  scene.background = hasDOM
    ? canvasTex(4, 512, (g, w, h) => {
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, '#141b26'); grd.addColorStop(0.5, '#0c1118'); grd.addColorStop(1, '#0a0d12');
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
      })
    : new THREE.Color(0x0c1118);
  scene.fog = new THREE.Fog(0x0b1017, 20, 74);

  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 200);

  // --- ánh sáng
  const key = new THREE.DirectionalLight(0xfff0dc, 3.0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0x6ea8ff, 0.8);
  scene.add(fill, fill.target);
  const rim = new THREE.DirectionalLight(0xff9a3c, 1.1);
  scene.add(rim, rim.target);

  if (renderer) {
    // phản xạ môi trường từ một phòng studio dựng bằng code (không dùng ảnh HDR)
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.5;
    pm.dispose();
  }

  // --- sàn
  const gridMap = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#0e1319'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1b2531'; g.lineWidth = 2;
    for (let i = 0; i <= 5; i++) { const p = (i * w) / 5; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
    g.strokeStyle = '#2a3b4d'; g.lineWidth = 5;
    g.strokeRect(0, 0, w, h);
  }, { repeat: true });
  const gridEmis = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#0f4a56'; g.lineWidth = 2;
    for (let i = 0; i <= 5; i++) { const p = (i * w) / 5; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
    g.strokeStyle = '#1b8fa6'; g.lineWidth = 5;
    g.strokeRect(0, 0, w, h);
  }, { repeat: true });
  [gridMap, gridEmis].forEach((t) => t && t.repeat.set(48, 48));
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: gridMap, emissive: 0xffffff, emissiveMap: gridEmis, emissiveIntensity: 0.5, roughness: 0.85, metalness: 0.05 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // --- bàn xoay (quay cùng con robot)
  const spin = new THREE.Group();
  spin.name = 'turntableSpin';
  scene.add(spin);
  const discGroup = new THREE.Group();
  spin.add(discGroup);
  const discMat = new THREE.MeshStandardMaterial({ color: 0x1a2028, metalness: 0.8, roughness: 0.4 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.78, 0.07, 96), discMat);
  disc.position.y = 0.035; disc.receiveShadow = true; disc.castShadow = false;
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(3.66, 96),
    new THREE.MeshStandardMaterial({ map: ringTexture(), transparent: true, metalness: 0.5, roughness: 0.5, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 }),
  );
  face.rotation.x = -Math.PI / 2; face.position.y = 0.074; face.receiveShadow = true;
  const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(3.74, 0.035, 8, 120), new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xff8a1f, emissiveIntensity: 1.6 }));
  rimMesh.rotation.x = Math.PI / 2; rimMesh.position.y = 0.07;
  discGroup.add(disc, face, rimMesh);
  // con trỏ cố định của bàn xoay (không quay)
  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 3), new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xff8a1f, emissiveIntensity: 2 }));
  pointer.position.set(0, 0.2, 4.15);
  pointer.rotation.x = -Math.PI / 2; // chĩa vào tâm bàn xoay
  scene.add(pointer);

  // --- bệ mục tiêu để chích
  const tgt = new THREE.Group();
  tgt.position.set(IMPACT_POINT[0], 0, 0);
  const tgtMat = new THREE.MeshStandardMaterial({ color: 0x20262e, metalness: 0.8, roughness: 0.4, emissive: 0xff5a30, emissiveIntensity: 0 });
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, IMPACT_POINT[1] - 0.1, 28), tgtMat);
  ped.position.y = (IMPACT_POINT[1] - 0.1) / 2;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.1, 40), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, metalness: 0.9, roughness: 0.3, emissive: 0xff5a30, emissiveIntensity: 0 }));
  plate.position.y = IMPACT_POINT[1] - 0.05;
  const plateRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.018, 8, 48), new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xff8a1f, emissiveIntensity: 1.8 }));
  plateRing.rotation.x = Math.PI / 2; plateRing.position.y = IMPACT_POINT[1] + 0.008;
  ped.castShadow = plate.castShadow = true;
  ped.receiveShadow = plate.receiveShadow = true;
  tgt.add(ped, plate, plateRing);
  scene.add(tgt);

  // --- hiệu ứng: tia lửa + chớp sáng
  const glowTex = glowTexture();
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_SPARK * 2 * 3), 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N_SPARK * 2 * 3), 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
    size: 0.09, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, sizeAttenuation: true, map: glowTex,
  }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const flash = glowTex
    ? new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa050, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
    : new THREE.Object3D();
  flash.position.set(...IMPACT_POINT);
  scene.add(flash);

  // --- con robot
  const model = buildScorpion();
  model.root.traverse((o) => { if (o.isMesh) o.frustumCulled = true; });
  spin.add(model.root);
  // quầng sáng: mắt chính + lõi phản ứng
  const halos = [];
  if (glowTex) {
    const mk = (color) => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    model.optics.eyes.forEach((e) => { const s = mk(0x35e6ff); s.scale.setScalar(0.6); e.lens.mesh.add(s); halos.push({ s, kind: 'eye' }); });
    const coreHalo = mk(0xff8a2a);
    coreHalo.scale.setScalar(2.4);
    coreHalo.position.set(0, 0.45, 0);
    model.core.group.add(coreHalo);
    halos.push({ s: coreHalo, kind: 'core' });
  }

  // hướng bung xõa tính 1 lần từ tư thế đứng lúc 15.9 s
  prepareExplode(model, frameState(15.9));

  // ---- tia lửa: vị trí là hàm thuần tuý của (t - thời điểm chích)
  function updateSparks(t) {
    const pos = sparkGeo.attributes.position.array;
    const col = sparkGeo.attributes.color.array;
    let n = 0;
    K.impacts.forEach((ti, j) => {
      const s = t - ti;
      for (let i = 0; i < N_SPARK; i++) {
        const seed = j * 1000 + i * 7;
        const life = 0.35 + 0.55 * rnd(seed + 1);
        const idx = (j * N_SPARK + i) * 3;
        if (s < 0 || s > life) { col[idx] = col[idx + 1] = col[idx + 2] = 0; pos[idx] = pos[idx + 1] = pos[idx + 2] = 0; continue; }
        const az = rnd(seed + 2) * TAU;
        const sp = 1.5 + 5 * rnd(seed + 3) * (K.peaks[j] / 218);
        const up = 0.4 + 2.8 * rnd(seed + 4);
        const x = IMPACT_POINT[0] + Math.cos(az) * sp * s * 0.7 + 0.0;
        const z = IMPACT_POINT[2] + Math.sin(az) * sp * s * 0.7;
        const y = Math.max(0.03, IMPACT_POINT[1] + 0.05 + up * s - 4.6 * s * s);
        pos[idx] = x; pos[idx + 1] = y; pos[idx + 2] = z;
        const f = Math.pow(1 - s / life, 1.4);
        col[idx] = 1.0 * f; col[idx + 1] = (0.55 + 0.25 * rnd(seed + 5)) * f; col[idx + 2] = 0.18 * f;
        n++;
      }
    });
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  }

  const _v = new THREE.Vector3();
  function update(st) {
    // bàn xoay
    spin.rotation.y = st.turntable.psi;
    const a = st.turntable.appear;
    discGroup.visible = a > 0.002;
    discGroup.scale.set(Math.max(a, 0.001), 1, Math.max(a, 0.001));
    pointer.visible = discGroup.visible;
    pointer.material.emissiveIntensity = 1.2 + 1.8 * st.turntable.active;

    // robot
    applyPose(model, st);

    // bệ mục tiêu: nhô lên từ mặt đất, loé khi bị chích
    const tg = st.target;
    tgt.visible = tg > 0.002;
    tgt.position.y = -(1 - tg) * (IMPACT_POINT[1] + 0.4);
    const hit = clamp(st.sting.F / 218);
    const fl = (() => { let f = 0; K.impacts.forEach((ti) => { const s = st.t - ti; if (s >= 0 && s < 0.5) f = Math.max(f, Math.exp(-s / 0.09)); }); return f; })();
    plate.material.emissiveIntensity = 0.1 + 3.4 * fl;
    tgtMat.emissiveIntensity = 0.1 * fl;
    if (flash.material) {
      flash.material.opacity = Math.min(1, fl * 1.1);
      flash.scale.setScalar(0.5 + 3.2 * fl);
      flash.visible = fl > 0.01;
    }
    updateSparks(st.t);

    // quầng sáng
    halos.forEach((h) => {
      h.s.material.opacity = h.kind === 'eye' ? clamp(0.18 + 0.18 * st.optics.glow) : clamp(0.1 + 0.8 * st.open.shell + 0.4 * st.turntable.active);
    });

    // camera
    camera.fov = st.camera.fov;
    camera.position.set(...st.camera.pos);
    camera.lookAt(...st.camera.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // đèn bám theo robot (bóng đổ luôn nằm trong khung)
    const bw = st.bodyWorld;
    key.target.position.set(bw[0], 0, bw[2]);
    key.position.set(bw[0] + 5.5, 9.5, bw[2] + 6.5);
    fill.target.position.set(bw[0], 1, bw[2]);
    fill.position.set(bw[0] - 7, 3.5, bw[2] + 4);
    rim.target.position.set(bw[0], 1.5, bw[2]);
    rim.position.set(bw[0] - 3.5, 4.5, bw[2] - 8);
    key.target.updateMatrixWorld();
  }

  // chiếu vị trí một neo 3D lên toạ độ màn hình tham chiếu (0..1)
  function screenOf(obj) {
    obj.updateWorldMatrix(true, false);
    _v.setFromMatrixPosition(obj.matrixWorld).project(camera);
    return [(_v.x + 1) / 2, (1 - _v.y) / 2, _v.z];
  }

  return { scene, camera, model, update, screenOf, floor, key, fill, rim, spin };
}

import { LANE_EDGE, aimAt, ballX, pins, rollProgress } from "./rules.js";

const BALL_Z = 2.65;
const PIN_Z = -10;
const BALL_RADIUS = 0.245;
const LANE_LENGTH = BALL_Z - PIN_Z;
const MINT = 0x89f4d3;

export function createBowlingScene(stage) {
  const { THREE, scene, camera } = stage;
  const finish = (color, roughness = 0.52) => new THREE.MeshStandardMaterial({ color, roughness });
  const ink = (color) => new THREE.MeshBasicMaterial({ color });
  function mesh(parent, geometry, material, x, y, z) {
    const item = new THREE.Mesh(geometry, material);
    item.position.set(x, y, z);
    parent.add(item);
    return item;
  }
  const box = (w, h, d, x, y, z, material) =>
    mesh(scene, new THREE.BoxGeometry(w, h, d), material, x, y, z);

  scene.fog = new THREE.Fog(0x102b34, 17, 34);
  const key = new THREE.DirectionalLight(0xffedce, 2.05);
  key.position.set(-4, 10, 6);
  const rim = new THREE.DirectionalLight(0x87ffdc, 1.05);
  rim.position.set(3, 2, -11);
  scene.add(key, rim, new THREE.HemisphereLight(0xd5f5ff, 0x684a39, 0.85));

  const dark = finish(0x142e36);
  const panel = finish(0x22515a);
  const bronze = finish(0xb67945);
  const maple = [0xe1a564, 0xf0ba7d, 0xd49a60, 0xe9b477, 0xdca165].map((color) => finish(color));
  box(25, 0.3, 38, 0, -0.52, -10, dark);
  box(8, 3.9, 0.45, 0, 1.45, -12.5, panel);
  box(5.1, 1.2, 0.25, 0, 1.56, -12.2, dark);
  box(5.1, 0.045, 0.26, 0, 2.16, -12.18, ink(MINT));
  box(5.1, 0.03, 0.26, 0, 0.94, -12.18, ink(0xe18c61));
  box(3.02, 0.18, 1, 0, -0.11, -11.92, dark);

  // Stagger narrow maple boards across the approach and pin deck.
  const w = LANE_EDGE / 5;
  for (let i = 0; i < 10; i += 1) {
    const x = (i - 4.5) * w;
    const seam = 1.3 + (i % 4) * 0.77;
    const length = 15.9;
    box(w - 0.006, 0.1, seam, x, -0.05, 4.4 - seam / 2, maple[i % maple.length]);
    box(w - 0.006, 0.1, length - seam, x, -0.05, (4.4 - seam - 11.5) / 2, maple[(i * 3 + 2) % maple.length]);
  }
  box(2 * LANE_EDGE, 0.003, 0.035, 0, 0.002, 1.96, bronze);

  const marker = finish(0x87603c);
  const chevron = new THREE.Shape();
  chevron.moveTo(-0.043, -0.055);
  chevron.lineTo(0.043, -0.055);
  chevron.lineTo(0, 0.11);
  const arrowGeo = new THREE.ShapeGeometry(chevron);
  for (let i = -3; i <= 3; i += 1) {
    mesh(scene, arrowGeo, marker, i * 0.26, 0.004, -0.55 + Math.abs(i) * 0.20).rotation.x = -Math.PI / 2;
  }
  for (const sign of [-1, 1]) {
    box(0.42, 0.16, 16.1, sign * 1.56, -0.2, -3.62, dark);
    box(0.12, 0.24, 16.1, sign * 1.82, -0.07, -3.62, panel);
    box(0.027, 0.015, 16.1, sign * 1.82, 0.058, -3.62, ink(0x4bbba5));
    box(2.6, 0.18, 16.1, sign * 3.18, -0.19, -3.62, finish(0x1f3a43));
    for (let z = -11; z < 3; z += 2.5) {
      box(0.065, 0.025, 0.42, sign * 2.03, -0.087, z, ink(0x549c8e));
    }
  }

  const glaze = finish(0xfff2da, 0.28);
  const stripe = finish(0xf2564d, 0.36);
  const pinBody = new THREE.LatheGeometry([
    [0, 0], [0.093, 0], [0.127, 0.075], [0.15, 0.17], [0.141, 0.25],
    [0.106, 0.34], [0.07, 0.43], [0.068, 0.50], [0.087, 0.57],
    [0.086, 0.64], [0.061, 0.69], [0, 0.716],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 16);
  const lowerStripe = new THREE.CylinderGeometry(0.072, 0.077, 0.043, 16, 1, true);
  const upperStripe = new THREE.CylinderGeometry(0.077, 0.070, 0.044, 16, 1, true);

  const shadow = new THREE.CircleGeometry(1, 24);
  const shade = new THREE.MeshBasicMaterial({ color: 0x533126, transparent: true, opacity: 0.23, depthWrite: false });
  function spot(x, z, size) {
    const item = mesh(scene, shadow, shade, x, 0.008, z);
    item.rotation.x = -Math.PI / 2;
    item.scale.set(size, size * 0.8, 1);
    return item;
  }
  const rack = pins.map(({ x, back }) => {
    const base = new THREE.Group();
    const item = new THREE.Group();
    base.add(item);
    scene.add(base);
    mesh(item, pinBody, glaze, 0, 0, 0);
    mesh(item, lowerStripe, stripe, 0, 0.435, 0);
    mesh(item, upperStripe, stripe, 0, 0.507, 0);
    return { base, item, shadow: spot(x, PIN_Z - back, 0.17) };
  });

  const ball = new THREE.Group();
  const coral = finish(0xd44356, 0.24);
  const hole = ink(0x542533);
  const groove = finish(0xfd8b74, 0.3);
  scene.add(ball);
  mesh(ball, new THREE.SphereGeometry(BALL_RADIUS, 32, 24), coral, 0, 0, 0);
  mesh(ball, new THREE.TorusGeometry(BALL_RADIUS * 0.996, 0.003, 8, 64), groove, 0, 0, 0).rotation.y = 0.65;
  for (const [x, y, r] of [[-0.072, 0.089, 0.03], [0.074, 0.085, 0.03], [0.006, -0.050, 0.038]]) {
    const dot = mesh(ball, new THREE.CircleGeometry(r, 16), hole, x, y, Math.sqrt(BALL_RADIUS ** 2 - x * x - y * y) + 0.001);
    dot.lookAt(dot.position.clone().multiplyScalar(3));
  }
  const ballShadow = spot(0, BALL_Z, 0.265);

  const guide = new THREE.Group();
  scene.add(guide);
  const aimInk = ink(0x1b554d);
  const dashGeo = new THREE.PlaneGeometry(0.045, 0.27);
  for (let i = 0; i < 18; i += 1) {
    mesh(guide, dashGeo, aimInk, 0, 0.01, -0.48 - i * 0.64).rotation.x = -Math.PI / 2;
  }
  const target = mesh(scene, new THREE.RingGeometry(0.135, 0.17, 24), aimInk, 0, 0.012, PIN_Z + 0.38);
  target.rotation.x = -Math.PI / 2;

  let cover = false;
  function frameCamera() {
    camera.fov = cover ? 41 : 43;
    if (cover) {
      camera.position.set(2.34, 2.03, -4.85);
      camera.lookAt(-0.09, 0.23, -9.51);
    } else {
      camera.position.set(0, 3.65, 5.48);
      camera.lookAt(0, 0.08, -5.75);
    }
    camera.updateProjectionMatrix();
  }
  stage.onResize(frameCamera);

  return (round, now, elapsed, { reduced, bare } = {}) => {
    if (cover !== Boolean(bare)) {
      cover = Boolean(bare);
      stage.onResize(frameCamera);
    }
    const { phase, shot } = round;
    const impact = phase === "impact" || (phase === "done" && shot);
    const since = impact ? Math.max(0, now - shot.impactAt) : 0;
    const strike = impact && shot.pinIds.length === pins.length;
    const slow = strike && !reduced ? Math.max(0, Math.min(0.14, since)) * 0.7 : 0;
    const t = since - slow;
    const shaking = strike && !reduced && since < 0.22;
    if (!cover) camera.position.x = shaking ? 0.055 * Math.sin(90 * since) * (1 - since / 0.22) : 0;

    for (const [id, { row, x, back }] of pins.entries()) {
      const { base, item, shadow: pinShadow } = rack[id];
      const hit = impact && shot.pinIds.includes(id);
      const fall = hit ? reduced ? 1 : Math.min(1, Math.max(0, (t - row * 0.053) * 3.4)) : 0;
      const side = Math.sign(x - (shot?.hitX ?? 0)) || 1;
      base.position.set(x + side * fall * (0.22 + row * 0.05), 0.009, PIN_Z - back - fall * 0.46);
      item.rotation.set(-fall * 1.49, 0, -side * fall * 0.61);
      pinShadow.visible = fall < 0.22;
    }

    let x = 0, y = BALL_RADIUS, z = BALL_Z, spin = 0;
    if (shot) {
      const progress = rollProgress(shot, now);
      const extension = Math.min(0.095, t * 0.31);
      const path = progress + extension;
      x = Math.max(-1.62, Math.min(1.62, ballX(shot.aim, shot.hook, path)));
      y -= Math.min(0.155, Math.max(0, Math.abs(x) - LANE_EDGE) * 0.95);
      z -= path * LANE_LENGTH;
      spin = -path * LANE_LENGTH / BALL_RADIUS;
    }
    if (cover) { x = 0.15; z = -8.01; spin = -0.2; }
    ball.position.set(x, y, z);
    ball.rotation.set(spin - 0.14, -0.27, 0.12);
    ballShadow.position.set(x, 0.009, z);
    ballShadow.visible = y === BALL_RADIUS;

    const aim = phase === "aim" ? aimAt(now - round.aimAt) : round.aim;
    guide.visible = target.visible = !cover && (phase === "aim" || phase === "ready" || phase === "power");
    if (guide.visible) {
      guide.position.z = BALL_Z;
      guide.rotation.y = -Math.atan2(aim, LANE_LENGTH);
      target.position.x = aim * 0.97;
    }
    stage.render(elapsed);
  };
}

import { LANE_EDGE, ballX, pins, rollProgress } from "./rules.js";

const BALL_Z = 2.65;
const PIN_Z = -10;
const BALL_RADIUS = 0.245;
const PIN_HEIGHT = 0.716;
const PIN_BELLY = 0.15;
const CONTACT_RADIUS = BALL_RADIUS + PIN_BELLY - 0.02;
const LANE_LENGTH = BALL_Z - PIN_Z;
const PIT_Z = -12.36;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => { const p = clamp(x); return p * p * (3 - 2 * p); };
const drift = (x) => 1 - (1 - clamp(x)) ** 3;

function contactPoint(shot) {
  const pin = pins[shot.pinIds[0]];
  if (!pin) {
    // A weak shot can reach the rack without knocking anything down.
    // Let it stop against a standing pin instead of rolling straight through it.
    for (const { x, back } of pins) {
      const offset = shot.hitX - x;
      if (Math.abs(offset) < CONTACT_RADIUS) {
        return { x: shot.hitX, z: PIN_Z - back + Math.sqrt(CONTACT_RADIUS ** 2 - offset ** 2), stopped: true };
      }
    }
    return { x: shot.hitX, z: PIN_Z };
  }
  // A shot that skips the head pin must reach the outside shoulder of its
  // first hit, clear of the standing pins in the rows ahead.
  const offset = pin.row ? Math.sign(pin.x) * 0.21 : clamp(shot.hitX - pin.x, -0.21, 0.21);
  return {
    x: pin.x + offset,
    z: PIN_Z - pin.back + Math.sqrt(CONTACT_RADIUS ** 2 - offset ** 2),
  };
}

function followThrough(shot) {
  const contact = contactPoint(shot);
  const first = pins[shot.pinIds[0]];
  const edge = first ? Math.sign(shot.hitX - first.x) : 0;
  const dx = 0.20 * (shot.aim + 3 * shot.hook) + 0.16 * edge;
  const dz = PIT_Z - contact.z;
  const length = Math.hypot(dx, dz);
  let travel = contact.stopped ? 0 : 1;
  // Clip the visual follow-through at the first standing pin on the path to the pit.
  for (const [id, pin] of pins.entries()) {
    if (!first || shot.pinIds.includes(id)) continue;
    const x = pin.x - contact.x;
    const z = PIN_Z - pin.back - contact.z;
    const along = (x * dx + z * dz) / length;
    const across = (x * dz - z * dx) / length;
    if (along <= 0 || Math.abs(across) >= CONTACT_RADIUS) continue;
    const entry = along - Math.sqrt(CONTACT_RADIUS ** 2 - across ** 2);
    travel = Math.min(travel, clamp(entry / length));
  }
  return { contact, dx, dz, travel };
}

export function impactPlan(shot) {
  const { aim, power, hitX, pinIds } = shot;
  const count = pinIds.length;
  const seed = Math.round((aim + LANE_EDGE) * 65535) ^ Math.round(power * 1048573);
  function unit(id, channel) {
    const mixed = Math.imul(seed ^ ((id + 1) * 1664525) ^ (channel * 1013904223), 0x45d9f3b);
    return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
  }
  const stop = count >= 4 ? 0.04 + (count - 4) * 0.01 : 0;
  const trauma = count ? 0.1 + count * 0.05 : 0;
  let delay = 0;
  // The judge appends pins in contact traversal order (front to back).
  const contacts = pinIds.map((id) => {
    const { x, back } = pins[id];
    const side = Math.sign(x - hitX) || (unit(id, 1) < 0.5 ? -1 : 1);
    const dx = side * (0.12 + 0.37 * unit(id, 2));
    const dz = Math.min(PIN_Z - back - PIT_Z - 0.22, 0.35 + 1.46 * unit(id, 3));
    const pin = {
      id, delay, dx, dz, yaw: clamp(-Math.atan2(dx, dz), -0.60, 0.60),
      pitch: 1.47 + 0.18 * unit(id, 4), spin: (unit(id, 5) - 0.5) * 2.8,
      hop: 0.06 + 0.24 * unit(id, 6), duration: 0.21 + 0.19 * unit(id, 7),
      tone: 860 + 670 * unit(id, 8),
    };
    delay += 0.018 + unit(id, 9) * 0.010;
    return pin;
  });
  const byId = pins.map((pin, id) => {
    const topple = contacts.find((hit) => hit.id === id);
    if (topple) return { topple };
    const near = contacts.find((hit) => {
      const other = pins[hit.id];
      return Math.hypot(other.x - pin.x, other.back - pin.back) <= 0.48;
    });
    return near ? { wobble: near.delay + 0.04, yaw: -near.yaw } : {};
  });
  const strike = count === pins.length;
  const particles = Array.from({ length: strike ? 30 : count ? 4 + count * 2 : shot.gutter ? 8 : 0 }, (_, id) => {
    const ribbon = strike && id >= 8;
    const dust = shot.gutter;
    const side = id % 2 ? -1 : 1;
    return {
      ribbon, dust, side,
      vx: ribbon ? side * (0.4 + unit(id, 10) * 1.65) : (unit(id, 10) - 0.5) * (dust ? 0.7 : 5),
      vz: (unit(id, 11) - 0.5) * 2.2,
      vy: ribbon ? 1.6 + unit(id, 12) * 1.7 : dust ? 0.8 + unit(id, 12) * 0.5 : 0.7 + unit(id, 12) * 2.4,
      spin: (2 * unit(id, 13) - 1) * 10,
      size: (ribbon ? 0.14 : dust ? 0.065 : 0.04) + unit(id, 14) * 0.08,
      life: (ribbon ? 0.56 : dust ? 0.34 : 0.19) + 0.17 * unit(id, 15),
      color: ribbon ? [0xffcb40, 0xe23c59, 0x56b5a2, 0xffecbf, 0x735cb5][id % 5]
        : dust ? [0xe1c8a6, 0xb99e84, 0xe9d5ba][id % 3] : [0xffd065, 0xb96528, 0xffecaf][id % 3],
    };
  });
  const settledAt = count ? Math.max(0.51, stop + Math.max(...byId.map(({ topple, wobble }) =>
    topple ? topple.delay + Math.max(topple.duration, topple.duration * 0.75 + 0.13) : (wobble ?? 0) + 0.32,
  ))) : 0.56;
  const returnAt = strike ? Math.max(settledAt, 0.81) : settledAt;
  return { count, stop, trauma, contacts, byId, particles, settledAt, returnAt, path: followThrough(shot) };
}

function mapleGrain(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  const shades = ["#cf955c", "#e2ab72", "#d4a16b", "#ebbb81", "#dda66c"];
  for (let plank = 0; plank < 10; plank += 1) {
    const x = plank * 32;
    ctx.fillStyle = shades[plank % shades.length];
    ctx.fillRect(x, 0, 32, 1024);
    const seam = 150 + (plank * 137) % 640;
    ctx.fillStyle = shades[(plank + 2) % shades.length];
    ctx.fillRect(x, seam, 32, 1024 - seam);
    ctx.fillStyle = "#69432e36";
    ctx.fillRect(x, 0, 1, 1024);
    ctx.fillRect(x, seam, 32, 1);
    for (let i = 0; i < 13; i += 1) {
      const start = (i * 151 + plank * 67) % 1040 - 80;
      const line = x + 2 + (i * 17 + plank * 5) % 27;
      ctx.strokeStyle = i % 3 ? "#70462a22" : "#fff0cd42";
      ctx.beginPath();
      ctx.moveTo(line, start);
      ctx.bezierCurveTo(line + 3, start + 45, line - 3, start + 105, line + 1, start + 198);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  return texture;
}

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

  scene.fog = new THREE.Fog(0xb0977c, 18, 41);
  const key = new THREE.DirectionalLight(0xffefde, 1.17);
  key.position.set(-4, 10, 6);
  const rim = new THREE.DirectionalLight(0xffca99, 0.48);
  rim.position.set(3, 2, -11);
  scene.add(key, rim, new THREE.HemisphereLight(0xfff3e2, 0x795344, 0.72));

  const dark = finish(0x36231d);
  const walnut = finish(0x754635);
  const brass = finish(0xe2ac68, 0.38);
  const plaster = finish(0x927760);
  const wall = finish(0xa48b77);
  box(25, 0.3, 38, 0, -0.52, -10, walnut);
  box(12, 5.8, 0.45, 0, 2.37, -13, wall);
  box(4.7, 0.25, 0.36, 0, 0.97, -12.25, walnut);
  box(4.65, 0.04, 0.34, 0, 0.85, -12.21, ink(0xfed59b));
  box(3.02, 0.18, 1, 0, -0.11, -11.92, dark);

  const deck = new THREE.MeshStandardMaterial({ map: mapleGrain(THREE), roughness: 0.7 });
  mesh(scene, new THREE.PlaneGeometry(2 * LANE_EDGE, 15.9), deck, 0, 0, -3.55).rotation.x = -Math.PI / 2;
  box(2 * LANE_EDGE, 0.003, 0.044, 0, 0.002, 1.96, walnut);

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
    box(0.12, 0.24, 16.1, sign * 1.82, -0.07, -3.62, walnut);
    box(0.027, 0.015, 16.1, sign * 1.82, 0.058, -3.62, brass);
    box(2.6, 0.18, 16.1, sign * 3.18, -0.19, -3.62, plaster);
    box(0.14, 1.65, 0.33, sign * 2.28, 0.16, -12.25, walnut);
    box(0.08, 5.6, 0.18, sign * 3.32, 2.29, -12.71, brass);
  }

  const glaze = finish(0xfff2da, 0.28);
  const stripe = finish(0xf2564d, 0.36);
  const pinBody = new THREE.LatheGeometry([
    [0, 0], [0.093, 0], [0.127, 0.075], [PIN_BELLY, 0.17], [0.141, 0.25],
    [0.106, 0.34], [0.07, 0.43], [0.068, 0.50], [0.087, 0.57],
    [0.086, 0.64], [0.061, 0.69], [0, PIN_HEIGHT],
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

  function particles(geometry, material, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(material), capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  }
  const spark = particles(new THREE.PlaneGeometry(1, 1), { side: THREE.DoubleSide }, 30);
  const dust = particles(new THREE.CircleGeometry(0.5, 8),
    { transparent: true, opacity: 0.58, depthWrite: false, side: THREE.DoubleSide }, 8);
  const flake = new THREE.Object3D();
  const flakeColor = new THREE.Color();
  const flare = mesh(scene, new THREE.RingGeometry(0.45, 0.72, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd279, transparent: true, depthWrite: false }),
    0, 0.018, PIN_Z);
  flare.rotation.x = -Math.PI / 2;
  const flash = new THREE.PointLight(0xffbc60, 0, 3.4);
  scene.add(flash);

  const ball = new THREE.Group();
  const coral = finish(0xa22e40, 0.2);
  const hole = ink(0x3e1721);
  const groove = finish(0xf8917f, 0.3);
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
  const aimInk = ink(0x683626);
  const dashGeo = new THREE.PlaneGeometry(0.045, 0.27);
  for (let i = 0; i < 18; i += 1) {
    mesh(guide, dashGeo, aimInk, 0, 0.01, -0.48 - i * 0.64).rotation.x = -Math.PI / 2;
  }
  const target = mesh(scene, new THREE.RingGeometry(0.135, 0.17, 24), aimInk, 0, 0.012, PIN_Z + 0.38);
  target.rotation.x = -Math.PI / 2;
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(-0.11, -0.44);
  arrowShape.lineTo(0.11, -0.44);
  arrowShape.lineTo(0.11, 0.05);
  arrowShape.lineTo(0.31, 0.05);
  arrowShape.lineTo(0, 0.57);
  arrowShape.lineTo(-0.31, 0.05);
  arrowShape.lineTo(-0.11, 0.05);
  arrowShape.closePath();
  const arrowGeoLarge = new THREE.ShapeGeometry(arrowShape);
  const arrowEdge = mesh(guide, arrowGeoLarge, ink(0x633524), 0, 0.016, -2.05);
  arrowEdge.rotation.x = -Math.PI / 2;
  arrowEdge.scale.set(1.15, 1.14, 1);
  const arrow = mesh(guide, arrowGeoLarge, ink(0xffddab), 0, 0.02, -2.05);
  arrow.rotation.x = -Math.PI / 2;
  const handAnchor = new THREE.Vector3();
  const feedbackAnchor = new THREE.Vector3();
  const ballView = new THREE.Vector3();

  let cover = false;
  let compact = false;
  let squeeze = 0;
  let compactLift = 0;
  const cameraZ = 8.15;
  const cameraY = 3.6;
  const lookZ = () => compact ? -3.2 : -1.2;
  const playFov = () => compact ? 56 + 28 * squeeze : 42;
  // A resolution drop can call this inside render, after the shot camera is set.
  // Only refresh layout here so the current frame keeps its pose and field of view.
  function updateLayout() {
    const height = stage.canvas.clientHeight;
    compact = height < 530;
    // On short screens the rack and the ball must fit between the stacked HUD and the prompt.
    squeeze = clamp((500 - height) / 180);
    compactLift = 1.85 * squeeze;
  }
  stage.onResize(updateLayout);

  function framePlayfield(x, y, z, keepBall, headerBottom, promptHeight) {
    camera.worldToLocal(ballView.set(x, y, z));
    const depth = -ballView.z;
    const lowerEdge = Math.atan2(ballView.y, depth)
      - Math.asin(BALL_RADIUS / Math.hypot(ballView.y, depth));
    let crown = -Math.PI / 2;
    for (const { x: pinX, back } of pins) {
      camera.worldToLocal(feedbackAnchor.set(pinX, PIN_HEIGHT, PIN_Z - back));
      crown = Math.max(crown, Math.atan2(feedbackAnchor.y, -feedbackAnchor.z));
    }
    const height = stage.canvas.clientHeight;
    const belowBoard = 1 - 2 * (headerBottom + 5) / height;
    const abovePrompt = -1 + 2 * (promptHeight + 5) / height;
    const promptEdge = half => Math.atan(abovePrompt * Math.tan(half));
    const boardEdge = half => Math.atan(belowBoard * Math.tan(half));
    const baseHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const rackLimit = half => boardEdge(half) - crown;
    const ballLimit = half => keepBall ? promptEdge(half) - lowerEdge : -Infinity;
    // Fit the rack between the HUD and the ball instead of letting overlays share the same space.
    let half = baseHalf;
    if (ballLimit(half) > rackLimit(half) && belowBoard > abovePrompt) {
      let upper = Math.max(half, Math.PI / 3.3);
      for (let step = 0; step < 8; step += 1) {
        const mid = (half + upper) / 2;
        if (boardEdge(mid) - promptEdge(mid) < crown - lowerEdge) half = mid;
        else upper = mid;
      }
      half = upper;
      camera.fov = THREE.MathUtils.radToDeg(2 * half);
      camera.updateProjectionMatrix();
    }
    const lower = ballLimit(half);
    const upper = rackLimit(half);
    const tilt = Math.max(lower, Math.min(0, upper));
    if (tilt) camera.rotateX(-tilt);
  }

  function followShot(shot, progress, ballZ, impact, life, plan, reduced) {
    const returnAt = plan?.returnAt ?? 0;
    const returnTime = shot ? (shot.resetAt - shot.impactAt) - returnAt : 0;
    const push = reduced ? Number(impact) : impact ? 1 - smooth((life - returnAt) / returnTime)
      : shot ? smooth((progress - 0.12) / 0.88) : 0;
    const wide = shot && !shot.pinIds.length ? clamp(Math.abs(shot.hitX) / LANE_EDGE) : 0;
    const side = shot?.hitX < 0 ? -1 : 1;
    const deckZ = -8.5;
    // Keep room for a miss alongside the rack on very tall phones.
    let deckFov = 49 + 13 * wide;
    if (wide && camera.aspect < 0.46) {
      const halfWidth = Math.tan(THREE.MathUtils.degToRad(deckFov / 2)) * 0.46;
      deckFov = THREE.MathUtils.radToDeg(2 * Math.atan(halfWidth / camera.aspect));
    }
    const fov = THREE.MathUtils.lerp(playFov(), deckFov, push);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const trauma = impact && !reduced ? Math.max(0, (plan?.trauma ?? 0) - 2.1 * life) : 0;
    const shake = 0.23 * trauma ** 2;
    const shift = shake * Math.sin(101 * life);
    const lift = shake * 0.43 * Math.sin(79 * life);
    const wantedZ = THREE.MathUtils.lerp(cameraZ, deckZ, push);
    // Let the ball lead the camera into the close-up, rather than racing past it.
    const z = shot && !impact && !reduced ? Math.max(wantedZ, ballZ + 1.10 + (1 - push) * 2.8) : wantedZ;
    // A shallower side angle keeps the approach visible on very tall phones.
    const angleScale = wide ? 1 : clamp((camera.aspect - 0.31) / 0.14);
    camera.position.set(side * (0.9 * angleScale + 0.45 * wide) * push + shift,
      THREE.MathUtils.lerp(cameraY, 4.5, push) + lift, z);
    camera.lookAt(side * 0.56 * wide * push + shift,
      THREE.MathUtils.lerp(compactLift, 0.75 + 0.10 * squeeze, push),
      THREE.MathUtils.lerp(lookZ(), -11.12, push) + z - wantedZ);
  }

  function animateRack(plan, t, life, reduced) {
    const opacity = 1 - smooth((life - 0.77) / 0.18);
    for (const material of [glaze, stripe]) {
      material.opacity = opacity;
      const fade = opacity < 1;
      if (material.transparent !== fade) {
        material.transparent = fade;
        material.depthWrite = !fade;
      }
    }
    for (const [id, { x, back }] of pins.entries()) {
      const { base, item, shadow: pinShadow } = rack[id];
      const { topple, wobble, yaw } = plan?.byId[id] ?? {};
      const age = topple ? t - topple.delay : 0;
      const slide = topple ? reduced ? 0 : drift(age / topple.duration) : 0;
      const fall = topple ? reduced ? 1 : smooth(age / (topple.duration * 0.8)) : 0;
      let hop = 0;
      if (topple && !reduced) {
        const u = clamp(age / (topple.duration * 0.75));
        const bounce = clamp((age - topple.duration * 0.75) / 0.13);
        hop = topple.hop * (4 * u * (1 - u) + 0.23 * 4 * bounce * (1 - bounce));
      }
      const z = PIN_Z - back - (topple?.dz ?? 0) * slide;
      const drop = reduced ? 0 : smooth((-z - 11.6) / 0.72) * 0.34;
      const lean = !reduced && wobble != null && t > wobble
        ? 0.26 * Math.sin((t - wobble) * 36) * (1 - clamp((t - wobble) / 0.32)) : 0;
      base.position.set(x + (topple?.dx ?? 0) * slide, 0.009 + 0.1 * fall + hop - drop, z);
      base.rotation.y = topple?.yaw ?? yaw ?? 0;
      item.rotation.set(topple ? -(reduced ? 1.12 : topple.pitch) * fall : lean,
        (topple?.spin ?? 0) * slide, 0, "YXZ");
      pinShadow.visible = slide < 0.21 && fall < 0.25 && opacity > 0.7;
    }
  }

  function impactEffects(shot, contact, plan, life, reduced) {
    const pulse = plan?.count && life < 0.13 ? (1 - life / 0.13) ** 2 : 0;
    flare.visible = pulse > 0;
    if (pulse) {
      flare.position.set(contact.x, 0.018, contact.z);
      flare.material.opacity = pulse * 0.86;
      flare.scale.setScalar(reduced ? 0.74 : 0.62 + life * 2.3);
    }
    flash.position.set(contact?.x ?? 0, 0.46, (contact?.z ?? PIN_Z) + 0.12);
    flash.intensity = pulse * (plan?.count ?? 0) * 0.07;
    let visible = 0;
    const burst = shot?.gutter ? dust : spark;
    spark.visible = dust.visible = false;
    if (!reduced && plan) {
      for (const p of plan.particles) {
        const t = life - (p.ribbon ? 0.04 : 0);
        if (t < 0 || t >= p.life) continue;
        const size = p.size * Math.sqrt(1 - t / p.life);
        const origin = p.ribbon ? p.side * 0.43 : clamp(contact.x, -1.53, 1.53);
        flake.position.set(origin + p.vx * t,
          (p.ribbon ? 1.12 : p.dust ? 0.06 : 0.22) + p.vy * t - (p.dust ? 2.4 : 3.4) * t * t,
          (p.ribbon ? PIN_Z - 1.05 : contact.z) + p.vz * t);
        if (p.dust) flake.quaternion.copy(camera.quaternion);
        else flake.rotation.set(t * p.spin, t * p.spin * 0.8, p.spin + t * p.spin);
        flake.scale.set(size * (p.ribbon ? 0.65 : 0.8), size * (p.ribbon ? 1.45 : 1), size);
        flake.updateMatrix();
        burst.setMatrixAt(visible, flake.matrix);
        burst.setColorAt(visible, flakeColor.setHex(p.color));
        visible += 1;
      }
    }
    burst.count = visible;
    burst.visible = visible > 0;
    if (visible) {
      burst.instanceMatrix.needsUpdate = true;
      burst.instanceColor.needsUpdate = true;
    }
  }

  return (round, now, elapsed, {
    reduced, bare, guide: teaching, plan, aim, headerBottom = 0, promptHeight = 0,
  } = {}) => {
    if (cover !== Boolean(bare)) {
      cover = Boolean(bare);
      if (cover) {
        camera.fov = 41;
        camera.position.set(2.34, 2.03, -4.85);
        camera.lookAt(-0.09, 0.23, -9.51);
      }
      // Fit the square cover synchronously before its single render.
      stage.onResize(updateLayout);
    }
    const { phase, shot } = round;
    const impact = phase === "impact" || (phase === "done" && Boolean(shot));
    const life = impact ? Math.max(0, now - shot.impactAt) : 0;
    const t = impact ? Math.max(0, life - (reduced ? 0 : plan?.stop ?? 0)) : 0;
    animateRack(impact ? plan : null, t, life, reduced);
    const progress = shot ? rollProgress(shot, now) : 0;
    const contact = shot ? plan?.path.contact ?? contactPoint(shot) : null;
    let x = 0, y = BALL_RADIUS, z = BALL_Z, spin = 0;
    if (shot) {
      const approach = smooth((progress - 0.76) / 0.24);
      x = clamp(ballX(shot.aim, shot.hook, progress) + (contact.x - shot.hitX) * approach, -1.62, 1.62);
      y -= Math.min(0.155, Math.max(0, Math.abs(x) - LANE_EDGE) * 0.95);
      z = THREE.MathUtils.lerp(BALL_Z, contact.z, progress);
      if (impact && !reduced && plan?.path.travel) {
        const { dx, dz, travel } = plan.path;
        const speed = plan.count ? 5.2 - plan.count * 0.19 : 5.6;
        const carry = travel * (1 - Math.exp(-t * speed / travel));
        x = clamp(x + dx * carry, -1.64, 1.64);
        z += dz * carry;
        y -= 0.56 * smooth((-z - 11.35) / 0.73);
      }
      spin = -(BALL_Z - z) / BALL_RADIUS;
    }
    if (cover) { x = 0.15; z = -8.01; spin = -0.2; }
    if (!cover) {
      followShot(shot, progress, z, impact, life, plan, reduced);
      if (!impact || (!reduced && life >= (plan?.returnAt ?? 0))) {
        framePlayfield(x, y, z, !impact, headerBottom, promptHeight);
      }
    }
    impactEffects(shot, contact, impact ? plan : null, life, reduced);
    ball.position.set(x, y, z);
    ball.rotation.set(spin - 0.14, -0.27, 0.12);
    ball.visible = !impact || (reduced || plan?.path.travel < 1 ? life < 0.48 : y > -0.20 && t < 0.76);
    ballShadow.position.set(x, 0.009, z);
    ballShadow.visible = ball.visible && y === BALL_RADIUS;

    guide.visible = target.visible = !cover && (phase === "aim" || phase === "ready" || phase === "power");
    if (guide.visible) {
      guide.position.z = BALL_Z;
      guide.rotation.y = -Math.atan2(aim, LANE_LENGTH);
      target.position.x = aim * 0.97;
    }
    // Freeze the same arrow on the chosen line and reverse its contrast at lock.
    const locked = phase === "ready" || phase === "power";
    arrow.material.color.setHex(locked ? 0x8c3623 : 0xffddab);
    arrowEdge.material.color.setHex(locked ? 0xfff1ce : 0x633524);
    const scale = teaching ? 1.34 : 0.82;
    arrow.scale.set(scale, scale, 1);
    arrowEdge.scale.set(scale * 1.15, scale * 1.14, 1);
    stage.render(elapsed);
    if (guide.visible && teaching && phase === "aim") {
      guide.localToWorld(handAnchor.set(0.25 + 0.45 * squeeze, 0.025, -2.3)).project(camera);
      return { x: (handAnchor.x + 1) * 50, y: (1 - handAnchor.y) * 50, centered: Math.abs(aim) < 0.23 };
    }
    if (impact) {
      ballView.set(x, y, z).project(camera);
      return { promptSide: ballView.x > 0 ? "start" : "end" };
    }
  };
}

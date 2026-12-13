// Night shift. One orthographic view, with the desks stepping towards the
// camera. Bake rigid parts together once, keeping just the acting joints.
const T = window.THREE;
const paint = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const cube = new T.BoxGeometry();
const ball = new T.SphereGeometry(1, 10, 7);
const tube = new T.CylinderGeometry(1, 1, 1, 12);
const shade = new T.CylinderGeometry(0.52, 1, 1, 10);

function batch(parent) {
  const positions = [], colors = [];
  const vertex = new T.Vector3();
  function piece(geometry, color, x, y, z, w, h, d, roll = 0, yaw = 0, pitch = 0) {
    const tint = new T.Color(color).convertSRGBToLinear();
    const matrix = new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch, yaw, roll));
    matrix.scale(new T.Vector3(w, h, d)).setPosition(x, y, z);
    const points = geometry.attributes.position;
    const indices = geometry.index;
    for (let i = 0; i < (indices ? indices.count : points.count); i++) {
      vertex.fromBufferAttribute(points, indices ? indices.getX(i) : i).applyMatrix4(matrix);
      positions.push(vertex.x, vertex.y, vertex.z);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  return {
    box: (...args) => piece(cube, ...args),
    oval: (...args) => piece(ball, ...args),
    cylinder: (...args) => piece(tube, ...args),
    lamp: (...args) => piece(shade, ...args),
    finish() {
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, paint);
      parent.add(mesh);
      return mesh;
    },
  };
}

function group(parent) {
  const pivot = new T.Group();
  parent.add(pivot);
  return pivot;
}

const ink = 0x151730, skin = 0x79daa1, pale = 0xfff4d2, brass = 0xffbc45;

function makeBoss(parent) {
  const body = group(parent);
  const suit = batch(body);
  suit.oval(0x38416a, 0, 0.28, 0, 0.99, 0.76, 0.54);
  suit.box(pale, 0, 0.43, 0.47, 0.52, 0.63, 0.1);
  for (const sign of [-1, 1]) {
    suit.box(0x58608c, sign * 0.36, 0.45, 0.52, 0.22, 0.86, 0.09, -sign * 0.46);
    suit.box(pale, sign * 0.15, 0.66, 0.57, 0.26, 0.24, 0.08, -sign * 0.47);
    suit.oval(skin, sign * 0.79, 0.17, 0.67, 0.24, 0.18, 0.23);
    for (let j = 0; j < 3; j++) {
      suit.oval(0x96e3a4, sign * (0.66 + j * 0.13), 0.14, 0.84, 0.07, 0.12, 0.08);
    }
  }
  suit.box(0xeb482f, 0, 0.32, 0.61, 0.19, 0.53, 0.08, -0.13);
  suit.box(0xff714c, 0, 0.56, 0.65, 0.2, 0.2, 0.06, 0.76);
  suit.finish();

  const head = group(body);
  head.position.y = 1.55;
  const face = batch(head);
  face.oval(skin, 0, 0.07, 0, 1, 1.02, 0.8);
  face.oval(0x62c58e, 0, -0.41, 0.17, 0.8, 0.6, 0.6);
  for (const side of [-1, 1]) {
    face.oval(skin, side * 0.96, -0.18, 0, 0.21, 0.28, 0.15);
    face.oval(0x438777, side * 1.02, -0.18, 0.115, 0.1, 0.16, 0.045);
    face.oval(ink, side * 0.84, 0.39, -0.06, 0.21, 0.54, 0.42, side * 0.23);
    // Sunken, uneven eyes, a tiny monocle-like rim and a wandering pupil.
    const x = side * 0.394, size = side < 0 ? 0.346 : 0.296;
    face.oval(0x287266, x, 0, 0.66, size + 0.055, size + 0.105, 0.17);
    face.oval(ink, x, 0.07, 0.739, size + 0.017, size + 0.017, 0.155);
    face.oval(pale, x, 0.07, 0.79, size, size, 0.15);
    face.oval(ink, x - 0.054 * side, 0.1 + side * 0.048, 0.936, 0.096, 0.115, 0.045);
    face.oval(0xffffff, x - 0.054 * side - 0.032, 0.145 + side * 0.048, 0.978, 0.026, 0.027, 0.01);
    face.box(ink, x, side < 0 ? 0.425 : 0.36, 0.88, 0.57, 0.105, 0.105, side * 0.32);
    face.oval(0x389077, side * 0.675, -0.31, 0.586, 0.067, 0.047, 0.032);
  }
  face.oval(0x53aa78, 0, -0.175, 0.87, 0.134, 0.098, 0.096);
  // Swept pompadour, side part and a loose curl.
  face.oval(ink, 0, 0.838, -0.025, 1.04, 0.44, 0.84, -0.09);
  face.oval(0x272842, -0.255, 0.943, 0.33, 0.86, 0.414, 0.55, 0.16);
  face.oval(0x434568, -0.32, 1.098, 0.654, 0.54, 0.1, 0.089, 0.17);
  face.oval(ink, 0.54, 0.675, 0.51, 0.14, 0.36, 0.144, 0.68);
  face.finish();
  const jaw = batch(head);
  jaw.oval(0x341835, 0, 0, 0, 0.43, 0.258, 0.11);
  jaw.oval(0xec6266, -0.02, -0.12, 0.076, 0.235, 0.097, 0.045);
  jaw.box(pale, -0.162, 0.13, 0.098, 0.143, 0.164, 0.08, 0.13);
  jaw.box(pale, 0.136, 0.11, 0.1, 0.178, 0.204, 0.08, -0.086);
  const mouth = jaw.finish();
  mouth.position.set(0, -0.512, 0.77);
  return { body, head, mouth };
}

function makeOffice(parent, index) {
  const wall = batch(parent);
  wall.box([0x454474, 0x394069, 0x303658][index], 0, -0.43, -2.44, 34, 4.08, 0.12);
  // Recessed windows, city lights and venetian blinds.
  for (let i = -3; i <= 3; i++) {
    const x = 4.8 * i + index * 0.7;
    wall.box(ink, x, 0.25, -2.33, 4.08, 2.52, 0.15);
    wall.box(0x695393, x, 0.25, -2.22, 3.85, 2.3, 0.09);
    for (let j = 0; j < 7; j++) {
      const bx = x - 1.62 + j * 0.54;
      const top = 0.1 + 0.46 * Math.sin(i * 12 + j * 5);
      wall.box(0x292d5c, bx, top - 0.69, -2.144, 0.53, 1.38, 0.06);
      for (let k = 0; k < 3; k++) {
        wall.box(k === j % 3 ? 0xffad56 : 0x7467aa, bx - 0.1, top - 0.18 - k * 0.28, -2.08, 0.12, 0.106, 0.05);
      }
    }
    for (let b = 0; b < 4; b++) wall.box(0x404069, x, 1.35 - b * 0.18, -2, 3.94, 0.106, 0.12);
    wall.box(ink, x, 0.25, -1.99, 0.117, 2.45, 0.1);
    wall.box(0x74759e, x, -0.92, -1.99, 4.2, 0.1, 0.34);
  }
  wall.box(0x525783, 0, -1.23, -1.5, 34, 1.3, 0.13);
  wall.box(0x9995ad, 0, -0.58, -1.45, 34, 0.075, 0.18);
  wall.box(0x8d5051, 0, -1.39, 1.32, 34, 0.33, 1.45);
  wall.box(0xf19a58, 0, -1.23, 1.32, 34, 0.12, 1.52);
  wall.box(0x362742, 0, -1.61, 1.32, 34, 0.15, 1.45);
  const backdrop = wall.finish();

  const station = group(parent);
  const props = batch(station);
  props.oval(0x292946, 0, -0.58, -0.7, 1.07, 1.3, 0.34);
  // A pool of lamplight, paperwork, a pencil and coffee.
  props.oval(0xffc369, 1.86, -1.158, 1.24, 1.42, 0.012, 0.53);
  props.cylinder(ink, 2.23, -1.09, 0.83, 0.32, 0.12, 0.32);
  props.box(ink, 2.41, -0.42, 0.8, 0.084, 1.42, 0.1, -0.32);
  props.box(ink, 2.14, 0.56, 0.8, 0.085, 1.21, 0.1, 1.026);
  props.oval(brass, 2.65, 0.25, 0.8, 0.125, 0.125, 0.12);
  props.lamp(brass, 1.58, 0.7, 0.8, 0.435, 0.455, 0.435, -0.42);
  props.cylinder(0xfff4a8, 1.49, 0.485, 0.8, 0.382, 0.048, 0.382, -0.42);
  props.oval(0xffefbb, 1.48, 0.46, 0.8, 0.17, 0.14, 0.16);
  props.box(pale, 0.02, -1.143, 1.36, 1.35, 0.024, 0.98, 0, -0.12);
  props.box(ink, -0.5, -1.109, 1.54, 0.06, 0.055, 0.85, 0, 0.37);
  props.cylinder(0xe45c46, 1.24, -0.924, 1.366, 0.226, 0.5, 0.226);
  props.cylinder(0x392039, 1.24, -0.677, 1.366, 0.189, 0.023, 0.189);
  props.oval(0xe45c46, 1.46, -0.927, 1.366, 0.159, 0.142, 0.066);

  for (const x of [-2.12, 4.21, 8.12]) {
    props.box(ink, x, -0.73, 0.79, 0.16, 0.95, 0.24);
    props.box(ink, x, -1.113, 0.88, 0.81, 0.071, 0.6);
    props.box(0x232643, x, -0.262, 0.79, 1.76, 1.19, 0.23, 0, -0.23);
    props.box(0x3c4261, x, -0.282, 0.93, 1.61, 0.98, 0.126, 0, -0.23);
    props.box(brass, x + 0.5, -0.65, 1.18, 0.32, 0.31, 0.023, -0.18);
    for (let k = 0; k < 5; k++) props.box(ink, x - 0.43 + 0.09 * k, 0, 1, 0.042, 0.133, 0.04);
    for (let k = 0; k < 4; k++) {
      props.box(k % 2 ? pale : 0x6c80a6, x + 0.17, -1.09 + 0.12 * k, 1.48, 1.14, 0.114, 0.76, 0, 0.07 * k);
    }
  }
  for (const x of [-3.67, 5.98]) {
    props.lamp(0xbf6251, x, -0.907, 1.09, 0.386, 0.57, 0.386, Math.PI);
    for (let k = -2; k <= 2; k++) {
      props.oval(k % 2 ? 0x2b9078 : 0x54bd85, x + k * 0.179, -0.22 - 0.12 * Math.abs(k), 1,
        0.178, 0.58, 0.113, -k * 0.49);
    }
  }
  const furniture = props.finish();
  const light = new T.PointLight(0xffb65e, 1.32, 4.2);
  light.position.set(1.35, 0.274, 1.06);
  station.add(light);
  return { station, backdrop, furniture, ...makeBoss(station) };
}

export function makeScene(host) {
  const canvas = host.querySelector("canvas");
  const options = { alpha: true, antialias: true };
  const context = canvas.getContext("webgl2", options) || canvas.getContext("webgl", options);
  if (!context) return null;
  const renderer = new T.WebGLRenderer({ canvas, context });
  renderer.localClippingEnabled = true;
  renderer.outputEncoding = T.sRGBEncoding;
  const background = document.createElement("canvas");
  background.setAttribute("aria-hidden", "true");
  canvas.after(background);
  const scene = new T.Scene();
  const night = new T.Color(ink);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 64);
  camera.position.z = 24;
  const key = new T.DirectionalLight(0xffeed9, 0.85);
  key.position.set(-4, 7, 6);
  scene.add(key, new T.HemisphereLight(0xe2edff, 0xffbfdc, 0.68));
  const rows = [0, 1, 2].map((i) => {
    const root = group(scene);
    root.rotation.x = 0.16;
    const office = makeOffice(root, i);
    const edge = new T.Plane(new T.Vector3(0, 1, 0), 0);
    const actor = paint.clone();
    actor.clippingPlanes = [edge];
    office.body.traverse((part) => { if (part.isMesh) part.material = actor; });
    return { root, edge, ...office };
  });
  let portrait, unit;
  let dirty = true;
  function fit(title, cover = false) {
    const w = cover ? 600 : host.clientWidth, h = cover ? 600 : host.clientHeight;
    if (!w || !h) return;
    portrait = title;
    const height = title ? 4 : 12;
    const width = w / h * height;
    unit = Math.min(1, width / (title ? 3.65 : 7.6));
    renderer.setPixelRatio(cover ? 1 : Math.min(1.5, devicePixelRatio || 1));
    camera.clearViewOffset();
    renderer.setSize(w, h, false);
    Object.assign(camera, { top: height / 2, bottom: -height / 2, left: -width / 2, right: width / 2 });
    camera.updateProjectionMatrix();
    rows.forEach(({ root, station, edge }, i) => {
      root.visible = !title || i === 0;
      root.position.set(0, title ? 0 : 4 - i * 4, i * 5);
      edge.constant = 1.39 - root.position.y;
      station.position.x = title ? 0 : -width * 0.317;
    });
    // Bake the lit desks once per resize. Only the left strip occupied by
    // the actors needs a live transparent WebGL surface during play.
    scene.background = night;
    for (const row of rows) {
      row.backdrop.visible = row.furniture.visible = true;
      row.body.visible = false;
    }
    if (!cover) {
      renderer.render(scene, camera);
      background.width = canvas.width;
      background.height = canvas.height;
      background.getContext("2d").drawImage(canvas, 0, 0);
      for (const row of rows) row.backdrop.visible = row.furniture.visible = false;
      scene.background = null;
      const fraction = title ? 1 : 0.36;
      camera.setViewOffset(w, h, 0, 0, w * fraction, h);
      renderer.setPixelRatio(Math.min(title ? 1.5 : 1.25, devicePixelRatio || 1));
      renderer.setSize(w * fraction, h, false);
      canvas.style.width = (fraction * 100) + "%";
    }
    dirty = true;
  }

  let lastFrame = -1;
  let still = false;
  canvas.addEventListener("webglcontextrestored", () => { dirty = true; });
  new ResizeObserver(() => { dirty = true; }).observe(host);
  function draw(round, clockTime, reduce, immediate = false, cover = false) {
    const title = !round;
    const t = title ? clockTime : round.time;
    if (!dirty && !immediate && (lastFrame === t || (title && reduce) ||
        (t > lastFrame && t - lastFrame < (title ? 1 / 24 : 1 / 32)))) return;
    if (dirty || title !== portrait || cover) fit(title, cover);
    if (!unit) return;
    lastFrame = t;
    let changed = dirty || immediate;
    let moving = false;
    dirty = false;
    rows.forEach(({ root, body, head, mouth }, i) => {
      if (!root.visible) return;
      const desk = round?.desks[i];
      const line = desk?.line;
      const last = desk?.last;
      const since = last ? t - last.at : Infinity;
      const stop = last?.bonus ? 0.1 : 0.05;
      const hit = !line && last && !last.late;
      const visible = title || !!line || since < (hit ? stop + 0.22 : 0.25);
      if (body.visible !== visible) changed = true;
      body.visible = visible;
      if (!visible) return;
      moving = !reduce;
      const size = unit * (title ? 1 : 0.93 + i * 0.035);
      const age = line ? t - line.start : 0;
      const beat = reduce ? 0 : Math.sin((title ? t * 3 : age * 14) + i);
      let squash = 1, tilt = 0, drop = 0;
      if (!reduce && line && age < 0.16) {
        const u = age / 0.16;
        drop = 0.9 * (1 - u) ** 3;
        squash = 1 + 0.075 * Math.sin(Math.PI * u);
      } else if (hit && !reduce) {
        const u = Math.max(0, since - stop) / 0.22;
        squash = 1 - (last.bonus ? 0.39 : 0.27) * Math.cos(u * 5) * (1 - u);
        tilt = (last.bonus ? 0.27 : 0.14) * (1 - u);
        drop = 3.1 * u * u;
      } else if (last?.late && !reduce) {
        drop = 3 * (since / 0.25) ** 2;
      }
      body.position.y = -1.18 - drop;
      body.scale.set(size * Math.min(1.1, 1 / Math.sqrt(squash)), size * squash, size);
      head.rotation.set(0.05 + tilt, title ? -0.09 : 0.18, tilt - 0.062 + beat * 0.046);
      head.position.y = 1.55 + beat * 0.042;
      mouth.scale.y = hit ? 0.16 : 0.75 + beat * 0.32;
    });
    if (moving || changed || !still) renderer.render(scene, camera);
    still = !moving;
  }
  draw.cover = () => {
    dirty = true;
    draw(null, 0, false, true, true);
    const image = canvas.toDataURL("image/webp", 0.94);
    dirty = true;
    return image;
  };
  return draw;
}

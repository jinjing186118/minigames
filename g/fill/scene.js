// The 3D picture: a glass on a table, a jug above it, water, and now and then a duck.
// One scene unit is 100 mm.
import { addDaylight } from "../../kit/stage3d.js";
import { BRIM, FULL_FLOW } from "./rules.js";

const MM = 0.01;
const FOOT = 0.06; // thick glass bottom
const RADIUS = 0.36;
const BRIM_Y = FOOT + BRIM * MM;
const HALF_VIEW_WIDTH = 0.177; // tangent of half the horizontal field of view

function ease(from, to, amount) {
  return from + (to - from) * amount;
}
const damping = (rate, elapsed) => 1 - Math.exp(-rate * Math.max(0, elapsed));

export function createPourScene(stage) {
  const { THREE, scene, camera } = stage;
  addDaylight(stage, { sun: 0.75, sky: 0.5 });

  const solid = (color, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness });
  const clear = (color, opacity, roughness = 0.1) =>
    new THREE.MeshStandardMaterial({ color, roughness, opacity, transparent: true });
  const add = (geometry, material, order = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };

  const table = add(new THREE.CylinderGeometry(3.2, 3.2, 0.1, 48), solid(0xb98a5a, 0.8));
  table.position.y = -0.05;
  table.receiveShadow = true;

  // Glass: a thick foot, a see-through wall and a bright ring at the brim.
  const foot = add(new THREE.CylinderGeometry(RADIUS, RADIUS, FOOT, 48), clear(0xdfeaf0, 0.7));
  foot.position.y = FOOT / 2;
  foot.castShadow = true;
  const wallMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.05,
    opacity: 0.22,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wall = add(new THREE.CylinderGeometry(RADIUS, RADIUS, BRIM_Y, 48, 1, true), wallMaterial, 3);
  wall.position.y = BRIM_Y / 2;
  const ring = add(new THREE.TorusGeometry(RADIUS, 0.012, 10, 64), clear(0xffffff, 0.85), 4);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = BRIM_Y;
  const rimGlow = add(new THREE.TorusGeometry(RADIUS + 0.006, 0.018, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xffd779, transparent: true, opacity: 0, depthWrite: false }), 5);
  rimGlow.rotation.x = Math.PI / 2;
  rimGlow.position.y = BRIM_Y + 0.002;

  // Only the front half of the glass is marked. Draw over the transparent
  // water, including the sheet that runs down the glass during a spill.
  const graduation = (height, color, order) => add(
    new THREE.CylinderGeometry(RADIUS + 0.002, RADIUS + 0.002, height, 48, 1, true, -Math.PI / 2, Math.PI),
    new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false }), order,
  );
  const outline = graduation(0.034, 0xfff6dc, 6);
  const mark = graduation(0.018, 0xc02c1e, 7);

  // Water: the column in the glass, the dome above the brim, the falling stream,
  // and for a flood the sheet running down the outside plus the puddle.
  const waterMaterial = clear(0x2f8fe0, 0.86, 0.15);
  const column = add(new THREE.CylinderGeometry(RADIUS - 0.012, RADIUS - 0.012, 1, 48), waterMaterial, 1);
  const domeRadius = RADIUS - 0.004;
  const dome = add(new THREE.SphereGeometry(domeRadius, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), waterMaterial, 2);
  const stream = add(new THREE.CylinderGeometry(0.035, 0.028, 1, 12), waterMaterial, 2);
  const sheet = add(new THREE.CylinderGeometry(RADIUS + 0.015, RADIUS + 0.03, BRIM_Y, 48, 1, true), waterMaterial, 5);
  sheet.position.y = BRIM_Y / 2;
  const puddle = add(new THREE.CylinderGeometry(1, 1, 0.012, 48), waterMaterial);
  puddle.position.y = 0.007;
  const ripple = add(new THREE.TorusGeometry(0.09, 0.008, 6, 24),
    new THREE.MeshBasicMaterial({ color: 0xc2eaff, transparent: true, opacity: 0, depthWrite: false }), 3);
  ripple.rotation.x = Math.PI / 2;
  const sparkleMaterial = new THREE.MeshBasicMaterial({ color: 0xffe1a0 });
  const sparkleShape = new THREE.SphereGeometry(0.018, 8, 6);
  const sparkles = [-1, 0, 1].map((i) => {
    const spark = add(sparkleShape, sparkleMaterial, 6);
    spark.position.set(i * 0.16, 0, 0.3);
    return spark;
  });

  // Jug: body, spout and handle, hanging above the glass.
  const jug = new THREE.Group();
  const china = solid(0xd5c8b4, 0.35);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.7, 32), china);
  body.castShadow = true;
  const spout = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.16), china);
  spout.position.set(-0.38, 0.3, 0);
  spout.rotation.z = -0.25;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 10, 24, Math.PI), solid(0x2b3440));
  handle.position.x = 0.33;
  handle.rotation.z = -Math.PI / 2;
  jug.add(body, spout, handle);
  jug.scale.setScalar(0.7);
  jug.position.set(0.4, 2.05, 0);
  scene.add(jug);
  const spoutTip = new THREE.Vector3();

  // The rare visitor.
  const duck = new THREE.Group();
  const yellow = solid(0xffd21f, 0.4);
  const duckBody = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), yellow);
  duckBody.scale.set(1.25, 0.8, 1);
  const duckHead = new THREE.Mesh(new THREE.SphereGeometry(0.065, 18, 12), yellow);
  duckHead.position.set(-0.08, 0.1, 0);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.06, 10), solid(0xf07a1a));
  beak.rotation.z = Math.PI / 2;
  beak.position.set(-0.16, 0.095, 0);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), solid(0x111111));
  eye.position.set(-0.115, 0.125, 0.05);
  duck.add(duckBody, duckHead, beak, eye);
  scene.add(duck);

  // Narrow screens keep the same width in view and gain height.
  stage.onResize((cam) => {
    cam.fov = Math.max(30, THREE.MathUtils.radToDeg(2 * Math.atan(HALF_VIEW_WIDTH / cam.aspect)));
  });

  const JUG_HEIGHT = 2.05;
  let tilt = 0;
  let reveal = 0;
  let closeness = 0;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const lookAt = new THREE.Vector3();

  // picture: { level, target, flow, tilted, away, wet (0..1), duck, closeUp, celebrate, time }
  return function show(picture, elapsed) {
    const { level, flow } = picture;
    const strength = flow / FULL_FLOW;
    const goal = picture.target ?? BRIM;
    const goalY = FOOT + goal * MM;
    mark.visible = outline.visible = picture.target != null;
    mark.position.y = outline.position.y = goalY;

    tilt = ease(tilt, picture.tilted ? 0.95 : 0, damping(9, elapsed));
    jug.rotation.z = tilt;
    // Once the pour is over the jug leaves the frame, so nothing sits behind the result.
    reveal = ease(reveal, picture.away ? 1 : 0, damping(6, elapsed));
    jug.position.y = JUG_HEIGHT + reveal * 1.6;

    const surface = FOOT + Math.min(level, BRIM) * MM;
    const above = Math.max(0, level - BRIM) * MM;
    column.visible = level > 0;
    column.scale.y = Math.max(0.001, surface - FOOT);
    column.position.y = (FOOT + surface) / 2;
    dome.visible = above > 0;
    dome.position.y = surface;
    dome.scale.y = Math.max(0.001, (above / domeRadius) * 2.2); // exaggerated so 1 mm is visible
    const nearBrim = level > BRIM - 15 && level <= BRIM + 1.5;
    rimGlow.visible = !mark.visible && (nearBrim || picture.celebrate);
    rimGlow.material.opacity = rimGlow.visible
      ? 0.4 + (reducedMotion.matches ? 0 : 0.16 * Math.sin(picture.time * 5))
      : 0;
    ripple.visible = flow > 0 && level > 0 && !reducedMotion.matches;
    if (ripple.visible) {
      const cycle = (picture.time * 2.5) % 1;
      ripple.scale.setScalar(0.6 + cycle * 2);
      ripple.position.set(-0.15, surface + 0.006, 0);
      ripple.material.opacity = 0.55 * (1 - cycle) * Math.min(1, strength * 3);
    }
    sparkles.forEach((spark, i) => {
      spark.visible = picture.celebrate;
      spark.position.y = goalY + 0.16 + Math.abs(i - 1) * 0.08;
      spark.scale.setScalar(reducedMotion.matches ? 1 : 0.7 + 0.3 * Math.sin(picture.time * 7 + i * 2));
    });

    stream.visible = flow > 0;
    if (stream.visible) {
      jug.localToWorld(spoutTip.set(-0.55, 0.26, 0));
      const length = Math.max(0.01, spoutTip.y - surface) * Math.min(1, strength * 3);
      const width = 0.4 + 0.6 * strength;
      stream.scale.set(width, length, width);
      stream.position.set(spoutTip.x, spoutTip.y - length / 2, 0);
    }

    sheet.visible = puddle.visible = picture.wet > 0;
    puddle.scale.set(0.4 + 1.5 * picture.wet, 1, 0.4 + 1.5 * picture.wet);

    duck.visible = picture.duck;
    duck.position.set(-0.14, surface + above + 0.035 + Math.sin(picture.time * 2.2) * 0.006, 0.12);
    duck.rotation.z = Math.sin(picture.time * 1.7) * 0.07;

    // Move in on the mark (the brim in classic) over the last stretch.
    const near = picture.closeUp ? THREE.MathUtils.smoothstep(level, goal * 0.55, goal * 0.95) : 0;
    closeness = ease(closeness, near, damping(5, elapsed));
    const wobble = picture.wet > 0 && picture.wet < 1 && !reducedMotion.matches
      ? Math.sin(picture.time * 22) * 0.015 * (1 - picture.wet) : 0;
    // As the jug lifts, fit both the mark and the settled surface between
    // the score and the buttons, even if the pour stopped far off the mark.
    const compare = mark.visible && picture.away && !picture.wet ? reveal : 0;
    const focus = ease(ease(1.15, goalY, closeness), (goalY + surface) / 2, compare);
    const distance = ease(ease(5.6, 3, closeness), 3 + 3.6 * Math.abs(goalY - surface), compare);
    mark.scale.y = outline.scale.y = distance / 5.6;
    camera.position.set(wobble, focus + ease(0.75, 0.24, closeness), distance);
    camera.lookAt(lookAt.set(0, focus, 0));

    stage.render(elapsed);
  };
}

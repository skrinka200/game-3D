import * as THREE from './three.module.js';

/* ------------------------------------------------------------------ *
 *  PWA – registrace service workeru (offline + instalace na plochu)
 * ------------------------------------------------------------------ */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch((err) => console.warn('Service worker:', err));
  });
}

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

/* ------------------------------------------------------------------ *
 *  Renderer, scéna, kamera
 * ------------------------------------------------------------------ */
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const SKY = 0x9fd4f5;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 25, 80);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 200);
camera.rotation.order = 'YXZ'; // nejdřív otáčení doleva/doprava, pak nahoru/dolů

scene.add(new THREE.HemisphereLight(0xdff1ff, 0xb5ad98, 1.3));
const sun = new THREE.DirectionalLight(0xfff2d6, 1.7);
sun.position.set(30, 50, 20);
scene.add(sun);

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));

/* ------------------------------------------------------------------ *
 *  Svět: země
 * ------------------------------------------------------------------ */
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshLambertMaterial({ color: 0x3f7f32 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

/* ------------------------------------------------------------------ *
 *  Svět: jednoduchý dům (stěny s dveřmi a oknem, střecha)
 * ------------------------------------------------------------------ */
const W = 6;      // šířka domu (osa x)
const D = 5;      // hloubka domu (osa z)
const H = 2.6;    // výška stěn
const T = 0.2;    // tloušťka stěn
const DOOR_W = 1.1, DOOR_H = 2.1;

const matWall = new THREE.MeshLambertMaterial({ color: 0xe8dcc0 });
const matRoof = new THREE.MeshLambertMaterial({ color: 0xa5472f });
const matFloor = new THREE.MeshLambertMaterial({ color: 0x8a6a45 });
const matCeil = new THREE.MeshLambertMaterial({ color: 0xf2ede0 });
const matStone = new THREE.MeshLambertMaterial({ color: 0x9a9a92 });
const matGlass = new THREE.MeshLambertMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.35 });

const house = new THREE.Group();
scene.add(house);

/** Kolizní obdélníky (pohled shora), proti kterým se hráč zastavuje. */
const colliders = [];

function addBox(x0, x1, y0, y1, z0, z1, material, collide = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material);
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  house.add(mesh);
  // koliduje jen to, co sahá od země (překlad nad dveřmi / okno nad parapetem hráči nepřekáží)
  if (collide && y0 <= 0.01) colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
  return mesh;
}

// podlaha a strop
addBox(-W / 2, W / 2, 0, 0.04, -D / 2, D / 2, matFloor, false);
addBox(-W / 2, W / 2, H, H + 0.1, -D / 2, D / 2, matCeil, false);

// přední stěna (z = +D/2) s dveřmi uprostřed
const zF = D / 2;
addBox(-W / 2, -DOOR_W / 2, 0, H, zF - T, zF, matWall);
addBox(DOOR_W / 2, W / 2, 0, H, zF - T, zF, matWall);
addBox(-DOOR_W / 2, DOOR_W / 2, DOOR_H, H, zF - T, zF, matWall);

// zadní stěna (z = -D/2) s oknem
const zB = -D / 2;
const WIN_W = 0.7, WIN_Y0 = 1.0, WIN_Y1 = 1.9;
addBox(-W / 2, -WIN_W, 0, H, zB, zB + T, matWall);
addBox(WIN_W, W / 2, 0, H, zB, zB + T, matWall);
addBox(-WIN_W, WIN_W, 0, WIN_Y0, zB, zB + T, matWall);
addBox(-WIN_W, WIN_W, WIN_Y1, H, zB, zB + T, matWall);
const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W * 2, WIN_Y1 - WIN_Y0), matGlass);
glass.position.set(0, (WIN_Y0 + WIN_Y1) / 2, zB + T / 2);
house.add(glass);

// boční stěny
addBox(-W / 2, -W / 2 + T, 0, H, zB, zF, matWall);
addBox(W / 2 - T, W / 2, 0, H, zB, zF, matWall);

// sedlová střecha (hřeben podél osy x)
const RISE = 1.6;
const OVER = 0.35;                       // přesah střechy
const angle = Math.atan2(RISE, D / 2);   // sklon
const span = D / 2 + OVER;               // vodorovný dosah jedné plochy
const panelLen = span / Math.cos(angle);
const panelY = H + RISE - (span / 2) * Math.tan(angle) + 0.06;
for (const side of [1, -1]) {
  const panel = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.12, panelLen), matRoof);
  panel.position.set(0, panelY, side * span / 2);
  panel.rotation.x = side * angle;
  house.add(panel);
}

// štíty (trojúhelníky) na krajích střechy
const gableShape = new THREE.Shape();
gableShape.moveTo(-D / 2, 0);
gableShape.lineTo(D / 2, 0);
gableShape.lineTo(0, RISE);
gableShape.closePath();
const gableGeo = new THREE.ShapeGeometry(gableShape);
const gableMat = new THREE.MeshLambertMaterial({ color: 0xe8dcc0, side: THREE.DoubleSide });
for (const side of [1, -1]) {
  const gable = new THREE.Mesh(gableGeo, gableMat);
  gable.rotation.y = Math.PI / 2;
  gable.position.set(side * (W / 2 - T / 2), H, 0);
  house.add(gable);
}

// kamenná cestička ke dveřím
addBox(-0.7, 0.7, 0, 0.03, D / 2, D / 2 + 6, matStone, false);

/* ------------------------------------------------------------------ *
 *  Svět: silnice a zaparkované auto
 * ------------------------------------------------------------------ */
const roadZ = -15;
const roadLength = 100;
const roadWidth = 7;

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(roadLength, roadWidth),
  new THREE.MeshLambertMaterial({ color: 0x34383b })
);
road.rotation.x = -Math.PI / 2;
road.position.set(0, 0.025, roadZ);
scene.add(road);

// Krajnice
const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2f0df });
for (const side of [-1, 1]) {
  const edge = new THREE.Mesh(new THREE.BoxGeometry(roadLength, 0.025, 0.12), lineMat);
  edge.position.set(0, 0.045, roadZ + side * (roadWidth / 2 - 0.35));
  scene.add(edge);
}

// Přerušovaná středová čára
const dashMat = new THREE.MeshBasicMaterial({ color: 0xf4d45c });
for (let x = -roadLength / 2 + 2; x < roadLength / 2; x += 6) {
  const dash = new THREE.Mesh(new THREE.BoxGeometry(3, 0.03, 0.13), dashMat);
  dash.position.set(x, 0.05, roadZ);
  scene.add(dash);
}

// Jednoduché osobní auto – karoserie, okna, světla a kola
const car = new THREE.Group();
scene.add(car);
car.position.set(10, 0, roadZ + 1.65);

const carPaint = new THREE.MeshStandardMaterial({ color: 0xb51f2b, roughness: 0.38, metalness: 0.25 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x243b4c, roughness: 0.2, metalness: 0.25 });
const tireMat = new THREE.MeshLambertMaterial({ color: 0x17191b });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xbfc5c9, metalness: 0.75, roughness: 0.25 });
const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff0bd });
const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xe51e2a });

function carBox(w, h, d, material, x, y, z) {
  const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  part.position.set(x, y, z);
  car.add(part);
  return part;
}

carBox(4.2, 0.72, 1.82, carPaint, 0, 0.72, 0);
carBox(2.15, 0.78, 1.55, carPaint, -0.15, 1.38, 0);
carBox(1.95, 0.58, 1.57, glassMat, -0.12, 1.43, 0);

// Nárazníky a světla (předek auta směřuje k +X)
carBox(0.16, 0.22, 1.9, tireMat, 2.12, 0.55, 0);
carBox(0.12, 0.2, 1.9, tireMat, -2.12, 0.55, 0);
for (const z of [-0.62, 0.62]) {
  carBox(0.06, 0.2, 0.32, headlightMat, 2.19, 0.82, z);
  carBox(0.06, 0.2, 0.32, tailLightMat, -2.19, 0.82, z);
}

// Kola jsou na obou stranách karoserie
for (const x of [-1.35, 1.35]) {
  for (const z of [-0.98, 0.98]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.22, 20), tireMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, 0.43, z);
    car.add(wheel);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.235, 16), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, 0.43, z * 1.01);
    car.add(rim);
  }
}

// Kolize auta se řeší jen tehdy, když v něm hráč zrovna nesedí.
const carStart = { x: car.position.x, z: car.position.z };
let driving = false;
let carHeading = 0;
let carSpeed = 0;
const CAR_MAX_SPEED = 18;
const CAR_REVERSE_SPEED = 7;

/* ------------------------------------------------------------------ *
 *  Svět: tráva (instancované stébla ve shlucích)
 * ------------------------------------------------------------------ */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildGrass() {
  const rand = mulberry32(1337);
  const CLUMPS = 3200;
  const BLADES_PER_CLUMP = 4;
  const RADIUS = 32;

  const blade = new THREE.ConeGeometry(0.045, 0.55, 3, 1, true);
  blade.translate(0, 0.275, 0);
  const mesh = new THREE.InstancedMesh(blade, new THREE.MeshLambertMaterial({ color: 0xffffff }), CLUMPS * BLADES_PER_CLUMP);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let n = 0;

  for (let c = 0; c < CLUMPS; c++) {
    const r = Math.sqrt(rand()) * RADIUS;
    const a = rand() * Math.PI * 2;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;

    // bez trávy uvnitř domu a na cestičce
    const inHouse = Math.abs(cx) < W / 2 + 0.4 && Math.abs(cz) < D / 2 + 0.4;
    const onPath = Math.abs(cx) < 1.0 && cz > 0 && cz < D / 2 + 6.2;
    const onRoad = Math.abs(cz - roadZ) < roadWidth / 2 + 0.8;
    if (inHouse || onPath || onRoad) continue;

    for (let b = 0; b < BLADES_PER_CLUMP; b++) {
      dummy.position.set(cx + (rand() - 0.5) * 0.5, 0, cz + (rand() - 0.5) * 0.5);
      dummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      dummy.scale.set(0.8 + rand() * 0.6, 0.6 + rand() * 0.9, 0.8 + rand() * 0.6);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      color.setHSL(0.22 + rand() * 0.1, 0.5 + rand() * 0.25, 0.26 + rand() * 0.2);
      mesh.setColorAt(n, color);
      n++;
    }
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
}
buildGrass();

/* ------------------------------------------------------------------ *
 *  Hráč (první osoba)
 * ------------------------------------------------------------------ */
const EYE = 1.7;
const RADIUS = 0.35;
const WALK = 3.2;
const SPRINT = 5.5;
const WORLD_LIMIT = 45;

const player = { x: 0, z: 9, yaw: 0, pitch: 0, bob: 0 };

function resolveCollisions() {
  for (const b of colliders) {
    const cx = Math.max(b.minX, Math.min(player.x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(player.z, b.maxZ));
    const dx = player.x - cx;
    const dz = player.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= RADIUS * RADIUS) continue;

    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      player.x = cx + (dx / d) * RADIUS;
      player.z = cz + (dz / d) * RADIUS;
    } else {
      // střed hráče je uvnitř boxu – vytlač ho nejkratším směrem
      const l = player.x - b.minX, r = b.maxX - player.x;
      const t = player.z - b.minZ, f = b.maxZ - player.z;
      const m = Math.min(l, r, t, f);
      if (m === l) player.x = b.minX - RADIUS;
      else if (m === r) player.x = b.maxX + RADIUS;
      else if (m === t) player.z = b.minZ - RADIUS;
      else player.z = b.maxZ + RADIUS;
    }
  }
  // Zaparkované auto je překážka; při řízení se kolize vypne.
  if (!driving) {
    const b = { minX: car.position.x - 2.25, maxX: car.position.x + 2.25, minZ: car.position.z - 1.1, maxZ: car.position.z + 1.1 };
    const cx = Math.max(b.minX, Math.min(player.x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(player.z, b.maxZ));
    const dx = player.x - cx, dz = player.z - cz;
    const d = Math.hypot(dx, dz);
    if (d < RADIUS) {
      if (d > 1e-5) { player.x = cx + dx / d * RADIUS; player.z = cz + dz / d * RADIUS; }
      else player.x = b.maxX + RADIUS;
    }
  }
}

/* ------------------------------------------------------------------ *
 *  Ovládání: klávesnice + myš (PC), dotyk (mobil)
 * ------------------------------------------------------------------ */
let started = false;
const keys = {};
window.addEventListener('keydown', (e) => { keys[e.code] = true; });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// Nasednutí a vystoupení z auta klávesou E.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyE' || e.repeat || !started) return;
  if (!driving) {
    const distance = Math.hypot(player.x - car.position.x, player.z - car.position.z);
    if (distance < 4.5) {
      driving = true;
      carSpeed = 0;
      carHeading = car.rotation.y;
      if (document.pointerLockElement !== canvas && !isTouch) canvas.requestPointerLock?.();
      hintEl.textContent = 'Řízení: W/S = plyn a brzda, A/D = zatáčení, E = vystoupit.';
      hintEl.classList.add('show');
      setTimeout(() => hintEl.classList.remove('show'), 4500);
    }
  } else {
    driving = false;
    carSpeed = 0;
    player.x = car.position.x - Math.cos(carHeading) * 3.2;
    player.z = car.position.z + Math.sin(carHeading) * 3.2;
    player.yaw = -carHeading - Math.PI / 2;
  }
});

function look(dx, dy, sens) {
  player.yaw -= dx * sens;
  player.pitch -= dy * sens;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch));
}

// myš s pointer lock (PC)
document.addEventListener('mousemove', (e) => {
  if (started && document.pointerLockElement === canvas) look(e.movementX, e.movementY, 0.0022);
});

// dotyk: levá půlka obrazovky = chůze (joystick), pravá půlka = rozhlížení
const stickBase = document.getElementById('stickBase');
const stickKnob = document.getElementById('stickKnob');
const STICK_MAX = 60;
const move = { x: 0, y: 0 };
let moveId = null;
let lookId = null;
let stickOrigin = { x: 0, y: 0 };
let lastLook = { x: 0, y: 0 };

canvas.addEventListener('pointerdown', (e) => {
  if (!started) return;

  if (e.pointerType === 'mouse') {
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    return;
  }

  canvas.setPointerCapture?.(e.pointerId);
  if (e.clientX < window.innerWidth / 2 && moveId === null) {
    moveId = e.pointerId;
    stickOrigin = { x: e.clientX, y: e.clientY };
    stickBase.style.left = e.clientX + 'px';
    stickBase.style.top = e.clientY + 'px';
    stickBase.style.display = 'block';
    stickKnob.style.transform = 'translate(0, 0)';
  } else if (e.clientX >= window.innerWidth / 2 && lookId === null) {
    lookId = e.pointerId;
    lastLook = { x: e.clientX, y: e.clientY };
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === moveId) {
    let dx = e.clientX - stickOrigin.x;
    let dy = e.clientY - stickOrigin.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_MAX) { dx = (dx / len) * STICK_MAX; dy = (dy / len) * STICK_MAX; }
    move.x = dx / STICK_MAX;
    move.y = dy / STICK_MAX;
    stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  } else if (e.pointerId === lookId) {
    look(e.clientX - lastLook.x, e.clientY - lastLook.y, 0.005);
    lastLook = { x: e.clientX, y: e.clientY };
  }
});

function endPointer(e) {
  if (e.pointerId === moveId) {
    moveId = null;
    move.x = 0;
    move.y = 0;
    stickBase.style.display = 'none';
  } else if (e.pointerId === lookId) {
    lookId = null;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// žádné kontextové menu, žádný pinch-zoom na iOS
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ------------------------------------------------------------------ *
 *  Úvodní obrazovka
 * ------------------------------------------------------------------ */
const startEl = document.getElementById('start');
const startBtn = document.getElementById('startBtn');
const howEl = document.getElementById('how');
const hintEl = document.getElementById('hint');

const HELP = isTouch
  ? 'Levý palec = chůze, pravý palec = rozhlížení. U auta stiskni E.'
  : 'WASD / šipky = chůze, Shift = běh, E = nasednout/vystoupit, myš = rozhlížení.';
howEl.textContent = HELP;

startBtn.disabled = false;
startBtn.textContent = 'Hrát';

startBtn.addEventListener('click', async () => {
  startEl.classList.add('hidden');
  started = true;

  if (isTouch) {
    try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch (_) { /* iOS apod. */ }
    try { await screen.orientation?.lock?.('landscape'); } catch (_) { /* nepodporováno */ }
  } else {
    canvas.requestPointerLock?.();
  }

  hintEl.textContent = HELP;
  hintEl.classList.add('show');
  setTimeout(() => hintEl.classList.remove('show'), 5000);
});

/* ------------------------------------------------------------------ *
 *  Hlavní smyčka
 * ------------------------------------------------------------------ */
let last = performance.now();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (started) {
    if (driving) {
      // Jednoduché řízení s akcelerací, brzděním a zatáčením.
      const throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      const steer = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
      if (throttle > 0) carSpeed = Math.min(CAR_MAX_SPEED, carSpeed + 10 * dt);
      else if (throttle < 0) carSpeed = Math.max(-CAR_REVERSE_SPEED, carSpeed - 13 * dt);
      else carSpeed *= Math.pow(0.975, dt * 60);
      if (Math.abs(carSpeed) < 0.08) carSpeed = 0;
      carHeading += steer * Math.min(Math.abs(carSpeed) / 8, 1) * 1.65 * dt * (carSpeed >= 0 ? 1 : -1);
      car.position.x += Math.cos(carHeading) * carSpeed * dt;
      car.position.z -= Math.sin(carHeading) * carSpeed * dt;
      car.position.x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, car.position.x));
      car.position.z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, car.position.z));
      car.rotation.y = carHeading;
      // Kamera jede za autem a dívá se na něj.
      const camDistance = 8;
      camera.position.set(car.position.x - Math.cos(carHeading) * camDistance, 4.2, car.position.z + Math.sin(carHeading) * camDistance);
      camera.lookAt(car.position.x, 1.0, car.position.z);
    } else {
      // vstup: klávesnice + joystick
      let strafe = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      let forward = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      strafe += move.x;
      forward -= move.y;
      const len = Math.hypot(strafe, forward);
      if (len > 1) { strafe /= len; forward /= len; }
      const speed = keys.ShiftLeft || keys.ShiftRight ? SPRINT : WALK;
      const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
      player.x += (cos * strafe - sin * forward) * speed * dt;
      player.z += (-sin * strafe - cos * forward) * speed * dt;
      player.x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, player.x));
      player.z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, player.z));
      resolveCollisions();
      const moving = Math.min(len, 1);
      player.bob += dt * 9 * moving;
      camera.position.y = EYE + Math.sin(player.bob) * 0.035 * moving;
      camera.position.x = player.x;
      camera.position.z = player.z;
      camera.rotation.y = player.yaw;
      camera.rotation.x = player.pitch;
    }
  } else {
    camera.position.y = EYE;
    camera.position.x = player.x;
    camera.position.z = player.z;
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
  }

  renderer.render(scene, camera);
}

renderer.setAnimationLoop(frame);

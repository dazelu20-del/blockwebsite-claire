// ---------- Basic setup ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 40, 110);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Lighting ----------
scene.add(new THREE.HemisphereLight(0xbfe3ff, 0x4a3c2a, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 0.9);
sun.position.set(60, 100, 40);
scene.add(sun);

// ---------- Block registry ----------
const BLOCK_COLORS = {
  grass: 0x5fb547,
  dirt: 0x8b5a2b,
  stone: 0x8c8c8c,
  wood: 0x6b4423,
  leaves: 0x2e8b2e,
  sand: 0xdfd1a0,
};
const BLOCK_TYPES = Object.keys(BLOCK_COLORS);
const CAPACITY = 40000;

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const meshes = {};
const instanceData = {};
const world = new Map(); // "x,y,z" -> { type, id }
const tmpMatrix = new THREE.Matrix4();

function key(x, y, z) {
  return x + "," + y + "," + z;
}

for (const type of BLOCK_TYPES) {
  const mat = new THREE.MeshLambertMaterial({ color: BLOCK_COLORS[type] });
  const mesh = new THREE.InstancedMesh(boxGeo, mat, CAPACITY);
  mesh.count = 0;
  mesh.userData.type = type;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  meshes[type] = mesh;
  instanceData[type] = { positions: new Array(CAPACITY).fill(null), count: 0 };
}

function addBlock(type, x, y, z) {
  const k = key(x, y, z);
  if (world.has(k)) return;
  const data = instanceData[type];
  if (data.count >= CAPACITY) return;
  const id = data.count++;
  tmpMatrix.makeTranslation(x + 0.5, y + 0.5, z + 0.5);
  meshes[type].setMatrixAt(id, tmpMatrix);
  meshes[type].instanceMatrix.needsUpdate = true;
  meshes[type].count = data.count;
  data.positions[id] = { x, y, z };
  world.set(k, { type, id });
}

function removeBlock(x, y, z) {
  const k = key(x, y, z);
  const entry = world.get(k);
  if (!entry) return;
  const { type, id } = entry;
  const data = instanceData[type];
  const lastId = data.count - 1;
  if (id !== lastId) {
    const lastPos = data.positions[lastId];
    tmpMatrix.makeTranslation(lastPos.x + 0.5, lastPos.y + 0.5, lastPos.z + 0.5);
    meshes[type].setMatrixAt(id, tmpMatrix);
    data.positions[id] = lastPos;
    world.set(key(lastPos.x, lastPos.y, lastPos.z), { type, id });
  }
  data.positions[lastId] = null;
  data.count = lastId;
  meshes[type].count = data.count;
  meshes[type].instanceMatrix.needsUpdate = true;
  world.delete(k);
}

function isSolid(x, y, z) {
  return world.has(key(Math.floor(x), Math.floor(y), Math.floor(z)));
}

// ---------- Terrain generation ----------
function heightAt(x, z) {
  return Math.floor(
    4 + Math.sin(x * 0.15) * 2 + Math.cos(z * 0.15) * 2 + Math.sin((x + z) * 0.08) * 1.5
  );
}

function plantTree(x, y, z) {
  const trunkHeight = 3 + Math.floor(Math.random() * 2);
  for (let i = 0; i < trunkHeight; i++) addBlock("wood", x, y + i, z);
  const topY = y + trunkHeight;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      for (let dy = -1; dy <= 1; dy++) {
        addBlock("leaves", x + dx, topY + dy, z + dz);
      }
    }
  }
}

const WORLD_RADIUS = 24;
for (let x = -WORLD_RADIUS; x <= WORLD_RADIUS; x++) {
  for (let z = -WORLD_RADIUS; z <= WORLD_RADIUS; z++) {
    const h = heightAt(x, z);
    for (let y = 0; y <= h; y++) {
      let type;
      if (y === h) type = "grass";
      else if (y >= h - 2) type = "dirt";
      else type = "stone";
      addBlock(type, x, y, z);
    }
    if (Math.hypot(x, z) > 6 && Math.random() < 0.008) {
      plantTree(x, h + 1, z);
    }
  }
}

// ---------- Player ----------
const player = {
  x: 0.5,
  y: heightAt(0, 0) + 2,
  z: 0.5,
  vy: 0,
  yaw: 0,
  pitch: 0,
  onGround: false,
  height: 1.8,
  radius: 0.3,
  eye: 1.6,
};

const keysDown = {};
let selectedBlock = "grass";

document.querySelectorAll(".slot").forEach((slot, i) => {
  slot.addEventListener("click", () => selectSlot(slot.dataset.block));
});
function selectSlot(type) {
  selectedBlock = type;
  document.querySelectorAll(".slot").forEach((s) => {
    s.classList.toggle("active", s.dataset.block === type);
  });
}
const slotKeys = ["grass", "dirt", "stone", "wood", "leaves", "sand"];

window.addEventListener("keydown", (e) => {
  keysDown[e.code] = true;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= slotKeys.length) selectSlot(slotKeys[n - 1]);
});
window.addEventListener("keyup", (e) => {
  keysDown[e.code] = false;
});

// ---------- Pointer lock + mouse look ----------
const overlay = document.getElementById("overlay");
const canvas = renderer.domElement;

overlay.addEventListener("click", () => {
  canvas.requestPointerLock();
});

document.addEventListener("pointerlockchange", () => {
  overlay.classList.toggle("hidden", document.pointerLockElement === canvas);
});

document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas) return;
  const sensitivity = 0.0022;
  player.yaw -= e.movementX * sensitivity;
  player.pitch -= e.movementY * sensitivity;
  const limit = Math.PI / 2 - 0.05;
  player.pitch = Math.max(-limit, Math.min(limit, player.pitch));
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());

const raycaster = new THREE.Raycaster();
raycaster.far = 8;
const meshList = Object.values(meshes);
const centerCoords = new THREE.Vector2(0, 0);

canvas.addEventListener("mousedown", (e) => {
  if (document.pointerLockElement !== canvas) return;
  raycaster.setFromCamera(centerCoords, camera);
  const hits = raycaster.intersectObjects(meshList);
  if (hits.length === 0) return;
  const hit = hits[0];
  const type = hit.object.userData.type;
  const pos = instanceData[type].positions[hit.instanceId];
  if (!pos) return;

  if (e.button === 0) {
    // break
    removeBlock(pos.x, pos.y, pos.z);
  } else if (e.button === 2) {
    // place, offset by face normal
    const n = hit.face.normal;
    const nx = pos.x + Math.round(n.x);
    const ny = pos.y + Math.round(n.y);
    const nz = pos.z + Math.round(n.z);
    const dx = nx + 0.5 - player.x;
    const dy = ny + 0.5 - player.y;
    const dz = nz + 0.5 - player.z;
    const tooClose = Math.abs(dx) < player.radius + 0.5 &&
      Math.abs(dz) < player.radius + 0.5 &&
      dy > -player.height && dy < 0.5;
    if (!tooClose) addBlock(selectedBlock, nx, ny, nz);
  }
});

// ---------- Physics / movement ----------
function collides(x, y, z) {
  const r = player.radius;
  const xs = [x - r, x + r];
  const zs = [z - r, z + r];
  const ys = [y + 0.05, y + player.height - 0.05];
  for (const cx of xs) {
    for (const cz of zs) {
      for (const cy of ys) {
        if (isSolid(cx, cy, cz)) return true;
      }
    }
  }
  return false;
}

const GRAVITY = -22;
const JUMP_SPEED = 8.5;
const MOVE_SPEED = 6;

function updatePlayer(dt) {
  const forward = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.sin(player.yaw + Math.PI / 2), 0, Math.cos(player.yaw + Math.PI / 2));

  let moveX = 0, moveZ = 0;
  if (keysDown["KeyW"]) { moveX -= forward.x; moveZ -= forward.z; }
  if (keysDown["KeyS"]) { moveX += forward.x; moveZ += forward.z; }
  if (keysDown["KeyA"]) { moveX -= right.x; moveZ -= right.z; }
  if (keysDown["KeyD"]) { moveX += right.x; moveZ += right.z; }

  const len = Math.hypot(moveX, moveZ);
  if (len > 0) { moveX /= len; moveZ /= len; }

  const newX = player.x + moveX * MOVE_SPEED * dt;
  if (!collides(newX, player.y, player.z)) player.x = newX;

  const newZ = player.z + moveZ * MOVE_SPEED * dt;
  if (!collides(player.x, player.y, newZ)) player.z = newZ;

  if (keysDown["Space"] && player.onGround) {
    player.vy = JUMP_SPEED;
    player.onGround = false;
  }

  player.vy += GRAVITY * dt;
  let newY = player.y + player.vy * dt;

  if (player.vy < 0) {
    if (collides(player.x, newY, player.z)) {
      newY = Math.floor(player.y);
      player.vy = 0;
      player.onGround = true;
    } else {
      player.onGround = false;
    }
  } else if (player.vy > 0) {
    if (collides(player.x, newY, player.z)) {
      player.vy = 0;
    }
  }
  player.y = newY;

  if (player.y < -20) {
    player.y = heightAt(0, 0) + 2;
    player.vy = 0;
  }

  camera.position.set(player.x, player.y + player.eye, player.z);
  camera.rotation.order = "YXZ";
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
}

// ---------- Main loop ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  updatePlayer(dt);
  renderer.render(scene, camera);
}
animate();

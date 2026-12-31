// NEARVOLT EV cinematic intro: the whole 10 s film as a deterministic function of time.
// Rendered offline by render.mjs (headless Chromium), never on the website. Everything here is original
// geometry except the licensed concept car already used by the site's hero (public/models/ev-concept.glb).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadCar } from '../../../src/three/car';
import { createConnectorMaterials } from '../../../src/three/connector';
import { GROUND_FRAG, GROUND_VERT, CITY_FRAG, CITY_VERT, SKY_FRAG, SKY_VERT, FINAL_FRAG, ACC_FRAG, QUAD_VERT } from './shaders';
import { drawBrand } from './brand';
import { clamp, coastX, mix, ROADS, routePoint, smooth } from './layout';

export const DURATION = 10;
export type Options = { width: number; height: number; samples: number; quality: 'high' | 'medium' };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const EMERALD = '#19c67e';
const CYAN = '#2fb4f0';

// ---- choreography ---------------------------------------------------------
const STOP_Z = 0; // where the car comes to rest, beside the charger
const T_BRAKE = 4.0;
const T_STOP = 6.35;
const SPEED = 12.5;
/** Car position along the road: constant speed, then a smooth stop. */
function carState(t: number) {
  const D = T_STOP - T_BRAKE;
  const u = clamp((t - T_BRAKE) / D);
  // speed = SPEED * (1 - smoothstep(u)); its integral is u - u^3 + u^4 / 2
  const brakeDist = SPEED * D * 0.5;
  const z = t < T_BRAKE ? STOP_Z - brakeDist - SPEED * (T_BRAKE - t) : STOP_Z - brakeDist + SPEED * D * (u - u ** 3 + u ** 4 / 2);
  const lat = (zz: number) => mix(2.05, 5.35, smooth(clamp((zz + 13.5) / 12.5)));
  const x = lat(z);
  const yaw = Math.atan2(lat(z + 0.6) - lat(z - 0.6), 1.2);
  return { x, z, yaw, speed: SPEED * (1 - smooth(u)) };
}
export const CHARGER = V(7.55, 0, 0.75);

type Key = { t: number; p: THREE.Vector3; l: THREE.Vector3; fov: number };
/** Catmull-Rom through camera keys (non-uniform in time, so there are no velocity jumps). */
function sampleKeys(keys: Key[], t: number) {
  const n = keys.length;
  let i = 0;
  while (i < n - 2 && t > keys[i + 1].t) i++;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(n - 1, i + 2)];
  const h = c.t - b.t;
  const u = clamp((t - b.t) / h);
  const u2 = u * u, u3 = u2 * u;
  const herm = (pa: number, pb: number, pc: number, pd: number) => {
    const m1 = i === 0 ? (pc - pb) / h : (pc - pa) / (c.t - a.t);
    const m2 = i === n - 2 ? 0 : (pd - pb) / (d.t - b.t);
    return (2 * u3 - 3 * u2 + 1) * pb + (u3 - 2 * u2 + u) * h * m1 + (-2 * u3 + 3 * u2) * pc + (u3 - u2) * h * m2;
  };
  const vec = (k: 'p' | 'l') => V(herm(a[k].x, b[k].x, c[k].x, d[k].x), herm(a[k].y, b[k].y, c[k].y, d[k].y), herm(a[k].z, b[k].z, c[k].z, d[k].z));
  return { p: vec('p'), l: vec('l'), fov: herm(a.fov, b.fov, c.fov, d.fov) };
}

// ---- scene pieces ---------------------------------------------------------
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function palmGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const top = V(0.55, 6.2, 0.1);
  const curve = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(0.05, 3.4, 0), top);
  const trunk = new THREE.TubeGeometry(curve, 12, 0.11, 7).toNonIndexed();
  trunk.deleteAttribute('uv');
  parts.push(trunk);
  const pos: number[] = [];
  const r = rng(7);
  for (let f = 0; f < 13; f++) {
    const az = (f / 13) * Math.PI * 2 + r() * 0.35;
    const lift = 0.35 + r() * 0.75;
    const len = 2.5 + r() * 0.8;
    const dir = V(Math.cos(az), 0, Math.sin(az));
    const side = V(-dir.z, 0, dir.x);
    const at = (s: number) => top.clone().addScaledVector(dir, len * s).add(V(0, lift * s * 1.6 - 2.3 * s * s, 0));
    for (let k = 1; k <= 20; k++) {
      const s = k / 20;
      const a = at(s), b = at(Math.min(1, s + 0.035));
      const L = 0.62 * Math.sin(Math.PI * Math.min(1, s * 0.86 + 0.12)) + 0.05;
      for (const sg of [-1, 1]) {
        const tip = a.clone().addScaledVector(side, sg * L).addScaledVector(dir, L * 0.55).add(V(0, -L * 0.5, 0));
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, tip.x, tip.y, tip.z);
      }
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.computeVertexNormals();
  parts.push(leaves);
  return mergeGeometries(parts)!;
}

function softDisc(inner = 0.0) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(inner, 'rgba(255,255,255,1)');
  for (let i = 1; i <= 8; i++) gr.addColorStop(inner + ((1 - inner) * i) / 8, `rgba(255,255,255,${(1 - i / 8) ** 2.2})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A lit room behind curtains, for the windows of the home. */
function roomTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const a = g.createLinearGradient(0, 0, 0, 512);
  a.addColorStop(0, '#ffc786');
  a.addColorStop(0.55, '#e8924a');
  a.addColorStop(1, '#7a4220');
  g.fillStyle = a;
  g.fillRect(0, 0, 512, 512);
  const l = g.createRadialGradient(300, 150, 0, 300, 150, 260);
  l.addColorStop(0, 'rgba(255,236,200,.95)');
  l.addColorStop(1, 'rgba(255,200,130,0)');
  g.fillStyle = l;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = 'rgba(70,34,14,.75)'; // sofa, plant and shelf silhouettes
  g.beginPath();
  g.roundRect(150, 372, 230, 90, 24);
  g.fill();
  g.fillRect(0, 456, 512, 56);
  g.fillRect(400, 210, 60, 250);
  for (const [x0, w] of [[0, 96], [428, 84]] as const)
    for (let i = 0; i < 8; i++) {
      const s = g.createLinearGradient(x0 + (i * w) / 8, 0, x0 + ((i + 1) * w) / 8, 0);
      s.addColorStop(0, 'rgba(255,226,190,.85)');
      s.addColorStop(1, 'rgba(150,92,52,.85)');
      g.fillStyle = s;
      g.fillRect(x0 + (i * w) / 8, 0, w / 8 + 1, 512);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function batteryTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.lineWidth = 13;
  g.strokeStyle = '#fff';
  g.beginPath();
  g.roundRect(70, 62, 330, 132, 34);
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(414, 102, 20, 52, 8);
  g.fill();
  g.beginPath();
  g.roundRect(94, 86, 44, 84, 14);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return t;
}

/** Glowing ribbon along a polyline on the ground; `uHead` draws it on, a pulse runs along it. */
function ribbon(points: THREE.Vector3[], width: number, segments: number) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const len = curve.getLength();
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = curve.getPointAt(u), tan = curve.getTangentAt(u);
    const n = V(tan.z, 0, -tan.x).normalize();
    for (const s of [-1, 1]) {
      pos.push(p.x + (n.x * s * width) / 2, p.y, p.z + (n.z * s * width) / 2);
      uv.push(u * len, s);
    }
    if (i < segments) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return { geometry: g, length: len };
}
const RIBBON_FRAG = /* glsl */ `
  uniform vec3 uA; uniform vec3 uB; uniform float uLen, uHead, uTail, uPulse, uPulseLen, uGain, uBase, uWide;
  varying vec2 vUv;
  void main() {
    float across = clamp(abs(vUv.y) / uWide, 0.0, 1.0);
    float core = (1.0 - smoothstep(0.12, 0.34, across));
    float halo = pow(1.0 - across, 3.0) * 0.35;
    float on = (1.0 - smoothstep(uHead - 1.5, uHead, vUv.x)) * smoothstep(uTail - 1.5, uTail, vUv.x);
    float d = uPulse - vUv.x;
    float pulse = d > 0.0 ? exp(-d / uPulseLen) : exp(d / 0.35);
    vec3 col = mix(uA, uB, clamp(vUv.x / uLen, 0.0, 1.0));
    float k = (core + halo) * on * (uBase + pulse * 2.2);
    gl_FragColor = vec4(col * k * uGain + vec3(1.0) * core * on * pulse * 0.35 * uGain, 1.0);
  }`;
const RIBBON_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
function ribbonMaterial(a: string, b: string, len: number) {
  return new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uA: { value: C(a) }, uB: { value: C(b) }, uLen: { value: len }, uHead: { value: 0 }, uTail: { value: 0 }, uPulse: { value: -10 }, uPulseLen: { value: 4 }, uGain: { value: 1 }, uBase: { value: 0.5 }, uWide: { value: 1 } },
  });
}

export async function createFilm(canvas: HTMLCanvasElement, o: Options, assets: { car: string; symbol: string }) {
  const { width: W, height: H } = o;
  const high = o.quality === 'high';
  const portrait = H > W;
  const gl = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  gl.setPixelRatio(1);
  gl.setSize(W, H, false);
  gl.toneMapping = THREE.NoToneMapping;
  gl.outputColorSpace = THREE.LinearSRGBColorSpace;
  gl.autoClear = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 1600);

  // sky ------------------------------------------------------------------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, uniforms: { uK: { value: 1 } } }));
  scene.add(sky);
  const fog = { uFog: { value: 0.012 }, uFogCol: { value: C('#071a2b', 0.55) } };

  // ground: road, footpaths, beach, sea, driveway in one shader ----------------
  const reflRT = new THREE.WebGLRenderTarget(Math.round(W / (high ? 2 : 3)), Math.round(H / (high ? 2 : 3)), { type: THREE.HalfFloatType, generateMipmaps: false });
  const gu = {
    ...fog,
    uRefl: { value: reflRT.texture },
    uReflMat: { value: new THREE.Matrix4() },
    uReflK: { value: 1 },
    uCar: { value: new THREE.Vector4() },
    uCarDir: { value: new THREE.Vector2(0, 1) },
    uHead: { value: 1 },
    uGlow: { value: new THREE.Color() },
    uCharger: { value: CHARGER },
    uChargerK: { value: 0 },
    uAerial: { value: 0 },
    uCam: { value: V() },
    uTime: { value: 0 },
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 120, 120).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, uniforms: gu }));
  scene.add(ground);

  // street lamps ---------------------------------------------------------
  const lampGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.05, 0.085, 7.2, 8).translate(0, 3.6, 0).toNonIndexed(),
    new THREE.BoxGeometry(1.9, 0.06, 0.08).translate(-0.9, 7.2, 0).toNonIndexed(),
  ])!;
  const headGeo = new RoundedBoxGeometry(0.75, 0.07, 0.24, 2, 0.03).translate(-1.75, 7.14, 0);
  const dark = new THREE.MeshStandardMaterial({ color: '#0d161c', roughness: 0.6, metalness: 0.4 });
  const lampMat = new THREE.MeshBasicMaterial({ color: C('#ffe3bd', portrait ? 1.3 : 5) });
  const lampColor = lampMat.color.clone(); // dimmer in the upright cut, where lamps leave through the side of the frame
  const nL = 22;
  const lamps = new THREE.InstancedMesh(lampGeo, dark, nL * 2);
  const heads = new THREE.InstancedMesh(headGeo, lampMat, nL * 2);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nL; i++) {
    const z = (i - 8) * 26 + 13;
    m4.makeTranslation(6.1, 0, z);
    lamps.setMatrixAt(i, m4);
    heads.setMatrixAt(i, m4);
    // the camera travels on the beach side: no poles where they would whip through the frame
    if (z > -62 && z < 24) m4.makeScale(0, 0, 0);
    else m4.makeRotationY(Math.PI).setPosition(-6.1, 0, z);
    lamps.setMatrixAt(i + nL, m4);
    heads.setMatrixAt(i + nL, m4);
  }
  lamps.frustumCulled = heads.frustumCulled = false;
  scene.add(lamps, heads);

  // palms along the beach side ---------------------------------------------
  const palmMat = new THREE.MeshStandardMaterial({ color: '#12322a', roughness: 0.7, side: THREE.DoubleSide });
  const nP = 46;
  const palms = new THREE.InstancedMesh(palmGeometry(), palmMat, nP);
  const rp = rng(31);
  for (let i = 0; i < nP; i++) {
    const beach = i % 4 !== 3;
    const z = (i - 14) * 6.4 + rp() * 3;
    let x = beach ? -8.2 - rp() * 3.2 : 9 + rp() * 1.5;
    if (!beach && z > -14 && z < 26) x = 27 + rp() * 6;
    if (beach && z > -62 && z < 24) x -= 6;
    const s = 0.85 + rp() * 0.5;
    m4.compose(V(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rp() * 6.28, 0)), V(s, s * (0.9 + rp() * 0.3), s));
    palms.setMatrixAt(i, m4);
  }
  palms.frustumCulled = false;
  scene.add(palms);

  // the city: instanced blocks with lit windows ----------------------------
  const rc = rng(97);
  const blocks: { x: number; z: number; w: number; d: number; h: number; s: number }[] = [];
  for (let gx = -1; gx < 32; gx++)
    for (let gz = -34; gz < 46; gz++) {
      const x = 32 + gx * 12.5 + rc() * 3, z = gz * 12.5 + rc() * 3;
      const r1 = rc(), r2 = rc(), r3 = rc(), r4 = rc(), r5 = rc();
      if (r1 < 0.12 || gx % 5 === 4 || ((gz % 5) + 5) % 5 === 4) continue; // gaps and side streets
      if (gx < 2 && z > -16 && z < 24) continue; // the garden round the home
      if (ROADS.some((r) => r.slice(1).some((b, i) => segDist(x, z, r[i], b) < 8.5))) continue;
      const near = Math.exp(-(((x - 170) / 80) ** 2) - ((z - 40) / 130) ** 2);
      blocks.push({ x, z, w: 6 + r2 * 4.5, d: 6 + r3 * 4.5, h: 3.4 + r4 * 6.5 + near * r5 * 32 + (gx > 5 && r5 > 0.88 ? 12 : 0), s: rc() });
    }
  const cityMat = new THREE.ShaderMaterial({ vertexShader: CITY_VERT, fragmentShader: CITY_FRAG, uniforms: { ...fog, uAerial: gu.uAerial, uCam: gu.uCam } });
  const cityGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  cityGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(blocks.map((b) => b.s)), 1));
  const city = new THREE.InstancedMesh(cityGeo, cityMat, blocks.length);
  blocks.forEach((b, i) => city.setMatrixAt(i, m4.compose(V(b.x, 0, b.z), new THREE.Quaternion(), V(b.w, b.h, b.d))));
  city.frustumCulled = false;
  scene.add(city);

  // hills: the ridge behind the city and the headland to the south -----------
  const hillGeo = new THREE.PlaneGeometry(1, 1, 90, 24).rotateX(-Math.PI / 2);
  const hillMat = new THREE.MeshBasicMaterial({ color: C('#06131d', 0.75) });
  const hill = (x: number, z: number, w: number, d: number, h: number, seed: number) => {
    const g = hillGeo.clone();
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, v = p.getZ(i) * 2;
      const e = Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v);
      p.setY(i, e * (0.65 + 0.2 * Math.sin(u * 5 + seed) + 0.12 * Math.sin(u * 11 + seed * 3 + v * 4)));
    }
    const m = new THREE.Mesh(g, hillMat);
    m.position.set(x, -0.5, z);
    m.scale.set(w, h, d);
    scene.add(m);
    return m;
  };
  const hills = [hill(150, 560, 620, 260, 105, 1), hill(560, 260, 260, 700, 120, 2), hill(-20, 700, 300, 260, 70, 4)];

  // the host's home ---------------------------------------------------------
  const home = new THREE.Group();
  home.position.set(0, 0, 0);
  const wall = new THREE.MeshStandardMaterial({ color: '#8d9a9b', roughness: 0.85 });
  const stone = new THREE.MeshStandardMaterial({ color: '#39474c', roughness: 0.8 });
  const wood = new THREE.MeshStandardMaterial({ color: '#5a3d28', roughness: 0.6 });
  const room = roomTexture();
  const warm = new THREE.MeshBasicMaterial({ map: room, color: C('#ffffff', 0.95) });
  const warmDim = new THREE.MeshBasicMaterial({ map: room, color: C('#ffdcc0', 0.38) });
  const led = new THREE.MeshBasicMaterial({ color: C(EMERALD, 1.1) });
  const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    home.add(b);
    return b;
  };
  const X0 = 13; // facade
  box(wall, 9, 3.2, 13, X0 + 4.5, 1.6, 3.5);
  box(wall, 9.6, 3.1, 9, X0 + 3.6, 4.95, 5.2);
  box(stone, 0.3, 3.2, 3.2, X0 - 0.12, 1.6, -1.2);
  box(stone, 11, 0.26, 14.4, X0 + 3.6, 3.32, 3.4); // slab
  box(stone, 11, 0.24, 10.2, X0 + 3.4, 6.62, 5.2); // roof
  box(led, 0.05, 0.05, 14.4, X0 - 1.93, 3.3, 3.4);
  box(warm, 0.06, 2.1, 3.6, X0 - 0.03, 1.45, 3.2);
  box(warmDim, 0.06, 2.1, 1.6, X0 - 0.03, 1.45, 7.4);
  box(wood, 0.1, 2.3, 1.15, X0 - 0.05, 1.15, 0.9);
  box(warm, 0.06, 1.7, 2.6, X0 - 1.23, 5.0, 3.4);
  box(warmDim, 0.06, 1.7, 1.9, X0 - 1.23, 5.0, 7.4);
  for (const z of [2.0, 3.2, 4.4]) box(dark, 0.09, 2.1, 0.06, X0 - 0.06, 1.45, z);
  for (const z of [2.75, 4.05]) box(dark, 0.09, 1.7, 0.05, X0 - 1.26, 5.0, z);
  box(dark, 0.09, 0.05, 3.6, X0 - 0.06, 1.9, 3.2);
  // balcony glass and compound wall
  const pane = new THREE.MeshStandardMaterial({ color: '#9ad7d0', roughness: 0.1, transparent: true, opacity: 0.18 });
  box(pane, 0.04, 0.9, 10, X0 - 1.85, 3.95, 5.2);
  box(stone, 0.25, 1.15, 9, 8.6, 0.57, 10.6);
  box(led, 0.04, 0.03, 9, 8.46, 1.1, 10.6);
  box(stone, 0.25, 1.15, 10, 8.6, 0.57, -12.5);
  // carport over the charging bay
  box(stone, 5.4, 0.16, 7.6, 7.0, 3.3, 0.4);
  box(led, 5.3, 0.03, 0.05, 7.0, 3.2, -3.37);
  box(led, 0.05, 0.03, 7.5, 4.32, 3.2, 0.4);
  for (const z of [-3.1, 3.9]) box(dark, 0.12, 3.3, 0.12, 9.4, 1.65, z);
  const down = new THREE.MeshBasicMaterial({ color: C('#d8fff0', 1.5) });
  for (const z of [-1.6, 0.6, 2.8]) box(down, 0.5, 0.03, 0.14, 6.6, 3.2, z);
  scene.add(home);

  // the charging point: a plain pillar with the brand symbol, no numbers ------
  const charger = new THREE.Group();
  const shell = new THREE.MeshPhysicalMaterial({ color: '#e6f1ec', roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08 });
  const face = new THREE.MeshPhysicalMaterial({ color: '#07130f', roughness: 0.12, metalness: 0.2, clearcoat: 1 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(g, m);
    b.position.set(x, y, z);
    charger.add(b);
    return b;
  };
  add(new RoundedBoxGeometry(0.62, 0.08, 0.46, 3, 0.03), stone, 0, 0.04, 0);
  add(new RoundedBoxGeometry(0.46, 1.62, 0.28, 6, 0.1), shell, 0, 0.88, 0);
  add(new RoundedBoxGeometry(0.36, 1.2, 0.02, 4, 0.05), face, 0, 1.0, 0.14);
  const ringMat = new THREE.MeshBasicMaterial({ color: C(EMERALD, 1) });
  const barL = add(new RoundedBoxGeometry(0.018, 1.36, 0.02, 2, 0.008), ringMat, -0.212, 0.92, 0.128);
  const barR = add(new RoundedBoxGeometry(0.018, 1.36, 0.02, 2, 0.008), ringMat, 0.212, 0.92, 0.128);
  barL.name = barR.name = 'bar';
  const symbolImg = new Image();
  symbolImg.src = assets.symbol;
  await symbolImg.decode();
  const symTex = new THREE.Texture(symbolImg);
  symTex.colorSpace = THREE.SRGBColorSpace;
  symTex.anisotropy = 8;
  symTex.needsUpdate = true;
  add(new THREE.PlaneGeometry(0.2, 0.2 * (1024 / 856)), new THREE.MeshBasicMaterial({ map: symTex, transparent: true, color: C('#ffffff', 1.0) }), 0, 1.3, 0.152);
  const cableMat = new THREE.MeshStandardMaterial({ color: '#0c1b18', roughness: 0.5 });
  charger.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.24, 1.3, 0), V(0.42, 1.0, 0.03), V(0.4, 0.45, 0.05), V(0.3, 0.42, 0.06), V(0.27, 0.8, 0.03), V(0.25, 0.98, 0)]), 40, 0.017, 8), cableMat));
  charger.position.copy(CHARGER);
  charger.rotation.y = -Math.PI * 0.74; // turned towards the arriving car and the camera
  scene.add(charger);
  const chargerLight = new THREE.PointLight(C('#5dffc0'), 0, 14, 1.8);
  chargerLight.position.set(CHARGER.x - 0.7, 1.6, CHARGER.z - 0.7);
  scene.add(chargerLight);
  const houseLight = new THREE.PointLight(C('#ffb878'), 9, 18, 1.7);
  houseLight.position.set(10.6, 2.4, 4.2);
  scene.add(houseLight);
  scene.add(new THREE.HemisphereLight(C('#3a6ea0'), C('#06131a'), 0.35));
  const moon = new THREE.DirectionalLight(C('#8fc4ff'), 0.5);
  moon.position.set(-60, 60, 80);
  scene.add(moon);

  // the car -----------------------------------------------------------------
  const rig = await loadCar(assets.car, createConnectorMaterials());
  const car = rig.group;
  rig.paint.color.set('#dfe9e8');
  rig.paint.metalness = 0.62;
  rig.paint.roughness = 0.26;
  const lightsMats: { m: THREE.MeshStandardMaterial; k: number; c: THREE.Color }[] = [];
  car.traverse((x) => {
    const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.name || lightsMats.some((l) => l.m === m)) return;
    if (/Headlight/.test(m.name)) lightsMats.push({ m, k: 3.2, c: C('#dff2ff') });
    if (/Brakelight/.test(m.name)) lightsMats.push({ m, k: 1.6, c: C('#ff2418') });
  });
  for (const l of lightsMats) {
    l.m.emissive = l.c;
    l.m.emissiveMap = null;
    l.m.needsUpdate = true;
  }
  // the model is parked with its front wheels turned: straighten them, then stand the tyres exactly on the road
  const AXLE = V(1, 0, 0), UPRIGHT = V(0, 0, 1), qSteer = new THREE.Quaternion();
  for (const w of rig.wheels) w.quaternion.identity();
  car.updateMatrixWorld(true);
  const tyreBox = new THREE.Box3().setFromObject(rig.wheels[0], true);
  const tyre = (tyreBox.max.y - tyreBox.min.y) / 2;
  car.children[0].position.y -= tyreBox.min.y;
  rig.paint.normalScale.set(0.06, 0.06); // no glittering flakes: they would shimmer in motion
  scene.add(car);
  const disc = softDisc();
  const flat = (w: number, h: number, mat: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), mat);
    b.position.y = 0.012;
    return b;
  };
  const shadow = flat(2.55, 5.5, new THREE.MeshBasicMaterial({ map: softDisc(0.5), color: '#000', transparent: true, opacity: 0.9, depthWrite: false }));
  shadow.renderOrder = 3;
  car.add(shadow);
  const under = new THREE.MeshBasicMaterial({ map: disc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const underGlow = flat(4.6, 7.6, under);
  underGlow.position.y = 0.016;
  car.add(underGlow);
  // where each tyre meets the road
  const contacts = rig.wheels.map((w) => {
    const c = flat(0.62, 1.05, new THREE.MeshBasicMaterial({ map: softDisc(0.4), color: '#000', transparent: true, opacity: 0.97, depthWrite: false }));
    const p = w.getWorldPosition(V());
    c.position.set(p.x, 0.02, p.z);
    c.renderOrder = 4;
    car.add(c);
    return c;
  });
  // light beams from the headlights
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 p=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-p.xyz; gl_Position=projectionMatrix*p; }`,
    fragmentShader: `uniform float uK; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float e=pow(max(abs(dot(normalize(vN),normalize(vV))),1e-4),2.2); float a=pow(max(vUv.y,1e-4),2.6); gl_FragColor=vec4(vec3(.62,.85,1.)*e*a*uK*.035,1.); }`,
  });
  for (const s of [-1, 1]) {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 1.35, 7, 40, 1, true).translate(0, -3.5, 0).rotateX(-Math.PI / 2), beamMat);
    cone.position.set(s * 0.72, 0.64, 2.05);
    cone.rotation.x = 0.05;
    car.add(cone);
  }
  const batMat = new THREE.MeshBasicMaterial({ map: batteryTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const battery = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), batMat);
  scene.add(battery);

  // energy route to the charger ------------------------------------------------
  const routePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 60; i++) routePts.push(V(...routePoint(i / 60)));
  const route = ribbon(routePts, 0.78, 500);
  const routeMat = ribbonMaterial(EMERALD, CYAN, route.length);
  const routeMesh = new THREE.Mesh(route.geometry, routeMat);
  scene.add(routeMesh);
  const pulseSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: disc, color: C('#9dffd8', 1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(pulseSprite);
  const routeCurve = new THREE.CatmullRomCurve3(routePts, false, 'centripetal');
  const zToLen = (z: number) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (routeCurve.getPointAt(mid).z < z) lo = mid;
      else hi = mid;
    }
    return lo * route.length;
  };

  // network seen from above ------------------------------------------------------
  const net = ROADS.map((pts, i) => {
    const r = ribbon(pts.map((p) => V(p[0], 1.2, p[1])), i < 2 ? 5.4 : 4.2, 160);
    const m = ribbonMaterial(i % 2 ? CYAN : EMERALD, i % 2 ? EMERALD : CYAN, r.length);
    const mesh = new THREE.Mesh(r.geometry, m);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, m, len: r.length, i };
  });
  // soft light where roads cross: decoration, not station markers
  const beacon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: disc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: C(EMERALD, 1.2) }));
  beacon.position.set(CHARGER.x, 1.6, CHARGER.z);
  scene.add(beacon);

  // live reflections on the bodywork ------------------------------------------------
  const cubeRT = new THREE.WebGLCubeRenderTarget(high ? 256 : 128, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.5, 400, cubeRT);
  scene.add(cube);
  const pmrem = new THREE.PMREMGenerator(gl);
  // studio strips that only the car's reflections see: they shape the bodywork like a photo rig
  const rigLights = new THREE.Group();
  const strip = (w: number, h: number, x: number, y: number, z: number, col: string, k: number) => {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: C(col, k), side: THREE.DoubleSide }));
    s.position.set(x, y, z);
    s.lookAt(0, 0.6, 0);
    rigLights.add(s);
  };
  strip(1.2, 9, -7, 5.2, 0, '#bfe4ff', 1.5);
  strip(9, 1.0, 0, 6.5, 6.5, '#d8fff2', 1.2);
  strip(0.7, 8, 7, 3.4, -1, '#7ff0c4', 0.9);
  rigLights.children[0].rotateZ(Math.PI / 2);
  scene.add(rigLights);
  let envRT: THREE.WebGLRenderTarget | null = null;

  // post ----------------------------------------------------------------------------
  const rtOpt = { type: THREE.HalfFloatType, depthBuffer: true, samples: o.samples === 1 ? 4 : 0 } as const;
  const sceneRT = new THREE.WebGLRenderTarget(W, H, rtOpt);
  const accRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });
  const outRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });
  const accMat = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: ACC_FRAG, uniforms: { tMap: { value: null }, uW: { value: 1 } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false });
  const accQuad = new FullScreenQuad(accMat);
  const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), high ? 0.42 : 0.28, 0.75, 0.9);
  bloom.setSize(W / 2, H / 2);
  bloom.renderToScreen = false;
  const finalMat = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: FINAL_FRAG, uniforms: { tMap: { value: null }, uExp: { value: 1 }, uNavy: { value: 0 }, uAspect: { value: W / H }, uSeed: { value: 0 }, uFocus: { value: new THREE.Vector3(0.5, 0.5, 0) } }, depthTest: false, depthWrite: false });
  const finalQuad = new FullScreenQuad(finalMat);

  // camera ----------------------------------------------------------------------------
  // S2/S3 keys are relative to the car, S4 lifts off from there in world space
  const pf = portrait ? 1.3 : 1;
  const follow: Key[] = [
    { t: 1.4, p: V(-3.4 * pf, 0.75, 8.6 * pf), l: V(0.1, 0.75, 0.6), fov: 34 },
    { t: 2.4, p: V(-4.6 * pf, 0.95, 6.2 * pf), l: V(0, 0.75, 0.3), fov: 34 },
    { t: 3.5, p: V(portrait ? -10.4 : -6.0, 1.25, 0.6), l: V(0.3, 0.85, 0.9), fov: 36 },
    { t: 4.6, p: V(-7.4 * pf, 2.35, -4.6 * pf), l: V(1.9, 0.75, portrait ? 2.6 : 4.6), fov: 39 },
    { t: 5.7, p: V(-8.0 * pf, 2.5, -4.9 * pf), l: V(2.1, 0.95, 1.5), fov: 36 },
    { t: 6.6, p: V(-8.2 * pf, 2.9, -5.6 * pf), l: V(2.0, 0.95, 0.9), fov: 35 },
  ];
  const UP = 5.95; // the crane move starts here
  const END = 8.05;
  const tipOffset = portrait ? -26 : -30; // keeps the charger under the tip of the logo's pin
  const aerialP = V(CHARGER.x + 1.0, portrait ? 420 : 290, CHARGER.z + tipOffset - 38);
  const aerialL = V(CHARGER.x, 0, CHARGER.z + tipOffset * -0.15);

  function cameraAt(t: number, cs: ReturnType<typeof carState>) {
    const k = sampleKeys(follow, Math.max(1.4, Math.min(t, 6.6)));
    // ease the car's sideways move into the camera so the frame stays calm
    const base = V(mix(cs.x, 3.2, 0.35), 0, cs.z);
    const p = k.p.add(base), l = k.l.add(base);
    const u = clamp((t - UP) / (END - UP));
    const e = u * u * u * (u * (u * 6 - 15) + 10);
    if (e > 0) {
      const lift = Math.pow(e, 1.7);
      p.set(mix(p.x, aerialP.x, e), p.y * Math.pow(aerialP.y / p.y, e), mix(p.z, aerialP.z, lift));
      l.lerp(aerialL, e);
      camera.fov = mix(k.fov, 36, e);
    } else camera.fov = k.fov;
    camera.up.set(0, 1, 0);
    camera.position.copy(p);
    camera.lookAt(l);
    if (portrait) camera.fov *= mix(1.5, 1.3, e);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return e;
  }

  const hideInRefl = [ground, routeMesh, battery, rigLights, shadow, underGlow, beacon, ...contacts];
  const mirrorCam = new THREE.PerspectiveCamera();
  const tmpCol = new THREE.Color();

  function pose(t: number) {
    const cs = carState(t);
    car.position.set(cs.x, 0, cs.z);
    car.rotation.y = cs.yaw;
    const steer = (carState(t + 0.15).yaw - carState(t - 0.15).yaw) * 1.6;
    for (const w of rig.wheels) {
      w.quaternion.setFromAxisAngle(AXLE, cs.z / tyre);
      if (/Front/.test(w.name)) w.quaternion.premultiply(qSteer.setFromAxisAngle(UPRIGHT, clamp(steer, -0.35, 0.35)));
    }
    const e = cameraAt(t, cs);
    gu.uCam.value.copy(camera.position);
    gu.uTime.value = t;
    gu.uAerial.value = e;
    lampMat.color.copy(lampColor).multiplyScalar(1 - 0.85 * smooth(clamp(e / 0.12))); // close lamps would flash as the camera climbs past
    fog.uFog.value = mix(0.0085, 0.0009, Math.pow(e, 0.6));
    gu.uCar.value.set(cs.x, 0, cs.z, cs.yaw);
    gu.uCarDir.value.set(Math.sin(cs.yaw), Math.cos(cs.yaw));
    // low battery: the lights sag, gently, never flicker
    const low = smooth(clamp((t - 2.5) / 0.9)) * (1 - smooth(clamp((t - 5.3) / 1.0)));
    const headK = 1 - 0.55 * low * (0.86 + 0.14 * Math.cos((t - 2.5) * 4.2));
    gu.uHead.value = headK;
    beamMat.uniforms.uK.value = headK * (high ? 1 : 0.6) * (1 - e);
    for (const l of lightsMats) l.m.emissiveIntensity = l.k * (/Head/.test(l.m.name) ? headK : 1 + 1.6 * smooth(clamp((t - 4.0) / 0.4)));
    const reach = smooth(clamp((t - 4.9) / 1.0)); // charging closer
    tmpCol.set('#ff8a2a').multiplyScalar(0.03 + 0.055 * low).lerp(C(EMERALD, 0.13), reach);
    under.color.copy(tmpCol);
    gu.uGlow.value.copy(tmpCol);
    const bk = smooth(clamp((t - 2.55) / 0.5)) * (1 - smooth(clamp((t - 4.35) / 0.55)));
    batMat.color.copy(C('#ff9a3c', 1.25 * (0.8 + 0.2 * Math.cos((t - 2.6) * 4.2))));
    batMat.opacity = bk;
    battery.visible = bk > 0.001;
    battery.position.set(cs.x, 2.02 + 0.06 * smooth(clamp((t - 2.55) / 0.8)), cs.z - 0.1);
    battery.quaternion.copy(camera.quaternion);
    // the pulse runs ahead of the car and draws the route to the charger
    const lead = mix(5, 9, smooth(clamp((t - 2.2) / 1.5)));
    const reachLen = zToLen(cs.z + lead);
    const go = smooth(clamp((t - 3.75) / 1.15));
    const head = mix(reachLen, route.length, go);
    const tail = zToLen(cs.z + 2.4);
    const ru = routeMat.uniforms;
    ru.uHead.value = head;
    ru.uTail.value = mix(tail, 0, smooth(clamp((t - 6.2) / 1)));
    ru.uPulse.value = go >= 1 ? tail + ((t - 5.45) * 9) % 14 : head;
    ru.uPulse.value = go >= 1 ? head + 30 : head; // after arrival the line holds steady
    ru.uBase.value = mix(0.55, 1.0, go);
    ru.uGain.value = smooth(clamp((t - 2.0) / 0.5)) * mix(0.72, 1.7, go) * (1 - smooth(clamp((e - 0.55) / 0.3)) * 0.6);
    const pp = routeCurve.getPointAt(clamp(head / route.length));
    pulseSprite.position.copy(pp).add(V(0, 0.12, 0));
    const ps = 0.95 * (1 - smooth(clamp((t - 4.9) / 0.4)));
    pulseSprite.scale.setScalar(Math.max(0.001, ps));
    pulseSprite.visible = ps > 0.01 && t > 2.0;
    (pulseSprite.material as THREE.SpriteMaterial).opacity = smooth(clamp((t - 2.05) / 0.35));
    // the charging point wakes as the route arrives
    const wake = smooth(clamp((t - 4.55) / 0.8));
    ringMat.color.copy(C(EMERALD, 0.5 + 1.9 * wake));
    chargerLight.intensity = 0.5 + 2.2 * wake;
    gu.uChargerK.value = 0.12 + 0.75 * wake;
    // network
    const ns = clamp((t - 6.35) / 1.15);
    for (const n of net) {
      const u = n.m.uniforms;
      n.mesh.visible = t > 6.3;
      const s = smooth(clamp((ns * 1.5 - n.i * 0.06) / 0.9));
      u.uHead.value = s * (n.len + 3);
      u.uTail.value = -5;
      u.uPulse.value = s < 1 ? s * n.len : n.len + 60;
      u.uPulseLen.value = 26;
      u.uBase.value = 0.5;
      u.uGain.value = 0.95 * smooth(clamp((t - 6.5) / 0.65)); // fades in, so no line snaps into the frame
      u.uWide.value = clamp(camera.position.y / 130, 0.12, 1); // keeps about the same width on screen while the camera climbs
    }
    beacon.visible = e > 0.2;
    beacon.scale.setScalar(mix(6, 46, e));
    (beacon.material as THREE.MeshBasicMaterial).opacity = 0.55 * smooth(clamp((e - 0.3) / 0.4));
    return { cs, e };
  }

  function renderReflection(e: number) {
    gu.uReflK.value = 1 - smooth(clamp(e / 0.35));
    if (gu.uReflK.value <= 0) return;
    const vis = hideInRefl.map((x) => x.visible);
    hideInRefl.forEach((x) => (x.visible = false));
    mirrorCam.copy(camera, false);
    const p = camera.position.clone();
    const dir = V(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = V(0, 1, 0).applyQuaternion(camera.quaternion);
    mirrorCam.position.set(p.x, -p.y, p.z);
    mirrorCam.up.set(up.x, -up.y, up.z);
    mirrorCam.lookAt(p.x + dir.x, -(p.y + dir.y), p.z + dir.z);
    mirrorCam.updateMatrixWorld();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    gu.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    gl.setRenderTarget(reflRT);
    gl.clear();
    gl.render(scene, mirrorCam);
    hideInRefl.forEach((x, i) => (x.visible = vis[i]));
  }

  function updateEnv(cs: { x: number; z: number; yaw: number }) {
    car.visible = false;
    battery.visible = false;
    const r = routeMesh.visible;
    rigLights.visible = true;
    rigLights.position.set(cs.x, 0, cs.z);
    rigLights.rotation.y = cs.yaw;
    cube.position.set(cs.x, 0.9, cs.z);
    cube.update(gl, scene);
    const next = pmrem.fromCubemap(cubeRT.texture);
    envRT?.dispose();
    envRT = next;
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.15;
    rigLights.visible = false;
    car.visible = true;
    routeMesh.visible = r;
  }
  rigLights.visible = false;

  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  canvas.width = W;
  canvas.height = H;

  /** Renders the frame that starts at `t`; `dt` is the frame length (a 150° shutter blurs part of it). */
  function render(t: number, dt: number, frame = 0) {
    const worldK = smooth(clamp((t - 1.7) / 0.75)) * (1 - smooth(clamp((t - 7.5) / 0.7)));
    finalMat.uniforms.uSeed.value = (frame % 64) / 64;
    if (worldK > 0.001) {
      const N = o.samples;
      gl.setRenderTarget(accRT);
      gl.setClearColor(0x000000, 0);
      gl.clear();
      for (let s = 0; s < N; s++) {
        const ts = t + (N > 1 ? (s / N) * dt * 0.42 : 0);
        const { cs, e } = pose(ts);
        if (N > 1) {
          // sub-pixel jitter: the same samples give anti-aliasing
          const jx = halton(s + 1, 2) - 0.5, jy = halton(s + 1, 3) - 0.5;
          camera.setViewOffset(W, H, jx, jy, W, H);
        }
        if (s === 0) {
          const bv = battery.visible;
          if (e < 0.6) updateEnv(cs);
          battery.visible = bv;
          renderReflection(e);
        }
        gl.setRenderTarget(sceneRT);
        gl.clear();
        gl.render(scene, camera);
        if (N > 1) camera.clearViewOffset();
        accMat.uniforms.tMap.value = sceneRT.texture;
        accMat.uniforms.uW.value = 1 / N;
        gl.autoClear = false;
        gl.setRenderTarget(accRT);
        accQuad.render(gl);
        gl.autoClear = true;
      }
      bloom.render(gl, outRT, accRT, 0, false);
      finalMat.uniforms.tMap.value = accRT.texture;
    } else finalMat.uniforms.tMap.value = null;
    finalMat.uniforms.uExp.value = worldK;
    gl.setRenderTarget(null);
    finalQuad.render(gl);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(gl.domElement, 0, 0);
    // where the pulse and the charger are on screen, so the 2D brand layer can meet them
    pose(t);
    const project = (v: THREE.Vector3) => {
      const q = v.clone().project(camera);
      return [(q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H] as const;
    };
    drawBrand(ctx, t, { W, H, portrait, high, symbol: symbolImg, pulse: project(pulseSprite.position), tip: project(V(CHARGER.x, 1.2, CHARGER.z)) });
  }
  void hills;
  return { render, canvas, ctx };
}

function halton(i: number, b: number) {
  let f = 1, r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
}
function segDist(x: number, z: number, a: number[], b: number[]) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const u = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
  return Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u);
}
void coastX;

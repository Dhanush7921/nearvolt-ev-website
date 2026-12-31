// Original compact electric crossover, built entirely from code: no model download, no third-party design and no badge.
// The body and the cabin are two lofted, mirrored surfaces. Glass, lamps, panel gaps and cladding are drawn on them in the
// shader as crisp, anti-aliased shapes, so the car stays sharp at any resolution. Metres; nose towards +Z, left side is +X.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const AXLE_Z = 1.4;
const WHEEL_R = 0.365;
const ARCH_R = 0.425;
const TRACK_X = 0.8;

/** Natural cubic spline through (z, value) pairs: curvature stays continuous, so reflections flow without kinks. */
function spline(pts: [number, number][]) {
  const p = [...pts].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  const m = new Array(n).fill(0);
  const c = new Array(n).fill(0);
  const d = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = p[i][0] - p[i - 1][0];
    const h1 = p[i + 1][0] - p[i][0];
    const r = 6 * ((p[i + 1][1] - p[i][1]) / h1 - (p[i][1] - p[i - 1][1]) / h0);
    const w = 2 * (h0 + h1) - h0 * c[i - 1];
    c[i] = h1 / w;
    d[i] = (r - h0 * d[i - 1]) / w;
  }
  for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
  return (x: number) => {
    let i = 0;
    while (i < n - 2 && x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0];
    const a = (p[i + 1][0] - x) / h;
    const b = (x - p[i][0]) / h;
    return a * p[i][1] + b * p[i + 1][1] + (((a ** 3 - a) * m[i] + (b ** 3 - b) * m[i + 1]) * h * h) / 6;
  };
}
const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- body
const NOSE = 2.2;
const TAIL = -2.18;
const deck = spline([[2.2, 0.84], [1.85, 0.915], [1.4, 0.975], [0.95, 1.015], [0.3, 1.025], [-0.6, 1.045], [-1.4, 1.085], [-1.9, 1.095], [-2.18, 1.07]]);
const halfWidth = spline([[2.2, 0.9], [1.4, 0.94], [0.6, 0.915], [-0.1, 0.91], [-0.8, 0.925], [-1.4, 0.955], [-2.18, 0.9]]);
const SUB = 6;

function bodySection(z: number): THREE.Vector2[] {
  const T = deck(z);
  const W = halfWidth(z);
  const S = T - 0.17;
  const pts = [
    [0, 0.2], [0.78, 0.2], [0.955, 0.255], [1, 0.43], [0.948, 0.62], [1.004, S - 0.015], [0.985, S + 0.045], [0.88, S + 0.115], [0.5, T - 0.012], [0, T],
  ].map(([x, y]) => new THREE.Vector3(x * W, y, 0));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  // rounded nose and tail
  const q = z > 0 ? Math.max(0, (z - 1.45) / (NOSE - 1.45)) : Math.max(0, (-1.5 - z) / (-1.5 - TAIL));
  const kW = Math.pow(Math.max(0, 1 - q ** 3.6), 1 / 3.6);
  const kH = Math.pow(Math.max(0, 1 - q ** 6), 1 / 6);
  const ridge = 0.016 * step(0.95, 1.25, z) * step(2.1, 1.75, z);
  const out: THREE.Vector2[] = [];
  const segs = (pts.length - 1) * SUB;
  for (let i = 0; i <= segs; i++) {
    const p = curve.getPoint(i / segs);
    const top = i > 7 * SUB ? 1 : 0;
    const y = p.y + top * ridge * Math.exp(-(((p.x - 0.43) / 0.075) ** 2));
    out.push(new THREE.Vector2(p.x * kW, 0.56 + (y - 0.56) * kH));
  }
  out[0].x = out[segs].x = 0;
  return out;
}

/** Outer body x at a height and length, for parts that sit on the side. */
export function bodySideX(y: number, z: number) {
  const s = bodySection(z);
  for (let i = 2 * SUB; i < 7 * SUB; i++) {
    const [a, b] = [s[i], s[i + 1]];
    if (y >= a.y && y <= b.y) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1);
  }
  return s[4 * SUB].x;
}

// ---------------------------------------------------------------- cabin
const CAB_F = 1.16;
const CAB_R = -2.1;
const roof = spline([[1.16, 0.94], [0.8, 1.135], [0.45, 1.315], [0.1, 1.455], [-0.3, 1.535], [-0.75, 1.545], [-1.25, 1.46], [-1.7, 1.285], [-2.1, 1.05]]);
const cabWidth = spline([[1.16, 0.74], [0.8, 0.8], [0.4, 0.835], [-0.2, 0.85], [-0.9, 0.85], [-1.5, 0.81], [-2.1, 0.72]]);

function cabinSection(z: number): THREE.Vector2[] {
  const h = Math.max(0.04, roof(z) - 0.8);
  const P = cabWidth(z);
  const pts = [
    [P, 0], [P - 0.13 * h, 0.45 * h], [P - 0.33 * h, 0.82 * h], [P - 0.33 * h - 0.11, 0.955 * h], [0.42 * P, 0.995 * h], [0, 1.01 * h],
  ].map(([x, y]) => new THREE.Vector3(x, 0.8 + y, 0));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const segs = (pts.length - 1) * SUB;
  return Array.from({ length: segs + 1 }, (_, i) => {
    const p = curve.getPoint(i / segs);
    return new THREE.Vector2(i === segs ? 0 : p.x, p.y);
  });
}

/** Lofts half sections along Z and mirrors them, so both sides are identical by construction. */
function loft(section: (z: number) => THREE.Vector2[], zs: number[]) {
  const pos: number[] = [];
  const sec: number[] = [];
  const idx: number[] = [];
  let row = 0;
  for (const z of zs) {
    const half = section(z);
    const n = half.length;
    for (let i = 0; i < n; i++) (pos.push(half[i].x, half[i].y, z), sec.push(i / SUB));
    for (let i = n - 2; i >= 0; i--) (pos.push(-half[i].x, half[i].y, z), sec.push(i / SUB));
    row = 2 * n - 1;
  }
  for (let r = 0; r < zs.length - 1; r++)
    for (let i = 0; i < row - 1; i++) {
      const a = r * row + i;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSec', new THREE.Float32BufferAttribute(sec, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Rows from tail to nose, closer together at the rounded ends. */
const rows = (a: number, b: number, n: number, ease = 1) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const s = 0.5 - 0.5 * Math.cos(Math.PI * t);
    return a + (b - a) * (t + (s - t) * ease);
  });

// ---------------------------------------------------------------- painted surfaces
const GLSL = /* glsl */ `
varying vec3 vCar; varying float vSec;
float kGlass, kTrim, kSeam, kLamp, kTail;
float fillIn(float d){ float w = max(fwidth(d), 1e-5); return 1.0 - smoothstep(-w, w, d); }
float fillBody(float d){ float w = max(length(fwidth(vCar)) * 0.6, 1e-5); return 1.0 - smoothstep(-w, w, d); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float lineAt(float d, float w){ float f = max(length(fwidth(vCar)) * 0.6, 1e-5); return (1.0 - smoothstep(w, w + f * 1.5, d)) * min(1.0, 2.0 * w / f); }
`;
const BODY_GLSL = /* glsl */ `
  kGlass = kTrim = kSeam = kLamp = kTail = 0.0;
  float ax = abs(vCar.x); float y = vCar.y; float z = vCar.z; vec2 sp = vec2(z, y);
  if (ax > 0.45 && min(length(sp - vec2(${AXLE_Z.toFixed(2)}, 0.365)), length(sp - vec2(-${AXLE_Z.toFixed(2)}, 0.365))) < ${ARCH_R}) discard;
  // cladding: sills, front intake and rear valance
  kTrim = fillBody(y - (abs(z) < 1.4 ? 0.375 : 0.30));
  float intake = max(max(abs(y - 0.39) - 0.075, ax - 0.60 + (0.47 - y) * 0.9), 1.9 - z);
  kTrim = max(kTrim, fillBody(intake));
  float cheek = max(max(abs(y - 0.45) - 0.10, abs(ax - 0.755 + (y - 0.45) * 0.35) - 0.022), 1.7 - z);
  kTrim = max(kTrim, fillBody(cheek));
  kTrim = max(kTrim, fillBody(max(y - 0.47 + 0.10 * smoothstep(0.55, 0.8, ax), z + 1.95)));
  // doors
  if (ax > 0.6) {
    float d = min(seg(sp, vec2(0.50, 0.425), vec2(0.56, 0.90)), seg(sp, vec2(0.56, 0.90), vec2(0.50, 1.05)));
    d = min(d, seg(sp, vec2(-0.44, 0.425), vec2(-0.42, 1.08)));
    d = min(d, seg(sp, vec2(0.50, 0.425), vec2(-0.86, 0.425)));
    float arc = abs(length(sp - vec2(-1.40, 0.365)) - 0.545);
    d = min(d, (z > -1.27 && z < -0.80 && y > 0.425) ? arc : 1.0);
    d = min(d, seg(sp, vec2(-1.27, 0.895), vec2(-1.22, 1.08)));
    kSeam = lineAt(d, 0.0035);
    float hy = 0.868 + 0.012 * (0.5 - z) * 0.5;
    float h = min(length(max(abs(sp - vec2(-0.27, hy)) - vec2(0.085, 0.006), 0.0)), length(max(abs(sp - vec2(-1.07, hy + 0.006)) - vec2(0.075, 0.006), 0.0))) - 0.007;
    kTrim = max(kTrim, fillBody(h));
  }
  // bonnet and tailgate shut lines
  if (y > 0.80 && z > 0.98) {
    float edge = 1.90 - 0.22 * ax * ax;
    float side = 0.735 - 0.05 * smoothstep(1.2, 1.9, z);
    kSeam = max(kSeam, lineAt(max(abs(ax - side), z - edge), 0.0035));
    kSeam = max(kSeam, lineAt(max(abs(z - edge), ax - side), 0.0035));
  }
  // lamps: a dark slim pod with one light blade and a short lower blade; closed panel between them
  if (z > 1.55) {
    float ly = 0.742 + 0.055 * (ax - 0.4);
    float pod = max(abs(y - ly + 0.012) - 0.036 * smoothstep(0.30, 0.62, ax) - 0.006, max(0.34 - ax, 1.66 - z));
    kTrim = max(kTrim, fillBody(pod));
    kLamp = fillBody(max(abs(y - ly - 0.006) - 0.0085, max(0.38 - ax, 1.70 - z)));
    kLamp = max(kLamp, fillBody(max(abs(y - ly + 0.026) - 0.005, max(0.60 - ax, 1.76 - z))));
  }
  if (z < -1.7) {
    float ty = 0.895;
    kTrim = max(kTrim, fillBody(max(abs(y - ty) - 0.034, z + 1.80)));
    kTail = fillBody(max(abs(y - ty) - 0.011, z + 1.84));
  }
`;
const CABIN_GLSL = /* glsl */ `
  kGlass = kTrim = kSeam = kLamp = kTail = 0.0;
  float y = vCar.y; float z = vCar.z;
  float side = fillIn(vSec - 1.70);
  // side glass ends in a body-colour rear pillar that leans with the roof
  side *= fillIn(-(z + 1.36 + (y - 1.08) * -0.55));
  float top = fillIn(3.02 - vSec);
  float header = min(abs(z - 0.13) - 0.035, abs(z + 1.33) - 0.055);
  top *= 1.0 - fillIn(header);
  top *= fillIn(-(z + 1.90));
  kGlass = max(side, top);
  float pillar = fillIn(max(abs(z + 0.42 + (y - 1.0) * 0.10) - 0.032, vSec - 1.70));
  float quarter = fillIn(max(abs(z - 0.50 + (y - 1.0) * 0.02) - 0.014, vSec - 1.70));
  kTrim = max(pillar, quarter);
  kTrim *= side;
  kSeam = lineAt(abs(vSec - 1.70), 0.012) * side;
`;

function surfaceMaterial(paint: THREE.MeshPhysicalMaterial, masks: string) {
  const mat = new THREE.MeshPhysicalMaterial({ metalness: 0.42, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 });
  mat.color = paint.color; // shared, so theme changes recolour the whole car
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSec; varying vec3 vCar; varying float vSec;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position; vSec = aSec;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${masks}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004, 0.012, 0.012), kGlass);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.024, 0.023), max(kTrim, kSeam * 0.85));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.004, 0.010), kTail);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.04, kGlass), 0.55, max(kTrim, kSeam));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - max(max(kGlass, kTrim), max(kSeam, kTail));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - max(0.75 * max(kTrim, kSeam), 0.55 * kGlass);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float pearl = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0) * (1.0 - max(max(kGlass, kTrim), kSeam));
        totalEmissiveRadiance += vec3(0.0, 0.26, 0.15) * pearl;
        totalEmissiveRadiance += vec3(0.86, 1.0, 0.95) * kLamp * 1.8 + vec3(1.0, 0.02, 0.03) * kTail * 0.7;`,
      );
  };
  mat.customProgramCacheKey = () => masks;
  return mat;
}

// ---------------------------------------------------------------- wheels
function wheelParts() {
  const lathe = (p: [number, number][], n = 40) => new THREE.LatheGeometry(p.map(([r, a]) => new THREE.Vector2(r, a)), n).rotateZ(-Math.PI / 2); // axis +X
  const tyre = lathe([[0.262, -0.105], [0.3, -0.116], [0.335, -0.112], [0.356, -0.095], [WHEEL_R, -0.06], [WHEEL_R, 0.06], [0.356, 0.095], [0.335, 0.112], [0.3, 0.116], [0.262, 0.105]]);
  const barrel = lathe([[0.255, 0.1], [0.235, 0.05], [0.228, -0.09]]);
  const lip = lathe([[0.246, 0.085], [0.25, 0.108], [0.264, 0.112], [0.27, 0.102]]);
  const spokes: THREE.BufferGeometry[] = [lip, new THREE.CylinderGeometry(0.052, 0.058, 0.03, 28).rotateZ(-Math.PI / 2).translate(0.088, 0, 0)];
  for (let i = 0; i < 5; i++)
    for (const s of [-1, 1]) {
      const b = new THREE.Shape();
      b.moveTo(0.03, s * 0.004);
      b.lineTo(0.252, s * 0.026);
      b.lineTo(0.252, s * 0.062);
      b.lineTo(0.03, s * 0.03);
      const g = new THREE.ExtrudeGeometry(b, { depth: 0.018, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
      // shape (radius, across, axial) to (axial +X, across, radius)
      g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0.074, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
      g.rotateX((i / 5) * Math.PI * 2);
      spokes.push(g);
    }
  const rim = mergeGeometries(spokes.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  const disc = new THREE.CylinderGeometry(0.17, 0.17, 0.02, 40).rotateZ(Math.PI / 2).translate(0.01, 0, 0);
  const caliper = new RoundedBoxGeometry(0.06, 0.15, 0.07, 2, 0.02).translate(0.015, 0.03, -0.15);
  return { tyre, barrel, rim, disc, caliper };
}

/** Matt wheel-arch trim that follows the body side. */
function archTrim(axle: number, side: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 48;
  const prof = [[ARCH_R + 0.001, -0.07], [ARCH_R - 0.002, 0.012], [ARCH_R + 0.006, 0.02], [ARCH_R + 0.05, 0.016], [ARCH_R + 0.058, -0.012]];
  for (let i = 0; i <= n; i++) {
    const a = -0.03 + (i / n) * (Math.PI + 0.06);
    for (const [r, o] of prof) {
      const y = 0.365 + Math.sin(a) * r;
      const z = axle + Math.cos(a) * r;
      // an even flare in line with the widest part of the body; its outer edge returns to the panel
      const flare = bodySideX(deck(z) - 0.2, z) + o;
      pos.push(side * (r > ARCH_R + 0.055 ? Math.min(flare, bodySideX(Math.max(0.3, y), z) - 0.01) : flare), y, z);
    }
  }
  const k = prof.length;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < k - 1; j++) {
      const a = i * k + j;
      idx.push(a, a + 1, a + k, a + 1, a + k + 1, a + k);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Soft shadow under the car with a darker patch at each tyre, so it stands on the road and on the map. */
function contactShadow() {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 320; // 3.2 x 6.4 m
  const g = c.getContext('2d')!;
  const blob = (x: number, z: number, rx: number, rz: number, a: number) => {
    g.save();
    g.translate(80 + x * 50, 160 + z * 50);
    g.scale(rx * 50, rz * 50);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grd.addColorStop(0, `rgba(6,20,18,${a})`);
    grd.addColorStop(0.55, `rgba(6,20,18,${a * 0.72})`);
    grd.addColorStop(1, 'rgba(6,20,18,0)');
    g.fillStyle = grd;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  blob(-0.14, -0.1, 1.35, 2.9, 0.62);
  for (const z of [-AXLE_Z, AXLE_Z]) for (const x of [-TRACK_X, TRACK_X]) blob(x - 0.03, z - 0.02, 0.26, 0.42, 0.7);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mesh.geometry.rotateX(-Math.PI / 2);
  const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  mesh.position.y = 0.012;
  mesh.renderOrder = 3; // over the painted bay and the city map
  return mesh;
}

export function createCrossover() {
  const group = new THREE.Group();
  group.name = 'Crossover';
  const paint = new THREE.MeshPhysicalMaterial({ color: '#e8f3ec', metalness: 0.42, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 });
  const trim = new THREE.MeshStandardMaterial({ color: '#1b2321', roughness: 0.62, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: '#070b0a', roughness: 0.9, side: THREE.DoubleSide });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(loft(bodySection, rows(TAIL, NOSE, 96, 0.92)), surfaceMaterial(paint, BODY_GLSL));
  add(loft(cabinSection, rows(CAB_R, CAB_F, 48, 0)), surfaceMaterial(paint, CABIN_GLSL));

  // wheels and arches
  const parts = wheelParts();
  const rubber = new THREE.MeshStandardMaterial({ color: '#141a19', roughness: 0.82 });
  const alloy = new THREE.MeshStandardMaterial({ color: '#a9b4af', metalness: 0.9, roughness: 0.3 });
  const steel = new THREE.MeshStandardMaterial({ color: '#6d7774', metalness: 0.9, roughness: 0.4 });
  const green = new THREE.MeshStandardMaterial({ color: '#0a7a4e', roughness: 0.4 });
  const wheels: THREE.Object3D[] = [];
  const arches: THREE.BufferGeometry[] = [];
  const wells: THREE.BufferGeometry[] = [];
  for (const z of [-AXLE_Z, AXLE_Z])
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      add(parts.tyre, rubber, w);
      add(parts.rim, alloy, w);
      add(parts.barrel, dark, w).castShadow = false;
      add(parts.disc, steel, w).castShadow = false;
      add(parts.caliper, green, w).castShadow = false;
      w.position.set(s * TRACK_X, WHEEL_R, z);
      if (s < 0) w.rotation.y = Math.PI;
      w.name = `Wheel${z > 0 ? 'Front' : 'Rear'}${s > 0 ? 'L' : 'R'}`;
      group.add(w);
      wheels.push(w);
      arches.push(archTrim(z, s));
      const well = new THREE.CylinderGeometry(ARCH_R, ARCH_R, 0.36, 40, 1, true, -0.3, Math.PI + 0.6).rotateZ(Math.PI / 2).translate(s * 0.68, 0.365, z);
      wells.push(well, new THREE.CircleGeometry(ARCH_R, 40, -0.3, Math.PI + 0.6).rotateY(Math.PI / 2).translate(s * 0.5, 0.365, z));
    }
  // one mesh each: fewer draw calls on phones
  add(mergeGeometries(arches)!, trim).castShadow = false;
  add(mergeGeometries(wells)!, dark).castShadow = false;

  // mirrors
  for (const s of [-1, 1]) {
    const cap = add(new RoundedBoxGeometry(0.19, 0.115, 0.1, 5, 0.045), paint);
    cap.position.set(s * 0.955, 1.115, 0.53);
    cap.rotation.set(0, s * -0.16, s * 0.06);
    const base = add(new RoundedBoxGeometry(0.17, 0.03, 0.06, 3, 0.012), trim);
    base.position.set(s * 0.845, 1.06, 0.53);
    base.rotation.z = s * 0.25;
  }
  group.add(contactShadow());
  return { group, paint, wheels };
}

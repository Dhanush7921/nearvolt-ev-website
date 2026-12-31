// The ground of the discovery chapter: a real map of MVP Colony and the beach road in Visakhapatnam, with the building
// outlines raised to an even, invented height. Data © OpenStreetMap contributors, baked by scripts/assets/build_maps.mjs.
// The routes follow real roads; the stops at their ends are examples, not real chargers or hosts.
import * as THREE from 'three';
import darkMap from '../assets/maps/city-dark.webp';
import lightMap from '../assets/maps/city-light.webp';
import data from '../assets/maps/city-routes.json';

const WORLD = 56; // width of the picture in scene units
const PX = data.size[0];
const at = (v: number) => ((v - PX / 2) * WORLD) / PX;
/** No raised buildings around the parked car, scooter and charger. */
const CLEAR = { x: 1.7, z: 0.2, r: 4.6 };
const URLS = { light: lightMap, dark: darkMap };
type Theme = keyof typeof URLS;

/** Raised outlines as one mesh: a roof and walls for each building. */
function buildingGeometry(buildings: number[][]) {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const b of buildings) {
    let pts = Array.from({ length: b.length / 2 }, (_, i) => new THREE.Vector2(at(b[i * 2]), at(b[i * 2 + 1])));
    if (pts.some((p) => Math.hypot(p.x - CLEAR.x, p.y - CLEAR.z) < CLEAR.r)) continue;
    if (THREE.ShapeUtils.isClockWise(pts)) pts = pts.reverse();
    const h = 0.22 + (Math.abs(Math.round(b[0] * 7 + b[1] * 13)) % 10) * 0.028;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, []))
      for (const v of [i, k, j]) {
        pos.push(pts[v].x, h, pts[v].y);
        nor.push(0, 1, 0);
      }
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const len = p.distanceTo(q) || 1;
      const [nx, nz] = [(q.y - p.y) / len, -(q.x - p.x) / len];
      pos.push(p.x, 0, p.y, p.x, h, p.y, q.x, h, q.y, p.x, 0, p.y, q.x, h, q.y, q.x, 0, q.y);
      for (let n = 0; n < 6; n++) nor.push(nx, 0, nz);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Fades the edge of the map into the floor. */
function edgeFade() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0.8, '#fff');
  grd.addColorStop(1, '#000');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function createCityMap(blockColor: string) {
  const group = new THREE.Group();
  // unlit and without tone mapping, so the map keeps its own colours
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD), mat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.004;
  ground.renderOrder = 2; // over the painted bay floor
  ground.visible = false;
  group.add(ground);
  const blockMat = new THREE.MeshStandardMaterial({ color: blockColor, roughness: 0.75 });
  let blocks: THREE.Mesh | null = null;

  const textures: Partial<Record<Theme, THREE.Texture>> = {};
  let theme: Theme = 'light';
  let renderer: THREE.WebGLRenderer | null = null;
  let gone = false;
  const show = () => {
    if (!renderer) return;
    const wanted = theme;
    const ready = textures[wanted];
    if (ready) {
      mat.map = ready;
      mat.needsUpdate = true;
      return;
    }
    new THREE.TextureLoader().load(URLS[wanted], (t) => {
      if (gone) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer!.capabilities.getMaxAnisotropy();
      textures[wanted] = t;
      mat.alphaMap ??= edgeFade();
      if (theme === wanted) show();
    });
  };

  return {
    group,
    routes: data.routes.map((r) => r.map(([x, y]) => new THREE.Vector3(at(x), 0.08, at(y)))),
    /** Starts the download once. A failed download leaves the plain floor. */
    load(r: THREE.WebGLRenderer) {
      if (renderer) return;
      renderer = r;
      show();
      import('../assets/maps/city-buildings.json').then(
        (m) => {
          if (gone) return;
          blocks = new THREE.Mesh(buildingGeometry(m.default), blockMat);
          group.add(blocks);
        },
        () => {},
      );
    },
    /** `fade` 0..1 shows the map, `rise` 0..1 raises the buildings. */
    update(fade: number, rise: number) {
      mat.opacity = fade;
      ground.visible = !!mat.map && fade > 0.001;
      if (blocks) {
        blocks.visible = rise > 0.02;
        blocks.scale.y = Math.max(0.001, 1 - Math.pow(1 - rise, 3));
      }
    },
    setTheme(t: Theme, block: string) {
      theme = t;
      blockMat.color.set(block);
      show();
    },
    dispose() {
      gone = true;
      Object.values(textures).forEach((t) => t.dispose());
      mat.alphaMap?.dispose();
    },
  };
}

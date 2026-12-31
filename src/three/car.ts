import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { AXLE_Z, bodySideX, createCrossover } from './crossover';
import { createInlet, type ConnectorMats, type InletParts } from './connector';

export type CarRig = {
  group: THREE.Group;
  paint: THREE.MeshPhysicalMaterial;
  inlet: InletParts;
  /** Inlet frame in car space: origin on the body surface, +Z outward. */
  port: THREE.Object3D;
  wheels: THREE.Object3D[];
  /** Approximate body volume in car space, for keeping the cable outside the car. */
  bodyBox: THREE.Box3;
  realistic: boolean;
};

const PORT_Z_FROM_FRONT_WHEEL = -0.66; // behind the front wheel arch, ahead of the door
const PORT_HEIGHT = 0.74;

export async function loadCar(url: string, m: ConnectorMats, onProgress?: (p: number) => void): Promise<CarRig> {
  // Meshopt-compressed models decode locally (bundled decoder; no CDN), so a smaller GLB can be dropped in without code changes.
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, (e) => {
    if (e.total) onProgress?.(e.loaded / e.total);
  });
  const root = gltf.scene;
  const paint = new THREE.MeshPhysicalMaterial({
    color: '#e8f3ec',
    metalness: 0.55,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  const accent = new THREE.MeshPhysicalMaterial({ color: '#133e39', metalness: 0.4, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0b2e2a', metalness: 0.1, roughness: 0.03, transparent: true, opacity: 0.78, clearcoat: 1, envMapIntensity: 1.4 });
  const wheels: THREE.Object3D[] = [];

  root.traverse((o) => {
    if (/^Wheel(Front|Rear)(L|R)$/.test(o.name)) wheels.push(o);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const name = mat?.name || '';
    if (/^Paint 1/.test(name)) {
      // keep the original flake normal map for realism, recolour to the brand's pearl mint
      paint.normalMap = mat.normalMap;
      paint.normalScale = new THREE.Vector2(0.35, 0.35);
      paint.aoMap = mat.aoMap;
      mesh.material = paint;
    } else if (/^Paint 2/.test(name) || /^Interior 3/.test(name) || name === 'Brake') {
      mesh.material = accent;
    } else if (name === 'Glass') {
      mesh.material = glass;
      mesh.castShadow = false;
    } else if (mat && 'transmission' in mat) {
      (mat as THREE.MeshPhysicalMaterial).transmission = 0;
    }
  });

  const group = new THREE.Group();
  group.name = 'Car';
  group.add(root);
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  root.position.y -= box.min.y; // tyres on the ground
  group.updateMatrixWorld(true);

  // inlet on the left (+X) front fender, found on the actual body surface
  const frontWheel = wheels.find((w) => w.name === 'WheelFrontL') || wheels[0];
  const wheelPos = frontWheel ? frontWheel.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(1, 0.35, 1.3);
  const sideSign = wheelPos.x >= 0 ? 1 : -1;
  const target = new THREE.Vector3(0, PORT_HEIGHT, wheelPos.z + PORT_Z_FROM_FRONT_WHEEL);
  const ray = new THREE.Raycaster(new THREE.Vector3(sideSign * 3, target.y, target.z), new THREE.Vector3(-sideSign, 0, 0));
  const hits = ray.intersectObject(root, true).filter((h) => (h.object as THREE.Mesh).material === paint || (h.object as THREE.Mesh).material === accent);
  const port = new THREE.Object3D();
  if (hits[0]) {
    const n = hits[0].face!.normal.clone().transformDirection(hits[0].object.matrixWorld);
    n.y = 0;
    n.normalize();
    port.position.copy(hits[0].point);
    port.lookAt(hits[0].point.clone().add(n));
  } else {
    port.position.set(sideSign * 0.98, target.y, target.z);
    port.lookAt(port.position.clone().add(new THREE.Vector3(sideSign, 0, 0)));
  }
  group.add(port);
  const inlet = createInlet(m, paint);
  port.add(inlet.group);
  inlet.group.position.z = -0.012; // sit into the body a touch so no gap shows on curved panels

  const bodyBox = new THREE.Box3(
    new THREE.Vector3(box.min.x * 0.72, 0.12, box.min.z + 0.15),
    new THREE.Vector3(box.max.x * 0.72, box.max.y - box.min.y - 0.05, box.max.z - 0.12),
  );
  return { group, paint, inlet, port, wheels, bodyBox, realistic: true };
}

/** Crossover built from code: used on phones and whenever the licensed model cannot be loaded. */
export function proceduralCar(m: ConnectorMats): CarRig {
  const { group, paint, wheels } = createCrossover();
  const z = AXLE_Z + PORT_Z_FROM_FRONT_WHEEL;
  const port = new THREE.Object3D();
  port.position.set(bodySideX(PORT_HEIGHT, z), PORT_HEIGHT, z);
  port.lookAt(port.position.clone().add(new THREE.Vector3(1, 0, 0)));
  group.add(port);
  const inlet = createInlet(m, paint);
  port.add(inlet.group);
  // hinge arm and dark lining, so the open flap reads as part of the car
  const liner = new THREE.Mesh(new RoundedBoxGeometry(0.128, 0.168, 0.006, 2, 0.022), m.insert);
  liner.position.set(-0.075, 0, -0.007);
  const arm = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.1, 0.07, 2, 0.006), m.body);
  arm.position.set(0.075, -0.02, 0.028);
  inlet.door.add(liner);
  inlet.group.add(arm);
  return { group, paint, inlet, port, wheels, bodyBox: new THREE.Box3(new THREE.Vector3(-0.9, 0.12, -2.1), new THREE.Vector3(0.9, 1.25, 2.1)), realistic: false };
}

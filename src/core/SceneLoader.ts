import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { LoadProgressInfo, RoomAssetRefs } from '../types/room';

const ESTIMATED_GLB_BYTES = 14_209_252;
const FLOOR_NODE_NAMES = new Set(['lantaidalam', 'Cube.014', 'Plane.001']);
const ROOM_SHELL_NAMES = new Set(['Cube', 'Cube.013']);
const NON_COLLIDABLE_NAMES = new Set([
  'lantaidalam',
  'Cube.014',
  'Plane.001',
  'plafon',
  'Lampu_Plafon_UFO',
  'Lampu_Plafon_UFO.001',
  'Bohlam_UFO_Philips',
  'Bohlam_UFO_Philips.001',
  'Dudukan_Plafon',
  'Dudukan_Plafon.001',
  'Posters_Frameless_Set',
  'Poster_Landscape_1.5x0.7m_Full',
  'NurbsPath',
]);

/**
 * Mencari Object3D berdasarkan nama asli glTF (userData.name) atau nama tersanitasi Three.js.
 */
export function findObjectByGltfName(root: THREE.Object3D, gltfName: string): THREE.Object3D | undefined {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(gltfName);
  let match: THREE.Object3D | undefined;

  root.traverse((obj) => {
    if (match) return;
    if (obj.userData?.name === gltfName || obj.name === gltfName || obj.name === sanitized) {
      match = obj;
    }
  });

  return match;
}

function getRawNodeName(obj: THREE.Object3D): string {
  return typeof obj.userData?.name === 'string' ? obj.userData.name : obj.name;
}

function hasAnyAncestorNamed(obj: THREE.Object3D, names: Set<string>): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (names.has(getRawNodeName(cur)) || names.has(cur.name)) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function findPointLightByGltfName(root: THREE.Object3D, gltfName: string): THREE.PointLight {
  const node = findObjectByGltfName(root, gltfName);
  if (!node) {
    throw new Error(`Node lampu "${gltfName}" tidak ditemukan di dalam model GLB.`);
  }
  if (node instanceof THREE.PointLight) {
    return node;
  }
  let found: THREE.PointLight | undefined;
  node.traverse((child) => {
    if (!found && child instanceof THREE.PointLight) {
      found = child;
    }
  });
  if (!found) {
    throw new Error(`PointLight pada node "${gltfName}" tidak ditemukan.`);
  }
  return found;
}

function findMaterialByName(root: THREE.Object3D, targetName: string): THREE.MeshStandardMaterial {
  let found: THREE.MeshStandardMaterial | undefined;
  root.traverse((obj) => {
    if (found || !(obj instanceof THREE.Mesh)) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (mat && mat.name === targetName && mat instanceof THREE.MeshStandardMaterial) {
        found = mat;
        return;
      }
    }
  });
  if (!found) {
    throw new Error(`Material "${targetName}" tidak ditemukan di dalam model GLB.`);
  }
  return found;
}

function configureMaterialsAndShadows(
  root: THREE.Object3D,
  maxAnisotropy: number,
  walkableFloors: THREE.Object3D[],
  collidableMeshes: THREE.Mesh[]
): void {
  const anisotropy = Math.min(4, maxAnisotropy);
  const visitedMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    const rawName = getRawNodeName(obj);
    const isRoomShell = hasAnyAncestorNamed(obj, ROOM_SHELL_NAMES);
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];

    let isTransparentOrGlass = false;
    let isEmissiveDiffuser = false;

    for (const mat of materials) {
      if (!mat) continue;
      if (mat.transparent || mat.name === 'glass' || /Window/i.test(mat.name)) {
        isTransparentOrGlass = true;
      }
      if (mat.name.startsWith('Lampu_LED_Diffuser_Nyala')) {
        isEmissiveDiffuser = true;
      }
      if (visitedMaterials.has(mat)) continue;
      visitedMaterials.add(mat);

      // Pastikan dinding ruang bisa terdeteksi raycast collision dari kedua sisi.
      if (isRoomShell) {
        mat.side = THREE.DoubleSide;
      }

      const stdMat = mat as THREE.MeshStandardMaterial;
      if (stdMat.map) stdMat.map.anisotropy = anisotropy;
      if (stdMat.normalMap) stdMat.normalMap.anisotropy = anisotropy;
      if (stdMat.roughnessMap) stdMat.roughnessMap.anisotropy = anisotropy;
    }

    obj.receiveShadow = !isEmissiveDiffuser;
    obj.castShadow = !isTransparentOrGlass && !isEmissiveDiffuser;

    if (FLOOR_NODE_NAMES.has(rawName)) {
      walkableFloors.push(obj);
    }

    // Kumpulkan mesh kolisi (termasuk dinding & perabot, kecuali lantai datar/plafon/poster)
    if (!hasAnyAncestorNamed(obj, NON_COLLIDABLE_NAMES)) {
      collidableMeshes.push(obj);
    }
  });
}

export async function loadRoomModel(
  renderer: THREE.WebGLRenderer,
  onProgress: (info: LoadProgressInfo) => void
): Promise<RoomAssetRefs> {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  dracoLoader.preload();

  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  try {
    const gltf = await new Promise<Awaited<ReturnType<GLTFLoader['loadAsync']>>>((resolve, reject) => {
      gltfLoader.load(
        '/models/virturoom4.glb',
        (loaded) => {
          onProgress({
            percent: 100,
            loadedBytes: ESTIMATED_GLB_BYTES,
            totalBytes: ESTIMATED_GLB_BYTES,
            phase: 'decoding',
          });
          resolve(loaded);
        },
        (event) => {
          const total = event.lengthComputable && event.total > 0 ? event.total : ESTIMATED_GLB_BYTES;
          const rawRatio = event.loaded / total;
          const percent = Math.min(99, Math.max(0, Math.round(rawRatio * 100)));
          onProgress({
            percent,
            loadedBytes: event.loaded,
            totalBytes: total,
            phase: percent >= 99 ? 'decoding' : 'downloading',
          });
        },
        (err) => reject(err)
      );
    });

    const root = gltf.scene;
    root.updateMatrixWorld(true);

    const walkableFloors: THREE.Object3D[] = [];
    const collidableMeshes: THREE.Mesh[] = [];
    configureMaterialsAndShadows(
      root,
      renderer.capabilities.getMaxAnisotropy(),
      walkableFloors,
      collidableMeshes
    );

    const doorInnerLeaf = findObjectByGltfName(root, 'Body8');
    const doorOuterLeaf = findObjectByGltfName(root, 'Body8.001');
    const switchInnerMesh = findObjectByGltfName(root, 'Cube.001_Switch_0');
    const switchOuterMesh = findObjectByGltfName(root, 'Cube.001_Switch_0.001');
    const switchInnerSocket = findObjectByGltfName(root, 'Cube_Socket_0');
    const switchOuterSocket = findObjectByGltfName(root, 'Cube_Socket_0.001');

    if (!doorInnerLeaf || !doorOuterLeaf || !switchInnerMesh || !switchOuterMesh) {
      throw new Error('Node pintu atau saklar wajib tidak lengkap di dalam model GLB.');
    }

    const lightInner = findPointLightByGltfName(root, 'lampuufodalam');
    const lightOuter = findPointLightByGltfName(root, 'lampuufoluar');
    const diffuserInnerMaterial = findMaterialByName(root, 'Lampu_LED_Diffuser_Nyala.001');
    const diffuserOuterMaterial = findMaterialByName(root, 'Lampu_LED_Diffuser_Nyala');

    return {
      root,
      animations: gltf.animations,
      doorInnerLeaf,
      doorOuterLeaf,
      switchInnerMesh,
      switchOuterMesh,
      switchInnerSocket,
      switchOuterSocket,
      lightInner,
      lightOuter,
      diffuserInnerMaterial,
      diffuserOuterMaterial,
      walkableFloors,
      collidableMeshes,
    };
  } finally {
    dracoLoader.dispose();
  }
}

import * as THREE from 'three';

const EYE_HEIGHT = 1.6;
const PLAYER_RADIUS = 0.24;
const RAY_HEIGHT_OFFSETS = [0.55, 1.15];
const RADIAL_DIRS: THREE.Vector3[] = Array.from({ length: 8 }, (_, idx) => {
  const angle = (idx / 8) * Math.PI * 2;
  return new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
});

const WORLD_BOUNDS = {
  minX: -9.8,
  maxX: 3.55,
  minZ: -7.0,
  maxZ: 5.8,
};

interface CachedCollider {
  mesh: THREE.Mesh;
  box: THREE.Box3;
  isDoorLeaf: boolean;
}

export class CollisionSystem {
  private readonly walkableFloors: THREE.Object3D[];
  private readonly colliders: CachedCollider[];
  private readonly doorIdsByLeaf = new Map<THREE.Object3D, string>();
  private readonly isDoorPassableFn: (doorId: string) => boolean;

  private readonly raycaster = new THREE.Raycaster();
  private readonly downVec = new THREE.Vector3(0, -1, 0);
  private readonly originTmp = new THREE.Vector3();
  private readonly queryBox = new THREE.Box3();
  private readonly nearbyMeshes: THREE.Mesh[] = [];

  constructor(
    walkableFloors: THREE.Object3D[],
    collidableMeshes: THREE.Mesh[],
    doorLeaves: Array<{ id: string; leaf: THREE.Object3D }>,
    isDoorPassableFn: (doorId: string) => boolean
  ) {
    this.walkableFloors = walkableFloors;
    this.isDoorPassableFn = isDoorPassableFn;

    for (const item of doorLeaves) {
      item.leaf.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          this.doorIdsByLeaf.set(child, item.id);
        }
      });
    }

    this.colliders = collidableMeshes.map((mesh) => {
      const box = new THREE.Box3().setFromObject(mesh);
      return {
        mesh,
        box,
        isDoorLeaf: this.doorIdsByLeaf.has(mesh),
      };
    });
  }

  /**
   * Memperbarui posisi target sambil menerapkan wall-sliding X/Z dan tinggi mata 1.6 m.
   */
  public resolveMovement(currentPos: THREE.Vector3, deltaX: number, deltaZ: number): THREE.Vector3 {
    const next = currentPos.clone();
    const feetY = currentPos.y - EYE_HEIGHT;

    if (deltaX !== 0) {
      const candidateX = THREE.MathUtils.clamp(next.x + deltaX, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      if (!this.isBlockedAt(candidateX, feetY, next.z)) {
        next.x = candidateX;
      }
    }

    if (deltaZ !== 0) {
      const candidateZ = THREE.MathUtils.clamp(next.z + deltaZ, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
      if (!this.isBlockedAt(next.x, feetY, candidateZ)) {
        next.z = candidateZ;
      }
    }

    const groundY = this.sampleFloorHeight(next.x, feetY, next.z);
    const targetEyeY = groundY + EYE_HEIGHT;
    next.y = THREE.MathUtils.lerp(currentPos.y, targetEyeY, 0.35);

    return next;
  }

  public sampleFloorHeight(x: number, currentFeetY: number, z: number): number {
    this.originTmp.set(x, currentFeetY + 0.65, z);
    this.raycaster.set(this.originTmp, this.downVec);
    this.raycaster.near = 0;
    this.raycaster.far = 2.5;

    const hits = this.raycaster.intersectObjects(this.walkableFloors, false);
    if (hits.length > 0) {
      return hits[0].point.y;
    }
    return 0.204;
  }

  private isBlockedAt(x: number, feetY: number, z: number): boolean {
    this.queryBox.min.set(x - PLAYER_RADIUS - 0.15, feetY + 0.35, z - PLAYER_RADIUS - 0.15);
    this.queryBox.max.set(x + PLAYER_RADIUS + 0.15, feetY + 1.55, z + PLAYER_RADIUS + 0.15);

    this.nearbyMeshes.length = 0;
    for (const col of this.colliders) {
      if (col.isDoorLeaf) {
        const doorId = this.doorIdsByLeaf.get(col.mesh);
        if (doorId && this.isDoorPassableFn(doorId)) {
          continue;
        }
        col.box.setFromObject(col.mesh);
      }
      if (this.queryBox.intersectsBox(col.box)) {
        this.nearbyMeshes.push(col.mesh);
      }
    }

    if (this.nearbyMeshes.length === 0) {
      return false;
    }

    this.raycaster.near = 0.01;
    this.raycaster.far = PLAYER_RADIUS;

    for (const yOffset of RAY_HEIGHT_OFFSETS) {
      this.originTmp.set(x, feetY + yOffset, z);
      for (const dir of RADIAL_DIRS) {
        this.raycaster.set(this.originTmp, dir);
        const hits = this.raycaster.intersectObjects(this.nearbyMeshes, false);
        if (hits.length > 0) {
          return true;
        }
      }
    }

    return false;
  }
}

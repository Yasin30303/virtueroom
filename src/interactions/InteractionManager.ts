import * as THREE from 'three';
import type { InteractableKind, InteractableState, RoomAssetRefs } from '../types/room';

const MAX_INTERACT_DISTANCE = 3.2;
const CENTER_NDC = new THREE.Vector2(0, 0);

export class InteractionManager {
  private readonly camera: THREE.Camera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly occlusionRaycaster = new THREE.Raycaster();
  private readonly rayTargets: THREE.Object3D[] = [];
  private readonly occluders: THREE.Mesh[] = [];
  private readonly registry = new Map<InteractableKind, InteractableState>();
  private readonly pointerNdc = new THREE.Vector2();

  private touchMode = false;
  private currentTarget: InteractableState | null = null;
  private onTargetChangeCb?: (promptText: string | null) => void;

  constructor(
    camera: THREE.Camera,
    assets: RoomAssetRefs,
    interactables: InteractableState[]
  ) {
    this.camera = camera;
    this.raycaster.far = MAX_INTERACT_DISTANCE;

    for (const item of interactables) {
      this.registry.set(item.id, item);
    }

    this.tagInteractable(assets.doorInnerLeaf, 'door-inner');
    this.tagInteractable(assets.doorOuterLeaf, 'door-outer');
    this.tagInteractable(assets.switchInnerMesh, 'switch-inner');
    this.tagInteractable(assets.switchOuterMesh, 'switch-outer');

    if (assets.switchInnerSocket) {
      this.tagInteractable(assets.switchInnerSocket, 'switch-inner');
    }
    if (assets.switchOuterSocket) {
      this.tagInteractable(assets.switchOuterSocket, 'switch-outer');
    }

    // Kecualikan target interaktif & sekrup saklar dari daftar penghalang (occluder)
    const targetSet = new Set(this.rayTargets);
    for (const mesh of assets.collidableMeshes) {
      const rawName = typeof mesh.userData?.name === 'string' ? mesh.userData.name : mesh.name;
      if (!targetSet.has(mesh) && !rawName.startsWith('Cube_Screws')) {
        this.occluders.push(mesh);
      }
    }

    // Hit proxy tipis di ruang dunia (root) sekitar saklar agar mudah dibidik oleh crosshair
    this.attachSwitchHitProxy(assets.root, assets.switchInnerMesh, 'switch-inner');
    this.attachSwitchHitProxy(assets.root, assets.switchOuterMesh, 'switch-outer');
  }

  public onTargetChange(cb: (promptText: string | null) => void): void {
    this.onTargetChangeCb = cb;
  }

  public setTouchMode(isTouch: boolean): void {
    if (this.touchMode === isTouch) return;
    this.touchMode = isTouch;
    this.onTargetChangeCb?.(this.formatPrompt(this.currentTarget));
  }

  public update(isTourActive: boolean): void {
    if (!isTourActive) {
      if (this.currentTarget !== null) {
        this.currentTarget = null;
        this.onTargetChangeCb?.(null);
      }
      return;
    }

    const nextTarget = this.findTargetAtNdc(CENTER_NDC);
    const nextPrompt = this.formatPrompt(nextTarget);
    const prevPrompt = this.formatPrompt(this.currentTarget);

    if (nextTarget !== this.currentTarget || nextPrompt !== prevPrompt) {
      this.currentTarget = nextTarget;
      this.onTargetChangeCb?.(nextPrompt);
    }
  }

  public triggerActiveInteraction(): boolean {
    if (!this.currentTarget) return false;
    this.currentTarget.toggle();
    this.onTargetChangeCb?.(this.formatPrompt(this.currentTarget));
    return true;
  }

  public triggerAtClientPoint(clientX: number, clientY: number, viewportEl: HTMLElement): boolean {
    const rect = viewportEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;

    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    const tappedTarget = this.findTargetAtNdc(this.pointerNdc);
    if (!tappedTarget) return false;

    tappedTarget.toggle();
    if (tappedTarget === this.currentTarget) {
      this.onTargetChangeCb?.(this.formatPrompt(this.currentTarget));
    }
    return true;
  }

  public getCurrentPrompt(): string | null {
    return this.formatPrompt(this.currentTarget);
  }

  private findTargetAtNdc(ndc: THREE.Vector2): InteractableState | null {
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.rayTargets, false);
    if (hits.length === 0) return null;

    const hit = hits[0];
    const id = hit.object.userData?.interactableId as InteractableKind | undefined;
    if (!id || this.isOccluded(ndc, hit.distance)) {
      return null;
    }
    return this.registry.get(id) ?? null;
  }

  private formatPrompt(target: InteractableState | null): string | null {
    if (!target) return null;
    const raw = target.getPromptText();
    return this.touchMode ? raw.replace(/^Click\b/, 'Tap') : raw;
  }

  private isOccluded(ndc: THREE.Vector2, targetDistance: number): boolean {
    if (targetDistance <= 0.05) return false;
    this.occlusionRaycaster.setFromCamera(ndc, this.camera);
    this.occlusionRaycaster.near = 0.02;
    this.occlusionRaycaster.far = targetDistance - 0.03;
    const blockingHits = this.occlusionRaycaster.intersectObjects(this.occluders, false);
    return blockingHits.length > 0;
  }

  private tagInteractable(rootObj: THREE.Object3D, id: InteractableKind): void {
    rootObj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData.interactableId = id;
        this.rayTargets.push(child);
      }
    });
  }

  private attachSwitchHitProxy(
    worldRoot: THREE.Object3D,
    switchObj: THREE.Object3D,
    id: InteractableKind
  ): void {
    const box = new THREE.Box3().setFromObject(switchObj);
    if (box.isEmpty()) return;

    const center = new THREE.Vector3();
    box.getCenter(center);

    const proxyGeo = new THREE.BoxGeometry(0.16, 0.16, 0.1);
    const proxyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    const proxy = new THREE.Mesh(proxyGeo, proxyMat);
    proxy.name = `hit-proxy-${id}`;
    proxy.userData.interactableId = id;
    proxy.position.copy(center);
    worldRoot.add(proxy);

    this.rayTargets.push(proxy);
  }
}

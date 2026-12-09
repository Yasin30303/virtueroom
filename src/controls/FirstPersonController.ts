import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import type { CollisionSystem } from './CollisionSystem';

const WALK_SPEED = 2.65; // m/s nyaman untuk skala interior kamar
const ACCEL_DAMPING = 12.0;
const TOUCH_LOOK_SENSITIVITY = 0.0042;
const MAX_PITCH = 1.35;

// Posisi awal di sebelah pintu masuk kamar (Body8) dan saklar lampu di ruang penghubung
const SPAWN_POSITION = new THREE.Vector3(1.65, 0.226 + 1.6, -0.35);
const SPAWN_YAW = -Math.atan2(0.9, 1.2);
const SPAWN_PITCH = -0.06;

export class FirstPersonController {
  public readonly controls: PointerLockControls;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly collision: CollisionSystem;

  private readonly keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
  };

  private readonly velocity = new THREE.Vector2(0, 0); // x: strafe, y: forward
  private readonly analogInput = new THREE.Vector2(0, 0); // x: right, y: forward
  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  private mobileTourActive = false;
  private onLockChangeCb?: (locked: boolean) => void;
  private onLockErrorCb?: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    collision: CollisionSystem
  ) {
    this.camera = camera;
    this.collision = collision;
    this.camera.rotation.order = 'YXZ';

    this.controls = new PointerLockControls(this.camera, domElement);
    this.resetPosition();

    this.controls.addEventListener('lock', () => {
      this.onLockChangeCb?.(true);
    });

    this.controls.addEventListener('unlock', () => {
      this.clearMovementKeys();
      this.onLockChangeCb?.(false);
    });

    document.addEventListener('pointerlockerror', this.handlePointerLockError);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearMovementKeys);
  }

  public onLockChange(cb: (locked: boolean) => void): void {
    this.onLockChangeCb = cb;
  }

  public onLockError(cb: () => void): void {
    this.onLockErrorCb = cb;
  }

  public isLocked(): boolean {
    return this.controls.isLocked;
  }

  public isTourActive(): boolean {
    return this.controls.isLocked || this.mobileTourActive;
  }

  public startMobileTour(): void {
    this.mobileTourActive = true;
    this.onLockChangeCb?.(true);
  }

  public stopMobileTour(): void {
    this.mobileTourActive = false;
    this.clearMovementKeys();
    this.onLockChangeCb?.(false);
  }

  public setAnalogInput(right: number, forward: number): void {
    this.analogInput.set(
      THREE.MathUtils.clamp(right, -1, 1),
      THREE.MathUtils.clamp(forward, -1, 1)
    );
  }

  public rotateByTouch(deltaX: number, deltaY: number): void {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y -= deltaX * TOUCH_LOOK_SENSITIVITY;
    this.camera.rotation.x = THREE.MathUtils.clamp(
      this.camera.rotation.x - deltaY * TOUCH_LOOK_SENSITIVITY,
      -MAX_PITCH,
      MAX_PITCH
    );
  }

  public lock(): void {
    try {
      const maybePromise = this.controls.lock() as unknown;
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {
          this.onLockErrorCb?.();
        });
      }
    } catch {
      this.onLockErrorCb?.();
    }
  }

  public resetPosition(): void {
    const floorY = this.collision.sampleFloorHeight(SPAWN_POSITION.x, 0.25, SPAWN_POSITION.z);
    this.camera.position.set(SPAWN_POSITION.x, floorY + 1.6, SPAWN_POSITION.z);
    this.camera.rotation.set(SPAWN_PITCH, SPAWN_YAW, 0, 'YXZ');
    this.velocity.set(0, 0);
  }

  public update(delta: number): void {
    if (!this.isTourActive()) return;

    const dt = Math.min(delta, 0.05);
    const keyForward = (this.keys.forward ? 1 : 0) - (this.keys.backward ? 1 : 0);
    const keyRight = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);

    const rawForward = THREE.MathUtils.clamp(keyForward + this.analogInput.y, -1, 1);
    const rawRight = THREE.MathUtils.clamp(keyRight + this.analogInput.x, -1, 1);

    const inputLen = Math.hypot(rawRight, rawForward);
    const normScale = inputLen > 1 ? 1 / inputLen : 1;
    const normRight = rawRight * normScale;
    const normForward = rawForward * normScale;

    const blend = 1 - Math.exp(-ACCEL_DAMPING * dt);
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, normRight * WALK_SPEED, blend);
    this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, normForward * WALK_SPEED, blend);

    if (Math.abs(this.velocity.x) < 0.002 && Math.abs(this.velocity.y) < 0.002) {
      return;
    }

    this.camera.getWorldDirection(this.forwardVec);
    this.forwardVec.y = 0;
    if (this.forwardVec.lengthSq() > 1e-6) {
      this.forwardVec.normalize();
    }
    this.rightVec.crossVectors(this.forwardVec, this.upVec).normalize();

    const moveX = (this.forwardVec.x * this.velocity.y + this.rightVec.x * this.velocity.x) * dt;
    const moveZ = (this.forwardVec.z * this.velocity.y + this.rightVec.z * this.velocity.x) * dt;

    const resolved = this.collision.resolveMovement(this.camera.position, moveX, moveZ);
    this.camera.position.copy(resolved);
  }

  public dispose(): void {
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearMovementKeys);
    this.controls.dispose();
  }

  private readonly handlePointerLockError = (): void => {
    this.onLockErrorCb?.();
  };

  private readonly clearMovementKeys = (): void => {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.analogInput.set(0, 0);
    this.velocity.set(0, 0);
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    switch (event.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = true;
        break;
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    switch (event.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = false;
        break;
    }
  };
}

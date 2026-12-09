import * as THREE from 'three';
import type { InteractableKind, InteractableState } from '../types/room';

interface DoorEntry {
  id: 'door-inner' | 'door-outer';
  clip: THREE.AnimationClip;
  action: THREE.AnimationAction;
  isOpen: boolean;
}

export class DoorAnimator {
  private readonly doors = new Map<'door-inner' | 'door-outer', DoorEntry>();

  constructor(mixer: THREE.AnimationMixer, animations: THREE.AnimationClip[]) {
    this.registerDoor(mixer, animations, 'door-inner', 'bukapintu1');
    this.registerDoor(mixer, animations, 'door-outer', 'bukapintu2');
  }

  public getInteractable(id: 'door-inner' | 'door-outer'): InteractableState {
    const entry = this.requireDoor(id);
    return {
      id: id as InteractableKind,
      get isActive() {
        return entry.isOpen;
      },
      getPromptText: () => (entry.isOpen ? 'Click to Close Door' : 'Click to Open Door'),
      toggle: () => this.toggleDoor(id),
    };
  }

  public toggleDoor(id: 'door-inner' | 'door-outer'): boolean {
    const entry = this.requireDoor(id);
    entry.isOpen = !entry.isOpen;

    // Aturan wajib AGENTS.md: LoopOnce + clampWhenFinished + toggle timeScale 1 / -1
    entry.action.loop = THREE.LoopOnce;
    entry.action.clampWhenFinished = true;
    entry.action.enabled = true;
    entry.action.paused = false;
    entry.action.timeScale = entry.isOpen ? 1 : -1;

    if (!entry.isOpen && entry.action.time === 0) {
      entry.action.time = entry.clip.duration;
    }

    entry.action.play();
    return entry.isOpen;
  }

  public getOpenProgress(id: string): number {
    if (id !== 'door-inner' && id !== 'door-outer') return 0;
    const entry = this.doors.get(id);
    if (!entry || entry.clip.duration <= 0) return 0;
    return THREE.MathUtils.clamp(entry.action.time / entry.clip.duration, 0, 1);
  }

  public isDoorPassable(id: string): boolean {
    if (id !== 'door-inner' && id !== 'door-outer') return false;
    const entry = this.doors.get(id);
    if (!entry) return false;
    return entry.isOpen && this.getOpenProgress(id) >= 0.6;
  }

  private registerDoor(
    mixer: THREE.AnimationMixer,
    animations: THREE.AnimationClip[],
    id: 'door-inner' | 'door-outer',
    clipName: string
  ): void {
    const clip = THREE.AnimationClip.findByName(animations, clipName);
    if (!clip) {
      throw new Error(`Animation clip pintu "${clipName}" tidak ditemukan di dalam model GLB.`);
    }
    const action = mixer.clipAction(clip);
    action.loop = THREE.LoopOnce;
    action.clampWhenFinished = true;
    action.time = 0;

    this.doors.set(id, { id, clip, action, isOpen: false });
  }

  private requireDoor(id: 'door-inner' | 'door-outer'): DoorEntry {
    const entry = this.doors.get(id);
    if (!entry) {
      throw new Error(`Status pintu "${id}" belum terdaftar.`);
    }
    return entry;
  }
}

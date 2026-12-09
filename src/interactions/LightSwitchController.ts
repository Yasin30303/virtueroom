import * as THREE from 'three';
import type { InteractableKind, InteractableState, RoomAssetRefs } from '../types/room';

const CALIBRATED_LIGHT_INTENSITY = 18;
const CALIBRATED_LIGHT_DISTANCE = 14;
const CALIBRATED_EMISSIVE_INTENSITY = 1.3;
const FADE_SPEED = 16;

interface SwitchUnit {
  id: 'switch-inner' | 'switch-outer';
  labelTarget: string;
  clip: THREE.AnimationClip;
  action: THREE.AnimationAction;
  light: THREE.PointLight;
  diffuserMaterial: THREE.MeshStandardMaterial;
  isOn: boolean;
}

export class LightSwitchController {
  private readonly units = new Map<'switch-inner' | 'switch-outer', SwitchUnit>();

  constructor(mixer: THREE.AnimationMixer, assets: RoomAssetRefs) {
    this.registerUnit(
      mixer,
      assets.animations,
      'switch-inner',
      'Inner Light',
      'saklar1',
      assets.lightInner,
      assets.diffuserInnerMaterial
    );

    this.registerUnit(
      mixer,
      assets.animations,
      'switch-outer',
      'Outer Light',
      'saklar2',
      assets.lightOuter,
      assets.diffuserOuterMaterial
    );
  }

  public getInteractable(id: 'switch-inner' | 'switch-outer'): InteractableState {
    const unit = this.requireUnit(id);
    return {
      id: id as InteractableKind,
      get isActive() {
        return unit.isOn;
      },
      getPromptText: () =>
        unit.isOn
          ? `Click to Turn Off ${unit.labelTarget}`
          : `Click to Turn On ${unit.labelTarget}`,
      toggle: () => this.toggleSwitch(id),
    };
  }

  public toggleSwitch(id: 'switch-inner' | 'switch-outer'): boolean {
    const unit = this.requireUnit(id);
    unit.isOn = !unit.isOn;

    // Aturan wajib AGENTS.md: LoopOnce + clampWhenFinished + toggle timeScale 1 / -1
    unit.action.loop = THREE.LoopOnce;
    unit.action.clampWhenFinished = true;
    unit.action.enabled = true;
    unit.action.paused = false;
    unit.action.timeScale = unit.isOn ? 1 : -1;

    if (!unit.isOn && unit.action.time === 0) {
      unit.action.time = unit.clip.duration;
    }

    unit.action.play();
    return unit.isOn;
  }

  public update(delta: number): void {
    const blend = 1 - Math.exp(-FADE_SPEED * Math.min(delta, 0.05));
    for (const unit of this.units.values()) {
      const targetLight = unit.isOn ? CALIBRATED_LIGHT_INTENSITY : 0;
      const targetEmissive = unit.isOn ? CALIBRATED_EMISSIVE_INTENSITY : 0;

      unit.light.intensity = THREE.MathUtils.lerp(unit.light.intensity, targetLight, blend);
      unit.diffuserMaterial.emissiveIntensity = THREE.MathUtils.lerp(
        unit.diffuserMaterial.emissiveIntensity,
        targetEmissive,
        blend
      );
    }
  }

  private registerUnit(
    mixer: THREE.AnimationMixer,
    animations: THREE.AnimationClip[],
    id: 'switch-inner' | 'switch-outer',
    labelTarget: string,
    clipName: string,
    light: THREE.PointLight,
    diffuserMaterial: THREE.MeshStandardMaterial
  ): void {
    const clip = THREE.AnimationClip.findByName(animations, clipName);
    if (!clip) {
      throw new Error(`Animation clip saklar "${clipName}" tidak ditemukan di dalam model GLB.`);
    }

    const action = mixer.clipAction(clip);
    action.loop = THREE.LoopOnce;
    action.clampWhenFinished = true;
    action.time = 0;

    // Kalibrasi jarak dan intensitas awal (lampu mulai dalam kondisi mati)
    light.distance = CALIBRATED_LIGHT_DISTANCE;
    light.decay = 2;
    light.intensity = 0;
    diffuserMaterial.emissiveIntensity = 0;

    this.units.set(id, {
      id,
      labelTarget,
      clip,
      action,
      light,
      diffuserMaterial,
      isOn: false,
    });
  }

  private requireUnit(id: 'switch-inner' | 'switch-outer'): SwitchUnit {
    const unit = this.units.get(id);
    if (!unit) {
      throw new Error(`Unit saklar "${id}" belum terdaftar.`);
    }
    return unit;
  }
}

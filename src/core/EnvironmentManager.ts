import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { TimeMode, TimePreset } from '../types/room';

interface PresetLightingConfig {
  label: string;
  hdriPath: string;
  sunColor: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  envIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
}

const PRESET_CONFIGS: Record<TimePreset, PresetLightingConfig> = {
  pagi: {
    label: 'Morning',
    hdriPath: '/hdri/morning.hdr',
    sunColor: 0xffd7a6,
    sunIntensity: 1.55,
    sunPosition: [-9, 4.5, -2.5],
    envIntensity: 0.72,
    hemiSkyColor: 0xffe4c4,
    hemiGroundColor: 0x4b4640,
    hemiIntensity: 0.35,
  },
  siang: {
    label: 'Noon',
    hdriPath: '/hdri/midday.hdr',
    sunColor: 0xfff8ec,
    sunIntensity: 2.15,
    sunPosition: [-6.5, 11.5, 2.5],
    envIntensity: 0.85,
    hemiSkyColor: 0xdcecff,
    hemiGroundColor: 0x5c5750,
    hemiIntensity: 0.42,
  },
  sore: {
    label: 'Dusk',
    hdriPath: '/hdri/dusk.hdr',
    sunColor: 0xff9354,
    sunIntensity: 1.35,
    sunPosition: [-10, 3.2, -3.2],
    envIntensity: 0.65,
    hemiSkyColor: 0xffb380,
    hemiGroundColor: 0x3b353c,
    hemiIntensity: 0.32,
  },
  malam: {
    label: 'Night',
    hdriPath: '/hdri/night.hdr',
    sunColor: 0x8fb5ff,
    sunIntensity: 0.38,
    sunPosition: [-7, 9, -2],
    envIntensity: 0.36,
    hemiSkyColor: 0x354b73,
    hemiGroundColor: 0x161822,
    hemiIntensity: 0.28,
  },
};

export function resolvePresetForDate(date: Date): TimePreset {
  const minutes = date.getHours() * 60 + date.getMinutes();
  // 05:30 (330) - 09:00 (540): Pagi
  if (minutes >= 330 && minutes < 540) return 'pagi';
  // 09:00 (540) - 15:30 (930): Siang
  if (minutes >= 540 && minutes < 930) return 'siang';
  // 15:30 (930) - 18:30 (1110): Sore
  if (minutes >= 930 && minutes < 1110) return 'sore';
  // 18:30 - 05:30: Malam
  return 'malam';
}

export function getPresetLabel(preset: TimePreset): string {
  return PRESET_CONFIGS[preset].label;
}

export class EnvironmentManager {
  private readonly scene: THREE.Scene;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly hdrLoader = new HDRLoader();
  private readonly envCache = new Map<TimePreset, THREE.WebGLRenderTarget>();
  private readonly pendingLoads = new Map<TimePreset, Promise<THREE.Texture>>();

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private mode: TimeMode = 'auto';
  private activePreset: TimePreset;
  private requestSeq = 0;
  private autoTimerId: number | null = null;
  private onChangeCallback?: (mode: TimeMode, activePreset: TimePreset) => void;

  private targetSunColor = new THREE.Color();
  private targetHemiSky = new THREE.Color();
  private targetHemiGround = new THREE.Color();
  private targetSunPos = new THREE.Vector3();
  private targetSunIntensity = 1.5;
  private targetHemiIntensity = 0.35;
  private targetEnvIntensity = 0.8;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.sunLight = new THREE.DirectionalLight(0xfff8ec, 2.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 32;
    this.sunLight.shadow.camera.left = -7.5;
    this.sunLight.shadow.camera.right = 7.5;
    this.sunLight.shadow.camera.top = 7.5;
    this.sunLight.shadow.camera.bottom = -7.5;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.target.position.set(0.8, 1.0, -1.5);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xdcecff, 0x5c5750, 0.4);
    this.scene.add(this.hemiLight);

    this.activePreset = resolvePresetForDate(new Date());
    this.applyImmediateTargets(this.activePreset);
  }

  public onStateChange(cb: (mode: TimeMode, activePreset: TimePreset) => void): void {
    this.onChangeCallback = cb;
  }

  public getMode(): TimeMode {
    return this.mode;
  }

  public getActivePreset(): TimePreset {
    return this.activePreset;
  }

  public async init(): Promise<void> {
    await this.applyPreset(this.activePreset, true);
    this.startAutoPolling();
    this.preloadRemainingPresets();
  }

  public async setMode(mode: TimeMode): Promise<void> {
    this.mode = mode;
    const preset = mode === 'auto' ? resolvePresetForDate(new Date()) : mode;
    this.onChangeCallback?.(this.mode, preset);
    await this.applyPreset(preset, false);
  }

  public update(delta: number): void {
    const t = Math.min(1, delta * 3.5);
    this.sunLight.color.lerp(this.targetSunColor, t);
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, this.targetSunIntensity, t);
    this.sunLight.position.lerp(this.targetSunPos, t);

    this.hemiLight.color.lerp(this.targetHemiSky, t);
    this.hemiLight.groundColor.lerp(this.targetHemiGround, t);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, this.targetHemiIntensity, t);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(
      this.scene.environmentIntensity,
      this.targetEnvIntensity,
      t
    );
  }

  public dispose(): void {
    if (this.autoTimerId !== null) {
      window.clearInterval(this.autoTimerId);
      this.autoTimerId = null;
    }
    for (const target of this.envCache.values()) {
      target.dispose();
    }
    this.envCache.clear();
    this.pmremGenerator.dispose();
  }

  private applyImmediateTargets(preset: TimePreset): void {
    const cfg = PRESET_CONFIGS[preset];
    this.targetSunColor.setHex(cfg.sunColor);
    this.targetHemiSky.setHex(cfg.hemiSkyColor);
    this.targetHemiGround.setHex(cfg.hemiGroundColor);
    this.targetSunPos.set(...cfg.sunPosition);
    this.targetSunIntensity = cfg.sunIntensity;
    this.targetHemiIntensity = cfg.hemiIntensity;
    this.targetEnvIntensity = cfg.envIntensity;
  }

  private async applyPreset(preset: TimePreset, immediate: boolean): Promise<void> {
    this.activePreset = preset;
    this.applyImmediateTargets(preset);

    if (immediate) {
      this.sunLight.color.copy(this.targetSunColor);
      this.sunLight.intensity = this.targetSunIntensity;
      this.sunLight.position.copy(this.targetSunPos);
      this.hemiLight.color.copy(this.targetHemiSky);
      this.hemiLight.groundColor.copy(this.targetHemiGround);
      this.hemiLight.intensity = this.targetHemiIntensity;
      this.scene.environmentIntensity = this.targetEnvIntensity;
    }

    const seq = ++this.requestSeq;
    const envMap = await this.loadPresetTexture(preset);
    if (seq !== this.requestSeq) return;

    this.scene.background = envMap;
    this.scene.environment = envMap;
    this.onChangeCallback?.(this.mode, this.activePreset);
  }

  private loadPresetTexture(preset: TimePreset): Promise<THREE.Texture> {
    const cached = this.envCache.get(preset);
    if (cached) return Promise.resolve(cached.texture);

    const existing = this.pendingLoads.get(preset);
    if (existing) return existing;

    const promise = this.hdrLoader
      .loadAsync(PRESET_CONFIGS[preset].hdriPath)
      .then((rawEquirect) => {
        const renderTarget = this.pmremGenerator.fromEquirectangular(rawEquirect);
        rawEquirect.dispose();
        this.envCache.set(preset, renderTarget);
        this.pendingLoads.delete(preset);
        return renderTarget.texture;
      })
      .catch((err) => {
        this.pendingLoads.delete(preset);
        throw err;
      });

    this.pendingLoads.set(preset, promise);
    return promise;
  }

  private startAutoPolling(): void {
    this.autoTimerId = window.setInterval(() => {
      if (this.mode !== 'auto') {
        this.onChangeCallback?.(this.mode, this.activePreset);
        return;
      }
      const expected = resolvePresetForDate(new Date());
      if (expected !== this.activePreset) {
        void this.applyPreset(expected, false);
      } else {
        this.onChangeCallback?.(this.mode, this.activePreset);
      }
    }, 15_000);
  }

  private preloadRemainingPresets(): void {
    const all: TimePreset[] = ['pagi', 'siang', 'sore', 'malam'];
    for (const preset of all) {
      if (preset !== this.activePreset) {
        void this.loadPresetTexture(preset).catch(() => {
          // Preload opsional: kegagalan ditangani saat user memilih preset secara eksplisit
        });
      }
    }
  }
}

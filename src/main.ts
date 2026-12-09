import './style.css';
import * as THREE from 'three';
import { CollisionSystem } from './controls/CollisionSystem';
import { FirstPersonController } from './controls/FirstPersonController';
import { EnvironmentManager } from './core/EnvironmentManager';
import { createRenderer } from './core/RendererSetup';
import { loadRoomModel } from './core/SceneLoader';
import { DoorAnimator } from './interactions/DoorAnimator';
import { InteractionManager } from './interactions/InteractionManager';
import { LightSwitchController } from './interactions/LightSwitchController';
import type { TimeMode } from './types/room';
import { HudManager } from './ui/HudManager';

const TIME_SHORTCUTS: Record<string, TimeMode> = {
  Digit1: 'auto',
  Digit2: 'pagi',
  Digit3: 'siang',
  Digit4: 'sore',
  Digit5: 'malam',
};

async function bootstrap(): Promise<void> {
  const viewport = document.getElementById('viewport');
  if (!viewport) {
    throw new Error('Elemen #viewport tidak ditemukan.');
  }

  const hud = new HudManager();
  const { renderer, dispose: disposeRenderer } = createRenderer(viewport);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    68,
    window.innerWidth / window.innerHeight,
    0.08,
    120
  );

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);

  const envManager = new EnvironmentManager(scene, renderer);
  hud.updateTimeWidget(envManager.getMode(), envManager.getActivePreset());
  envManager.onStateChange((mode, preset) => {
    hud.updateTimeWidget(mode, preset);
  });

  let fppController: FirstPersonController | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let switchController: LightSwitchController | null = null;
  let interactionManager: InteractionManager | null = null;

  const selectTimeMode = (mode: TimeMode) => {
    void envManager.setMode(mode).catch(() => {
      hud.showToast('Failed to load HDRI sky environment.');
    });
  };

  hud.bindActions({
    onStartTour: () => {
      fppController?.lock();
    },
    onResetPosition: () => {
      fppController?.resetPosition();
      hud.showToast('Position reset to start.');
    },
    onSelectTimeMode: selectTimeMode,
  });

  try {
    const envPromise = envManager.init();
    const assets = await loadRoomModel(renderer, (info) => {
      hud.setLoadProgress(info);
    });

    hud.setLoadProgress({
      percent: 100,
      loadedBytes: 1,
      totalBytes: 1,
      phase: 'environment',
    });
    await envPromise;

    scene.add(assets.root);

    mixer = new THREE.AnimationMixer(assets.root);
    const doorAnimator = new DoorAnimator(mixer, assets.animations);
    switchController = new LightSwitchController(mixer, assets);

    const collision = new CollisionSystem(
      assets.walkableFloors,
      assets.collidableMeshes,
      [
        { id: 'door-inner', leaf: assets.doorInnerLeaf },
        { id: 'door-outer', leaf: assets.doorOuterLeaf },
      ],
      (doorId) => doorAnimator.isDoorPassable(doorId)
    );

    fppController = new FirstPersonController(camera, renderer.domElement, collision);
    scene.add(fppController.controls.object);

    fppController.onLockChange((locked) => {
      hud.setPointerLocked(locked);
    });
    fppController.onLockError(() => {
      hud.showToast('Please wait a moment before locking the cursor again.');
    });

    interactionManager = new InteractionManager(camera, assets, [
      doorAnimator.getInteractable('door-inner'),
      doorAnimator.getInteractable('door-outer'),
      switchController.getInteractable('switch-inner'),
      switchController.getInteractable('switch-outer'),
    ]);
    interactionManager.onTargetChange((prompt) => {
      hud.setInteractionPrompt(prompt);
    });

    hud.setReady();
  } catch (err) {
    console.error('Failed to initialize 3D Virtual Room Tour:', err);
    hud.setLoadError('Failed to load 3D assets. Please check model/HDRI files and reload.');
    return;
  }

  const onMouseDown = (event: MouseEvent) => {
    if (event.button !== 0) return;
    if (!fppController?.isLocked()) return;
    interactionManager?.triggerActiveInteraction();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const mode = TIME_SHORTCUTS[event.code];
    if (mode) {
      selectTimeMode(mode);
      return;
    }
    if (event.code === 'KeyR' && fppController) {
      fppController.resetPosition();
      hud.showToast('Position reset to start.');
    }
  };

  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('keydown', onKeyDown);

  let prevTime = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const delta = Math.min((now - prevTime) / 1000, 0.1);
    prevTime = now;

    mixer?.update(delta);
    fppController?.update(delta);
    interactionManager?.update(fppController?.isLocked() ?? false);
    switchController?.update(delta);
    envManager.update(delta);

    renderer.render(scene, camera);
  });

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('keydown', onKeyDown);
    fppController?.dispose();
    envManager.dispose();
    disposeRenderer();
  });
}

void bootstrap();

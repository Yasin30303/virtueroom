import type * as THREE from 'three';

export type TimePreset = 'pagi' | 'siang' | 'sore' | 'malam';
export type TimeMode = 'auto' | TimePreset;

export type InteractableKind =
  | 'door-inner'
  | 'door-outer'
  | 'switch-inner'
  | 'switch-outer';

export interface InteractableState {
  id: InteractableKind;
  isActive: boolean;
  getPromptText: () => string;
  toggle: () => void;
}

export interface LoadProgressInfo {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  phase: 'downloading' | 'decoding' | 'environment' | 'ready';
}

export interface RoomAssetRefs {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
  doorInnerLeaf: THREE.Object3D;
  doorOuterLeaf: THREE.Object3D;
  switchInnerMesh: THREE.Object3D;
  switchOuterMesh: THREE.Object3D;
  switchInnerSocket?: THREE.Object3D;
  switchOuterSocket?: THREE.Object3D;
  lightInner: THREE.PointLight;
  lightOuter: THREE.PointLight;
  diffuserInnerMaterial: THREE.MeshStandardMaterial;
  diffuserOuterMaterial: THREE.MeshStandardMaterial;
  walkableFloors: THREE.Object3D[];
  collidableMeshes: THREE.Mesh[];
}

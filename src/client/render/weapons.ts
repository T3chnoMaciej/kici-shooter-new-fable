// SCAFFOLD STUB - the weapons author replaces this whole file (see contracts.ts: createWeaponMesh, createViewModel).
import * as THREE from 'three';
import type { SkinId, WeaponId } from '../../shared/types';
import type { IViewModel, Quality } from '../contracts';
import { toonMaterial } from './toon';

export function createWeaponMesh(_id: WeaponId, _skin: SkinId): THREE.Object3D {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.5), toonMaterial(0x8a8f99));
  m.position.z = -0.2;
  g.add(m);
  g.userData.muzzle = new THREE.Vector3(0, 0, -0.45);
  return g;
}
export function createViewModel(_quality: Quality): IViewModel {
  throw new Error('viewmodel stub');
}

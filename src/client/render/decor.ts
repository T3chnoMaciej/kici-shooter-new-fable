// SCAFFOLD STUB - the decor author replaces this whole file, keeping the exports below.
import * as THREE from 'three';
import type { Decor } from '../../shared/types';
import type { Quality } from '../contracts';

export interface DecorInstance {
  object: THREE.Object3D;
  /** Animated decor is kept as-is and gets update(); static decor may be merged (baked) by the map scene. */
  animated: boolean;
  update?(dtS: number, timeS: number): void;
  dispose?(): void;
}

export function createDecor(_d: Decor, _quality: Quality): DecorInstance | null {
  return null;
}

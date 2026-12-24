/**
 * Kici-Shooter 67 - weapons module entry point (see contracts.ts).
 *
 *   createWeaponMesh(id, skin, opts?)  the twelve toy weapons in seven skins (weapon-meshes.ts, built with weapon-kit.ts)
 *                                      grip at the origin, barrel along -Z, userData.muzzle = local barrel tip,
 *                                      optional userData.spinNode / breakNode / ammoNodes / animate(t)
 *   createViewModel(quality)           first-person weapon + paws incl. the SIX SEVEN dance (viewmodel.ts)
 */
export { createWeaponMesh, WEAPON_MESH_IDS } from './weapon-meshes';
export type { WeaponMeshOpts } from './weapon-meshes';
export { createViewModel } from './viewmodel';

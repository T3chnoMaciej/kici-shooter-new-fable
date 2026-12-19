/** Kici-Shooter 67 - map registry. */
import type { MapDef } from '../types';
import { map as pokoj } from './pokoj';
import { map as kuchnia } from './kuchnia';
import { map as plac } from './plac';
import { map as karton } from './karton';
import { map as kosmos } from './kosmos';

export const MAPS: Record<string, MapDef> = {
  [pokoj.id]: pokoj,
  [kuchnia.id]: kuchnia,
  [plac.id]: plac,
  [karton.id]: karton,
  [kosmos.id]: kosmos,
};
export const MAP_IDS: string[] = Object.keys(MAPS);
export function getMap(id: string): MapDef {
  return MAPS[id] ?? MAPS[MAP_IDS[0]];
}

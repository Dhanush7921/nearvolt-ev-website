import { LOCATIONS } from '../config/locations';
import { mapsUrl } from './maps';

export type PlannedArea = { area: string; city: string };

export const PLANNED_AREAS: PlannedArea[] = LOCATIONS.flatMap((l) => l.areas.map((area) => ({ area, city: l.city })));

/** Upper and lower case, accents, spaces and punctuation make no difference to a search. */
const plain = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Areas whose name contains the text. Blank text lists every area; text without letters or digits matches none. */
export function searchAreas(text: string): PlannedArea[] {
  if (!text.trim()) return PLANNED_AREAS;
  const q = plain(text);
  return q ? PLANNED_AREAS.filter((a) => plain(a.area).includes(q)) : [];
}

export const areaMapsUrl = (a: PlannedArea) => mapsUrl(`${a.area}, ${a.city}`);

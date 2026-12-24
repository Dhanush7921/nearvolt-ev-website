// One connector list for the whole website, so every page and form uses the same names.
export const CONNECTOR = {
  type2: 'Type 2 (AC)',
  ccs2: 'CCS2 (DC fast)',
  bharatAc: 'Bharat AC-001',
  bharatDc: 'Bharat DC-001',
  socket: '15 A socket (portable charger)',
  type7: 'Type 7 (LECCS)',
  type6: 'Type 6 (LEVDC)',
  brand: 'Brand-specific',
} as const;
export const NOT_SURE = 'Not sure';

const C = CONNECTOR;
export const CAR_CONNECTORS: string[] = [C.type2, C.ccs2, C.bharatAc, C.bharatDc, C.socket];
export const BIKE_CONNECTORS: string[] = [C.socket, C.type7, C.type6, C.brand];
export const ALL_CONNECTORS: string[] = Object.values(C);

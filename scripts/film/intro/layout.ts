// Shared maths and the ground plan. The plan is an original, simplified pattern inspired by Visakhapatnam:
// a beach road on the shore, a highway behind it, cross streets, and a headland to the south. It is not a map.
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (u: number) => u * u * (3 - 2 * u);

/** Shoreline (x) at a given z; the sea is on the -x side. Same formula as in the ground shader. */
export const coastX = (z: number) => -17 + 7 * Math.sin(z * 0.013 + 0.6) - 46 * Math.exp(-(((z + 175) / 46) ** 2)) + 16 * Math.exp(-(((z + 105) / 34) ** 2)) - 9 * Math.exp(-(((z - 150) / 60) ** 2));

/** The route from the lane to the charging point, u in 0..1. */
export function routePoint(u: number): [number, number, number] {
  const z = mix(-75, 0.1, u);
  const k = smooth(clamp((z + 14.5) / 14.6));
  return [mix(2.05, 6.95, k), 0.03, z];
}

export const ROADS: number[][][] = [
  [[0, -240], [0, -120], [0, -40], [0, 40], [0, 130], [4, 260]], // beach road
  [[96, -260], [88, -150], [74, -60], [78, 30], [100, 120], [132, 250]], // highway
  [[0, -96], [34, -88], [80, -100], [150, -120], [230, -118]],
  [[0, -34], [38, -38], [75, -30], [140, -44], [220, -40]],
  [[0, 34], [30, 40], [78, 32], [150, 44], [240, 36]],
  [[0, 98], [44, 104], [93, 100], [160, 118], [240, 112]],
  [[150, -120], [146, -44], [152, 44], [160, 118], [176, 220]],
  [[-52, -178], [-30, -170], [0, -150], [40, -128], [80, -100]], // headland road
  [[0, 160], [50, 172], [110, 166], [176, 180]],
  [[38, -38], [34, 0], [30, 40], [44, 104]],
];

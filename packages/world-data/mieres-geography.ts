import type { Scenario } from '../core/schema';

type Point = [number, number];
type Province = Scenario['provinces'][number];
export const seaward = 'mieres-seaward';

// HD control points, registered to the existing LGMAP peninsula. Each internal
// boundary is authored once. Neither the decorative eastern islands nor the
// mountains beyond the southern frontier convey a movement right.
const westRiver: Point[] = [
  [269, 1911],
  [273, 1934],
  [272, 1949],
  [283, 1974],
  [279, 1999],
  [266, 2025],
  [265, 2052],
  [284, 2057],
  [304, 2063],
  [314, 2074],
];
const ghaeleNorth: Point[] = [
  [269, 1911],
  [281, 1909],
  [295, 1914],
  [311, 1935],
  [326, 1955],
  [343, 1962],
  [359, 1957],
  [377, 1968],
  [385, 1986],
  [399, 1991],
];
const mielenNorth: Point[] = [
  [399, 1991],
  [411, 1981],
  [426, 1973],
  [450, 1966],
  [466, 1959],
  [482, 1957],
  [501, 1947],
  [522, 1943],
  [540, 1935],
];
const lathierNorth: Point[] = [
  [540, 1935],
  [553, 1933],
  [569, 1935],
  [594, 1928],
  [608, 1933],
  [602, 1949],
  [584, 1966],
  [602, 1978],
  [621, 1989],
  [637, 1985],
  [644, 1975],
];
const cape: Point[] = [
  [644, 1975],
  [655, 1964],
  [674, 1962],
  [690, 1967],
  [705, 1959],
  [729, 1957],
  [741, 1961],
  [759, 1958],
  [776, 1964],
  [800, 1951],
  [807, 1963],
  [801, 1982],
  [791, 1996],
  [787, 2016],
  [772, 2012],
  [752, 2012],
  [739, 2020],
  [735, 2031],
];
const east: Point[] = [
  [735, 2031],
  [742, 2037],
  [759, 2044],
  [739, 2060],
  [726, 2070],
  [706, 2071],
  [681, 2076],
  [663, 2084],
  [644, 2102],
  [622, 2110],
  [609, 2118],
];
const south: Point[] = [
  [609, 2118],
  [615, 2131],
  [624, 2144],
  [611, 2159],
  [587, 2170],
  [570, 2174],
  [547, 2187],
  [530, 2194],
  [510, 2201],
  [496, 2208],
  [483, 2216],
  [467, 2209],
];
const frontier: Point[] = [
  [467, 2209],
  [456, 2191],
  [446, 2175],
  [439, 2157],
  [453, 2142],
  [475, 2131],
  [493, 2118],
  [512, 2111],
];
const brenlieSouth: Point[] = [
  [439, 2157],
  [421, 2138],
  [406, 2133],
  [381, 2147],
  [356, 2152],
  [327, 2161],
  [292, 2160],
  [293, 2144],
  [302, 2127],
  [319, 2108],
  [323, 2089],
  [314, 2074],
];
const gm: Point[] = [
  [399, 1991],
  [396, 2014],
  [396, 2058],
];
const gb: Point[] = [
  [314, 2074],
  [334, 2062],
  [356, 2050],
  [377, 2056],
  [396, 2058],
];
const bm: Point[] = [
  [396, 2058],
  [413, 2060],
  [435, 2070],
  [453, 2074],
];
const bs: Point[] = [
  [453, 2074],
  [455, 2090],
  [475, 2098],
  [496, 2091],
  [512, 2094],
];
const bd: Point[] = [
  [512, 2094],
  [511, 2104],
  [512, 2111],
];
const ms: Point[] = [
  [453, 2074],
  [466, 2050],
  [491, 2043],
  [548, 2043],
];
const ml: Point[] = [
  [540, 1935],
  [549, 1971],
  [548, 2000],
  [548, 2043],
];
const ls: Point[] = [
  [548, 2043],
  [569, 2044],
  [585, 2059],
  [607, 2065],
];
const lc: Point[] = [
  [607, 2065],
  [627, 2057],
  [642, 2037],
  [657, 2028],
];
const lp: Point[] = [
  [644, 1975],
  [651, 1990],
  [654, 2007],
  [657, 2028],
];
const cp: Point[] = [
  [657, 2028],
  [690, 2023],
  [714, 2024],
  [735, 2031],
];
const sc: Point[] = [
  [607, 2065],
  [604, 2081],
  [598, 2096],
  [598, 2108],
];
const sd: Point[] = [
  [512, 2094],
  [536, 2090],
  [553, 2096],
  [579, 2102],
  [598, 2108],
];
const cd: Point[] = [
  [598, 2108],
  [609, 2118],
];
const reverse = (path: Point[]) => [...path].reverse();
function ring(...paths: Point[][]) {
  return paths.flatMap((path) => path.slice(0, -1));
}
const terrainCodes = { forest: 1, plains: 2, mountains: 3 } as const;
type District = { center: Point; terrain: keyof typeof terrainCodes; polygon: Point[] };
const shapes: Record<string, District> = {
  Seaward: {
    center: [710, 1984],
    terrain: 'forest',
    polygon: ring(cape, reverse(cp), reverse(lp)),
  },
  Brenlie: {
    center: [380, 2106],
    terrain: 'mountains',
    polygon: ring(gb, bm, bs, bd, reverse(frontier.slice(3)), brenlieSouth),
  },
  Crenier: {
    center: [658, 2058],
    terrain: 'forest',
    polygon: ring(lc, cp, east, reverse(cd), reverse(sc)),
  },
  Dhalier: {
    center: [550, 2137],
    terrain: 'forest',
    polygon: ring(sd, cd, south, frontier, reverse(bd)),
  },
  Ghaele: {
    center: [334, 2009],
    terrain: 'plains',
    polygon: ring(ghaeleNorth, gm, reverse(gb), reverse(westRiver)),
  },
  Lathier: {
    center: [592, 2012],
    terrain: 'forest',
    polygon: ring(lathierNorth, lp, reverse(lc), reverse(ls), reverse(ml)),
  },
  Mielen: {
    center: [472, 2011],
    terrain: 'forest',
    polygon: ring(mielenNorth, ml, reverse(ms), reverse(bm), reverse(gm)),
  },
  Serien: {
    center: [535, 2067],
    terrain: 'forest',
    polygon: ring(ms, ls, sc, reverse(sd), reverse(bs)),
  },
};
export const provinceId = (name: string) => 'mieres-' + name.toLowerCase();
// The junction at the end of one path is the start of the next. Ring
// assembly keeps only one of those two coordinate pairs.
const samePoint = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
export function district(
  name: string,
  magicPotential: number,
  provenance: Province['provenance'],
): Province {
  const shape = shapes[name]!;
  // Only a shared edge counts. A point contact cannot create a pass.
  const neighbors = Object.entries(shapes).filter(
    ([other, b]) =>
      name !== other &&
      shape.polygon.some((a, i) =>
        b.polygon.some(
          (c, j) =>
            samePoint(a, b.polygon[(j + 1) % b.polygon.length]!) &&
            samePoint(c, shape.polygon[(i + 1) % shape.polygon.length]!),
        ),
      ),
  );
  const movement = neighbors.map(([n, s]) => ({
    to: provinceId(n),
    code: terrainCodes[s.terrain],
  }));
  return {
    id: provinceId(name),
    name,
    regionId: 'mieres',
    ...shape,
    rings: [shape.polygon],
    movement,
    adjacent: movement.map((m) => m.to),
    maxLevel: 10,
    magicPotential,
    provenance,
    musterPopulation: ['human'],
  };
}

// Aerele, Braeme, Ilien, Abbatuor and the Imperial City, from Seaward.
// The western voyage rounds Bliene and enters the bay from the south-west.
export const straits: NonNullable<Scenario['maritimeRoutes']> = [
  {
    from: seaward,
    to: 'anuire-province-015',
    course: [
      [696, 1964],
      [659, 1906],
      [637, 1849],
      [642, 1781],
      [613, 1738],
    ],
  },
  {
    from: seaward,
    to: 'anuire-province-023',
    course: [
      [708, 1959],
      [733, 1896],
      [770, 1814],
      [837, 1751],
    ],
  },
  {
    from: seaward,
    to: 'anuire-province-021',
    course: [
      [721, 1958],
      [790, 1885],
      [881, 1846],
      [900, 1810],
      [884, 1756],
    ],
  },
  {
    from: seaward,
    to: 'anuire-province-001',
    course: [
      [739, 1962],
      [808, 1922],
      [902, 1896],
      [988, 1846],
    ],
  },
  {
    from: seaward,
    to: 'anuire-province-100',
    course: [
      [670, 1963],
      [595, 1882],
      [469, 1811],
      [395, 1753],
      [400, 1644],
      [425, 1561],
      [484, 1575],
      [542, 1570],
    ],
  },
];

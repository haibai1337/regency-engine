import type { Scenario } from '../core/schema';
import { insideProvince } from '../core/geometry';

type Point = [number, number];
type Province = Scenario['provinces'][number];
type Terrain = 'forest' | 'hills' | 'plains';
const codes = { forest: 1, plains: 2, mountains: 3, 'heavy-mountains': 4, hills: 6 } as const;
export const daubreisch = 'kiergard-daubreisch';
export const kiergardId = (name: string) => 'kiergard-' + name.toLowerCase().replace('ü', 'u');

const reverse = (edge: Point[]) => [...edge].reverse();
const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];

// Walk the actual clockwise Sierra outline, cutting runs at shared junctions.
// The two ends can lie midway along a longer, unsplit PROVMAP segment.
function nativeArc(p: Province, from: Point, to: Point) {
  const ring = p.polygon;
  function segment([x, y]: Point) {
    const index = ring.findIndex(([a, b], i) => {
      const [u, v] = ring[(i + 1) % ring.length]!;
      return (
        (x !== u || y !== v) &&
        (x - a) * (v - b) === (y - b) * (u - a) &&
        (x - a) * (x - u) <= 0 &&
        (y - b) * (y - v) <= 0
      );
    });
    if (index < 0) throw Error('Missing Kiergard junction on ' + p.id);
    return index;
  }
  const start = segment(from),
    end = segment(to);
  const points = [from];
  for (let i = start; i !== end; i = (i + 1) % ring.length)
    points.push(ring[(i + 1) % ring.length]!);
  if (!same(points.at(-1)!, to)) points.push(to);
  return reverse(points);
}

// TSR 3129 poster, registered to LGMAP with the Cerilia v1.13 control fit.
// The coast ends on the west bank of the renderer’s kiergard-estuary.
export function addKiergardGeography(
  s: Scenario,
  potential: Map<string, number>,
  provenance: Province['provenance'],
) {
  const native = new Map<number, Province>();
  const arcs = new Map<Point[], number>();
  function border(index: number, from: Point, to: Point) {
    const p = s.provinces.find((p) => p.id === 'anuire-province-' + index)!;
    const edge = nativeArc(p, from, to);
    // The tiny step at Motile is a raster junction, not a separate pass.
    if (index !== 127) arcs.set(edge, index);
    if (!native.has(index)) native.set(index, p);
    return edge;
  }
  const west: Point[] = [
    [1716, 552],
    [1726, 555],
    [1737, 563],
    [1756, 570],
    [1777, 578],
  ];
  const bay: Point[] = [
    [1777, 578],
    [1794, 589],
    [1810, 593],
    [1830, 600],
    [1852, 600],
    [1879, 611],
  ];
  const coast: Point[] = [
    [1879, 611],
    [1889, 616],
    [1900, 628],
    [1911, 629],
    [1919, 632],
    [1932, 644],
    [1944, 663],
    [1949, 674],
  ];
  const estuary: Point[] = [
    [1949, 674],
    [1963, 674],
    [1979, 672],
    [1986, 670],
    [2018, 691],
    [2037, 672],
    [2042, 676],
    [2033, 711],
    [2058, 729],
    [2051, 759],
    [2016, 778],
    [2016, 791],
  ];
  const southEast: Point[] = [
    [2016, 791],
    [2016, 807],
    [2023, 816],
    [2039, 821],
    [2036, 841],
    [2016, 843],
    [1999, 838],
    [1988, 825],
    [1972, 822],
    [1956, 833],
    [1937, 854],
    [1916, 864],
    [1897, 873],
  ];
  const south: Point[] = [
    [1897, 873],
    [1874, 880],
    [1853, 890],
    [1836, 907],
    [1810, 907],
    [1789, 919],
    [1780, 924],
  ];
  const ef: Point[] = [
    [1608, 592],
    [1594, 626],
    [1597, 652],
    [1580, 688],
  ];
  const gf: Point[] = [
    [1644, 596],
    [1669, 611],
    [1689, 628],
    [1704, 641],
  ];
  const fk: Point[] = [
    [1704, 641],
    [1697, 666],
    [1683, 695],
    [1664, 724],
  ];
  const gd: Point[] = [
    [1777, 578],
    [1769, 599],
    [1758, 626],
    [1752, 656],
  ];
  const gk: Point[] = [
    [1704, 641],
    [1719, 645],
    [1733, 644],
    [1752, 656],
  ];
  const dk: Point[] = [
    [1752, 656],
    [1761, 674],
    [1774, 697],
    [1791, 704],
  ];
  const dm: Point[] = [
    [1879, 611],
    [1863, 639],
    [1853, 667],
    [1831, 715],
  ];
  const dl: Point[] = [
    [1791, 704],
    [1812, 711],
    [1831, 715],
  ];
  const kl: Point[] = [
    [1791, 704],
    [1784, 733],
    [1774, 765],
    [1765, 779],
  ];
  const kc: Point[] = [
    [1765, 779],
    [1749, 795],
    [1724, 812],
  ];
  const ml: Point[] = [
    [1831, 715],
    [1856, 730],
    [1877, 748],
    [1894, 768],
  ];
  const mt: Point[] = [
    [1949, 674],
    [1945, 704],
    [1946, 723],
    [1953, 750],
  ];
  const ma: Point[] = [
    [1894, 768],
    [1911, 768],
    [1935, 757],
    [1953, 750],
  ];
  const ta: Point[] = [
    [1953, 750],
    [1974, 748],
    [1989, 755],
    [2016, 791],
  ];
  const la: Point[] = [
    [1894, 768],
    [1890, 793],
    [1882, 821],
  ];
  const lc: Point[] = [
    [1765, 779],
    [1789, 805],
    [1811, 816],
    [1846, 826],
    [1882, 821],
  ];
  const ac: Point[] = [
    [1882, 821],
    [1889, 846],
    [1897, 873],
  ];

  const districts: Province[] = [];
  function district(name: string, center: Point, terrain: Terrain, ...edges: Point[][]) {
    if (edges.some((e, i) => !same(e.at(-1)!, edges[(i + 1) % edges.length]![0]!)))
      throw Error('Open boundary at ' + name);
    const polygon = edges.flatMap((e) => e.slice(0, -1));
    const id = kiergardId(name);
    const p: Province = {
      id,
      name,
      regionId: 'kiergard-brechtur',
      center,
      terrain,
      polygon,
      rings: [polygon],
      maxLevel: 10,
      magicPotential: potential.get(name)!,
      musterPopulation: ['human'],
      adjacent: [],
      movement: [],
      provenance,
    };
    if (!insideProvince(...center, p)) throw Error('Invalid Kiergard centre at ' + name);
    for (const edge of edges) {
      const index = arcs.get(edge);
      if (!index) continue;
      const source = native.get(index)!;
      const code = codes[source.terrain as keyof typeof codes];
      // Match the native approach to Rivenrock in both directions.
      if (!code) throw Error('Unknown border terrain at ' + source.id);
      const back = { to: id, code: code === 4 ? 4 : codes[terrain] };
      const joined = {
        ...source,
        adjacent: [...source.adjacent, id],
        movement: [...source.movement!, back],
      };
      native.set(index, joined);
      p.movement!.push({ to: source.id, code });
    }
    districts.push(p);
  }
  district('Daubreisch', [1812, 647], 'hills', bay, dm, reverse(dl), reverse(dk), reverse(gd));
  district('Auchsward', [1944, 793], 'hills', ma, ta, southEast, reverse(ac), reverse(la));
  district(
    'Coullibaird',
    [1812, 858],
    'hills',
    reverse(kc),
    lc,
    ac,
    south,
    border(172, [1732, 872], [1780, 924]),
    border(174, [1724, 812], [1732, 872]),
  );
  district(
    'Esmersdan',
    [1552, 642],
    'hills',
    ef,
    border(198, [1552, 684], [1580, 688]),
    border(204, [1516, 684], [1552, 684]),
    border(162, [1500, 612], [1516, 684]),
    border(130, [1572, 552], [1500, 612]),
    border(127, [1580, 556], [1572, 552]),
    border(124, [1608, 592], [1580, 556]),
  );
  district(
    'Faulfell',
    [1639, 658],
    'plains',
    gf,
    fk,
    border(198, [1580, 688], [1664, 724]),
    reverse(ef),
    border(124, [1644, 596], [1608, 592]),
  );
  district(
    'Gaurgonsbaet',
    [1704, 599],
    'hills',
    west,
    gd,
    reverse(gk),
    reverse(gf),
    border(124, [1716, 552], [1644, 596]),
  );
  district(
    'Kierholme',
    [1728, 721],
    'plains',
    gk,
    dk,
    kl,
    kc,
    border(174, [1700, 800], [1724, 812]),
    border(198, [1664, 724], [1700, 800]),
    reverse(fk),
  );
  district('Lausrüf', [1834, 765], 'plains', dl, ml, la, reverse(lc), reverse(kl));
  district('Meklsburg', [1899, 690], 'plains', coast, mt, reverse(ma), reverse(ml), reverse(dm));
  district('Torinaur', [1985, 715], 'forest', estuary, reverse(ta), reverse(mt));
  for (const p of districts) {
    for (const other of districts) {
      if (p === other) continue;
      // Only a full shared segment licenses internal movement.
      if (
        p.polygon.some((a, i) =>
          other.polygon.some(
            (b, j) =>
              same(a, other.polygon[(j + 1) % other.polygon.length]!) &&
              same(b, p.polygon[(i + 1) % p.polygon.length]!),
          ),
        )
      )
        p.movement!.push({ to: other.id, code: codes[other.terrain as Terrain] });
    }
    p.adjacent = p.movement!.map((e) => e.to);
  }
  for (const p of native.values()) s.provinces[s.provinces.findIndex((row) => row.id === p.id)] = p;
  s.provinces.push(...districts);
}

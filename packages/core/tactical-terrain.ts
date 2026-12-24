import layouts from '../world-data/tactical-layouts.json';
import { type Side, neighbours } from './tactical-movement';
import { COMBAT_PROFILES } from './tactical-profiles';

export type TacticalSceneId = `BATL${'M' | 'P' | 'S' | 'W'}${0 | 1 | 2 | 3}`;
export type Terrain = 'normal' | 'forest' | 'mountain' | 'swamp' | 'river' | 'deep-water';
const families = { plains: 'P', woodland: 'W', mountains: 'M', swamp: 'S' } as const;
export type TacticalFamily = keyof typeof families;

export function isTacticalScene(value: unknown): value is TacticalSceneId {
  return typeof value === 'string' && Object.hasOwn(layouts, value);
}
export function tacticalScenes(family: TacticalFamily): TacticalSceneId[] {
  return ([0, 1, 2, 3] as const).map<TacticalSceneId>((index) => `BATL${families[family]}${index}`);
}

type Marcher = { strategicIcon: number; side: Side };
type Location = { cell: number; side: Side; edge?: { to: number; distance: number } };

// The original five columns and three rows give six horizontal tracks (two
// side positions per row) and five vertical tracks. Offsets are world units
// from the first slot. A boundary belongs to its new run in both directions.
export function terrainAt(scene: TacticalSceneId, { cell, side, edge }: Location): Terrain {
  const row = 2 * Math.floor(cell / 5) + (side === 'away' ? 1 : 0),
    col = cell % 5;
  const vertical = edge && Math.abs(edge.to - cell) === 5;
  const track = layouts[scene].tracks[vertical ? 6 + col : row]!;
  const offset =
    (vertical ? row * 384 : col * 768) + (edge ? Math.sign(edge.to - cell) * edge.distance : 0);
  let special = 0;
  for (let i = 0; i < track.length && track[i]! <= offset; i += 2) special = track[i + 1]!;
  switch (special) {
    case 0:
      return 'normal';
    case 60:
      return ['BATLP2', 'BATLM2', 'BATLW2'].includes(scene) ? 'river' : 'swamp';
    case 61:
      return 'deep-water';
    case 63:
      return 'mountain';
    case 64:
      return 'forest';
    default:
      throw Error('Unsupported battlefield sector');
  }
}
function layout(scene: TacticalSceneId) {
  const { wad, scn, blocked } = layouts[scene];
  const cells = Array.from({ length: 15 }, (_, cell) =>
    Object.freeze({
      home: terrainAt(scene, { cell, side: 'home' }),
      away: terrainAt(scene, { cell, side: 'away' }),
      blocked: (blocked as readonly number[]).includes(cell),
    }),
  );
  return Object.freeze({
    scene,
    wad,
    scn,
    navigation: `v5:${scene}:${wad}:${scn}`,
    cells: Object.freeze(cells),
  });
}
const qualified = new Map(
  (Object.keys(layouts) as TacticalSceneId[]).map((scene) => [scene, layout(scene)]),
);
export function tacticalLayout(scene: TacticalSceneId) {
  const result = qualified.get(scene);
  if (!result) throw Error('Unsupported battlefield');
  return result;
}

/** Province terrain only selects a family. A reviewed scene is still required. */
export function tacticalFamily(
  terrain: 'plains' | 'forest' | 'hills' | 'mountains' | 'heavy-mountains' | 'swamp' | 'coast',
): TacticalFamily {
  if (terrain === 'forest') return 'woodland';
  if (terrain === 'mountains' || terrain === 'heavy-mountains') return 'mountains';
  return terrain === 'swamp' ? 'swamp' : 'plains';
}

// The executable uses military avatar march in water, including its surprising
// faster-than-normal cases. The unit's painted figure ID is irrelevant.
export function terrainRate(icon: number, terrain: Terrain) {
  const base = COMBAT_PROFILES[icon]!.move * 5;
  if (terrain === 'normal') return base;
  const march = icon === 22 ? 12 : [8, 9, 14, 17, 29].includes(icon) ? 14 : 7;
  if (terrain === 'deep-water') return Math.floor(march / 2);
  if ([7, 15, 16, 17, 27, 29].includes(icon) || (terrain === 'mountain' && [18, 19].includes(icon)))
    return base;
  return terrain === 'swamp' || terrain === 'river' ? march : Math.floor(base / 2);
}
export function terrainCharge(icon: number, terrain: Terrain) {
  return terrain === 'normal' && COMBAT_PROFILES[icon]!.charge > 0;
}

const water = (t: Terrain) => t === 'swamp' || t === 'river' || t === 'deep-water';
// Preserve the unusual retail comparisons, even where comments and literal
// tests disagree. See the register and branch evidence in original/MILITARY.
export function terrainRatings(
  scene: TacticalSceneId,
  a: Marcher & Location,
  d: Marcher & Location,
  kind: 'melee' | 'shoot',
  attack: number,
  defense: number,
) {
  const from = terrainAt(scene, a),
    to = terrainAt(scene, d);
  const elven = [15, 16, 17].includes(a.strategicIcon);
  if (from === 'deep-water') attack = Math.floor(attack / 2);
  if (water(from) && [8, 9, 22].includes(a.strategicIcon) && attack > 0) attack--;
  if (water(to) && [8, 9, 22].includes(d.strategicIcon) && defense > 0) defense--;
  if (to === 'mountain') defense++;
  if (from === 'forest' && elven) attack++;
  if (to === 'forest') {
    if (kind === 'shoot' && attack >= 2) attack -= 2;
    if (elven) defense++;
  }
  return { attack, defense, from, to };
}

// At most 44 directed edges per side/profile/scene. Calculate each lazily
// using exactly the same integer increments as the movement tick.
const costs = new Map<string, number>();
function edgeTicks(scene: TacticalSceneId, u: Marcher, cell: number, to: number) {
  const key = `${scene}/${u.side}/${u.strategicIcon}/${cell}/${to}`;
  const cached = costs.get(key);
  if (cached !== undefined) return cached;
  const edge = { to, distance: 0 },
    location = { cell, side: u.side, edge };
  let ticks = 0;
  while (edge.distance < 768) {
    edge.distance += terrainRate(u.strategicIcon, terrainAt(scene, location));
    ticks++;
  }
  costs.set(key, ticks);
  return ticks;
}
export function routeTicks(scene: TacticalSceneId, u: Marcher, path: number[]) {
  let ticks = 0;
  for (let i = 1; i < path.length; i++) ticks += edgeTicks(scene, u, path[i - 1]!, path[i]!);
  return ticks;
}

/** Bounded Dijkstra. Stable ties follow the original cardinal neighbour order. */
export function terrainRoute(
  scene: TacticalSceneId,
  u: Marcher,
  from: number,
  target: number,
  occupied: Set<number>,
) {
  const cells = tacticalLayout(scene).cells;
  const pending = [{ path: [from], ticks: 0 }];
  const best = new Map([[from, 0]]);
  while (pending.length) {
    pending.sort((a, b) => a.ticks - b.ticks);
    const { path, ticks } = pending.shift()!;
    const last = path.at(-1)!;
    if (last === target) return path;
    if (best.get(last)! < ticks) continue;
    for (const next of neighbours(last)) {
      if (occupied.has(next) || cells[next]!.blocked) continue;
      const arrival = ticks + edgeTicks(scene, u, last, next);
      if (arrival >= (best.get(next) ?? Infinity)) continue;
      best.set(next, arrival);
      pending.push({ path: [...path, next], ticks: arrival });
    }
  }
}

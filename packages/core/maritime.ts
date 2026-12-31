import type { Army, Scenario } from './schema';

export type MaritimeRoute = NonNullable<Scenario['maritimeRoutes']>[number];

/** The scenario stores each sailing once. Never expose it as a land border. */
export function charterBetween(sc: Scenario, from: string, to: string) {
  return sc.maritimeRoutes?.find(
    (r) => (r.from === from && r.to === to) || (r.to === from && r.from === to),
  );
}
export function militaryDestinations15(sc: Scenario, province: Scenario['provinces'][number]) {
  const edges = [...province.adjacent];
  for (const r of sc.maritimeRoutes ?? []) {
    if (r.from === province.id) edges.push(r.to);
    if (r.to === province.id) edges.push(r.from);
  }
  return edges;
}
/** HD charter. Pay one GB to hire the ships, plus a tenth per embarked
 * company or officer per 60 world units. Round the entire contract up once. */
export function charterFare(route: MaritimeRoute, army: Army) {
  const distance = route.course.reduce(
    (d, [x, y], i, points) =>
      i ? d + Math.hypot(x - points[i - 1]![0], y - points[i - 1]![1]) : d,
    0,
  );
  return (
    (10 + Math.ceil((distance * (army.units.length + (army.characterIds?.length ?? 0))) / 60)) / 10
  );
}

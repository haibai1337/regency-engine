import { sectorAt, type AdventureWorld, type AdventureState } from './adventure-exploration';
import { warm15, hasEffect15, wears, type AdventureParty } from './adventure-party';
import { bloodSense15 } from './blood-abilities15';
import { evil15, type FoeMagic15 } from './adventure-magic15';
import { levels } from './adventure-expeditions';
import { nativeItem15 } from './personal-items15';
import { CAVE } from '../import-tools/adventure';
import { below } from './seaward-world';

type Pin = { x: number; y: number; kind: 'objective' | 'enemy' | 'magic' | 'treasure' | 'trap' };
type State = Pick<AdventureState<unknown>, 'tower' | 'position' | 'mapped' | 'seaward' | 'tick'>;

// These are observations, never additions to the permanent exploration log.
export function divination15(
  w: AdventureWorld,
  s: State,
  party?: AdventureParty,
  guards: (FoeMagic15 & { hp: number; thing: number; x?: number; y?: number })[] = [],
) {
  const hero = s.position,
    member = party?.members[party.active];
  const active = (name: string) => !!member && hasEffect15(member, name);
  const split =
    w.expedition === 'SEAWARD'
      ? w.cells.find((c) => below(c.points[0]!.x))?.sector
      : w.expedition
        ? levels[w.expedition]?.sector
        : w.tower && !w.palace
          ? CAVE.sector
          : undefined;
  const sameLevel = (sector: number) =>
    split === undefined || (sector >= split) === (hero.sector >= split);
  const revealed = active('true seeing');
  const visited = new Set(
    (revealed ? w.qualifiedSectors : [...(s.mapped ?? []), hero.sector]).filter(sameLevel),
  );
  const pins: Pin[] = [];
  const add = (p: { x: number; y: number }, kind: Pin['kind'], range = 1500, sector?: number) => {
    if (Math.hypot(p.x - hero.x, p.y - hero.y) > range) return;
    const floor = sector ?? sectorAt(w, p);
    if (floor !== undefined && sameLevel(floor)) pins.push({ kind, x: p.x, y: p.y });
  };
  const enemies = active('detect enemies') || active('sense evil') || active('detect evil');
  const infra =
    member &&
    (active('infravision') ||
      wears(member, 81) ||
      bloodSense15(member.sheet.values.bloodline) === 'Brenna');
  const magic = active('detect magic'),
    treasure = active('find treasure');
  const actors = s.tower?.foes ?? guards;
  if (enemies || infra || magic) {
    for (const g of actors) {
      if (!g.hp) continue;
      const thing = w.wad.things[g.thing]!;
      const position = { x: g.x ?? thing.x, y: g.y ?? thing.y };
      if (enemies || (infra && warm15(thing.type))) add(position, 'enemy');
      else if (
        magic &&
        ([130, 132, 134, 136, 566, 567, 568].includes(thing.type) ||
          ('blindUntil' in g && (g.blindUntil ?? 0) > s.tick) ||
          ('stunnedUntil' in g && (g.stunnedUntil ?? 0) > s.tick) ||
          ('confusedUntil' in g && (g.confusedUntil ?? 0) > s.tick))
      )
        add(position, 'magic');
    }
  }
  if (magic || treasure || active('detect evil') || party?.located !== undefined) {
    const taken = new Set([
      ...(s.tower?.taken ?? []),
      ...(party?.members.flatMap((m) => m.items) ?? []),
    ]);
    for (const thing of w.wad.things) {
      if (taken.has(thing.id)) continue;
      const id = nativeItem15[thing.type] ?? 0;
      const enchanted =
        (id >= 21 && id <= 98) || (id >= 104 && id <= 132) || id >= 236 || id === 233;
      if (thing.id === party?.located) add(thing, 'objective', Infinity);
      else if (
        active('detect evil') &&
        ([28, 48].includes(id) ||
          (evil15(thing.type) && !actors.some((g) => g.thing === thing.id)))
      )
        add(thing, 'enemy');
      else if (magic && enchanted) add(thing, 'magic');
      else if (
        treasure &&
        (enchanted || [6, 9, 10].includes(id) || (id >= 11 && id <= 20) || (id >= 227 && id <= 232))
      )
        add(thing, 'treasure', 600);
    }
  }
  if (active('find traps')) {
    for (const line of w.wad.lines) {
      if (
        ![7, 38, 40, 41, 42, 56, 57, 58, 59].includes(line.special) &&
        !(!w.expedition && w.tower && !w.palace && [1094, CAVE.line + 663].includes(line.id))
      )
        continue;
      const a = w.wad.vertices[line.start]!,
        b = w.wad.vertices[line.end]!;
      add({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 'trap', 500, w.wad.sides[line.front]!.sector);
    }
    for (const room of w.regions ?? []) {
      if (
        ![62, 66].includes(w.wad.sectors[room.sector]!.special) &&
        !(w.tower && !w.expedition && !w.palace && room.sector === CAVE.sector + 82)
      )
        continue;
      const ring = room.rings[0];
      if (ring?.length)
        add(
          {
            x: ring.reduce((n, p) => n + p.x, 0) / ring.length,
            y: ring.reduce((n, p) => n + p.y, 0) / ring.length,
          },
          'trap',
          500,
          room.sector,
        );
    }
  }
  return { pins, visited, sameLevel, revealed };
}

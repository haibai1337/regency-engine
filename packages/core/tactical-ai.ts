import type {
  CombatState,
  CombatUnit,
  CombatCommand,
  combatRoute,
  combatAttackValues,
  validateCombat,
} from './tactical-combat';
import { neighbours, type Side } from './tactical-movement';
import { COMBAT_PROFILES, hasFieldMajority } from './tactical-profiles';
import { tacticalMagicProfile } from './tactical-magic';
import { routeTicks, terrainAt, type TacticalSceneId } from './tactical-terrain';

type Rules = {
  route: typeof combatRoute;
  ratings: typeof combatAttackValues;
  validate: typeof validateCombat;
};
type Decision = { actor: string; reason: string; command: CombatCommand };
export type TacticalPlan = {
  tick: number;
  objective: string;
  orders: { actor: string; reason: string; kind: CombatCommand['kind'] }[];
};

const distance = (a: number, b: number) =>
  Math.abs((a % 5) - (b % 5)) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5));
const position = (u: CombatUnit) => u.edge?.to ?? u.cell;
const profile = (u: CombatUnit) => COMBAT_PROFILES[u.strategicIcon]!;
const strength = (army: CombatUnit[]) => army.reduce((sum, u) => sum + u.strength, 0);
const onField = (u: CombatUnit) => u.disposition === 'field';
const vulnerable = (u: CombatUnit) => !!u.commander || u.missile > u.melee;
const byId = (a: CombatUnit, b: CombatUnit) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// AIBTLCAP low/medium thresholds. In HD the captain must actually get back to
// a free home square and issue a legal withdrawal, even for an injured guard.
function preserve(u: CombatUnit) {
  return (
    (u.morale === 1 && u.strength * 3 <= u.healthy) ||
    (u.morale === 2 && u.strength * 4 <= u.healthy) ||
    (!!u.commander && u.strength * 3 <= u.healthy)
  );
}
function role(u: CombatUnit) {
  const p = profile(u);
  if (p.mounted) return 'Flank';
  if (p.bonus === 'pikemen') return 'Pike screen';
  if (vulnerable(u)) return 'Support';
  return 'Line';
}
function ground(scene: TacticalSceneId, u: CombatUnit, cell: number) {
  const terrain = terrainAt(scene, { side: u.side, cell });
  const flank = Math.abs((cell % 5) - 2);
  if (terrain === 'mountain') return profile(u).mounted ? -5 : 4;
  if (terrain === 'forest') return [15, 16, 17].includes(u.strategicIcon) ? 5 : 2;
  if (terrain !== 'normal') return profile(u).mounted ? -8 : -3;
  return profile(u).mounted ? flank + 2 : 2 - flank;
}

function threat(d: CombatUnit) {
  const p = profile(d);
  return (
    (d.commander ? 7 : 0) +
    p.melee +
    p.missile +
    p.charge -
    2 * p.defense +
    Math.min(7, d.healthy - d.strength)
  );
}

// Deterministic HD policy. All costs and weights here rank orders, never
// change action timing, damage, movement rates or the battle's random stream.
export function planTacticalSide(s: CombatState, side: Side, rules: Rules) {
  const orders: Decision[] = [];
  if (!('scene' in s.encounter) || s.phase !== 'running')
    return { side, objective: 'Stand down', orders };
  const scene = s.encounter.scene,
    rear = side === 'home' ? 0 : 10;
  const back = [2, 1, 3, 0, 4].map((i) => rear + i);
  const live = s.units.filter((u) => u.strength > 0).sort(byId);
  const army = live.filter((u) => u.side === side);
  const field = army.filter(onField);
  const enemies = live.filter((u) => u.side !== side && onField(u));
  const own = strength(field),
    hostile = strength(enemies);
  const idle = s.tick - (s.lastLossTick ?? 0);
  const pressing = idle >= 600;
  const losing = !!s.completion?.started && hasFieldMajority(hostile, own);
  const leading = !!s.completion?.started && hasFieldMajority(own, hostile);
  const spent = army.every(preserve) && strength(army) < hostile;
  const impasse =
    idle >= 1800 && (own < hostile || (own === hostile && side !== s.encounter.defenderSide));
  const evacuate = impasse || spent || (losing && hasFieldMajority(hostile, strength(army)));
  const objective = evacuate
    ? 'Save survivors'
    : losing
      ? 'Break their majority'
      : leading
        ? 'Hold the field'
        : pressing
          ? 'Force contact'
          : side === s.encounter.defenderSide
            ? 'Screen the line'
            : 'Take the field';
  const claimed = new Set<number>(),
    focused = new Map<string, number>();
  const submit = (actor: string, reason: string, command: CombatCommand) => {
    if (!rules.validate(s, command, side).ok) return false;
    orders.push({ actor, reason, command });
    return true;
  };

  // When the enemy exceeds 4:1, scarce deployment slots must bring enough
  // strength to break the hold. Otherwise keep screens ahead of support.
  let projected = own;
  const reserves = army
    .filter(
      (u) =>
        !onField(u) &&
        u.rallyAt === undefined &&
        (!preserve(u) || (!field.length && !army.some((v) => !preserve(v)))),
    )
    .sort((a, b) => {
      const support = Number(vulnerable(a)) - Number(vulnerable(b));
      const strongest = b.strength - a.strength;
      return losing ? strongest || support : support || strongest;
    });
  if (!evacuate)
    for (const u of reserves) {
      const choices = [];
      for (const cell of back) {
        if (claimed.has(cell)) continue;
        const cmd = { kind: 'deploy', unit: u.id, target: cell } as const;
        if (!rules.validate(s, cmd, side).ok) continue;
        let best = -50;
        for (const d of enemies) {
          const dist = distance(cell, position(d));
          const path = rules.route(s, u, d.cell, d.id, cell);
          const match = rules.ratings(
            s,
            { ...u, cell, charging: true },
            d,
            u.missile > u.melee ? 'shoot' : 'melee',
          );
          best = Math.max(
            best,
            match.bonus * 10 +
              Number(match.charge) * 4 -
              dist * 3 -
              (path ? routeTicks(scene, u, path) / 75 : 8) -
              (dist <= 1 && vulnerable(u) ? 9 : 0),
          );
        }
        choices.push({ cmd, score: best + ground(scene, u, cell) });
      }
      const best = choices.sort((a, b) => b.score - a.score)[0];
      if (best && submit(u.id, losing ? 'Break majority' : role(u) + ' reinforcement', best.cmd)) {
        claimed.add(best.cmd.target);
        projected += u.strength;
      }
    }

  // Screens take lanes before fragile support. Within each role, stable ID
  // breaks ties. Book a first step only, then reassess after the edge commits.
  const priority = (u: CombatUnit) =>
    preserve(u) ? 0 : vulnerable(u) ? 3 : profile(u).mounted ? 2 : 1;
  for (const u of field.sort((a, b) => priority(a) - priority(b))) {
    if (u.forced || u.engaged || u.edge || u.action) continue;
    if (u.queue.length) {
      if (
        u.waits >= 20 ||
        (u.intent &&
          !enemies.some((d) => d.id === u.intent && d.cell === u.queue[0] && !d.edge && !d.engaged))
      )
        submit(u.id, 'Clear blocked route', { kind: 'stop', unit: u.id });
      continue;
    }
    // Include accepted reinforcements and earlier withdrawals in this plan.
    // Don't hand the enemy a majority just to shelter another damaged unit.
    const yieldsMajority =
      s.completion?.started && !hasFieldMajority(hostile, projected) &&
      hasFieldMajority(hostile, projected - u.strength);
    if (evacuate || (!yieldsMajority && preserve(u) && army.some((v) => !preserve(v)))) {
      if (
        back.includes(u.cell) &&
        submit(u.id, 'Preserve strength', { kind: 'withdraw', unit: u.id })
      ) {
        projected -= u.strength;
        continue;
      }
      const paths = back
        .map((cell) => rules.route(s, u, cell))
        .filter((p): p is number[] => !!p && p.length > 1 && !claimed.has(p[1]!));
      const path = paths.sort((a, b) => routeTicks(scene, u, a) - routeTicks(scene, u, b))[0];
      if (
        path &&
        submit(u.id, 'Cover withdrawal', {
          kind: 'move',
          unit: u.id,
          target: path[1]!,
          append: false,
        })
      ) {
        claimed.add(path[1]!);
        continue;
      }
    }
    if (u.readyAt > s.tick || (u.disabledUntil ?? 0) > s.tick) continue;
    const c = u.commander;
    const spells =
      c && c.magicReadyAt <= s.tick
        ? [
            ...Array.from(new Set(c.prepared), (magic) => ({ magic })),
            ...c.items
              .filter((i) => (i.charges ?? 0) > 0)
              .map((i) => ({ magic: i.nativeId, itemId: i.instanceId })),
          ]
        : [];
    type Bid = {
      command: CombatCommand;
      reason: string;
      score: number;
      cell?: number;
      focus?: string;
    };
    const bids: Bid[] = [];
    const incoming = enemies.some((d) => d.edge?.to === u.cell);
    for (const d of enemies) {
      if (d.engaged) continue; // Never deliberately fire into friendly melee.
      const dest = position(d),
        dist = distance(u.cell, dest);
      const screen = field.some(
        (v) => v !== u && vulnerable(v) && distance(position(v), dest) <= 1,
      );
      const value = threat(d) + (screen ? 10 : 0) - (focused.get(d.id) ?? 0) * 6;
      if (dist <= 1) {
        for (const entry of spells) {
          const p = tacticalMagicProfile(entry.magic)!;
          if (p.delayRounds && ((d.disabledUntil ?? 0) > s.tick || d.strength <= 6)) continue;
          const score =
            100 +
            value +
            Math.min(p.damage, d.strength) +
            (p.delayRounds ? d.melee + d.missile : 0) -
            ('itemId' in entry ? 3 : 0);
          bids.push({
            score,
            focus: d.id,
            reason: p.name,
            command: { kind: 'magic', unit: u.id, target: d.id, ...entry },
          });
        }
        if (u.missile) {
          const shot = rules.ratings(s, u, d, 'shoot');
          bids.push({
            score: 66 + value + shot.column * 3 + shot.bonus * 10 + (d.strength <= 6 ? 8 : 0),
            focus: d.id,
            reason: shot.bonus ? 'Mounted counter' : 'Clear volley',
            command: { kind: 'shoot', unit: u.id, target: d.id },
          });
        }
        if (!d.edge && !d.forced && !claimed.has(dest) && !incoming) {
          const arrival = { ...u, cell: dest, charging: true };
          const melee = rules.ratings(s, arrival, d, 'melee');
          const reply = rules.ratings(s, d, arrival, 'melee');
          const score =
            60 +
            value +
            3 * melee.column -
            2 * reply.column +
            10 * melee.bonus +
            (melee.charge ? 20 : 0) -
            (melee.defenseBonus ? 25 : 0) -
            (vulnerable(u) ? 12 : 0);
          bids.push({
            score,
            cell: dest,
            focus: d.id,
            reason: melee.charge
              ? 'Charge'
              : screen
                ? 'Protect support'
                : melee.bonus
                  ? 'Counter'
                  : 'Engage',
            command: { kind: 'engage', unit: u.id, target: d.id },
          });
        }
        continue;
      }
      if (incoming || (leading && !pressing)) continue;
      // Seek a clear approach or firing square, even against a moving target.
      // Compare the actual sector of each captain rather than map colours.
      for (const cell of neighbours(dest)) {
        const path = rules.route(s, u, cell);
        if (!path || path.length < 2 || claimed.has(path[1]!)) continue;
        const tacticsWeight = pressing ? 0 : 1;
        const ranged = u.missile > u.melee || !!spells.length;
        const expected = { ...d, edge: undefined, cell: dest };
        const attack = rules.ratings(
          s,
          { ...u, cell: ranged ? cell : dest, charging: true },
          expected,
          ranged ? 'shoot' : 'melee',
        );
        const exposure = enemies.filter(
          (v) => !v.engaged && distance(position(v), cell) <= 1,
        ).length;
        const cover = field.some(
          (v) => v !== u && !vulnerable(v) && distance(position(v), cell) <= 1,
        );
        const score =
          35 -
          routeTicks(scene, u, path) / (pressing ? 10 : 35) +
          tacticsWeight *
            (value +
              ground(scene, u, cell) +
              attack.column * 2 +
              10 * attack.bonus -
              20 * attack.defenseBonus +
              (attack.charge ? 6 : 0) +
              (vulnerable(u) ? (cover ? 5 : 0) - 5 * exposure : 0));
        bids.push({
          score,
          cell: path[1]!,
          focus: d.id,
          reason: pressing ? 'Close distance' : screen ? 'Intercept' : role(u) + ' approach',
          command: { kind: 'move', unit: u.id, target: path[1]!, append: false },
        });
      }
    }
    for (const bid of bids.sort((a, b) => b.score - a.score)) {
      if (!submit(u.id, bid.reason, bid.command)) continue;
      if (bid.cell !== undefined) claimed.add(bid.cell);
      if (bid.focus) focused.set(bid.focus, (focused.get(bid.focus) ?? 0) + 1);
      break;
    }
  }
  // Withdrawing preserves reserves. Conceding costs every soldier still on the
  // field, so wait for rearward movement and let live engagements resolve.
  if (
    evacuate &&
    (field.every((u) => orders.some((o) => o.actor === u.id && o.command.kind === 'withdraw')) ||
      (impasse &&
        idle >= 2400 &&
        !orders.some((o) => o.command.kind === 'move' && o.reason === 'Cover withdrawal') &&
        !field.some((u) => u.edge)))
  )
    submit(side, impasse ? 'End impasse' : 'Leave with reserves', { kind: 'retreat' });
  return { side, objective, orders };
}

/** Opt-in P2-F adapter. Campaign state remains authoritative; no renderer or IO. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { Engagement15 } from './warfare-state15';
import {
  COMBAT_PROFILES,
  CAMPAIGN_UNITS_PER_SIDE,
  CARD_SHA256,
  createCombat,
  exportCombat,
  replayCombat,
  combatResult,
  type CombatEncounter,
} from './tactical-combat';
import { sha256Text, overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import type { CharacterOverlays35 } from './character-sheets';
import { autoResolve, type BattleResolver } from './combat';
import { tacticalOfficers15 } from './tactical-officers15';
import { tacticalFamily, tacticalLayout, tacticalScenes } from './tactical-terrain';
import { tacticalParticipants15, marchDefenders, hostileFortLevel } from './warfare';
import { playerControls } from './fealty';
import { compareIds } from './order';
import { NAVIGATION_FINGERPRINT } from './tactical-movement';

export function checkTacticalCards(cards: readonly number[]) {
  // Every bounded card byte is ASCII 0..4: UTF-8 text hashing equals byte hashing.
  if (
    cards.length !== 693 ||
    cards.some((n) => !Number.isInteger(n) || n < 0 || n > 4) ||
    sha256Text(String.fromCharCode(...cards)) !== CARD_SHA256
  )
    throw Error('Tactical battles require the hash-qualified original combat cards.');
}
type Opening = Extract<CombatEncounter, { version: 8 }>;
const fingerprintOf = (value: unknown) =>
  overlayFingerprint(
    JSON.parse(JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v))),
  );

function fieldOffer(s: State, sc: Scenario, e: Engagement15, b: CharacterOverlays35 | undefined, militaryVersion: 1 | 2) {
  const province = s.provinces.find((p) => p.id === e.provinceId);
  const terrain = sc.provinces.find((p) => p.id === e.provinceId)?.terrain;
  if (!province || !terrain)
    return { reason: 'No battlefield terrain for this engagement.' } as const;
  const { attackers, defenders } = tacticalParticipants15(s, sc, e);
  if (!attackers.length || !defenders.length)
    return { reason: 'No eligible hostile field armies.' } as const;
  const controller = (armies: typeof attackers) =>
    armies.find((a) => playerControls(s, sc, a.realmId));
  const lead = controller(attackers),
    guard = controller(defenders);
  if (!!lead === !!guard) return { reason: 'A single controlled side is required.' } as const;
  const sides = lead ? [attackers, defenders] : [defenders, attackers];
  const realmId = (lead ?? guard)!.realmId;
  const armies = sides.flat();
  const limit = militaryVersion === 1 ? 15 : CAMPAIGN_UNITS_PER_SIDE;
  const largest = Math.max(...sides.map(group => group.reduce((n, a) => n + a.units.length, 0)));
  if (largest > limit)
    return { reason: militaryVersion === 1 ? 'More than fifteen military units on one side.'
      : `One side has ${largest} military units. Tactical battles support up to ${limit} per side.` } as const;
  const fortLevel = hostileFortLevel(s, province, e.realmId);
  const effects = s.effects.filter((x) => x.provinceId === province.id && x.expiresTurn > s.turn);
  const forts = s.fortifications?.filter((f) => f.provinceId === province.id);
  const armyIds = armies.map((a) => a.id);
  const engagements = s.courtActions15!.state.military!.engagements!.filter(
    (other) =>
      other.provinceId === province.id &&
      other.status === 'pending' &&
      armyIds.includes(other.armyId),
  );
  const base = {
    version: 8,
    scenario: s.scenarioFingerprint,
    rules: s.domainRules,
    turn: s.turn,
    rng: s.rng,
    engagement: e,
    engagements,
    armies,
    province,
    terrain,
    effects,
    forts,
    fortLevel,
  };
  // There are four scenes per terrain family. Keep this choice independent of
  // deployment edits, character preparations and the strategic PRNG.
  const scene = tacticalScenes(tacticalFamily(terrain))[
    parseInt(fingerprintOf(base).slice(0, 8), 16) % 4
  ]!;
  const layout = tacticalLayout(scene);
  const units: Opening['units'] = [];
  for (const [index, group] of sides.entries()) {
    const side = index === 0 ? 'home' : 'away';
    const slots = [2, 1, 3, 0, 4]
      .map((i) => i + index * 10)
      .filter((cell) => !layout.cells[cell]!.blocked);
    let next = 0;
    for (const army of group) {
      for (const unit of [...army.units].sort((a, b) => compareIds(a.id, b.id))) {
        const pc = sc.units.find((d) => d.id === unit.type)?.pc;
        const profile = pc && COMBAT_PROFILES[pc.icon];
        if (
          !pc ||
          !profile ||
          !unit.strength ||
          unit.strength > 100 ||
          (['move', 'defense', 'melee', 'charge', 'missile', 'morale'] as const).some(
            (k) => pc[k] !== profile[k],
          )
        )
          return {
            reason: 'A participant lacks a qualified military profile or strength.',
          } as const;
        const cell = slots[next++];
        units.push({
          id: unit.id,
          sourceUnitId: unit.id,
          armyId: army.id,
          realmId: army.realmId,
          side,
          profile: pc.icon,
          strength: Math.ceil((unit.strength * profile.healthy) / 100),
          blessed: !!unit.blessed,
          cell: cell ?? slots[0]!,
          disposition: cell === undefined ? 'reserve' : 'field',
        });
      }
    }
  }
  const hasOfficers = armies.some((a) => a.characterIds?.length);
  if (hasOfficers && !b) return { reason: 'Character records unavailable.' } as const;
  try {
    const attachments = hasOfficers ? tacticalOfficers15(s, sc, b!, armyIds) : [];
    const fingerprint = fingerprintOf({ ...base, scene, units, attachments });
    const encounter: Opening = {
      version: 8,
      id: 'battle:' + fingerprint.slice(0, 32),
      seed: parseInt(fingerprint.slice(0, 8), 16),
      scene,
      navigation: layout.navigation,
      defenderSide: lead ? 'away' : 'home',
      units,
      fortLevel,
      ...(attachments.length ? { attachments } : {}),
    };
    const cards = s.courtActions15!.state.military!.tactical!.cards;
    const battle = createCombat(encounter, cards);
    return { engagementId: e.id, realmId, fingerprint, encounter, replay: exportCombat(battle) };
  } catch (error) {
    return {
      reason:
        'Field assignment unavailable. ' +
        (error instanceof Error ? error.message : 'Invalid record.'),
    } as const;
  }
}

export function campaignBattleOffer15(
  s: State,
  sc: Scenario,
  e: Engagement15,
  b?: CharacterOverlays35,
  militaryVersion: 1 | 2 = 2,
):
  | { reason: string; encounter?: never }
  | {
      reason?: never;
      engagementId: string;
      realmId: string;
      fingerprint: string;
      encounter: Extract<CombatEncounter, { version: 3 | 8 }>;
      replay: ReturnType<typeof exportCombat>;
    } {
  if (s.courtActions15?.state.military?.tactical?.battleVersion === 8)
    return fieldOffer(s, sc, e, b, militaryVersion);
  const army = s.armies.find((a) => a.id === e.armyId),
    province = s.provinces.find((p) => p.id === e.provinceId);
  if (
    !army ||
    !province ||
    army.provinceId !== e.provinceId ||
    army.realmId !== e.realmId ||
    !army.units.length
  )
    return { reason: 'The recorded attacker is no longer present.' } as const;
  const defenders = marchDefenders(s, sc, e.realmId, province, army.id, e.origin);
  if (defenders.length !== 1)
    return { reason: 'This tactical contract requires exactly two field stacks.' } as const;
  const other = defenders[0]!;
  const owners = [army, other].filter((a) => playerControls(s, sc, a.realmId));
  if (owners.length !== 1)
    return { reason: 'This encounter has no single player-controlled side.' } as const;
  const terrain = sc.provinces.find((p) => p.id === province.id)?.terrain;
  if (terrain !== 'plains') return { reason: 'Only normal plains BATLP0 is qualified.' } as const;
  if (
    [army, other].some((a) => (a.characterIds?.length ?? 0) > 0) ||
    s.characters?.some((c) => c.provinceId === province.id) ||
    s.effects.some((x) => x.provinceId === province.id && x.expiresTurn > s.turn) ||
    hostileFortLevel(s, province, army.realmId) > 0 ||
    hostileFortLevel(s, province, other.realmId) > 0
  )
    return {
      reason: 'Characters, active realm effects and fortified battles use auto-resolution.',
    } as const;
  if (
    s.armies.some(
      (a) =>
        a.id !== army.id &&
        a.id !== other.id &&
        a.provinceId === province.id &&
        (a.units.length || (a.characterIds?.length ?? 0)),
    )
  )
    return { reason: 'Additional co-located forces are outside the two-stack contract.' } as const;
  if ([army, other].some((a) => a.units.length > 4))
    return { reason: 'This tactical contract supports at most four units per side.' } as const;
  for (const u of [...army.units, ...other.units]) {
    const pc = sc.units.find((d) => d.id === u.type)?.pc;
    if (
      !pc ||
      ![1, 3, 9].includes(pc.icon) ||
      u.strength !== 100 ||
      u.blessed ||
      !/^[-a-zA-Z0-9:/_]{1,80}$/.test(u.id)
    )
      return {
        reason: 'Only full-strength ordinary infantry, archers and light cavalry are qualified.',
      } as const;
    const profile = COMBAT_PROFILES[pc.icon as 1 | 3 | 9];
    if (
      ['move', 'defense', 'melee', 'missile', 'charge'].some(
        (k) => pc[k as keyof typeof pc] !== profile[k as keyof typeof profile],
      ) ||
      pc.morale !== 2
    )
      return { reason: 'The recovered unit profile differs from this tactical contract.' } as const;
  }
  const realmId = owners[0]!.realmId,
    home = owners[0]!,
    away = home.id === army.id ? other : army;
  const fingerprint = overlayFingerprint(
    JSON.parse(
      JSON.stringify(
        {
          version: 1,
          scenario: s.scenarioFingerprint,
          rules: s.domainRules,
          turn: s.turn,
          rng: s.rng,
          engagement: e,
          armies: [army, other],
          province,
          terrain,
        },
        (_, v) => (typeof v === 'bigint' ? v.toString() : v),
      ),
    ),
  );
  const encounter: Extract<CombatEncounter, { version: 3 }> = {
    version: 3,
    id: `battle:${fingerprint.slice(0, 32)}`,
    navigation: NAVIGATION_FINGERPRINT,
    seed: parseInt(fingerprint.slice(0, 8), 16),
    defenderSide: other.id === home.id ? 'home' : 'away',
    units: [home, away].flatMap((a, side) =>
      [...a.units]
        .sort((a, b) => compareIds(a.id, b.id))
        .map((u, i) => ({
          id: u.id,
          sourceUnitId: u.id,
          side: side === 0 ? ('home' as const) : ('away' as const),
          profile: sc.units.find((d) => d.id === u.type)!.pc!.icon as 1 | 3 | 9,
          strength: 15,
          cell: (side === 0 ? 0 : 10) + [0, 2, 4, 1][i]!,
          disposition: i === 3 ? ('reserve' as const) : ('field' as const),
        })),
    ),
  };
  return {
    engagementId: e.id,
    realmId,
    fingerprint,
    encounter,
    replay: exportCombat(
      createCombat(encounter, s.courtActions15!.state.military!.tactical!.cards),
    ),
  };
}

// A deployment is a constrained edit of the trusted opening, never a new
// source of participants, strength, magic slots, enemy positions or resources.
function validDeployment(opening: Opening, candidate: Opening) {
  const expected = structuredClone(opening);
  for (const [index, u] of expected.units.entries()) {
    const submitted = candidate.units[index];
    if (u.side !== 'home' || !submitted) continue;
    u.cell = submitted.cell;
    u.disposition = submitted.disposition;
  }
  for (const [index, a] of (expected.attachments ?? []).entries()) {
    if (!opening.units.some((u) => u.id === a.unit && u.side === 'home')) continue;
    const prepared = candidate.attachments?.[index]?.prepared;
    if (!prepared) return false;
    const available = [...a.prepared];
    for (const spell of prepared) {
      const slot = available.indexOf(spell);
      if (slot < 0) return false;
      available.splice(slot, 1);
    }
    a.prepared = prepared;
  }
  return sameJSONForm(expected, candidate);
}

export function checkedCampaignReplay15(
  s: State,
  sc: Scenario,
  input: { engagementId: string; fingerprint: string; replay: unknown },
  b?: CharacterOverlays35,
) {
  const t = s.courtActions15!.state.military?.tactical,
    pending = t?.pending;
  if (
    !t ||
    !pending ||
    pending.engagementId !== input.engagementId ||
    pending.fingerprint !== input.fingerprint
  )
    throw Error('This battle offer is absent, stale or already resolved.');
  const e = s.courtActions15!.state.military!.engagements!.find(
    (e) => e.id === pending.engagementId && e.status === 'pending',
  );
  if (!e) throw Error('Battle was already committed.');
  const current = campaignBattleOffer15(s, sc, e, b);
  if (
    'reason' in current ||
    current.fingerprint !== pending.fingerprint ||
    !sameJSONForm(current.encounter, pending.encounter)
  )
    throw Error('Battle starting state has changed.');
  const state = replayCombat(input.replay, t.cards);
  if (pending.encounter.version === 8 && state.encounter.version === 8) {
    if (
      !validDeployment(pending.encounter, state.encounter) ||
      ((pending.replay.tick > 0 || pending.replay.inputs.length > 0) &&
        !sameJSONForm(pending.replay.encounter, state.encounter))
    )
      throw Error('Deployment differs from the authorized battle or checkpoint.');
  } else if (state.encounter.version !== 3 || !sameJSONForm(state.encounter, pending.encounter))
    throw Error('Replay belongs to a different battle or rules version.');
  // The prefix also seals time spent without orders. Inputs are ordered, so
  // the first new order may be issued while paused at the saved tick or later.
  const prior = pending.replay;
  const firstNew = state.inputs[prior.inputs.length];
  if (
    state.tick < prior.tick ||
    state.inputs.length < prior.inputs.length ||
    (firstNew && firstNew.tick < prior.tick) ||
    !sameJSONForm(state.inputs.slice(0, prior.inputs.length), prior.inputs)
  )
    throw Error('Replay diverges from the saved battle checkpoint.');
  return state;
}
/** Choosing Auto on a v8 offer settles the armies shown in that offer together.
 * The combined attacking roster is only used for scoring. Keep every strategic
 * army intact for casualties, retreat destinations and occupation. */
export function autoFieldResolver15(opening: Opening): BattleResolver {
  const ids = new Set(opening.units.filter(u => u.side !== opening.defenderSide).map(u => u.armyId));
  return {
    resolve(request) {
      const attackers = request.state.armies.filter(a => ids.has(a.id));
      const attacker = {
        ...request.attacker,
        units: attackers.flatMap(a => a.units),
        characterIds: attackers.flatMap(a => a.characterIds ?? []),
      };
      const result = autoResolve.resolve({ ...request, attacker });
      const remaining = (units: typeof attacker.units, loss: number) => units.map(u => ({
        id: u.id, strength: u.strength - loss >= 25 ? u.strength - loss : 0,
      }));
      const attacking = remaining(attacker.units, result.attackerLoss);
      return {
        ...result,
        attackerWins: result.attackerWins && attacking.some(u => u.strength > 0),
        perUnit: [...attacking, ...remaining(request.defenders.flatMap(a => a.units), result.defenderLoss)],
      };
    },
  };
}

/** Advice in the strategic chronicle uses actual opening strength and loss
 * percentages for each coalition. The replay alone determines the victor. */
export function fieldResolver15(
  opening: Opening,
  projection: ReturnType<typeof campaignBattleProjection15>,
): BattleResolver {
  function totals(side: 'home' | 'away') {
    const units = opening.units.filter((u) => u.side === side);
    const rows = projection.units.filter((r) => units.some((u) => u.id === r.id));
    const total = rows.reduce((n, r) => n + r.before, 0);
    const kept = rows.reduce((n, r) => n + r.after, 0);
    return {
      points: units.reduce((n, u) => n + u.strength, 0),
      loss: Math.floor((100 * (total - kept)) / total),
    };
  }
  const defending = totals(opening.defenderSide),
    attacking = totals(opening.defenderSide === 'away' ? 'home' : 'away');
  return {
    resolve: () => ({
      attackerWins: projection.result.winner !== opening.defenderSide,
      attackPower: attacking.points,
      defensePower: defending.points,
      attackerLoss: attacking.loss,
      defenderLoss: defending.loss,
      perUnit: projection.units.map((row) => ({ id: row.id, strength: row.after })),
    }),
  };
}

/** Stable same-type consolidation within each original army. Donor IDs are retired explicitly. */
export function campaignBattleProjection15(s: State, replay: ReturnType<typeof replayCombat>) {
  const result = combatResult(replay);
  if (replay.encounter.version === 8 && result?.winner && result.reason !== 'review-limit') {
    // The tactical result already consolidates within original army and profile.
    // Carry exact prior percentages through untouched, even if they do not
    // correspond to a whole soldier. A merge cannot create strategic strength.
    const before = new Map(
      s.armies.flatMap((a) => a.units.map((u) => [u.id, u.strength] as const)),
    );
    const pools = new Map<string, number>();
    for (const u of result.units) {
      const previous = before.get(u.sourceUnitId);
      if (previous === undefined) throw Error('A campaign unit is missing.');
      const id = u.mergedInto ?? u.id;
      pools.set(id, (pools.get(id) ?? 0) + previous);
    }
    const units = result.units.map((u) => {
      const prior = before.get(u.id)!;
      const after = !u.survivingStrength
        ? 0
        : u.survivingStrength === u.initialStrength && pools.get(u.id) === prior
          ? prior
          : Math.min(pools.get(u.id) ?? 0, Math.floor((100 * u.survivingStrength) / u.healthy!));
      return { id: u.id, before: prior, after, mergedInto: u.mergedInto ?? null };
    });
    return { result, units };
  }
  if (replay.encounter.version !== 3 || !result?.winner || result.reason === 'review-limit')
    throw Error('A completed campaign battle is required; auto-resolution remains available.');
  const rows = replay.units.map((u) => ({
    id: u.sourceUnitId,
    before: 100,
    points: u.strength,
    after: 0,
    mergedInto: null as string | null,
  }));
  for (const army of s.armies) {
    const sorted = [...army.units].sort((a, b) => compareIds(a.id, b.id));
    for (let i = 0; i < sorted.length; i++) {
      const u = sorted[i]!,
        row = rows.find((r) => r.id === u.id);
      if (!row?.points) continue;
      for (const v of sorted.slice(i + 1).filter((v) => v.type === u.type)) {
        const donor = rows.find((r) => r.id === v.id);
        if (donor?.points && row.points + donor.points < 15) {
          row.points += donor.points;
          donor.points = 0;
          donor.mergedInto = row.id;
        }
      }
    }
  }
  for (const row of rows)
    row.after = row.points * 4 >= 15 ? Math.floor((row.points * 100) / 15) : 0;
  return {
    result,
    units: rows.map(({ points, ...r }) => {
      void points;
      return r;
    }),
  };
}

/** HD strategic policy. Only the indexed mode choices, weights and temperament
 * inputs are recovered. No scores below are combat, economy or diplomacy rules. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CampaignPlan15, CourtProjection15 } from './court-actions-state15';
import { character35, knownRealmSpells15, type CharacterOverlays35 } from './character-sheets';
import { rulingRegent } from './regents';
import { findById } from './immutable-data';
import { diplomaticReaction, gorgonDiplomacyBlocked15 } from './diplomacy';
import { armyPower, relation, relationsFor } from './selectors';
import { allied, defendsAlly15, mayInvade, hostileFortLevel, investitureGarrison } from './warfare';
import { provinceController } from './domains';
import { observedForces15 } from './spotting15';
import { warTargetAvailable15 } from './warfare15';
import { charterBetween, militaryDestinations15 } from './maritime';
import { compareIds } from './order';
import { conquestPremium15, empireScore15, empireTarget15 } from './campaign-outcomes15';
import { STACK_CAPACITY } from './army-stacks';
import { movementCost } from './military';
import { consentToExchange15, treatyResponse15 } from './npc-negotiations15';
import { activeHostilities15 } from './war-activity15';
import { goldFromGB } from './quantities';
import { npcOperatingForecast15 } from './economy15';
import { regencyResources15 } from './regency15';
import { npcDomainOpposition } from './domain-actions';
import { openingInfluence15, rawActionThreshold15 } from './regency-bidding15';
import { randomInt } from './random';

type Holding = State['holdings'][number];
type Province = State['provinces'][number];
type Treaty = State['treaties'][number];
const clamp = (n: number) => Math.max(0, Math.min(10, Math.round(n)));
const oppositeAlignment: Readonly<Record<string, string>> = {
  LG: 'CE', CE: 'LG', LE: 'CG', CG: 'LE', NG: 'NE', NE: 'NG', LN: 'CN', CN: 'LN',
};
const approaches: Record<
  State['difficulty'],
  { horizon: number; breadth: number; margin: number; reserves: number }
> = {
  easy: { horizon: 2, breadth: 3, margin: 1.48, reserves: 1 },
  medium: { horizon: 3, breadth: 5, margin: 1.33, reserves: 2 },
  hard: { horizon: 5, breadth: 8, margin: 1.25, reserves: 3 },
};
// Historical rivals guide target ranking only while the present relationship permits it.
const rivals: Record<number, number> = {
  2: 34,
  4: 6,
  5: 24,
  6: 4,
  12: 27,
  16: 27,
  17: 21,
  21: 17,
  24: 5,
  27: 12,
  34: 2,
};
/** HD assignment only. The original, inactive Sierra realm keeps its own ID.
 * The new governor borrows its profile, never its eligibility or treasury. */
export function npcTemplateIndex15(def?: Scenario['realms'][number]) {
  if (def?.id === 'mieres-governor' && def.domainType === 'territorial') return 22;
  return Number(def?.original?.index);
}
export function npcPersonality15(s: State, sc: Scenario, b: CharacterOverlays35, actor: string, version = 2) {
  const def = findById(sc.realms, actor)!;
  const index = npcTemplateIndex15(def);
  const template = sc.originalStrategicAI?.realms.find((p) => p.index === index);
  const ruler = rulingRegent(sc, actor, s)!;
  const sheet =
    b.characters && findById(b.characters.records, ruler.id)
      ? character35(b.characters, ruler.id, s)
      : null;
  const alignment = sheet?.reconstruction?.alignment ?? '';
  const accession = s.courtActions15?.state.intelligence?.deaths.find(d =>
    d.realmId === actor && d.successorId === ruler.id && d.landChoice);
  // Only the chosen ruler's judgement changes. Treaty reactions and rolls stay intact.
  const affinity = (id: string) => {
    if (!accession || !b.characters || !oppositeAlignment[alignment]) return 0;
    const other = rulingRegent(sc, id, s);
    if (!other || !findById(b.characters.records, other.id) ||
        findById(s.realms, id)?.controller === 'passive') return 0;
    const theirs = character35(b.characters, other.id, s).reconstruction?.alignment;
    return theirs === oppositeAlignment[alignment] ? -20 : theirs === alignment ? 12 : 0;
  };
  const race = sheet?.reconstruction?.race ?? '';
  const aggressive = alignment.endsWith('E'),
    good = alignment.endsWith('G');
  const weights = template?.modeChoices ?? [];
  const total = weights.reduce((n, m) => n + m.weight, 0) || 1;
  const share = (match: RegExp) =>
    weights.reduce(
      (n, m) => n + (match.test(sc.originalStrategicAI!.modes[m.mode]!.name) ? m.weight : 0),
      0,
    ) / total;
  const war = share(/WAR|RAID|SCREW/);
  const fickle = template?.fickleness ?? 4;
  const holdings = s.holdings.filter((h) => h.realmId === actor && !h.destroyed);
  const preferred = (
    { priest: 'temple', wizard: 'source', rogue: 'guild', warrior: 'law' } as const
  )[ruler.class];
  const types = ['guild', 'temple', 'source', 'law'] as const;
  const value = (type: Holding['type']) =>
    holdings.reduce((n, h) => n + (h.type === type ? h.level + 1 : 0), type === preferred ? 2 : 0);
  const landless = !s.provinces.some((t) => t.owner === actor);
  const displaced = def.domainType === 'territorial' && landless;
  const institution = def.domainType === 'holding' || (version === 1 && holdings.length > 0 && landless);
  const focus = institution || (displaced && holdings.length)
    ? [...types].sort((a, b) => value(b) - value(a))[0]! : preferred;
  const style = institution
    ? focus
    : index === 17
      ? 'gorgon'
      : index === 29
        ? 'spider'
        : index === 26
          ? 'rhuobhe'
          : index === 9
            ? 'chimaera'
            : index === 15
              ? 'raiders'
              : [19, 32].includes(index) || race.includes('goblin')
                ? 'goblin'
                : race === 'cerilian-elf' || [28, 33].includes(index)
                  ? 'elf'
                  : race === 'cerilian-dwarf' || [5, 24].includes(index)
                    ? 'dwarf'
                    : 'court';
  const raider = ['spider', 'goblin', 'raiders', 'rhuobhe', 'chimaera'].includes(style);
  const aggression = clamp(
    2 + war * 9 + Number(aggressive) * 2 - Number(good) + (raider ? 3 : 0) + (index === 17 ? 3 : 0) +
      (accession ? (ruler.class === 'warrior' ? 2 : -1) : 0),
  );
  const caution = clamp(
    4 +
      share(/DEFEND|ENTRENCH/) * 9 +
      (style === 'dwarf' ? 2 : 0) +
      (institution ? 2 : 0) -
      Number(raider) * 2 + (accession && (ruler.class === 'wizard' || ruler.class === 'priest') ? 2 : 0),
  );
  const loyalty = clamp(
    5 +
      (alignment.startsWith('L') ? 2 : alignment.startsWith('C') ? -2 : 0) +
      Number(good) * 2 -
      Number(aggressive) * 2,
  );
  const ambition = clamp(
    3 + war * 6 + (ruler.class === 'warrior' ? 1 : 0) + ([4, 6, 16, 17].includes(index) ? 4 : 0) +
      (accession && ruler.class === 'rogue' ? 2 : 0),
  );
  const risk = clamp((aggression + fickle + 10 - caution) / 3);
  const skill = approaches[s.difficulty];
  const spells = new Set([
    ...(sheet ? knownRealmSpells15(s, sheet) : []),
    ...(sheet?.sierraSpellEntitlement?.spells.map((spell) => spell.id) ?? []),
  ]);
  return {
    ...skill,
    style,
    institution,
    displaced,
    focus,
    ruler,
    accession,
    affinity,
    index,
    loyalty,
    ambition,
    aggression,
    caution,
    risk,
    spells,
    horizon: Math.max(2, skill.horizon - Number(fickle >= 8) + Number(fickle <= 2)),
    margin: Math.max(1.25, skill.margin + (caution - risk) * 0.025),
    diplomacy: ruler.bloodline.abilities.some(
      (x) => x === 'blood-divine-aura' || x === 'blood-bloodmark',
    ),
  };
}

export function injured15(t: Treaty | undefined, actor: string) {
  return (
    !!t &&
    ((t.brokenBy !== undefined && t.brokenBy !== actor) ||
      !!(t.a === actor ? t.grievanceA : t.grievanceB))
  );
}
export function warAllowed15(s: State) {
  return (
    s.turn > { easy: 4, medium: 3, hard: 2 }[s.difficulty] ||
    s.courtActions15!.state.orders.some(
      (o) =>
        o.status === 'completed' &&
        o.order.kind === 'declare-war' &&
        o.authorization.realmId === s.playerRealm,
    ) ||
    s.history.some(
      (h) =>
        h.actor === s.playerRealm && h.command.type === 'ProposeTreaty' && h.command.kind === 'war',
    )
  );
}

/** One bounded record per actor. Re-evaluate the live front even with an unexpired
 * objective. No other realm's reserves, future choices, missions or RNG are read. */
export function campaignStrategy15(s: State, sc: Scenario, b: CharacterOverlays35, actor: string, version = 3) {
  const observed = observedForces15(s, actor);
  // Recorded slot endings must still derive the same memory before an A/B fork.
  const current = version >= 2, regional = version >= 3;
  const p = npcPersonality15(s, sc, b, actor, version);
  const cp = s.courtActions15!.state;
  const prior = cp.campaigns?.find((m) => m.realmId === actor && m.ruler === p.ruler.id);
  const keep = prior && prior.until >= s.turn ? prior : undefined;
  const own = s.provinces.filter((t) => t.owner === actor);
  const capital =
    cp.courts.find((c) => c.realmId === actor)?.seat ?? findById(sc.realms, actor)?.capital;
  const byId = new Map(s.provinces.map((t) => [t.id, t]));
  const count = new Map<string, number>(),
    strength = new Map<string, number>();
  const forces = new Map<string, number>(),
    local = new Map<string, number>();
  const largest = new Map<string, number>();
  for (const t of s.provinces) count.set(t.owner, (count.get(t.owner) ?? 0) + 1);
  let units = 0;
  for (const a of observed.armies) {
    const power = armyPower(a, sc);
    forces.set(a.realmId, (forces.get(a.realmId) ?? 0) + power);
    if (a.realmId === actor) {
      units += a.units.length;
      local.set(a.provinceId, (local.get(a.provinceId) ?? 0) + power);
    } else if (!allied(s, actor, a.realmId) ||
        (regional && a.units.length && defendsAlly15(s, byId.get(a.provinceId)!, actor, a.realmId))) {
      strength.set(a.provinceId, (strength.get(a.provinceId) ?? 0) + power);
      largest.set(a.provinceId, Math.max(largest.get(a.provinceId) ?? 0, power));
    }
  }
  const adjacent = (t: Province) => {
    const def = findById(sc.provinces, t.id);
    return def ? militaryDestinations15(sc, def) : [];
  };
  const active = (id: string) => {
    const r = findById(s.realms, id);
    return r && warTargetAvailable15(s, r) && !r.behavior;
  };
  const neighbours = new Set<string>();
  const contacts = new Set(
    s.holdings.filter((h) => h.realmId === actor && !h.destroyed).map((h) => h.provinceId),
  );
  for (const id of contacts) {
    const owner = byId.get(id)?.owner;
    if (owner && owner !== actor && active(owner)) neighbours.add(owner);
  }
  const borders = new Map<string, Province>();
  const approaches = new Map<string, Province[]>();
  for (const t of own)
    for (const id of adjacent(t)) {
      const dest = byId.get(id);
      if (dest && dest.owner !== actor && active(dest.owner)) {
        neighbours.add(dest.owner);
        borders.set(dest.id, dest);
      }
    }
  const homelands = new Set(sc.initial.provinces.filter(t => t.owner === actor).map(t => t.id));
  const score = empireScore15(s, sc, actor);
  const gap = empireTarget15(s.difficulty) - score.total;
  // Even perfect full-alliance coverage only adds two per remaining title.
  const directShortfall = Math.max(0, empireTarget15(s.difficulty) - 2 * s.provinces.length -
    (score.sovereign + score.vassals) / 3 - score.conquest - (score.relics ?? 0));
  const imperial = !p.institution && !!own.length &&
    (score.total >= 100 || (p.ambition >= 6 && (score.total >= 45 || own.length >= 7)));
  const close = imperial && gap > 0 && gap <= 20;
  const borderPower = new Map<string, number>();
  if (regional) for (const t of borders.values())
    borderPower.set(t.owner, Math.max(borderPower.get(t.owner) ?? 0, largest.get(t.id) ?? 0));
  if (current) {
    // Trace only real outgoing land edges through friendly provinces. Charters
    // can end a leg, but are never treated as interior overland transit.
    borders.clear();
    const queue = own.filter(t => provinceController(t) === actor).map(t => ({ t, depth: 0 }));
    const seen = new Set(queue.map(x => x.t.id));
    for (const a of observed.armies) {
      const t = byId.get(a.provinceId);
      if (a.realmId === actor && a.units.length && t && !seen.has(t.id) &&
          allied(s, actor, provinceController(t)) && t.owner !== actor && t.occupiedBy !== actor) {
        queue.push({ t, depth: 0 });
        seen.add(t.id);
      }
    }
    const blocked = new Set(s.effects.filter(e => e.kind === 'warding' && e.realmId !== actor &&
      e.expiresTurn > s.turn).map(e => e.provinceId));
    for (const { t, depth } of queue) {
      if (blocked.has(t.id) || strength.has(t.id)) continue;
      const probe = { id: 'border', provinceId: t.id, realmId: actor, units: [], moved: false };
      for (const id of adjacent(t)) {
        const dest = byId.get(id);
        if (!dest || seen.has(id) || blocked.has(id) ||
            movementCost(s, sc, probe, id) === null) continue;
        if (regional && charterBetween(sc, t.id, id) &&
            ![t.id, id].every(pid => s.ports?.some(port => port.provinceId === pid && port.kind === 'seaport')))
          continue;
        if (allied(s, actor, provinceController(dest))) {
          if (depth < (imperial ? 3 : 1) && !strength.has(id) &&
              findById(sc.provinces, t.id)?.adjacent.includes(id)) {
            queue.push({ t: dest, depth: depth + 1 });
            seen.add(id);
          }
        } else if (active(dest.owner) && dest.owner !== actor) {
          borders.set(id, dest);
          neighbours.add(dest.owner);
          const via = approaches.get(id) ?? [];
          via.push(t);
          approaches.set(id, via);
        }
      }
    }
  }
  const growth = (id: string) =>
    Math.max(
      0,
      (count.get(id) ?? 0) -
        (prior?.neighbours.find((n) => n.realmId === id)?.provinces ?? count.get(id) ?? 0),
    );
  // Only recent military ties of an exposed neighbour increase local pressure.
  const pressure = new Map<string, number>();
  for (const [id, power] of borderPower) {
    if (allied(s, actor, id)) continue;
    let influence = 0;
    for (const [partner, t] of relationsFor(s.treaties, id))
      if (t.since > 1 && s.turn - t.since < p.horizon && !allied(s, actor, partner) &&
          (t.kind === 'alliance' || t.kind === 'vassal'))
        influence += (count.get(partner) ?? 0) * (t.vassal === partner ? 2 : 1);
    pressure.set(id, power / 3 + influence);
  }
  const scale = (id: string) => (count.get(id) ?? 0) * 3 + (forces.get(id) ?? 0) / 10 +
    (pressure.get(id) ?? 0);
  const threat = [...neighbours]
    .filter(
      (id) =>
        !allied(s, actor, id) && (growth(id) > 0 || scale(id) > Math.max(25, scale(actor) * 1.6)),
    )
    .sort((a, b) => growth(b) * 10 + scale(b) - growth(a) * 10 - scale(a) || compareIds(a, b))[0];
  const previousEnemy = cp.originalAI?.realms.find((r) => r.realmId === actor)?.oldEnemy;
  const wars = [
    ...new Set(
      (s.warDeclarations ?? [])
        .filter((w) => w.actor === actor || w.target === actor)
        .map((w) => (w.actor === actor ? w.target : w.actor)),
    ),
  ];
  // A distant declaration inherited through an ally can outlast the entire
  // front. After two years, reconsider it without changing access or treaties.
  const prolonged = new Set(wars.filter(id => {
    const t = relation<Treaty>(s, actor, id);
    return t?.kind === 'war' && s.turn - t.since >= 8;
  }));
  const frontOwners = new Set([...borders.values()].map(t => t.owner));
  const fighting = regional ? activeHostilities15(s) : () => false;
  const ties = relationsFor(s.treaties, actor);
  const committed = wars.some(id => !prolonged.has(id) || (!current && frontOwners.has(id)) ||
    fighting(actor, id));
  const ownPower = forces.get(actor) ?? 0;
  const support = (id: string) =>
    s.treaties.some(
      (t) =>
        (t.kind === 'alliance' || t.kind === 'vassal') &&
        (t.a === actor || t.b === actor) &&
        mayInvade(s, t.a === actor ? t.b : t.a, id),
    );
  const homeDanger = (t: Province) => {
    const attack =
      (strength.get(t.id) ?? 0) +
      adjacent(t).reduce((max, id) => {
        const owner = byId.get(id)?.owner;
        return owner && mayInvade(s, owner, actor)
          ? Math.max(max, ((current ? largest : strength).get(id) ?? 0) * 0.6)
          : max;
      }, 0);
    const lost = provinceController(t) !== actor;
    if (current && !lost && !strength.has(t.id) && t.id !== capital) return 0;
    return (
      (lost ? 100 : 0) + Math.max(0, attack - (local.get(t.id) ?? 0)) * (t.id === capital ? 3 : 1)
    );
  };
  const defence = own
    .map((t) => ({ t, score: homeDanger(t) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || compareIds(a.t.id, b.t.id))[0]?.t;
  const claims = s.provinces.filter((t) => t.owner !== actor && t.occupiedBy === actor);
  const lost =
    !!prior && (prior.provinces > own.length || (prior.units >= 3 && units * 3 < prior.units * 2));
  const recovering =
    lost ||
    keep?.goal === 'recover' ||
    !!cp.maintenance?.boundaries.at(-1)?.defaults.some((d) => d.realmId === actor);
  const premium = conquestPremium15(sc, actor);
  const historicalRival = (id: string) => id === previousEnemy ||
    rivals[p.index] === npcTemplateIndex15(findById(sc.realms, id));
  // Count only new enemies that the actual directional declaration would bring
  // against us. Shared guarantees on both sides do not trigger intervention.
  const exposure = new Map<string, number>();
  const intervention = (id: string) => {
    if (!regional) return 0;
    if (exposure.has(id)) return exposure.get(id)!;
    let cost = 0;
    for (const [partner, t] of relationsFor(s.treaties, id)) {
      if (t.kind !== 'alliance' && t.kind !== 'vassal') continue;
      const ours = ties.get(partner), r = findById(s.realms, partner);
      if (ours?.kind === 'alliance' || ours?.kind === 'vassal' || ours?.kind === 'war' ||
          r?.controller !== 'ai' || r.eliminated || findById(sc.realms, partner)?.domainType !== 'territorial')
        continue;
      cost += (borderPower.has(partner) ? 6 : 2) + Math.min(7, (forces.get(partner) ?? 0) / 65) +
        (ours?.kind === 'pact' ? (count.get(partner) ?? 0) : 0);
    }
    exposure.set(id, cost);
    return cost;
  };
  const targets = [...borders.values()]
    .flatMap((t) => {
      const id = t.owner,
        treaty = relation<Treaty>(s, actor, id);
      if (
        allied(s, actor, id) ||
        provinceController(t) !== id ||
        findById(sc.realms, id)?.original?.index === 3
      )
        return [];
      const hostility = diplomaticReaction(s, actor, id) + p.affinity(id);
      const war = wars.includes(id);
      const reclaim = current && homelands.has(t.id);
      const cause = reclaim || injured15(treaty, actor) || id === previousEnemy || support(id);
      const exposureCost = war ? 0 : intervention(id);
      if (regional && !war && ((treaty?.kind === 'peace' && treaty.lastProposalTurn !== undefined &&
          treaty.lastProposalTurn >= treaty.since && s.turn - treaty.since < p.horizon + 2) ||
          (!reclaim && exposureCost > p.aggression * 3 + p.ambition + (cause ? 10 : 0) +
            premium(t.id) * 3 + (imperial && directShortfall ? 8 : 0)))) return [];
      if (!war && (committed || recovering || (!cause && hostility > 24 + p.aggression * 4 +
          (current && imperial ? p.ambition : 0))))
        return [];
      const defence = strength.get(t.id) ?? 0;
      const garrison = Math.max(investitureGarrison(s, t), hostileFortLevel(s, t, actor));
      const counter = current ? adjacent(t).reduce((max, near) =>
        byId.get(near)?.owner === id ? Math.max(max, largest.get(near) ?? 0) : max, 0) : 0;
      if (current && (defence * p.margin >= STACK_CAPACITY * 15 ||
          observed.armies.some(a => a.provinceId === t.id && a.units.length && a.realmId !== id &&
            !allied(s, actor, a.realmId) && !mayInvade(s, actor, a.realmId) &&
            !(regional && defendsAlly15(s, t, actor, a.realmId))))) return [];
      if (
        !war &&
        ((!current && garrison > 15) ||
          (ownPower < defence * p.margin && !(current && (reclaim || imperial))) ||
          (forces.get(id) ?? 0) > ownPower * (1 + p.risk / 10))
      )
        return [];
      const terrain = findById(sc.provinces, t.id)?.terrain;
      const favoured =
        p.style === 'elf' || p.style === 'rhuobhe'
          ? terrain === 'forest'
          : p.style === 'dwarf'
            ? terrain === 'mountains'
            : false;
      const bonus = current ? premium(t.id) : sc.victory.excludedBonusRealms?.includes(actor)
        ? 0
        : (sc.victory.conquestPoints?.[t.id] ?? 0);
      const value =
        (war ? current && prolonged.has(id) ? 25 : 100 : 0) +
        (reclaim ? 44 : 0) +
        (current ? (contacts.has(t.id) ? 5 : 0) - counter * 0.22 -
          Math.max(0, defence * p.margin - ownPower) -
          (approaches.get(t.id)?.some(q => q.owner === actor) ? 0 : 14) : 0) +
        (cause ? 22 : 0) +
        (keep?.objective === t.id && !prolonged.has(id) ? 30 : 0) +
        (favoured ? 9 : 0) +
        (rivals[p.index] === npcTemplateIndex15(findById(sc.realms, id)) ? 10 : 0) +
        (id === threat ? 8 : 0) +
        (regional && imperial ? (close && 3 + bonus >= gap ? 65 : 0) +
          (directShortfall ? bonus * 3 + (reclaim ? 8 : 0) : 0) : 0) -
        exposureCost +
        bonus * (gap <= 30 ? 8 : 3) +
        t.level * 2 -
        hostility / 3 -
        defence / (prolonged.has(id) || current ? 1 : 3) -
        garrison * (p.style === 'spider' || p.style === 'raiders' ? 4 : 1);
      return [{ t, value }];
    })
    .sort((a, b) => b.value - a.value || compareIds(a.t.id, b.t.id));
  const goal: CampaignPlan15['goal'] = defence
    ? 'defend'
    : claims.length
      ? 'consolidate'
      : recovering
        ? 'recover'
        : !own.length
          ? 'influence'
          : targets.length
            ? mayInvade(s, actor, targets[0]!.t.owner)
              ? 'invade'
              : 'prepare'
            : 'develop';
  const objective =
    defence ?? claims.find((t) => t.id === keep?.objective) ?? claims[0] ?? targets[0]?.t;
  const rival = defence
    ? (defence.occupiedBy ?? wars[0] ?? threat)
    : (objective?.owner ?? wars[0] ?? threat);
  const continued = keep?.goal === goal && keep.objective === (objective?.id ?? null);
  const memory: CampaignPlan15 = {
    realmId: actor,
    ruler: p.ruler.id,
    season: s.turn,
    goal,
    objective: objective?.id ?? null,
    rival: rival ?? null,
    until: continued ? keep.until : s.turn + p.horizon - 1,
    units,
    provinces: own.length,
    neighbours: [...neighbours].map((realmId) => ({ realmId, provinces: count.get(realmId) ?? 0 })),
  };
  const stage =
    objective && (goal === 'prepare' || (current && goal === 'invade'))
      ? current ? approaches.get(objective.id)?.sort((a,b) =>
          (local.get(b.id) ?? 0) - (local.get(a.id) ?? 0) ||
          Number(b.owner === actor) - Number(a.owner === actor) ||
          b.level - a.level || compareIds(a.id,b.id))[0] : own
          .filter((t) => adjacent(t).includes(objective.id) && provinceController(t) === actor)
          .sort(
            (a, b) => (local.get(b.id) ?? 0) - (local.get(a.id) ?? 0) || compareIds(a.id, b.id),
          )[0]
      : undefined;
  const reserveGB = BigInt((p.caution >= 6 ? 2 : 1) + (stage || claims.length ? 4 : 0));
  const reserveRP = BigInt((claims.length || stage ? (objective?.level ?? 0) : 0) + p.reserves);
  return {
    memory,
    score,
    imperial,
    close,
    directShortfall,
    historicalRival,
    borderPower,
    frontOwners,
    fighting,
    homelands,
    largest,
    p,
    goal,
    capital,
    neighbours,
    count,
    threat,
    forces,
    objective,
    stage,
    wars,
    prolonged,
    gap,
    reserveRP,
    reserve: goldFromGB(reserveGB),
    recovering,
    support,
    contacts,
  };
}
export type Strategy15 = ReturnType<typeof campaignStrategy15>;

export function rememberCampaign15(s: State, sc: Scenario, b: CharacterOverlays35, actor: string, version = 3) {
  const state = s.courtActions15!.state;
  const memory = campaignStrategy15(s, sc, b, actor, version).memory;
  // Never mutate an earlier frozen checkpoint or another realm's record.
  state.campaigns = [...(state.campaigns ?? []).filter((x) => x.realmId !== actor), memory];
}

/** A friendly or mutually useful proposal
 * can be left unopposed. Never sign away an asset just because a petition exists. */
export function responsePolicy15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  actor: string,
  o: CourtProjection15['orders'][number],
  version = 3,
) {
  const other = o.authorization.realmId,
    treaty = relation<Treaty>(s, actor, other);
  const p = npcPersonality15(s, sc, b, actor, version);
  const ally = allied(s, actor, other) && !injured15(treaty, actor);
  const warm = ally || (!injured15(treaty, actor) && diplomaticReaction(s, actor, other) + p.affinity(other) >= 65);
  const request = o.order;
  const hostile =
    request.kind === 'contest' ||
    request.kind === 'assassinate' ||
    request.kind === 'assassinate-character' ||
    request.kind === 'investiture';
  if (request.kind !== 'diplomacy')
    return {
      pass:
        !hostile &&
        warm &&
        p.loyalty >= 4 &&
        (request.kind === 'trade-route' ||
          request.kind === 'forge-ley' ||
          request.kind === 'rule-holding' || request.kind === 'realm-rule' ||
          request.kind === 'restore-holding'),
      consent: false,
      reserve: BigInt(p.reserves),
    };
  if (gorgonDiplomacyBlocked15(s, actor, other))
    return { consent: false, pass: false, reserve: BigInt(p.reserves) };
  const assetCost =
    o.quote.diplomatic?.assets?.reduce(
      (sum, a) =>
        sum +
        (a.from === actor ? 1 : -1) *
          ((a.kind === 'province' ? 8 : 2) * (a.level + 1) +
            (a.armies ?? []).reduce((n, r) => n + r.units.length * 2, 0)),
      0,
    ) ?? 0;
  const assets = o.quote.diplomatic?.assets;
  if (version >= 2 && assets?.length && assets.some(a => a.kind === 'province' || a.from === actor)) {
    const consent = consentToExchange15(s, sc, b, actor, other, request, assets);
    return { consent, pass: consent, reserve: BigInt(p.reserves) };
  }
  if (assets?.length && assets.every(a => a.kind === 'holding' && a.to === actor) &&
      (request.demandGold || request.demandTribute)) {
    // The prospective buyer signs with its own budget. No assumed revenue
    // from the purchase, and no debt financed by the seller's promises.
    const seasonal = request.demandTribute ?? 0n;
    const budget = npcOperatingForecast15(s, sc, b, actor);
    const local = assets.every(a => findById(s.provinces, a.provinceId)?.owner === actor);
    const consent = (local || warm) && !injured15(treaty, actor) &&
      request.demandGold + 3n * seasonal <= goldFromGB(BigInt(-assetCost)) &&
      budget.income.ordinary - budget.expenses.payable >= seasonal &&
      regencyResources15(s, actor).goldAvailable >=
        request.demandGold + seasonal * 4n + goldFromGB(BigInt(2 + p.reserves));
    return { consent, pass: consent, reserve: BigInt(p.reserves) };
  }
  const consent = assetCost <= 0 || (warm && request.offerGold >= goldFromGB(BigInt(assetCost)));
  if (version >= 3 && !assets?.length && request.treaty !== 'unchanged' && !request.demandGold &&
      !request.demandTribute && !(request.treaty === 'vassal' && p.institution)) {
    const pass = treatyResponse15(s, sc, actor, other, request.treaty, p, warm);
    return { consent, pass, reserve: request.treaty === 'vassal' ? 0n : BigInt(p.reserves) };
  }
  const mutual = s.warDeclarations?.some((w) => w.actor === actor && mayInvade(s, other, w.target));
  const peace =
    request.treaty === 'peace' &&
    (s.realms.find((r) => r.id === actor)!.treasury < goldFromGB(4n) || p.caution >= p.aggression);
  const pass =
    consent &&
    !request.demandGold &&
    !request.demandTribute &&
    request.treaty !== 'vassal' &&
    (peace || warm || !!mutual || (request.offerGold > 0n && assetCost <= 0));
  return {
    pass,
    consent,
    reserve: request.treaty === 'vassal' || assetCost > 0 ? 0n : BigInt(p.reserves),
  };
}

/** Called only in the Court reducer. The historical branches choose willingness,
 * the HD campaign plan and marginal improvement constrain actual expenditure. */
export function npcRegencyBid15(
  s: State, sc: Scenario, b: CharacterOverlays35, o: CourtProjection15['orders'][number],
  id: string, newLevels: bigint, reserve?: bigint, version = 3,
) {
  const t = o.quote.targets[o.index]!;
  const attacking = o.authorization.realmId === id;
  const kind = o.order.kind;
  const title = kind === 'investiture';
  const dc = rawActionThreshold15(o.order, o.quote, t, o.contributions, -newLevels);
  if (attacking ? dc <= (title ? 5n : 10n) : dc >= (title ? 20n : 15n)) return 0n;
  const available = regencyResources15(s, id).availableForNewObligations;
  if (!available) return 0n;

  const province = findById(s.provinces, t.provinceId);
  const owner = province?.owner === id;
  const last = title && owner && !s.provinces.some(p => p.owner === id && p.id !== t.provinceId);
  const personality = npcPersonality15(s, sc, b, id, version);
  const plan = s.courtActions15!.state.campaigns?.find(c => c.realmId === id &&
    c.ruler === personality.ruler.id && c.until >= s.turn);
  const priority = plan?.objective === t.provinceId;
  const protect = plan?.objective && !priority && ['invade', 'prepare'].includes(plan.goal)
    ? findById(s.provinces, plan.objective)?.level ?? 0 : 0;
  const savings = (reserve ?? BigInt(personality.reserves)) + BigInt(protect);
  const surplus = available - savings;
  if (surplus <= 0n) return 0n;
  // Keep the entire signed difference even outside the d20 range. Do not spend
  // if the budget cannot change a single die face.
  const useful = attacking ? dc - 1n : (title ? 20n : 21n) - dc;
  const minimum = attacking ? dc - 20n : 2n - dc;
  if (minimum > surplus) return 0n;
  if (last) {
    // The title itself is at stake. Aim for Sierra's 19, protecting real reserves.
    const need = 19n - dc;
    return need <= 0n ? 0n : need < surplus ? need : surplus;
  }
  const other = attacking
    ? o.contributions.find(c => c.side === 'oppose' && (c.bid || c.levels || c.goldBid))?.realmId
    : o.authorization.realmId;
  const rival = other && (plan?.rival === other || injured15(relation<Treaty>(s, id, other), id) ||
    diplomaticReaction(s, id, other) + personality.affinity(other) < 35);
  const holdingThreat = !!t.holdingType && s.holdings.some(h => !h.destroyed &&
    h.provinceId === t.provinceId && h.realmId === id && h.type === t.holdingType);
  const critical = (title && (owner || attacking)) || kind === 'assassinate-character' ||
    (kind === 'contest' && holdingThreat);
  const value = (critical ? 5 : 0) + (priority ? 3 : 0) + (rival ? 2 : 0) +
    (holdingThreat || owner ? 2 : 0) + (personality.focus === t.holdingType ? 1 : 0) +
    Math.min(3, Math.floor((province?.level ?? 0) / 3));
  const spent = (attacking ? openingInfluence15(o.order, o.quote, t).rp : 0n) +
    (o.contributions.find(c => c.realmId === id)?.bid ?? 0n);
  const budget = BigInt(3 + value + Math.floor(personality.risk / 2)) - spent;
  const limit = budget < surplus ? budget : surplus;
  if (limit <= 0n || minimum > limit) return 0n;
  const step = BigInt(2 + Math.floor((value + personality.ambition) / 3));
  const portion = step < minimum ? minimum : step;
  const cap = [portion, useful, limit].reduce((a, b) => a < b ? a : b);
  // Conversion is bounded by the small policy budget and useful d20 interval.
  const threshold = Number(dc);
  let offer: bigint;
  if (attacking || title) {
    const cautious = ['agitate', 'rule-holding', 'realm-rule', 'restore-holding'].includes(kind);
    const chance = title
      ? (attacking ? { easy: 65, medium: 75, hard: 85 } : { easy: 55, medium: 70, hard: 85 })[s.difficulty]
      : cautious ? 30 : 60;
    if (randomInt(s, 0, 99) >= chance) return 0n;
    offer = BigInt(randomInt(s, Number(minimum > 1n ? minimum : 1n), Number(cap)));
  } else {
    // MULTIMAP groups Trade with Agitate. Espionage and holding development
    // borrow the contested-action branch where the retail call is absent.
    const branch = kind === 'trade-route' || kind === 'agitate' ? 'Agitate'
      : kind === 'create-holding' ? 'CreateHolding'
      : kind === 'forge-ley' ? 'ForgeLeyLine'
      : kind === 'diplomacy' ? 'ProposeTreaty' : 'ContestHolding';
    offer = npcDomainOpposition(s, branch, threshold, cap);
  }
  return offer < minimum ? 0n : offer;
}

import { campaignCharacter, rulingRegent } from './regents';
import { bloodSense15 } from './blood-abilities15';
import type { Campaign, StoredCampaign, Command, Scenario, TreatyKind } from './schema';
import { relation, relationsFor, domainFocus } from './selectors';
import { goldBars } from './military';
import { randomInt } from './random';
import { assimilateNonLanded, nonLandedRegent } from './fealty';

type Proposal = Extract<Command, { type: 'ProposeTreaty' }>;
/** The 1.5 switch governs negotiations. Existing treaties and war powers remain independent. */
export function gorgonDiplomacyBlocked15(state: StoredCampaign, actor: string, targetId: string) {
  const crown = 'anuire-realm-17';
  return 'gorgonAnuireDiplomacy' in state && state.gorgonAnuireDiplomacy === false &&
    (actor === crown || targetId === crown);
}
/** Shared by UI and command validation; opt-in audience access does not revive inactive records. */
export function diplomaticTargetAvailable(state: StoredCampaign, actor: string, targetId: string) {
  const target = state.realms.find((r) => r.id === targetId);
  return (
    !!target &&
    targetId !== actor &&
    !gorgonDiplomacyBlocked15(state, actor, targetId) &&
    !target.eliminated &&
    target.controller !== 'passive' &&
    (state.unrestrictedDiplomacy || target.behavior !== 'monsters')
  );
}
export const grantsPassage = (kind: TreatyKind | undefined) =>
  kind === 'pact' || kind === 'alliance' || kind === 'vassal';
export function diplomaticReaction(state: StoredCampaign, from: string, toward: string) {
  const t = relation<StoredCampaign['treaties'][number]>(state, from, toward);
  if (!t) return 50;
  const stored = from === t.a ? t.reactionA : t.reactionB;
  if (stored !== undefined) return stored;
  // The native rectangular matrix has no reverse cell for a non-landed target.
  // Do not turn the pair's legacy display average into a purported recovered reaction.
  return t.originalStatusA !== undefined || t.originalStatusB !== undefined
    ? 50
    : Math.max(0, t.opinion + 50);
}
const alignments = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 15, 5, -15, 10, 0, -20, 0, -10, -30],
  [0, 5, 15, 5, 0, 10, 0, -10, 0, -10],
  [0, -15, 5, 15, -20, 0, 10, -30, -10, 0],
  [0, 10, 0, -20, 15, 5, -15, 10, 0, -20],
  [0, 0, 10, 0, 5, 15, 5, 0, 10, 0],
  [0, -20, 0, 10, -15, 5, 15, -20, 0, 10],
  [0, 0, -10, -30, 10, 0, -20, 15, 5, -15],
  [0, -10, 0, -10, 0, 10, 0, 5, 15, 5],
  [0, -30, -10, 0, -20, 0, 10, -15, 5, 15],
];
/** Signed native alignment matrix, also used by the original lieutenant offer formula. */
export const nativeAlignmentAffinity = (from: number, to: number) => alignments[from]?.[to] ?? 0;
function alignment(s: Scenario, id: string, state: StoredCampaign, characterId?: string) {
  const identity = (
    characterId
      ? (s.regents?.find((c) => c.id === characterId) ?? rulingRegent(s, id, state))
      : rulingRegent(s, id, state)
  )?.original?.identity as { alignment?: number } | undefined;
  return identity?.alignment ?? 0;
}
function troopValue(state: StoredCampaign, s: Scenario, id: string) {
  return state.armies
    .filter((a) => a.provinceId === id)
    .reduce(
      (n, a) =>
        n + a.units.reduce((m, u) => m + (s.units.find((d) => d.id === u.type)?.cost ?? 0), 0),
      0,
    );
}
/** Shared original reaction factors; payment arithmetic stays in each existing quantity domain. */
export function diplomacyFactors(
  state: StoredCampaign,
  s: Scenario,
  actor: string,
  target: string,
  kind: TreatyKind,
  characterId?: string,
) {
  const raw = diplomaticReaction(state, target, actor);
  const hostile = state.warDeclarations?.some(
    (w) => (w.actor === actor && w.target === target) || (w.actor === target && w.target === actor),
  );
  const base = Math.max(0, raw - (hostile ? 25 : 0));
  const align =
    alignments[alignment(s, target, state)]?.[alignment(s, actor, state, characterId)] ?? 0;
  const line =
    (characterId
      ? (campaignCharacter(s, characterId, state) ?? rulingRegent(s, actor, state))
      : rulingRegent(s, actor, state)
    )?.bloodline;
  const blood = line?.abilities ?? [];
  const ability = blood.includes('blood-divine-aura')
    ? 15
    : blood.includes('blood-bloodmark')
      ? 10
      : 0;
  const provinces = state.provinces.filter((p) => p.owner === target).length;
  const index = s.realms.find((r) => r.id === target)?.original?.index as number | undefined;
  const nonLanded = [4, 19, 5, 26, 4, 8, 12, 16, 7, 9, 20, 26, 9, 17, 10, 18, 23];
  return {
    base,
    align,
    ability,
    divination: line && bloodSense15(line)==='Vorynn' ? 1n : 0n,
    ambassador: base + align,
    minimum:
      kind === 'pact'
        ? 75
        : kind === 'alliance'
          ? 95 + 5 * Math.max(0, provinces - 1)
          : kind === 'vassal'
            ? 150 +
              (provinces ? 10 * Math.max(0, provinces - 1) : (nonLanded[(index ?? 0) - 35] ?? 0))
            : 50,
    provinceId: domainFocus(state, target),
  };
}
export function diplomacyRollThreshold(reactionFifths: bigint, bid: bigint, court: number) {
  const raw = 20n - reactionFifths - bid + BigInt([0, 4, 2, 0, -3][court] ?? 0);
  return Number(raw < 1n ? 1n : raw > 21n ? 21n : raw);
}
export function diplomacyTerms(state: Campaign, s: Scenario, actor: string, cmd: Proposal) {
  const factors = diplomacyFactors(state, s, actor, cmd.target, cmd.kind);
  let reaction =
    factors.base +
    factors.align +
    factors.ability +
    2 * (cmd.offerGold ?? 0) -
    3 * (cmd.demandGold ?? 0) +
    5 * (cmd.offerTribute ?? 0) -
    10 * (cmd.demandTribute ?? 0);
  reaction += diplomaticAssetReaction(state, s, [
    ...(cmd.offerHolding
      ? [{ kind: 'holding' as const, id: cmd.offerHolding, direction: 'offer' as const }]
      : []),
    ...(cmd.demandHolding
      ? [{ kind: 'holding' as const, id: cmd.demandHolding, direction: 'request' as const }]
      : []),
    ...(cmd.offerProvince
      ? [{ kind: 'province' as const, id: cmd.offerProvince, direction: 'offer' as const }]
      : []),
    ...(cmd.demandProvince
      ? [{ kind: 'province' as const, id: cmd.demandProvince, direction: 'request' as const }]
      : []),
  ]);
  const minimum = cmd.kind === 'peace' && cmd.demandGold ? 60 : factors.minimum;
  const court = state.realms.find((r) => r.id === actor)?.court ?? 1;
  return {
    reaction,
    minimum,
    ambassador: factors.ambassador,
    threshold: diplomacyRollThreshold(
      BigInt(Math.trunc(reaction / 5)),
      BigInt(cmd.regencyBid ?? 0),
      court,
    ),
    provinceId: factors.provinceId,
  };
}
/** Shared existing asset valuation. Exact-account offers exclude troops, which are not for sale. */
export function diplomaticAssetReaction(
  state: StoredCampaign,
  s: Scenario,
  assets: readonly { kind: 'province' | 'holding'; id: string; direction: 'offer' | 'request' }[],
  includeTroops = true,
) {
  return assets.reduce((sum, item) => {
    const offered = item.direction === 'offer';
    if (item.kind === 'holding') {
      const level = Math.max(1, state.holdings.find((h) => h.id === item.id)?.level ?? 0);
      return sum + (offered ? 5 : -10) * level;
    }
    const level = state.provinces.find((p) => p.id === item.id)?.level ?? 0;
    const troops = includeTroops ? troopValue(state, s, item.id) : 0;
    return sum + (offered ? 20 + troops + 5 * level : -40 - 2 * troops - 10 * level);
  }, 0);
}
export function vassalageProblem(
  state: StoredCampaign,
  s: Scenario,
  actor: string,
  target: string,
): string | null {
  if (
    s.realms.find((r) => r.id === target)?.domainType === 'holding' &&
    !nonLandedRegent(s, target)
  )
    return 'Non-landed fealty requires a verified institutional regent.';
  if (state.treaties.some((t) => t.kind === 'vassal' && t.vassal === target))
    return 'The target already has a liege.';
  // Walk the single-liege chain to reject direct or indirect circular fealty.
  let current = actor;
  const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    if (current === target) return 'Vassalage cannot form a cycle.';
    const parent = state.treaties.find((t) => t.kind === 'vassal' && t.vassal === current);
    if (!parent) break;
    current = parent.a === current ? parent.b : parent.a;
  }
  return null;
}
export function diplomacyProblem(
  state: Campaign,
  s: Scenario,
  actor: string,
  cmd: Proposal,
): string | null {
  if (cmd.kind === 'war') return null;
  const target = state.realms.find((r) => r.id === cmd.target),
    realm = state.realms.find((r) => r.id === actor)!;
  if (!target || target.eliminated || target.controller === 'passive' || cmd.target === actor)
    return 'Choose an active foreign domain.';
  if (
    !state.unrestrictedDiplomacy &&
    (target.behavior === 'monsters' || realm.behavior === 'monsters')
  )
    return 'The native MONSTERS controller does not negotiate treaties.';
  if (!state.unrestrictedDiplomacy && !realm.court) return 'A court is required for diplomacy.';
  const t = relation(state, actor, cmd.target);
  if (t?.lastProposalTurn === state.turn)
    return 'This domain has already considered your proposal this season.';
  if (realm.treasury < 1 + (cmd.offerGold ?? 0))
    return 'Pay the 1 GB fee and retain enough gold for the offered payment.';
  if (target.treasury < (cmd.demandGold ?? 0)) return 'The target cannot pay the requested gold.';
  if (cmd.offerGold && cmd.demandGold) return 'Offer or demand gold in a proposal, not both.';
  if (cmd.kind === 'vassal') {
    const problem = vassalageProblem(state, s, actor, cmd.target);
    if (problem) return problem;
  }
  for (const [key, owner] of [
    ['offerProvince', actor],
    ['demandProvince', cmd.target],
  ] as const) {
    const id = cmd[key];
    if (!id) continue;
    const p = state.provinces.find((p) => p.id === id);
    if (!p || p.owner !== owner || p.occupiedBy || p.contested)
      return 'Territorial offers require the named sovereign’s uncontested, unoccupied province.';
  }
  for (const [key, owner] of [
    ['offerHolding', actor],
    ['demandHolding', cmd.target],
  ] as const) {
    const id = cmd[key];
    if (!id) continue;
    const h = state.holdings.find((h) => h.id === id);
    if (!h || h.realmId !== owner || h.destroyed || h.contested)
      return 'Select a surviving, uncontested holding belonging to the offeror.';
  }
  const terms = diplomacyTerms(state, s, actor, cmd);
  if (!state.unrestrictedDiplomacy && terms.ambassador < 10)
    return 'The target refuses an audience at its current reaction and alignment.';
  if (!state.unrestrictedDiplomacy && terms.reaction < terms.minimum)
    return `Modified reaction ${terms.reaction}% is below the ${terms.minimum}% consideration threshold; improve the offer before bidding RP.`;
  return null;
}
function ensureTreaty(state: StoredCampaign, a: string, b: string) {
  let t = relation<StoredCampaign['treaties'][number]>(state, a, b);
  if (!t) {
    const initial = {
      a,
      b,
      kind: 'peace' as const,
      opinion: 0,
      reactionA: 50,
      reactionB: 50,
      since: state.turn,
    };
    state.treaties.push(initial);
    t = initial;
  }
  return t;
}
/** The existing agreement mutation, shared by legacy and exact-account execution. No asset transfers. */
export function applyDiplomaticAgreement(
  state: StoredCampaign,
  actor: string,
  target: string,
  kind: TreatyKind,
  acceptedReaction: number,
) {
  const t = ensureTreaty(state, actor, target);
  t.kind = kind;
  t.since = state.turn;
  delete t.brokenBy;
  if (kind === 'vassal') t.vassal = target;
  else {
    delete t.vassal;
    delete t.regencyPledge;
  }
  const towardActor = Math.max(0, Math.min(150, acceptedReaction));
  const towardTarget = Math.max(0, Math.min(kind === 'vassal' ? 95 : 150, acceptedReaction));
  t.reactionA = t.a === actor ? towardTarget : towardActor;
  t.reactionB = t.a === actor ? towardActor : towardTarget;
  state.warDeclarations = state.warDeclarations?.filter(
    (w) =>
      !((w.actor === actor && w.target === target) || (w.actor === target && w.target === actor)),
  );
  return t;
}
export function applyDiplomacy(
  state: Campaign,
  _s: Scenario,
  actor: string,
  cmd: Proposal,
  won: boolean,
) {
  const t = ensureTreaty(state, actor, cmd.target);
  t.lastProposalTurn = state.turn;
  if (won) {
    const acceptedReaction = diplomacyTerms(state, _s, actor, cmd).reaction;
    const lieutenantSalary =
      cmd.offerTribute === undefined
        ? undefined
        : cmd.offerTribute +
          (state.tributes?.find((t) => t.payer === actor && t.recipient === cmd.target)?.amount ??
            0);
    applyDiplomaticAgreement(state, actor, cmd.target, cmd.kind, acceptedReaction);
    const a = state.realms.find((r) => r.id === actor)!,
      b = state.realms.find((r) => r.id === cmd.target)!;
    const transfer = (cmd.offerGold ?? 0) - (cmd.demandGold ?? 0);
    a.treasury = goldBars(a.treasury - transfer);
    b.treasury = goldBars(b.treasury + transfer);
    for (const [id, owner] of [
      [cmd.offerProvince, cmd.target],
      [cmd.demandProvince, actor],
    ])
      if (id) state.provinces.find((p) => p.id === id)!.owner = owner!;
    for (const [id, owner] of [
      [cmd.offerHolding, cmd.target],
      [cmd.demandHolding, actor],
    ])
      if (id) state.holdings.find((h) => h.id === id)!.realmId = owner!;
    state.tributes ??= [];
    for (const [payer, recipient, amount] of [
      [actor, cmd.target, cmd.offerTribute],
      [cmd.target, actor, cmd.demandTribute],
    ] as const) {
      if (amount === undefined) continue;
      state.tributes = state.tributes.filter(
        (t) => !(t.payer === payer && t.recipient === recipient),
      );
      if (amount)
        state.tributes.push({ id: `tribute-${state.nextId++}`, payer, recipient, amount });
    }
    if (cmd.kind === 'vassal') assimilateNonLanded(state, _s, actor, cmd.target, lieutenantSalary);
  }
  state.log.push({
    code: won ? 'treaty.accepted' : 'treaty.rejected',
    turn: state.turn,
    realmId: actor,
    data: { target: cmd.target, kind: cmd.kind },
  });
}
export function breakAgreement(state: StoredCampaign, actor: string, target: string) {
  const t = ensureTreaty(state, actor, target);
  t.kind = 'peace';
  delete t.vassal;
  delete t.regencyPledge;
  t.brokenBy = actor;
  if (t.a === target) {
    t.grievanceA = true;
    t.grievanceB = false;
  } else {
    t.grievanceB = true;
    t.grievanceA = false;
  }
  if (t.a === target) t.reactionA = Math.max(0, diplomaticReaction(state, target, actor) - 25);
  else t.reactionB = Math.max(0, diplomaticReaction(state, target, actor) - 25);
  if (state.tributes)
    for (let i = state.tributes.length - 1; i >= 0; i--) {
      const t = state.tributes[i]!;
      if (
        (t.payer === actor && t.recipient === target) ||
        (t.payer === target && t.recipient === actor)
      )
        state.tributes.splice(i, 1);
    }
  state.log.push({ code: 'treaty.broken', turn: state.turn, realmId: actor, data: { target } });
}
export function seasonalDiplomacy(state: StoredCampaign, scenario?: Scenario) {
  const excluded = new Set([15, 17, 19, 23, 24, 26, 29]);
  const realms = scenario?.realms
    .filter((r) => {
      const i = Number(r.original?.index);
      return Number.isInteger(i) && i >= 1 && i < 35;
    })
    .sort((a, b) => Number(a.original?.index) - Number(b.original?.index));
  // Iterate native directed cells. Existing treaty consequences run even with random events off.
  const pairs = realms?.length
    ? realms.flatMap((a) => realms.filter((b) => a.id !== b.id).map((b) => [a.id, b.id] as const))
    : state.treaties.flatMap(
        (t) =>
          [
            [t.a, t.b],
            [t.b, t.a],
          ] as const,
      );
  for (const [from, toward] of pairs) {
    const t = ensureTreaty(state, from, toward);
    let value = diplomaticReaction(state, from, toward);
    const status = (from === t.a ? t.originalStatusA : t.originalStatusB) ?? 0;
    const grievance =
      (from === t.a ? t.grievanceA : t.grievanceB) ??
      Boolean(status & 0x80 || (t.brokenBy === toward && from !== t.brokenBy));
    const index = (id: string) =>
      Number(scenario?.realms.find((r) => r.id === id)?.original?.index);
    if (state.eventOptions.diplomaticEvents) {
      if (grievance) value -= randomInt(state, 1, 5);
      else if (
        !excluded.has(index(from)) &&
        !excluded.has(index(toward)) &&
        randomInt(state, 0, 49) === 0
      )
        value += randomInt(state, 1, 5);
    }
    const oldKind = t.kind;
    const vassalSide = t.kind === 'vassal' && t.vassal === from;
    if (vassalSide) {
      const tribute =
        state.tributes?.find((x) => x.payer === toward && x.recipient === from)?.amount ?? 0;
      if (tribute && value >= 40 && value < 65) {
        // Only the bounded reaction is projected; exact campaign GB never becomes a Number.
        if (typeof tribute === 'bigint') {
          const bonus = tribute * 3n / 120n;
          value = 65 + Number(bonus > 190n ? 190n : bonus);
        } else value = 65 + tribute * 3;
      }
    }
    if ((t.kind === 'alliance' || (t.kind === 'vassal' && !vassalSide)) && value < 45) {
      t.kind = 'pact';
      delete t.vassal;
      delete t.regencyPledge;
    } else if ((t.kind === 'pact' && value < 35) || (vassalSide && value < 40)) {
      if (t.kind === 'vassal' && state.tributes)
        for (let i = state.tributes.length - 1; i >= 0; i--) {
          const x = state.tributes[i]!;
          if ((x.payer === from && x.recipient === toward) || (x.payer === toward && x.recipient === from)) state.tributes.splice(i, 1);
        }
      t.kind = 'peace';
      delete t.vassal;
      delete t.regencyPledge;
    }
    if (from === t.a) t.reactionA = Math.max(0, Math.min(255, value));
    else t.reactionB = Math.max(0, Math.min(255, value));
    if (oldKind !== t.kind && toward === state.playerRealm)
      state.log.push({
        code: 'event.diplomacy',
        turn: state.turn,
        realmId: toward,
        data: { target: from, kind: t.kind },
      });
  }
}
/** SetHelped reconstruction: forgive a grievance, otherwise improve both directed reactions. */
export function diplomaticHelp(state: StoredCampaign, target: string, actor: string) {
  const t = ensureTreaty(state, target, actor),
    side = t.a === target;
  const grieved =
    (side ? t.grievanceA : t.grievanceB) ??
    Boolean(((side ? t.originalStatusA : t.originalStatusB) ?? 0) & 0x80 || t.brokenBy === actor);
  if (grieved) {
    if (side) t.grievanceA = false;
    else t.grievanceB = false;
    return;
  }
  const a = Math.min(150, diplomaticReaction(state, t.a, t.b) + randomInt(state, 1, 5));
  const b = Math.min(150, diplomaticReaction(state, t.b, t.a) + randomInt(state, 1, 5));
  t.reactionA = a;
  t.reactionB = b;
}
/** Historical WarDeclared: explicit directional declarations and NPC full-alliance support. */
export function declarePCWar(state: StoredCampaign, s: Scenario, actor: string, target: string) {
  const full = (a: string, b: string) =>
    ['alliance', 'vassal'].includes(
      relation<StoredCampaign['treaties'][number]>(state, a, b)?.kind ?? '',
    );
  const eligible = state.realms.filter(
    (r) =>
      !r.eliminated &&
      r.controller === 'ai' &&
      s.realms.some((d) => d.id === r.id && d.domainType === 'territorial'),
  );
  const modern = state.domainRules?.id === 'birthright-1.5';
  const partners = (host: string, opponent: string) =>
    eligible
      .filter(({ id }) => id !== host && id !== opponent && full(id, host) && !full(id, opponent))
      .map(({ id }) => id);
  const aiTarget = state.realms.find((r) => r.id === target)?.controller === 'ai';
  const attackers = partners(actor, target);
  const defenders = aiTarget || modern ? partners(target, actor) : [];
  // Read all guarantees before declarations change treaties. In 1.5 a direct
  // ally answers an intervening enemy too, but these replies call no new allies.
  const replies: [string, string][] = [];
  if (modern) {
    for (const from of attackers)
      for (const ally of partners(target, from)) replies.push([ally, from]);
    for (const from of defenders)
      for (const ally of partners(actor, from)) replies.push([ally, from]);
  }
  const declare = (from: string, to: string) => {
    state.warDeclarations ??= [];
    if (state.warDeclarations.some((w) => w.actor === from && w.target === to)) return;
    const reverse = state.warDeclarations.some((w) => w.actor === to && w.target === from);
    const t = ensureTreaty(state, from, to);
    if (!reverse) {
      const fromReaction = diplomaticReaction(state, from, to),
        toReaction = diplomaticReaction(state, to, from);
      const paid = state.tributes?.find((t) => t.payer === to && t.recipient === from)?.amount ?? 0;
      const sent = state.tributes?.find((t) => t.payer === from && t.recipient === to)?.amount ?? 0;
      const reactionCost = (value: number | bigint) =>
        typeof value === 'bigint' ? Number(value > 6120n ? 6120n : value) / 24 : value * 5;
      const a = Math.max(0, fromReaction - reactionCost(paid)),
        b = Math.max(0, toReaction - randomInt(state, 5, 14) - reactionCost(sent));
      t.reactionA = t.a === from ? a : b;
      t.reactionB = t.a === from ? b : a;
    }
    t.kind = 'war';
    delete t.vassal;
    delete t.regencyPledge;
    t.since = state.turn;
    state.tributes = state.tributes?.filter(
      (t) =>
        !((t.payer === from && t.recipient === to) || (t.payer === to && t.recipient === from)),
    ) as typeof state.tributes;
    state.warDeclarations.push({ actor: from, target: to, turn: state.turn });
    state.log.push({
      code: 'treaty.accepted',
      turn: state.turn,
      realmId: from,
      data: { target: to, kind: 'war' },
    });
  };
  declare(actor, target);
  for (const from of attackers) declare(from, target);
  if (aiTarget) declare(target, actor);
  for (const from of defenders) declare(from, actor);
  for (const [from, to] of replies) declare(from, to);
}
export function empirePoints(state: StoredCampaign, s: Scenario, realm: string) {
  const relations = relationsFor<StoredCampaign['treaties'][number]>(state.treaties, realm);
  return state.provinces.reduce((n, p) => {
    if (p.owner === realm)
      return (
        n +
        3 +
        (s.victory.excludedBonusRealms?.includes(realm)
          ? 0
          : (s.victory.conquestPoints?.[p.id] ?? 0))
      );
    const t = relations.get(p.owner);
    return (
      n +
      (t?.kind === 'vassal' && t.vassal === p.owner
        ? 3
        : t?.kind === 'alliance' || t?.kind === 'vassal'
          ? 2
          : t?.kind === 'pact'
            ? 1
            : 0)
    );
  }, 0);
}

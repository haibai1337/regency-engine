import { actionOrdinal15, type CourtProjection15 } from './court-actions-state15';
import { sameData } from './immutable-data';
import type { Birthright15Campaign, CourtActionsState15 } from './schema';

type CourtEvent = CourtActionsState15['events'][number];

/** Evidence consulted directly by the Adventure and personal spell validators.
 * These events predate the new opening. They must never be reduced a second time. */
export function compactCourtEvidence15(state: Birthright15Campaign): CourtEvent[] {
  const court = state.courtActions15;
  if (!court) return [];
  const visits = new Set<string>();
  const initialized = new Set<string>();
  const run = state.adventureRun15;
  if (run) {
    const sessions = run.receipts.map((r) => r.session);
    if (run.pending) sessions.push(run.pending);
    for (const session of sessions) {
      visits.add(session.orderId);
      if (session.initialization) initialized.add(session.orderId);
    }
  }
  const tomes = new Set(court.state.strategicItems?.learnedSpells.map((s) => s.instanceId));
  if (!visits.size && !tomes.size) return [];
  const evidence = new Map<string, CourtEvent>();
  for (const journal of [court.checkpoint?.evidence ?? [], court.events]) {
    for (const e of journal) {
      const r = e.request;
      if (
        (r.kind === 'commit' && initialized.has(r.orderId)) ||
        (r.kind === 'adventure-checkpoint' && visits.has(r.orderId)) ||
        (r.kind === 'resolve' && visits.has(r.orderId)) ||
        (r.kind === 'strategic-item' && r.operation.kind === 'use' && tomes.has(r.instanceId))
      ) {
        const old = evidence.get(e.id);
        if (old && !sameData(old, e)) throw Error('Conflicting Court evidence for the same event');
        evidence.set(e.id, e);
      }
    }
  }
  return [...evidence.values()];
}

/** courtQuote15 uses the last matching entry, including when a court has not
 * changed for many seasons. Keep that baseline and all subsequent changes. */
function levelsSince<T>(rows: T[], start: number, when: (row: T) => number) {
  let baseline = -1;
  for (let i = 0; i < rows.length; i++) if (when(rows[i]!) < start) baseline = i;
  return rows.filter((row, i) => i === baseline || when(row) >= start);
}

/** Called on a validated Council handoff, before recording the new replay opening.
 * Preserve the last season for the Council, plus commitments with a longer lifetime.
 * The returned projection shares untouched values with its input. */
export function compactCourtProjection15(state: Birthright15Campaign): CourtProjection15 {
  const p = state.courtActions15?.state;
  if (!p) throw Error('Court projection is not initialized');
  const previous = state.turn - 1;
  const last = p.maintenance?.boundaries.at(-1);
  if (
    previous < 1 || state.seasonFlow?.phase !== 'council' || !p.awaitingMaintenance ||
    p.seasonIndex !== state.turn || last?.season !== previous || last.stage !== 'closed' ||
    state.adventureRun15?.pending || state.adventureHealth15?.pending ||
    p.military?.tactical?.pending || state.regency15?.state.boundary
  ) return p;

  const expired = new Set(
    p.maintenance!.boundaries.filter((m) => m.stage === 'closed' && m.season < previous)
      .map((m) => m.season),
  );
  const ordinal = actionOrdinal15(previous, 1);
  const next: CourtProjection15 = {
    ...p,
    maintenance: { boundaries: p.maintenance!.boundaries.filter((m) => !expired.has(m.season)) },
    endedSlots: p.endedSlots.filter((slot) => slot.seasonIndex >= previous),
    nominations: p.nominations.filter((n) => n.seasonIndex >= previous),
    courts: p.courts.map((c) => ({
      ...c,
      actionLevels: levelsSince(c.actionLevels, ordinal, (x) => x.ordinal),
      upkeepLevels: levelsSince(c.upkeepLevels, previous, (x) => x.seasonIndex),
    })),
    palaces: p.palaces.map((a) => ({
      ...a,
      builds: a.builds.filter((b) => !b.completed || b.builtSeason >= previous),
    })),
  };
  // A collection is a separate handoff until its own Maintenance closes. Use
  // the *due* season, including next-season seizure, pillage and prepaid support.
  const politics = p.politics;
  if (politics) next.politics = {
    ...politics,
    collections: politics.collections.filter((c) => !expired.has(c.season)),
    claims: politics.claims.filter((c) => !expired.has(c.season)),
    explicitLoyalty: politics.explicitLoyalty.filter((l) => !expired.has(l.season)),
    consequences: politics.consequences.filter((c) => c.hostilitySeason >= previous),
    fortFunding: politics.fortFunding.filter((f) => f.season >= previous),
    occupationFunding: politics.occupationFunding.filter((f) => f.season >= previous),
    revokedFunding: politics.revokedFunding.filter((f) => f.season >= previous),
    preparations: politics.preparations.filter((x) => !x.interrupted || x.since >= ordinal),
    military: politics.military.filter((x) => x.active || x.lastDestruction >= ordinal),
    contested: politics.contested.filter((x) => (!x.destroyed && !x.restored) || x.since >= ordinal),
  };
  if (p.commerce) next.commerce = {
    ...p.commerce,
    collections: p.commerce.collections.filter((c) => !expired.has(c.seasonIndex)),
  };
  if (p.campaignEvents) next.campaignEvents = {
    ...p.campaignEvents,
    boundaries: p.campaignEvents.boundaries.filter((b) => b.season >= previous),
  };
  // Hires, appointments, deaths, awards and sightings affect continuing
  // authority, XP or future RNG. Only the seasonal candidate lists expire.
  if (p.characterProgress) next.characterProgress = {
    ...p.characterProgress,
    rosters: p.characterProgress.rosters.filter((r) => r.season >= previous),
  };
  const m = p.military;
  if (m) {
    const tactical = new Set(m.tactical?.receipts.map((r) => r.engagementId));
    // intelligenceUnit15 also exposes the most recent support season.
    const latest = new Map<string, number>();
    for (const f of m.funding)
      latest.set(f.unitId, Math.max(f.season, latest.get(f.unitId) ?? 0));
    next.military = {
      ...m,
      reports: m.reports.filter((r) => r.season >= previous),
      funding: m.funding.filter((f) => f.season >= previous || f.season === latest.get(f.unitId)),
    };
    if (m.engagements) next.military.engagements = m.engagements.filter(
      (e) => e.status === 'pending' || e.season >= previous || tactical.has(e.id),
    );
    if (m.pillages) next.military.pillages = m.pillages.filter(
      (x) => x.status === 'staged' || x.status === 'collected' || x.collectionSeason >= previous,
    );
  }

  const linked = new Set<string>();
  for (const e of state.effects) if (e.cast15) linked.add(e.cast15.castId);
  for (const r of state.tradeRoutes)
    if (r.contract15 && r.status !== 'terminated' && r.status !== 'destroyed')
      linked.add(r.contract15.orderId);
  for (const r of p.commerce?.transport ?? []) if (r.orderId && !r.released) linked.add(r.orderId);
  for (const a of next.palaces) for (const build of a.builds) linked.add(build.orderId);
  for (const a of p.incorporations ?? []) linked.add(a.orderId);
  for (const h of p.characterProgress?.hires ?? []) linked.add(h.orderId);
  for (const t of next.politics?.taxes ?? []) linked.add(t.orderId);
  for (const c of next.politics?.claims ?? []) linked.add(c.orderId);
  for (const c of next.politics?.contested ?? []) linked.add(c.orderId);
  for (const x of next.politics?.military ?? []) linked.add(x.id);
  for (const e of next.military?.engagements ?? [])
    if (e.origin === 'transport' || e.origin === 'summon') linked.add(e.reference);
  const unsettled = state.regency15?.state.reservations.filter(
    (r) => r.status === 'reserved' || r.status === 'committed',
  );
  next.orders = p.orders.filter((o) =>
    o.quote.seasonIndex >= previous || o.status === 'reserved' || o.status === 'committed' ||
    o.order.kind === 'adventure-entrance' || linked.has(o.id) ||
    // assetPaymentRealms15 traces unit payroll across accepted transfers, even after a split.
    (o.order.kind === 'diplomacy' && o.status === 'completed' && o.results[0]?.success &&
      o.quote.diplomatic?.assets?.some((asset) =>
        asset.armies?.length || o.quote.seasonIndex + 12 > state.turn)) ||
    unsettled?.some((r) => r.id.startsWith(`inc5-${o.id}-`)),
  );
  return next;
}

import {
  diplomaticReaction,
  empireScore15,
  isBirthright15Campaign,
  playerControls,
  relation as treatyBetween,
  rulingRegent,
  type StoredCampaign,
  type Scenario,
  type Birthright15Campaign,
} from '../../../packages/core';
import { validateAdventureAdmission } from '../../../packages/core/adventure-admission';
import type { RecoveredCouncil } from '../../../packages/import-tools/council';
import authored from '../../../packages/import-tools/council-briefings-hd.json';
import { assetFileUrl, type OriginalAssets } from './original-assets';
import { diplomacyRelationClass15 } from './diplomacy-ui15';

export type AdvisorVariant = 'human' | 'elf' | 'dwarf';
export type ReportId =
  | 'advisor-chamberlain'
  | 'advisor-general'
  | 'advisor-wizard'
  | 'advisor-spymaster'
  | 'realm-strength'
  | 'war-report'
  | 'adventure-news'
  | 'alliance-report'
  | 'loyalty'
  | 'troop-report'
  | 'investiture';
export const reportIds: ReportId[] = [
  'advisor-chamberlain',
  'advisor-general',
  'advisor-wizard',
  'advisor-spymaster',
  'realm-strength',
  'war-report',
  'adventure-news',
  'alliance-report',
  'loyalty',
  'troop-report',
  'investiture',
];
type Realm = Scenario['realms'][number];
type OpeningText = { slot: string; source: string; paragraphs: string[] };
const openings: Record<string, Partial<Record<ReportId, OpeningText>>> = authored.briefings;
const addressees: Record<string, string> = authored.addressees;

/** The selected court can belong to a commanded vassal. Its template ruler stays fixed. */
export function councilRealm(sc: Scenario, playerRealm: string, court?: number | string) {
  return sc.realms.find((r) =>
    typeof court === 'number' ? r.original?.index === court : r.id === (court ?? playerRealm),
  );
}

/** A mapped CD slot always wins, even if its file is missing from the installed pack. */
export function advisorBriefing(realm: Realm | undefined, data: RecoveredCouncil | undefined, id: ReportId) {
  const index = reportIds.indexOf(id);
  const native = realm?.original?.index;
  if (!data || !realm || index < 0 || index >= 4) return;
  const file = typeof native === 'number' ? data.briefings[native]?.[index] : undefined;
  if (file != null) return { kind: 'original' as const, file };
  const text = openings[realm.id]?.[id];
  if (text && addressees[realm.id] === realm.regent.id)
    return { kind: 'hd' as const, text, addressee: realm.regent };
}

export type ReportRow = { label: string; value: string; bars?: { value: number; color: string }[] };
export type ReportSection = { title: string; rows: ReportRow[]; empty?: string };
export type ReportContent = {
  title: string;
  identity: string;
  summary: string;
  source: string;
  sections: ReportSection[];
  unavailable?: string;
  paragraphs?: string[];
  discoveries?: { name: string; realm: string; text: string }[];
  matrix?: {
    id: string;
    name: string;
    eliminated: boolean;
    cells: ({
      value: number;
      kind: ReturnType<typeof diplomacyRelationClass15>;
      liege: boolean;
    } | null)[];
  }[];
};
export function variantForFaction(index: number | undefined): AdvisorVariant {
  return [5, 17, 24].includes(index ?? -1)
    ? 'dwarf'
    : [26, 28, 33].includes(index ?? -1)
      ? 'elf'
      : 'human';
}
/** Interpret only evidenced presentation controls. Text is always rendered by React, never HTML. */
export function sierraText(text: string) {
  return text
    .replace(/\^[WwFfCc]\d+/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}
export function formatSierra(template: string, args: (string | number)[]): string | null {
  let at = 0,
    valid = true;
  const text = template.replace(/%%|%[sd]/g, (token) => {
    if (token === '%%') return '%';
    const value = args[at++];
    if (value === undefined || (token === '%d' && typeof value !== 'number')) {
      valid = false;
      return '';
    }
    return String(value);
  });
  return valid && at === args.length && !/%[a-z]/i.test(text) ? sierraText(text) : null;
}
let pending: Promise<RecoveredCouncil> | undefined;
export function loadCouncilRecovery(pack: OriginalAssets) {
  pending ??= (async () => {
    const url = assetFileUrl(pack.assets['TEXT/COUNCIL-REPORTS']?.file);
    if (!url)
      throw Error(import.meta.env.MODE === 'engine' ? 'Original Council text is missing.' :
        'Original Council text has not been imported. Run npm run assets:import.');
    const response = await fetch(url);
    if (!response.ok) throw Error('Original Council text could not be loaded.');
    const data = (await response.json()) as RecoveredCouncil;
    if (
      data.version !== 1 ||
      !data.briefings ||
      !Array.isArray(data.texts) ||
      data.texts.length > 256 ||
      !Array.isArray(data.strings) ||
      data.strings.length > 512 ||
      !data.sounds ||
      data.texts.some((t) => typeof t.text !== 'string' || t.text.length > 16384)
    )
      throw Error('Invalid original Council text pack.');
    return data;
  })().catch((e: unknown) => {
    pending = undefined;
    throw e;
  });
  return pending;
}
export function councilRecording(
  pack: OriginalAssets,
  data: RecoveredCouncil,
  variant: AdvisorVariant,
  button: number,
) {
  const id = data.sounds[variant][button];
  if (id === undefined) return undefined;
  // Resource-first lookup follows the original provider. Never guess a basename-only URL.
  return ['WAVE', 'WAVE30'].map((group) => `${group}/${id}.WAV`).find((key) => !!pack.assets[key]);
}

function adventureNews(state: Birthright15Campaign, data: RecoveredCouncil) {
  const court = state.courtActions15?.state;
  const ledger = court?.adventures;
  if (!ledger || court.adventuresDisabled) return;
  // Only current availability grants a report. The journal orders discoveries, newest first.
  const order = new Map(ledger.boundaries.map(({ siteId }, i) => [siteId, i]));
  return validateAdventureAdmission(ledger.catalog).sites
    .filter(site => ledger.available[site.index] === 1)
    .sort((a, b) => (order.get(b.id) ?? -1) - (order.get(a.id) ?? -1))
    .map(site => {
      const file = `TEXT/${site.scene.toUpperCase()}.ADV`;
      const text = sierraText(data.texts.find(t => t.id === file)?.text ?? '');
      return { name: site.name, realm: site.realmName, text };
    });
}

const titles = [
  'Chamberlain',
  'General',
  'Wizard',
  'Spymaster',
  'Realm Strength',
  'War Report',
  'Adventure News',
  'Alliance Report',
  'Loyalty',
  'Troop Report',
  'Investiture',
];
export function recoveredCouncilReport(
  id: ReportId,
  state: StoredCampaign,
  sc: Scenario,
  data: RecoveredCouncil | undefined,
  court?: number | string,
): ReportContent {
  const index = reportIds.indexOf(id),
    title = titles[index]!;
  const name = (r: string) => sc.realms.find((x) => x.id === r)?.name ?? r;
  const strings = new Map(data?.strings.map((s) => [s.id, s.text]));
  const original = (n: number) => sierraText(strings.get(n) ?? '');
  const season = original(3750 + ((state.turn - 1) % 4));
  const result: ReportContent = {
    title,
    identity: `${name(state.playerRealm)} · Domain Turn ${state.turn}`,
    summary: '',
    source: 'Source-supported report presentation · current Council snapshot',
    sections: [],
  };
  if (!data)
    return {
      ...result,
      source: 'Original text unavailable',
      unavailable:
        'Original Council text is loading or unavailable. Reimport original assets if this persists.',
    };
  const part = (title: string, rows: ReportRow[], empty?: string): ReportSection => ({
    title,
    rows,
    empty,
  });
  if (index < 4) {
    const realm = councilRealm(sc, state.playerRealm, court);
    const briefing = advisorBriefing(realm, data, id);
    const realmId = realm?.id ?? state.playerRealm;
    result.identity = `${name(realmId)} · Domain Turn ${state.turn}`;
    result.summary = original(3213 + index);
    if (briefing?.kind === 'original') {
      const originalText = data.texts.find((t) => t.id === briefing.file);
      result.source = `Original Sierra realm briefing · ${briefing.file}`;
      result.paragraphs = originalText
        ? sierraText(originalText.text).split(/\n+/).map((p) => p.trim()).filter(Boolean)
        : [];
      if (!result.paragraphs.length)
        result.unavailable = 'The mapped original briefing is missing or empty. Check the installed Council text.';
      else if (state.turn > 1)
        result.sections.push(
          part(
            'Realm reference',
            [],
            'The original realm briefing is static. Seasonal developments below use retained campaign outcomes.',
          ),
        );
    } else if (briefing?.kind === 'hd') {
      const ruler = rulingRegent(sc, realmId, state);
      const archived = state.turn > 1 || state.seasonFlow?.phase !== 'council' ||
        ruler?.id !== briefing.addressee.id || ruler.name !== briefing.addressee.name;
      result.source = `${briefing.text.source} · ${archived ? 'Archived' : 'Opening'} counsel for ${briefing.addressee.name}`;
      result.paragraphs = [...briefing.text.paragraphs];
    } else {
      result.source = 'No original realm briefing is mapped to this faction';
      result.paragraphs = [];
      result.unavailable =
        'The original game supplies no advisor text for this realm. No other realm’s dialogue has been substituted.';
    }
    if (isBirthright15Campaign(state) && playerControls(state, sc, realmId)) {
      if (id === 'advisor-wizard') result.discoveries = adventureNews(state, data);
      const developments = advisorDevelopments(state, sc, data, index, realmId);
      if (developments.length)
        result.sections.push(part('Seasonal developments · recovered event wording', developments));
    }
    return result;
  }
  if (state.turn === 1 && ['realm-strength', 'troop-report', 'loyalty'].includes(id))
    return {
      ...result,
      source: 'CD help: detailed reports begin on Domain Turn 2',
      unavailable: 'This detailed report becomes available on Domain Turn 2.',
    };
  if (!isBirthright15Campaign(state))
    return {
      ...result,
      unavailable: 'This recovered report requires the Birthright 1.5 campaign records.',
    };
  if (season) result.identity += ` · ${season} ${551 + Math.floor((state.turn - 1) / 4)} MR`;
  if (id === 'adventure-news') {
    const discoveries = adventureNews(state, data);
    result.source = 'Wizard · Adventure News';
    if (!state.courtActions15)
      result.unavailable = 'The Wizard can report discoveries after the opening Council.';
    else if (!discoveries)
      result.unavailable = 'Adventures are off. Turn on Adventures in Options to receive reports.';
    else if (!discoveries.length)
      result.unavailable = 'No adventure sites have been discovered yet.';
    else {
      result.discoveries = discoveries;
      result.summary = 'Choose Adventure on the map to assemble a party.';
      result.source = 'Wizard · Original Sierra reports';
      if (discoveries.length > 1) result.source += ` · ${discoveries.length} sites, newest first`;
    }
    return result;
  }
  // The printed REPORT2 axes omit Anuire and predate the HD realms. Keep the
  // historical comparison list for the unrelated score, troop and war reports.
  const alliances = id === 'loyalty' || id === 'alliance-report';
  const landed = alliances
    ? sc.realms.filter((r) => r.domainType === 'territorial')
    : sc.realms.filter(
        (r) =>
          typeof r.original?.index === 'number' &&
          r.original.index > 0 &&
          r.original.index < 35 &&
          ![3, 22, 23].includes(r.original.index),
      );
  const alive = landed.filter((r) => !state.realms.find((s) => s.id === r.id)?.eliminated);
  // HD unrestricted selection can make Anuire (excluded from the retail comparison list)
  // the player. The original own-realm row remains meaningful in that campaign too.
  const own = sc.realms.find((r) => r.id === state.playerRealm);
  const reportRealms = own && !alive.includes(own) ? [own, ...alive] : alive;
  const relation = (a: string, b: string) => treatyBetween(state, a, b);
  const status = (a: string, b: string) => {
    const t = relation(a, b);
    return t?.kind === 'vassal'
      ? t.vassal === b
        ? original(3748)
        : original(3749)
      : t?.kind === 'alliance'
        ? original(3747)
        : t?.kind === 'pact'
          ? original(3745)
          : t?.kind === 'war'
            ? 'War'
            : original(3744);
  };
  if (id === 'realm-strength') {
    result.summary = original(3235);
    const scores = reportRealms.map((r) => ({ r, score: empireScore15(state, sc, r.id) }));
    const self = scores.find((r) => r.r.id === state.playerRealm);
    const ordered = [
      ...(self ? [self] : []),
      ...scores
        .filter((r) => r !== self)
        .sort((a, b) => b.score.total - a.score.total)
        .slice(0, 10),
    ];
    result.sections = [
      part(
        'Score · progress to the Iron Throne',
        ordered.map(({ r, score }) => ({
          label: r.name,
          value: String(score.total),
          bars: [
            { value: score.sovereign, color: '#33477c' },
            { value: score.vassals, color: '#744273' },
            { value: score.fullAlliances, color: '#3e6dad' },
            { value: score.permissiveAlliances, color: '#57753d' },
            { value: score.conquest + (score.relics ?? 0), color: '#815a32' },
          ],
        })),
      ),
      part(
        'Holdings',
        ordered.map(({ r }) => ({
          label: r.name,
          value: String(state.holdings.filter((h) => h.realmId === r.id && !h.destroyed).length),
        })),
      ),
    ];
    result.source += ' · approved campaign score; stable ties retained';
  } else if (id === 'troop-report') {
    result.summary = original(3241);
    const counts = reportRealms.map((r) => ({
      r,
      n: state.armies.filter((a) => a.realmId === r.id).reduce((n, a) => n + a.units.length, 0),
    }));
    const self = counts.find((r) => r.r.id === state.playerRealm);
    const ordered = [
      ...(self ? [self] : []),
      ...counts
        .filter((r) => r !== self && r.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 10),
    ];
    result.sections = [
      part(
        original(3242),
        ordered.map(({ r, n }) => ({
          label: r.name,
          value: String(n),
          bars: [{ value: n, color: '#963c30' }],
        })),
      ),
    ];
    result.source += isBirthright15Campaign(state)
      ? ' · identified troops only. Separate enemy armies may still be hidden.'
      : ' · original public aggregate counts; no foreign readiness or locations';
  } else if (id === 'war-report') {
    result.summary = original(3757);
    const priority = (r: string) =>
      r === state.playerRealm
        ? 0
        : ['alliance', 'pact', 'vassal'].includes(relation(state.playerRealm, r)?.kind ?? '')
          ? 1
          : 2;
    const wars = state.treaties
      .filter(
        (t) =>
          t.kind === 'war' &&
          reportRealms.some((r) => r.id === t.a) &&
          reportRealms.some((r) => r.id === t.b),
      )
      .map((t) => (priority(t.a) <= priority(t.b) ? [t.a, t.b] : [t.b, t.a]))
      .sort((a, b) => priority(a[0]!) - priority(b[0]!));
    result.sections = [
      part(
        original(3756),
        wars.map(([a, b]) => ({ label: name(a!), value: `${original(3758)} ${name(b!)}` })),
        original(3759),
      ),
    ];
  } else if (id === 'alliance-report') {
    result.summary = original(3762);
    const rows = reportRealms.map((r) => ({
      r,
      allies: reportRealms.filter(
        (other) =>
          other !== r &&
          ['alliance', 'pact', 'vassal'].includes(relation(r.id, other.id)?.kind ?? ''),
      ),
    }));
    rows.sort(
      (a, b) =>
        Number(b.r.id === state.playerRealm) - Number(a.r.id === state.playerRealm) ||
        b.allies.length - a.allies.length,
    );
    result.sections = rows
      .filter((r) => r.allies.length || r.r.id === state.playerRealm)
      .map(({ r, allies }) =>
        part(
          r.name,
          allies
            .sort((a, b) => {
              const rank = (id: string) =>
                relation(r.id, id)?.kind === 'vassal'
                  ? 0
                  : relation(r.id, id)?.kind === 'alliance'
                    ? 1
                    : 2;
              return rank(a.id) - rank(b.id);
            })
            .map((a) => ({ label: a.name, value: status(r.id, a.id) })),
          'No alliances recorded.',
        ),
      );
  } else if (id === 'loyalty') {
    const realms = landed.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    const active = new Set(alive);
    result.matrix = realms.map((r) => ({
      id: r.id,
      name: r.name,
      eliminated: !active.has(r),
      cells: realms.map((other) => {
        if (r === other || !active.has(r) || !active.has(other)) return null;
        // The row reacts to the column. Diplomacy takes the viewer first.
        const kind = diplomacyRelationClass15(state, other.id, r.id);
        return {
          value: diplomaticReaction(state, r.id, other.id),
          kind,
          liege: kind === 'vassal' && relation(r.id, other.id)?.vassal === other.id,
        };
      }),
    }));
  } else if (id === 'investiture') {
    result.summary = original(3764);
    const changes = new Map<string, number>();
    const cp = state.courtActions15?.state;
    for (const o of cp?.orders ?? []) {
      if (o.status !== 'completed' || o.quote.seasonIndex !== state.turn - 1 || !o.quote.title)
        continue;
      const successful = o.results.filter((r) => r.success).map((r) => r.provinceId);
      // Incorporations have their own complete retained province list below.
      if (o.order.kind !== 'investiture') continue;
      for (const _ of successful) {
        const old = o.quote.title.targetRealmId,
          owner = o.authorization.realmId;
        changes.set(old, (changes.get(old) ?? 0) - 1);
        changes.set(owner, (changes.get(owner) ?? 0) + 1);
      }
    }
    for (const o of cp?.incorporations ?? []) {
      if (o.season !== state.turn - 1) continue;
      changes.set(o.targetRealmId, (changes.get(o.targetRealmId) ?? 0) - o.provinceIds.length);
      changes.set(o.realmId, (changes.get(o.realmId) ?? 0) + o.provinceIds.length);
    }
    const changed = landed.filter((r) => changes.get(r.id));
    result.sections = [
      part(
        original(3765),
        changed
          .filter((r) => changes.get(r.id)! > 0)
          .sort((a, b) => changes.get(b.id)! - changes.get(a.id)!)
          .map((r) => ({ label: r.name, value: `+ ${changes.get(r.id)}` })),
      ),
      part(
        original(3766),
        changed
          .filter((r) => changes.get(r.id)! < 0)
          .sort((a, b) => changes.get(a.id)! - changes.get(b.id)!)
          .map((r) => ({ label: r.name, value: `− ${-changes.get(r.id)!}` })),
      ),
    ];
    if (!changed.length) result.paragraphs = [original(3768)];
    result.source =
      'Source-supported net province changes · retained title transfers from the previous season';
  }
  return result;
}

/** Presentation adapters over retained outcomes. Never infer success from present-day state. */
export function advisorDevelopments(
  state: Birthright15Campaign,
  sc: Scenario,
  data: RecoveredCouncil,
  advisor: number,
  realmId = state.playerRealm,
): ReportRow[] {
  const strings = new Map(data.strings.map((t) => [t.id, t.text]));
  const rows: ReportRow[] = [];
  const name = (id: string) => sc.realms.find((r) => r.id === id)?.name ?? id;
  const province = (id: string) => sc.provinces.find((p) => p.id === id)?.name ?? id;
  const add = (role: number, id: number, args: (string | number)[], label: string) => {
    if (role !== advisor) return;
    const line = formatSierra(strings.get(id) ?? '', args);
    if (line) rows.push({ label, value: line });
  };
  const cp = state.courtActions15?.state;
  const season = state.seasonFlow?.phase === 'actions' ? state.turn : state.turn - 1;
  for (const o of cp?.orders ?? []) {
    if (
      o.status !== 'completed' ||
      o.authorization.realmId !== realmId ||
      o.quote.seasonIndex !== season
    )
      continue;
    const label = `Turn ${o.quote.seasonIndex} · Round ${o.quote.round}`;
    if (o.order.kind === 'declare-war') add(1, 3001, [name(o.order.targetRealmId)], label);
    if (o.order.kind === 'build-road')
      add(0, 3088, [province(o.order.from), province(o.order.to)], label);
    if (o.order.kind === 'recruit-lieutenant') {
      const characterId = o.order.characterId;
      add(1, 3115, [sc.regents?.find((c) => c.id === characterId)?.name ?? characterId], label);
    }
    const extension = o.quote.extension;
    if (extension?.kind === 'ley' && o.execution?.kind === 'ley')
      add(2, 3102, [province(extension.path[0]!), province(extension.path.at(-1)!)], label);
    // The retail trade sentence explicitly says "overland"; never apply it to a sea contract.
    if (
      extension?.kind === 'trade' &&
      o.execution?.kind === 'trade' &&
      o.order.kind === 'trade-route' &&
      o.order.mode === 'land'
    )
      add(0, 3093, [province(extension.path[0]!), province(extension.path.at(-1)!)], label);
    if (o.order.kind === 'fortify' && o.quote.strategic?.kind === 'fortify' && o.execution)
      add(0, 3075, [String(o.quote.strategic.targetLevel), province(o.order.provinceId)], label);
    if (extension?.kind === 'cast' && o.execution?.kind === 'spell') {
      const effect = extension.effect;
      for (const pid of extension.targets) {
        if (effect === 'warding') add(2, 3163, [province(pid)], label);
        if (effect === 'dispel') add(2, 3176, [province(pid)], label);
        if (effect === 'legion' && o.execution.assetIds.length === 1)
          add(2, 3131, [province(pid)], label);
      }
      if (effect === 'summoning' && o.order.kind === 'cast-realm')
        add(
          2,
          3147,
          [
            String(
              extension.units15?.reduce((n, u) => n + u.count, 0) ?? o.execution.assetIds.length,
            ),
            province(o.order.provinceId),
          ],
          label,
        );
      if (effect === 'transport' && extension.transport15 && o.order.kind === 'cast-realm')
        add(
          2,
          3151,
          [province(o.order.provinceId), province(extension.transport15.destinationId)],
          label,
        );
      if (effect === 'bless-army' && o.order.kind === 'cast-realm')
        add(2, 3171, [String(extension.unitIds.length), province(o.order.provinceId)], label);
    }
    for (let i = 0; i < o.results.length; i++) {
      const r = o.results[i]!,
        t = o.quote.targets[i];
      if (!t) continue;
      if (o.order.kind === 'rule-province')
        add(
          0,
          r.success ? 3036 : 3044,
          [province(r.provinceId), ...(r.success ? [String(t.level + 1)] : [])],
          label,
        );
      if (o.order.kind === 'rule-holding' || o.order.kind === 'realm-rule')
        add(
          0,
          r.success ? 3040 : 3049,
          [
            t.holdingType ?? '',
            province(r.provinceId),
            ...(r.success ? [String(t.level + 1)] : []),
          ],
          label,
        );
      if (o.order.kind === 'investiture')
        add(0, r.success ? 3116 : 3117, r.success ? [province(r.provinceId)] : [], label);
    }
  }
  for (const report of cp?.military?.reports ?? []) {
    if (report.realmId !== realmId || report.season !== season) continue;
    const label = `Turn ${report.season}`;
    const recruited = report.entries.filter((e) => e.code === 'unit.recruited').length;
    if (recruited) add(1, 3118, [String(recruited)], label);
    for (const entry of report.entries)
      if (entry.code === 'province.self-occupied' && typeof entry.data.province === 'string')
        add(1, 3031, [province(entry.data.province)], label);
  }
  for (const mission of cp?.intelligence?.missions ?? []) {
    if (
      mission.realmId !== realmId ||
      mission.season !== season ||
      mission.kind !== 'spy'
    )
      continue;
    add(
      3,
      mission.success ? 3119 : 3120,
      mission.success ? [String(mission.units.length)] : [],
      `Turn ${mission.season} · ${province(mission.provinceId)}`,
    );
  }
  return rows;
}

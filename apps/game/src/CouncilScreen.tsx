import { validateAdventureAdmission } from '../../../packages/core/adventure-admission';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  domainPower,
  forecast,
  rulingRegent,
  formatGold,
  isBirthright15Campaign,
  type StoredCampaign,
  type Scenario,
} from '../../../packages/core';
import { loyaltyNames, season } from '../../../packages/ui/strings';
import type { OriginalAssets } from './original-assets';
import { CharacterPortrait } from './CharacterPortrait';
import { CouncilArtwork, usePaintedCourt } from './CouncilArtwork';
import { courtForFaction, type Introduction } from './council-art';
import { strategicMaterials } from './StrategicArt';
import { assetFileUrl, assetUrl } from './original-assets';
import { originalAudio } from './audio';
import {
  advisorBriefing,
  councilRealm,
  councilRecording,
  loadCouncilRecovery,
  recoveredCouncilReport,
  reportIds,
  variantForFaction,
  type ReportContent,
  type ReportId,
  type AdvisorVariant,
} from './council-reports';
import type { RecoveredCouncil } from '../../../packages/import-tools/council';

type ReportSection = {
  title: string;
  rows: { label: string; value: string }[];
  empty?: string;
};
type CouncilView = { kind: 'hub' } | { kind: 'report'; id: ReportId };
// Source-supported process cadence: never serialized into campaign history or RNG.
let introductionsFinished = false;

const advisorArtwork: Record<
  AdvisorVariant,
  {
    background: string;
    figures: [string, string, number, number][];
    torches?: [number, number][];
  }
> = {
  human: {
    background: 'UI/ADVISORS.PCX',
    figures: [
      ['UI/HCONSL01.FLC', 'Chamberlain', 73, 136],
      ['UI/HGENRL01.FLC', 'General', 197, 132],
      ['UI/HWIZRD01.FLC', 'Wizard', 329, 141],
      ['UI/HSPYMS01.FLC', 'Spymaster', 459, 123],
    ],
  },
  elf: {
    background: 'UI/ADVISELF.PCX',
    figures: [
      ['UI/ECONSL01.FLC', 'Chamberlain', 81, 131],
      ['UI/EGENRL01.FLC', 'General', 204, 101],
      ['UI/EWIZRD01.FLC', 'Wizard', 330, 142],
      ['UI/ESPYMS01.FLC', 'Spymaster', 439, 129],
    ],
    torches: [
      [34, 202],
      [545, 202],
    ],
  },
  dwarf: {
    background: 'UI/ADVISDWF.PCX',
    figures: [
      ['UI/DCONSL01.FLC', 'Chamberlain', 35, 186],
      ['UI/DGENRL01.FLC', 'General', 174, 142],
      ['UI/DWIZRD01.FLC', 'Wizard', 318, 152],
      ['UI/DSPYMS01.FLC', 'Spymaster', 464, 153],
    ],
  },
};

const advisors: { label: string; id: ReportId }[] = [
  { label: 'Chamberlain', id: 'advisor-chamberlain' },
  { label: 'General', id: 'advisor-general' },
  { label: 'Wizard', id: 'advisor-wizard' },
  { label: 'Spymaster', id: 'advisor-spymaster' },
];

const reports: { label: string; id: ReportId }[] = [
  { label: 'Realm Strength', id: 'realm-strength' },
  { label: 'War Report', id: 'war-report' },
  { label: 'Adventure News', id: 'adventure-news' },
  { label: 'Alliance Report', id: 'alliance-report' },
  { label: 'Loyalty', id: 'loyalty' },
  { label: 'Troop Report', id: 'troop-report' },
  { label: 'Investiture', id: 'investiture' },
];

function buttonPosition(index: number, width = 128): CSSProperties {
  return {
    left: `${((40 + (index % 4) * 144) / 640) * 100}%`,
    top: `${((20 + Math.floor(index / 4) * 36) / 480) * 100}%`,
    width: `${(width / 640) * 100}%`,
  };
}

function FrameAnimation({
  pack,
  id,
  label,
  x,
  y,
  torch = false,
  speaking = false,
  quiet = false,
}: {
  pack: OriginalAssets;
  id: string;
  label: string;
  x: number;
  y: number;
  torch?: boolean;
  speaking?: boolean;
  quiet?: boolean;
}) {
  const animation = pack.assets[id];
  const frames = animation?.frames;
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    setFrame(0);
    if (
      !frames ||
      frames.length < 2 ||
      quiet ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const timer = window.setInterval(
      () => setFrame((current) => (current + 1) % frames.length),
      torch ? Math.max(40, animation.frameMs ?? 100) : speaking ? 120 : 5000,
    );
    return () => window.clearInterval(timer);
  }, [animation?.frameMs, frames, torch, speaking, quiet]);

  if (!animation) return null;
  const src = frames?.length ? assetFileUrl(frames[frame] ?? frames[0]) : assetUrl(pack, id);
  if (!src) return null;

  const style: CSSProperties = {
    left: `${(x / 640) * 100}%`,
    top: `${((y + (speaking ? 5 : 0)) / 480) * 100}%`,
    width: `${((animation.width ?? 0) / 640) * 100}%`,
  };

  return (
    <img
      className={`original-council-figure ${torch ? 'torch' : ''}`}
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-advisor-role={torch ? undefined : label}
      data-frame={frame}
      data-speaking={speaking || undefined}
      style={style}
    />
  );
}

function realmName(scenario: Scenario, realmId: string) {
  return scenario.realms.find((realm) => realm.id === realmId)?.name ?? realmId;
}

function provinceName(scenario: Scenario, provinceId: string) {
  return scenario.provinces.find((province) => province.id === provinceId)?.name ?? provinceId;
}

function gold(value: number) {
  return `${Number(value.toFixed(1))} GB`;
}

function contentForReport(id: ReportId, state: StoredCampaign, scenario: Scenario): ReportContent {
  if (isBirthright15Campaign(state)) {
    const r = state.realms.find((r) => r.id === state.playerRealm)!;
    if (id === 'adventure-news') {
      const ledger = state.courtActions15?.state.adventures;
      const sites = ledger ? validateAdventureAdmission(ledger.catalog).sites.filter(site => ledger.available[site.index] === 1) : [];
      return {
        title: 'Adventure News',
        identity: realmName(scenario, r.id),
        summary: ledger ? 'Open Adventure on the map to assemble a party.' : 'Open Adventure on the map to enable discoveries or prepare the Ruidewash tutorial.',
        source: season(state.turn),
        sections: [{
          title: 'Discoveries',
          rows: sites.map(site => ({ label: site.name, value: site.realmName + ([5,13].includes(site.index) ? ' · Expedition' : ' · No open route') })),
          empty: ledger ? 'No discoveries this season.' : 'Discoveries are off.',
        }],
      };
    }
    const titles: Record<ReportId, string> = {
      'advisor-chamberlain': 'Chamberlain',
      'advisor-general': 'General',
      'advisor-wizard': 'Wizard',
      'advisor-spymaster': 'Spymaster',
      'realm-strength': 'Realm Strength',
      'war-report': 'War Report',
      'adventure-news': 'Adventure News',
      'alliance-report': 'Alliance Report',
      loyalty: 'Loyalty',
      'troop-report': 'Troop Report',
      investiture: 'Investiture',
    };
    return {
      title: titles[id],
      identity: `${realmName(scenario, r.id)} · ${season(state.turn)}`,
      summary:
        'Review your resources before issuing orders. Maintenance shows projected income and expenses.',
      source:
        'Current domain accounts',
      sections: [
        {
          title: 'Current domain',
          rows: [
            { label: 'Treasury', value: formatGold(r.treasury) },
            { label: 'Regency reserve', value: `${r.regency} RP · unlimited storage` },
            {
              label: 'Provinces',
              value: String(state.provinces.filter((p) => p.owner === r.id).length),
            },
            {
              label: 'Holding records',
              value: String(state.holdings.filter((h) => h.realmId === r.id).length),
            },
            {
              label: 'Military units',
              value: String(
                state.armies.filter((a) => a.realmId === r.id).flatMap((a) => a.units).length,
              ),
            },
          ],
        },
      ],
      unavailable: id === 'war-report' ? 'Open Armies to inspect current forces and movements.'
        : id === 'investiture' ? 'Open Investiture to check titles, garrisons and ceremony costs.'
        : id === 'advisor-spymaster' ? 'Open Espionage to consult intelligence reports.' : undefined,
    };
  }
  const realmId = state.playerRealm;
  const realm = state.realms.find((item) => item.id === realmId);
  const owned = state.provinces.filter((province) => province.owner === realmId);
  const holdings = state.holdings.filter(
    (holding) => holding.realmId === realmId && !holding.destroyed,
  );
  const armies = state.armies.filter((army) => army.realmId === realmId);
  const relations = state.treaties.filter((treaty) => treaty.a === realmId || treaty.b === realmId);
  const active = (title: string, identity: string, summary: string): ReportContent => ({
    title,
    identity,
    summary,
    source: 'Royal archives · Current domain records',
    sections: [],
  });
  const section = (
    title: string,
    rows: { label: string; value: string }[],
    empty?: string,
  ): ReportSection => ({ title, rows, empty });
  const tooEarly = (title: string, identity: string): ReportContent => ({
    title,
    identity,
    summary: `${realmName(scenario, realmId)} · ${season(state.turn)}`,
    source: 'Royal archives',
    sections: [],
    unavailable: 'This detailed report begins after the first domain turn.',
  });

  switch (id) {
    case 'advisor-chamberlain': {
      const income = forecast(state, scenario, realmId);
      const loyalty = loyaltyNames.map((name, value) => ({
        label: name,
        value: String(owned.filter((province) => province.loyalty === value).length),
      }));
      return {
        ...active(
          'The Chamberlain’s Account',
          'Chamberlain · Administration and popular loyalty',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section('Realm at a glance', [
            { label: 'Provinces held', value: String(owned.length) },
            { label: 'Domain power', value: String(domainPower(state, scenario, realmId)) },
            { label: 'Treasury', value: gold(realm?.treasury ?? 0) },
            { label: 'Next-season net forecast', value: gold(income.net) },
          ]),
          section(
            'Holdings by kind',
            ['law', 'guild', 'temple', 'source'].map((kind) => ({
              label: `${kind[0]!.toUpperCase()}${kind.slice(1)}`,
              value: String(holdings.filter((holding) => holding.type === kind).length),
            })),
          ),
          section('Province loyalty', loyalty),
        ],
      };
    }
    case 'advisor-general': {
      const units = armies.flatMap((army) =>
        army.units.map((unit) => ({
          label: `${provinceName(scenario, army.provinceId)} · ${scenario.units.find((item) => item.id === unit.type)?.name ?? unit.type}`,
          value: `${unit.strength}%${unit.blessed ? ' · Blessed' : ''}`,
        })),
      );
      const wars = relations.filter((treaty) => treaty.kind === 'war');
      return {
        ...active(
          'The General’s Muster',
          'General · Armies and the military situation',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section('Army totals', [
            { label: 'Formations', value: String(armies.length) },
            { label: 'Units', value: String(units.length) },
            { label: 'Declared war treaties', value: String(wars.length) },
          ]),
          section('Field forces', units, 'No army units are currently recorded for this realm.'),
          section(
            'War treaties',
            wars.map((treaty) => ({
              label: realmName(scenario, treaty.a === realmId ? treaty.b : treaty.a),
              value: `Since Turn ${treaty.since}`,
            })),
            'No active war treaties are recorded.',
          ),
        ],
      };
    }
    case 'advisor-wizard': {
      const spellIds = realm?.knownSpells ?? [];
      const effects = state.effects.filter((effect) => effect.realmId === realmId);
      const lines = (state.leyLines ?? []).filter((line) => line.realmId === realmId);
      const sourceName = (id: string) => {
        const source = state.holdings.find(h => h.id === id);
        return source ? provinceName(scenario, source.provinceId) : 'Unknown source';
      };
      return {
        ...active(
          'The Wizard’s Memoranda',
          'Wizard · Magical records',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section(
            'Known realm spells',
            spellIds.map((spellId) => ({
              label: scenario.spells.find((spell) => spell.id === spellId)?.name ?? spellId,
              value: 'Known',
            })),
            'No known realm spells are recorded.',
          ),
          section(
            'Active magical effects',
            effects.map((effect) => ({
              label: `${scenario.spells.find((spell) => spell.id === effect.spellId)?.name ?? effect.spellId} · ${provinceName(scenario, effect.provinceId)}`,
              value: `Expires Turn ${effect.expiresTurn}`,
            })),
            'No active realm effects are recorded.',
          ),
          section(
            'Ley lines',
            lines.map((line) => ({
              label: `${sourceName(line.fromHoldingId)} → ${sourceName(line.toHoldingId)}`,
              value: line.status ?? 'Recorded',
            })),
            'No ley lines are recorded for this realm.',
          ),
        ],
      };
    }
    case 'advisor-spymaster':
    case 'alliance-report': {
      const title = id === 'advisor-spymaster' ? 'The Spymaster’s Dispatch' : 'Alliance Report';
      const identity =
        id === 'advisor-spymaster'
          ? 'Spymaster · Recorded diplomacy and alliances'
          : 'Treaties · Recorded diplomacy';
      const report = active(
        title,
        identity,
        `${realmName(scenario, realmId)} · ${season(state.turn)}`,
      );
      report.sections = [
        section(
          'Treaties involving this realm',
          relations.map((treaty) => ({
            label: realmName(scenario, treaty.a === realmId ? treaty.b : treaty.a),
            value: `${treaty.brokenBy ? 'Broken ' : ''}${treaty.kind[0]!.toUpperCase()}${treaty.kind.slice(1)} · opinion ${treaty.opinion}`,
          })),
          'No treaties are currently recorded.',
        ),
      ];
      return report;
    }
    case 'realm-strength':
      if (state.turn === 1) return tooEarly('Realm Strength', 'Detailed domain summary');
      return {
        ...active(
          'Realm Strength',
          'Detailed domain summary',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section(
            'Province ledger',
            owned.map((province) => ({
              label: provinceName(scenario, province.id),
              value: `Level ${province.level}${province.occupiedBy ? ` · occupied by ${realmName(scenario, province.occupiedBy)}` : ''}`,
            })),
          ),
          section(
            'Holdings ledger',
            holdings.map((holding) => ({
              label: `${provinceName(scenario, holding.provinceId)} · ${holding.type}`,
              value: `Level ${holding.level}${holding.contested ? ' · contested' : ''}`,
            })),
          ),
          section('Domain power', [
            { label: 'Current total', value: String(domainPower(state, scenario, realmId)) },
          ]),
        ],
      };
    case 'war-report': {
      const declarations = (state.warDeclarations ?? []).filter(
        (war) => war.actor === realmId || war.target === realmId,
      );
      const wars = relations.filter((treaty) => treaty.kind === 'war');
      return {
        ...active(
          'War Report',
          'Military record',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section(
            'War treaties',
            wars.map((treaty) => ({
              label: realmName(scenario, treaty.a === realmId ? treaty.b : treaty.a),
              value: `Since Turn ${treaty.since}`,
            })),
            'No active war treaties are recorded.',
          ),
          section(
            'Declarations of war',
            declarations.map((war) => ({
              label: `${realmName(scenario, war.actor)} → ${realmName(scenario, war.target)}`,
              value: `Turn ${war.turn}`,
            })),
            'No declarations involving this realm are recorded.',
          ),
          section(
            'Army units',
            armies.flatMap((army) =>
              army.units.map((unit) => ({
                label: `${provinceName(scenario, army.provinceId)} · ${scenario.units.find((item) => item.id === unit.type)?.name ?? unit.type}`,
                value: `${unit.strength}%`,
              })),
            ),
            'No army units are currently recorded.',
          ),
        ],
      };
    }
    case 'adventure-news':
      return {
        title: 'Adventure News',
        identity: realmName(scenario, realmId),
        summary: 'Campaign expeditions are available in Birthright 1.5.',
        source: season(state.turn),
        sections: [],
      };
    case 'loyalty':
      if (state.turn === 1) return tooEarly('Loyalty', 'Detailed provincial loyalty report');
      return {
        ...active(
          'Loyalty',
          'Provincial loyalty',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section(
            'Province loyalty',
            owned.map((province) => ({
              label: provinceName(scenario, province.id),
              value: loyaltyNames[province.loyalty] ?? `Level ${province.loyalty}`,
            })),
            'No owned provinces are recorded.',
          ),
        ],
      };
    case 'troop-report':
      if (state.turn === 1) return tooEarly('Troop Report', 'Detailed military inventory');
      return {
        ...active(
          'Troop Report',
          'Army inventory',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section(
            'Units by province',
            armies.flatMap((army) =>
              army.units.map((unit) => ({
                label: `${provinceName(scenario, army.provinceId)} · ${scenario.units.find((item) => item.id === unit.type)?.name ?? unit.type}`,
                value: `${unit.strength}%${unit.blessed ? ' · Blessed' : ''}`,
              })),
            ),
            'No army units are currently recorded.',
          ),
        ],
      };
    case 'investiture': {
      const occupied = state.provinces.filter(
        (province) =>
          province.occupiedBy === realmId ||
          (province.owner === realmId && province.investitureReadyTurn !== undefined),
      );
      return {
        ...active(
          'Investiture',
          'Occupation and investiture preparation',
          `${realmName(scenario, realmId)} · ${season(state.turn)}`,
        ),
        sections: [
          section(
            'Recorded preparation',
            occupied.map((province) => ({
              label: provinceName(scenario, province.id),
              value:
                province.investitureReadyTurn === undefined
                  ? 'No readiness turn recorded'
                  : `Ready Turn ${province.investitureReadyTurn}`,
            })),
            'No occupied provinces or investiture readiness markers are recorded.',
          ),
        ],
      };
    }
  }
}

export function CouncilScreen({
  pack,
  factionIndex,
  state,
  scenario,
  onDone,
  onToolkit,
}: {
  pack: OriginalAssets;
  factionIndex?: number;
  state: StoredCampaign;
  scenario: Scenario;
  onDone: () => void;
  onToolkit?: () => void;
}) {
  const variant = variantForFaction(factionIndex);
  const art = advisorArtwork[variant];
  const artwork = usePaintedCourt(courtForFaction(factionIndex));
  const scene = artwork?.scene;
  const [snapshot] = useState(() => state);
  const realm = councilRealm(scenario, snapshot.playerRealm, factionIndex);
  const ruler = rulingRegent(scenario, realm?.id ?? snapshot.playerRealm, snapshot);
  const [recovery, setRecovery] = useState<RecoveredCouncil>();
  const [recoveryError, setRecoveryError] = useState('');
  const [speaker, setSpeaker] = useState<Introduction | null>(null);
  const voiceStop = useRef<(() => void) | undefined>(undefined);
  const background = assetUrl(pack, art.background);
  const buttonArtwork = assetUrl(pack, 'UI/SCRLBTN0.PCX');
  const doneButton = scene || isBirthright15Campaign(state) ? undefined : assetUrl(pack, 'UI/SCRLBTN5.PCX');
  const reportParchment = assetUrl(pack, 'UI/REPORT1.PCX');
  const loyaltyParchment = assetUrl(pack, 'UI/REPORT2.PCX');
  const stage = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  const lastReportButton = useRef<ReportId | null>(null);
  const [view, setView] = useState<CouncilView>({ kind: 'hub' });
  onDoneRef.current = onDone;
  const scrolls = advisors.map((advisor) => ({
    ...advisor,
    origin: advisorBriefing(realm, recovery, advisor.id)?.kind,
  }));
  const origin = view.kind === 'report' ? scrolls.find((s) => s.id === view.id)?.origin : undefined;
  const courtName = realm?.name ?? realmName(scenario, snapshot.playerRealm);
  const hasHD = scrolls.some((s) => s.origin === 'hd');
  const hasOriginal = scrolls.some((s) => s.origin === 'original');
  const notice = hasHD
    ? hasOriginal ? 'Original Sierra and HD-authored briefings' : 'HD-authored briefings'
    : hasOriginal ? 'Original Sierra realm briefings' : 'No original realm briefing';
  const report = (() => {
    if (view.kind !== 'report') return;
    if (isBirthright15Campaign(snapshot))
      return recoveredCouncilReport(view.id, snapshot, scenario, recovery, factionIndex);
    const current = contentForReport(view.id, snapshot, scenario);
    if (!view.id.startsWith('advisor-')) return current;
    // Keep the opening separate from the live Legacy ledger, including manual visits.
    const briefing = recoveredCouncilReport(view.id, snapshot, scenario, recovery, factionIndex);
    if (recovery && !origin) {
      briefing.source = current.source;
      briefing.unavailable = undefined;
    } else if (origin === 'original' && !briefing.unavailable) {
      briefing.source = 'Original Sierra briefing · Current figures below';
    }
    return { ...briefing, sections: current.sections };
  })();
  const loyaltyView = view.kind === 'report' && view.id === 'loyalty';

  useEffect(() => {
    const previous = document.activeElement;
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll: true});
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadCouncilRecovery(pack)
      .then((data) => {
        if (!cancelled) setRecovery(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) setRecoveryError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [pack]);

  useEffect(() => {
    if (!artwork || !recovery || view.kind !== 'hub' || introductionsFinished) return;
    let cancelled = false,
      next = 0,
      active = false;
    const advance = () => {
      if (cancelled || active || originalAudio.status.muted || !originalAudio.status.unlocked)
        return;
      if (next >= 4) {
        introductionsFinished = true;
        setSpeaker(null);
        return;
      }
      const index = next++;
      const id = councilRecording(pack, recovery, variant, index);
      if (!id) {
        advance();
        return;
      }
      const stop = originalAudio.recording(id, 'advisor-intro', () => {
        active = false;
        voiceStop.current = undefined;
        setSpeaker(null);
        advance();
      });
      if (stop) {
        active = true;
        voiceStop.current = stop;
        setSpeaker({ index, recording: id, elapsedMs: stop.elapsedMs });
      } else next = index; // Wait for an audio preference change or user gesture.
    };
    advance();
    const unsubscribe = originalAudio.subscribe(advance);
    return () => {
      cancelled = true;
      unsubscribe();
      voiceStop.current?.();
      voiceStop.current = undefined;
    };
  }, [artwork, pack, recovery, variant, view]);

  useEffect(() => {
    if (!recovery || view.kind !== 'report' || report?.unavailable) return;
    const button = reportIds.indexOf(view.id);
    if (button < 4) return;
    const id = councilRecording(pack, recovery, variant, button);
    const stop = id ? originalAudio.recording(id, 'advisor-report') : undefined;
    return () => stop?.();
  }, [pack, recovery, variant, view, report?.unavailable]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        introductionsFinished = true;
        voiceStop.current?.();
        setSpeaker(null);
        if (view.kind === 'report') setView({ kind: 'hub' });
        else onDoneRef.current();
        return;
      }
      if (event.key === 'Tab') {
        const buttons = Array.from(
          stage.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]') ??
            [],
        ).filter((button) => button.getClientRects().length > 0);
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (first && last && event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (first && last && !event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [view]);

  useEffect(() => {
    if (view.kind === 'hub' && lastReportButton.current) {
      const id = lastReportButton.current;
      const button = Array.from(
        stage.current?.querySelectorAll<HTMLButtonElement>('[data-report-id]') ?? [],
      ).find((item) => item.dataset.reportId === id);
      button?.focus();
      lastReportButton.current = null;
      return;
    }
    const selector = view.kind === 'hub' ? '.advisor-button' : '.council-report-back';
    stage.current?.querySelector<HTMLButtonElement>(selector)?.focus();
  }, [view]);

  const openReport = (id: ReportId) => {
    introductionsFinished = true;
    voiceStop.current?.();
    setSpeaker(null);
    lastReportButton.current = id;
    setView({ kind: 'report', id });
  };

  return (
    <section
      className="original-council-overlay"
      data-court={scene?.court ?? variant}
      data-art={scene ? 'enhanced' : 'original'}
      role="dialog"
      aria-modal="true"
      aria-label={view.kind === 'hub' ? 'Council of advisors' : report?.title}
      style={
        {
          ...(scene && strategicMaterials(pack)),
          '--original-button': buttonArtwork ? `url("${buttonArtwork}")` : undefined,
        } as CSSProperties
      }
    >
      {ruler && (
        <aside className="council-ruler">
          {scene ? (
            <div className="council-portrait-frame" style={{ backgroundImage: `url("${scene.frame.src}")` }}>
              <CharacterPortrait pack={pack} state={snapshot} character={ruler} />
            </div>
          ) : <CharacterPortrait pack={pack} state={snapshot} character={ruler} />}
          <strong>{ruler.name}</strong>
          <span>{courtName}</span>
        </aside>
      )}
      <div className="original-council-stage" ref={stage} data-testid="original-council">
        {scene && (
          <CouncilArtwork scene={scene} roles={advisors} speaker={speaker}
            paused={view.kind !== 'hub'} flameMs={pack.assets['UI/ELFTORCH.FLC']?.frameMs ?? 71} />
        )}
        {!scene && background && (
          <img className="original-council-background" src={background} alt="" aria-hidden="true" />
        )}
        {!scene && art.figures.map(([id, label, x, y], index) => (
          <FrameAnimation
            key={id}
            pack={pack}
            id={id}
            label={label}
            x={x}
            y={y}
            speaking={view.kind === 'hub' && speaker?.index === index}
            quiet={speaker !== null && speaker.index !== index}
          />
        ))}
        {!scene && art.torches?.map(([x, y], i) => (
          <FrameAnimation
            key={`torch-${i}`}
            pack={pack}
            id="UI/ELFTORCH.FLC"
            label={`Torch ${i + 1}`}
            x={x}
            y={y}
            torch
          />
        ))}
        <div
          className="original-council-hub"
          aria-hidden={view.kind !== 'hub'}
          style={{ display: view.kind === 'hub' ? undefined : 'none' }}
        >
          <nav className="original-council-buttons" aria-label="Advisor reports">
            {scrolls.map(({ label, id, origin }, index) => (
              <button
                className="original-council-button advisor-button"
                key={id}
                data-report-id={id}
                style={buttonPosition(index)}
                onClick={() => openReport(id)}
                title={origin === 'hd' ? `${label} · HD-authored opening briefing`
                  : origin === 'original' ? `${label} · Original Sierra realm briefing`
                  : `Open the ${label.toLowerCase()} report.`}
              >
                {label}
              </button>
            ))}
            {reports.map(({ label, id }, index) => (
              <button
                className="original-council-button report-button"
                key={id}
                data-report-id={id}
                style={buttonPosition(index + 4)}
                onClick={() => openReport(id)}
                aria-label={`${label} report`}
              >
                <span>{label}</span>
              </button>
            ))}
            {onToolkit && (
              <button
                className="original-council-button report-button"
                style={buttonPosition(11)}
                aria-label="Dungeon Master Toolkit"
                disabled={state.seasonFlow?.phase !== 'council' || state.outcome !== 'ongoing'}
                title="The Spymaster’s extra scroll. Available at the between-turn Council."
                onClick={() => {
                  introductionsFinished = true;
                  voiceStop.current?.();
                  setSpeaker(null);
                  onToolkit();
                }}
              >
                <span>DM Toolkit</span>
              </button>
            )}
          </nav>
          <button
            className="original-council-done"
            style={{
              left: `${(268 / 640) * 100}%`,
              top: `${(440 / 480) * 100}%`,
              backgroundImage: doneButton ? `url("${doneButton}")` : undefined,
            }}
            onClick={() => {
              introductionsFinished = true;
              voiceStop.current?.();
              onDone();
            }}
            aria-label="Done — return to realm management"
          >
            Done
          </button>
          <p className="original-council-disclaimer">
            {scene?.extension && <span>HD extension · </span>}
            {recoveryError || (recovery
              ? `${courtName} · ${notice} · ${isBirthright15Campaign(snapshot)
                ? 'Seasonal reports use the campaign record' : season(snapshot.turn)}`
              : 'Loading Council reports…')}
          </p>
        </div>
        {report && (
          <section
            className={`council-report-screen ${loyaltyView ? 'loyalty-report' : ''}`}
            aria-label={report.title}
            data-testid="council-report"
            data-report-id={view.kind === 'report' ? view.id : undefined}
          >
            <div
              className="council-report-parchment"
              style={{
                '--report-paper':
                  loyaltyView && loyaltyParchment
                    ? `url("${loyaltyParchment}")`
                    : reportParchment
                      ? `url("${reportParchment}")`
                      : undefined,
              } as CSSProperties}
            >
              <div className="council-report-content">
                <header className="council-report-heading">
                  <p className="council-report-identity">{report.identity}</p>
                  <h1>{report.title}</h1>
                  <p className="council-report-summary">{report.summary}</p>
                </header>
                <p className="council-report-source">{report.source}</p>
                <div className="council-report-body" tabIndex={0} aria-label="Report text">
                  {report.unavailable && (
                    <p className="council-report-unavailable">{report.unavailable}</p>
                  )}
                  {report.paragraphs?.map((text, index) => (
                    <p className={origin === 'hd' ? 'council-hd-text' : 'council-original-text'} key={index}>
                      {text}
                    </p>
                  ))}
                  {report.matrix && (
                    <table className="council-relations-matrix">
                      <caption>
                        Row realm’s opinion of column realm. Hover a square for details.
                        Prior-season changes are not retained.
                      </caption>
                      <thead>
                        <tr>
                          <th>Realm</th>
                          {report.matrix.map((r, i) => (
                            <th key={r.id} title={r.name}>
                              {i + 1}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {report.matrix.map((r, i) => (
                          <tr
                            key={r.id}
                            className={r.id === snapshot.playerRealm ? 'player-realm' : ''}
                          >
                            <th>
                              {i + 1}. {r.name}
                            </th>
                            {r.cells.map((cell, j) => (
                              <td key={j}>
                                {i !== j && (
                                  <span
                                    style={{ background: cell.color }}
                                    aria-label={`${r.name} toward ${report.matrix![j]!.name}: ${cell.status}, reaction ${cell.value}`}
                                    title={`${r.name} → ${report.matrix![j]!.name}: ${cell.status}, reaction ${cell.value}`}
                                  >
                                    ■
                                  </span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {report.sections.map((part) => (
                    <section className="council-report-section" key={part.title}>
                      <h2>{part.title}</h2>
                      {part.rows.length > 0 ? (
                        <dl>
                          {part.rows.map((row, index) => (
                            <div
                              className={`council-report-row ${row.value.length > 60 ? 'narrative' : ''}`}
                              key={`${row.label}-${index}`}
                            >
                              <dt>{row.label}</dt>
                              <dd>{row.value}</dd>
                              {row.bars && (
                                <div className="council-report-bar" aria-hidden="true">
                                  {row.bars.map((bar, i) => (
                                    <span
                                      key={i}
                                      style={{
                                        background: bar.color,
                                        width: `${(bar.value / Math.max(10, ...report.sections.flatMap((s) => s.rows.map((r) => r.bars?.reduce((n, b) => n + b.value, 0) ?? 0)))) * 100}%`,
                                      }}
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="council-report-empty">
                          {part.empty ?? 'No entries are recorded for this report.'}
                        </p>
                      )}
                    </section>
                  ))}
                </div>
                <footer className="council-report-controls">
                  <button
                    className="council-report-back"
                    style={{
                      backgroundImage: doneButton ? `url("${doneButton}")` : undefined,
                    }}
                    onClick={() => setView({ kind: 'hub' })}
                    aria-label="Done — return to Council"
                  >
                    Done · Return to Council
                  </button>
                </footer>
              </div>
            </div>
          </section>
        )}
      </div>
    </section>
  );
}

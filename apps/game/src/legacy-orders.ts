import {
  commandCost,
  dmControls,
  domainActionQuote,
  hasMagicEffect,
  holdingInfluence,
  investitureTerms,
  legacyLogLength,
  provinceController,
  validateCommand,
  type Campaign,
  type Command,
  type LogEntry,
  type Scenario,
} from '../../../packages/core';
import { domainActionNames, errors, logText } from '../../../packages/ui/strings';

export const legacyActions = [
  ['agitate', 'Agitate', 2],
  ['road', 'Build Road', 3],
  ['contest', 'Contest', 4],
  ['create', 'Create Holding', 5],
  ['war', 'Declare War', 6],
  ['diplomacy', 'Diplomacy', 7],
  ['ley', 'Forge Ley Line', 9],
  ['fortify', 'Fortify', 10],
  ['hold', 'Hold Action', 11],
  ['invest', 'Investiture', 12],
  ['muster', 'Muster Troops', 15],
  ['magic', 'Realm Spell', 16],
  ['rule', 'Rule', 17],
  ['trade', 'Trade Route', 18],
] as const;
export const management = {
  province: 'Province',
  military: 'Armies',
  chronicle: 'Chronicle',
  realm: 'Realm',
  treasury: 'Treasury',
  bloodline: 'Increase Bloodline',
  court: 'Court & Law Claims',
  gift: 'Gifts & Tribute',
  fealty: 'Fealty',
  pillage: 'Pillage Province',
  tax: 'Taxation',
};
export type Panel = keyof typeof management | (typeof legacyActions)[number][0];
export const panelName = (id: Panel) =>
  legacyActions.find((a) => a[0] === id)?.[1] ?? management[id as keyof typeof management];

export function provinceTargets(s: Campaign, action: Panel) {
  const actor = s.playerRealm;
  const local = new Set(
    s.holdings.filter((h) => !h.destroyed && h.realmId === actor).map((h) => h.provinceId),
  );
  const rivals = new Set(
    s.holdings.filter((h) => !h.destroyed && h.realmId !== actor).map((h) => h.provinceId),
  );
  return s.provinces.filter((p) => {
    switch (action) {
      case 'rule':
        return p.owner === actor || local.has(p.id);
      case 'agitate':
      case 'contest':
        return (
          (action !== 'contest' || rivals.has(p.id)) &&
          (p.owner === actor || holdingInfluence(s, p.id, actor) >= 0)
        );
      case 'invest':
        return p.occupiedBy === actor && p.owner !== actor;
      case 'fortify':
        return p.owner === actor;
      case 'pillage':
      case 'tax':
        return provinceController(p) === actor;
      default:
        return true;
    }
  });
}

export function previewOrder(s: Campaign, sc: Scenario, command: Command) {
  const actor = s.playerRealm;
  const error = validateCommand(s, sc, actor, command);
  const price = commandCost(s, sc, command);
  const checks = domainActionQuote(s, sc, actor, command)?.checks ?? [];
  if (command.type === 'InvestProvince') {
    const p = s.provinces.find((p) => p.id === command.provinceId);
    if (p)
      checks.push({
        provinceId: p.id,
        opponents: [],
        threshold: investitureTerms(s, sc, p, actor, command.regencyBid ?? 0).threshold,
      });
  }
  const exempt = dmControls(s, actor) && command.type !== 'HoldAction';
  const cost = {
    gold: exempt ? 0 : price.gold,
    regency: command.type === 'DonateFealtyRegency' ? command.amount : exempt ? 0 : price.regency,
    actions: exempt ? 0 : price.actions,
  };
  return { cost, checks, problem: error ? (error.detail ?? errors[error.code]) : undefined };
}

export function readableAction(name: string) {
  return domainActionNames[name] ?? name.replace(/([a-z])([A-Z])/g, '$1 $2');
}
export function legacyLine(entry: LogEntry, sc: Scenario, reports?: Record<string, string>) {
  const data = entry.data;
  const realm = sc.realms.find((r) => r.id === entry.realmId)?.name ?? 'The realm';
  const province = sc.provinces.find((p) => p.id === data.province)?.name;
  if (entry.code === 'unit.disbanded') return realm + ' disbanded a unit in ' + province + '.';
  if (entry.code === 'unit.unpaid') return realm + ' lost an unpaid unit in ' + province + '.';
  if (entry.code === 'unit.payroll-changed') return 'Army payroll changed to ' + data.payroll + '.';
  if (entry.code === 'castle.support-changed')
    return 'Castle support ' + (data.supported ? 'granted.' : 'withdrawn.');
  if (entry.code === 'province.claim-changed')
    return 'Law claim in ' + province + (data.enabled ? ' enabled.' : ' withdrawn.');
  if (entry.code === 'claims.changed')
    return 'Law Claims ' + (data.enabled ? 'enabled.' : 'disabled.');
  if (entry.code === 'ai.action')
    return realm + ' chose ' + readableAction(String(data.action)) + '.';
  const line = logText(entry, sc, reports);
  if (line === entry.code) return realm + ' · ' + entry.code.replace(/[.-]/g, ' ');
  return line
    .replace(' (HD compatibility pledge)', '')
    .replace(String(data.action ?? ''), readableAction(String(data.action ?? '')))
    .replace(
      /anuire-(?:province|realm)-\d+/g,
      (id) =>
        sc.provinces.find((p) => p.id === id)?.name ??
        sc.realms.find((r) => r.id === id)?.name ??
        'Unknown',
    );
}

export type Receipt = {
  label: string;
  realm: string;
  cost: ReturnType<typeof previewOrder>['cost'];
  lines: { title: string; detail: string; success?: boolean }[];
  waiting: boolean;
  initiator?: string;
  defending?: boolean;
};

function directEvent(command: Command, entry: LogEntry) {
  const { code, data } = entry;
  switch (command.type) {
    case 'Fortify':
      return code === 'fort.construction' && data.province === command.provinceId;
    case 'RecruitUnit':
      return (
        code === 'unit.recruited' &&
        data.unit === command.unitType &&
        data.province === command.provinceId
      );
    case 'DisbandUnit':
      return code === 'unit.disbanded' && data.unit === command.unitId;
    case 'PillageProvince':
      return code === 'province.pillaged' && data.province === command.provinceId;
    case 'ChangeTaxPolicy':
      return code === 'tax.changed' && data.province === command.provinceId;
    case 'BuildRoad':
      return code === 'road.built' && data.province === command.from && data.target === command.to;
    case 'EndTradeRoute':
      return code === 'trade.ended';
    case 'TransferGold':
      return code === 'gold.transferred' && data.target === command.target;
    case 'SetTribute':
      return code === 'tribute.changed' && data.target === command.target;
    case 'ProposeTreaty':
      return code === 'treaty.accepted' && data.target === command.target;
    case 'BreakTreaty':
      return code === 'treaty.broken' && data.target === command.target;
    case 'DonateFealtyRegency':
      return code === 'fealty.donated';
    case 'SetFealtyRegency':
      return code === 'fealty.pledge';
    case 'SetCourt':
      return code === 'court.changed';
    case 'SetLawClaims':
      return code === 'claims.changed';
    case 'IncreaseBloodline':
      return code === 'bloodline.increased';
    case 'MoveArmy':
      return code === 'army.moved' && data.province === command.destination;
    default:
      return false;
  }
}

// Use only the new log interval. Resolve matching checks in the submitted order,
// before the scheduler's next realm can contribute unrelated rolls or expenses.
export function orderReceipt(
  before: Campaign,
  after: Campaign,
  sc: Scenario,
  submitted: Command,
  label: string,
): Receipt {
  const reacting =
    submitted.type === 'RespondDomainAction' ? before.pendingDomainAction : undefined;
  const command = reacting?.command ?? submitted;
  const actor = reacting?.actor ?? before.playerRealm;
  const fresh = after.log
    .slice(Math.max(0, legacyLogLength(before) - (after.recentHistory?.log ?? 0)))
    .filter((e) => e.realmId === actor && e.turn === before.turn);
  const { cost, checks } = previewOrder(before, sc, submitted);
  const targets = reacting ? reacting.checks.slice(reacting.index) : checks;
  const lines: Receipt['lines'] = [];
  const name = (id: string) => sc.provinces.find((p) => p.id === id)?.name ?? 'Province';
  const realm = sc.realms.find((r) => r.id === before.playerRealm)!.name;
  const proposer = sc.realms.find((r) => r.id === actor)?.name;
  if (reacting) label = 'Response to ' + proposer + ' · ' + readableAction(command.type);
  let cursor = 0;
  for (const target of targets) {
    const index = fresh.findIndex(
      (e, i) =>
        i >= cursor &&
        e.data.province === target.provinceId &&
        (command.type === 'InvestProvince'
          ? ['investiture.failed', 'province.invested'].includes(e.code)
          : e.code === 'domain.action' &&
            e.data.action === command.type &&
            (e.data.holding || '') === (target.holdingId ?? '')),
    );
    if (index < 0) break;
    cursor = index + 1;
    const event = fresh[index]!,
      d = event.data;
    const success = event.code === 'province.invested' || d.success === true;
    const holding = before.holdings.find((h) => h.id === target.holdingId);
    const p = before.provinces.find((p) => p.id === target.provinceId)!;
    let detail = 'd20 ' + d.roll + ' · required ' + d.threshold;
    if (d.opposition) detail += ' · ' + d.opposition + ' RP opposed';
    if (
      ['RuleHoldings', 'ImproveHolding', 'DevelopProvince', 'ContestHolding'].includes(command.type)
    ) {
      detail += d.destroyed ? ' · Destroyed' : ' · Level ' + (holding ?? p).level + ' → ' + d.level;
      if (d.contested) detail += ' · Contested';
      else if ((holding ?? p).contested && success && !d.destroyed) detail += ' · Restored';
    }
    if (success && command.type === 'Agitate') {
      const t = command.targets.find((t) => t.provinceId === p.id)!;
      detail +=
        ' · Loyalty ' + p.loyalty + ' → ' + (p.loyalty + (t.direction === 'raise' ? 1 : -1));
    }
    if (success && command.type === 'CreateHolding')
      detail += ' · New ' + command.holdingType + ' holding, level 0';
    if (command.type === 'ProposeTreaty') {
      detail += success ? ' · Accepted' : ' · Declined';
      if (success) {
        if (command.offerGold) {
          detail += ' · Transferred ' + command.offerGold + ' GB';
          if (before.playerRealm === actor) cost.gold += command.offerGold;
        }
        if (command.demandGold) detail += ' · Received ' + command.demandGold + ' GB';
        if (command.offerTribute) detail += ' · Pay ' + command.offerTribute + ' GB/season';
        if (command.demandTribute) detail += ' · Receive ' + command.demandTribute + ' GB/season';
        for (const id of [command.offerProvince, command.demandProvince])
          if (id) detail += ' · Title transferred in ' + name(id);
        for (const id of [command.offerHolding, command.demandHolding]) {
          const asset = id && before.holdings.find((h) => h.id === id);
          if (asset) detail += ' · Transferred ' + asset.type + ' in ' + name(asset.provinceId);
        }
      }
    }
    if (command.type === 'InvestProvince')
      detail += success ? ' · Sovereignty transferred' : ' · Occupation continues';
    const destination =
      command.type === 'ForgeLeyLine'
        ? before.holdings.find((h) => h.id === command.toHoldingId)?.provinceId
        : command.type === 'CreateTradeRoute'
          ? command.destination
          : undefined;
    const title = destination
      ? name(p.id) + ' → ' + name(destination)
      : command.type === 'ProposeTreaty'
        ? sc.realms.find((r) => r.id === command.target)!.name
        : name(p.id) + (holding ? ' · ' + holding.type : '');
    lines.push({ title, detail, success });
  }
  if (command.type === 'CastRealmSpell') {
    const spell = sc.spells.find((item) => item.id === command.spellId)!;
    const fort = before.fortifications?.find((f) => f.id === command.fortificationId);
    for (const id of [command.provinceId, ...(command.additionalProvinces ?? [])]) {
      const p = before.provinces.find((p) => p.id === id)!;
      const amount = command.amount ?? 1;
      let detail = spell.name;
      switch (spell.effect) {
        case 'death-plague':
          detail += ' · Level ' + p.level + ' → ' + (p.level - 1);
          break;
        case 'demagogue':
          detail +=
            ' · Loyalty ' +
            p.loyalty +
            ' → ' +
            (p.loyalty + (command.direction === 'raise' ? 1 : -1));
          break;
        case 'raze':
        case 'stronghold': {
          const level = fort?.level ?? 0;
          detail += ' · Fort ' + level + ' → ' + (level + (spell.effect === 'raze' ? -amount : 1));
          break;
        }
        case 'alchemy':
          detail += ' · +' + amount + ' GB';
          break;
        case 'dispel':
          detail += ' · Effect removed';
          break;
        case 'mass-destruction':
        case 'bless-army':
          for (const unitId of command.unitIds ?? []) {
            const army = before.armies.find((a) => a.units.some((u) => u.id === unitId))!;
            const type = army.units.find((u) => u.id === unitId)!.type;
            lines.push({
              title: name(id) + ' · ' + sc.realms.find((r) => r.id === army.realmId)?.name,
              detail:
                sc.units.find((u) => u.id === type)?.name +
                (spell.effect === 'bless-army' ? ' blessed' : ' destroyed'),
              success: true,
            });
          }
          continue;
        default: {
          const opposite =
            spell.effect === 'bless-land'
              ? 'blight'
              : spell.effect === 'blight'
                ? 'bless-land'
                : '';
          detail +=
            opposite && hasMagicEffect(before, id, opposite)
              ? ' · Opposing effects cancelled'
              : ' · Expires on turn ' + (before.turn + spell.duration);
        }
      }
      lines.push({ title: name(id), detail, success: true });
    }
  } else if (!targets.length) {
    const event = fresh.find((e) => directEvent(command, e));
    if (command.type === 'Fortify') cost.gold = Number(event?.data.gold ?? 0);
    const battle =
      command.type === 'MoveArmy' &&
      fresh.find((e) => e.code.startsWith('battle.') && e.data.province === command.destination);
    const direct = battle || event;
    const detail =
      command.type === 'JoinArmies'
        ? 'The forces now march as a single army.'
        : command.type === 'SplitArmy'
          ? 'A separate army was formed with ' +
            command.unitIds.length +
            ' units and ' +
            (command.characterIds?.length ?? 0) +
            ' characters.'
          : command.type === 'Fortify' && !event
            ? 'Construction extended. This season’s installment was already paid.'
            : direct
              ? legacyLine(direct, sc)
              : 'Order completed.';
    lines.push({ title: realm, detail, success: direct?.code !== 'battle.lost' });
  }
  return {
    realm,
    label,
    cost,
    lines,
    waiting: lines.length < targets.length,
    initiator: reacting ? proposer : undefined,
    defending: reacting?.stage === 'defend',
  };
}

import { useMemo, useState } from 'react';
import {
  COURTS,
  inspectTradeRoute,
  portIncome,
  roadCost,
  roadProblem,
  routeLimit,
  tradeIncome,
  tradePath,
  tradeProblem,
  type Command,
} from '../../../packages/core';
import {
  domainName,
  LegacyPick,
  LegacyTabs,
  LinkedChoices,
  provinceName,
  Quantity,
  RealmChoice,
  useBid,
  useDraft,
  useOrigin,
  type LegacyPanelProps,
} from './LegacyPanel';

export function EconomyCouncil(props: LegacyPanelProps) {
  return (
    <div className="legacy-panel">
      {props.action === 'trade' ? (
        <Trade {...props} />
      ) : props.action === 'road' ? (
        <Road {...props} />
      ) : props.action === 'court' ? (
        <Court {...props} />
      ) : (
        <Payments {...props} />
      )}
    </div>
  );
}

function Road({ state, scenario, onDraft, selected, select }: LegacyPanelProps) {
  const name = (id: string) => provinceName(scenario, id);
  const links = scenario.provinces
    .filter((p) => state.provinces.some((s) => s.id === p.id && s.owner === state.playerRealm))
    .map((p) => ({
      ...p,
      ends: p.adjacent.filter((to) => !roadProblem(state, scenario, state.playerRealm, p.id, to)),
    }));
  const origin = useOrigin(
    selected,
    links.map((p) => p.id),
  );
  const from = links.find((p) => p.id === origin) ?? (!origin ? links[0] : undefined);
  const [picked, setPicked] = useState<{ from: string; to: string }>();
  const to = from?.ends.find((id) => picked?.from === from.id && picked.to === id) ?? from?.ends[0];
  const command: Command | undefined =
    from && to ? { type: 'BuildRoad', from: from.id, to } : undefined;
  const reason = !from
    ? 'Start in a province you rule.'
    : 'No new road here. Choose an unconnected, uncontested neighbour ruled by you or an ally.';
  useDraft(onDraft, command, command ? name(command.from) + ' → ' + name(command.to) : reason);
  return (
    <>
      <p>Connect two neighbouring provinces for trade and cheaper marches.</p>
      <LinkedChoices
        from={{
          label: 'Start province',
          value: from?.id,
          onChange: select,
          choices: links.map((p) => ({
            id: p.id,
            label: p.name + ' · ' + p.ends.length + (p.ends.length === 1 ? ' link' : ' links'),
          })),
        }}
        to={{
          label: 'End province',
          value: to,
          onChange: (id) => setPicked({ from: from!.id, to: id }),
          choices: (from?.ends ?? []).map((id) => ({
            id,
            label: name(id) + ' · ' + roadCost(scenario, from!.id, id) + ' GB',
          })),
        }}
      />
      {from && to ? (
        <div className="legacy-band legacy-route">
          <div>
            <strong>{from.name}</strong>
            <p>
              {from.terrain.replaceAll('-', ' ')} · {domainName(scenario, state.playerRealm)}
            </p>
          </div>
          <span aria-hidden="true">→</span>
          <div>
            <strong>{name(to)}</strong>
            <p>
              {scenario.provinces.find((p) => p.id === to)?.terrain.replaceAll('-', ' ')} ·{' '}
              {domainName(scenario, state.provinces.find((p) => p.id === to)?.owner)}
            </p>
          </div>
        </div>
      ) : (
        <p className="legacy-reason">{reason}</p>
      )}
      {from && !to && (
        <div className="legacy-list legacy-short">
          {from.adjacent.map((id) => (
            <p key={id}>
              <b>{name(id)}</b> · {roadProblem(state, scenario, state.playerRealm, from.id, id)}
            </p>
          ))}
        </div>
      )}
    </>
  );
}

function Trade(props: LegacyPanelProps) {
  const [view, setView] = useState<'create' | 'routes' | 'ports'>('create');
  return (
    <>
      <LegacyTabs
        tabs={[
          ['create', 'New route'],
          ['routes', 'Contracts'],
          ['ports', 'Ports'],
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'create' ? (
        <NewTrade {...props} />
      ) : (
        <Contracts {...props} ports={view === 'ports'} />
      )}
    </>
  );
}

function NewTrade({ selected, select, state, scenario, onDraft }: LegacyPanelProps) {
  const [destination, setDestination] = useState('');
  const name = (id: string) => provinceName(scenario, id);
  const guilds = state.holdings.filter(
    (h) => h.realmId === state.playerRealm && h.type === 'guild' && !h.destroyed && !h.contested,
  );
  const origin = useOrigin(
    selected,
    guilds.map((h) => h.provinceId),
  );
  const [pickedGuild, setGuild] = useState('');
  const local = guilds.filter((h) => h.provinceId === origin);
  const guild = local.find((h) => h.id === pickedGuild) ?? local[0];
  const eligible = useMemo(
    () =>
      guild
        ? scenario.provinces.filter(
            (p) =>
              !tradeProblem(state, scenario, state.playerRealm, {
                type: 'CreateTradeRoute',
                guildId: guild.id,
                destination: p.id,
              }),
          )
        : [],
    [guild, state, scenario],
  );
  const to = eligible.find((p) => p.id === destination) ?? eligible[0];
  const income = guild && to ? tradeIncome(state, guild.provinceId, to.id) : 0;
  const base: Command | undefined =
    guild && to
      ? {
          type: 'CreateTradeRoute',
          guildId: guild.id,
          destination: to.id,
        }
      : undefined;
  const bid = useBid(state, scenario, base);
  const command = base && { ...base, regencyBid: bid.value };
  const reason = !guild
    ? 'Choose your uncontested guild, even abroad.'
    : 'No route. Check road access, alliances, occupation, terrain and free capacity at both ends.';
  useDraft(
    onDraft,
    command,
    guild && to ? name(guild.provinceId) + ' → ' + to.name : reason,
    command ? '+' + income + ' GB/season if active' : undefined,
  );
  const capacity = (id: string) => routeLimit(state.provinces.find((p) => p.id === id)!.level);
  return (
    <>
      <LinkedChoices
        from={{
          label: 'Origin guild',
          value: guild?.id,
          onChange: (id) => {
            setGuild(id);
            setDestination('');
            select(guilds.find((h) => h.id === id)!.provinceId);
          },
          choices: guilds.map((h) => ({
            id: h.id,
            label: name(h.provinceId) + ' · guild ' + h.level,
          })),
        }}
        to={{
          label: 'Destination',
          value: to?.id,
          onChange: setDestination,
          choices: eligible.map((p) => ({
            id: p.id,
            label: p.name + ' · ' + tradeIncome(state, guild!.provinceId, p.id) + ' GB/season',
          })),
        }}
      />
      {guild && to ? (
        <>
          <div className="legacy-band legacy-line">
            <div>
              <strong>
                {name(guild.provinceId)} → {to.name}
              </strong>
              <p>
                Route limits {capacity(guild.provinceId)} / {capacity(to.id)}
              </p>
            </div>
            <Quantity label="RP bid" aria="Trade Regency bid" {...bid} />
          </div>
          <div className="legacy-list legacy-short">
            {tradePath(state, scenario, state.playerRealm, guild.provinceId, to.id)
              ?.map(name)
              .join(' → ')}
          </div>
        </>
      ) : (
        <>
          <p className="legacy-reason">{reason}</p>
          <p>
            Different terrain and a road through your own or allied land are required. No
            destination guild is needed.
          </p>
        </>
      )}
    </>
  );
}

function Contracts({ state, scenario, onDraft, ports }: LegacyPanelProps & { ports: boolean }) {
  const name = (id: string) => provinceName(scenario, id);
  const [routeId, setRoute] = useState('');
  const routes = state.tradeRoutes
    .map((route) => ({ route, info: inspectTradeRoute(state, scenario, route) }))
    .filter(({ info }) => !['destroyed', 'terminated'].includes(info.status))
    .sort(
      (a, b) =>
        Number(b.info.realmId === state.playerRealm) - Number(a.info.realmId === state.playerRealm),
    );
  const pick = routes.find(({ route }) => route.id === routeId) ?? routes[0];
  const own = !!pick && pick.info.realmId === state.playerRealm;
  const label = (route: (typeof state.tradeRoutes)[number]) =>
    name(route.from) + ' → ' + name(route.to);
  useDraft(
    onDraft,
    !ports && pick && own ? { type: 'EndTradeRoute', routeId: pick.route.id } : undefined,
    !ports && pick && own ? 'End ' + label(pick.route) : '',
    !ports && pick && own ? 'Lose ' + pick.info.income + ' GB/season' : undefined,
  );
  if (ports) {
    const owned = (state.ports ?? []).filter((p) => p.realmId === state.playerRealm);
    return (
      <>
        <p>Sea ports earn the province level each season. River ports earn half.</p>
        <div className="legacy-list">
          {owned.map((p) => (
            <p key={p.id}>
              {name(p.provinceId)} · {p.kind.replace('-', ' ')} · {portIncome(state, p)} GB/season
            </p>
          ))}
          {!owned.length && <p>No ports in your domain.</p>}
        </div>
      </>
    );
  }
  return (
    <>
      <LegacyPick
        label="Contract"
        value={pick?.route.id ?? ''}
        onChange={setRoute}
        items={routes.map(({ route, info }) => ({
          id: route.id,
          name: label(route) + (info.realmId === state.playerRealm ? ' · yours' : ''),
        }))}
      />
      {pick ? (
        <>
          <p className="legacy-band">
            {domainName(scenario, pick.info.realmId)} · {pick.info.status} · {pick.info.income}{' '}
            GB/season
          </p>
          {pick.info.reason && <p>{pick.info.reason}</p>}
          <p>
            {own
              ? 'Review to terminate this contract and release both endpoints.'
              : 'Only its owner may end this route.'}
          </p>
        </>
      ) : (
        <p>No established trade routes.</p>
      )}
    </>
  );
}

function Court({ state, onDraft }: LegacyPanelProps) {
  const realm = state.realms.find((r) => r.id === state.playerRealm)!;
  const current = realm.court ?? 1;
  const [level, setLevel] = useState<number>();
  const [view, setView] = useState<'court' | 'law'>('court');
  const law = view === 'law';
  const next = level !== undefined && level !== current ? COURTS[level] : undefined;
  useDraft(
    onDraft,
    law
      ? { type: 'SetLawClaims', enabled: !realm.lawClaims }
      : next
        ? { type: 'SetCourt', level: level! }
        : undefined,
    law
      ? (realm.lawClaims ? 'Disable' : 'Enable') + ' Law Claims'
      : next
        ? next.name + ' court'
        : 'Choose a new court',
    !law && next ? next.gold + ' GB/season' : undefined,
  );
  return (
    <>
      <LegacyTabs
        tabs={[
          ['court', 'Court'],
          ['law', 'Law Claims'],
        ]}
        value={view}
        onChange={setView}
      />
      {law ? (
        <>
          <p className="legacy-band">
            Law Claims are <strong>{realm.lawClaims ? 'enabled' : 'disabled'}</strong>.
          </p>
          <p>
            Use your law holdings to claim a share of local revenue. Individual provinces can be
            managed during Maintenance before taxes are collected.
          </p>
          <p>
            Review to {realm.lawClaims ? 'disable' : 'enable'} the default policy. Province choices
            take priority.
          </p>
        </>
      ) : (
        <>
          <p>
            Current court · <strong>{COURTS[current]!.name}</strong> · {COURTS[current]!.gold}{' '}
            GB/season
          </p>
          {COURTS.map(
            (court, i) =>
              i !== current && (
                <button
                  type="button"
                  className="legacy-choice"
                  key={court.name}
                  aria-pressed={i === level}
                  onClick={() => setLevel(i)}
                >
                  <span>{court.name}</span>
                  <span>{court.gold} GB/season</span>
                </button>
              ),
          )}
          <p>Maintaining a court supports diplomacy. Its cost recurs each season.</p>
        </>
      )}
    </>
  );
}

function Payments({ state, scenario, pack, onDraft }: LegacyPanelProps) {
  const [view, setView] = useState<'gift' | 'pledge' | 'end'>('gift');
  const [target, setTarget] = useState('');
  const [amount, setAmount] = useState(1);
  const current = state.playerRealm;
  const tributes = (state.tributes ?? []).filter(
    (t) => t.payer === current || t.recipient === current,
  );
  const recipients = state.realms.filter(
    (r) =>
      r.id !== current &&
      !r.eliminated &&
      r.controller !== 'passive' &&
      (view !== 'end' || tributes.some((t) => t.payer === current && t.recipient === r.id)),
  );
  const payee = recipients.find((r) => r.id === target) ?? recipients[0];
  const name = (id: string) => domainName(scenario, id);
  const cmd: Command | undefined =
    payee &&
    (view === 'gift'
      ? { type: 'TransferGold', target: payee.id, amount }
      : { type: 'SetTribute', target: payee.id, amount: view === 'end' ? 0 : amount });
  useDraft(
    onDraft,
    cmd,
    payee
      ? (view === 'gift'
          ? 'Give ' + amount + ' GB to '
          : view === 'end'
            ? 'End tribute to '
            : 'Pledge tribute to ') + name(payee.id)
      : '',
    payee && view === 'pledge' ? amount + ' GB/season' : undefined,
  );
  return (
    <>
      <LegacyTabs
        tabs={[
          ['gift', 'Gift'],
          ['pledge', 'Pledge tribute'],
          ['end', 'End tribute'],
        ]}
        value={view}
        onChange={(v) => {
          setTarget('');
          setView(v);
        }}
      />
      {payee ? (
        <>
          <RealmChoice
            pack={pack}
            scenario={scenario}
            label="Payment recipient"
            value={payee.id}
            onChange={setTarget}
            items={recipients.map((r) => ({ id: r.id, name: name(r.id) }))}
          />
          {view !== 'end' && (
            <Quantity
              label={view === 'gift' ? 'Gold Bars' : 'GB per season'}
              aria="Payment Gold Bars"
              value={amount}
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              onChange={setAmount}
            />
          )}
          <p>
            {view === 'gift'
              ? 'Cost includes the gift and the diplomatic fee.'
              : view === 'pledge'
                ? 'Replaces any existing pledge to this domain. Payment is limited by the treasury.'
                : 'Cancel further payments to this domain.'}
          </p>
        </>
      ) : (
        <p>No eligible recipients.</p>
      )}
      <div className="legacy-list legacy-short">
        {tributes.map((t) => (
          <p key={t.id}>
            {name(t.payer)} → {name(t.recipient)} · {t.amount} GB/season
          </p>
        ))}
        {!tributes.length && <p>No active tribute.</p>}
      </div>
    </>
  );
}

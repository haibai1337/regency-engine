import { useRef, useState } from 'react';
import {
  commandCost,
  dmControls,
  playerControls,
  validateCommand,
  type Campaign,
  type Command,
  type Scenario,
} from '../../../packages/core';
import { actionRound, domainActionNames, errors, season } from '../../../packages/ui/strings';
import { actionChance, usePercentageOdds } from './action-chance';
import { DiplomacyShield15 } from './DiplomacyShield15';
import { Modal } from './Modal';
import { strategicMaterials } from './StrategicArt';
import type { OriginalAssets } from './original-assets';
import './legacy-season.css';

type SeasonProps = {
  pack: OriginalAssets;
  state: Campaign;
  scenario: Scenario;
  mode: 'hold' | 'end' | 'reaction';
  homeRealm?: string;
  issue: (command: Command) => void;
  onClose: () => void;
};

function remainingSlots(state: Campaign, scenario: Scenario, homeRealm: string) {
  // The HUD may be projecting a vassal. Check the actual chain for the whole season.
  const ownership = { ...state, playerRealm: homeRealm };
  const turn = state.domainTurn;
  return state.realms.flatMap((realm) => {
    if (
      realm.eliminated ||
      realm.controller === 'passive' ||
      !playerControls(ownership, scenario, realm.id)
    )
      return [];
    const index = turn?.order.indexOf(realm.id) ?? -1;
    if (turn && index < 0) return [];
    const slots = turn ? 3 - turn.round + Number(index >= turn.cursor) : realm.actions;
    const count = Math.min(slots, realm.actions);
    const name = scenario.realms.find((r) => r.id === realm.id)?.name;
    return count ? [{ name, count }] : [];
  });
}

function examples(state: Campaign, scenario: Scenario) {
  const actor = state.playerRealm;
  const legal = (command: Command) => !validateCommand(state, scenario, actor, command);
  const owned = state.provinces.filter((p) => p.owner === actor);
  const rule = owned.find((p) => legal({ type: 'DevelopProvince', provinceId: p.id }));
  const holding = state.holdings.find(
    (h) =>
      h.realmId === actor && !h.destroyed && legal({ type: 'ImproveHolding', holdingId: h.id }),
  );
  const fort = owned.find((p) => legal({ type: 'Fortify', provinceId: p.id }));
  const province = (id: string) => scenario.provinces.find((p) => p.id === id)?.name;
  const options: string[] = [];
  if (rule) options.push('Rule Province · ' + province(rule.id));
  if (holding) options.push('Rule ' + holding.type + ' · ' + province(holding.provinceId));
  if (fort) options.push('Fortify · ' + province(fort.id));
  if ((!rule || !holding) && options.length < 3) {
    const local = new Set([
      ...owned.map((p) => p.id),
      ...state.holdings.filter((h) => h.realmId === actor && !h.destroyed).map((h) => h.provinceId),
    ]);
    const rival = state.holdings.find(
      (h) =>
        !h.destroyed &&
        h.realmId !== actor &&
        local.has(h.provinceId) &&
        legal({ type: 'ContestHolding', holdingId: h.id }),
    );
    if (rival) options.push('Contest ' + rival.type + ' · ' + province(rival.provinceId));
  }
  if (options.length < 3 && legal({ type: 'IncreaseBloodline' }))
    options.push('Increase Bloodline');
  return options;
}

type Dispute = NonNullable<Campaign['pendingDomainAction']>;

function describeTarget(state: Campaign, scenario: Scenario, pending: Dispute) {
  const check = pending.checks[pending.index]!;
  const cmd = pending.command;
  const realm = (id: string) => scenario.realms.find((r) => r.id === id)?.name;
  const location = (id: string) => scenario.provinces.find((p) => p.id === id)?.name;
  const here = location(check.provinceId);
  const holding = (id: string) => {
    const h = state.holdings.find((item) => item.id === id);
    return h
      ? realm(h.realmId) + ' · ' + h.type + ' ' + h.level + ' in ' + location(h.provinceId)
      : 'Unknown holding';
  };
  switch (cmd.type) {
    case 'ProposeTreaty': {
      const title = {
        pact: 'Permissive alliance',
        alliance: 'Full alliance',
        vassal: 'Vassalage',
        peace: 'Peace',
        war: 'War',
      }[cmd.kind];
      return [
        title + ' with ' + realm(cmd.target),
        cmd.offerGold && 'Offers ' + cmd.offerGold + ' GB',
        cmd.demandGold && 'Demands ' + cmd.demandGold + ' GB',
        cmd.offerTribute && 'Offers ' + cmd.offerTribute + ' GB per season',
        cmd.demandTribute && 'Demands ' + cmd.demandTribute + ' GB per season',
        cmd.offerProvince && 'Offers ' + location(cmd.offerProvince),
        cmd.demandProvince && 'Demands ' + location(cmd.demandProvince),
        cmd.offerHolding && 'Offers ' + holding(cmd.offerHolding),
        cmd.demandHolding && 'Demands ' + holding(cmd.demandHolding),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    case 'Agitate':
      return (
        (cmd.targets[pending.index]?.direction === 'raise' ? 'Raise' : 'Lower') +
        ' loyalty in ' +
        here
      );
    case 'ForgeLeyLine':
      return (
        here + ' → ' + location(state.holdings.find((h) => h.id === cmd.toHoldingId)!.provinceId)
      );
    case 'CreateTradeRoute':
      return here + ' → ' + location(cmd.destination);
    case 'CreateHolding':
      return cmd.holdingType + ' in ' + here;
    default:
      return check.holdingId ? holding(check.holdingId) : here;
  }
}

function Reaction({
  state,
  scenario,
  pending,
  issue,
}: Pick<SeasonProps, 'state' | 'scenario' | 'issue'> & { pending: Dispute }) {
  const [bid, setBid] = useState(0);
  const percent = usePercentageOdds();
  const check = pending.checks[pending.index]!;
  const defend = pending.stage === 'defend';
  const defense = pending.opposition.reduce((n, o) => n + o.regency, 0);
  const threshold = check.threshold + defense - pending.extraRegency;
  const chance = (extra: number) => actionChance(threshold + (defend ? extra : -extra), percent);
  const realm = (id: string) => scenario.realms.find((r) => r.id === id)?.name;
  const actor = pending.actor;
  const payer = pending.responseRealm ?? (defend ? state.playerRealm : actor);
  const reserve = state.realms.find((r) => r.id === payer)!.regency;
  const max = Math.min(10000, reserve);
  const cost = commandCost(state, scenario, pending.command, actor);
  const command: Command = { type: 'RespondDomainAction', regency: bid };
  const error = validateCommand(state, scenario, payer, command);
  const action = domainActionNames[pending.command.type] ?? 'Diplomacy';
  return (
    <>
      <div className="legacy-season-detail" aria-label="Contested order">
        <h3>
          {realm(actor)} · {action}
        </h3>
        <p>
          <b>{describeTarget(state, scenario, pending)}</b>
          {pending.checks.length > 1 &&
            ' · Target ' + (pending.index + 1) + ' of ' + pending.checks.length}
        </p>
        <p>
          Order paid ·{' '}
          {dmControls(state, actor) ? '0 GB · 0 RP' : cost.gold + ' GB · ' + cost.regency + ' RP'}
          {' · '}
          {pending.actions} {pending.actions === 1 ? 'action' : 'actions'}
          {pending.extraRegency > 0 && ' · Counterbid +' + pending.extraRegency + ' RP'}
        </p>
        <p>
          Opposition ·{' '}
          {pending.opposition.length
            ? pending.opposition.map((o) => realm(o.realmId) + ' ' + o.regency + ' RP').join(' · ')
            : 'No bids yet'}
        </p>
      </div>
      <p>
        {defend
          ? 'Defend your domain. Each RP raises the roll needed by ' + realm(actor) + ' by one.'
          : 'Counter the opposition. Each RP lowers the roll you need by one.'}{' '}
        A new bid may draw another response.
      </p>
      <div className="legacy-season-bid">
        <label htmlFor="legacy-response">Additional RP</label>
        <input
          id="legacy-response"
          type="number"
          min={0}
          max={max}
          step={1}
          value={bid}
          onChange={(event) =>
            setBid(Math.min(max, Math.max(0, Math.floor(Number(event.target.value) || 0))))
          }
        />
        <span>{dmControls(state, payer) ? 'DM · No debit' : reserve - bid + ' RP left'}</span>
      </div>
      <p className="legacy-season-chance" aria-live="polite">
        Chance of success for {realm(actor)} · {chance(0)}
        {bid > 0 && ' → ' + chance(bid)}
      </p>
      {error && <p role="alert">{error.detail ?? errors[error.code]}</p>}
      <p>
        {state.domainTurn?.endingSeason
          ? 'Season end is paused. Closing keeps the decision pending.'
          : 'Bidding costs no domain action. Closing keeps the decision pending.'}
      </p>
      <footer>
        <button
          onClick={(event) => {
            if (event.detail < 2) issue({ type: 'RespondDomainAction', regency: 0 });
          }}
        >
          Pass · 0 RP
        </button>
        <button
          disabled={!bid || !!error}
          title={!bid ? 'Enter a positive bid or pass.' : undefined}
          onClick={(event) => {
            if (event.detail < 2) issue(command);
          }}
        >
          Commit {bid} RP
        </button>
      </footer>
    </>
  );
}

function Forfeit({
  state,
  scenario,
  mode,
  homeRealm = state.playerRealm,
  issue,
  onClose,
}: Omit<SeasonProps, 'pack'>) {
  const end = mode === 'end';
  const slots = remainingSlots(state, scenario, homeRealm);
  const remaining = slots.reduce((n, slot) => n + slot.count, 0);
  const count = end ? remaining : 1;
  const actions = examples(state, scenario);
  const command: Command = { type: end ? 'EndTurn' : 'HoldAction' };
  const error = validateCommand(
    { ...state, playerRealm: homeRealm },
    scenario,
    state.playerRealm,
    command,
  );
  return (
    <>
      <div className="legacy-season-detail">
        <h3>
          Give up {count} {count === 1 ? 'opportunity' : 'opportunities'}
          {end ? ' this season' : ' this round'}?
        </h3>
        {end && slots.length > 1 && (
          <p>{slots.map((slot) => slot.name + ' · ' + slot.count).join('  /  ')}</p>
        )}
        <p>
          {end
            ? 'All remaining actions for the domains you command will be passed. You can still answer regency challenges.'
            : remaining > 1
              ? 'Let the next ruler act. You keep your later opportunities.'
              : 'This is the last opportunity for the domains you command this season.'}
        </p>
        {end && state.pendingEvents.some((event) => event.realmId === state.playerRealm) && (
          <p>Unanswered petitions will be declined.</p>
        )}
      </div>
      {!!actions.length && (
        <section>
          <h4>Available now</h4>
          <ul>
            {actions.map((example) => (
              <li key={example}>{example}</li>
            ))}
          </ul>
        </section>
      )}
      <p>{error ? (error.detail ?? errors[error.code]) : 'Passing costs no GB or RP.'}</p>
      <footer>
        <button onClick={onClose}>Keep Playing</button>
        <button disabled={!!error} onClick={() => issue(command)}>
          {end ? 'End season' : 'Hold Action'}
        </button>
      </footer>
    </>
  );
}

export function LegacySeason(props: SeasonProps) {
  const { pack, state, scenario, mode, issue, onClose } = props;
  const sent = useRef(false);
  const submit = (command: Command) => {
    if (sent.current) return;
    sent.current = true;
    onClose();
    issue(command);
  };
  const pending = state.pendingDomainAction;
  if ((mode === 'reaction') !== !!pending) return null;
  const realm = state.realms.find((r) => r.id === state.playerRealm)!;
  const def = scenario.realms.find((r) => r.id === state.playerRealm)!;
  const index = def.original?.index;
  return (
    <Modal
      title={pending ? 'Regency opposition' : mode === 'end' ? 'End season' : 'Hold Action'}
      className="legacy-season"
      onClose={onClose}
      style={strategicMaterials(pack)}
    >
      <header>
        <DiplomacyShield15 pack={pack} index={typeof index === 'number' ? index : undefined} />
        <div>
          <strong>{def.name}</strong> · {season(state.turn)} · Round {actionRound(state)} of 3
          <div>
            {realm.treasury} GB · {realm.regency} RP
          </div>
        </div>
      </header>
      {pending ? (
        <Reaction state={state} scenario={scenario} pending={pending} issue={submit} />
      ) : (
        <Forfeit {...props} issue={submit} />
      )}
    </Modal>
  );
}

import { useCallback, useRef, useState } from 'react';
import {
  bloodlineStrength,
  forecast,
  rulingRegent,
  victoryScore,
  type Campaign,
  type Command,
  type Scenario,
} from '../../../packages/core';
import { season, signed, playerJournal } from '../../../packages/ui/strings';
import { SierraActionFrame, type SierraActionControl } from './SierraActionFrame';
import { LegacyProvince } from './LegacyProvince';
import { legacyLine, panelName, previewOrder, type Panel, type Receipt } from './legacy-orders';
import { actionChance, usePercentageOdds } from './action-chance';
import { EconomyCouncil } from './EconomyCouncil';
import { MagicCouncil } from './MagicCouncil';
import { MilitaryCouncil } from './MilitaryCouncil';
import { DiplomacyCouncil } from './DiplomacyCouncil';
import { CharacterPortrait } from './CharacterPortrait';
import type { OriginalAssets } from './original-assets';
export type { Panel } from './legacy-orders';

interface Props {
  pack: OriginalAssets;
  state: Campaign;
  scenario: Scenario;
  panel: Panel;
  selected: string;
  select: (id: string) => void;
  armyId?: string;
  open: (id: Panel) => void;
  close: () => void;
  back?: () => void;
  onPick: () => void;
  picking: boolean;
  onIssue: (command: Command, label: string) => void;
  receipt?: Receipt;
  onReturn: () => void;
  onReact: () => void;
  observeOnly?: boolean;
}

function Ledger({ panel, state: s, scenario: sc, pack, open }: Props) {
  const id = s.playerRealm;
  const realm = sc.realms.find((r) => r.id === id)!;
  const regent = rulingRegent(sc, id, s)!;
  const income = forecast(s, sc, id);
  const recent = s.reports.filter((r) => r.realmId === id).at(-1);
  if (panel === 'chronicle')
    return (
      <div className="legacy-journal">
        {playerJournal(s)
          .slice()
          .reverse()
          .map((entry, index) => (
            <article key={index}>
              <strong>{season(entry.turn)}</strong>
              <p>{legacyLine(entry, sc, pack.eventReports)}</p>
            </article>
          ))}
      </div>
    );
  if (panel === 'realm')
    return (
      <div className="legacy-panel">
        <div className="legacy-ruler">
          <CharacterPortrait pack={pack} state={s} character={regent} />
          <div>
            <h3>{regent.name}</h3>
            <p>
              {regent.class} · {regent.bloodline.derivation} bloodline · Strength{' '}
              {bloodlineStrength(s, sc, id)}
            </p>
            <p>
              {realm.name} · {s.ruleset === 'CLASSIC' ? 'Seasonal wars' : 'Persistent wars'}
            </p>
          </div>
        </div>
        <div className="legacy-links">
          {(['bloodline', 'court', 'treasury', 'gift', 'fealty', 'tax', 'chronicle'] as const).map(
            (key) => (
              <button key={key} onClick={() => open(key)}>
                {panelName(key)}
              </button>
            ),
          )}
        </div>
        <h3>
          Empire points · {victoryScore(s, sc, id)} / {s.victoryTarget ?? sc.victory.target}
        </h3>
        <p>Gain the Iron Throne through sovereignty, fealty and alliances.</p>
        <p>
          {s.provinces.filter((p) => p.owner === id).length} provinces ·{' '}
          {s.holdings.filter((h) => h.realmId === id && !h.destroyed).length} holdings
        </p>
      </div>
    );
  return (
    <div className="legacy-panel">
      <div className="legacy-links">
        {(['court', 'gift', 'fealty', 'tax'] as const).map((id) => (
          <button key={id} onClick={() => open(id)}>
            {panelName(id)}
          </button>
        ))}
      </div>
      <table className="legacy-table">
        <thead>
          <tr>
            <th>Seasonal accounts</th>
            <th>Forecast</th>
            <th>{recent ? season(recent.turn) : 'No closed accounts'}</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['Province taxes', 'taxes'],
              ['Guilds & temples', 'holdings'],
              ['Trade', 'trade'],
              ['Law Claims', 'lawClaims'],
              ['Tribute received', 'tributeIn'],
              ['Tribute paid', 'tributeOut'],
              ['Domain upkeep', 'maintenance'],
              ['Military upkeep', 'military'],
              ['Net income', 'net'],
              ['Regency', 'regency'],
            ] as const
          ).map(([name, key]) => (
            <tr key={key}>
              <th>{name}</th>
              <td>
                {Number((income[key] ?? 0).toFixed(2))} {key === 'regency' ? 'RP' : 'GB'}
              </td>
              <td>{recent ? (recent[key] ?? 0) + (key === 'regency' ? ' RP' : ' GB') : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Domain upkeep includes administration {income.administration}, forts {income.forts},
        occupation {income.occupation}, court {income.court} and salaries{' '}
        {income.lieutenantSalaries ?? 0} GB.
      </p>
      {recent && (
        <p>
          Closed treasury {recent.opening} → {recent.closing} GB ({signed(recent.net)}). Unpaid{' '}
          {recent.unpaid ?? 0} GB · Payroll {recent.regencyUpkeep ?? 0} RP · Fealty +
          {recent.regencyTributeIn ?? 0} / −{recent.regencyTributeOut ?? 0} RP.
        </p>
      )}
    </div>
  );
}

function Result({ receipt: r }: { receipt: Receipt }) {
  return (
    <section className="legacy-result" role="status" data-testid="legacy-result">
      <h3>{r.label}</h3>
      {r.lines.map((line, i) => (
        <article key={i}>
          <strong className={(r.defending ? !line.success : line.success) ? 'won' : 'lost'}>
            {r.initiator
              ? r.initiator + (line.success ? ' succeeded' : ' failed')
              : line.success
                ? 'Success'
                : 'Failure'}{' '}
            · {line.title}
          </strong>
          <p>{line.detail}</p>
        </article>
      ))}
      {r.waiting && <p>Awaiting a regency response. The order has been paid for.</p>}
      <p>
        <b>
          {r.realm} paid{r.initiator && ' for this response'}
        </b>{' '}
        · {r.cost.gold} GB · {r.cost.regency} RP · {r.cost.actions} action
        {r.cost.actions === 1 ? '' : 's'}
      </p>
    </section>
  );
}

type Draft = { command?: Command; label: string; commitment?: string };
export function Sidebar(props: Props) {
  const {
    state,
    scenario,
    pack,
    selected,
    panel,
    select,
    open,
    picking,
    close,
    onPick,
    receipt,
    onIssue,
    onReact,
    onReturn,
    back,
  } = props;
  const [draft, setDraft] = useState<Draft>({ label: '' });
  const [review, setReview] = useState<Draft>();
  const submitted = useRef(false);
  const percent = usePercentageOdds();
  const onDraft = useCallback(
    (command: Command | undefined, label: string, commitment?: string) => {
      setDraft({ command, label, commitment });
      setReview(undefined);
    },
    [],
  );
  const body = { state, scenario, pack, selected, select, action: panel, onDraft };
  const command = draft.command;
  const quote = command && !receipt ? previewOrder(state, scenario, command) : undefined;
  const checking = !!review && review === draft;
  const realm = state.realms.find((r) => r.id === state.playerRealm)!;
  const ledger = ['realm', 'chronicle', 'treasury'].includes(panel);
  const inspect = ledger || panel === 'province';
  const canPick =
    !['military', 'court', 'bloodline', 'fealty', 'diplomacy', 'war', 'gift'].includes(panel) &&
    !ledger;
  const alert = props.observeOnly ? 'Orders are paused during observation.' : quote?.problem;
  const title = receipt
    ? 'Order Result'
    : panel === 'province'
      ? scenario.provinces.find((p) => p.id === selected)!.name
      : panelName(panel);
  const commit = () => {
    if (!command || !checking || submitted.current || alert) return;
    submitted.current = true;
    onIssue(command, draft.label);
  };
  const cancel = checking ? () => setReview(undefined) : (back ?? close);
  const mapButton = { label: 'Choose on map', onClick: onPick };
  const done = { label: 'Done', onClick: close };
  const buttons: [SierraActionControl, SierraActionControl, SierraActionControl] = receipt
    ? [
        { label: 'Chronicle', onClick: () => open('chronicle') },
        state.pendingDomainAction
          ? { label: 'Respond', onClick: onReact }
          : {
              label: 'Orders',
              onClick: onReturn,
              disabled: !!props.observeOnly || state.seasonFlow?.phase !== 'actions',
            },
        done,
      ]
    : inspect
      ? [
          {
            label: back ? 'Back' : panel === 'realm' ? 'Treasury' : 'Realm',
            onClick: back ?? (() => open(panel === 'realm' ? 'treasury' : 'realm')),
          },
          canPick
            ? mapButton
            : {
                label: panel === 'chronicle' ? 'Treasury' : 'Chronicle',
                onClick: () => open(panel === 'chronicle' ? 'treasury' : 'chronicle'),
              },
          done,
        ]
      : [
          { label: checking ? 'Edit choices' : back ? 'Back' : 'Cancel', onClick: cancel },
          {
            label: checking ? 'Issue Order' : 'Review Order',
            onClick: checking ? commit : () => setReview(draft),
            disabled: !!alert || !command,
            title: alert || (!command ? draft.label : undefined),
          },
          canPick && !checking ? mapButton : done,
        ];
  return (
    <section
      className="legacy-window"
      data-stage={receipt ? 'result' : checking ? 'review' : 'draft'}
      aria-label={title + ' window'}
      hidden={picking}
      onClickCapture={(event) => {
        // Review and Issue occupy the same position. Require a separate gesture.
        if (event.detail > 1 && (event.target as Element).closest('.sierra-action-button'))
          event.stopPropagation();
      }}
    >
      <SierraActionFrame
        pack={pack}
        title={title}
        onClose={checking ? cancel : close}
        buttons={buttons}
        testId="legacy-frame"
        contentKey={title + (picking ? 'map' : checking ? 'review' : 'draft')}
        resources={
          <div className="legacy-local">
            <b>{scenario.realms.find((r) => r.id === realm.id)?.name}</b>
            <span>
              {realm.treasury} GB · {realm.regency} RP · {realm.actions}{' '}
              {realm.actions === 1 ? 'action' : 'actions'}
            </span>
          </div>
        }
        summary={
          quote && (
            <div className="legacy-price">
              {alert && <div role="alert">{alert}</div>}
              {draft.commitment && <div>{draft.commitment}</div>}
              {!!quote.checks.length && (
                <div>
                  <b>Chance</b> ·{' '}
                  {quote.checks.length > 4
                    ? 'See individual checks in review'
                    : quote.checks.map((c) => actionChance(c.threshold, percent)).join(' / ')}
                  {quote.checks.some((c) => c.opponents.length > 0) && ' before opposition'}
                </div>
              )}
              <div>
                <b>Cost</b> · {quote.cost.gold} GB · {quote.cost.regency} RP · {quote.cost.actions}{' '}
                action{quote.cost.actions === 1 ? '' : 's'}
              </div>
            </div>
          )
        }
      >
        {receipt ? (
          <Result receipt={receipt} />
        ) : (
          <>
            <div hidden={checking}>
              {ledger ? (
                <Ledger {...props} />
              ) : ['military', 'muster'].includes(panel) ? (
                <MilitaryCouncil {...body} armyId={props.armyId} />
              ) : ['magic', 'ley', 'bloodline'].includes(panel) ? (
                <MagicCouncil {...body} />
              ) : ['diplomacy', 'war', 'fealty'].includes(panel) ? (
                <DiplomacyCouncil {...body} />
              ) : ['court', 'road', 'trade', 'gift'].includes(panel) ? (
                <EconomyCouncil {...body} />
              ) : (
                <LegacyProvince {...body} open={open} />
              )}
            </div>
            {checking && (
              <section className="legacy-review">
                <h3>{draft.label}</h3>
                {quote?.checks.map((c, index) => (
                  <p key={index}>
                    {scenario.provinces.find((p) => p.id === c.provinceId)?.name}
                    {c.holdingId && ' · ' + state.holdings.find((h) => h.id === c.holdingId)?.type}
                    {' · ' + actionChance(c.threshold, percent)}
                    {!!c.opponents.length &&
                      ' · May be opposed by ' +
                        c.opponents
                          .map((id) => scenario.realms.find((r) => r.id === id)?.name)
                          .join(', ')}
                  </p>
                ))}
                {!!quote?.checks.length && <p>Costs are spent even if the order fails.</p>}
                <p>Issue this order for {scenario.realms.find((r) => r.id === realm.id)?.name}?</p>
              </section>
            )}
          </>
        )}
      </SierraActionFrame>
    </section>
  );
}

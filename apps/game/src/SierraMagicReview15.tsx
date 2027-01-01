import { actionChance, checkResult, usePercentageOdds } from './action-chance';
import { actionThreshold15, type DevelopmentOrder15, formatGold, formatRegency, goldUnits, orderSpend15, playerControls, type DevelopmentQuote15 } from '../../../packages/core';
import { assetName15, otherResponders15, provinceName15 } from './sierra-navigation15';
import {
  SierraPending15,
  type ActionProps15,
  type SierraOrderFlow15,
} from './SierraOrderWorkflow15';
import { IntelligenceReports15 } from './IntelligenceReports15';
import { summonConsequences15 } from './magic-commerce-ui15';

export function MagicQuote15({
  props,
  quote: q,
  order,
}: {
  props: ActionProps15;
  quote: DevelopmentQuote15 & { funded?: boolean };
  order: DevelopmentOrder15;
}) {
  const percent = usePercentageOdds();
  const x = q.extension;
  if (x?.kind === 'cast' && x.effect === 'alchemy' && !playerControls(props.state, props.scenario, q.realmId))
    return null;
  return (
    <section className="sierra-magic-quote" aria-label="Order costs and requirements">
      <p>
        <strong>
          {formatGold(q.gold)} · {formatRegency(q.rp)}
        </strong>{' '}
        · standard {q.standard ? 1 : 0} · personal {q.personal ? 1 : 0} · Court{' '}
        {q.courtSlots.length}
      </p>
      {q.funded === false && (
        <p role="alert">Available Treasury / Regency does not cover this order.</p>
      )}
      {x && (x.kind === 'ley' || x.kind === 'trade') && (
        <>
          <p>Directed path: {x.path.map((id) => provinceName15(props.scenario, id)).join(' → ')}</p>
          {x.kind === 'ley' && <p>Distance: {x.distance} province connection(s).</p>}
          {q.targets.map((t) => (
            <p key={t.provinceId}>
              Attempt in {provinceName15(props.scenario, t.provinceId)} · {actionChance(actionThreshold15(order, q, t), percent)} before responses. Responding realms: {otherResponders15(t, q.realmId).length}.
            </p>
          ))}
        </>
      )}
      {x?.kind === 'cast' && (
        <>
          <p>
            Caster level {x.casterLevel} ·{' '}
            {props.scenario.spells.find((sp) => sp.id === x.spellId)?.holding === 'temple'
              ? 'Temple'
              : 'Source'}{' '}
            {x.access.level} at {provinceName15(props.scenario, x.access.provinceId)}.
          </p>
          <p>
            Access: {x.access.path.map((id) => provinceName15(props.scenario, id)).join(' → ')} ·{' '}
            {x.access.leyIds.length} ley line(s).
          </p>
          <p>
            Spell {formatRegency(x.baseRP)} + access / resistance {formatRegency(x.extraRP)}.
          </p>
          <p>Provinces: {x.targets.map((id) => provinceName15(props.scenario, id)).join(', ')}.</p>
          {!!x.unitIds.length && (
            <p>
              Units:{' '}
              {x.unitIds.map((id) => assetName15(props.state, props.scenario, id)).join(', ')}.
            </p>
          )}
          {x.output > 0n && <p>Alchemy produces {formatGold(x.output)}.</p>}
          {x.provinceRP?.map((p) => (
            <p key={p.provinceId}>
              {provinceName15(props.scenario, p.provinceId)}: {formatRegency(p.points)}.
            </p>
          ))}
          {x.units15?.map((u) => (
            <p key={u.type}>
              Raise {u.count} × {props.scenario.units.find((t) => t.id === u.type)?.name ?? 'unit'}.
            </p>
          ))}
          {x.units15 && <p>{summonConsequences15(props.scenario, x.summonGrievanceRealmId)}</p>}
          {x.transport15 && (
            <p>
              Destination: {provinceName15(props.scenario, x.transport15.destinationId)} · distance{' '}
              {x.transport15.distance} · {x.transport15.unwilling ? 'unwilling' : 'willing'} ·{' '}
              {x.transport15.itemInstanceId ? 'one Staff charge' : 'ordinary casting'}
              {x.transport15.engagement ? ' · pending engagement' : ''}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function MagicProgress15({
  props,
  flow,
}: {
  props: ActionProps15;
  flow: SierraOrderFlow15;
}) {
  const percent = usePercentageOdds();
  const o = flow.pending ?? flow.result;
  if (!o) return null;
  const alchemy = o.quote.extension?.kind === 'cast' && o.quote.extension.effect === 'alchemy';
  const privateCast = alchemy && !playerControls(props.state, props.scenario, o.authorization.realmId);
  const produced = alchemy && !privateCast && o.execution?.kind === 'spell' ? o.execution.output : undefined;
  const spent = orderSpend15(o);
  const net = produced !== undefined ? goldUnits(produced - spent.gold) : undefined;
  return (
    <>
      {net === undefined && <MagicQuote15 props={props} quote={o.quote} order={o.order} />}
      {flow.pending ? (
        <SierraPending15 props={props} flow={flow} />
      ) : (
        <section role="status" className="sierra-action-result" style={alchemy ? { overflowWrap: 'anywhere' } : undefined}>
          <h3>
            {o.status === 'released'
              ? 'Order cancelled'
              : o.results.some((r) => !r.success)
                ? 'Attempt failed'
                : 'Action completed'}
          </h3>
          {!privateCast && <p>
            {o.status === 'released'
              ? 'Reservation released; no attempt executed.'
              : `Attempt paid: ${formatGold(alchemy ? spent.gold : o.quote.gold)} · ${formatRegency(spent.rp)}.`}
          </p>}
          {produced !== undefined && net !== undefined && (
            <p>Gold produced {formatGold(produced)} · Net Treasury change {net > 0n ? '+' : ''}{formatGold(net)}</p>
          )}
          {o.results.map((r, i) => (
            <p key={i}>
              {provinceName15(props.scenario, r.provinceId)}: {r.success ? 'success' : 'failure'} ·
              {checkResult(r, percent)}.
            </p>
          ))}
          {o.execution && o.quote.extension?.kind === 'cast' &&
            ['bless-land', 'blight'].includes(o.quote.extension.effect) &&
            o.execution.assetIds.length < o.quote.extension.targets.length && (
              <p>Opposing magic neutralized in {o.quote.extension.targets.length - o.execution.assetIds.length} province(s). No new enchantment there.</p>
            )}
          {o.execution && (
            <p>
              {o.execution.kind === 'trade'
                ? 'Contract'
                : o.execution.kind === 'ley'
                  ? 'Ley line'
                  : 'Result'}{' '}
              recorded:{' '}
              {o.execution.assetIds.length
                ? o.execution.assetIds
                    .map((id) =>
                      assetName15(props.state, props.scenario, id) === 'Domain obligation'
                        ? id
                        : assetName15(props.state, props.scenario, id),
                    )
                    .join(', ')
                : 'immediate effect'}
              .
            </p>
          )}
          {o.order.kind === 'cast-realm' && o.order.spellId === 'scry' && (
            <IntelligenceReports15
              state={props.state}
              scenario={props.scenario}
              realmId={flow.realm}
            />
          )}
        </section>
      )}
    </>
  );
}

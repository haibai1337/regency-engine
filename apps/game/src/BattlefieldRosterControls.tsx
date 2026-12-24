import type { BattlefieldView } from '../../../packages/rendering/battlefield-view';
import type { RosterOptions } from '../../../packages/rendering/battlefield-roster';

const actions: Record<string, string> = {
  S: 'Stand',
  M: 'March',
  A: 'Attack',
  D: 'Defend',
  F: 'Alternate',
  W: 'Walk study',
  X: 'Fall → dead',
  Z: 'Dead',
};
const directions = ['0', '3 flipped', '5 flipped', '7 flipped', '9', '7', '5', '3'];

export function BattlefieldRosterControls({
  info,
  view,
}: {
  info: ReturnType<BattlefieldView['rosterInfo']>;
  view: BattlefieldView | null;
}) {
  const update = (changes: Partial<RosterOptions>) => void view?.setRoster(changes);
  const p = info.profiles.find((item) => item.icon === info.icon);
  if (!p)
    return (
      <section role="status">
        {info.message}
        {!info.loading && <button onClick={() => update({})}>Retry</button>}
      </section>
    );
  const choose = async (icon: number) => {
    await view?.setRoster({ icon });
    if (info.layout === 'single' || info.layout === 'pair') view?.rosterCloseup();
  };
  const layout = async (choice: RosterOptions['layout']) => {
    await view?.setRoster({ layout: choice });
    if (choice === 'stress') view?.resetCamera();
    else if (choice === 'single' || choice === 'pair') view?.rosterCloseup();
    else view?.rosterFormation();
  };
  const realm = (field: 'realm' | 'opponent', label: string) => {
    const owner = info.realms.find((r) => r.id === info[field]);
    return (
      <label>
        {label}
        <span
          className="bf-livery"
          style={{ background: owner?.cloth, borderColor: owner?.trim }}
        />
        <select
          aria-label={label}
          value={info[field]}
          onChange={(e) => update({ [field]: Number(e.target.value) })}
        >
          {info.realms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
    );
  };
  const step = (amount: number) =>
    view?.setRosterFrame((info.frame + amount + info.frameCount) % info.frameCount);
  return (
    <section className="bf-unit-art">
      <h2>
        Unit roster{' '}
        <small>
          {p.icon} / {info.profiles.length}
        </small>
      </h2>
      <fieldset disabled={info.loading}>
        <select
          aria-label="Military profile"
          value={info.icon}
          onChange={(e) => void choose(Number(e.target.value))}
        >
          {info.profiles.map((unit) => (
            <option key={unit.id} value={unit.icon}>
              {String(unit.icon).padStart(2, '0')} · {unit.title} · {unit.nativeType}
            </option>
          ))}
        </select>
        <div className="bf-profile-buttons bf-unit-materials">
          <button
            aria-pressed={info.material === 'original'}
            onClick={() => update({ material: 'original' })}
          >
            Original
          </button>
          <button
            aria-pressed={info.material === 'candidate'}
            onClick={() => update({ material: 'candidate' })}
          >
            Previous HD
          </button>
          <button
            aria-pressed={info.material === 'cards'}
            title="BattleCard HD with Original fallback"
            onClick={() => update({ material: 'cards' })}
          >
            BattleCard
          </button>
        </div>
        <label>
          Action
          <select value={info.action} onChange={(e) => update({ action: e.target.value })}>
            {Object.entries(actions)
              .filter(([a]) => p.clips[a + '0'])
              .map(([a, name]) => (
                <option key={a} value={a}>
                  {a} · {name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Direction
          <select
            disabled={!p.clips[info.action + '3']}
            value={p.clips[info.action + '3'] ? info.direction : '0'}
            onChange={(e) =>
              update({ direction: e.target.value === 'camera' ? 'camera' : Number(e.target.value) })
            }
          >
            <option value="camera">Follow camera</option>
            {directions.map((d, i) => (
              <option key={d} value={i}>
                View {d}
              </option>
            ))}
          </select>
        </label>
        <div className="bf-steps">
          <button disabled={!info.frameCount} aria-label="Previous frame" onClick={() => step(-1)}>
            ‹
          </button>
          <input
            aria-label="Roster frame"
            type="range"
            min={0}
            max={Math.max(info.frameCount - 1, 0)}
            value={info.frame}
            onChange={(e) => view?.setRosterFrame(Number(e.target.value))}
          />
          <button disabled={!info.frameCount} aria-label="Next frame" onClick={() => step(1)}>
            ›
          </button>
        </div>
        <div className="bf-pose">
          Frame {info.frame + 1} / {info.frameCount} · {info.frameMs} ms
          {info.action === 'X' && (
            <button
              onClick={() => {
                view?.setRosterFrame(0);
                view?.setPaused(false);
              }}
            >
              Replay
            </button>
          )}
        </div>
        <label>
          Layout
          <select
            value={info.layout}
            onChange={(e) => void layout(e.target.value as RosterOptions['layout'])}
          >
            <option value="single">Single figure</option>
            <option value="pair">Two realms</option>
            <option value="formation">
              Ranks · {p.formation.rows} × {p.formation.columns}
            </option>
            <option value="mixed">Opposing ranks</option>
            <option value="stress">450 figures</option>
          </select>
        </label>
        {realm('realm', 'Realm')}
        {['pair', 'mixed', 'stress'].includes(info.layout) && realm('opponent', 'Opponent')}
        <div className="bf-profile-buttons">
          <button onClick={() => view?.rosterCloseup()}>Close-up</button>
          <button onClick={() => view?.rosterFormation()}>Formation</button>
        </div>
      </fieldset>
      <div role="status">
        {info.loading
          ? info.message
          : [
              info.method === 'painted'
                ? info.material === 'cards' ? 'BattleCard' : 'Painted'
                : info.method === 'restored'
                  ? 'Restored'
                  : info.material !== 'original'
                    ? 'Original fallback'
                    : 'Original',
              info.view + (info.mirror ? ' flipped' : ''),
              info.enhanced + ' HD / ' + info.original + ' native',
            ].join(' · ')}
      </div>
      <small>
        {p.id} · {p.artStem} ·{' '}
        {info.material === 'candidate' ? 'Previous HD · review only'
          : info.material === 'original' ? 'Roster battle & eligible campaign battles'
          : info.cardViews.length ? 'Packed views ' + info.cardViews.join(', ')
            : 'No BattleCard views listed'}
      </small>
    </section>
  );
}

import type { BattlefieldView } from '../../../packages/rendering/battlefield-view';
import { useState } from 'react';

export function BattlefieldArcherControls({
  view,
  info,
}: {
  view: BattlefieldView | null;
  info: ReturnType<BattlefieldView['archerInfo']>;
}) {
  const count = { S: 1, M: 9, A: 17, X: 9, Z: 1 }[info.action];
  const model = info.material === 'model';
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const downloadModel = async () => {
    if (!view || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const data = await view.exportArcherModel();
      const url = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `birthright-${info.equipment}-archer-trial.glb`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(String(error));
    } finally {
      setExporting(false);
    }
  };
  return (
    <section className="bf-archer-controls" aria-label="Archer asset trial">
      <h2>Anuirean archer · HD trial</h2>
      <div className="bf-profile-buttons">
        <button
          aria-pressed={info.material === 'original'}
          onClick={() => void view?.setArcherMaterial('original')}
        >
          Original art
        </button>
        <button
          aria-pressed={info.material === 'candidate'}
          onClick={() => void view?.setArcherMaterial('candidate')}
        >
          HD candidate
        </button>
        <button aria-pressed={model} onClick={() => void view?.setArcherMaterial('model')}>
          3D archer
        </button>
      </div>
      <p className="bf-trial-status" role="status">
        {info.message}
      </p>
      {info.material === 'candidate' && (
        <small>Neutral cloth and trim; realm colors come later.</small>
      )}
      {model && (
        <>
          <label>
            Equipment{' '}
            <select
              aria-label="3D archer equipment"
              value={info.equipment}
              onChange={(e) =>
                void view?.setArcherEquipment(e.target.value as 'ordinary' | 'elite')
              }
            >
              <option value="ordinary">Ordinary archer</option>
              <option value="elite">Elite archer</option>
            </select>
          </label>
          <div className="bf-profile-buttons">
            <label>
              Cloth{' '}
              <input
                aria-label="3D realm cloth"
                type="color"
                value={info.realmCloth}
                onChange={(e) => view?.setArcherRealmColors(e.target.value, info.realmTrim)}
              />
            </label>
            <label>
              Trim{' '}
              <input
                aria-label="3D realm trim"
                type="color"
                value={info.realmTrim}
                onChange={(e) => view?.setArcherRealmColors(info.realmCloth, e.target.value)}
              />
            </label>
          </div>
          <div className="bf-profile-buttons">
            <button onClick={() => view?.archerModelCloseup()}>3D three-quarter</button>
            <button disabled={exporting} onClick={() => void downloadModel()}>
              {exporting ? 'Exporting…' : 'Download GLB'}
            </button>
          </div>
          {exportError && <small role="alert">{exportError}</small>}
        </>
      )}
      <label>
        Animation{' '}
        <select
          aria-label="Archer animation"
          value={info.action}
          onChange={(e) => view?.setArcherAction(e.target.value as typeof info.action)}
        >
          <option value="S">{model ? 'Stand · 3D' : 'Stand · original'}</option>
          <option value="M">March · original</option>
          <option value="A">{model ? 'Draw · 3D interpretation' : 'Attack · A5 candidate'}</option>
          <option value="X">Fall · original</option>
          <option value="Z">Dead · original</option>
        </select>
      </label>
      {!model && (
        <label>
          Direction{' '}
          <select
            aria-label="Archer direction"
            value={info.direction}
            onChange={(e) => view?.setArcherDirection(e.target.value as typeof info.direction)}
          >
            <option value="5">Fixed source view 5</option>
            <option value="camera">Follow camera · original fallbacks</option>
          </select>
        </label>
      )}
      <label>
        Frame {(info.frame % count) + 1} / {count}
        <input
          aria-label="Archer frame"
          type="range"
          min="0"
          max={count - 1}
          value={info.frame % count}
          onChange={(e) => view?.setArcherFrame(Number(e.target.value))}
        />
      </label>
      <div className="bf-profile-buttons">
        <button onClick={() => view?.archerCloseup()}>Archer close-up</button>
        <button onClick={() => view?.resetCamera()}>Fixed overview</button>
      </div>
      <label>
        <input
          type="checkbox"
          checked={info.crowd}
          disabled={model}
          onChange={(e) => view?.setArcherCrowd(e.target.checked)}
        />
        450 archers · visual stress
      </label>
      <small>
        {model
          ? `${info.modelFigures} 3D / ${info.originalFigures} original figures.`
          : `${info.candidateFigures} HD / ${info.originalFigures} original figures.`}
        <br />
        {model
          ? `Single-character mesh trial · ${info.model?.triangles.toLocaleString()} triangles. March/fall/dead use original art. Orbit freely; realm colors affect cloth/trim only.`
          : '17 of 145 frames repainted. Timing: 71 ms. Fixed view is for asset inspection; choose camera directions to check fallbacks.'}
      </small>
    </section>
  );
}

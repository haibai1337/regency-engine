import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Modal } from './Modal';
import { CharacterPortrait } from './CharacterPortrait';
import { assetUrl, type OriginalAssets } from './original-assets';
import { STATUS_FIELDS, type CharacterStatusModel } from './character-status-data';
import {
  loadStatusArt,
  loadStatusAnimation,
  statusFramePixels,
  statusAnimationCache,
  STATUS_ACTIONS,
  statusFrameAt,
  type StatusAction,
  type StatusArt,
} from './character-status-art';
import { SierraText } from './SierraText';
import { originalAudio } from './audio';
import { characterInquiryResource } from './character-inquiry-audio';
import './character-status.css';

function CharacterAnimation({
  art,
  model,
  action,
  onFinished,
  onError,
}: {
  art: StatusArt;
  model: CharacterStatusModel;
  action: StatusAction;
  onFinished: () => void;
  onError: (error: string) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const finished = useRef(onFinished);
  finished.current = onFinished;
  const error = useRef(onError);
  error.current = onError;
  useEffect(() => {
    let disposed = false,
      raf = 0;
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 152, 204);
    const character = art.manifest.characters.find(
      (c) => c.id === model.id && c.avatarId === model.avatarId,
    );
    const resource = character?.sequences[action];
    if (!resource) {
      error.current(
        `${action === 'stand' ? 'Standing' : 'This'} animation is unavailable for this character.`,
      );
      if (action !== 'stand') finished.current();
      return;
    }
    void loadStatusAnimation(resource, art)
      .then((animation) => {
        if (disposed) return;
        // Rasterize only this sequence once. RAF only selects and draws an existing frame.
        const frames = animation.frames.map((_, frame) => {
          const converted = statusFramePixels(
            animation,
            frame,
            model.index,
            model.figureRealm,
            art.shading,
          );
          const image = document.createElement('canvas');
          image.width = converted.width;
          image.height = converted.height;
          image
            .getContext('2d')!
            .putImageData(new ImageData(converted.rgba, converted.width, converted.height), 0, 0);
          return { image, layout: converted.layout };
        });
        const start = performance.now();
        let previous = -1;
        canvas.dataset.resource = resource;
        canvas.dataset.frames = String(frames.length);
        canvas.dataset.cache = JSON.stringify(statusAnimationCache());
        const paint = (now: number) => {
          if (disposed) return;
          const { index, finished: complete } = statusFrameAt(
            now - start,
            animation.frameMs,
            frames.length,
            action === 'stand',
          );
          if (complete) {
            finished.current();
            return;
          }
          if (index !== previous) {
            previous = index;
            ctx.clearRect(0, 0, 152, 204);
            const frame = frames[index]!;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(
              frame.image,
              frame.layout.x - 16,
              frame.layout.y - 108,
              frame.layout.width,
              frame.layout.height,
            );
            canvas.dataset.frame = String(index);
          }
          if (frames.length > 1 || action !== 'stand') raf = requestAnimationFrame(paint);
        };
        paint(start);
      })
      .catch((e: unknown) => {
        if (!disposed) {
          error.current(e instanceof Error ? e.message : 'Character animation unavailable.');
          if (action !== 'stand') finished.current();
        }
      });
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, 152, 204);
    };
  }, [art, model.id, model.avatarId, model.index, model.figureRealm, action]);
  return (
    <canvas
      ref={ref}
      width={152}
      height={204}
      className="status-character-animation"
      aria-label={`${model.name}: ${action}`}
      data-testid="status-animation"
      data-action={action}
    />
  );
}

export function CharacterStatus({
  model,
  pack,
  onClose,
  onInventory,
}: {
  model: CharacterStatusModel;
  pack: OriginalAssets;
  onClose: () => void;
  onInventory: () => void;
}) {
  const [art, setArt] = useState<StatusArt>();
  const [error, setError] = useState('');
  const [action, setAction] = useState<StatusAction>('stand');
  const [cycle, setCycle] = useState(false);
  const [profile, setProfile] = useState(false);
  const stopInquiry = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    setAction('stand');
    setCycle(false);
    return () => {
      stopInquiry.current?.();
      stopInquiry.current = undefined;
    };
  }, [model.id, model.avatarId]);
  useEffect(() => {
    let active = true;
    void loadStatusArt()
      .then((a) => {
        if (active) setArt(a);
      })
      .catch((e: unknown) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, []);
  const move = () => {
    setError('');
    setCycle(true);
    setAction('attack1');
  };
  const bow = () => {
    if (action === 'stand') {
      stopInquiry.current?.();
      stopInquiry.current = undefined;
      const nativeType = art?.manifest.characters.find(
        c => c.id === model.id && c.avatarId === model.avatarId,
      )?.nativeType;
      // Native selection has three alternatives. Independent presentation entropy
      // preserves that pool without consuming the serialized campaign PRNG.
      const variant = crypto.getRandomValues(new Uint32Array(1))[0]! % 3;
      const resource = characterInquiryResource(model.id, model.avatarId, nativeType, variant);
      if (resource) {
        originalAudio.unlock();
        stopInquiry.current = originalAudio.recording(resource, 'character-inquiry');
      }
      setError('');
      setCycle(false);
      setAction('bow');
    }
  };
  const finish = () =>
    setAction((current) =>
      cycle ? (STATUS_ACTIONS[STATUS_ACTIONS.indexOf(current) + 1] ?? 'stand') : 'stand',
    );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        move();
      }
      if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        onClose();
      }
      if (e.key.toLowerCase() === 'i' && model.inventory.permitted && model.own) {
        e.preventDefault();
        onInventory();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose, onInventory, model.own, model.inventory.permitted]);
  const buttonArt = (stem: string, active = true) =>
    ({
      '--status-normal': `url("${assetUrl(pack, `UI/${stem}A.PCX`)}")`,
      '--status-active': `url("${assetUrl(pack, `UI/${stem}${active ? 'B' : 'A'}.PCX`)}")`,
    }) as CSSProperties;
  return (
    <Modal
      title={`Character Status — ${model.name}`}
      className="character-status-modal"
      onClose={onClose}
    >
      {model.deceased && <p role="status">Deceased — preserved character record. No action or appointment authority.</p>}
      <div
        className={`character-status-shell ${profile ? 'profile-expanded' : ''}`}
        data-testid="character-status"
        data-character-id={model.id}
        data-variant={model.own ? 'own' : 'foreign'}
        data-masked={String(model.masked)}
      >
        <div
          className="character-status-panel"
          style={{ backgroundImage: `url("${assetUrl(pack, 'UI/STS_PANL.PCX')}")` }}
        >
          {art ? (
            <>
              <SierraText art={art} text="Status" selector={13} native x={42} y={21} />
              <SierraText
                art={art}
                text={model.name}
                selector={6}
                x={263}
                y={78}
                align="center"
                maxWidth={158}
              />
              {STATUS_FIELDS.map(([field, label, y]) => (
                <span
                  key={field}
                  className="status-field"
                  data-field={field}
                  data-value={model.fields[field]}
                >
                  <SierraText art={art} text={label} x={184} y={y} color={173} />
                  <SierraText
                    art={art}
                    text={model.fields[field]}
                    x={346}
                    y={y}
                    align="right"
                    maxWidth={
                      field === 'class' || field === 'bloodline' || field === 'alignment' ? 112 : 90
                    }
                  />
                </span>
              ))}
              {[
                ['Armor:', 329],
                ['Weapon:', 353],
                ['Gold:', 377],
              ].map(([label, y]) => (
                <span key={label}>
                  <SierraText art={art} text={String(label)} color={173} x={20} y={Number(y)} />
                  <SierraText
                    art={art}
                    text="—"
                    x={label === 'Gold:' ? 120 : 20}
                    y={Number(y) + (label === 'Gold:' ? 0 : 12)}
                    align={label === 'Gold:' ? 'right' : 'left'}
                  />
                </span>
              ))}
              <CharacterAnimation
                art={art}
                model={model}
                action={action}
                onFinished={finish}
                onError={setError}
              />
            </>
          ) : (
            <span className="status-art-loading">{error || 'Loading Character Status…'}</span>
          )}
          <button
            className="status-body-hit"
            aria-label={`Bow: ${model.name}`}
            onClick={bow}
            title="Bow (while standing)"
            disabled={!art || action !== 'stand'}
          />
          <button
            className="status-original-button status-move"
            style={buttonArt('STSBTNA')}
            onClick={move}
            disabled={!art || action !== 'stand'}
            title="Play character animations (M)"
            aria-label="Move — play character animations"
          >
            {art ? (
              <SierraText
                art={art}
                text="Move"
                selector={3}
                color={1}
                x={42}
                y={8}
                align="center"
                spaceWidth={84}
                spaceHeight={28}
              />
            ) : (
              'Move'
            )}
          </button>
          <button
            className={`status-original-button status-inventory ${model.own ? '' : 'foreign-inventory'}`}
            style={model.own ? buttonArt('STSBTNI') : undefined}
            disabled={!model.inventory.permitted || !model.own}
            onClick={() => {
              if (model.own && model.inventory.permitted) onInventory();
            }}
            aria-label="Inventory"
            title={model.inventory.reason}
          >
            {art ? (
              <SierraText
                art={art}
                text="Inventory"
                selector={3}
                color={model.own ? 1 : 16}
                x={42}
                y={8}
                align="center"
                spaceWidth={84}
                spaceHeight={28}
              />
            ) : (
              'Inventory'
            )}
          </button>
          <button
            className="status-original-button status-done"
            style={buttonArt('STSBTNX', model.own)}
            onClick={onClose}
            title="Done (D / Escape)"
            aria-label="Done"
          >
            {art ? (
              <SierraText
                art={art}
                text="Done"
                selector={3}
                color={1}
                x={42}
                y={8}
                align="center"
                spaceWidth={84}
                spaceHeight={28}
              />
            ) : (
              'Done'
            )}
          </button>
        </div>
        <div className="status-caption">
          <CharacterPortrait pack={pack} character={model} className="status-portrait" />
          <span>Sierra source values · — unverified live state</span>
          {model.converted && (
            <button aria-pressed={profile} onClick={() => setProfile(!profile)}>
              Birthright 1.5
            </button>
          )}
        </div>
        <p className="status-feedback" role="status">
          {error ||
            (model.masked
              ? 'The original Sierra view conceals these statistics.'
              : model.inventory.reason)}
        </p>
        <div className="status-notes">
          {profile && model.converted && (
            <div className="status-conversion" aria-label="Birthright 1.5 conversion">
              <strong>Birthright 1.5 conversion</strong>
              <span>
                Max HP {model.converted.hp} · {model.converted.bloodline.derivation}{' '}
                {model.converted.bloodline.grade} {model.converted.bloodline.score}
              </span>
              <small>{model.converted.note}</small>
              {model.converted.edited && (
                <span>
                  Campaign edit · AC {model.converted.combat.unarmoredAC} · BAB{' '}
                  {model.converted.combat.baseAttack} · Melee {model.converted.combat.melee} ·
                  Current HP {model.converted.currentHP ?? 'unrecorded'}
                </span>
              )}
            </div>
          )}
          {model.progression && (
            <div className="status-conversion" aria-label="Campaign experience">
              <strong>Campaign experience</strong>
              <span>
                Original XP {model.progression.originalXP ?? 'unknown'} · earned{' '}
                {model.progression.earnedXP} · total {model.progression.totalXP ?? 'unknown'}
              </span>
              <span>
                Reviewed level {model.progression.effectiveLevel} · 3.5 progression XP{' '}
                {model.progression.progressionXP ?? 'requires exceptional-profile review'}.
              </span>
              <small>
                {model.progression.pendingLevels
                  ? `${model.progression.pendingLevels} advancement(s) pending. Class, skills and other choices require review. Current rights remain at the reviewed level.`
                  : 'No unallocated advancement. Original and reviewed character records are preserved.'}
              </small>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

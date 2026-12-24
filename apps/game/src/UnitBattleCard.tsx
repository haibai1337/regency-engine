import { useEffect, useRef, useState } from 'react';
import type { Army, Scenario } from '../../../packages/core';
import { Modal } from './Modal';
import { assetUrl, type OriginalAssets } from './original-assets';
import { strategicMaterials } from './StrategicArt';
import { paintSierraIndexedText, statusTextWidth } from './character-status-art';
import { sierraParagraphLines } from './SierraText';
import {
  cardPixels,
  battleCardPainting,
  loadBattleCardArt,
  loadCardPainting,
  loadCardPortrait,
  unitBattleCardArt,
  type BattleCardArt,
} from './unit-battlecard-art';
import { unitCardModel } from './unit-battlecard-data';
import './unit-battlecard.css';

export function battleCardBasePixels(
  data: BattleCardArt,
  model: NonNullable<ReturnType<typeof unitCardModel>>,
) {
  const pixels = data.background.pixels.slice(),
    art = data.art;
  paintSierraIndexedText(art, pixels, 320, 192, model.title, 4, 10, 10);
  model.ratings.forEach((rating, i) => {
    const x = i < 3 ? 12 : 118,
      y = 35 + 16 * (i % 3),
      value = String(rating.value);
    paintSierraIndexedText(art, pixels, 320, 192, rating.label + ':', 3, x, y);
    paintSierraIndexedText(
      art,
      pixels,
      320,
      192,
      value,
      3,
      x + 80 - statusTextWidth(art, value, 3),
      y,
    );
  });
  const lines = sierraParagraphLines(art, model.bonus, 200, 88);
  lines.lines.forEach((line, i) =>
    paintSierraIndexedText(art, pixels, 320, 192, line, lines.selector, 12, 100 + i * lines.step),
  );
  return cardPixels({ ...data.background, pixels }, art);
}

function drawPainting(canvas: HTMLCanvasElement, pixels: ImageData) {
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  canvas.getContext('2d')!.putImageData(pixels, 0, 0);
}

/** Reuse the same source and owner's color pair in visible muster and army rows. */
export function BattleCardMiniature({
  pack,
  profileId,
  realmIndex,
  icon,
}: {
  pack: OriginalAssets;
  profileId: string;
  realmIndex: number | null;
  icon?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [unavailable, setUnavailable] = useState('');
  const key = [profileId, icon, realmIndex].join(':');
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void loadBattleCardArt()
        .then(async (data) => {
          const source = data.units.find(
            (r) => r.id === profileId && (icon === undefined || r.icon === icon),
          );
          if (!source) throw Error('Unknown unit');
          const pixels = await loadCardPainting(data, source, realmIndex, true);
          if (active) drawPainting(canvas, pixels);
        })
        .catch(() => {
          if (active) setUnavailable(key);
        });
    });
    observer.observe(canvas);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [profileId, icon, realmIndex, key]);
  if (unavailable === key) {
    const stem = icon && pack.mapIcons[icon];
    const src = stem && assetUrl(pack, 'UI/' + stem + '.PCX');
    return src ? <img alt="" className="sierra-unit-icon" src={src} /> : null;
  }
  return <canvas key={key} className="battlecard-miniature" ref={ref} aria-hidden="true" />;
}

export function UnitBattleCard({
  profile,
  pack,
  realmIndex = null,
  presentation = 'relief',
  onClose,
}: {
  profile: Scenario['units'][number];
  pack: OriginalAssets;
  unit?: Army['units'][number];
  completion?: boolean;
  realmIndex?: number | null;
  presentation?: 'original' | 'relief';
  onClose: () => void;
}) {
  const [data, setData] = useState<BattleCardArt>();
  const [error, setError] = useState('');
  const [portrait, setPortrait] = useState<Awaited<ReturnType<typeof loadCardPortrait>>>();
  const [painting, setPainting] = useState<ImageData>();
  const [failedFigure, setFailedFigure] = useState<string>();
  const base = useRef<HTMLCanvasElement>(null),
    figure = useRef<HTMLCanvasElement>(null);
  const model = data ? unitCardModel(profile, data.units) : null;
  const art = data && model ? unitBattleCardArt(data, model.source) : null;
  const relief = presentation === 'relief' && data?.manifest.paintings;
  const hd = relief && model && data ? battleCardPainting(data, model.source) : undefined;
  const illustrated = !!(relief && model && (painting || art?.authored));
  // New full-color paintings have no recovered transparent layout. Fit them to the right
  // of the real source text, keeping the whole figure and the native illustration region.
  const inset =
    data && model
      ? Math.max(
          198,
          ...sierraParagraphLines(data.art, model.bonus, 200, 88).lines.map(
            (line) => 12 + statusTextWidth(data.art, line, 3),
          ),
        ) +
        4 -
        144
      : 58;
  useEffect(() => {
    let active = true;
    void loadBattleCardArt()
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(String(e.message));
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    setPortrait(undefined);
    setPainting(undefined);
    setFailedFigure(undefined);
    if (data && model) {
      const original = async () => {
        if (art?.authored) {
          // No native portrait exists. Retain the commissioned monster fallback.
          if (active) setFailedFigure(hd?.sha256);
          return;
        }
        const pixels = await loadCardPortrait(data, model.source.illustration);
        if (active) setPortrait(pixels);
      };
      const request = hd
        ? loadCardPainting(data, model.source, realmIndex)
            .then((p) => {
              if (active) setPainting(p);
            })
            .catch(original)
        : original();
      void request.catch((e) => {
        if (active) setError(String(e.message));
      });
    }
    return () => {
      active = false;
    };
  }, [data, profile.id, art?.authored, hd, realmIndex]);
  useEffect(() => {
    if (!data || !model || illustrated || !base.current) return;
    const canvas = base.current;
    canvas.width = 320;
    canvas.height = 192;
    canvas
      .getContext('2d')!
      .putImageData(new ImageData(battleCardBasePixels(data, model), 320, 192), 0, 0);
  }, [data, profile, illustrated]);
  useEffect(() => {
    if (painting && figure.current) return drawPainting(figure.current, painting);
    if (!portrait || !data || !figure.current) return;
    const canvas = figure.current;
    canvas.width = portrait.width;
    canvas.height = portrait.height;
    canvas
      .getContext('2d')!
      .putImageData(
        new ImageData(cardPixels(portrait, data.art, realmIndex), portrait.width, portrait.height),
        0,
        0,
      );
  }, [portrait, data, realmIndex, painting]);
  return (
    <Modal
      title={`${model?.title ?? profile.name} — BattleCard`}
      className="unit-battlecard-modal"
      onClose={onClose}
    >
      <div
        className="unit-battlecard-shell"
        data-testid="unit-battlecard"
        data-profile-id={profile.id}
        data-realm-index={realmIndex ?? 'unmapped'}
        data-presentation={presentation}
      >
        <div
          className={illustrated ? 'unit-battlecard battlecard-illustrated' : 'unit-battlecard'}
          style={
            illustrated && relief
              ? {
                  ...strategicMaterials(pack),
                  backgroundImage: 'url("/original/' + relief.background.file + '")',
                }
              : undefined
          }
          data-testid="battlecard-interior"
          onClick={(event) => {
            const b = event.currentTarget.getBoundingClientRect(),
              x = ((event.clientX - b.left) * 320) / b.width,
              y = ((event.clientY - b.top) * 192) / b.height;
            if (x >= 8 && x < 312 && y >= 8 && y < 184) onClose();
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            const b = event.currentTarget.getBoundingClientRect(),
              x = ((event.clientX - b.left) * 320) / b.width,
              y = ((event.clientY - b.top) * 192) / b.height;
            if (x >= 8 && x < 312 && y >= 8 && y < 184) onClose();
          }}
        >
          {illustrated ? (
            <div className="battlecard-parchment">
              <strong>{model?.title}</strong>
            </div>
          ) : (
            <canvas
              ref={base}
              className="unit-battlecard-base"
              role="img"
              aria-label={
                model
                  ? `${model.title}. ${model.ratings.map((r) => `${r.label}: ${r.value}`).join('. ')}. ${model.bonus}`
                  : 'Loading original BattleCard'
              }
            />
          )}
          {painting && hd && (
            <canvas
              ref={figure}
              className="battlecard-painting"
              role="img"
              aria-label={`${model?.title} full-body illustration`}
              data-art-id={art?.id}
              data-hd-id={hd.id}
              data-art-sha256={hd.sha256}
            />
          )}
          {portrait && !art?.authored && (
            <canvas
              ref={figure}
              className="unit-battlecard-original"
              role="img"
              aria-label={`${model?.title} full-body illustration`}
              data-art-id={art?.id}
              style={{
                left: `${((144 - portrait.center) / 320) * 100}%`,
                top: `${(4 / 192) * 100}%`,
                width: `${(portrait.width / 320) * 100}%`,
                height: `${(portrait.height / 192) * 100}%`,
              }}
            />
          )}
          {art?.authored && (!hd || failedFigure === hd.sha256) && (
            <img
              className="unit-battlecard-reconstruction"
              src={art.url}
              alt={`${model?.title} full-body illustration`}
              data-art-id={art.id}
              style={illustrated ? undefined : { paddingLeft: `${(inset / 320) * 100}%` }}
              onError={() => setError('HD illustration unavailable.')}
            />
          )}
          <dl className={illustrated ? 'battlecard-ratings' : 'battlecard-accessible-ratings'}>
            {model?.ratings.map((r) => (
              <div key={r.key} data-rating={r.key} data-value={r.value}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
          <span
            className={illustrated ? 'battlecard-bonus' : 'battlecard-accessible-ratings'}
            data-bonus-state={model?.bonusState}
          >
            {model?.bonus}
          </span>
          {(!data || !model || error) && (
            <p className="battlecard-loading" role="status">
              {error || (!data ? 'Loading original BattleCard…' : 'Original profile unavailable.')}
            </p>
          )}
        </div>
        <div className="unit-battlecard-caption">
          <span>
            {art?.authored
              ? 'HD illustration · base ratings.'
              : painting
                ? 'HD illustration · original base ratings.'
                : 'Sierra illustration · original base ratings.'}
          </span>
          <button type="button" aria-label="Close dialog" onClick={onClose}>
            Close · Escape
          </button>
        </div>
      </div>
    </Modal>
  );
}

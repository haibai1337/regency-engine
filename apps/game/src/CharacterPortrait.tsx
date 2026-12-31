import { useEffect, useState, type ReactNode } from 'react';
import { characterEdit, type CharacterEditorState } from '../../../packages/core/character-editor-state';
import portraits from '../../../packages/import-tools/character-portraits.json';
import { loadFigurePalette, namedLiveryGroup, recolorFigurePixels } from '../../../packages/rendering/figure-livery';
import { assetUrl, type OriginalAssets } from './original-assets';
import { strategicAsset } from './StrategicArt';

type PortraitCatalog = {
  base: string;
  shared: Record<string, { file: string }>;
  dedicated: Record<string, { file: string }>;
};

type Subject = {
  id: string;
  name: string;
  original?: Record<string, unknown>;
  avatarId?: unknown;
  portrait?: string | null;
};

interface Source {
  artId?: string;
  kind: 'dedicated' | 'shared' | 'original';
  src: string;
  livery: number;
}

/** PCX is an editor choice, AVA is a shared-art lookup, and only the stable person ID
 * identifies a dedicated portrait. The same chain handles missing files and decode failures. */
export function portraitSources(
  pack: OriginalAssets,
  character: Subject,
  catalog: PortraitCatalog = portraits,
) {
  const sources: Source[] = [];
  let livery = 0;
  const add = (kind: Source['kind'], artId: string | undefined, src?: string) => {
    if (src && !sources.some((s) => s.src === src)) sources.push({ kind, artId, src, livery });
  };
  const shared = (id?: string) => {
    if (!id) return;
    const original = assetUrl(pack, id);
    const approved = strategicAsset(pack, id);
    const entry = catalog.shared[id];
    if (approved !== original) add('shared', id, approved);
    else if (entry) add('shared', id, catalog.base + entry.file);
    add('original', id, original);
  };
  const native = pack.portraits?.[String(character.avatarId ?? character.original?.avatarId)];
  const choice = character.portrait;
  if (choice && Object.values(pack.portraits ?? {}).includes(choice)) shared(choice);
  // Apply the person's colours only to the default chain, never an editor pick.
  livery = namedLiveryGroup(character.id);
  const dedicated = catalog.dedicated[character.id];
  if (dedicated) add('dedicated', native, catalog.base + dedicated.file);
  shared(native);
  return sources;
}

// Only the Wizard's default portrait and its two fallbacks need a variant.
// Share the result across screens, retaining the source art on palette failure.
const variants = new Map<string, Promise<string>>();
async function portraitVariant(src: string, id: string, group: number, hd: boolean) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const palette = await loadFigurePalette().catch(() => null);
  if (!palette) return src;
  const canvas = document.createElement('canvas');
  const width = canvas.width = image.naturalWidth;
  const height = canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height);
  pixels.data.set(recolorFigurePixels(pixels.data, width, height, palette, group, hd, id));
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL();
}

interface Props {
  pack: OriginalAssets;
  character?: Subject;
  state?: CharacterEditorState;
  className?: string;
  fallback?: ReactNode;
}

export function CharacterPortrait({ pack, state, character, ...props }: Props) {
  if (!character) return props.fallback ?? null;
  const edit = characterEdit(state, character.id);
  const sources = portraitSources(pack, edit ? { ...character, portrait: edit.portrait } : character);
  return (
    <PortraitImage
      {...props}
      key={character.id + sources.map((s) => s.src).join('|')}
      id={character.id}
      alt={edit?.name ?? character.name}
      sources={sources}
    />
  );
}

function PortraitImage({
  id,
  alt,
  sources,
  fallback,
  className = '',
}: Pick<Props, 'fallback' | 'className'> & { id: string; alt: string; sources: Source[] }) {
  const [index, setIndex] = useState(0);
  const [variant, setVariant] = useState<string>();
  const source = sources[index];
  const { src, livery, kind } = source ?? {};
  useEffect(() => {
    if (!src || !livery) return;
    let active = true;
    const key = id + ':' + src;
    const pending = variants.get(key) ?? portraitVariant(src, id, livery, kind !== 'original');
    variants.set(key, pending);
    void pending.then(url => {
      if (active) setVariant(url);
    }, () => {
      variants.delete(key);
      if (active) setIndex(index + 1);
    });
    return () => { active = false; };
  }, [src, id, livery, kind, index]);
  if (!source) return fallback ?? null;
  return (
    <img
      key={source.src}
      className={`strategic-image character-portrait ${className}`}
      data-character-id={id}
      data-art-id={source.artId}
      data-portrait-kind={source.kind}
      src={livery ? variant : source.src}
      alt={alt}
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => { setVariant(undefined); setIndex(index + 1); }}
    />
  );
}

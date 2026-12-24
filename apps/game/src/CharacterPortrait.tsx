import { useState, type ReactNode } from 'react';
import { characterEdit, type CharacterEditorState } from '../../../packages/core/character-editor-state';
import portraits from '../../../packages/import-tools/character-portraits.json';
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
}

/** PCX is an editor choice, AVA is a shared-art lookup, and only the stable person ID
 * identifies a dedicated portrait. The same chain handles missing files and decode failures. */
export function portraitSources(
  pack: OriginalAssets,
  character: Subject,
  catalog: PortraitCatalog = portraits,
) {
  const sources: Source[] = [];
  const add = (kind: Source['kind'], artId: string | undefined, src?: string) => {
    if (src && !sources.some((s) => s.src === src)) sources.push({ kind, artId, src });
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
  const dedicated = catalog.dedicated[character.id];
  if (dedicated) add('dedicated', native, catalog.base + dedicated.file);
  shared(native);
  return sources;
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
  const source = sources[index];
  if (!source) return fallback ?? null;
  return (
    <img
      key={source.src}
      className={`strategic-image character-portrait ${className}`}
      data-character-id={id}
      data-art-id={source.artId}
      data-portrait-kind={source.kind}
      src={source.src}
      alt={alt}
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => setIndex(index + 1)}
    />
  );
}

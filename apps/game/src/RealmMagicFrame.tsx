import type { ReactNode } from 'react';
import type { OriginalAssets } from './original-assets';
import { SierraActionFrame, type SierraActionControl } from './SierraActionFrame';

/** Realm Spell is a painter in the shared retail DomainAction menu. */
export function RealmMagicFrame({
  pack,
  children,
  onClose,
  onReview,
  reviewDisabled,
  cancelDisabled,
  error,
  selectedItemId,
  reviewLabel = 'Review Order',
  resources,
  buttons,
  contentKey,
}: {
  pack: OriginalAssets;
  children: ReactNode;
  onClose?: () => void;
  onReview: () => void;
  reviewDisabled: boolean;
  cancelDisabled: boolean;
  error?: string;
  selectedItemId?: number;
  reviewLabel?: string;
  resources?: ReactNode;
  buttons?: readonly [SierraActionControl, SierraActionControl, SierraActionControl];
  contentKey?: string;
}) {
  return (
    <SierraActionFrame
      pack={pack}
      title="Realm Spell"
      onClose={onClose}
      primary={{ label: reviewLabel, onClick: onReview, disabled: reviewDisabled }}
      cancelDisabled={cancelDisabled}
      error={error}
      selectedItemId={selectedItemId}
      resources={resources}
      buttons={buttons}
      contentKey={contentKey}
      testId="realm-magic-frame"
    >
      {children}
    </SierraActionFrame>
  );
}

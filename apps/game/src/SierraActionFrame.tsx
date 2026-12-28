import { useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HDControls15 } from './StrategicArt';
import { SierraText } from './SierraText';
import { loadInventoryArt, type InventoryArt } from './inventory-art';
import { assetUrl, type OriginalAssets } from './original-assets';
import './sierra-actions.css';

export type SierraActionControl = {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  accessKey?: string;
};

/** MENUDATA DomainAction: 356×372, content (24,24), three 100×28 controls at y340.
 * Legacy uses native type. In 1.5 the title and labels share the body's HTML text renderer.
 * Callbacks belong to the existing command workflow, never to this presentation shell.
 */
export function SierraActionFrame({
  pack,
  title,
  children,
  onClose,
  primary,
  cancelDisabled = false,
  error,
  selectedItemId,
  resources,
  summary,
  testId = 'sierra-action-frame',
  buttons,
  contentKey,
}: {
  pack: OriginalAssets;
  title: string;
  children: ReactNode;
  onClose?: () => void;
  primary?: { label: string; onClick: () => void; disabled?: boolean };
  cancelDisabled?: boolean;
  error?: string;
  selectedItemId?: number;
  resources?: ReactNode;
  summary?: ReactNode;
  testId?: string;
  buttons?: readonly [SierraActionControl, SierraActionControl, SierraActionControl];
  contentKey?: string;
}) {
  const [loaded, setLoaded] = useState<InventoryArt>();
  const hd = useContext(HDControls15);
  const needsArt = !hd || selectedItemId !== undefined;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    root.current?.focus({preventScroll:true});
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
    };
  }, []);
  useEffect(() => {
    const content = root.current?.querySelector('.sierra-action-content');
    if (content) content.scrollTop = 0;
    if (contentKey !== undefined) root.current?.focus({preventScroll:true});
  }, [contentKey]);
  useEffect(() => {
    if (!needsArt) return;
    let active = true;
    void loadInventoryArt()
      .then((art) => {
        if (active) setLoaded(art);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [needsArt]);
  const selectedItem = loaded?.items.find((item) => item.itemId === selectedItemId);
  return (
    <div
      ref={root}
      tabIndex={-1}
      className="sierra-action-frame"
      data-testid={testId}
      aria-label={title}
      style={
        {
          '--sierra-action-paper': `url("${assetUrl(pack, 'UI/HELP_LG.PCX')}")`,
          '--sierra-action-button': `url("${assetUrl(pack, 'UI/HLPBTNAA.PCX')}")`,
        } as CSSProperties
      }
      onKeyDown={(event) => {
        if ((event.target as HTMLElement).closest('dialog[open]')) return;
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          onClose?.();
        }
      }}
    >
      {hd ? (
        <h2 className="sierra-action-title">{title}</h2>
      ) : loaded ? (
        <SierraText
          art={loaded.art}
          text={title}
          selector={11}
          color={60}
          x={178}
          y={24}
          align="center"
          maxWidth={305}
          fit
          spaceWidth={356}
          spaceHeight={372}
        />
      ) : (
        <span className="sierra-action-title">{title}</span>
      )}
      <div className="sierra-action-layout">
        {resources && <div className="sierra-action-resources">{resources}</div>}
        <div className="sierra-action-content">
        {error && <p role="alert">{error}</p>}
        {selectedItem && (
          <img
            className="sierra-selected-spell"
            alt={selectedItem.name.text ?? 'Selected realm spell'}
            src={assetUrl(pack, selectedItem.icons[0])}
            width="29"
            height="20"
          />
        )}
        {children}
        </div>
        {summary}
      </div>
      {(
        buttons ?? [
          { label: 'Cancel', onClick: onClose, disabled: !onClose || cancelDisabled },
          primary ?? { label: 'Review Order', onClick: undefined, disabled: true },
          { label: 'Done', onClick: onClose, disabled: !onClose },
        ]
      ).map((button: SierraActionControl, index) => (
        <button
          key={index}
          type="button"
          className="sierra-action-button"
          aria-label={button.ariaLabel ?? button.label}
          title={button.title}
          disabled={button.disabled}
          onClick={button.onClick}
          accessKey={button.accessKey}
          aria-keyshortcuts={button.accessKey ? `Alt+${button.accessKey.toUpperCase()}` : undefined}
          style={{ left: `${((28 + index * 100) / 356) * 100}%` }}
        >
          {hd ? (
            <span>{button.label}</span>
          ) : loaded ? (
            <SierraText
              art={loaded.art}
              text={button.label}
              selector={3}
              color={31}
              x={50}
              y={8}
              align="center"
              maxWidth={96}
              fit
              spaceWidth={100}
              spaceHeight={28}
            />
          ) : (
            button.label
          )}
        </button>
      ))}
    </div>
  );
}

import { useEffect, useRef, type CSSProperties } from 'react';
import { Icon } from '../../../packages/ui/Icon';
export function Modal({
  title,
  headerDetail,
  children,
  onClose,
  wide = false,
  className = '',
  style,
}: {
  title: string;
  headerDetail?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.showModal();
    const cancel = (e: Event) => {
      e.preventDefault();
      close.current();
    };
    dialog.addEventListener('cancel', cancel);
    return () => {
      dialog.removeEventListener('cancel', cancel);
      dialog.close();
      if (previous instanceof HTMLElement) previous.focus({preventScroll:true});
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''} ${className}`}
      aria-label={title}
      style={style}
    >
      <div className="modal-header">
        <h2>{title}</h2>
        {headerDetail && <span className="modal-header-detail">{headerDetail}</span>}
        <button aria-label="Close dialog" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

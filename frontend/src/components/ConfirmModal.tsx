import { AlertTriangle, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  isPending?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  defaultReason?: string;
  requireReason?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

function ConfirmModalContent({
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  isPending = false,
  reasonLabel,
  reasonPlaceholder,
  defaultReason = '',
  requireReason = false,
  onConfirm,
  onClose,
}: Omit<ConfirmModalProps, 'open'>) {
  const [reason, setReason] = useState(defaultReason);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isPending) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPending, onClose]);

  const canSubmit = !isPending && (!requireReason || reason.trim().length > 0);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!isPending) onClose();
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="card-title-row">
            {tone === 'danger' && (
              <AlertTriangle size={18} className="text-danger" aria-hidden="true" />
            )}
            <h3 id="confirm-modal-title">{title}</h3>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Close dialog"
            disabled={isPending}
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <div className="modal-description">{description}</div>
          {reasonLabel && (
            <label className="field">
              <span>{reasonLabel}</span>
              <input
                type="text"
                autoFocus
                placeholder={reasonPlaceholder ?? 'Optional note'}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="refresh-button"
            disabled={isPending}
            onClick={onClose}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={tone === 'danger' ? 'danger-solid-button' : 'primary-button'}
            disabled={!canSubmit}
            onClick={() => onConfirm(reason.trim())}
          >
            {isPending ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmModal({ open, ...props }: ConfirmModalProps) {
  if (!open) return null;
  return <ConfirmModalContent key={props.defaultReason ?? 'confirm'} {...props} />;
}

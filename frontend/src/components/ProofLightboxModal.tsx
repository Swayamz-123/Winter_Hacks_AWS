import { ExternalLink, FileText, X } from 'lucide-react';
import { useEffect } from 'react';

export interface ProofLightboxState {
  pickupId: string;
  viewUrl: string;
  contentType: string;
  sizeBytes?: number;
  note?: string;
}

interface ProofLightboxModalProps {
  proof: ProofLightboxState | null;
  onClose: () => void;
}

export function ProofLightboxModal({ proof, onClose }: ProofLightboxModalProps) {
  useEffect(() => {
    if (!proof) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [proof, onClose]);

  if (!proof) return null;

  const isPdf = proof.contentType.includes('pdf');
  const sizeLabel =
    proof.sizeBytes !== undefined
      ? proof.sizeBytes < 1024
        ? `${proof.sizeBytes} B`
        : `${(proof.sizeBytes / 1024).toFixed(1)} KB`
      : null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog modal-dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="proof-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h3 id="proof-modal-title">
              Proof of Delivery — <code>{proof.pickupId.slice(0, 8)}</code>
            </h3>
            <p className="muted-text">
              Stored privately in Amazon S3 · {proof.contentType}
              {sizeLabel ? ` · ${sizeLabel}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Close proof viewer"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body proof-preview-body">
          {isPdf ? (
            <div className="proof-pdf-box">
              <FileText size={40} aria-hidden="true" />
              <p>PDF receipt ready to view securely via presigned URL.</p>
              <a
                href={proof.viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="primary-button"
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span>Open PDF Receipt</span>
              </a>
            </div>
          ) : (
            <img
              src={proof.viewUrl}
              alt={`Delivery proof for pickup ${proof.pickupId.slice(0, 8)}`}
              className="proof-lightbox-img"
            />
          )}
          {proof.note && <p className="feedback-banner">{proof.note}</p>}
        </div>

        <div className="modal-footer">
          <a
            href={proof.viewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="refresh-button"
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>Open Original</span>
          </a>
          <button type="button" className="primary-button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

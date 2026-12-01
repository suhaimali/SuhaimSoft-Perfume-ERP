import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export default function ConfirmModal({
  open,
  title = 'Confirm Action',
  subtitle = 'Please confirm before proceeding',
  message,
  details = [],
  warning,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) onCancel?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const isDanger = variant === 'danger';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center space-x-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isDanger
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-blue-50 border-blue-200 text-blue-600'
              }`}
            >
              {isDanger ? <Trash2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            </div>
            <div>
              <h3 id="confirm-modal-title" className="text-base font-bold text-slate-900">
                {title}
              </h3>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close confirmation dialog"
            disabled={loading}
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {message && <p className="text-xs text-slate-700 mb-3">{message}</p>}

        {details.length > 0 && (
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs mb-3">
            {details.map((row, idx) => {
              if (!row) return null;
              if (typeof row === 'string') {
                const colonIdx = row.indexOf(':');
                if (colonIdx > 0) {
                  const label = row.slice(0, colonIdx).trim();
                  const value = row.slice(colonIdx + 1).trim();
                  return (
                    <p key={idx} className="text-slate-600">
                      {label ? <span className="text-slate-500">{label}: </span> : null}
                      <span className="font-semibold text-slate-900">{value}</span>
                    </p>
                  );
                }
                return (
                  <p key={idx} className="text-slate-700 font-medium">
                    {row}
                  </p>
                );
              }
              const label = row?.label;
              const value = row?.value;
              if (!label && !value) return null;
              return (
                <p key={idx} className="text-slate-600">
                  {label ? <span className="text-slate-500">{label}: </span> : null}
                  <span className="font-semibold text-slate-900">{value ?? ''}</span>
                </p>
              );
            })}
          </div>
        )}

        {warning && (
          <p className="text-[11px] text-rose-600 font-medium mb-3">{warning}</p>
        )}

        <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-5 py-2 rounded-xl text-xs font-semibold text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50 ${
              isDanger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

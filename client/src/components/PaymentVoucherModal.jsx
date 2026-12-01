import React, { useState, useEffect } from 'react';
import { X, Share2, Loader2 } from 'lucide-react';
import { toast } from '../utils/toast';
import {
  getPaymentVoucherPdfBlobUrl,
  generatePaymentVoucherPdf,
  createPaymentVoucherPdfDoc,
} from '../utils/pdfGenerator';

export default function PaymentVoucherModal({ payment, onClose }) {
  // PDF preview handling
  const [pdfPreview, setPdfPreview] = useState({ paymentId: null, blobUrl: null });
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const paymentKey = payment?._id || payment?.number || null;

  // Generate Blob URL for preview
  useEffect(() => {
    if (!payment) return;
    let url = null;
    try {
      url = getPaymentVoucherPdfBlobUrl(payment);
    } catch (err) {
      console.error('Failed to generate Payment Voucher PDF Blob:', err);
      toast.error('Could not render Voucher preview');
    }
    const applyTimer = setTimeout(() => {
      setPdfPreview({ paymentId: paymentKey, blobUrl: url });
      setIframeLoaded(false);
    }, 0);
    const fallbackTimer = setTimeout(() => setIframeLoaded(true), 1200);
    return () => {
      clearTimeout(applyTimer);
      clearTimeout(fallbackTimer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [payment, paymentKey]);

  // Handle Escape key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!payment) return null;

  const blobUrl = pdfPreview.paymentId === paymentKey ? pdfPreview.blobUrl : null;
  const loadingPdf = pdfPreview.paymentId !== paymentKey;

  // UI helper values
  const partyName =
    payment.customer?.name ||
    payment.supplier?.name ||
    payment.customerName ||
    payment.supplierName ||
    'Retail Client';
  const partyPhone = payment.customer?.phone || payment.supplier?.phone || '';
  const isReceipt = payment.direction === 'in';
  const voucherType = isReceipt ? 'Cash Inflow' : 'Cash Outflow';
  const rawDate = payment.date || payment.createdAt;
  const formattedDate = rawDate
    ? new Date(rawDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Today';

  const getShareSummaryText = () =>
    `*SUHAIMSOFT PERFUMES — OFFICIAL PAYMENT VOUCHER*\n*Voucher No:* ${payment.number}\n*Type:* ${voucherType.toUpperCase()}\n*Date:* ${formattedDate}\n*Party:* ${partyName}\n*Payment Mode:* ${(payment.method || 'cash')
      .toUpperCase()}\n${payment.reference ? `*Reference:* ${payment.reference}\n` : ''}*Total Amount:* ₹${Number(
      payment.amount || 0
    ).toLocaleString('en-IN')}\n\nCertified Accounting Record.`;

  // Unified share handler with native file share, text share, and download+clipboard fallback
  const handleNativeShare = async () => {
    setIsSharing(true);
    try {
      const doc = createPaymentVoucherPdfDoc(payment);
      if (doc) {
        const blob = doc.output('blob');
        const file = new File([blob], `Voucher-${payment.number || 'payment'}.pdf`, {
          type: 'application/pdf',
        });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Payment Voucher ${payment.number}`,
            text: `Payment Voucher ${payment.number} from SuhaimSoft Perfumes`,
            files: [file],
          });
          toast.success('Voucher PDF shared');
          return;
        }
      }
      if (navigator.share) {
        await navigator.share({
          title: `Payment Voucher ${payment.number}`,
          text: getShareSummaryText(),
        });
        toast.success('Voucher shared');
      } else {
        generatePaymentVoucherPdf(payment);
        try {
          await navigator.clipboard.writeText(getShareSummaryText());
        } catch {
          // ignore clipboard denial
        }
        toast.info('System share unavailable in this browser — PDF downloaded');
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        toast.error('Could not open system share dialog');
      }
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl h-[92vh] sm:h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 bg-white border-b border-slate-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center space-x-2">
              <h3 className="font-semibold text-sm sm:text-base text-slate-900 tracking-tight truncate">
                Payment Voucher — {payment.number || 'PAY'}
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-medium border uppercase tracking-wider shrink-0 ${
                  isReceipt
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {voucherType}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              <span>{partyName}</span>
              {partyPhone && <span> • {partyPhone}</span>}
              <span> • {formattedDate}</span>
              <span className="font-semibold text-slate-700 ml-1.5">
                (₹{Number(payment.amount || 0).toLocaleString('en-IN')})
              </span>
            </p>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              disabled={isSharing}
              onClick={handleNativeShare}
              title="Share Voucher"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSharing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span>{isSharing ? 'Sharing...' : 'Share'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close payment voucher viewer"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="flex-1 bg-white relative overflow-hidden flex flex-col">
          {(!iframeLoaded || loadingPdf) && blobUrl && (
            <div className="absolute inset-0 bg-white z-10 flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              <div className="text-center">
                <p className="text-xs font-semibold text-slate-800">Loading Payment Voucher...</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Preparing PDF document</p>
              </div>
            </div>
          )}
          {blobUrl ? (
            <iframe
              src={`${blobUrl}#toolbar=1&navpanes=0&view=FitH`}
              title={`Payment Voucher ${payment.number}`}
              className={`w-full h-full border-0 bg-white transition-opacity duration-200 ${iframeLoaded ? 'opacity-100' : 'opacity-0'}`}
              onLoad={() => setIframeLoaded(true)}
            />
          ) : loadingPdf ? (
            <div className="flex-1 flex flex-col items-center justify-center space-y-2">
              <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
              <p className="text-xs text-slate-500">Generating Payment Voucher PDF...</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 space-y-2 p-6 text-center">
              <p className="text-sm font-semibold text-slate-800">Unable to preview document</p>
              <button
                type="button"
                onClick={() => generatePaymentVoucherPdf(payment)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Download PDF
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

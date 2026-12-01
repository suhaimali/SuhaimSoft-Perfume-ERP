import React, { useState, useEffect } from 'react';
import {
  X,
  Share2,
  Loader2,
} from 'lucide-react';
import { toast } from '../utils/toast';
import {
  getSaleInvoicePdfBlobUrl,
  generateSaleInvoicePdf,
  createSaleInvoicePdfDoc,
} from '../utils/pdfGenerator';

export default function InvoiceViewerModal({ sale, onClose }) {
  const [pdfPreview, setPdfPreview] = useState({ saleId: null, blobUrl: null });
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const saleKey = sale?._id || sale?.invoiceNo || null;

  useEffect(() => {
    if (!sale) return;

    let url = null;
    try {
      url = getSaleInvoicePdfBlobUrl(sale);
    } catch (err) {
      console.error('Failed to generate Tax Invoice PDF Blob:', err);
      toast.error('Could not render PDF preview');
    }

    const applyTimer = setTimeout(() => {
      setPdfPreview({ saleId: saleKey, blobUrl: url });
      setIframeLoaded(false);
    }, 0);

    const fallbackTimer = setTimeout(() => {
      setIframeLoaded(true);
    }, 1200);

    return () => {
      clearTimeout(applyTimer);
      clearTimeout(fallbackTimer);
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [sale, saleKey]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!sale) return null;

  const blobUrl = pdfPreview.saleId === saleKey ? pdfPreview.blobUrl : null;
  const loadingPdf = pdfPreview.saleId !== saleKey;

  const customerDisplayName =
    sale.customerName ||
    sale.customer?.name ||
    (typeof sale.customer === 'string' ? sale.customer : 'Walk-in Retail Client');

  const customerPhone = sale.customerPhone || sale.customer?.phone;
  const rawDate = sale.saleDate || sale.date || sale.createdAt;
  const formattedDate = rawDate
    ? new Date(rawDate).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Today';

  const paymentMethodUsed = sale.payments?.[0]?.method || sale.paymentMethod || 'cash';
  const totalDiscount =
    Number(sale.itemDiscountTotal || 0) +
    Number(sale.cartDiscount || 0) +
    Number(sale.couponDiscount || 0) +
    Number(sale.loyaltyDiscount || 0);

  const handleDownload = () => {
    try {
      generateSaleInvoicePdf(sale);
      toast.success(`Tax Invoice ${sale.invoiceNo || ''} downloaded`);
    } catch {
      toast.error('Failed to download PDF');
    }
  };

  const getShareSummaryText = () => {
    const itemsList = (sale.items || [])
      .map(
        (i) =>
          `• ${i.name} (${i.quantity} x ₹${(i.unitPrice || 0).toLocaleString('en-IN')}) = ₹${(
            i.lineTotal || i.quantity * i.unitPrice || 0
          ).toLocaleString('en-IN')}`
      )
      .join('\n');

    const lines = [
      `*SUHAIMSOFT LUXURY PERFUMES*`,
      `*Tax Invoice:* ${sale.invoiceNo || 'INV'}`,
      `*Date:* ${formattedDate}`,
      `*Customer:* ${customerDisplayName}`,
      ``,
      `*Fragrances:*`,
      itemsList,
      ``,
      `*Subtotal:* ₹${Number(sale.subtotal || 0).toLocaleString('en-IN')}`,
    ];
    if (totalDiscount > 0) {
      lines.push(`*Discount:* -₹${totalDiscount.toLocaleString('en-IN')}`);
    }
    lines.push(`*Grand Total:* ₹${Number(sale.grandTotal || sale.totalAmount || 0).toLocaleString('en-IN')}`);
    lines.push(`*Paid:* ₹${Number(sale.paidAmount || 0).toLocaleString('en-IN')}`);
    if (Number(sale.changeDue || 0) > 0) {
      lines.push(`*Change Returned:* ₹${Number(sale.changeDue).toLocaleString('en-IN')}`);
    }
    if (Number(sale.balanceDue || 0) > 0) {
      lines.push(`*Balance Due:* ₹${Number(sale.balanceDue).toLocaleString('en-IN')}`);
    }
    lines.push(`*Payment Mode:* ${String(paymentMethodUsed).toUpperCase()}`);
    lines.push(`*Status:* ${String(sale.paymentStatus || sale.status || 'PAID').toUpperCase()}`);
    lines.push(``);
    lines.push(`Thank you for choosing SuhaimSoft Fragrances!`);
    return lines.join('\n');
  };

  const handleNativeShare = async () => {
    setIsSharing(true);
    try {
      const doc = createSaleInvoicePdfDoc(sale);
      if (doc) {
        const blob = doc.output('blob');
        const file = new File([blob], `Invoice-${sale.invoiceNo || 'sale'}.pdf`, {
          type: 'application/pdf',
        });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Tax Invoice ${sale.invoiceNo}`,
            text: `Tax Invoice ${sale.invoiceNo} from SuhaimSoft Perfume ERP`,
            files: [file],
          });
          toast.success('Invoice PDF shared');
          return;
        }
      }
      if (navigator.share) {
        await navigator.share({
          title: `Tax Invoice ${sale.invoiceNo}`,
          text: getShareSummaryText(),
        });
        toast.success('Invoice shared');
      } else {
        generateSaleInvoicePdf(sale);
        try {
          await navigator.clipboard.writeText(getShareSummaryText());
        } catch {
          // ignore clipboard denial
        }
        toast.info('System share unavailable in this browser — PDF downloaded cleanly');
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
        {/* Header */}
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 bg-white border-b border-slate-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center space-x-2">
              <h3 className="font-semibold text-sm sm:text-base text-slate-900 tracking-tight truncate">
                Tax Invoice &mdash; {sale.invoiceNo || 'INV'}
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wider shrink-0">
                {sale.paymentStatus || sale.status || 'PAID'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              <span>{customerDisplayName}</span>
              {customerPhone && <span> &bull; {customerPhone}</span>}
              <span> &bull; {formattedDate}</span>
              <span className="font-semibold text-slate-700 ml-1.5">
                (₹{Number(sale.grandTotal || sale.totalAmount || 0).toLocaleString('en-IN')})
              </span>
              {Number(sale.changeDue || 0) > 0 && (
                <span className="font-semibold text-emerald-700 ml-1.5">
                  &bull; Change: ₹{Number(sale.changeDue).toLocaleString('en-IN')}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              disabled={isSharing}
              onClick={handleNativeShare}
              title="Share Invoice PDF"
              aria-label="Share Tax Invoice PDF"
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
              aria-label="Close invoice viewer"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 bg-white relative overflow-hidden flex flex-col">
          {(!iframeLoaded || loadingPdf) && blobUrl && (
            <div className="absolute inset-0 bg-white z-10 flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              <div className="text-center">
                <p className="text-xs font-semibold text-slate-800">Loading Tax Invoice...</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Preparing PDF document</p>
              </div>
            </div>
          )}

          {blobUrl ? (
            <iframe
              src={`${blobUrl}#toolbar=1&navpanes=0&view=FitH`}
              title={`Tax Invoice ${sale.invoiceNo}`}
              className={`w-full h-full border-0 bg-white transition-opacity duration-200 ${
                iframeLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              onLoad={() => setIframeLoaded(true)}
            />
          ) : loadingPdf ? (
            <div className="flex-1 flex flex-col items-center justify-center space-y-2">
              <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
              <p className="text-xs text-slate-500">Generating Tax Invoice PDF...</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 space-y-2 p-6 text-center">
              <p className="text-sm font-semibold text-slate-800">Unable to preview document</p>
              <button
                type="button"
                onClick={handleDownload}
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

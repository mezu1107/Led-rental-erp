import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../lib/format';
import { downloadReceiptPdf, type PrintableReceiptData } from '../lib/pdfGenerator';
import { Modal } from './ui/Modal';

interface ReceiptPreviewModalProps {
  open: boolean;
  onClose: () => void;
  receipt: PrintableReceiptData | null;
}

export function ReceiptPreviewModal({ open, onClose, receipt }: ReceiptPreviewModalProps) {
  const { settings, notify } = useAuth();
  const [format, setFormat] = useState<'A4' | '80mm' | '58mm'>(settings.default_print_format || 'A4');
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    setFormat(settings.default_print_format || 'A4');
  }, [settings.default_print_format]);

  useEffect(() => {
    if (!receipt) return;
    QRCode.toDataURL(receipt.qrValue || receipt.receiptNumber, { width: 140, margin: 1 })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [receipt]);

  if (!receipt) return null;

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      notify('Printer dialog unavailable — downloaded PDF instead', 'info');
      void downloadReceiptPdf(receipt, settings, format);
    }
  };

  const handleDownloadPdf = async () => {
    await downloadReceiptPdf(receipt, settings, format);
    notify(`Downloaded ${receipt.receiptNumber} (${format}) PDF`);
  };

  const widthClass =
    format === '58mm'
      ? 'max-w-[260px] print-thermal-58 text-[11px]'
      : format === '80mm'
      ? 'max-w-[330px] print-thermal-80 text-xs'
      : 'max-w-2xl text-sm';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Receipt Preview · ${receipt.receiptNumber}`}
      description="Switch between A4 standard invoice sheet, 80mm, or 58mm thermal printer roll, print directly, or save vector PDF."
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2 no-print">
          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-white/80 p-1">
            {(['A4', '80mm', '58mm'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormat(fmt)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  format === fmt
                    ? 'bg-[var(--primary)] text-white shadow-xs'
                    : 'text-[var(--muted-foreground)] hover:text-[#172554]'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3.5 py-2 text-xs font-semibold text-[#172554] hover:bg-[var(--accent)] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
          </div>
        </div>
      }
    >
      <div className="flex justify-center rounded-2xl bg-slate-100/80 p-4">
        <div
          className={`print-area w-full ${widthClass} rounded-xl border border-slate-200 bg-white p-5 text-[#172554] shadow-sm`}
        >
          {/* Company Header */}
          <div className={`border-b border-dashed border-slate-300 pb-3 ${format === 'A4' ? 'flex items-start justify-between gap-4' : 'text-center'}`}>
            <div className={format === 'A4' ? '' : 'flex flex-col items-center'}>
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#172554] text-[10px] font-bold text-white">
                  VT
                </div>
                <div className="font-display text-sm font-bold">{settings.company_name}</div>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{settings.address}</div>
              <div className="text-[11px] text-slate-500">
                {settings.phone} · {settings.tax_number}
              </div>
            </div>
            <div className={format === 'A4' ? 'text-right' : 'mt-2'}>
              <div className="text-xs font-bold uppercase tracking-wide text-[#2563EB]">{receipt.title}</div>
              <div className="font-mono text-xs font-semibold">{receipt.receiptNumber}</div>
              <div className="text-[11px] text-slate-500">{receipt.dateTime}</div>
            </div>
          </div>

          {/* Party & Reference */}
          <div className="mt-3 space-y-1 border-b border-dashed border-slate-300 pb-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{receipt.partyLabel}:</span>
              <span className="font-semibold text-right">{receipt.partyName}</span>
            </div>
            {receipt.referenceValue && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{receipt.referenceLabel}:</span>
                <span className="font-mono text-right">{receipt.referenceValue}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Method:</span>
              <span className="font-medium text-right">{receipt.paymentMethod}</span>
            </div>
            {receipt.description && (
              <div className="pt-1 text-[11px] text-slate-600">{receipt.description}</div>
            )}
          </div>

          {/* Line Items if any */}
          {receipt.items && receipt.items.length > 0 && (
            <div className="mt-3 border-b border-dashed border-slate-300 pb-3">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="py-1 font-medium">Item</th>
                    <th className="py-1 text-right font-medium">Qty</th>
                    <th className="py-1 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipt.items.map((it, idx) => (
                    <tr key={`${it.name}-${idx}`}>
                      <td className="py-1.5 pr-2 font-medium">{it.name}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {it.qty}
                        {it.days && it.days > 1 ? `×${it.days}d` : ''}
                      </td>
                      <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(it.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Totals */}
          <div className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Total Amount</span>
              <span className="font-mono font-medium tabular-nums">{formatCurrency(receipt.totalAmount)}</span>
            </div>
            <div className="flex justify-between text-emerald-700 font-semibold">
              <span>Paid Amount</span>
              <span className="font-mono tabular-nums">{formatCurrency(receipt.paidAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 font-semibold">
              <span>Remaining Balance</span>
              <span className="font-mono tabular-nums">{formatCurrency(receipt.remainingBalance)}</span>
            </div>
          </div>

          {/* QR + Signature */}
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-slate-300 pt-3">
            <div className="flex items-center gap-2.5">
              {qrUrl && <img src={qrUrl} alt="Receipt verification QR" className="h-14 w-14 rounded" />}
              <div className="text-[10px] text-slate-500">
                <div className="font-mono">{receipt.qrValue || receipt.receiptNumber}</div>
                <div>Verified VisionTech Ledger</div>
              </div>
            </div>
            <div className="text-right text-[10px] text-slate-500">
              <div className="mb-4 h-4 w-28 border-b border-slate-400" />
              <div>Authorized Signature</div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

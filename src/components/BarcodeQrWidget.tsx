import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { Download, Printer } from 'lucide-react';

interface BarcodeQrWidgetProps {
  qrValue: string;
  barcodeValue?: string;
  title?: string;
  subtitle?: string;
  onPrintLabel?: () => void;
}

export function BarcodeQrWidget({
  qrValue,
  barcodeValue,
  title,
  subtitle,
  onPrintLabel,
}: BarcodeQrWidgetProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    QRCode.toDataURL(qrValue || 'VT:ERP', { width: 160, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [qrValue]);

  useEffect(() => {
    if (!barcodeValue || !barcodeSvgRef.current) return;
    try {
      JsBarcode(barcodeSvgRef.current, barcodeValue, {
        format: /^\d{12,13}$/.test(barcodeValue) ? 'EAN13' : 'CODE128',
        width: 1.7,
        height: 44,
        displayValue: true,
        fontSize: 11,
        background: 'transparent',
        lineColor: '#172554',
      });
    } catch {
      JsBarcode(barcodeSvgRef.current, barcodeValue, {
        format: 'CODE128',
        width: 1.7,
        height: 44,
        displayValue: true,
        fontSize: 11,
        background: 'transparent',
        lineColor: '#172554',
      });
    }
  }, [barcodeValue]);

  const downloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${(qrValue || 'qr').replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    a.click();
  };

  return (
    <div className="glass-card rounded-2xl p-4 space-y-3">
      {(title || subtitle) && (
        <div>
          {title && <div className="font-display text-sm font-semibold">{title}</div>}
          {subtitle && <div className="text-xs text-[var(--muted-foreground)]">{subtitle}</div>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-4 rounded-xl bg-white/85 p-3 border border-[var(--border)]">
        {qrDataUrl && (
          <div className="flex flex-col items-center">
            <img src={qrDataUrl} alt={`QR Code for ${qrValue}`} className="h-28 w-28 rounded-lg" />
            <span className="mt-1 font-mono text-[11px] text-[var(--muted-foreground)]">{qrValue}</span>
          </div>
        )}
        {barcodeValue && (
          <div className="flex flex-col items-center">
            <svg ref={barcodeSvgRef} className="max-w-full" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={downloadQr}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-medium text-[#172554] hover:bg-[var(--accent)]"
        >
          <Download className="h-3.5 w-3.5" />
          Download QR
        </button>
        {onPrintLabel && (
          <button
            type="button"
            onClick={onPrintLabel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF Label
          </button>
        )}
      </div>
    </div>
  );
}

import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import type { CompanySettings } from '../context/AuthContext';
import { formatCurrency } from './format';

export interface DocumentLineItem {
  product_id?: string;
  product_code?: string;
  name: string;
  description?: string;
  qty: number;
  days: number;
  unit_price: number;
  line_total: number;
}

async function generateQrDataUrl(value: string): Promise<string> {
  return QRCode.toDataURL(value || 'VT:ERP', { width: 140, margin: 1 });
}

function generateBarcodeDataUrl(value: string): string {
  const canvas = document.createElement('canvas');
  try {
    JsBarcode(canvas, value || '8901234500018', {
      format: /^\d{12,13}$/.test(value) ? 'EAN13' : 'CODE128',
      width: 2,
      height: 44,
      displayValue: true,
      fontSize: 11,
      margin: 4,
    });
  } catch {
    JsBarcode(canvas, value || 'PRD-1001', {
      format: 'CODE128',
      width: 2,
      height: 44,
      displayValue: true,
      fontSize: 11,
      margin: 4,
    });
  }
  return canvas.toDataURL('image/png');
}

function drawCompanyHeader(doc: jsPDF, settings: CompanySettings, docLabel: string, docNumber: string): number {
  doc.setFillColor(23, 37, 84); // #172554 Navy
  doc.roundedRect(14, 12, 12, 12, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('VT', 16.8, 19.6);

  doc.setTextColor(23, 37, 84);
  doc.setFontSize(14);
  doc.text(settings.company_name, 29, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`${settings.address} · ${settings.phone} · ${settings.email}`, 29, 22);
  doc.text(`Tax Reg: ${settings.tax_number}`, 29, 26.5);

  doc.setTextColor(37, 99, 235); // #2563EB
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(docLabel.toUpperCase(), 196, 18, { align: 'right' });
  doc.setTextColor(23, 37, 84);
  doc.setFontSize(10);
  doc.text(docNumber, 196, 24, { align: 'right' });

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 31, 196, 31);
  return 37;
}

export async function downloadDocumentPdf(
  type: 'Invoice' | 'Quotation',
  docData: {
    docNumber: string;
    status: string;
    clientName: string;
    clientPhone?: string;
    clientEmail?: string;
    secondaryLabel: string;
    secondaryValue: string;
    dateLabel: string;
    dateValue: string;
    dueLabel: string;
    dueValue: string;
    items: DocumentLineItem[];
    subtotal: number;
    discount: number;
    taxRate: number;
    taxAmount: number;
    totalAmount: number;
    paidAmount?: number;
    balanceDue?: number;
    terms?: string;
    notes?: string;
    qrValue: string;
  },
  settings: CompanySettings
): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = drawCompanyHeader(doc, settings, type, docData.docNumber);

  // Client & Meta Box
  doc.setFillColor(244, 247, 252);
  doc.roundedRect(14, y, 182, 24, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO / CLIENT', 18, y + 6);
  doc.text('DOCUMENT DETAILS', 120, y + 6);

  doc.setTextColor(23, 37, 84);
  doc.setFontSize(10.5);
  doc.text(docData.clientName, 18, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${docData.clientPhone || ''} ${docData.clientEmail ? '· ' + docData.clientEmail : ''}`, 18, y + 17);
  doc.text(`${docData.secondaryLabel}: ${docData.secondaryValue}`, 18, y + 21.5);

  doc.text(`${docData.dateLabel}: ${docData.dateValue}`, 120, y + 12);
  doc.text(`${docData.dueLabel}: ${docData.dueValue}`, 120, y + 17);
  doc.text(`Status: ${docData.status}`, 120, y + 21.5);

  y += 31;

  // Table Header
  doc.setFillColor(23, 37, 84);
  doc.rect(14, y, 182, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('#', 17, y + 5.5);
  doc.text('LED Screen / Service Description', 25, y + 5.5);
  doc.text('Qty', 118, y + 5.5, { align: 'right' });
  doc.text('Days', 135, y + 5.5, { align: 'right' });
  doc.text('Rate', 163, y + 5.5, { align: 'right' });
  doc.text('Line Total', 193, y + 5.5, { align: 'right' });
  y += 10;

  doc.setFont('helvetica', 'normal');
  docData.items.forEach((item, idx) => {
    if (y > 240) {
      doc.addPage();
      y = 20;
    }
    doc.setTextColor(23, 37, 84);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(String(idx + 1), 17, y + 3);
    doc.text(item.name.slice(0, 52), 25, y + 3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(String(item.qty), 118, y + 3, { align: 'right' });
    doc.text(String(item.days), 135, y + 3, { align: 'right' });
    doc.text(formatCurrency(item.unit_price), 163, y + 3, { align: 'right' });
    doc.text(formatCurrency(item.line_total), 193, y + 3, { align: 'right' });

    if (item.description) {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(item.description.slice(0, 72), 25, y + 7.2);
      y += 11;
    } else {
      y += 8;
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y - 1, 196, y - 1);
  });

  y += 6;
  const qrUrl = await generateQrDataUrl(docData.qrValue);
  doc.addImage(qrUrl, 'PNG', 14, y, 26, 26);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Verify Code: ${docData.qrValue}`, 14, y + 29);

  // Totals Box
  const tx = 122;
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal:', tx, y + 4);
  doc.text(formatCurrency(docData.subtotal), 193, y + 4, { align: 'right' });
  doc.text('Discount:', tx, y + 9.5);
  doc.text(`-${formatCurrency(docData.discount)}`, 193, y + 9.5, { align: 'right' });
  doc.text(`Tax (${docData.taxRate}%):`, tx, y + 15);
  doc.text(formatCurrency(docData.taxAmount), 193, y + 15, { align: 'right' });

  doc.setDrawColor(37, 99, 235);
  doc.line(tx, y + 18, 196, y + 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(23, 37, 84);
  doc.text('Grand Total:', tx, y + 24);
  doc.text(formatCurrency(docData.totalAmount), 193, y + 24, { align: 'right' });

  if (docData.paidAmount !== undefined) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(22, 163, 74);
    doc.text('Paid Amount:', tx, y + 30);
    doc.text(formatCurrency(docData.paidAmount), 193, y + 30, { align: 'right' });
    doc.setTextColor(220, 38, 38);
    doc.setFont('helvetica', 'bold');
    doc.text('Balance Due:', tx, y + 35.5);
    doc.text(formatCurrency(docData.balanceDue ?? 0), 193, y + 35.5, { align: 'right' });
  }

  y += 44;
  if (docData.terms || settings.bank_details) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(23, 37, 84);
    doc.text('Terms & Settlement Details:', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const lines = doc.splitTextToSize(`${docData.terms || settings.default_terms}\nBank: ${settings.bank_details}`, 182);
    doc.text(lines, 14, y + 5);
  }

  doc.setDrawColor(148, 163, 184);
  doc.line(140, 272, 194, 272);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Signature · VisionTech ERP', 167, 277, { align: 'center' });

  doc.save(`${docData.docNumber}.pdf`);
}

export interface PrintableReceiptData {
  title: string;
  receiptNumber: string;
  dateTime: string;
  partyLabel: string;
  partyName: string;
  referenceLabel: string;
  referenceValue: string;
  paymentMethod: string;
  totalAmount: number;
  paidAmount: number;
  remainingBalance: number;
  description: string;
  qrValue: string;
  items?: Array<{ name: string; qty: number; days?: number; unit_price: number; line_total: number }>;
}

export async function downloadReceiptPdf(
  receipt: PrintableReceiptData,
  settings: CompanySettings,
  format: 'A4' | '80mm' | '58mm' = 'A4'
): Promise<void> {
  const qrUrl = await generateQrDataUrl(receipt.qrValue || receipt.receiptNumber);

  if (format === 'A4') {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    let y = drawCompanyHeader(doc, settings, receipt.title, receipt.receiptNumber);

    doc.setFillColor(244, 247, 252);
    doc.roundedRect(14, y, 182, 34, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(receipt.partyLabel.toUpperCase(), 18, y + 7);
    doc.text('TRANSACTION METADATA', 118, y + 7);

    doc.setTextColor(23, 37, 84);
    doc.setFontSize(11);
    doc.text(receipt.partyName, 18, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`${receipt.referenceLabel}: ${receipt.referenceValue || 'N/A'}`, 18, y + 20.5);
    doc.text(`Description: ${receipt.description}`, 18, y + 27);

    doc.text(`Date & Time: ${receipt.dateTime}`, 118, y + 14);
    doc.text(`Method: ${receipt.paymentMethod}`, 118, y + 20.5);
    doc.text(`Receipt #: ${receipt.receiptNumber}`, 118, y + 27);

    y += 42;
    if (receipt.items && receipt.items.length > 0) {
      doc.setFillColor(23, 37, 84);
      doc.rect(14, y, 182, 7.5, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('Item', 18, y + 5);
      doc.text('Qty', 124, y + 5, { align: 'right' });
      doc.text('Rate', 158, y + 5, { align: 'right' });
      doc.text('Amount', 193, y + 5, { align: 'right' });
      y += 10;
      doc.setFont('helvetica', 'normal');
      receipt.items.forEach((it) => {
        doc.setTextColor(23, 37, 84);
        doc.text(it.name.slice(0, 50), 18, y + 3);
        doc.text(`${it.qty}${it.days ? ` × ${it.days}d` : ''}`, 124, y + 3, { align: 'right' });
        doc.text(formatCurrency(it.unit_price), 158, y + 3, { align: 'right' });
        doc.text(formatCurrency(it.line_total), 193, y + 3, { align: 'right' });
        y += 7;
      });
      y += 4;
    }

    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(110, y, 86, 30, 2, 2);
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Total Amount:', 115, y + 8);
    doc.text(formatCurrency(receipt.totalAmount), 191, y + 8, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(22, 163, 74);
    doc.text('Paid Amount:', 115, y + 16);
    doc.text(formatCurrency(receipt.paidAmount), 191, y + 16, { align: 'right' });
    doc.setTextColor(23, 37, 84);
    doc.text('Remaining Balance:', 115, y + 24);
    doc.text(formatCurrency(receipt.remainingBalance), 191, y + 24, { align: 'right' });

    doc.addImage(qrUrl, 'PNG', 14, y, 28, 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`QR Verify: ${receipt.qrValue}`, 14, y + 32);

    doc.line(140, y + 52, 194, y + 52);
    doc.text('Authorized Signature', 167, y + 57, { align: 'center' });
    doc.save(`${receipt.receiptNumber}-A4.pdf`);
    return;
  }

  // Thermal Receipt PDF (58mm or 80mm)
  const widthMm = format === '58mm' ? 58 : 80;
  const heightMm = 175 + (receipt.items?.length || 0) * 8;
  const doc = new jsPDF({ unit: 'mm', format: [widthMm, heightMm] });
  const pad = 4;
  const maxW = widthMm - pad * 2;
  let y = 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(format === '58mm' ? 9 : 10.5);
  doc.text(settings.company_name, widthMm / 2, y, { align: 'center' });
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(settings.phone, widthMm / 2, y, { align: 'center' });
  y += 4;
  doc.text('------------------------------------------'.slice(0, widthMm === 58 ? 28 : 40), widthMm / 2, y, { align: 'center' });
  y += 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(receipt.title.toUpperCase(), widthMm / 2, y, { align: 'center' });
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`No: ${receipt.receiptNumber}`, pad, y);
  y += 3.8;
  doc.text(`Date: ${receipt.dateTime}`, pad, y);
  y += 3.8;
  doc.text(`${receipt.partyLabel}: ${receipt.partyName.slice(0, 26)}`, pad, y);
  y += 3.8;
  if (receipt.referenceValue) {
    doc.text(`${receipt.referenceLabel}: ${receipt.referenceValue}`, pad, y);
    y += 3.8;
  }
  doc.text(`Method: ${receipt.paymentMethod}`, pad, y);
  y += 4.5;

  if (receipt.items && receipt.items.length > 0) {
    doc.line(pad, y, widthMm - pad, y);
    y += 4;
    receipt.items.forEach((it) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(it.name.slice(0, format === '58mm' ? 22 : 30), pad, y);
      y += 3.5;
      doc.setFont('helvetica', 'normal');
      doc.text(`${it.qty} x ${formatCurrency(it.unit_price)}`, pad, y);
      doc.text(formatCurrency(it.line_total), widthMm - pad, y, { align: 'right' });
      y += 4;
    });
  }

  doc.line(pad, y, widthMm - pad, y);
  y += 4.5;
  doc.setFontSize(7.5);
  doc.text('Total:', pad, y);
  doc.text(formatCurrency(receipt.totalAmount), widthMm - pad, y, { align: 'right' });
  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.text('Paid:', pad, y);
  doc.text(formatCurrency(receipt.paidAmount), widthMm - pad, y, { align: 'right' });
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.text('Balance:', pad, y);
  doc.text(formatCurrency(receipt.remainingBalance), widthMm - pad, y, { align: 'right' });
  y += 6;

  doc.addImage(qrUrl, 'PNG', widthMm / 2 - 11, y, 22, 22);
  y += 26;
  doc.setFontSize(6.8);
  doc.text('Authorized Signature: ______________', widthMm / 2, y, { align: 'center' });
  y += 5;
  doc.text('Thank you for choosing VisionTech', widthMm / 2, y, { align: 'center', maxWidth: maxW });

  doc.save(`${receipt.receiptNumber}-${format}.pdf`);
}

export async function downloadProductLabelPdf(
  product: {
    product_code: string;
    sku: string;
    barcode: string;
    qr_code_value: string;
    name: string;
    screen_size: string;
    pixel_pitch: string;
    rental_rate: number;
  },
  settings: CompanySettings
): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: [100, 62] });
  const qrUrl = await generateQrDataUrl(product.qr_code_value);
  const barcodeUrl = generateBarcodeDataUrl(product.barcode);

  doc.setDrawColor(23, 37, 84);
  doc.roundedRect(3, 3, 94, 56, 2, 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(37, 99, 235);
  doc.text(settings.company_name.toUpperCase(), 6, 8.5);

  doc.setTextColor(23, 37, 84);
  doc.setFontSize(10);
  doc.text(product.name.slice(0, 34), 6, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Code: ${product.product_code} · SKU: ${product.sku}`, 6, 19);
  doc.text(`Spec: ${product.pixel_pitch} · ${product.screen_size} · Rate: ${formatCurrency(product.rental_rate)}/day`, 6, 23.5);

  doc.addImage(qrUrl, 'PNG', 6, 27, 26, 26);
  doc.addImage(barcodeUrl, 'PNG', 35, 30, 58, 22);

  doc.save(`${product.product_code}-label.pdf`);
}

import { formatPKR, toDateObj } from '@/src/types/pos';
import type { ReceiptData } from '@/src/components/ThermalReceipt';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

function sanitizeAscii(text: string): string {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function padRight(text: string, width: number): string {
  const clean = sanitizeAscii(text);
  if (clean.length >= width) return clean.slice(0, width);
  return clean + ' '.repeat(width - clean.length);
}

function padLeft(text: string, width: number): string {
  const clean = sanitizeAscii(text);
  if (clean.length >= width) return clean.slice(0, width);
  return ' '.repeat(width - clean.length) + clean;
}

function twoCol(left: string, right: string, width: number): string {
  const r = sanitizeAscii(right);
  const maxLeft = Math.max(1, width - r.length - 1);
  const l = sanitizeAscii(left).slice(0, maxLeft);
  const gap = Math.max(1, width - l.length - r.length);
  return `${l}${' '.repeat(gap)}${r}`;
}

function wrapText(text: string, width: number): string[] {
  const clean = sanitizeAscii(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.slice(0, width);
      if (word.length > width) {
        let rest = word.slice(width);
        lines.push(current);
        while (rest.length > width) {
          lines.push(rest.slice(0, width));
          rest = rest.slice(width);
        }
        current = rest;
      }
    } else if (current.length + 1 + word.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, width);
    }
  }
  if (current) lines.push(current);
  return lines;
}

class EscPosBuilder {
  private bytes: number[] = [];

  raw(...values: number[]): this {
    this.bytes.push(...values);
    return this;
  }

  init(): this {
    return this.raw(ESC, 0x40);
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const code = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw(ESC, 0x61, code);
  }

  bold(enabled: boolean): this {
    return this.raw(ESC, 0x45, enabled ? 1 : 0);
  }

  doubleHeight(enabled: boolean): this {
    return this.raw(GS, 0x21, enabled ? 0x01 : 0x00);
  }

  textLine(line = ''): this {
    const clean = sanitizeAscii(line);
    for (let i = 0; i < clean.length; i++) {
      this.bytes.push(clean.charCodeAt(i));
    }
    return this.raw(LF);
  }

  rule(width: number, ch = '-'): this {
    return this.textLine(ch.repeat(width));
  }

  feedAndCut(lines = 4): this {
    for (let i = 0; i < lines; i++) {
      this.bytes.push(LF);
    }
    // Partial cut (GS V 66 0)
    return this.raw(GS, 0x56, 0x42, 0x00);
  }

  toBase64(): string {
    const uint8 = new Uint8Array(this.bytes);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < uint8.length; i += chunkSize) {
      const slice = uint8.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
}

export function encodeReceiptToEscPosBase64(receipt: ReceiptData): string {
  const { sale, items, paperSize, settings } = receipt;
  const width = paperSize === '58mm' ? 32 : 48;
  const dt = toDateObj(sale.createdAt || sale.clientCreatedAt);
  const totalDiscount = Number((sale.itemDiscountTotal + sale.orderDiscount).toFixed(2));

  const b = new EscPosBuilder();
  b.init();

  // Header
  b.align('center').bold(true).doubleHeight(true);
  for (const line of wrapText(settings.businessName.toUpperCase(), width)) {
    b.textLine(line);
  }
  b.doubleHeight(false).bold(false);

  if (settings.address) {
    for (const line of wrapText(settings.address, width)) {
      b.textLine(line);
    }
  }
  b.textLine(`Contact: ${sanitizeAscii(settings.contactNumber)}`);
  b.align('left').rule(width, '-');

  // Metadata
  b.bold(true).textLine(twoCol('Invoice:', sale.invoiceNumber, width)).bold(false);
  const dateStr = `${dt.toLocaleDateString('en-PK')} ${dt.toLocaleTimeString('en-PK', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
  b.textLine(twoCol('Date:', dateStr, width));
  b.textLine(twoCol('Cashier:', sale.cashierName, width));
  if (sale.customerName) {
    b.textLine(twoCol('Customer:', sale.customerName, width));
  }
  b.rule(width, '-');

  // Column layout matching width (32 cols for 58mm, 48 cols for 80mm)
  const qtyW = 5;
  const priceW = paperSize === '58mm' ? 7 : 9;
  const amtW = paperSize === '58mm' ? 8 : 10;
  const nameW = Math.max(8, width - qtyW - priceW - amtW);

  b.bold(true);
  b.textLine(
    padRight('Item', nameW) +
      padLeft('Qty', qtyW) +
      padLeft('Rate', priceW) +
      padLeft('Amt', amtW)
  );
  b.bold(false);
  b.rule(width, '-');

  // Line items
  for (const item of items) {
    const wrapped = wrapText(item.productName, nameW);
    const firstLine = wrapped[0] || '';
    b.textLine(
      padRight(firstLine, nameW) +
        padLeft(String(item.qty), qtyW) +
        padLeft(String(item.unitPrice), priceW) +
        padLeft(String(item.lineTotal), amtW)
    );
    for (let i = 1; i < wrapped.length; i++) {
      b.textLine(wrapped[i]);
    }
    if (item.discount > 0) {
      b.textLine(`  Disc: -${item.discount}`);
    }
  }

  b.rule(width, '-');

  // Totals
  b.textLine(twoCol('Subtotal:', formatPKR(sale.subtotal), width));
  if (totalDiscount > 0) {
    b.textLine(twoCol('Discount:', `-${formatPKR(totalDiscount)}`, width));
  }
  if (sale.taxAmount > 0) {
    b.textLine(twoCol('Tax:', formatPKR(sale.taxAmount), width));
  }

  b.rule(width, '=');
  b.bold(true).doubleHeight(true);
  b.textLine(twoCol('TOTAL:', formatPKR(sale.grandTotal), width));
  b.doubleHeight(false).bold(false);
  b.rule(width, '=');

  b.textLine(twoCol('Payment:', sale.paymentMethod, width));
  if (sale.payments.length > 1) {
    for (const p of sale.payments) {
      b.textLine(twoCol(`  ${p.method}:`, formatPKR(p.amount), width));
    }
  }
  b.textLine(twoCol('Received:', formatPKR(sale.amountReceived), width));
  b.textLine(twoCol('Change:', formatPKR(sale.changeGiven), width));
  if (sale.creditAmount > 0) {
    b.bold(true);
    b.textLine(twoCol('Credit Due:', formatPKR(sale.creditAmount), width));
    b.bold(false);
  }

  if (sale.notes) {
    b.rule(width, '-');
    for (const line of wrapText(`Note: ${sale.notes}`, width)) {
      b.textLine(line);
    }
  }

  b.rule(width, '-');
  b.align('center');
  for (const line of wrapText(settings.receiptFooter || 'Thank you for shopping with us!', width)) {
    b.textLine(line);
  }
  b.feedAndCut(4);

  return b.toBase64();
}

export function encodeTestReceiptToEscPosBase64(
  paperSize: '58mm' | '80mm',
  businessName: string,
  contactNumber: string
): string {
  const width = paperSize === '58mm' ? 32 : 48;
  const now = new Date();
  const b = new EscPosBuilder();
  b.init();
  b.align('center').bold(true).doubleHeight(true);
  b.textLine(sanitizeAscii(businessName.toUpperCase()).slice(0, width));
  b.doubleHeight(false).bold(false);
  b.textLine('THERMAL PRINTER TEST');
  b.textLine(`Paper Width: ${paperSize} (${width} chars)`);
  b.textLine(`Contact: ${sanitizeAscii(contactNumber)}`);
  b.align('left').rule(width, '-');
  b.textLine(twoCol('Status:', 'CONNECTED OK', width));
  b.textLine(twoCol('Date:', now.toLocaleDateString('en-PK'), width));
  b.textLine(twoCol('Time:', now.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' }), width));
  b.rule(width, '=');
  b.align('center').textLine('0123456789'.repeat(Math.floor(width / 10)));
  b.textLine('Dubai Mart POS Android Print');
  b.feedAndCut(4);
  return b.toBase64();
}

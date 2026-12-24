import React from 'react';
import { formatPKR, toDateObj, type AppSettings, type Sale } from '@/src/types/pos';
import type { CartLineItem } from '@/src/lib/offlineDb';

export interface ReceiptData {
  sale: Sale;
  items: Array<{
    productName: string;
    qty: number;
    unit: string;
    unitPrice: number;
    discount: number;
    lineTotal: number;
  }>;
  paperSize: '58mm' | '80mm';
  settings: AppSettings['business'];
}

export function buildCartReceiptItems(items: CartLineItem[]) {
  return items.map((i) => ({
    productName: i.productName,
    qty: i.qty,
    unit: i.unit,
    unitPrice: i.unitPrice,
    discount: i.discount,
    lineTotal: i.lineTotal,
  }));
}

export const ThermalReceipt: React.FC<{ receipt: ReceiptData | null }> = ({ receipt }) => {
  if (!receipt) return null;
  const { sale, items, paperSize, settings } = receipt;
  const dt = toDateObj(sale.createdAt || sale.clientCreatedAt);
  const totalDiscount = Number((sale.itemDiscountTotal + sale.orderDiscount).toFixed(2));

  return (
    <div
      id="thermal-print-root"
      className={`${paperSize === '58mm' ? 'paper-58mm w-[58mm] text-[10px]' : 'paper-80mm w-[80mm] text-[11px]'} bg-white text-black font-mono leading-snug p-3 mx-auto border border-neutral-300 print:border-0`}
    >
      <div className="text-center border-b border-dashed border-black pb-2 mb-2">
        <div className="font-bold text-[13px] tracking-tight uppercase">{settings.businessName}</div>
        {settings.address && <div className="text-[9px] mt-0.5">{settings.address}</div>}
        <div className="text-[10px] mt-0.5">Contact: {settings.contactNumber}</div>
      </div>

      <div className="space-y-0.5 text-[10px] border-b border-dashed border-black pb-2 mb-2">
        <div className="flex justify-between">
          <span>Invoice:</span>
          <span className="font-bold">{sale.invoiceNumber}</span>
        </div>
        <div className="flex justify-between">
          <span>Date:</span>
          <span>{dt.toLocaleDateString('en-PK')} {dt.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <div className="flex justify-between">
          <span>Cashier:</span>
          <span>{sale.cashierName}</span>
        </div>
        {sale.customerName && (
          <div className="flex justify-between">
            <span>Customer:</span>
            <span>{sale.customerName}</span>
          </div>
        )}
      </div>

      <table className="w-full border-collapse text-[10px] mb-2">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-1 pr-1 font-bold">Product</th>
            <th className="py-1 px-1 text-right font-bold">Qty</th>
            <th className="py-1 px-1 text-right font-bold">Price</th>
            <th className="py-1 pl-1 text-right font-bold">Amt</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={idx} className="border-b border-dotted border-neutral-400">
              <td className="py-1 pr-1 break-words max-w-[110px]">
                {item.productName}
                {item.discount > 0 && <div className="text-[9px]">Disc: -{item.discount}</div>}
              </td>
              <td className="py-1 px-1 text-right tabular-nums whitespace-nowrap">{item.qty}</td>
              <td className="py-1 px-1 text-right tabular-nums whitespace-nowrap">{item.unitPrice}</td>
              <td className="py-1 pl-1 text-right tabular-nums whitespace-nowrap font-bold">{item.lineTotal}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-dashed border-black pt-2 space-y-1 text-[10px]">
        <div className="flex justify-between">
          <span>Subtotal:</span>
          <span className="tabular-nums">{formatPKR(sale.subtotal)}</span>
        </div>
        {totalDiscount > 0 && (
          <div className="flex justify-between">
            <span>Discount:</span>
            <span className="tabular-nums">-{formatPKR(totalDiscount)}</span>
          </div>
        )}
        {sale.taxAmount > 0 && (
          <div className="flex justify-between">
            <span>Tax:</span>
            <span className="tabular-nums">{formatPKR(sale.taxAmount)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-[12px] border-t border-black pt-1 mt-1">
          <span>Grand Total:</span>
          <span className="tabular-nums">{formatPKR(sale.grandTotal)}</span>
        </div>
        <div className="flex justify-between pt-1">
          <span>Payment Method:</span>
          <span>{sale.paymentMethod}</span>
        </div>
        {sale.payments.length > 1 && (
          <div className="text-[9px] pl-2 space-y-0.5">
            {sale.payments.map((p, i) => (
              <div key={i} className="flex justify-between">
                <span>{p.method}:</span>
                <span>{formatPKR(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex justify-between">
          <span>Amount Received:</span>
          <span className="tabular-nums">{formatPKR(sale.amountReceived)}</span>
        </div>
        <div className="flex justify-between">
          <span>Change:</span>
          <span className="tabular-nums">{formatPKR(sale.changeGiven)}</span>
        </div>
        {sale.creditAmount > 0 && (
          <div className="flex justify-between font-bold">
            <span>Credit Balance:</span>
            <span className="tabular-nums">{formatPKR(sale.creditAmount)}</span>
          </div>
        )}
      </div>

      {sale.notes && (
        <div className="mt-2 pt-1 border-t border-dotted border-black text-[9px]">
          Note: {sale.notes}
        </div>
      )}

      <div className="text-center border-t border-dashed border-black mt-3 pt-2 text-[10px]">
        <div>{settings.receiptFooter || 'Thank you for shopping with us!'}</div>
      </div>
    </div>
  );
};

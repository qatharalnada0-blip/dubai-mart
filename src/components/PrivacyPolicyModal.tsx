import React from 'react';
import { ShieldCheck, X } from 'lucide-react';

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto print:hidden">
      <div className="bg-[#FFFDF9] text-[#24140E] border border-[#E6DDD0] rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6DDD0]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#A87718]" />
            <h2 className="font-display text-lg font-bold">Privacy Policy &amp; Data Safety</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#FAF6F0] text-[#6E584B]"
            aria-label="Close privacy policy"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs leading-relaxed text-[#3B261C]">
          <p className="text-[#6E584B]">
            <strong>Dubai Mart POS</strong> (<code>com.dubaimart.pos</code>) · Effective December 24, 2026
          </p>

          <div>
            <h3 className="font-bold text-sm text-[#24140E] mb-1">1. Data Collected</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Staff Accounts:</strong> Name, email address, and Google sign-in ID via Firebase Authentication for role-based Admin/Cashier access.</li>
              <li><strong>Business Records:</strong> Products, inventory, recipes, sales invoices, expenses, registers, and audit logs stored in Cloud Firestore.</li>
              <li><strong>Customer &amp; Supplier Records:</strong> Names, phone numbers, and ledger balances entered voluntarily for billing and credit tracking.</li>
              <li><strong>Offline Cache:</strong> Pending bills, held orders, and catalog snapshots stored locally on the device via IndexedDB for offline billing and automatic sync.</li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-sm text-[#24140E] mb-1">2. Android Permissions</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Internet &amp; Network State:</strong> Real-time sync and offline/online detection.</li>
              <li><strong>Bluetooth (Paired Devices):</strong> Printing receipts to paired 58mm/80mm Bluetooth thermal printers only. No location tracking.</li>
              <li><strong>USB Host (OTG):</strong> Printing receipts to connected USB thermal printers when explicitly selected.</li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-sm text-[#24140E] mb-1">3. Security &amp; No Ads</h3>
            <p>
              All cloud communication is encrypted over HTTPS/TLS and protected by role-based Firestore Security Rules. We do not sell data, share records with advertisers, or include third-party tracking SDKs.
            </p>
          </div>

          <div>
            <h3 className="font-bold text-sm text-[#24140E] mb-1">4. Contact &amp; Deletion Requests</h3>
            <p>
              To request account or data deletion, contact Dubai Mart Sweets &amp; Bakers via WhatsApp at <strong>+92 336 2201980</strong> or email <strong>qatharalnada0@gmail.com</strong>.
            </p>
          </div>
        </div>

        <div className="px-6 py-3 border-t border-[#E6DDD0] flex flex-wrap items-center justify-between gap-3">
          <a
            href="/privacy-policy.html"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-[#A87718] hover:underline"
          >
            Open standalone policy page
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

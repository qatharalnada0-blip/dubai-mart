import React, { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { ShieldCheck, Store } from 'lucide-react';
import { auth } from '@/src/lib/firebase';
import { PWAInstallButton } from '@/src/components/PWAControls';
import { PrivacyPolicyModal } from '@/src/components/PrivacyPolicyModal';

export const LoginView: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please allow popups and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#24140E] flex flex-col justify-between p-6 md:p-10 text-[#FAF6F0]">
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#382017] border border-[#C6922C]/40 flex items-center justify-center">
            <Store className="w-5 h-5 text-[#C6922C]" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            Dubai Mart Sweets &amp; Bakers
          </span>
        </div>
        <PWAInstallButton variant="dark" />
      </div>

      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch my-8">
        <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
          <div className="text-xs font-medium text-[#C6922C] tracking-wide">
            Bakery Operations &amp; Point of Sale · +92 336 2201980
          </div>
          <h1 className="font-display text-4xl md:text-5xl font-bold leading-tight text-[#FAF6F0] text-balance">
            Complete Bakery POS, Production &amp; Accounting Suite
          </h1>
          <p className="text-sm md:text-base text-[#FAF6F0]/75 leading-relaxed max-w-xl">
            Manage counter billing with 58mm/80mm thermal receipts, raw material recipes, batch production, supplier invoices, cash register closing, and offline synchronization in Pakistani Rupees (PKR).
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2 border-t border-[#FAF6F0]/10">
            <div>
              <div className="text-xs text-[#C6922C] font-semibold">Thermal Printing</div>
              <div className="text-xs text-[#FAF6F0]/70 mt-1">58mm &amp; 80mm receipt layouts</div>
            </div>
            <div>
              <div className="text-xs text-[#C6922C] font-semibold">Offline Billing</div>
              <div className="text-xs text-[#FAF6F0]/70 mt-1">IndexedDB queue &amp; auto-sync</div>
            </div>
            <div>
              <div className="text-xs text-[#C6922C] font-semibold">Role Security</div>
              <div className="text-xs text-[#FAF6F0]/70 mt-1">Admin &amp; Cashier permissions</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#FFFDF9] text-[#24140E] rounded-xl border border-[#E6DDD0] p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A87718]">
              <ShieldCheck className="w-4 h-4" />
              <span>Authenticated Terminal Access</span>
            </div>
            <h2 className="font-display text-2xl font-bold mt-2">Staff Sign In</h2>
            <p className="text-sm text-[#6E584B] mt-2 leading-relaxed">
              Sign in with your verified Google account. Store owners receive Admin access; staff accounts default to Cashier unless promoted by an Administrator.
            </p>

            {error && (
              <div className="mt-4 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="mt-6 w-full flex items-center justify-center gap-3 rounded-lg bg-[#24140E] hover:bg-[#382017] text-[#FAF6F0] py-3.5 px-5 text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#C6922C" d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z" />
              </svg>
              {loading ? 'Signing in...' : 'Continue with Google'}
            </button>
          </div>

          <div className="mt-8 pt-4 border-t border-[#E6DDD0] text-xs text-[#6E584B] flex items-center justify-between">
            <span>Dubai Mart Sweets &amp; Bakers</span>
            <span>PKR · PWA</span>
          </div>
        </div>
      </div>

      <div className="max-w-6xl w-full mx-auto text-xs text-[#FAF6F0]/60 flex flex-wrap items-center justify-between gap-2">
        <span>Dubai Mart Sweets &amp; Bakers · Point of Sale Management</span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowPrivacy(true)}
            className="underline hover:text-[#C6922C] transition-colors"
          >
            Privacy Policy
          </button>
          <span>WhatsApp: +92 336 2201980</span>
        </div>
      </div>

      <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />
    </div>
  );
};

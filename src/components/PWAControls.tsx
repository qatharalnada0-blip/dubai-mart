import React, { useState } from 'react';
import { Download, RefreshCw, WifiOff, CheckCircle2, AlertTriangle } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import { isNativePlatform } from '@/src/lib/nativePlatform';

export const PWAInstallButton: React.FC<{ variant?: 'dark' | 'light' }> = ({ variant = 'dark' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || isNativePlatform()) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
          variant === 'dark'
            ? 'bg-[#C6922C] text-[#24140E] hover:bg-[#d8a33c]'
            : 'bg-[#24140E] text-[#FAF6F0] hover:bg-[#382017]'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            variant === 'dark'
              ? 'border-[#C6922C]/50 text-[#FAF6F0] hover:bg-[#382017]'
              : 'border-[#E6DDD0] text-[#24140E] hover:bg-[#FAF6F0]'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-xl bg-[#FFFDF9] border border-[#E6DDD0] p-6 text-[#24140E]">
              <h3 className="font-display text-lg font-bold">Install Dubai Mart POS</h3>
              <p className="mt-2 text-sm text-[#6E584B] leading-relaxed">
                1. Tap the <strong>Share</strong> icon in the Safari toolbar.<br />
                2. Scroll down and select <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#24140E] py-2.5 text-sm font-semibold text-[#FAF6F0] hover:bg-[#382017]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const SyncStatusControl: React.FC<{
  pendingCount: number;
  failedCount: number;
  isSyncing: boolean;
  onSyncNow: () => void;
  onOpenQueue: () => void;
}> = ({ pendingCount, failedCount, isSyncing, onSyncNow, onOpenQueue }) => {
  const isOnline = useOnlineStatus();

  if (!isOnline) {
    return (
      <button
        type="button"
        onClick={onOpenQueue}
        className="flex items-center gap-2 rounded-lg bg-amber-900/20 border border-amber-700/40 px-3 py-1.5 text-xs font-semibold text-amber-900 whitespace-nowrap shrink-0"
      >
        <WifiOff className="w-3.5 h-3.5 text-amber-700" />
        <span>Offline Mode{pendingCount > 0 ? ` · ${pendingCount} queued` : ''}</span>
      </button>
    );
  }

  if (failedCount > 0) {
    return (
      <button
        type="button"
        onClick={onOpenQueue}
        className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-800 whitespace-nowrap shrink-0"
      >
        <AlertTriangle className="w-3.5 h-3.5 text-red-700" />
        <span>{failedCount} Sync Error{failedCount > 1 ? 's' : ''}</span>
      </button>
    );
  }

  if (pendingCount > 0) {
    return (
      <button
        type="button"
        onClick={onSyncNow}
        disabled={isSyncing}
        className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
        <span>{isSyncing ? 'Syncing...' : `Sync ${pendingCount} Pending`}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpenQueue}
      className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
      title="View Offline Sync Queue"
    >
      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
      <span>Synced</span>
    </button>
  );
};

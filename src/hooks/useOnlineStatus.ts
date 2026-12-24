import { useEffect, useState } from 'react';
import {
  addNetworkStatusListener,
  getInitialOnlineStatus,
  isNativePlatform,
} from '@/src/lib/nativePlatform';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    let active = true;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let removeNativeListener: (() => void) | null = null;
    if (isNativePlatform()) {
      void getInitialOnlineStatus().then((connected) => {
        if (active) setIsOnline(connected);
      });
      void addNetworkStatusListener((connected) => {
        if (active) setIsOnline(connected);
      }).then((handle) => {
        if (handle) {
          removeNativeListener = () => {
            void handle.remove();
          };
        }
      });
    }

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (removeNativeListener) removeNativeListener();
    };
  }, []);

  return isOnline;
}

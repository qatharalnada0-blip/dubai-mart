import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initializeNativeShell, isNativePlatform } from '@/src/lib/nativePlatform';

if (isNativePlatform()) {
  void initializeNativeShell();
} else if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const check = await fetch('/sw.js', {
        method: 'HEAD',
        redirect: 'manual',
        credentials: 'same-origin',
      });
      if (check.ok && !check.redirected && check.type !== 'opaqueredirect') {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      }
    } catch {
      // Skip SW registration when running behind an auth/preview redirect
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);

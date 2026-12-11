import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      className="fixed bottom-4 left-4 z-[95] inline-flex items-center gap-2 rounded-lg bg-[#0D1117] dark:bg-amber-500 text-white dark:text-slate-950 px-3.5 py-2 text-xs font-medium shadow-lg border border-slate-800 dark:border-amber-400"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline mode — calculators and cached pages remain available.</span>
    </div>
  );
}

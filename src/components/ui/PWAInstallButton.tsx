import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export function PWAInstallButton({ className = '' }: { className?: string }) {
  const { canInstall, isIOS, isInstalled, installApp } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (isIOS ? setShowIOSGuide(true) : void installApp())}
        className={`inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#E85D04] hover:text-[#E85D04] transition-colors whitespace-nowrap ${className}`}
      >
        <Download className="w-3.5 h-3.5" />
        Install NIGINE App
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install NIGINE on iOS"
          className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                Install NIGINE on iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <ol className="space-y-3 text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5">
              <li>
                Tap the <Share className="inline w-4 h-4 mx-0.5 text-[#E85D04]" /> Share button in Safari.
              </li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> to launch NIGINE like a native app.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}

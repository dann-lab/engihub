import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Google Maps Platform Quota / Auth Error Listener (Case A Auto-Provisioned Demo Key)
const dispatchQuotaExceeded = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = dispatchQuotaExceeded;
const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  if (args.some((a) => typeof a === 'string' && /OverQuotaMapError|QuotaExceededError/.test(a))) {
    dispatchQuotaExceeded();
  }
  origConsoleError(...args);
};

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {
        // Service worker registration skipped
      });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

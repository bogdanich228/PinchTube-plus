import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/app.css';
import { applyColours, readCachedColours } from '../shared/theme/accent';
import { applyTheme, readCachedTheme } from '../features/auth/app-context';
import { AppProviders } from './providers';
import { AppRouter } from './router';

applyTheme(readCachedTheme());
applyColours(readCachedColours());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <AppRouter />
    </AppProviders>
  </StrictMode>,
);

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

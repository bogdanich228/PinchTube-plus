import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AppProvider } from '../features/auth/app-context';
import { QueueProvider } from '../features/queue/queue-context';
import { I18nProvider } from '../shared/i18n';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <BrowserRouter>
      <I18nProvider>
        <AppProvider>
          <QueueProvider>{children}</QueueProvider>
        </AppProvider>
      </I18nProvider>
    </BrowserRouter>
  );
}

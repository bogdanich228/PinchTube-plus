/* Account.tsx — compact account page used from the phone navigation. */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api/client';
import type { VideoDto } from '../../shared/api/types';
import { IconDownload, IconLogout, IconQueue, IconSettings } from '../../shared/ui/Icons';
import { LanguageMenu, LanguageMenuItem } from '../../shared/i18n/LanguageSelector';
import { useI18n } from '../../shared/i18n';
import { VideoRail } from '../library/VideoRail';
import { useApp } from '../auth/app-context';

export function Account() {
  const { user, logout } = useApp();
  const { t } = useI18n();
  const [history, setHistory] = useState<VideoDto[]>([]);
  const [languageOpen, setLanguageOpen] = useState(false);
  const username = user?.username ?? t('account.account');
  const initial = username.trim().charAt(0).toUpperCase() || 'U';

  useEffect(() => {
    void api.get<{ items: VideoDto[] }>('/api/videos?history=1&limit=12').then((data) => setHistory(data.items)).catch(() => {});
  }, []);

  return (
    <div className="account-page">
      <section className="account-summary">
        <div className="account-avatar">{initial}</div>
        <div>
          <h1>{username}</h1>
          <p>{user?.isAdmin ? t('account.administrator') : t('account.account')}</p>
        </div>
      </section>

      <div className="account-history">
        <VideoRail title={t('account.history')} items={history} link="/history" showChannel />
      </div>

      <nav className="account-links" role="menu" aria-label={t('account.menu')}>
        {languageOpen ? <LanguageMenu className="account-language-menu" onBack={() => setLanguageOpen(false)} /> : <>
          <Link to="/settings" role="menuitem"><IconSettings /><span>{t('account.settings')}</span></Link>
          <Link to="/downloads" role="menuitem"><IconDownload /><span>{t('account.downloads')}</span></Link>
          <LanguageMenuItem onOpen={() => setLanguageOpen(true)} />
          <Link to="/queue" role="menuitem"><IconQueue /><span>{t('account.queue')}</span></Link>
          <button role="menuitem" onClick={() => void logout()}><IconLogout /><span>{t('account.signOut')}</span></button>
        </>}
      </nav>
    </div>
  );
}

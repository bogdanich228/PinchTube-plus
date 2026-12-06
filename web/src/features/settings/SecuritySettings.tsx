import type { CurrentUser } from '../../shared/api/types';
import { TwoFactorPanel } from '../auth/TwoFactorPanel';
import { PasswordPanel } from './PasswordPanel';
import { useI18n } from '../../shared/i18n';

interface SecuritySettingsProps {
  user: CurrentUser | null;
  isAdmin: boolean;
  onLogout: () => void;
}

/** Personal security controls and the signed-in account action. */
export function SecuritySettings({ user, isAdmin, onLogout }: SecuritySettingsProps) {
  const { t } = useI18n();
  return (
    <>
      <PasswordPanel />
      <TwoFactorPanel />
      <section className="panel">
        <h2>{t('settings.security.account')}</h2>
        <p className="panel-sub">
          {t('settings.security.signedInAs', { username: user?.username ?? '', role: isAdmin ? t('settings.security.administratorRole') : '' })}
        </p>
        <button className="btn" onClick={() => void onLogout()}>
          {t('account.signOut')}
        </button>
      </section>
    </>
  );
}

/* Account.tsx — compact account page used from the phone navigation. */

import { Link } from 'react-router-dom';
import { IconDownload, IconSettings } from '../components/Icons';
import { useApp } from '../lib/app-context';

export function Account() {
  const { user } = useApp();
  const username = user?.username ?? 'Account';
  const initial = username.trim().charAt(0).toUpperCase() || 'U';

  return (
    <div className="account-page">
      <section className="account-summary">
        <div className="account-avatar">{initial}</div>
        <div>
          <h1>{username}</h1>
          <p>{user?.isAdmin ? 'Administrator' : 'Account'}</p>
        </div>
      </section>

      <nav className="account-links" aria-label="Account">
        <Link to="/settings">
          <IconSettings />
          <span>Settings</span>
        </Link>
        <Link to="/downloads">
          <IconDownload />
          <span>Downloads</span>
        </Link>
      </nav>
    </div>
  );
}

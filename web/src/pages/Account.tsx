/* Account.tsx — compact account page used from the phone navigation. */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type VideoDto } from '../lib/api';
import { IconDownload, IconQueue, IconSettings } from '../components/Icons';
import { VideoRail } from '../components/VideoRail';
import { useApp } from '../lib/app-context';

export function Account() {
  const { user } = useApp();
  const [history, setHistory] = useState<VideoDto[]>([]);
  const username = user?.username ?? 'Account';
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
          <p>{user?.isAdmin ? 'Administrator' : 'Account'}</p>
        </div>
      </section>

      <div className="account-history">
        <VideoRail title="Watch history" items={history} link="/history" showChannel />
      </div>

      <nav className="account-links" aria-label="Account">
        <Link to="/settings">
          <IconSettings />
          <span>Settings</span>
        </Link>
        <Link to="/downloads">
          <IconDownload />
          <span>Downloads</span>
        </Link>
        <Link to="/queue">
          <IconQueue />
          <span>Queue</span>
        </Link>
      </nav>
    </div>
  );
}

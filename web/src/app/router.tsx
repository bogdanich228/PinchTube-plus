import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './shell/AppShell';
import { Spinner } from '../shared/ui/Common';
import { useApp } from '../features/auth/app-context';
import { Account } from '../features/auth/Account';
import { Actor, Actors } from '../features/catalog/Actors';
import { AuthPage } from '../features/auth/AuthPage';
import { Channel, Channels } from '../features/catalog/Channels';
import { Downloads, DownloadsChannel } from '../features/downloads/Downloads';
import { History } from '../features/library/History';
import { Home } from '../features/library/Home';
import { Playlist } from '../features/playlists/Playlist';
import { Playlists } from '../features/playlists/Playlists';
import { Producer, Producers } from '../features/catalog/Producers';
import { Queue } from '../features/queue/Queue';
import { SettingsPage } from '../features/settings/SettingsPage';
import { Tag, Tags, UntaggedVideos } from '../features/catalog/Tags';
import { Search, Videos } from '../features/library/Videos';
import { Watch } from '../features/watch/Watch';

export function AppRouter() {
  const { status } = useApp();
  if (status === 'loading') {
    return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh' }}><Spinner /></div>;
  }
  if (status === 'setup') return <AuthPage mode="setup" />;
  if (status === 'login') return <AuthPage mode="login" />;

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/videos" element={<Videos />} />
        <Route path="/history" element={<History />} />
        <Route path="/channels" element={<Channels />} />
        <Route path="/channel/:id" element={<Channel />} />
        <Route path="/watch/:id" element={<Watch />} />
        <Route path="/search" element={<Search />} />
        <Route path="/queue" element={<Queue />} />
        <Route path="/playlists" element={<Playlists />} />
        <Route path="/playlist/:id" element={<Playlist />} />
        <Route path="/downloads" element={<Downloads />} />
        <Route path="/downloads/channel/:key" element={<DownloadsChannel />} />
        <Route path="/actors" element={<Actors />} />
        <Route path="/producers" element={<Producers />} />
        <Route path="/producer/:id" element={<Producer />} />
        <Route path="/actor/:id" element={<Actor />} />
        <Route path="/tags" element={<Tags />} />
        <Route path="/tags/untagged" element={<UntaggedVideos />} />
        <Route path="/tag/:id" element={<Tag />} />
        <Route path="/library" element={<Navigate to="/queue" replace />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

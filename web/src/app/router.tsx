import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AppShell } from './shell/AppShell';
import { Spinner } from '../shared/ui/Common';
import { useApp } from '../features/auth/app-context';
import { Account } from '../features/auth/Account';
import { Actor, Actors, VideosWithoutActors } from '../features/catalog/Actors';
import { AuthPage } from '../features/auth/AuthPage';
import { Channel, Channels } from '../features/catalog/Channels';
import { Downloads, DownloadsChannel } from '../features/downloads/Downloads';
import { History } from '../features/library/History';
import { Home } from '../features/library/Home';
import { Playlist } from '../features/playlists/Playlist';
import { Playlists } from '../features/playlists/Playlists';
import { Producer, Producers, VideosWithoutProducers } from '../features/catalog/Producers';
import { Queue } from '../features/queue/Queue';
import { SettingsPage } from '../features/settings/SettingsPage';
import { Tag, Tags, UntaggedVideos } from '../features/catalog/Tags';
import { Search, Videos } from '../features/library/Videos';
import { Watch } from '../features/watch/Watch';
import { Shorts } from '../features/shorts/Shorts';
import { useVisibleSections } from '../features/auth/useVisibleSections';

function VisibleSection({ section, children }: { section: 'channels' | 'tags' | 'actors' | 'producers' | 'shorts'; children: ReactNode }) {
  const visible = useVisibleSections();
  return visible[section] ? children : <Navigate to="/videos" replace />;
}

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
        <Route path="/shorts/catalog" element={<VisibleSection section="shorts"><Videos shorts /></VisibleSection>} />
        <Route path="/shorts" element={<VisibleSection section="shorts"><Shorts /></VisibleSection>} />
        <Route path="/history" element={<History />} />
        <Route path="/channels" element={<VisibleSection section="channels"><Channels /></VisibleSection>} />
        <Route path="/channel/:id" element={<VisibleSection section="channels"><Channel /></VisibleSection>} />
        <Route path="/watch/:id" element={<Watch />} />
        <Route path="/search" element={<Search />} />
        <Route path="/queue" element={<Queue />} />
        <Route path="/playlists" element={<Playlists />} />
        <Route path="/playlist/:id" element={<Playlist />} />
        <Route path="/downloads" element={<Downloads />} />
        <Route path="/downloads/channel/:key" element={<DownloadsChannel />} />
        <Route path="/actors" element={<VisibleSection section="actors"><Actors /></VisibleSection>} />
        <Route path="/actors/unassigned" element={<VisibleSection section="actors"><VideosWithoutActors /></VisibleSection>} />
        <Route path="/producers" element={<VisibleSection section="producers"><Producers /></VisibleSection>} />
        <Route path="/producers/unassigned" element={<VisibleSection section="producers"><VideosWithoutProducers /></VisibleSection>} />
        <Route path="/producer/:id" element={<VisibleSection section="producers"><Producer /></VisibleSection>} />
        <Route path="/actor/:id" element={<VisibleSection section="actors"><Actor /></VisibleSection>} />
        <Route path="/tags" element={<VisibleSection section="tags"><Tags /></VisibleSection>} />
        <Route path="/tags/untagged" element={<VisibleSection section="tags"><UntaggedVideos /></VisibleSection>} />
        <Route path="/tag/:id" element={<VisibleSection section="tags"><Tag /></VisibleSection>} />
        <Route path="/library" element={<Navigate to="/queue" replace />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

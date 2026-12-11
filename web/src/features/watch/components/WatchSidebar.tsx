import type { WatchPayload } from '../../../shared/api/types';
import { VideoListItem } from '../../library/VideoCard';
import { PlaylistPanel } from '../../playlists/PlaylistPanel';
import type { PlaylistPlayback } from '../../playlists/playlist-playback';
import { QueuePanel } from '../../queue/QueuePanel';
import { useI18n } from '../../../shared/i18n';
import { useVisibleSections } from '../../auth/useVisibleSections';

interface WatchSidebarProps {
  video: WatchPayload['video'];
  upNext: WatchPayload['upNext'];
  playingList: boolean;
  listPanelOpen: boolean;
  list: PlaylistPlayback;
  showQueue: boolean;
  onCloseList: () => void;
  onCloseQueue: () => void;
}

/** Queue or playlist context followed by the channel's recommended videos. */
export function WatchSidebar({
  video,
  upNext,
  playingList,
  listPanelOpen,
  list,
  showQueue,
  onCloseList,
  onCloseQueue,
}: WatchSidebarProps) {
  const { t } = useI18n();
  const { channels } = useVisibleSections();
  return (
    <aside className="upnext">
      {playingList && listPanelOpen ? <PlaylistPanel playback={list} currentId={video.id} onClose={onCloseList} /> : null}
      {showQueue && !playingList ? <QueuePanel currentId={video.id} onClose={onCloseQueue} /> : null}

      {channels ? <><h2>{t('watch.moreFrom', { channel: video.channelTitle })}</h2>
      {upNext.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>
          {t('watch.noMoreInChannel')}
        </p>
      ) : (
        upNext.map((item) => <VideoListItem key={item.id} video={item} showChannel={false} />)
      )}</> : null}
    </aside>
  );
}

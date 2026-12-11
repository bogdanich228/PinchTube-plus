/*
 * Queue.tsx — the play queue page (/queue).
 *
 * Lists the queue with buttons to move videos up and down or remove them,
 * plus "Play all", "Add videos" (turns on queue mode and goes to the home
 * page so videos can be tapped to add), "Download all"
 * (QueueDownloadDialog.tsx), "Clear queue", and the quality every
 * queued video plays at. The queue itself lives in queue-context.tsx;
 * playing it happens on the watch page (/watch/:id?queue=1).
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueue } from '../queue/queue-context';
import { useApp } from '../auth/app-context';
import { EmptyState, Select } from '../../shared/ui/Common';
import { Thumb } from '../library/VideoCard';
import { formatCount, formatRelative } from '../../shared/utils/format';
import { QueueDownloadDialog } from '../queue/QueueDownloadDialog';
import { useDownloadTasks } from '../downloads/offline';
import { IconChevronDown, IconChevronUp, IconClose, IconDownload, IconPlay } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

/** The choices for the queue's quality. */
const QUEUE_QUALITY_OPTIONS = [
  { value: 'auto', label: 'Auto (adapt to connection speed)' },
  { value: 'original', label: 'Original' },
  { value: '2160p', label: '2160p' },
  { value: '1440p', label: '1440p' },
  { value: '1080p', label: '1080p' },
  { value: '720p', label: '720p' },
  { value: '480p', label: '480p' },
  { value: '360p', label: '360p' },
  { value: 'audio', label: 'Audio only' },
];

export function Queue() {
  const { t } = useI18n();
  const { channels } = useVisibleSections();
  const { items, playOrder, remove, clear, move, queueMode, setQueueMode } = useQueue();
  const { settings, saveSettings, user } = useApp();
  const navigate = useNavigate();
  const [downloadOpen, setDownloadOpen] = useState(false);
  const running = useDownloadTasks().filter((task) => task.phase !== 'failed').length;

  const quality = settings?.playback.queueQuality ?? 'auto';

  // Turning it on drops you straight where the videos are, so it is one tap
  // rather than two; turning it off leaves you where you are.
  const toggleAdding = () => {
    if (queueMode) {
      setQueueMode(false);
    } else {
      setQueueMode(true);
      navigate('/');
    }
  };

  return (
    <div style={{ maxWidth: 900 }}>
      <h1 className="page-title">{t('queue.title')}</h1>

      {/* Play all, Add videos, Clear queue, and the count */}
      <div className="toolbar">
        <button
          className="btn primary"
          disabled={items.length === 0}
          onClick={() => navigate(`/watch/${(playOrder[0] ?? items[0]).id}?queue=1`)}
        >
          <IconPlay />
          {t('queue.playAll')}
        </button>

        <button className={queueMode ? 'chip active' : 'chip'} onClick={toggleAdding}>
          {queueMode ? t('queue.doneAdding') : t('queue.addVideos')}
        </button>

        <button className="chip" disabled={items.length === 0} onClick={() => setDownloadOpen(true)}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <IconDownload style={{ width: 14, height: 14, fill: 'currentColor' }} />
            {t('queue.downloadAll')}
          </span>
        </button>

        <button className="chip" disabled={items.length === 0} onClick={() => void clear()}>
          {t('queue.clear')}
        </button>

        <span className="muted" style={{ marginLeft: 'auto', fontSize: 13 }}>
          {formatCount(items.length, 'video')}
        </span>
      </div>

      {/* Downloads carry on in the background; this is the way to see them */}
      {running > 0 ? (
        <p className="muted" style={{ margin: '-6px 0 14px', fontSize: 13 }}>
          {t('queue.inProgress', { count: running })} <Link to="/downloads">{t('download.inProgress')}</Link>
        </p>
      ) : null}

      {downloadOpen && user ? (
        <QueueDownloadDialog
          videos={items}
          userId={user.id}
          defaultQuality={quality}
          onClose={() => setDownloadOpen(false)}
        />
      ) : null}

      {/* The queue's quality, saved as a personal setting */}
      <div className="panel">
        <h2>{t('queue.qualityTitle')}</h2>
        <p className="panel-sub">
          {t('queue.qualityHint')}
        </p>
        <Select
          value={quality}
          options={QUEUE_QUALITY_OPTIONS}
          ariaLabel={t('queue.qualityLabel')}
          style={{ height: 38, width: 280, maxWidth: '100%' }}
          onChange={(value) => void saveSettings({ playback: { queueQuality: value } })}
        />
      </div>

      {items.length === 0 ? (
        <EmptyState
          title={t('queue.emptyTitle')}
          message={t('queue.emptyMessage')}
          action={
            <button className="btn primary" onClick={toggleAdding}>
              {t('queue.addVideos')}
            </button>
          }
        />
      ) : (
        // One row per queued video: move up/down, number, thumbnail, title, remove.
        <div>
          {items.map((video, index) => (
            <div className="queue-item" key={video.id}>
              <div className="order">
                <button onClick={() => void move(video.id, -1)} aria-label={t('queue.moveUp')} disabled={index === 0}>
                  <IconChevronUp />
                </button>
                <button
                  onClick={() => void move(video.id, 1)}
                  aria-label={t('queue.moveDown')}
                  disabled={index === items.length - 1}
                >
                  <IconChevronDown />
                </button>
              </div>

              <span className="queue-index">{index + 1}</span>

              <Link to={`/watch/${video.id}?queue=1`} className="queue-thumb">
                <Thumb video={video} width={320} />
              </Link>

              <div className="card-text">
                <Link to={`/watch/${video.id}?queue=1`}>
                  <h3 className="card-title">{video.title}</h3>
                </Link>
                <div className="card-meta">
                  {channels ? <div>{video.channelTitle}</div> : null}
                  <div>{formatRelative(video.aired)}</div>
                </div>
              </div>

              <button
                className="icon-btn"
                onClick={() => void remove(video.id)}
                aria-label={t('queue.remove')}
                title={t('queue.remove')}
              >
                <IconClose />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

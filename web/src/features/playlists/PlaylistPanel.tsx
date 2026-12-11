/*
 * PlaylistPanel.tsx — the playlist box beside the player on the watch page.
 *
 * Shown when a video is played from a playlist: the playlist's name, its
 * videos in play order with the current one marked, and loop / shuffle
 * buttons. The data comes from playlist-playback.ts via features/watch/Watch.tsx.
 * It looks and works the same as QueuePanel.tsx does for the queue.
 */

import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { PlaylistPlayback } from '../playlists/playlist-playback';
import { Thumb } from '../library/VideoCard';
import { IconClose, IconPlay, IconRepeat, IconShuffle } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

/**
 * The box beside the player while a playlist plays: the list in play order,
 * the current video marked, with loop and shuffle. Mirrors the queue's box.
 */
export function PlaylistPanel({
  playback,
  currentId,
  onClose,
}: {
  playback: PlaylistPlayback;
  currentId: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { channels } = useVisibleSections();
  const { playlist, playOrder, shuffle, loop, toggleShuffle, toggleLoop } = playback;
  const listRef = useRef<HTMLDivElement>(null);
  const index = playOrder.findIndex((item) => item.id === currentId);

  // Keep the playing video in view inside the list, without scrolling the page.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('.qp-item.current');
    if (list && row) list.scrollTop = Math.max(0, row.offsetTop - 8);
  }, [currentId, playOrder.length]);

  if (!playlist) return null;

  return (
    <section className="queue-panel" aria-label={t('playlist.panel')}>
      {/* Title, owner, position and close button */}
      <div className="qp-head">
        <div style={{ minWidth: 0 }}>
          <h2>
            <Link to={`/playlist/${playlist.id}`}>{playlist.name}</Link>
          </h2>
          <div className="qp-sub">
            {playlist.mine ? '' : `${playlist.owner} · `}
            {index >= 0 ? t('playlist.position', { current: index + 1, total: playOrder.length }) : t('common.videos', { count: playOrder.length })}
            {shuffle ? ` · ${t('playlist.shuffled')}` : ''}
            {loop ? ` · ${t('playlist.looping')}` : ''}
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label={t('playlist.closePanel')} title={t('common.close')}>
          <IconClose />
        </button>
      </div>

      {/* Loop and shuffle */}
      <div className="qp-controls">
        <button
          className={loop ? 'icon-btn active' : 'icon-btn'}
          onClick={toggleLoop}
          aria-pressed={loop}
          title={loop ? t('playlist.loopOn') : t('playlist.loop')}
        >
          <IconRepeat />
        </button>
        <button
          className={shuffle ? 'icon-btn active' : 'icon-btn'}
          onClick={() => toggleShuffle(currentId)}
          aria-pressed={shuffle}
          title={shuffle ? t('playlist.shuffleOn') : t('playlist.shuffle')}
        >
          <IconShuffle />
        </button>
      </div>

      {/* The videos, each linking to itself within this playlist */}
      <div className="qp-list" ref={listRef}>
        {playOrder.map((video, position) => {
          const current = video.id === currentId;
          return (
            <Link
              key={video.id}
              to={`/watch/${video.id}?list=${playlist.id}`}
              className={current ? 'qp-item current' : 'qp-item'}
              title={video.title}
            >
              <span className="qp-index">{current ? <IconPlay /> : position + 1}</span>
              <span className="qp-thumb">
                <Thumb video={video} width={240} />
              </span>
              <span className="qp-text">
                <span className="qp-title">{video.title}</span>
                {channels ? <span className="qp-channel">{video.channelTitle}</span> : null}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

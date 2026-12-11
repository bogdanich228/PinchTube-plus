/*
 * QueuePanel.tsx — the queue box beside the player on the watch page.
 *
 * Shown while playing from the queue: the queue in play order with the
 * current video marked, loop and shuffle buttons, and a menu to open the
 * full queue page or clear it. The queue itself comes from
 * queue-context.tsx. PlaylistPanel.tsx is the playlist equivalent.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueue } from '../queue/queue-context';
import { Thumb } from '../library/VideoCard';
import { IconClose, IconMore, IconPlay, IconRepeat, IconShuffle } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

/**
 * The YouTube-style queue box on the watch page: the queue in play order, the
 * current video marked, with loop and shuffle. Opened from the "In queue" pill.
 */
export function QueuePanel({ currentId, onClose }: { currentId: string; onClose: () => void }) {
  const { t } = useI18n();
  const { channels } = useVisibleSections();
  const { playOrder, shuffle, loop, toggleShuffle, toggleLoop, clear } = useQueue();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const index = playOrder.findIndex((item) => item.id === currentId);

  // Keep the playing video in view inside the list, without scrolling the page.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('.qp-item.current');
    if (list && row) list.scrollTop = Math.max(0, row.offsetTop - 8);
  }, [currentId, playOrder.length]);

  return (
    <section className="queue-panel" aria-label={t('queue.panel')}>
      {/* Title, position and close button */}
      <div className="qp-head">
        <div style={{ minWidth: 0 }}>
          <h2>{t('queue.panel')}</h2>
          <div className="qp-sub">
            {index >= 0 ? t('queue.position', { current: index + 1, total: playOrder.length }) : t('queue.videos', { count: playOrder.length })}
            {shuffle ? ` · ${t('queue.shuffled')}` : ''}
            {loop ? ` · ${t('queue.looping')}` : ''}
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label={t('queue.close')} title={t('common.close')}>
          <IconClose />
        </button>
      </div>

      {/* Loop, shuffle, and the "more" menu */}
      <div className="qp-controls">
        <button
          className={loop ? 'icon-btn active' : 'icon-btn'}
          onClick={toggleLoop}
          aria-pressed={loop}
          title={loop ? t('queue.loopOn') : t('queue.loop')}
        >
          <IconRepeat />
        </button>
        <button
          className={shuffle ? 'icon-btn active' : 'icon-btn'}
          onClick={() => toggleShuffle(currentId)}
          aria-pressed={shuffle}
          title={shuffle ? t('queue.shuffleOn') : t('queue.shuffle')}
        >
          <IconShuffle />
        </button>

        <span style={{ flex: 1 }} />

        <div className="qp-menu-wrap">
          <button
            className="icon-btn"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={t('queue.more')}
            aria-expanded={menuOpen}
          >
            <IconMore />
          </button>
          {menuOpen ? (
            <div className="qp-menu" onMouseLeave={() => setMenuOpen(false)}>
              <button onClick={() => navigate('/queue')}>{t('queue.openPage')}</button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  void clear();
                }}
              >
                {t('queue.clear')}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* The queued videos, each linking to itself within the queue */}
      <div className="qp-list" ref={listRef}>
        {playOrder.map((video, position) => {
          const current = video.id === currentId;
          return (
            <Link
              key={video.id}
              to={`/watch/${video.id}?queue=1`}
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

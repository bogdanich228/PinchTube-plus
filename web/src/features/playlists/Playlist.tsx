/*
 * Playlist.tsx — one playlist's page (/playlist/:id).
 *
 * Shows the playlist's videos with "Play all" and "Shuffle". Everyone who
 * can open it can choose the quality they play it at. The owner can also
 * rename it, share it, switch "strict access permissions", drag videos into
 * a new order (shared/ui/SortableList.tsx), remove videos, and delete it.
 * Talks to /api/playlists/:id (server/src/routes/playlists.ts); playing goes
 * to the watch page with ?list=<id>.
 */

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errors';
import type { VideoDto } from '../../shared/api/types';
import { useApp } from '../auth/app-context';
import { setPlaylistShuffle, type PlaylistResponse } from '../playlists/playlist-playback';
import { EmptyState, Select, Spinner } from '../../shared/ui/Common';
import { SortableList } from '../../shared/ui/SortableList';
import { Thumb } from '../library/VideoCard';
import { formatCount, formatDuration, formatRelative } from '../../shared/utils/format';
import { IconClose, IconEdit, IconPlay, IconShuffle, IconTrash } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

export function Playlist() {
  const { t } = useI18n();
  const { channels } = useVisibleSections();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { settings } = useApp();
  const [data, setData] = useState<PlaylistResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** The order on screen during a drag, read back when the drag ends. */
  const orderRef = useRef<VideoDto[]>([]);

  /** Takes the playlist the server sent back. */
  const apply = useCallback((response: PlaylistResponse) => {
    setData(response);
    orderRef.current = response.items;
  }, []);

  // Load the playlist when the address changes.
  useEffect(() => {
    setData(null);
    setError(null);
    api
      .get<PlaylistResponse>(`/api/playlists/${encodeURIComponent(id)}`)
      .then(apply)
      .catch((err) => setError(err?.message ?? t('playlist.loadDetailFailed')));
  }, [apply, id]);

  /** Runs one change and shows the updated playlist, or the error. */
  const run = async (work: () => Promise<PlaylistResponse | void>) => {
    setError(null);
    try {
      const result = await work();
      if (result) apply(result);
    } catch (err: unknown) {
      setError(errorMessage(err, t('playlist.updateFailed')));
    }
  };

  if (error && !data) return <EmptyState title={t('playlist.unavailable')} message={error} />;
  if (!data) return <Spinner center />;

  const { playlist, items } = data;
  const mine = playlist.mine;

  /** "Play all" / "Shuffle": sets shuffle for this playlist and opens its first video. */
  const play = (shuffled: boolean) => {
    if (!items.length) return;
    setPlaylistShuffle(playlist.id, items, shuffled);
    let first = items[0].id;
    if (shuffled) {
      try {
        const order = JSON.parse(localStorage.getItem(`ytm-playlist-${playlist.id}-order`) ?? '[]');
        if (Array.isArray(order) && typeof order[0] === 'string') first = order[0];
      } catch {
        /* fall back to the first video */
      }
    }
    navigate(`/watch/${first}?list=${playlist.id}`);
  };

  /** Saves a new name. */
  const rename = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    void run(async () => {
      const result = await api.patch<PlaylistResponse>(`/api/playlists/${playlist.id}`, { name: name.trim() });
      setRenaming(false);
      return result;
    });
  };

  // Dragging: the list re-sorts on screen as the row moves, and is saved when dropped.
  const moveTo = (from: number, to: number) => {
    const next = orderRef.current.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    orderRef.current = next;
    setData((current) => (current ? { ...current, items: next } : current));
  };

  const saveOrder = () =>
    void run(() =>
      api.post<PlaylistResponse>(`/api/playlists/${playlist.id}/order`, {
        ids: orderRef.current.map((video) => video.id),
      }),
    );

  /** One video row: drag handle (owner only), number, thumbnail, title, remove button. */
  const renderRow = (video: VideoDto, index: number, handle: ReactNode, dragging: boolean) => (
    <div className={`queue-item${dragging ? ' dragging' : ''}`}>
      {handle}
      <span className="queue-index">{index + 1}</span>
      <Link to={`/watch/${video.id}?list=${playlist.id}`} className="queue-thumb">
        <Thumb video={video} width={320} />
      </Link>
      <div className="card-text">
        <Link to={`/watch/${video.id}?list=${playlist.id}`}>
          <h3 className="card-title">{video.title}</h3>
        </Link>
        <div className="card-meta">
          {channels ? <div>{video.channelTitle}</div> : null}
          <div>{formatRelative(video.aired)}</div>
        </div>
      </div>
      {mine ? (
        <button
          className="icon-btn"
          onClick={() =>
            void run(() =>
              api.del<PlaylistResponse>(`/api/playlists/${playlist.id}/items/${encodeURIComponent(video.id)}`),
            )
          }
          aria-label={t('playlist.remove')}
          title={t('playlist.remove')}
        >
          <IconClose />
        </button>
      ) : null}
    </div>
  );

  return (
    <div style={{ maxWidth: 900 }}>
      {/* Title, with a rename form for the owner */}
      {renaming ? (
        <form onSubmit={rename} style={{ display: 'flex', gap: 8, margin: '4px 0 14px' }}>
          <input
            className="input"
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            style={{ flex: 1 }}
            aria-label={t('playlist.name')}
          />
          <button className="btn primary" type="submit" disabled={!name.trim()}>
            {t('common.save')}
          </button>
          <button className="btn" type="button" onClick={() => setRenaming(false)}>
            {t('common.cancel')}
          </button>
        </form>
      ) : (
        <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{playlist.name}</span>
          {mine ? (
            <button
              className="icon-btn"
              onClick={() => {
                setName(playlist.name);
                setRenaming(true);
              }}
              aria-label={t('playlist.rename')}
              title={t('playlist.rename')}
            >
              <IconEdit />
            </button>
          ) : null}
        </h1>
      )}

      <p className="muted" style={{ margin: '-6px 0 14px', fontSize: 13 }}>
        {mine ? (playlist.shared ? t('playlist.sharedWithEveryone') : t('playlist.private')) : t('playlist.sharedBy', { owner: playlist.owner })}
        {' · '}
        {formatCount(items.length, 'video')}
        {playlist.duration ? ` · ${formatDuration(playlist.duration)}` : ''}
      </p>

      {error ? <div className="notice error">{error}</div> : null}

      {/* Play all / Shuffle */}
      <div className="toolbar">
        <button className="btn primary" disabled={!items.length} onClick={() => play(false)}>
          <IconPlay />
          {t('playlist.playAll')}
        </button>
        <button className="btn" disabled={items.length < 2} onClick={() => play(true)}>
          <IconShuffle />
          {t('playlist.shuffle')}
        </button>
      </div>

      {/* Settings: sharing and strict (owner), quality (everyone), delete (owner) */}
      <div className="panel">
        <h2>{t('playlist.settings')}</h2>
        {mine ? (
          <>
            <div className="settings-row">
              <div className="grow">
                <div className="label">{t('playlist.share')}</div>
                <div className="hint">{t('playlist.shareHint')}</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={playlist.shared}
                  onChange={(event) =>
                    void run(() =>
                      api.patch<PlaylistResponse>(`/api/playlists/${playlist.id}`, { shared: event.target.checked }),
                    )
                  }
                />
                <span className="track" />
              </label>
            </div>
            <div className={playlist.shared ? 'settings-row' : 'settings-row is-disabled'}>
              <div className="grow">
                <div className="label">{t('playlist.strict')}</div>
                <div className="hint">
                  {playlist.strict
                    ? t('playlist.strictOn')
                    : t('playlist.strictOff')}
                </div>
              </div>
              <label className={playlist.shared ? 'switch' : 'switch is-disabled'}>
                <input
                  type="checkbox"
                  checked={playlist.strict}
                  disabled={!playlist.shared}
                  onChange={(event) =>
                    void run(() =>
                      api.patch<PlaylistResponse>(`/api/playlists/${playlist.id}`, { strict: event.target.checked }),
                    )
                  }
                />
                <span className="track" />
              </label>
            </div>
          </>
        ) : null}
          <div className="settings-row">
            <div className="grow">
              <div className="label">{t('player.quality')}</div>
              <div className="hint">{t('playlist.qualityHint')}</div>
            </div>
            <Select
              value={playlist.quality}
              options={[
                { value: 'auto', label: t('player.auto') },
                { value: 'original', label: t('player.original') },
                ...['2160p', '1440p', '1080p', '720p', '480p', '360p'].map((value) => ({ value, label: value })),
                { value: 'audio', label: t('player.audioOnly') },
              ].map((option) => {
                if (option.value !== 'auto') return option;
                // Show what "Default" currently resolves to: the viewer's own
                // default quality from Settings → Playback.
                const fallback = settings?.playback.defaultQualityWifi;
                const qualityNames: Record<string, string> = { auto: t('player.auto'), original: t('player.original'), audio: t('player.audioOnly') };
                return { ...option, label: fallback ? t('playlist.defaultQuality', { quality: qualityNames[fallback] ?? fallback }) : t('playlist.default') };
              })}
              ariaLabel={t('player.quality')}
              style={{ height: 38, width: 200, maxWidth: '100%' }}
              onChange={(value) =>
                void run(() => api.patch<PlaylistResponse>(`/api/playlists/${playlist.id}`, { quality: value }))
              }
            />
          </div>
          {mine ? (
          <div className="settings-row">
            <div className="grow">
              <div className="label">{t('playlist.delete')}</div>
              <div className="hint">{t('playlist.deleteHint')}</div>
            </div>
            {confirmDelete ? (
              <span style={{ display: 'inline-flex', gap: 8 }}>
                <button className="btn" onClick={() => setConfirmDelete(false)}>
                  {t('common.cancel')}
                </button>
                <button
                  className="btn danger"
                  onClick={() =>
                    void run(async () => {
                      await api.del(`/api/playlists/${playlist.id}`);
                      navigate('/playlists');
                    })
                  }
                >
                  {t('common.delete')}
                </button>
              </span>
            ) : (
              <button className="btn" onClick={() => setConfirmDelete(true)}>
                <IconTrash />
                {t('common.delete')}
              </button>
            )}
          </div>
          ) : null}
      </div>

      {/* The videos: draggable for the owner, a plain list for everyone else */}
      {items.length === 0 ? (
        <EmptyState
          title={t('playlist.emptyItemsTitle')}
          message={mine ? t('playlist.emptyItemsMine') : t('playlist.emptyItemsShared')}
        />
      ) : mine ? (
        <SortableList
          items={items}
          keyOf={(video) => video.id}
          onMove={moveTo}
          onDrop={saveOrder}
          renderItem={(video, index, { handle, dragging }) => renderRow(video, index, handle, dragging)}
        />
      ) : (
        <div>
          {items.map((video, index) => (
            <div key={video.id}>{renderRow(video, index, null, false)}</div>
          ))}
        </div>
      )}
    </div>
  );
}

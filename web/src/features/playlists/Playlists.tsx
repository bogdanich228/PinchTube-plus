/*
 * Playlists.tsx — the playlists page (/playlists).
 *
 * Shows the user's own playlists, then ones other users have shared, as
 * cards with a cover thumbnail, video count and length. A "New playlist"
 * button creates one and opens it (Playlist.tsx). Data comes from
 * /api/playlists (server/src/routes/playlists.ts).
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errors';
import { urls, type PlaylistDto } from '../../shared/api/types';
import { EmptyState, Spinner } from '../../shared/ui/Common';
import { formatCount, formatDuration } from '../../shared/utils/format';
import { IconPlaylist, IconPlus } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';

/** One playlist tile: cover, count, name, and whose it is. */
function PlaylistCard({ playlist }: { playlist: PlaylistDto }) {
  const { t } = useI18n();
  return (
    <Link to={`/playlist/${playlist.id}`} className="playlist-card">
      <div className="playlist-cover">
        {playlist.coverVideoId ? (
          <img src={urls.videoThumb(playlist.coverVideoId, 480)} alt="" loading="lazy" />
        ) : (
          <IconPlaylist className="playlist-cover-empty" />
        )}
        <span className="playlist-count">
          <IconPlaylist />
          {playlist.count}
        </span>
      </div>
      <div className="playlist-name">{playlist.name}</div>
      <div className="playlist-meta">
        {playlist.mine ? (playlist.shared ? t('playlist.shared') : t('playlist.private')) : t('playlist.byOwner', { owner: playlist.owner })}
        {playlist.duration ? ` · ${formatDuration(playlist.duration)}` : ''}
      </div>
    </Link>
  );
}

export function Playlists() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [items, setItems] = useState<PlaylistDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  // Load the list once.
  useEffect(() => {
    api
      .get<{ items: PlaylistDto[] }>('/api/playlists')
      .then((data) => setItems(data.items))
      .catch((err) => setError(err?.message ?? t('playlist.loadFailed')));
  }, []);

  /** Creates a playlist and goes straight to it. */
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      const data = await api.post<{ playlist: PlaylistDto }>('/api/playlists', { name: name.trim() });
      navigate(`/playlist/${data.playlist.id}`);
    } catch (err: unknown) {
      setError(errorMessage(err, t('playlist.createFailed')));
    }
  };

  const mine = items?.filter((playlist) => playlist.mine) ?? [];
  const shared = items?.filter((playlist) => !playlist.mine) ?? [];

  return (
    <div>
      <h1 className="page-title">{t('playlist.title')}</h1>

      {/* "New playlist" button, or its name form */}
      <div className="toolbar">
        {creating ? (
          <form onSubmit={create} style={{ display: 'flex', gap: 8, flex: 1, maxWidth: 480 }}>
            <input
              className="input"
              placeholder={t('playlist.name')}
              value={name}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              style={{ flex: 1 }}
            />
            <button className="btn primary" type="submit" disabled={!name.trim()}>
              {t('playlist.create')}
            </button>
            <button className="btn" type="button" onClick={() => setCreating(false)}>
              {t('common.cancel')}
            </button>
          </form>
        ) : (
          <button className="btn primary" onClick={() => setCreating(true)}>
            <IconPlus />
            {t('playlist.new')}
          </button>
        )}
      </div>

      {error ? <div className="notice error">{error}</div> : null}

      {/* Your playlists, then everyone else's shared ones */}
      {!items ? (
        <Spinner center />
      ) : items.length === 0 ? (
        <EmptyState
          title={t('playlist.emptyTitle')}
          message={t('playlist.emptyMessage')}
        />
      ) : (
        <>
          {mine.length ? (
            <>
              <h2 className="section-title">{t('playlist.yours', { count: formatCount(mine.length, 'playlist') })}</h2>
              <div className="playlist-grid">
                {mine.map((playlist) => (
                  <PlaylistCard key={playlist.id} playlist={playlist} />
                ))}
              </div>
            </>
          ) : null}
          {shared.length ? (
            <>
              <h2 className="section-title">{t('playlist.sharedByOthers')}</h2>
              <div className="playlist-grid">
                {shared.map((playlist) => (
                  <PlaylistCard key={playlist.id} playlist={playlist} />
                ))}
              </div>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}

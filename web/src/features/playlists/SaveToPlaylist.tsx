/*
 * SaveToPlaylist.tsx — the "Save to playlist" pop-up.
 *
 * Opened from the "Save" button on the watch page (features/watch/Watch.tsx). Lists
 * the user's own playlists with a tick on the ones already holding the
 * video; ticking or unticking saves straight away. A new playlist can be
 * made with the video already in it. Talks to server/src/routes/playlists.ts.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errors';
import type { PlaylistDto } from '../../shared/api/types';
import { Dialog, Spinner } from '../../shared/ui/Common';
import { IconPlus } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';

/**
 * YouTube's "Save to…" box: tick or untick each of your playlists, or make a
 * new one with this video already in it. Changes save as they are made.
 */
export function SaveToPlaylist({ videoId, onClose }: { videoId: string; onClose: () => void }) {
  const { t } = useI18n();
  const [playlists, setPlaylists] = useState<PlaylistDto[] | null>(null);
  const [containing, setContaining] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  /** The user's playlists, and which of them already hold this video. */
  const load = () =>
    api
      .get<{ items: PlaylistDto[]; containing: number[] }>(`/api/playlists?video=${encodeURIComponent(videoId)}`)
      .then((data) => {
        setPlaylists(data.items.filter((playlist) => playlist.mine));
        setContaining(new Set(data.containing));
      })
      .catch((err) => setError(err?.message ?? t('playlist.loadFailed')));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  /** Adds the video to a playlist or takes it out. */
  const toggle = async (playlist: PlaylistDto) => {
    const inIt = containing.has(playlist.id);
    setBusy(playlist.id);
    setError(null);
    try {
      if (inIt) {
        await api.del(`/api/playlists/${playlist.id}/items/${encodeURIComponent(videoId)}`);
      } else {
        await api.post(`/api/playlists/${playlist.id}/items`, { videoId });
      }
      setContaining((current) => {
        const next = new Set(current);
        if (inIt) next.delete(playlist.id);
        else next.add(playlist.id);
        return next;
      });
    } catch (err: unknown) {
      setError(errorMessage(err, t('playlist.updateFailed')));
    } finally {
      setBusy(null);
    }
  };

  /** Makes a new playlist containing this video. */
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      await api.post('/api/playlists', { name: name.trim(), videoId });
      setName('');
      setCreating(false);
      await load();
    } catch (err: unknown) {
      setError(errorMessage(err, t('playlist.createFailed')));
    }
  };

  return (
    <Dialog title={t('playlist.saveTo')} onClose={onClose} width={400}>
      {error ? <div className="notice error">{error}</div> : null}

      {!playlists ? (
        <Spinner />
      ) : (
        <div className="save-list">
          {playlists.length === 0 && !creating ? (
            <p className="muted" style={{ fontSize: 13, margin: '4px 0 12px' }}>
              {t('playlist.noneYours')}
            </p>
          ) : null}
          {playlists.map((playlist) => (
            <label key={playlist.id} className="save-row">
              <input
                type="checkbox"
                checked={containing.has(playlist.id)}
                disabled={busy === playlist.id}
                onChange={() => void toggle(playlist)}
              />
              <span className="save-name">{playlist.name}</span>
              {playlist.shared ? <span className="save-tag">{t('playlist.shared')}</span> : null}
            </label>
          ))}
        </div>
      )}

      {/* The new-playlist form, or the button that opens it */}
      {creating ? (
        <form onSubmit={create} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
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
        </form>
      ) : (
        <button className="btn" style={{ marginTop: 12 }} onClick={() => setCreating(true)}>
          <IconPlus />
          {t('playlist.new')}
        </button>
      )}
    </Dialog>
  );
}

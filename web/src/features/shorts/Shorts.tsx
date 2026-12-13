import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import type { VideoDto, WatchPayload } from '../../shared/api/types';
import { formatDuration } from '../../shared/utils/format';
import { Spinner } from '../../shared/ui/Common';
import { IconChevronDown, IconChevronUp, IconChevronLeft, IconEdit, IconFilm, IconPlaylistAdd } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';
import { useApp } from '../auth/app-context';
import { VideoMetadataEditor } from '../library/VideoMetadataDialog';
import { SaveToPlaylist } from '../playlists/SaveToPlaylist';
import { Player } from '../player/Player';

/** Windowed feed: the existing Player is the sole media element. */
export function Shorts() {
  const { t } = useI18n(); const { user, dataSaver, settings } = useApp(); const [params] = useSearchParams(); const requestedId = params.get('video');
  const [items, setItems] = useState<VideoDto[]>([]); const [index, setIndex] = useState(0); const [payload, setPayload] = useState<WatchPayload | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(false); const [editing, setEditing] = useState(false); const [saving, setSaving] = useState(false); const wheelLock = useRef(false); const touchStartY = useRef<number | null>(null);
  useEffect(() => { const controller = new AbortController(); setLoading(true); setError(false); api.get<{ items: VideoDto[] }>('/api/videos?shorts=1&limit=50&sort=added_desc', { signal: controller.signal }).then(({ items: next }) => { if (controller.signal.aborted) return; setItems(next); const found = next.findIndex((item) => item.id === requestedId); setIndex(found >= 0 ? found : 0); }).catch(() => { if (!controller.signal.aborted) setError(true); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => { controller.abort(); }; }, [requestedId, settings?.shorts.autoClassifyVertical, settings?.shorts.autoClassifyDuration, settings?.shorts.maxDurationSeconds]);
  const move = useCallback((direction: number) => setIndex((current) => Math.max(0, Math.min(items.length - 1, current + direction))), [items.length]);
  const selected = items[index];
  useEffect(() => { if (!selected) { setPayload(null); return; } const controller = new AbortController(); setPayload(null); setEditing(false); api.get<WatchPayload>(`/api/videos/${selected.id}`, { signal: controller.signal }).then((next) => { if (!controller.signal.aborted) setPayload(next); }).catch(() => { if (!controller.signal.aborted) setError(true); }); return () => { controller.abort(); }; }, [selected?.id]);
  useEffect(() => { const keys = (event: KeyboardEvent) => { if (event.key === 'ArrowDown') { event.preventDefault(); move(1); } if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); } }; window.addEventListener('keydown', keys); return () => window.removeEventListener('keydown', keys); }, [move]);
  if (error) return <div className="empty-state"><h1>{t('shorts.title')}</h1><p>{t('shorts.loadFailed')}</p></div>;
  if (loading || (selected && !payload)) return <Spinner center />;
  if (!selected) return <div className="empty-state"><h1>{t('shorts.title')}</h1><p>{t('shorts.empty')}</p></div>;
  const { video, playback, actors, producers, tags } = payload!; const details = [video.duration ? formatDuration(video.duration) : null, video.width && video.height ? `${video.width} × ${video.height}` : null].filter(Boolean).join(' · ');
  return <section className="shorts-page" onWheel={(event) => { if ((event.target as HTMLElement).closest('.shorts-panel') || wheelLock.current || Math.abs(event.deltaY) < 20) return; wheelLock.current = true; move(event.deltaY > 0 ? 1 : -1); window.setTimeout(() => { wheelLock.current = false; }, 300); }} onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }} onTouchEnd={(event) => { const startY = touchStartY.current; const endY = event.changedTouches[0]?.clientY; touchStartY.current = null; if (startY === null || endY === undefined || Math.abs(startY - endY) < 48) return; move(startY > endY ? 1 : -1); }}>
    <div className="shorts-player"><Player key={video.id} video={video} playback={playback} startAt={0} dataSaver={dataSaver} onProgress={(position, duration) => void api.postKeepalive(`/api/videos/${video.id}/progress`, { position, duration }).catch(() => {})} onEnded={() => {}} /></div>
    <Link className="icon-btn shorts-back" to="/videos" aria-label={t('common.back')} title={t('common.back')}><IconChevronLeft /></Link>
    <nav className="shorts-actions"><button className="icon-btn" disabled={index === 0} onClick={() => move(-1)} aria-label={t('shorts.previous')} title={t('shorts.previous')}><IconChevronUp /></button><button className="icon-btn" onClick={() => setSaving(true)} aria-label={t('playlist.saveTo')} title={t('playlist.saveTo')}><IconPlaylistAdd /></button>{user?.isAdmin ? <button className="icon-btn shorts-edit" onClick={() => setEditing((open) => !open)} aria-label={t('watch.editMetadata')} title={t('watch.editMetadata')}><IconEdit /></button> : null}<Link className="icon-btn shorts-regular" to={`/watch/${video.id}?regular=1`} aria-label={t('shorts.openRegular')} title={t('shorts.openRegular')}><IconFilm /></Link><button className="icon-btn" disabled={index >= items.length - 1} onClick={() => move(1)} aria-label={t('shorts.next')} title={t('shorts.next')}><IconChevronDown /></button></nav>
    <aside className="shorts-panel">{editing && user?.isAdmin ? <VideoMetadataEditor video={video} actors={actors} producers={producers} tags={tags} details={details} onChanged={(updated, nextActors, nextProducers, nextTags) => setPayload((current) => current ? { ...current, video: updated, actors: nextActors, producers: nextProducers, tags: nextTags } : current)} onCancel={() => setEditing(false)} /> : <><h1>{video.title}</h1><p className="shorts-stats">{details}</p><section><p>{video.plot ?? t('watch.noDescription')}</p></section>{actors.length ? <section><h2>{t('watch.actors')}</h2><div className="actor-row">{actors.map((actor) => <span className="actor-chip" key={actor.id}>{actor.name}</span>)}</div></section> : null}{producers.length ? <section><h2>{t('watch.producers')}</h2><div className="producer-row">{producers.map((producer) => <span className="producer-chip" key={producer.id}>{producer.name}</span>)}</div></section> : null}{tags.length ? <section><h2>{t('watch.tags')}</h2><div className="tag-row">{tags.map((tag) => <span className="tag-chip" key={tag.id}>#{tag.name}</span>)}</div></section> : null}</>}</aside>
    {saving ? <SaveToPlaylist videoId={video.id} onClose={() => setSaving(false)} /> : null}
  </section>;
}

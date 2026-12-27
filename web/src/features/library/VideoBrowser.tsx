/*
 * VideoBrowser.tsx — a sortable, filterable, paged grid of videos.
 *
 * The body of the All videos and Search pages (Videos.tsx) and of a
 * channel's page (features/catalog/Channels.tsx). It has a sort menu, a watched /
 * unwatched filter and page buttons, and keeps those choices in the address
 * bar (?sort=…&watched=…&page=…), so Back and shared links work. Videos come
 * from GET /api/videos.
 */

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import type { VideoDto } from '../../shared/api/types';
import { useApp } from '../auth/app-context';
import { ShortsCard, VideoCard } from './VideoCard';
import { EmptyState, Select, SkeletonGrid } from '../../shared/ui/Common';
import { IconChevronLeft, IconChevronRight, IconEye, IconEyeOff } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

// One pill cycles through the three states rather than two competing toggles.
const WATCHED_CYCLE = ['all', 'unwatched', 'watched'] as const;

interface Props {
  channelId?: string;
  actorId?: string;
  producerId?: string;
  tagId?: string;
  untagged?: boolean;
  withoutActors?: boolean;
  withoutProducers?: boolean;
  shorts?: boolean;
  history?: boolean;
  search?: string;
  showChannel?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
}

export function VideoBrowser({
  channelId,
  actorId,
  producerId,
  tagId,
  untagged = false,
  withoutActors = false,
  withoutProducers = false,
  shorts,
  history = false,
  search,
  showChannel = true,
  emptyTitle,
  emptyMessage,
}: Props) {
  const { t } = useI18n();
  const { shorts: shortsVisible } = useVisibleSections();
  const { settings } = useApp();
  const shortsSettings = settings?.shorts;
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<VideoDto[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Current choices from the address bar, falling back to the user's defaults.
  const sort = params.get('sort') ?? settings?.ui.defaultSort ?? 'date_desc';
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const watched = params.get('watched') ?? (settings?.ui.hideWatched ? 'unwatched' : 'all');
  const pageSize = settings?.ui.pageSize ?? 48;

  /** Changes one choice in the address bar; a new sort or filter goes back to page 1. */
  const setParam = (key: string, value: string, resetPage = true) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (resetPage) next.delete('page');
    setParams(next, { replace: false });
  };

  // Fetch the page of videos whenever a choice changes.
  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError(null);

    const query = new URLSearchParams();
    query.set('sort', sort);
    query.set('page', String(page));
    query.set('watched', watched);
    if (channelId) query.set('channel', channelId);
    if (actorId) query.set('actor', actorId);
    if (producerId) query.set('producer', producerId);
    if (tagId) query.set('tag', tagId);
    if (untagged) query.set('untagged', '1');
    if (withoutActors) query.set('withoutActors', '1');
    if (withoutProducers) query.set('withoutProducers', '1');
    if (shorts !== undefined) query.set('shorts', shorts ? '1' : '0');
    if (history) query.set('history', '1');
    if (search) query.set('q', search);

    api
      .get<{ items: VideoDto[]; total: number }>(`/api/videos?${query.toString()}`)
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setTotal(data.total);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? t('catalog.browser.empty.title'));
      });

    return () => {
      cancelled = true;
    };
  }, [channelId, actorId, producerId, tagId, untagged, withoutActors, withoutProducers, search, history, shorts, sort, page, watched, shortsSettings?.autoClassifyVertical, shortsSettings?.autoClassifyDuration, shortsSettings?.maxDurationSeconds]);

  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const watchedLabels: Record<string, string> = {
    all: t('catalog.browser.allVideos'), unwatched: t('catalog.browser.unwatchedOnly'), watched: t('catalog.browser.watchedOnly'),
  };
  const sortOptions = [
    { value: 'date_desc', label: t('catalog.browser.newestFirst') }, { value: 'date_asc', label: t('catalog.browser.oldestFirst') },
    { value: 'added_desc', label: t('catalog.browser.recentlyAdded') }, { value: 'title_asc', label: t('catalog.browser.titleAsc') }, { value: 'title_desc', label: t('catalog.browser.titleDesc') },
  ];

  return (
    <div>
      {/* Sort menu, watched filter, and the total */}
      <div className="toolbar">
        {history ? null : <>
        <Select
          className="chip"
          value={sort}
          options={sortOptions}
          ariaLabel={t('catalog.browser.sort')}
          onChange={(value) => setParam('sort', value)}
        />

        <button
          className={watched === 'all' ? 'chip' : 'chip active'}
          title={t('catalog.browser.filterWatched')}
          onClick={() => {
            const index = WATCHED_CYCLE.indexOf(watched as (typeof WATCHED_CYCLE)[number]);
            const next = WATCHED_CYCLE[(index + 1) % WATCHED_CYCLE.length];
            setParam('watched', next);
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {watched === 'watched' ? (
              <IconEye style={{ width: 14, height: 14, fill: 'currentColor' }} />
            ) : watched === 'unwatched' ? (
              <IconEyeOff style={{ width: 14, height: 14, fill: 'currentColor' }} />
            ) : null}
            {watchedLabels[watched] ?? watchedLabels.all}
          </span>
        </button>
        </>}

        {items ? (
          <span className="muted" style={{ marginLeft: 'auto', fontSize: 13 }}>
            {t('common.videos', { count: total })}
          </span>
        ) : null}
      </div>

      {error ? <div className="notice error">{error}</div> : null}

      {/* The grid, a loading placeholder, or an empty message */}
      {!items ? (
        <SkeletonGrid count={12} />
      ) : items.length === 0 ? (
        <EmptyState title={emptyTitle ?? t('catalog.browser.empty.title')} message={emptyMessage} />
      ) : (
        <>{shortsVisible && items.some((video) => video.isShort) ? <section className="shorts-group">{!shorts && <h2>{t('shorts.title')}</h2>}<div className="shorts-grid">{items.filter((video) => video.isShort).map((video) => <ShortsCard key={video.id} video={video} />)}</div></section> : null}
        {items.some((video) => !video.isShort || !shortsVisible) ? <div className="grid">
          {items.filter((video) => !shortsVisible || !video.isShort).map((video) => (
            <VideoCard key={video.id} video={video} showChannel={showChannel} />
          ))}
        </div> : null}</>
      )}

      {/* Previous / Next page */}
      {lastPage > 1 ? (
        <div className="pager">
          <button
            className="btn"
            disabled={page <= 1}
            onClick={() => {
              setParam('page', String(page - 1), false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <IconChevronLeft />
            {t('catalog.browser.previous')}
          </button>
          <span className="muted" style={{ fontSize: 13 }}>
            {t('catalog.browser.page', { page, total: lastPage })}
          </span>
          <button
            className="btn"
            disabled={page >= lastPage}
            onClick={() => {
              setParam('page', String(page + 1), false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            {t('catalog.browser.next')}
            <IconChevronRight />
          </button>
        </div>
      ) : null}
    </div>
  );
}

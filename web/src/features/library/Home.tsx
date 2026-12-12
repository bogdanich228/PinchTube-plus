/*
 * Home.tsx — the home page (/).
 *
 * Fetches the user's home rows from GET /api/home (Continue watching,
 * Recently added, Rediscover, and one row per channel, as set up under
 * Settings → Home) and draws each as a scrolling row
 * (VideoRail.tsx). An empty library gets a pointer to Settings.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api/client';
import type { HomeRowDto } from '../../shared/api/types';
import { VideoRail } from '../library/VideoRail';
import { ShortsCard } from './VideoCard';
import { EmptyState, SkeletonGrid } from '../../shared/ui/Common';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';
import { useApp } from '../auth/app-context';

export function Home() {
  const { t } = useI18n();
  const { channels, shorts } = useVisibleSections();
  const { settings } = useApp();
  const shortsSettings = settings?.shorts;
  const [rows, setRows] = useState<HomeRowDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load the rows once.
  useEffect(() => {
    let cancelled = false;
    api
      .get<{ rows: HomeRowDto[] }>('/api/home')
      .then((data) => {
        if (!cancelled) setRows(data.rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? t('catalog.home.empty.message'));
      });
    return () => {
      cancelled = true;
    };
  }, [shortsSettings?.autoClassifyVertical, shortsSettings?.autoClassifyDuration, shortsSettings?.maxDurationSeconds]);

  if (error) return <div className="notice error">{error}</div>;
  if (!rows) return <SkeletonGrid count={8} />;

  if (rows.length === 0) {
    return (
      <EmptyState
        title={t('catalog.home.empty.title')}
        message={t('catalog.home.empty.message')}
        action={
          <Link className="btn primary" to="/settings">
            {t('catalog.home.openSettings')}
          </Link>
        }
      />
    );
  }

  return (
    <div>
      {shorts ? (() => { const items = rows.flatMap((row) => row.items).filter((video, index, list) => video.isShort && list.findIndex((candidate) => candidate.id === video.id) === index); return items.length ? <section className="section shorts-group"><div className="section-head"><h2>{t('shorts.title')}</h2><Link className="section-more" to="/shorts">{t('catalog.rail.seeAll')}</Link></div><div className="shorts-rail">{items.map((video) => <ShortsCard key={video.id} video={video} />)}</div></section> : null; })() : null}
      {rows.filter((row) => channels || !row.channel).map((row) => (
        <VideoRail
          key={row.id}
          title={row.title}
          items={shorts ? row.items.filter((video) => !video.isShort) : row.items}
          channel={row.channel}
          link={row.link}
          showChannel={!row.channel}
        />
      ))}
    </div>
  );
}

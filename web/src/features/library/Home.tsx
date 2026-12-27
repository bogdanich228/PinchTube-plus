import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { api } from '../../shared/api/client';
import type { CurrentUser, VideoDto } from '../../shared/api/types';
import { useI18n } from '../../shared/i18n';
import { SkeletonGrid } from '../../shared/ui/Common';
import { IconFilm } from '../../shared/ui/Icons';
import { useApp } from '../auth/app-context';
import { ShortsCard, VideoCard } from './VideoCard';

type Page = { items: VideoDto[]; seen: string[] };
type FeedPage = { regular: Page; shorts: Page };
type Row = { short: boolean; items: VideoDto[] };
type Feed = {
  regular: string[];
  shorts: string[];
  done: boolean;
  rows: Row[];
};

// Keep only the latest visit in memory. Reloading or signing in starts fresh.
const visits = new WeakMap<CurrentUser, { key: string; feed: Feed; top: number; left: number[] }>();

function appendPage(feed: Feed, page: FeedPage): Feed {
  const regular = page.regular.items;
  const shorts = page.shorts.items;
  const done = !regular.length && !shorts.length;
  const rows = [...feed.rows];
  while (regular.length || shorts.length) {
    if (regular.length) rows.push({ short: false, items: regular.splice(0, 4) });
    if (shorts.length) rows.push({ short: true, items: shorts.splice(0, 5) });
  }
  return { regular: page.regular.seen, shorts: page.shorts.seen, rows, done };
}

export function Home() {
  const { user, settings } = useApp();
  const location = useLocation();
  const back = useNavigationType() === 'POP';
  if (!user || !settings) return <SkeletonGrid count={8} />;
  const key = JSON.stringify([location.key, settings.ui.hideWatched, settings.shorts, settings.appearance.visibleSections.shorts,
    settings.home.channelRows.filter(row => !row.enabled).map(row => row.id)]);
  return <HomeFeed key={key} visitKey={key} user={user} back={back} />;
}

function HomeFeed({ user, visitKey, back }: { user: CurrentUser; visitKey: string; back: boolean }) {
  const [restored] = useState(() => {
    const visit = back ? visits.get(user) : undefined;
    return visit?.key === visitKey ? visit : undefined;
  });
  const { t } = useI18n();
  const [feed, setFeed] = useState<Feed>(() => restored?.feed ?? {
    regular: [], shorts: [], rows: [], done: false,
  });
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const current = useRef(feed);
  const { done } = feed;

  useLayoutEffect(() => { current.current = feed; }, [feed]);

  useLayoutEffect(() => {
    const container = root.current!;
    const rails = () => Array.from(container.querySelectorAll<HTMLElement>('.shorts-rail'));
    if (restored) rails().forEach((rail, index) => { rail.scrollLeft = restored.left[index] ?? 0; });
    window.scrollTo(0, restored?.top ?? 0);
    return () => {
      visits.set(user, { key: visitKey, feed: current.current, top: window.scrollY, left: rails().map(rail => rail.scrollLeft) });
    };
  }, [user, visitKey, restored]);

  useEffect(() => {
    if (done || failed) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || controller.signal.aborted) return;
      observer.disconnect();
      api.post<FeedPage>('/api/home/feed', { regular: feed.regular, shorts: feed.shorts }, { signal: controller.signal })
        .then(page => {
          if (!controller.signal.aborted) setFeed(appendPage(feed, page));
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    }, { rootMargin: '800px 0px' });
    observer.observe(sentinel.current!);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [feed, done, failed]);

  return (
    <div className="home-feed" ref={root}>
      {feed.rows.map((row, rowIndex) => row.short ? (
        <section className="shorts-group" key={rowIndex}>
          <h2><IconFilm />{t('shorts.title')}</h2>
          <div className="shorts-rail">
            {row.items.map((video, slot) => <ShortsCard key={slot} video={video} />)}
          </div>
        </section>
      ) : (
        <div className="home-videos" key={rowIndex}>
          {row.items.map((video, slot) => <VideoCard key={slot} video={video} />)}
        </div>
      ))}
      {done ? <div className="notice info" role="status">{t('catalog.browser.empty.title')}</div>
        : failed ? <button className="btn" onClick={() => setFailed(false)}>{t('catalog.home.retry')}</button>
        : <div ref={sentinel}>{feed.rows.length ? t('common.loading') : <SkeletonGrid count={8} />}</div>}
    </div>
  );
}

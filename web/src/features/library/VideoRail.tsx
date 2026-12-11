/*
 * VideoRail.tsx — one horizontally scrolling row of video cards.
 *
 * The rows of the home page (Home.tsx): a heading (with the channel's
 * avatar for a channel row, and a "See all" link where there is one), then
 * cards (VideoCard.tsx) that scroll sideways, with arrow buttons
 * on a wide screen.
 */

import { useRef } from 'react';
import { Link } from 'react-router-dom';
import type { ChannelDto, VideoDto } from '../../shared/api/types';
import { urls } from '../../shared/api/types';
import { VideoCard } from './VideoCard';
import { IconChevronLeft, IconChevronRight } from '../../shared/ui/Icons';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';

interface Props {
  title: string;
  items: VideoDto[];
  channel?: ChannelDto;
  link?: string;
  showChannel?: boolean;
}

export function VideoRail({ title, items, channel, link, showChannel = true }: Props) {
  const { t } = useI18n();
  const { channels } = useVisibleSections();
  const railRef = useRef<HTMLDivElement>(null);

  /** The arrow buttons scroll by most of a screen's width. */
  const scrollBy = (direction: 1 | -1) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.round(el.clientWidth * 0.85), behavior: 'smooth' });
  };

  if (!items.length) return null;

  return (
    <section className="section">
      {/* Heading: avatar, title, "See all" */}
      <div className="section-head">
        {channel && channels ? (
          <Link to={`/channel/${channel.id}`}>
            <img
              className="avatar"
              src={urls.channelArt(channel.id, 'poster', 160)}
              alt=""
              loading="lazy"
              onError={(event) => {
                (event.currentTarget as HTMLImageElement).style.visibility = 'hidden';
              }}
            />
          </Link>
        ) : null}
        <h2>{link ? <Link to={link}>{title}</Link> : title}</h2>
        {link ? (
          <Link className="section-more" to={link}>
            {t('catalog.rail.seeAll')}
          </Link>
        ) : null}
      </div>

      {/* The scrolling row of cards between two arrow buttons */}
      <div className="rail-wrap">
        <button className="rail-arrow left" onClick={() => scrollBy(-1)} aria-label={t('catalog.rail.scrollLeft')}>
          <IconChevronLeft />
        </button>
        <div className="rail" ref={railRef}>
          {items.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              showChannel={showChannel && channels}
              showAvatar={!channel || !channels}
              thumbWidth={480}
            />
          ))}
        </div>
        <button className="rail-arrow right" onClick={() => scrollBy(1)} aria-label={t('catalog.rail.scrollRight')}>
          <IconChevronRight />
        </button>
      </div>
    </section>
  );
}
